"""Contas, lesões, propostas e negócios do clube do usuário, lidos do conteúdo descompactado de um save.

Só entra aqui o que foi provado nos saves reais. Inteiros em little-endian; as seções são achadas pela
marca `01 | u32 4 | tag | 01`. As posições abaixo contam do byte logo depois da marca.

Seção `mnft` (contas do clube):
- 01 | u32 próxima posição do livro | 01 | totais por código | ... | 01 | livro (20 posições)
- total por código: u64 nas posições de POSICAO_DOS_TOTAIS
- livro, 17 bytes: u32 posição | u32 valor | u32 código | u32 AAAAMMDD | u8 (1 receita, 0 despesa).
  Guarda só os 20 últimos lançamentos: a posição seguinte à mais nova é a mais antiga. Vazia: código FFFFFFFF.
- venda de jogador: u32 AAAAMMDD | u32 valor | u32 comprador (id real) | u32 jogador | FFFFFFFF.
  O lançamento de uma compra nunca foi visto; só é aceito se tiver esta mesma forma, com o vendedor.

Seção `mtif` (lesões, do elenco e de jogadores de outros clubes):
- 01 | u32 ? | u8 ? | 01 | u32 quantidade | registros | 01 | u32 quantidade | lesões
- registro, 20 bytes: 01 | u32 jogador | u32 ? | u8 (0 a 100, sem significado provado) | u8 gravidade (0 sem lesão) |
  u8 | u8 tipo | u32 AAAAMMDD de retorno | 3 u8.
- lesão, 13 bytes: 01 | u32 jogador | u8 gravidade | u8 tipo | u32 AAAAMMDD de início | u8 | u8 dias
  (mínimo e máximo). Inclui as já curadas.

Seção `mfrt` (propostas): a data da carreira fica na posição 41. As propostas são empacotadas em bits;
depois de 01:
- 19 bits jogador + 1 | 18 bits comprador + 1 | 18 bits vendedor + 1 | 33 bits | 30 bits valor
- proposta pelo jogador do usuário: byte 14 = 10xxxxxx, 15 = 80, 16 a 20 = 0; data no bit 528
- as demais: bytes 14, 18 e 22 com 4, 4 e C no alto; data no bit 199
- a data são 29 bits com AAAAMMDD x 25
"""
from __future__ import annotations

import re
import struct
from collections import Counter
from collections.abc import Collection, Mapping
from typing import Any

from .estatisticas import EstruturaInesperada, _data, _exigir, _ler, _nome_do_clube, _secao

POSICAO_DOS_TOTAIS = {codigo: 6 + 8 * codigo for codigo in range(9)} | {
    9: 82, 10: 90, 11: 98, 13: 110, 14: 118, 15: 126, 16: 138, 17: 146, 18: 154, 19: 162}
INICIO_DO_LIVRO, POSICOES_DO_LIVRO, PASSO_DO_LIVRO = 191, 20, 17
RECEITA, DESPESA = "receita", "despesa"
# Só códigos provados; os demais saem com categoria null (as provas estão em CONFERENCIA.md).
CATEGORIAS = {
    0: ("vendaDeJogadores", RECEITA), 7: ("bilheteria", RECEITA), 8: ("carnes", RECEITA),
    9: ("jogoEmCasa", DESPESA), 14: ("premios", RECEITA), 15: ("premios", RECEITA), 16: ("salarios", DESPESA),
}
SEM_CODIGO = 0xFFFFFFFF
MAXIMO_DE_CODIGOS = 64
SEM_LESAO = 20080101
FATOR_DA_DATA = 25
DATA_DA_CARREIRA_EM_MFRT = 41
SECAO_COM_PROPOSTAS = 20_000        # no primeiro dia ela tem uns 7 mil bytes e nenhuma; depois, quase 100 mil
BIT_DATA_USUARIO, BIT_DATA_MUNDO = 528, 199
PROPOSTA_USUARIO = re.compile(rb"\x01(?=.{14}[\x80-\xbf]\x80\x00{5})", re.S)
PROPOSTA_MUNDO = re.compile(rb"\x01(?=.{14}[\x40-\x4f].{3}[\x40-\x4f].{3}[\xc0-\xcf])", re.S)


def _fim_da_secao(p: bytes, inicio: int) -> int:
    proxima = re.compile(rb"\x01\x04\x00\x00\x00m[a-z]{3}\x01").search(p, inicio)
    return proxima.start() if proxima else len(p)


def _data_ou_nada(numero: int) -> str | None:
    try:
        return _data(numero)
    except EstruturaInesperada:
        return None


def ler_contas(payload: bytes) -> dict[str, Any]:
    """Totais por categoria e os últimos lançamentos das contas do clube do usuário."""
    inicio = _secao(payload, b"mnft")
    marca, proxima, marca_totais = _ler("<BIB", payload, inicio)
    _exigir((marca, marca_totais, _ler("<B", payload, inicio + INICIO_DO_LIVRO - 1)[0]) == (1, 1, 1)
            and proxima < POSICOES_DO_LIVRO, "contas: cabeçalho")
    totais = {codigo: _ler("<Q", payload, inicio + posicao)[0] for codigo, posicao in POSICAO_DOS_TOTAIS.items()}

    livro = []
    for posicao in range(POSICOES_DO_LIVRO):
        indice, valor, codigo, quando, receita = _ler(
            "<IIIIB", payload, inicio + INICIO_DO_LIVRO + PASSO_DO_LIVRO * posicao)
        if codigo == SEM_CODIGO:
            continue
        _exigir(indice == posicao and receita in (0, 1) and codigo < MAXIMO_DE_CODIGOS, "contas: lançamento")
        tipo = RECEITA if receita else DESPESA
        categoria, esperado = CATEGORIAS.get(codigo, (None, tipo))
        _exigir(tipo == esperado, "contas: receita e despesa trocadas")
        livro.append(((posicao - proxima) % POSICOES_DO_LIVRO, {
            "data": _data(quando) if quando else None, "codigo": codigo, "categoria": categoria,
            "tipo": tipo, "valor": valor}))
    movimentos = [movimento for _, movimento in sorted(livro, key=lambda par: par[0])]

    somas: Counter[int] = Counter()
    for movimento in movimentos:
        somas[movimento["codigo"]] += movimento["valor"]
    cheio = len(movimentos) == POSICOES_DO_LIVRO
    # Se os totais zerarem na virada da temporada, os lançamentos antigos do livro continuam valendo.
    fecham = all(somas[c] == total or (cheio and somas[c] < total) for c, total in totais.items())
    tipos = {movimento["codigo"]: movimento["tipo"] for movimento in movimentos}
    return {
        "totais": [{"codigo": codigo, "categoria": CATEGORIAS.get(codigo, (None,))[0],
                    "tipo": CATEGORIAS[codigo][1] if codigo in CATEGORIAS else tipos.get(codigo), "valor": total}
                   for codigo, total in totais.items() if total] if fecham else None,
        "movimentos": movimentos,
        "movimentosCompletos": fecham and sum(totais.values()) == sum(somas.values()),
    }


def ler_lesoes(payload: bytes, elenco: Collection[int], data_carreira: str) -> list[dict[str, Any]]:
    """Lesões em aberto do elenco."""
    o = _secao(payload, b"mtif")
    marca, _, _, marca_lista, quantidade = _ler("<BIBBI", payload, o)
    _exigir((marca, marca_lista) == (1, 1), "lesões: cabeçalho")
    o += 11
    lesionados = {}
    for _ in range(quantidade):
        marca, jogador, _, percentual, gravidade, _, tipo, retorno, *_ = _ler("<BIIBBBBIBBB", payload, o)
        _exigir(marca == 1 and percentual <= 100, "lesões: registro do jogador")
        _exigir((retorno == SEM_LESAO) == (gravidade == 0), "lesões: lesão sem retorno")
        o += 20
        if gravidade and jogador in elenco:
            lesionados[jogador] = (gravidade, tipo, _data(retorno))
    marca, quantidade = _ler("<BI", payload, o)
    _exigir(marca == 1, "lesões: cabeçalho")
    o += 5
    inicios: dict[tuple[int, int, int], str] = {}
    for _ in range(quantidade):
        marca, jogador, gravidade, tipo, inicio, _, _ = _ler("<BIBBIBB", payload, o)
        _exigir(marca == 1, "lesões: registro")
        o += 13
        if jogador in elenco:
            chave = (jogador, gravidade, tipo)
            inicios[chave] = max(inicios.get(chave, ""), _data(inicio))
    lesoes = []
    for jogador, (gravidade, tipo, retorno) in lesionados.items():
        inicio = inicios.get((jogador, gravidade, tipo))
        _exigir(inicio is None or inicio <= data_carreira, "lesões: começo no futuro")
        lesoes.append({"id": jogador, "inicio": inicio, "retorno": retorno})
    return sorted(lesoes, key=lambda x: x["id"])


def _bits(p: bytes, inicio: int, bit: int, largura: int) -> int:
    primeiro = inicio + bit // 8
    return int.from_bytes(p[primeiro:primeiro + (largura + 14) // 8], "little") >> bit % 8 & ((1 << largura) - 1)


def _propostas_do_clube(payload: bytes, clube: int, jogadores: Mapping[int, Any],
                        data_carreira: str) -> list[dict[str, Any]]:
    """Propostas em que o clube compra ou vende, em ordem de data."""
    inicio = _secao(payload, b"mfrt")
    fim = _fim_da_secao(payload, inicio)
    _exigir(_data_ou_nada(_ler("<I", payload, inicio + DATA_DA_CARREIRA_EM_MFRT)[0]) == data_carreira,
            "propostas: cabeçalho")
    achadas = []
    com_data = sem_data = 0
    for padrao, bit in ((PROPOSTA_USUARIO, BIT_DATA_USUARIO), (PROPOSTA_MUNDO, BIT_DATA_MUNDO)):
        for achado in padrao.finditer(payload, inicio, fim):
            o = achado.end()
            carimbo = _bits(payload, o, bit, 29)
            quando = _data_ou_nada(carimbo // FATOR_DA_DATA) if carimbo % FATOR_DA_DATA == 0 else None
            if quando is None or quando > data_carreira:    # coincidência de bytes, não é uma proposta
                sem_data += 1
                continue
            com_data += 1
            jogador, comprador, vendedor = (
                _bits(payload, o, *campo) - 1 for campo in ((0, 19), (19, 18), (37, 18)))
            if clube not in (comprador, vendedor) or comprador == vendedor or jogador not in jogadores:
                continue
            achadas.append({"id": jogador, "comprador": comprador, "vendedor": vendedor,
                            "valor": _bits(payload, o, 88, 30), "data": quando})
    _exigir(sem_data < 2 or com_data > sem_data, "propostas: datas ilegíveis")
    _exigir(com_data or fim - inicio < SECAO_COM_PROPOSTAS, "propostas: nenhuma reconhecida")
    return sorted(achadas, key=lambda x: (x["data"], x["id"]))


def _lancamentos(payload: bytes, jogador: int, outro: int, valor: int) -> list[str]:
    """Datas em que o negócio foi lançado nas contas do clube. Sem a seção de contas, nenhuma."""
    try:
        inicio = _secao(payload, b"mnft")
    except EstruturaInesperada:
        return []
    fim = _fim_da_secao(payload, inicio)
    procurado = struct.pack("<IIII", valor, outro, jogador, SEM_CODIGO)
    datas = set()
    achado = payload.find(procurado, inicio + 4, fim)
    while achado >= 0:
        datas.add(_data_ou_nada(_ler("<I", payload, achado - 4)[0]))
        achado = payload.find(procurado, achado + 1, fim)
    return sorted(data for data in datas if data)


def _aceitas(payload: bytes, propostas: list[dict[str, Any]]) -> dict[int, str]:
    """Propostas que as contas confirmam: posição na lista e data do lançamento."""
    iguais: dict[tuple[int, str, int, int], list[int]] = {}
    for posicao, x in enumerate(propostas):
        iguais.setdefault((x["id"], x["tipo"], x["clubeId"], x["valor"]), []).append(posicao)
    aceitas = {}
    for (jogador, _, outro, valor), posicoes in iguais.items():
        for lancada in _lancamentos(payload, jogador, outro, valor):
            anteriores = [i for i in posicoes if propostas[i]["data"] <= lancada and i not in aceitas]
            if anteriores:          # em ordem de data: a última antes do lançamento
                aceitas[anteriores[-1]] = lancada
    return aceitas


def ler_negocios(payload: bytes, clube: int, jogadores: Mapping[int, Mapping[str, Any]],
                 nomes: Mapping[int, str], data_carreira: str) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Negócios concluídos e propostas do clube `clube` (id real).

    `jogadores` traz, por id, `clubeId`, `donoId` e `salario` atuais. Valor, data e "aceita" só saem com o
    lançamento nas contas. Sem ele, a proposta só indica com quem foi o negócio, quando o jogador é hoje do
    comprador ou, na compra, quando o clube já recebeu proposta por ele depois.
    """
    propostas = []
    for x in _propostas_do_clube(payload, clube, jogadores, data_carreira):
        venda = x["vendedor"] == clube
        outro = x["comprador" if venda else "vendedor"]
        propostas.append({
            "id": x["id"], "tipo": "venda" if venda else "compra", "clubeId": outro,
            "clube": _nome_do_clube(nomes, outro), "valor": x["valor"], "data": x["data"], "estado": None})
    aceitas = _aceitas(payload, propostas)

    def negocio(proposta: Mapping[str, Any], valor: int | None, data: str | None) -> dict[str, Any]:
        atual = jogadores[proposta["id"]]
        comprador = proposta["clubeId"] if proposta["tipo"] == "venda" else clube
        dono = atual["donoId"] or atual["clubeId"]
        return {campo: proposta[campo] for campo in ("id", "tipo", "clubeId", "clube")} | {
            "valor": valor, "data": data, "salarioNovo": atual["salario"] if dono == comprador else None}

    negocios = []
    for posicao, lancada in aceitas.items():
        propostas[posicao]["estado"] = "aceita"
        negocios.append(negocio(propostas[posicao], propostas[posicao]["valor"], lancada))

    provados = {(x["id"], x["tipo"]) for x in negocios}
    indicios: dict[tuple[int, str], list[dict[str, Any]]] = {}
    for x in propostas:
        atual = jogadores[x["id"]]
        dono = atual["donoId"] or atual["clubeId"]
        if x["tipo"] == "venda":
            foi = dono == x["clubeId"]
        else:       # só se recebe proposta por jogador do próprio clube
            foi = dono == clube or any(
                y["id"] == x["id"] and y["tipo"] == "venda" and y["data"] > x["data"] for y in propostas)
        if foi and (x["id"], x["tipo"]) not in provados:
            indicios.setdefault((x["id"], x["tipo"]), []).append(x)
    for candidatas in indicios.values():
        if len({x["clubeId"] for x in candidatas}) == 1:    # com mais de um vendedor, não se sabe de quem veio
            negocios.append(negocio(candidatas[0], None, None))
    return sorted(negocios, key=lambda x: (x["id"], x["tipo"])), propostas
