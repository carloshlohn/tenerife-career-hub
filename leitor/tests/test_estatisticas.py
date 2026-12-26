"""Testes das estatísticas, só com dados inventados.

O teste local usa TENERIFE_SAVE_JOGADO e os valores esperados de TENERIFE_GABARITO.
"""
import json
import os
from pathlib import Path

import pytest

from falsos_estatisticas import (CLUBE, FASE_COPA, FASE_LIGA, FASE_TORNEIO, NOMES, RIVAL, TERCEIRO, atuacao, financas,
                                 montar, partida)
from tenerife_leitor.estatisticas import EstruturaInesperada, ler_estatisticas, ler_financas, ler_proximos_jogos


def ler(payload, dbs, clube=CLUBE):
    return ler_estatisticas(payload, dbs, clube, NOMES)


def temporada_curta():
    """Um torneio de pré-temporada, um jogo de liga, uma copa com prorrogação e um jogo por jogar."""
    partidas = [
        partida(20260801, fase=FASE_TORNEIO, casa=6, fora=5, placar=(0, 3)),
        partida(20260808, placar=(2, 0), rodada=1),
        partida(20260812, fase=FASE_COPA, casa=4, fora=3, placar=(1, 2), estado=2),
        partida(20260815, casa=1, fora=2, placar=(1, 1)),            # sem o clube do usuário
        partida(20260822, casa=2, fora=0, estado=0, rodada=2),       # não encerrada
    ]
    jogadores = {
        10: [atuacao(20260801, gols=1, assistencias=2), atuacao(20260808, gols=2, ssg=1, nota=8),
             atuacao(20260812, assistencias=1, minutos=120, posicao=25)],
        11: [atuacao(20260808, ssg=1, minutos=1, nota=6, posicao=28)],
        12: [],                                                      # não jogou
    }
    return partidas, jogadores


def test_partidas_com_tipo_mando_adversario_e_atuacoes():
    partidas, jogadores = temporada_curta()

    saida = ler(*montar(partidas, jogadores, notas_exatas={(10, 20260808): 8.3}))

    assert (saida.avisos, saida.nao_lidos) == ((), [])
    amistoso, liga, copa = saida.partidas
    assert amistoso["tipo"] == "amistoso"
    assert (amistoso["competicao"], amistoso["competicaoNome"]) == ("CRTR", "Torneio de pré-temporada")
    assert (amistoso["mando"], amistoso["adversarioId"], amistoso["golsPro"], amistoso["golsContra"]) == (
        "fora", TERCEIRO, 3, 0)
    assert liga == {
        "chave": "2026-08-08:C54:901", "data": "2026-08-08", "competicao": "C54",
        "competicaoNome": "LaLiga Hypermotion", "tipo": "liga", "rodada": 1, "mando": "casa",
        "adversarioId": RIVAL, "adversario": "Rival Inventado", "golsPro": 2, "golsContra": 0,
        "atuacoesCompletas": True,
        "atuacoes": [
            {"id": 10, "minutos": 90, "gols": 2, "assistencias": 0, "semSofrerGol": True, "nota": 8.3,
             "notaExata": True, "posicao": 12},
            {"id": 11, "minutos": 1, "gols": 0, "assistencias": 0, "semSofrerGol": True, "nota": 6.0,
             "notaExata": True, "posicao": 28},
        ],
    }
    assert (copa["tipo"], copa["competicao"], copa["competicaoNome"]) == ("copa", "C999", None)
    assert (copa["golsPro"], copa["golsContra"], copa["atuacoes"][0]["minutos"]) == (2, 1, 120)
    assert all(a["id"] != 12 for p in saida.partidas for a in p["atuacoes"])


def test_classificacao_so_da_liga_do_clube_na_ordem_de_pontos():
    saida = ler(*montar(*temporada_curta()))

    assert [(x["posicao"], x["clubeId"], x["pontos"]) for x in saida.classificacao] == [
        (1, CLUBE, 3), (2, TERCEIRO, 1), (3, RIVAL, 1)]
    assert saida.classificacao[0] == {
        "clubeId": CLUBE, "clube": "Clube do Usuário Inventado", "posicao": 1, "jogos": 1, "vitorias": 1,
        "empates": 0, "derrotas": 0, "golsPro": 2, "golsContra": 0, "pontos": 3}


def doze_jogos(gols_no_primeiro=1):
    datas = [20260801 + i for i in range(12)]
    partidas = [partida(data, placar=(1, 0), rodada=i + 1) for i, data in enumerate(datas)]
    atuacoes = [atuacao(data, gols=gols_no_primeiro if i == 0 else 0) for i, data in enumerate(datas)]
    return partidas, {10: atuacoes}


def test_fora_das_dez_ultimas_a_nota_e_a_arredondada():
    partidas, jogadores = doze_jogos()
    exatas = {(10, a["data"]): 6.8 for a in jogadores[10]}

    saida = ler(*montar(partidas, jogadores, notas_exatas=exatas))

    notas = [(p["atuacoes"][0]["nota"], p["atuacoes"][0]["notaExata"]) for p in saida.partidas]
    assert notas == [(7.0, False)] * 2 + [(6.8, True)] * 10


def test_sem_nota_nenhuma_fica_nula():
    partidas, jogadores = doze_jogos()
    jogadores[10][0]["nota"] = 0

    primeira = ler(*montar(partidas, jogadores)).partidas[0]["atuacoes"][0]

    assert (primeira["nota"], primeira["notaExata"]) == (None, False)


def test_depois_de_15_linhas_as_partidas_antigas_ficam_de_fora():
    datas = [20260801 + i for i in range(17)]
    partidas = [partida(data) for data in datas]
    jogadores = {10: [atuacao(data, gols=i % 3) for i, data in enumerate(datas)]}

    saida = ler(*montar(partidas, jogadores, linhas_tthg=15))

    assert [len(p["atuacoes"]) for p in saida.partidas] == [0, 0] + [1] * 15
    assert [p["atuacoes"][0]["gols"] for p in saida.partidas[2:]] == [i % 3 for i in range(2, 17)]
    assert saida.incompletos == [10]
    assert [p["atuacoesCompletas"] for p in saida.partidas] == [False] * 2 + [True] * 15
    assert "mais antigas" in saida.avisos[0]


def test_jogador_que_nao_fecha_fica_sem_atuacoes_e_gera_aviso():
    partidas, jogadores = temporada_curta()
    payload, dbs = montar(partidas, jogadores)
    tabela = dbs[0]["TtHG"]
    tabela.linhas = tuple(x for x in tabela.linhas if x["ykFq"] != 11)

    saida = ler(payload, dbs)

    assert {a["id"] for p in saida.partidas for a in p["atuacoes"]} == {10}
    assert len(saida.avisos) == 1 and "1 jogador" in saida.avisos[0]
    assert saida.incompletos == [11]
    # A lista diz um jogo e nenhuma linha o data: pode ser qualquer um.
    assert [p["atuacoesCompletas"] for p in saida.partidas] == [False, False, False]


def test_temporada_sem_jogos():
    saida = ler(*montar([], {10: [], 11: []}))
    assert saida.partidas == []
    assert [x["jogos"] for x in saida.classificacao] == [0, 0, 0]


def titulares_e_reserva(estado_do_primeiro):
    """Doze jogos; onze titulares em todos e um reserva num só, que não é o primeiro."""
    datas = [20260801 + i for i in range(12)]
    partidas = [partida(data, estado=estado_do_primeiro if i == 0 else 1) for i, data in enumerate(datas)]
    jogadores = {ident: [atuacao(data) for data in datas] for ident in range(10, 21)}
    jogadores[30] = [atuacao(datas[5], minutos=20, nota=6)]
    return partidas, jogadores


def test_jogo_em_estado_desconhecido_nao_apaga_quem_jogou_nele():
    partidas, jogadores = titulares_e_reserva(estado_do_primeiro=3)

    saida = ler(*montar(partidas, jogadores, notas_exatas={(10, 20260803): 6.8}))

    assert [p["data"] for p in saida.partidas] == [f"2026-08-{dia:02}" for dia in range(2, 13)]
    assert [len(p["atuacoes"]) for p in saida.partidas] == [11] * 4 + [12] + [11] * 6
    assert saida.incompletos == list(range(10, 21))          # o reserva não jogou o que ficou de fora
    assert all(p["atuacoesCompletas"] for p in saida.partidas)
    assert any("01/08/2026" in aviso for aviso in saida.avisos)
    segundo, terceiro = (p["atuacoes"][0] for p in saida.partidas[:2])
    assert (segundo["nota"], segundo["notaExata"]) == (7.0, False)       # fora das dez últimas
    assert (terceiro["nota"], terceiro["notaExata"]) == (6.8, True)


def test_jogo_por_jogar_nao_conta():
    partidas, jogadores = titulares_e_reserva(estado_do_primeiro=1)
    partidas.append(partida(20260901, estado=0))

    saida = ler(*montar(partidas, jogadores))

    assert (len(saida.partidas), saida.incompletos, saida.avisos) == (12, [], ())


def test_linha_fora_da_faixa_em_jogo_encerrado():
    partidas, jogadores = temporada_curta()
    partidas.append(partida(20260830, fase=FASE_COPA, casa=600, fora=601))
    with pytest.raises(EstruturaInesperada):
        ler(*montar(partidas, jogadores))


@pytest.mark.parametrize(("casa", "fora"), [(600, 601), (4, 600)])
def test_jogo_em_estado_desconhecido_com_indice_invalido_gera_aviso(casa, fora):
    partidas = [partida(20260808), partida(20260830, casa=casa, fora=fora, estado=3)]

    saida = ler(*montar(partidas, {10: [atuacao(20260808)]}))

    assert [p["data"] for p in saida.partidas] == ["2026-08-08"]
    assert len(saida.avisos) == 1 and "30/08/2026" in saida.avisos[0]


def test_jogo_nosso_com_o_adversario_invalido_conta_para_quem_jogou():
    partidas = [partida(20260808), partida(20260830, casa=0, fora=600, estado=3)]

    saida = ler(*montar(partidas, {10: [atuacao(20260808), atuacao(20260830)]}))

    assert (len(saida.partidas), saida.incompletos) == (1, [10])
    assert any("30/08/2026" in aviso for aviso in saida.avisos)


@pytest.mark.parametrize(("fase", "casa", "fora", "tipo"), [
    (FASE_LIGA, 0, 1, "liga"), (FASE_COPA, 4, 3, "copa"), (FASE_TORNEIO, 6, 5, "amistoso"),
    (FASE_LIGA, 600, 601, None),                  # não dá para saber se é do clube
])
def test_jogos_nao_lidos_saem_estruturados(fase, casa, fora, tipo):
    partidas = [partida(20260808), partida(20260830, fase=fase, casa=casa, fora=fora, estado=3)]

    saida = ler(*montar(partidas, {10: [atuacao(20260808)]}))

    assert saida.nao_lidos == [{"data": "2026-08-30", "tipo": tipo}]


def test_jogos_nao_lidos_respeitam_o_teto_de_100():
    datas = [20260100 + mes * 100 + dia for mes in range(1, 6) for dia in range(1, 26)]
    saida = ler(*montar([partida(data, estado=3) for data in datas], {10: []}))
    assert len(saida.nao_lidos) == 100


def sem_linhas(dbs, *jogadores):
    tabela = dbs[0]["TtHG"]
    tabela.linhas = tuple(x for x in tabela.linhas if x["ykFq"] not in jogadores)


@pytest.mark.parametrize(("divergentes", "degrada"), [((10,), False), ((10, 11), False), ((10, 11, 12), True)])
def test_mais_da_metade_divergente_esvazia_tudo(divergentes, degrada):
    jogadores = {ident: [atuacao(20260808)] for ident in (10, 11, 12, 13)}
    payload, dbs = montar([partida(20260808)], jogadores)
    sem_linhas(dbs, *divergentes)

    if degrada:
        with pytest.raises(EstruturaInesperada) as erro:
            ler(payload, dbs)
        assert erro.value.nao_lidos == [{"data": "2026-08-08", "tipo": "liga"}]
    else:
        assert ler(payload, dbs).incompletos == list(divergentes)


@pytest.mark.parametrize(("placar", "completas"), [((2, 0), True), ((3, 0), False)])
def test_gols_que_faltam_nas_atuacoes(placar, completas):
    saida = ler(*montar([partida(20260808, placar=placar)], {10: [atuacao(20260808, gols=2)]}))
    assert saida.partidas[0]["atuacoesCompletas"] is completas
    assert saida.incompletos == []


def test_o_preenchimento_de_quem_nao_tem_nota_nao_vira_nota_exata():
    payload, dbs = montar([partida(20260808)], {10: [atuacao(20260808, minutos=1, nota=-1)]},
                          notas_exatas={(10, 20260808): 5.0})

    primeira = ler(payload, dbs).partidas[0]["atuacoes"][0]

    assert (primeira["minutos"], primeira["nota"], primeira["notaExata"]) == (1, None, False)


def linha_tthg(jogador, data, nota=7):
    return dict(ykFq=jogador, HBfc=data - 20080101, Amxm=91, Xxmh=nota + 1, vjla=12)


def test_contratado_no_meio_da_temporada():
    partidas = [partida(20260808), partida(20260815)]
    jogadores = {10: [atuacao(20260808), atuacao(20260815)], 11: [atuacao(20260815)], 12: []}
    payload, dbs = montar(partidas, jogadores)
    dbs[0]["TtHG"].linhas += (linha_tthg(11, 20260809),)          # pelo clube antigo, em outro dia

    saida = ler(payload, dbs)

    assert (saida.incompletos, saida.avisos) == ([], ())

    dbs[0]["TtHG"].linhas += (linha_tthg(12, 20260808),)          # pelo clube antigo, no nosso dia
    saida = ler(payload, dbs)

    assert saida.incompletos == [12]
    assert [p["atuacoesCompletas"] for p in saida.partidas] == [False, True]


def test_quem_saiu_da_lista_deixa_o_jogo_incompleto():
    payload, dbs = montar([partida(20260808), partida(20260815)], {10: [atuacao(20260808), atuacao(20260815)]})
    dbs[0]["TtHG"].linhas += (linha_tthg(99, 20260815),)

    saida = ler(payload, dbs)

    assert saida.incompletos == [99]
    assert [p["atuacoesCompletas"] for p in saida.partidas] == [True, False]


def trocar(antigo, novo):
    return lambda payload, dbs: (payload.replace(antigo, novo, 1), dbs)


def sem_tabela(payload, dbs):
    return payload, [{}]


def campo_ausente(payload, dbs):
    dbs[0]["TtHG"].fields.pop("vjla")
    return payload, dbs


def data_invalida(payload, dbs):
    dbs[0]["TtHG"].linhas[0]["HBfc"] = 9999      # dia zero
    return payload, dbs


def nada_fecha(payload, dbs):
    dbs[0]["TtHG"].linhas = ()
    return payload, dbs


@pytest.mark.parametrize("estrago", [
    trocar(b"mecf", b"mecX"),
    trocar(b"mflp", b"mflX"),
    trocar(b"FIFA", b"FIFX"),                                    # competições irreconhecíveis
    trocar(b"FCE_League_Stage", b"FCE_Outra_Coisa\0"),           # clube sem liga
    lambda payload, dbs: (payload + payload, dbs),               # seções repetidas
    sem_tabela, campo_ausente, data_invalida, nada_fecha,
])
def test_estrutura_desconhecida(estrago):
    with pytest.raises(EstruturaInesperada):
        ler(*estrago(*montar(*temporada_curta())))


def test_sem_chegar_aos_jogos_nao_ha_o_que_listar():
    payload, dbs = montar(*temporada_curta())
    with pytest.raises(EstruturaInesperada) as erro:
        ler(payload.replace(b"mecf", b"mecX"), dbs)
    assert erro.value.nao_lidos == []


def test_save_de_outro_clube_na_secao_de_jogadores():
    with pytest.raises(EstruturaInesperada):
        ler(*montar(*temporada_curta()), clube=RIVAL)


def test_arquivo_truncado_nunca_estoura():
    payload, dbs = montar(*temporada_curta())
    inicio_jogadores = payload.index(b"mflp")
    cortes = [0, 10, 100, 30_000, 40_000, *range(inicio_jogadores - 40, len(payload) - 4, 3)]
    for corte in cortes:
        with pytest.raises(EstruturaInesperada):
            ler(payload[:corte], dbs)


def test_bytes_adulterados_na_secao_de_jogadores_so_dao_erro_conhecido():
    payload, dbs = montar(*temporada_curta())
    for posicao in range(payload.index(b"mflp"), len(payload)):
        estragado = payload[:posicao] + b"\xff" + payload[posicao + 1:]
        try:
            ler(estragado, dbs)
        except EstruturaInesperada:
            pass


def test_verbas_com_a_salarial_sendo_a_atual_por_52():
    lidas = ler_financas(financas(CLUBE, atual=2_600_051, inicial=3_000_000), CLUBE)

    assert (lidas.verba, lidas.verba_inicial, lidas.verba_salarial) == (2_600_051, 3_000_000, 50_000)


@pytest.mark.parametrize("payload", [
    b"",
    financas(RIVAL),                                             # bloco de outro clube
    financas(CLUBE, atual=2**64 - 5),                            # valor impossível
    financas(CLUBE, valor=10),                                   # nenhum bloco reconhecível
    financas(CLUBE).replace(b"mvmt", b"mvmX"),
    financas(CLUBE) + financas(CLUBE),
])
def test_financas_irreconheciveis(payload):
    with pytest.raises(EstruturaInesperada):
        ler_financas(payload, CLUBE)


def test_financas_truncadas_nunca_estouram():
    payload = financas(CLUBE)
    for corte in range(len(payload) - 20):
        with pytest.raises(EstruturaInesperada):
            ler_financas(payload[:corte], CLUBE)


@pytest.mark.skipif(not (os.environ.get("TENERIFE_SAVE_JOGADO") and os.environ.get("TENERIFE_GABARITO")),
                    reason="defina TENERIFE_SAVE_JOGADO e TENERIFE_GABARITO para conferir um save real")
def test_save_jogado_real():
    """O gabarito foi copiado das telas do jogo e fica fora do repositório."""
    from tenerife_leitor.vendor import fc27_save

    esperado = json.loads(Path(os.environ["TENERIFE_GABARITO"]).read_text(encoding="utf-8"))["jogado"]
    original = Path(os.environ["TENERIFE_SAVE_JOGADO"])
    antes = original.read_bytes()
    save = fc27_save.decode_fc27_save(antes)

    saida = ler_estatisticas(save["payload"], save["dbs"], esperado["clube"], save["teams"])

    assert original.read_bytes() == antes
    assert (saida.avisos, saida.incompletos) == ((), [])
    assert [p["tipo"] for p in saida.partidas] == esperado["tipos"]
    por_jogador = {}
    for p in saida.partidas:
        for a in p["atuacoes"]:
            por_jogador.setdefault(str(a["id"]), []).append(a | {"competicao": p["competicao"]})
    for ident, (jogos, gols, assistencias, sem_sofrer) in esperado["totais"].items():
        atuacoes = por_jogador.get(ident, [])
        assert [len(atuacoes), sum(a["gols"] for a in atuacoes),
                sum(a["assistencias"] for a in atuacoes)] == [jogos, gols, assistencias], ident
        if sem_sofrer is not None:
            assert sum(a["semSofrerGol"] for a in atuacoes) == sem_sofrer, ident
        assert all(a["notaExata"] for a in atuacoes)
    destaque = {}
    for a in por_jogador[esperado["destaque"]]:
        destaque.setdefault(a["competicao"], []).append(a)
    assert {codigo: [len(x), sum(a["gols"] for a in x), sum(a["semSofrerGol"] for a in x),
                     round(sum(a["nota"] for a in x) / len(x), 2)]
            for codigo, x in destaque.items()} == esperado["porCompeticao"]
    tabela = {str(x["clubeId"]): [x[campo] for campo in (
        "posicao", "jogos", "vitorias", "empates", "derrotas", "golsPro", "golsContra", "pontos")]
        for x in saida.classificacao}
    assert len(tabela) == esperado["clubesNaLiga"]
    for clube, linha in esperado["tabela"].items():
        assert tabela[clube] == linha, clube
    # Empatados em tudo: o desempate do jogo é desconhecido, então a ordem entre eles não é conferida.
    for clube, linha in esperado["empatados"].items():
        assert tabela[clube][1:] == linha, clube
    assert sorted(tabela[clube][0] for clube in esperado["empatados"]) == esperado["posicoesDosEmpatados"]


def test_proximos_jogos():
    payload, _ = montar([
        partida(20260815, placar=(1, 0)), partida(20260822, casa=1, fora=0, estado=0, rodada=0),
        partida(20260819, fase=FASE_COPA, casa=3, fora=4, estado=0, rodada=2),
        partida(20260829, casa=1, fora=2, estado=0), partida(20260810, estado=0),      # de outros e já vencido
        partida(20260830, casa=0, fora=0xFFFF, estado=0)], {})                         # sem adversário definido

    jogos = ler_proximos_jogos(payload, CLUBE, NOMES, "2026-08-16")

    assert [(x["data"], x["tipo"], x["rodada"], x["mando"], x["adversarioId"]) for x in jogos] == [
        ("2026-08-19", "copa", 2, "casa", RIVAL), ("2026-08-22", "liga", None, "fora", RIVAL)]
    assert jogos[1]["competicaoNome"] == "LaLiga Hypermotion"
    assert jogos[1]["adversario"] == "Rival Inventado"
