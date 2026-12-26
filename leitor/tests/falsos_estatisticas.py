"""Construtor de um save inventado com as seções de estatísticas (mecf, mflp) e a tabela TtHG.

O layout é o descrito em estatisticas.py. As tabelas são completadas com registros vazios porque o
leitor só reconhece uma tabela com pelo menos 500 registros.
"""
import struct

from falsos import TabelaFalsa

CLUBE = 900                 # id real do clube do usuário
RIVAL, TERCEIRO = 901, 902
NOMES = {901: "Clube do Usuário Inventado", 902: "Rival Inventado", 903: "Terceiro Inventado"}  # id bruto
REGISTROS = 520

# Nós da árvore de competições: (tipo, pai, código, nome). O nó 0 é a raiz.
PAIS, LIGA, FASE_LIGA, GRUPO_LIGA = 1, 2, 3, 4
COPA, FASE_COPA, GRUPO_COPA = 5, 6, 7
TORNEIO, FASE_TORNEIO, GRUPO_TORNEIO = 8, 9, 10
COMPETICOES = {
    PAIS: (2, 0, "FRA", "NationName_18"),
    LIGA: (3, PAIS, "C54", "TrophyName_Abbr15_54"),
    FASE_LIGA: (4, LIGA, "S1", "FCE_League_Stage"),
    GRUPO_LIGA: (5, FASE_LIGA, "G1", ""),
    COPA: (3, PAIS, "C999", "TrophyName_Abbr15_999"),
    FASE_COPA: (4, COPA, "R1", "FCE_Round_1"),
    GRUPO_COPA: (5, FASE_COPA, "G1", ""),
    TORNEIO: (3, PAIS, "CRTR", "cm_pst_inventado"),
    FASE_TORNEIO: (4, TORNEIO, "S1", "FCE_Group_Stage"),
    GRUPO_TORNEIO: (5, FASE_TORNEIO, "G1", ""),
}
# Linhas da classificação, pelo índice usado nas partidas: (grupo, time).
LINHAS = ((GRUPO_LIGA, CLUBE), (GRUPO_LIGA, RIVAL), (GRUPO_LIGA, TERCEIRO), (GRUPO_COPA, CLUBE),
          (GRUPO_COPA, RIVAL), (GRUPO_TORNEIO, CLUBE), (GRUPO_TORNEIO, TERCEIRO))


def partida(data, fase=FASE_LIGA, casa=0, fora=1, placar=(0, 0), estado=1, rodada=1):
    return dict(data=data, fase=fase, casa=casa, fora=fora, placar=placar, estado=estado, rodada=rodada)


def atuacao(data, gols=0, assistencias=0, ssg=0, minutos=90, nota=7, posicao=12):
    return dict(data=data, gols=gols, assistencias=assistencias, ssg=ssg, minutos=minutos, nota=nota,
                posicao=posicao)


def _secao(tag, corpo):
    return b"\x01\x04\x00\x00\x00" + tag + b"\x01" + corpo


def _competicoes():
    saida = bytearray()
    for i in range(REGISTROS):
        tipo, pai, codigo, nome = COMPETICOES.get(i, (0, 0, "FIFA" if i == 0 else "", ""))
        ident = i if i in COMPETICOES else 0
        saida += struct.pack("<BHHBH7s33sB", 1, i, ident, tipo, pai, codigo.encode(), nome.encode(), 0)
    return bytes(saida)


def _times(clube):
    return [(grupo, clube if time == CLUBE else time) for grupo, time in LINHAS]


def _classificacao(resultados, linhas):
    saida = bytearray()
    for i in range(REGISTROS):
        grupo, time = linhas[i] if i < len(linhas) else (0, -1)
        casa, fora, pontos = resultados.get(i, ((0,) * 5, (0,) * 5, 0))
        saida += struct.pack("<BHHiB10BHB", 1, i, grupo, time, 0, *casa, *fora, pontos, 0xFF)
    return bytes(saida)


def _partidas(partidas):
    saida = bytearray()
    for i in range(REGISTROS):
        x = partidas[i] if i < len(partidas) else partida(20260101, fase=0xFFFF, estado=0, rodada=0)
        saida += struct.pack("<BHHBIHHBBHBBBB", 1, i, x["fase"], x["rodada"], x["data"], 2000, x["casa"],
                             x["placar"][0], 0, x["fora"], x["placar"][1], 0, x["estado"], 0)
    return bytes(saida)


def _jogadores(clube, jogadores, notas_do_time):
    saida = bytearray(struct.pack("<BIIBIBI", 1, 1, clube, 1, clube, 1, len(jogadores)))
    for ident, atuacoes in jogadores.items():
        saida += struct.pack("<BIIBB10fBI", 1, ident, 0, 0, 1, *notas_do_time.get(ident, [5.0] * 10), 1,
                             len(atuacoes))
        for a in atuacoes:
            saida += struct.pack("<5B", 1, a["gols"], a["assistencias"], 0, a["ssg"])
        saida += struct.pack("<BBBBIBIIB", len(atuacoes) % 256, 0, 0, 1, 20260901, 0, 0, 0, 0)
    return bytes(saida + b"\x00")


def _resultados(partidas):
    """Soma V, E, D, gols e pontos das partidas encerradas da liga."""
    acumulado = {i: ([0] * 5, [0] * 5) for i in range(len(LINHAS))}
    for x in partidas:
        if x["estado"] not in (1, 2) or x["fase"] != FASE_LIGA:
            continue
        for lado, (linha, pro, contra) in enumerate(((x["casa"], *x["placar"]), (x["fora"], *x["placar"][::-1]))):
            campo = acumulado[linha][lado]
            campo[0 if pro > contra else 1 if pro == contra else 2] += 1
            campo[3] += pro
            campo[4] += contra
    return {i: (tuple(c), tuple(f), 3 * (c[0] + f[0]) + c[1] + f[1]) for i, (c, f) in acumulado.items()}


def financas(clube, atual=2_600_000, inicial=2_600_000, valor=10_000_000, antes=bytes(40)):
    """Seção mnft com o bloco do clube do usuário depois de `antes`, seguida da marca de mvmt."""
    bloco = (b"\x01\x01\x01" + struct.pack("<QQQ", valor, inicial, 4_000_000) + b"\x01" + bytes(8)
             + struct.pack("<Q", atual) + bytes(12) + struct.pack("<QI", valor, clube))
    return _secao(b"mnft", antes + bloco + bytes(40)) + _secao(b"mvmt", bytes(8))


def montar(partidas, jogadores, notas_exatas=None, clube=CLUBE, linhas_tthg=None):
    """Devolve (payload, dbs). `jogadores` é {id: [atuacao, ...]} em ordem de data.

    `notas_exatas` é {(id, data): nota}; sem ela, a nota exata é a mesma de TtHG. `linhas_tthg`
    limita quantas linhas recentes cada jogador tem em TtHG (o jogo guarda 15).
    """
    times = _times(clube)
    encerradas = sorted(x["data"] for x in partidas
                        if x["estado"] != 0
                        and clube in [times[i][1] for i in (x["casa"], x["fora"]) if i < len(times)])
    notas_do_time = {}
    for ident, atuacoes in jogadores.items():
        dez = [5.0] * 10
        for a in atuacoes:
            data = a["data"]
            indice = 10 - len(encerradas) + encerradas.index(data) if data in encerradas else -1
            if indice >= 0:
                dez[indice] = (notas_exatas or {}).get((ident, data), float(a["nota"]))
        notas_do_time[ident] = dez

    linhas = []
    for ident, atuacoes in jogadores.items():
        for a in atuacoes[-linhas_tthg:] if linhas_tthg else atuacoes:
            linhas.append(dict(ykFq=ident, HBfc=a["data"] - 20080101, Amxm=a["minutos"] + 1,
                               Xxmh=a["nota"] + 1, vjla=a["posicao"]))
    tabela = TabelaFalsa(*linhas)
    tabela.fields = dict.fromkeys(("ykFq", "HBfc", "Amxm", "Xxmh", "vjla"))

    motor = _competicoes() + _classificacao(_resultados(partidas), times) + _partidas(partidas)
    payload = (b"inicio" + _secao(b"mecf", motor) + _secao(b"mflp", _jogadores(clube, jogadores, notas_do_time))
               + b"fim")
    return payload, [{"TtHG": tabela}]
