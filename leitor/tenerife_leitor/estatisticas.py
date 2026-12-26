"""Partidas, atuações, classificação e orçamento da temporada, lidos do conteúdo descompactado de um save.

Nada é achado por posição fixa: as seções são achadas pela marca `01 | u32 4 | tag | 01` e as tabelas,
pela sequência de índices dos registros. Inteiros em little-endian.

Seção `mecf` (competições):
- competição, 49 bytes: 01 | u16 índice | u16 id | u8 tipo | u16 pai | código[7] | nome[33] | u8
- classificação, 23 bytes: 01 | u16 índice | u16 grupo | i32 time (id real) | u8 vaga |
  casa V E D GP GS | fora V E D GP GS | u16 pontos | FF
- partida, 22 bytes: 01 | u16 índice | u16 fase | u8 rodada | u32 AAAAMMDD | u16 hora |
  u16 linha do mandante | u8 gols | u8 | u16 linha do visitante | u8 gols | u8 | u8 estado | u8

Seção `mflp` (jogadores do clube do usuário):
- cabeçalho: 01 | u32 1 | u32 time | 01 | u32 time | 01 | u32 quantidade
- jogador: 01 | u32 id | u32 | u8 | 01 | 10 floats | 01 | u32 jogos |
  jogos x (01, gols, assistências, ?, sem sofrer gol) | u8 jogos | u8 | u8 | 01 | u32 data | u8 |
  u32 minutos | u32 | u8
Os 10 floats são as notas das dez últimas partidas do time (5,0 quando o jogador não atuou).

Tabela `TtHG` do banco: uma linha por jogador e partida (data, minutos, nota arredondada, posição),
no máximo 15 por jogador. A data liga cada jogo do jogador à partida.

Dado parcial nunca parece completo: quem tem alguma atuação que não pôde ser lida sai em `incompletos`, e
a partida em que pode faltar alguém sai com `atuacoesCompletas` falso.

Seção `mnft` (finanças), até a seção `mvmt`. Bloco do clube do usuário:
01 01 01 | u64 valor do clube | u64 verba inicial | u64 folha anual (não exportada) | 01 | ... |
u64 verba atual (33 bytes depois do início) | ... | u64 valor do clube (repetido) | u32 time (id real)
"""
from __future__ import annotations

import re
import struct
from collections.abc import Callable, Mapping, Sequence
from contextlib import suppress
from dataclasses import dataclass
from datetime import date
from typing import Any, NamedTuple

from .vendor.fc27_db import find_table

# Só códigos conferidos: C16 e C232 nas telas do jogo; os demais pela árvore de competições do save
# (país ou confederação, fases e times participantes).
NOMES_COMPETICOES = {
    "C16": "Ligue 1", "C53": "LaLiga", "C54": "LaLiga Hypermotion", "C204": "Coupe de France",
    "C208": "Copa del Rey", "C223": "UEFA Champions League", "C225": "Supercopa de España",
    "C232": "UEFA Super Cup", "C233": "Trophée des Champions", "C354": "Playoff de acesso à LaLiga",
}
TORNEIOS = {"cm_pst_champions_trophy": "Torneio Champions"}     # nome conferido na tela do jogo
NOME_DE_TORNEIO = "Torneio de pré-temporada"

ESTADO_POR_JOGAR = 0
ESTADOS_ENCERRADOS = (1, 2)      # 2 foi visto em jogo decidido na prorrogação
SEM_FASE = 0xFFFF
NOTAS_EXATAS = 10
LINHAS_TTHG = 15
MINIMO_REGISTROS = 500
TIPO_PAIS, TIPO_COMPETICAO = 2, 3
FASE_DE_LIGA = "FCE_League_Stage"
MAXIMO_AVISOS, TAMANHO_AVISO = 50, 200      # tetos do contrato
MAXIMO_NAO_LIDOS = 100
CAMPOS_TTHG = ("ykFq", "HBfc", "Amxm", "Xxmh", "vjla")
SEMANAS_POR_ANO = 52
VERBA_MAXIMA = 10**12            # acima disso não é dinheiro (um saldo negativo lido sem sinal, p. ex.)


class EstruturaInesperada(ValueError):
    """A área de estatísticas do save não tem o formato conhecido."""

    def __init__(self, mensagem: str, nao_lidos: list[dict[str, Any]] | None = None) -> None:
        super().__init__(mensagem)
        self.nao_lidos = nao_lidos or []        # jogos do clube, quando a falha veio depois de lê-los


@dataclass(frozen=True)
class Estatisticas:
    partidas: list[dict[str, Any]]          # PartidaSave
    classificacao: list[dict[str, Any]]     # LinhaTabela
    incompletos: list[int]                  # jogadores com alguma atuação não lida
    nao_lidos: list[dict[str, Any]]         # jogos que não puderam ser exportados (data e tipo)
    avisos: tuple[str, ...] = ()


class Financas(NamedTuple):
    verba: int                  # orçamento de transferências atual, como o jogo exibe
    verba_inicial: int          # o do começo da temporada
    verba_salarial: int         # semanal


class _No(NamedTuple):
    tipo: int
    pai: int
    codigo: str
    nome: str


class _Linha(NamedTuple):
    grupo: int
    time: int
    casa: tuple[int, ...]       # V, E, D, GP, GS
    fora: tuple[int, ...]
    pontos: int


class _Jogo(NamedTuple):
    data: str
    competicao: int             # nó da competição
    rodada: int
    casa: int                   # id real
    fora: int
    gols_casa: int
    gols_fora: int
    encerrado: bool             # falso: estado desconhecido; conta nas dez notas, mas não é exportado


class _Uso(NamedTuple):
    data: str
    minutos: int
    nota: int | None
    posicao: int


class _Registro(NamedTuple):
    notas: tuple[float, ...]
    jogos: list[tuple[int, int, bool]]      # gols, assistências, sem sofrer gol


def _exigir(condicao: object, mensagem: str) -> None:
    if not condicao:
        raise EstruturaInesperada(mensagem)


def _ler(formato: str, p: bytes, posicao: int) -> tuple[Any, ...]:
    _exigir(0 <= posicao <= len(p) - struct.calcsize(formato), "o save termina no meio de um registro")
    return struct.unpack_from(formato, p, posicao)


def _data(numero: int) -> str:
    try:
        return date(numero // 10000, numero // 100 % 100, numero % 100).isoformat()
    except (ValueError, OverflowError):
        raise EstruturaInesperada(f"data inválida: {numero}") from None


def _secao(p: bytes, tag: bytes) -> int:
    """Posição logo depois de `01 | u32 4 | tag | 01`. A marca precisa ser única."""
    marca = b"\x01\x04\x00\x00\x00" + tag + b"\x01"
    inicio = p.find(marca)
    _exigir(inicio >= 0, f"seção {tag.decode()} não encontrada")
    _exigir(p.find(marca, inicio + 1) < 0, f"seção {tag.decode()} repetida")
    return inicio + len(marca)


def _tabela_encadeada(p: bytes, inicio: int, passo: int, nome: str,
                      valida: Callable[[int], bool]) -> list[int]:
    """Posições dos registros da única tabela `01 | u16 índice | ...` com índices 0, 1, 2..."""
    achadas: list[tuple[int, int]] = []
    k = inicio
    while (k := p.find(b"\x01\x00\x00", k)) >= 0:
        n = 0
        while n <= 0xFFFF and k + (n + 1) * passo <= len(p) and (
                p[k + n * passo:k + n * passo + 3] == struct.pack("<BH", 1, n)):
            n += 1
        if n >= MINIMO_REGISTROS and valida(k):
            achadas.append((k, n))
            k += n * passo
        else:
            k += 1
    _exigir(len(achadas) == 1, f"tabela de {nome}: esperava 1, achei {len(achadas)}")
    k, n = achadas[0]
    return [k + i * passo for i in range(n)]


def _texto(p: bytes, inicio: int, tamanho: int) -> str:
    return p[inicio:inicio + tamanho].split(b"\0")[0].decode("latin-1")


def _competicoes(p: bytes, inicio: int) -> dict[int, _No]:
    registros = _tabela_encadeada(p, inicio, 49, "competições", lambda k: p[k + 8:k + 12] == b"FIFA")
    arvore = {}
    for indice, posicao in enumerate(registros):
        ident, tipo, pai = _ler("<HBH", p, posicao + 3)
        if indice == 0 or ident:
            arvore[indice] = _No(tipo, pai, _texto(p, posicao + 8, 7), _texto(p, posicao + 15, 33))
    return arvore


def _competicao_de(arvore: Mapping[int, _No], no: int) -> int | None:
    """Sobe a árvore até o nó da competição."""
    for _ in range(8):
        if no not in arvore:
            return None
        if arvore[no].tipo == TIPO_COMPETICAO:
            return no
        no = arvore[no].pai
    return None


def _linhas_da_classificacao(p: bytes, inicio: int) -> list[_Linha]:
    # O último byte é FF nos registros usados; os dois primeiros sempre são.
    registros = _tabela_encadeada(p, inicio, 23, "classificação",
                                  lambda k: p[k + 22] == 0xFF and p[k + 45] == 0xFF)
    linhas = []
    for posicao in registros:
        grupo, time, _vaga, *resultados, pontos = _ler("<HiB10BH", p, posicao + 3)
        linhas.append(_Linha(grupo, time, tuple(resultados[:5]), tuple(resultados[5:]), pontos))
    return linhas


def _registros_de_partidas(p: bytes, inicio: int) -> list[int]:
    return _tabela_encadeada(p, inicio, 22, "partidas",
                             lambda k: 20200101 < _ler("<I", p, k + 6)[0] < 20991231)


def _jogos_do_clube(p: bytes, inicio: int, arvore: Mapping[int, _No], linhas: Sequence[_Linha],
                    clube: int) -> tuple[list[_Jogo], set[str]]:
    """Partidas já jogadas do clube (encerradas ou em estado desconhecido), em ordem de data.

    Devolve também as datas de jogos ilegíveis que não dá para saber se são do clube.
    """
    registros = _registros_de_partidas(p, inicio)
    jogos = []
    sem_dono: set[str] = set()
    for posicao in registros:
        fase, rodada, quando, _hora, casa, gols_casa, _, fora, gols_fora, _, estado, _ = _ler(
            "<HBIHHBBHBBBB", p, posicao + 3)
        if fase == SEM_FASE or estado == ESTADO_POR_JOGAR:
            continue
        encerrado = estado in ESTADOS_ENCERRADOS
        valido = max(casa, fora) < len(linhas)
        _exigir(valido or not encerrado, "partida encerrada aponta para fora da classificação")
        mandante, visitante = (linhas[i].time if i < len(linhas) else -1 for i in (casa, fora))
        if clube not in (mandante, visitante):
            if not valido:
                with suppress(EstruturaInesperada):     # sem data legível não há o que avisar
                    sem_dono.add(_data(quando))
            continue
        competicao = _competicao_de(arvore, fase)
        _exigir(competicao is not None and arvore[competicao].codigo, "partida sem competição")
        jogos.append(_Jogo(_data(quando), competicao, rodada, mandante, visitante, gols_casa, gols_fora, encerrado))
    jogos.sort()
    _exigir(len({jogo.data for jogo in jogos}) == len(jogos), "duas partidas do clube na mesma data")
    return jogos, sem_dono - {jogo.data for jogo in jogos}


def _grupo_da_liga(arvore: Mapping[int, _No], linhas: Sequence[_Linha], clube: int) -> tuple[int, int]:
    """Grupo da classificação e nó da competição da liga do clube: fase de liga de um país."""
    ligas = []
    for grupo in sorted({linha.grupo for linha in linhas if linha.time == clube}):
        competicao = _competicao_de(arvore, grupo)
        if competicao is None:
            continue
        fase = arvore.get(arvore[grupo].pai)
        pais = arvore.get(arvore[competicao].pai)
        if fase and fase.nome == FASE_DE_LIGA and pais and pais.tipo == TIPO_PAIS:
            ligas.append((grupo, competicao))
    _exigir(len(ligas) == 1, f"liga do clube: esperava 1 grupo, achei {len(ligas)}")
    return ligas[0]


def _nome_do_clube(nomes: Mapping[int, str], clube: int) -> str | None:
    return nomes.get(clube + 1) or None      # o save indexa os nomes pelo id real mais 1


def _classificacao(linhas: Sequence[_Linha], grupo: int, nomes: Mapping[int, str]) -> list[dict[str, Any]]:
    tabela = []
    for linha in linhas:
        if linha.grupo != grupo:
            continue
        vitorias, empates, derrotas, pro, contra = (c + f for c, f in zip(linha.casa, linha.fora))
        tabela.append({
            "clubeId": linha.time, "clube": _nome_do_clube(nomes, linha.time), "posicao": 0,
            "jogos": vitorias + empates + derrotas, "vitorias": vitorias, "empates": empates,
            "derrotas": derrotas, "golsPro": pro, "golsContra": contra, "pontos": linha.pontos,
        })
    for a, b in (("golsPro", "golsContra"), ("vitorias", "derrotas")):
        _exigir(sum(x[a] for x in tabela) == sum(x[b] for x in tabela), "classificação: a soma não fecha")
    # O desempate do jogo é desconhecido: pontos, saldo e gols pró.
    tabela.sort(key=lambda x: (-x["pontos"], x["golsContra"] - x["golsPro"], -x["golsPro"]))
    for posicao, linha_tabela in enumerate(tabela, start=1):
        linha_tabela["posicao"] = posicao
    return tabela


def _uso(dbs: Sequence[Mapping[str, Any]]) -> dict[int, list[_Uso]]:
    """Linhas de TtHG com minutos, por jogador, em ordem de data."""
    tabela = find_table(dbs, "TtHG")
    _exigir(tabela is not None and all(campo in tabela.fields for campo in CAMPOS_TTHG),
            "tabela TtHG não reconhecida")
    uso: dict[int, list[_Uso]] = {}
    for _, linha in tabela.active():
        jogador, quando, minutos, nota, posicao = (tabela.get(linha, campo) for campo in CAMPOS_TTHG)
        if minutos > 0:          # gravados como minutos + 1; nota como nota + 1
            uso.setdefault(jogador, []).append(_Uso(
                _data(quando + 20080101), minutos - 1, nota - 1 if 2 <= nota <= 11 else None, posicao))
    return {jogador: sorted(linhas, key=lambda x: x.data) for jogador, linhas in uso.items()}


def _registros_dos_jogadores(p: bytes, clube: int) -> dict[int, _Registro]:
    o = _secao(p, b"mflp")
    um, times, time1, um1, time2, um2, quantidade = _ler("<BIIBIBI", p, o)
    _exigir((um, times, time1, um1, time2, um2) == (1, 1, clube, 1, clube, 1) and 0 < quantidade < 100,
            "lista de jogadores: cabeçalho")
    o += 19
    registros = {}
    for _ in range(quantidade):
        marca1, jogador, _, _, marca2, *notas, marca3, jogos = _ler("<BIIBB10fBI", p, o)
        _exigir(marca1 == marca2 == marca3 == 1 and jogos < 200 and jogador not in registros,
                "lista de jogadores: registro")
        _exigir(all(0 <= nota <= 10.01 for nota in notas), "lista de jogadores: notas")
        o += 56
        lista = []
        for _ in range(jogos):
            marca, gols, assistencias, _, sem_sofrer = _ler("<5B", p, o)
            _exigir(marca == 1 and gols < 30 and assistencias < 30 and sem_sofrer < 2,
                    "lista de jogadores: partida")
            lista.append((gols, assistencias, bool(sem_sofrer)))
            o += 5
        fim = _ler("<BBBBIBIIB", p, o)
        _exigir(fim[0] == jogos and fim[3] == 1, "lista de jogadores: fim do registro")
        o += 18
        registros[jogador] = _Registro(tuple(notas), lista)
    _exigir(_ler("<B", p, o)[0] in (0, 1), "lista de jogadores: fim")
    return registros


def _atuacoes_do_jogador(registro: _Registro, uso: Sequence[_Uso],
                         ordem: Mapping[str, int]) -> dict[str, dict[str, Any]] | None:
    """Atuações por data, ou None se a lista do jogador e a TtHG não concordam.

    A lista não tem datas: elas vêm da TtHG. Quando a TtHG está cheia, só as partidas mais recentes da
    lista têm data, e as anteriores ficam de fora.
    """
    datadas = [x for x in uso if x.data in ordem]
    total = len(registro.jogos)
    cheia = len(uso) >= LINHAS_TTHG and len(datadas) == len(uso)
    if len({x.data for x in datadas}) != len(datadas) or not (
            len(datadas) == total or (cheia and len(datadas) < total)):
        return None
    atuacoes = {}
    for (gols, assistencias, sem_sofrer), linha in zip(registro.jogos[total - len(datadas):], datadas):
        indice = NOTAS_EXATAS - len(ordem) + ordem[linha.data]      # posição entre as dez últimas
        exata = round(registro.notas[indice], 2) if indice >= 0 else None
        if exata is not None and linha.nota is not None and abs(exata - linha.nota) > 0.51:
            return None
        # Sem nota em TtHG, o 5,0 da lista pode ser só o preenchimento de quem não atuou.
        usar_exata = exata is not None and exata >= 1 and not (linha.nota is None and exata == 5.0)
        atuacoes[linha.data] = {
            "minutos": linha.minutos, "gols": gols, "assistencias": assistencias,
            "semSofrerGol": sem_sofrer,
            "nota": exata if usar_exata else None if linha.nota is None else float(linha.nota),
            "notaExata": usar_exata, "posicao": linha.posicao,
        }
    return atuacoes


class _Atuacoes(NamedTuple):
    por_data: dict[str, list[dict[str, Any]]]
    incompletos: list[int]
    datas_incompletas: set[str]
    avisos: list[str]


def _atuacoes(registros: Mapping[int, _Registro], uso: Mapping[int, list[_Uso]],
              jogos: Sequence[_Jogo], sem_dono: set[str]) -> _Atuacoes:
    """Junta a lista de cada jogador à TtHG e anota tudo o que ficou de fora."""
    ordem = {jogo.data: indice for indice, jogo in enumerate(jogos)}
    nao_lidos = {jogo.data for jogo in jogos if not jogo.encerrado}
    por_data: dict[str, list[dict[str, Any]]] = {jogo.data: [] for jogo in jogos}
    incompletos: set[int] = set()
    datas_incompletas: set[str] = set()
    com_jogos = divergentes = antigas = 0
    sem_fechar = 0                  # jogadores com partidas que não foi possível ler

    for jogador, registro in sorted(registros.items()):
        linhas = uso.get(jogador, [])
        datadas = [linha.data for linha in linhas if linha.data in ordem]
        total = len(registro.jogos)
        com_jogos += bool(total)
        do_jogador = _atuacoes_do_jogador(registro, linhas, ordem)
        if do_jogador is None:
            divergentes += bool(total)
            sem_fechar += 1
            incompletos.add(jogador)
            # Com mais jogos na lista do que datas, não dá para saber quais faltam.
            datas_incompletas.update(ordem if total > len(datadas) else datadas)
            continue
        if total > len(do_jogador):         # limite da TtHG: pode ter jogado qualquer partida anterior
            antigas += 1
            incompletos.add(jogador)
            datas_incompletas.update(data for data in ordem if data < min(do_jogador, default="9999"))
        for quando, atuacao in do_jogador.items():
            if quando in nao_lidos:
                incompletos.add(jogador)
            else:
                por_data[quando].append({"id": jogador} | atuacao)

    # Quem jogou num dia nosso e já não está na lista (saiu do clube, por exemplo).
    for jogador, linhas in sorted(uso.items()):
        datas = {linha.data for linha in linhas if linha.data in ordem}
        if jogador not in registros and datas:
            sem_fechar += 1
            incompletos.add(jogador)
            datas_incompletas.update(datas)

    _exigir(divergentes * 2 <= com_jogos, "as atuações de mais da metade do elenco não batem com as partidas")

    avisos = [f"O jogo de {date.fromisoformat(data):%d/%m/%Y} não pôde ser lido e ficou de fora."
              for data in sorted(nao_lidos | sem_dono)]
    if sem_fechar:
        avisos.append(f"Há partidas de {sem_fechar} {'jogador' if sem_fechar == 1 else 'jogadores'} "
                      "que não foi possível ler. Os totais aparecem como parciais.")
    if antigas:
        avisos.append("O jogo só guarda 15 partidas por jogador: as mais antigas ficaram de fora. "
                      "Importe o save com mais frequência.")
    return _Atuacoes(por_data, sorted(incompletos), datas_incompletas, avisos)


def _tipo(competicao: int, liga: int, arvore: Mapping[int, _No]) -> str:
    if competicao == liga:
        return "liga"
    no = arvore[competicao]
    return "amistoso" if no.codigo == "CRTR" or no.nome.startswith("cm_pst_") else "copa"


def _nome_da_competicao(no: _No) -> str | None:
    if no.nome.startswith("cm_pst_"):       # todos os torneios usam o mesmo código
        return TORNEIOS.get(no.nome, NOME_DE_TORNEIO)
    return NOMES_COMPETICOES.get(no.codigo)


def _nao_lidos(jogos: Sequence[_Jogo], sem_dono: set[str], liga: int,
               arvore: Mapping[int, _No]) -> list[dict[str, Any]]:
    """`jogos` que não serão exportados, com os ilegíveis que podem ser do clube (tipo desconhecido)."""
    saida = [{"data": jogo.data, "tipo": _tipo(jogo.competicao, liga, arvore)} for jogo in jogos]
    saida += [{"data": data, "tipo": None} for data in sem_dono]
    return sorted(saida, key=lambda jogo: jogo["data"])[:MAXIMO_NAO_LIDOS]


def ler_estatisticas(payload: bytes, dbs: Sequence[Mapping[str, Any]], clube_id: int,
                     nomes_clubes: Mapping[int, str]) -> Estatisticas:
    """Estatísticas da temporada do clube `clube_id` (id real).

    `dbs` são as tabelas já decodificadas de `payload` e `nomes_clubes`, o mapa de id bruto para nome.
    Levanta EstruturaInesperada quando o formato não é o conhecido.
    """
    motor = _secao(payload, b"mecf")
    arvore = _competicoes(payload, motor)
    linhas = _linhas_da_classificacao(payload, motor)
    grupo, liga = _grupo_da_liga(arvore, linhas, clube_id)
    jogos, sem_dono = _jogos_do_clube(payload, motor, arvore, linhas, clube_id)
    try:
        lidas = _atuacoes(_registros_dos_jogadores(payload, clube_id), _uso(dbs), jogos, sem_dono)
    except EstruturaInesperada as erro:         # os jogos já foram lidos: o site precisa saber quais
        raise EstruturaInesperada(str(erro), _nao_lidos(jogos, sem_dono, liga, arvore)) from erro

    partidas = []
    for jogo in jogos:
        if not jogo.encerrado:
            continue
        em_casa = jogo.casa == clube_id
        adversario = jogo.fora if em_casa else jogo.casa
        no = arvore[jogo.competicao]
        atuacoes = lidas.por_data[jogo.data]
        gols_pro = jogo.gols_casa if em_casa else jogo.gols_fora
        partidas.append({
            "chave": f"{jogo.data}:{no.codigo}:{adversario}",
            "data": jogo.data,
            "competicao": no.codigo,
            "competicaoNome": _nome_da_competicao(no),
            "tipo": _tipo(jogo.competicao, liga, arvore),
            "rodada": jogo.rodada or None,
            "mando": "casa" if em_casa else "fora",
            "adversarioId": adversario,
            "adversario": _nome_do_clube(nomes_clubes, adversario),
            "golsPro": gols_pro,
            "golsContra": jogo.gols_fora if em_casa else jogo.gols_casa,
            "atuacoesCompletas": jogo.data not in lidas.datas_incompletas
            and sum(atuacao["gols"] for atuacao in atuacoes) >= gols_pro,
            "atuacoes": atuacoes,
        })
    return Estatisticas(partidas, _classificacao(linhas, grupo, nomes_clubes), lidas.incompletos,
                        _nao_lidos([x for x in jogos if not x.encerrado], sem_dono, liga, arvore),
                        tuple(aviso[:TAMANHO_AVISO] for aviso in lidas.avisos[:MAXIMO_AVISOS]))


def ler_proximos_jogos(payload: bytes, clube_id: int, nomes_clubes: Mapping[int, str],
                       data_carreira: str) -> list[dict[str, Any]]:
    """Jogos marcados do clube, em ordem de data. Só entram os que já têm os dois times definidos."""
    motor = _secao(payload, b"mecf")
    arvore = _competicoes(payload, motor)
    linhas = _linhas_da_classificacao(payload, motor)
    _, liga = _grupo_da_liga(arvore, linhas, clube_id)
    proximos = []
    for posicao in _registros_de_partidas(payload, motor):
        fase, rodada, quando, _, casa, _, _, fora, _, _, estado, _ = _ler("<HBIHHBBHBBBB", payload, posicao + 3)
        if fase == SEM_FASE or estado != ESTADO_POR_JOGAR or max(casa, fora) >= len(linhas):
            continue
        mandante, visitante = linhas[casa].time, linhas[fora].time
        if clube_id not in (mandante, visitante) or min(mandante, visitante) <= 0:
            continue
        data = _data(quando)
        if data < data_carreira:
            continue
        competicao = _competicao_de(arvore, fase)
        _exigir(competicao is not None and arvore[competicao].codigo, "partida sem competição")
        em_casa = mandante == clube_id
        adversario = visitante if em_casa else mandante
        proximos.append({
            "data": data, "competicao": arvore[competicao].codigo,
            "competicaoNome": _nome_da_competicao(arvore[competicao]),
            "tipo": _tipo(competicao, liga, arvore), "rodada": rodada or None,
            "mando": "casa" if em_casa else "fora", "adversarioId": adversario,
            "adversario": _nome_do_clube(nomes_clubes, adversario),
        })
    proximos.sort(key=lambda jogo: jogo["data"])
    _exigir(len({jogo["data"] for jogo in proximos}) == len(proximos), "dois jogos marcados na mesma data")
    return proximos


def ler_financas(payload: bytes, clube_id: int) -> Financas:
    """Orçamento do clube `clube_id` (id real). Levanta EstruturaInesperada se não reconhecer."""
    inicio = _secao(payload, b"mnft")
    fim = payload.find(b"\x01\x04\x00\x00\x00mvmt\x01", inicio)
    _exigir(fim >= 0, "finanças: fim da seção não encontrado")
    blocos = []
    for achado in re.finditer(rb"\x01\x01\x01(?=.{24}\x01)", payload[inicio:fim], re.S):
        bloco = inicio + achado.end()
        valor, inicial = _ler("<QQ", payload, bloco)
        # O valor do clube se repete depois do orçamento atual, seguido do id do time.
        repetido = payload.find(struct.pack("<Q", valor), bloco + 41, bloco + 80)
        if valor > 10**6 and repetido >= 0:
            atual, = _ler("<Q", payload, bloco + 33)
            time, = _ler("<I", payload, repetido + 8)
            blocos.append((time, inicial, atual))
    _exigir(len(blocos) == 1, f"finanças: esperava 1 bloco, achei {len(blocos)}")
    time, inicial, atual = blocos[0]
    _exigir(time == clube_id and inicial <= VERBA_MAXIMA and atual <= VERBA_MAXIMA,
            "finanças: bloco de outro clube ou valor impossível")
    # A verba semanal de salários da tela é a verba dividida por 52, para baixo (conferido na tela de
    # finanças em 25/12/2026). Não há campo próprio no save.
    return Financas(atual, inicial, atual // SEMANAS_POR_ANO)
