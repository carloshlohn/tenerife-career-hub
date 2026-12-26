"""Testes do leitor. Só jogadores inventados; o teste local lê o save apontado por TENERIFE_SAVE."""
import hashlib
import json
import os
from pathlib import Path

import pytest

from falsos import TabelaFalsa, jogador_falso, link, save_falso
from falsos_clube import condicao, corpo_das_contas, proposta, propostas
from falsos_estatisticas import atuacao, financas, montar, partida
from tenerife_leitor import extrair as modulo
from tenerife_leitor.extrair import (
    ATRIBUTOS,
    SaveNaoSuportado,
    converter_jogador,
    copiar_save,
    escolher_save,
    extrair,
    ler_inicio_temporada,
    ler_numeros,
    validar_clube,
)


def test_inicio_da_temporada_usa_o_id_direto_e_zero_vira_nulo():
    tabela = TabelaFalsa(
        dict(ykFq=900, VvuV=68, SPge=84, xrSG=0),
        dict(ykFq=901, VvuV=70, SPge=60, xrSG=10),  # fora do elenco
    )
    (inicio,) = ler_inicio_temporada(tabela, {900})
    assert (inicio["id"], inicio["overall"]) == (900, 68)
    assert set(inicio["atributos"]) == set(ATRIBUTOS)
    assert inicio["atributos"]["acceleration"] == 84
    assert inicio["atributos"]["gk_diving"] is None   # zero não é dado
    assert inicio["atributos"]["finishing"] is None   # campo que a tabela não tem


def camisa(jogador, gravado, clube=261):
    return dict(mCXg=clube, ykFq=jogador + 1, JFiY=gravado)


def test_numeros_so_do_elenco_e_dentro_da_faixa():
    tabela = TabelaFalsa(
        camisa(900, 17), camisa(901, 0), camisa(902, 98),
        camisa(903, 99),               # viraria 100
        camisa(904, 9, clube=1400),    # número na seleção
        camisa(950, 4),                # fora do elenco
    )
    assert ler_numeros(tabela, {900, 901, 902, 903, 904}) == [
        {"id": 900, "numero": 18}, {"id": 901, "numero": 1}, {"id": 902, "numero": 99}]


@pytest.mark.parametrize("tabela", [None, TabelaFalsa(dict(mCXg=261, ykFq=901))])
def test_sem_a_tabela_ou_o_campo_nao_ha_numeros(tabela):
    assert ler_numeros(tabela, {900}) == []


def test_o_aviso_do_orcamento_cabe_no_limite_de_50(decodificado):
    datas = [20260100 + mes * 100 + dia for mes in range(1, 6) for dia in range(1, 13)]
    save = save_com_estatisticas()
    payload, dbs = montar([partida(data, estado=3) for data in datas], {900: []}, clube=260)
    save["payload"] = payload                      # sem a seção de finanças
    save["dbs"][0].update(dbs[0])

    avisos = extrair(decodificado(save))["avisos"]

    assert len(avisos) == 50 and "orçamento" in avisos[-2] and "as contas do clube" in avisos[-1]


@pytest.mark.parametrize("vinculo", [
    link(111591),                                                  # agentes livres
    link(131367, gender="WOMEN"),                                  # agentes livres (feminino)
    link(1400, league_name="International", league_key=77),        # só seleção
])
def test_vinculo_que_nao_e_clube_fica_sem_clube(vinculo):
    jogador = converter_jogador(jogador_falso([vinculo]))
    assert (jogador["clubeId"], jogador["clube"], jogador["liga"]) == (None, None, None)


def test_clube_da_liga_resto_do_mundo_e_clube():
    clube = link(1500, team_name="Clube Inventado", league_name="Rest of World Men", league_key=77)
    jogador = converter_jogador(jogador_falso([clube]))
    assert (jogador["clubeId"], jogador["clube"]) == (1499, "Clube Inventado")


def test_jogadora_livre_com_selecao_continua_sem_clube():
    vinculos = [link(131367, gender=None), link(1600, league_name="International Women", league_key=2137)]
    assert converter_jogador(jogador_falso(vinculos))["clube"] is None


SELECAO = link(1600, team_name="Seleção Inventada", league_name="International", league_key=77)
SELECAO_FEMININA = link(1601, team_name="Seleção Inventada", league_name="International Women",
                        league_key=2137, gender="WOMEN")
RESTO_DO_MUNDO = link(1500, team_name="Clube Inventado", league_name="Rest of World Men", league_key=77)


@pytest.mark.parametrize("vinculos", [[SELECAO, RESTO_DO_MUNDO], [RESTO_DO_MUNDO, SELECAO],
                                      [SELECAO_FEMININA, RESTO_DO_MUNDO], [RESTO_DO_MUNDO, SELECAO_FEMININA]])
def test_selecao_e_ignorada_em_qualquer_ordem(vinculos):
    assert converter_jogador(jogador_falso(vinculos))["clubeId"] == 1499


@pytest.mark.parametrize("vinculos", [
    [SELECAO_FEMININA, link(131367, gender=None)], [link(131367, gender=None), SELECAO_FEMININA],
    [RESTO_DO_MUNDO, link(111591, gender=None)], [link(111591, gender=None), RESTO_DO_MUNDO],
    [SELECAO_FEMININA],
])
def test_agente_livre_ou_so_selecao_fica_sem_clube(vinculos):
    assert converter_jogador(jogador_falso(vinculos))["clube"] is None


@pytest.mark.parametrize(("time_livre", "genero"), [(111591, "M"), (131367, "F")])
def test_agente_livre_tem_genero(time_livre, genero):
    # O Scoutlas entrega o vínculo sem gênero; o grupo de agentes livres diz qual é.
    assert converter_jogador(jogador_falso([link(time_livre, gender=None)]))["genero"] == genero


def test_jogador_da_base_sai_como_academia():
    jogador = converter_jogador(jogador_falso([link(112263, gender=None)]))
    assert (jogador["clubeId"], jogador["clube"], jogador["liga"]) == (None, "Academia", None)


def test_dados_ausentes_ficam_nulos():
    cru = jogador_falso([], weekly_wage=0, contract_end_year=None)
    jogador = converter_jogador(cru)
    assert (jogador["salario"], jogador["clausula"], jogador["contratoAte"]) == (None, None, None)
    assert (jogador["genero"], jogador["clubeId"], jogador["donoId"]) == (None, None, None)


def pasta_com(tmp_path, *saves):
    """Cria saves falsos, do mais antigo para o mais novo; o conteúdo é o ID bruto do clube."""
    pasta = tmp_path / "settings"
    pasta.mkdir()
    for indice, (nome, conteudo) in enumerate(saves, start=1):
        (pasta / nome).write_bytes(conteudo)
        os.utime(pasta / nome, (indice * 1000, indice * 1000))
    return pasta


@pytest.fixture
def clube_no_conteudo(monkeypatch):
    monkeypatch.setattr(modulo, "ler_clube", lambda copia: int(copia.read_bytes().split()[0]))


def test_escolhe_o_tenerife_mesmo_com_outro_clube_mais_novo(tmp_path, clube_no_conteudo):
    pasta = pasta_com(tmp_path, ("CmMgrC1", b"261 antigo"), ("CmMgrC2", b"74 novo"))
    (pasta / "Squads1").write_bytes(b"outro arquivo")
    antigo = pasta / "CmMgrC1"
    antes = (antigo.stat().st_mtime_ns, antigo.read_bytes())

    copia, pulados = escolher_save(pasta, tmp_path / "copia")

    assert (copia, pulados) == (tmp_path / "copia" / "CmMgrC1", 1)
    assert copia.read_bytes() == b"261 antigo"
    assert (antigo.stat().st_mtime_ns, antigo.read_bytes()) == antes
    assert list((tmp_path / "copia").iterdir()) == [copia]


def test_entre_dois_do_tenerife_vale_o_mais_novo(tmp_path, clube_no_conteudo):
    pasta = pasta_com(tmp_path, ("CmMgrC1", b"261 antigo"), ("CmMgrC2", b"261 novo"))
    copia, pulados = escolher_save(pasta, tmp_path / "copia")
    assert (copia.name, pulados) == ("CmMgrC2", 0)


def test_sem_save_do_tenerife_e_recusado(tmp_path, clube_no_conteudo):
    pasta = pasta_com(tmp_path, ("CmMgrC1", b"74"))
    with pytest.raises(SaveNaoSuportado, match="Tenerife.*--save"):
        escolher_save(pasta, tmp_path / "copia")


def test_save_ilegivel_e_pulado_com_aviso(tmp_path, monkeypatch, capsys):
    def ler_clube(copia):
        if not copia.read_bytes().isdigit():
            raise SaveNaoSuportado("formato desconhecido")
        return int(copia.read_bytes())

    monkeypatch.setattr(modulo, "ler_clube", ler_clube)
    pasta = pasta_com(tmp_path, ("CmMgrC1", b"261"), ("CmMgrC2", b"74"), ("CmMgrC3", b"lixo"))

    copia, pulados = escolher_save(pasta, tmp_path / "copia")

    assert (copia.name, pulados) == ("CmMgrC1", 1)
    assert "CmMgrC3" in capsys.readouterr().err
    assert list((tmp_path / "copia").iterdir()) == [copia]


def test_so_saves_ilegiveis(tmp_path, capsys):
    pasta = pasta_com(tmp_path, ("CmMgrC1", b"isto nao e um save"))
    with pytest.raises(SaveNaoSuportado, match="--save"):
        escolher_save(pasta, tmp_path / "copia")
    assert "CmMgrC1" in capsys.readouterr().err


def test_copia_recusa_destino_dentro_da_pasta_do_jogo(tmp_path):
    (tmp_path / "CmMgrC1").write_bytes(b"save")
    with pytest.raises(ValueError, match="pasta do jogo"):
        escolher_save(tmp_path, tmp_path / "dentro")
    with pytest.raises(ValueError, match="pasta do jogo"):
        copiar_save(tmp_path / "CmMgrC1", tmp_path)
    assert (tmp_path / "CmMgrC1").read_bytes() == b"save"


def test_pasta_sem_save_e_recusada(tmp_path):
    pasta = tmp_path / "settings"
    pasta.mkdir()
    with pytest.raises(SaveNaoSuportado, match="Nenhum save"):
        escolher_save(pasta, tmp_path / "copia")


@pytest.fixture
def decodificado(monkeypatch, tmp_path):
    """Faz o decodificador devolver `save` e entrega a cópia a passar para `extrair`."""
    def preparar(save):
        monkeypatch.setattr(modulo.fc27_save, "decode_fc27_save", lambda bruto: save)
        copia = tmp_path / "CmMgrC1"
        copia.write_bytes(b"save inventado")
        return copia
    return preparar


def save_com_estatisticas():
    save = save_falso()
    payload, dbs = montar([partida(20260815, placar=(1, 0))], {900: [atuacao(20260815, gols=1)]}, clube=260)
    save["payload"] = (payload + condicao([(900, 40, 1, 3, 20260920)], [(900, 1, 3, 20260910)])
                       + financas(260, antes=corpo_das_contas(
                           [(20260906, 16, 3000, 0)], vendas=[(20260905, 80_000, 1000, 950)]))
                       + propostas(proposta(950, 1000, 260, 80_000, 20260905), hoje=20260914))
    save["dbs"][0].update(dbs[0])
    return save


def test_extrair_monta_os_dados_do_contrato(decodificado, capsys):
    dados = extrair(decodificado(save_com_estatisticas()))

    assert set(dados) == {"dataCarreira", "clubeId", "colunas", "linhas", "elencoIds", "inicioTemporada",
                          "partidas", "classificacao", "incompletos", "avisos", "verba",
                          "verbaInicial", "verbaSalarial", "numeros",
                          "jogosNaoLidos", "estatisticasLidas",
                          "proximosJogos", "contas", "lesoes", "negocios", "propostas"}
    assert (dados["dataCarreira"], dados["clubeId"], dados["elencoIds"]) == ("2026-09-14", 260, [900])
    assert [linha[0] for linha in dados["linhas"]] == [900, 950]
    assert all(len(linha) == len(dados["colunas"]) for linha in dados["linhas"])
    assert dados["inicioTemporada"][0]["overall"] == 64
    assert [(p["data"], p["golsPro"], p["atuacoes"][0]["id"]) for p in dados["partidas"]] == [
        ("2026-08-15", 1, 900)]
    assert dados["classificacao"][0]["clubeId"] == 260
    assert (dados["verba"], dados["verbaInicial"], dados["verbaSalarial"]) == (2_600_000, 2_600_000, 50_000)
    assert (dados["incompletos"], dados["avisos"], dados["jogosNaoLidos"]) == ([], [], [])
    assert dados["estatisticasLidas"] is True
    assert dados["proximosJogos"] == []
    assert dados["contas"]["totais"] == [{"codigo": 16, "categoria": "salarios", "tipo": "despesa", "valor": 3000}]
    assert dados["lesoes"] == [{"id": 900, "inicio": "2026-09-10", "retorno": "2026-09-20"}]
    assert [(x["id"], x["valor"], x["salarioNovo"]) for x in dados["negocios"]] == [(950, 80_000, 3000)]
    assert [x["estado"] for x in dados["propostas"]] == ["aceita"]
    assert capsys.readouterr().err == ""


def test_estatisticas_irreconheciveis_nao_impedem_a_leitura_dos_jogadores(decodificado, capsys):
    save = save_com_estatisticas()
    save["payload"] = save["payload"].replace(b"mflp", b"mflX")

    dados = extrair(decodificado(save))

    assert dados["partidas"] == dados["classificacao"] == []
    assert [linha[0] for linha in dados["linhas"]] == [900, 950]
    assert dados["verba"] == 2_600_000
    assert dados["estatisticasLidas"] is False
    assert dados["incompletos"] == []
    assert dados["jogosNaoLidos"] == [{"data": "2026-08-15", "tipo": "liga"}]     # os jogos já tinham sido lidos
    assert len(dados["avisos"]) == 1 and "estatísticas" in dados["avisos"][0] and len(dados["avisos"][0]) <= 200
    assert "Aviso: não reconheci as estatísticas" in capsys.readouterr().err


def test_o_que_ficou_incompleto_vai_para_o_arquivo(decodificado, capsys):
    save = save_com_estatisticas()
    save["dbs"][0]["TtHG"].linhas += (dict(ykFq=999, HBfc=20260815 - 20080101, Amxm=91, Xxmh=8, vjla=12),)

    dados = extrair(decodificado(save))

    assert dados["incompletos"] == [999]
    assert dados["partidas"][0]["atuacoesCompletas"] is False
    assert dados["avisos"] and all(aviso in capsys.readouterr().err for aviso in dados["avisos"][:1])


def test_orcamento_irreconhecivel_nao_apaga_as_partidas(decodificado, capsys):
    save = save_com_estatisticas()
    save["payload"] = save["payload"].replace(b"mnft", b"mnfX")

    dados = extrair(decodificado(save))

    assert dados["verba"] is None and dados["verbaInicial"] is None and dados["verbaSalarial"] is None
    assert len(dados["partidas"]) == 1
    assert dados["contas"] is None and dados["lesoes"] is not None
    assert len(dados["avisos"]) == 2 and "orçamento" in dados["avisos"][0] and "contas" in dados["avisos"][1]
    assert "Aviso: não reconheci o orçamento" in capsys.readouterr().err


@pytest.mark.parametrize("secao, nulos, aviso", [
    (b"mtif", {"lesoes"}, "as lesões"),
    (b"mfrt", {"negocios", "propostas"}, "as transferências"),
    (b"mnft", {"contas"}, "as contas do clube"),
    (b"mecf", {"proximosJogos"}, "o calendário"),
])
def test_uma_area_irreconhecivel_nao_apaga_as_outras(decodificado, secao, nulos, aviso):
    save = save_com_estatisticas()
    save["payload"] = save["payload"].replace(secao, b"mXXX")

    dados = extrair(decodificado(save))

    areas = ("proximosJogos", "contas", "lesoes", "negocios", "propostas")
    assert {area for area in areas if dados[area] is None} == nulos
    assert dados["avisos"][-1] == f"Não reconheci neste save: {aviso}."


def test_sem_tabela_de_inicio_da_temporada(decodificado):
    save = save_falso()
    del save["dbs"][0]["DyYs"]
    assert extrair(decodificado(save))["inicioTemporada"] == []


@pytest.mark.parametrize("estrago", [
    lambda save: save.pop("calendar"),
    lambda save: save["players"][0].pop("fields"),
])
def test_estrutura_desconhecida_depois_da_decodificacao(decodificado, estrago):
    save = save_falso()
    estrago(save)
    with pytest.raises(SaveNaoSuportado):
        extrair(decodificado(save))


def test_outro_clube_e_recusado():
    with pytest.raises(SaveNaoSuportado, match="Tenerife"):
        validar_clube(262)
    validar_clube(261)


def test_arquivo_que_nao_e_save_e_recusado(tmp_path):
    arquivo = tmp_path / "CmMgrC1"
    arquivo.write_bytes(b"isto nao e um save")
    with pytest.raises(SaveNaoSuportado):
        extrair(arquivo)


@pytest.mark.skipif(not (os.environ.get("TENERIFE_SAVE") and os.environ.get("TENERIFE_GABARITO")),
                    reason="defina TENERIFE_SAVE e TENERIFE_GABARITO para ler um save real")
def test_save_real(tmp_path):
    esperado = json.loads(Path(os.environ["TENERIFE_GABARITO"]).read_text(encoding="utf-8"))["primeiroDia"]
    original = Path(os.environ["TENERIFE_SAVE"])
    antes = hashlib.sha256(original.read_bytes()).hexdigest()
    copia = tmp_path / original.name
    copia.write_bytes(original.read_bytes())

    dados = extrair(copia)

    assert hashlib.sha256(original.read_bytes()).hexdigest() == antes
    assert dados["clubeId"] == 260
    assert dados["dataCarreira"] == esperado["dataCarreira"]
    assert len(dados["elencoIds"]) == esperado["elenco"]
    jogadores = {linha[0]: dict(zip(dados["colunas"], linha)) for linha in dados["linhas"]}
    for ident, (overall, potencial) in esperado["jogadores"].items():
        assert (jogadores[int(ident)]["overall"], jogadores[int(ident)]["potencial"]) == (overall, potencial)
    elenco = set(dados["elencoIds"])
    assert all(jogadores[i]["clubeId"] == 260 for i in elenco)
    assert {item["id"] for item in dados["inicioTemporada"]} <= elenco
    assert (dados["partidas"], dados["incompletos"], dados["avisos"]) == ([], [], [])
    assert [dados["verba"], dados["verbaInicial"], dados["verbaSalarial"]] == esperado["verbas"]
    classificacao = dados["classificacao"]
    assert len(classificacao) == esperado["clubesNaLiga"]
    assert 260 in {linha["clubeId"] for linha in classificacao}
    assert [linha["posicao"] for linha in classificacao] == list(range(1, len(classificacao) + 1))
