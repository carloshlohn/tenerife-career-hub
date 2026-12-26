"""Contas, lesões, propostas e negócios, com dados inventados."""
import pytest
from falsos_clube import condicao, contas, proposta, propostas

from tenerife_leitor.clube import ler_contas, ler_lesoes, ler_negocios
from tenerife_leitor.estatisticas import EstruturaInesperada

CLUBE, OUTRO, TERCEIRO = 900, 901, 902
NOMES = {902: "Outro Inventado", 903: "Terceiro Inventado"}      # id bruto
HOJE = "2026-08-20"


def jogador(clube, dono=None, salario=1500):
    return {"clubeId": clube, "donoId": dono, "salario": salario}


# Contas

def test_contas_vazias():
    assert ler_contas(contas([])) == {"totais": [], "movimentos": [], "movimentosCompletos": True}


def test_contas_com_categoria_conhecida_e_desconhecida():
    lidas = ler_contas(contas([(0, 0, 50, 1), (20260719, 16, 700, 0), (20260720, 13, 90, 1)]))
    assert lidas["totais"] == [
        {"codigo": 0, "categoria": "vendaDeJogadores", "tipo": "receita", "valor": 50},
        {"codigo": 13, "categoria": None, "tipo": "receita", "valor": 90},
        {"codigo": 16, "categoria": "salarios", "tipo": "despesa", "valor": 700},
    ]
    assert lidas["movimentosCompletos"] is True


def test_livro_cheio_sai_do_mais_antigo_para_o_mais_novo():
    dias = [20260701 + i for i in range(23)]
    lidas = ler_contas(contas([(dia, 16, 10, 0) for dia in dias]))
    assert [m["data"] for m in lidas["movimentos"]] == [f"2026-07-{i:02}" for i in range(4, 24)]
    assert lidas["totais"][0]["valor"] == 230
    assert lidas["movimentosCompletos"] is False


def test_lancamento_sem_data_sai_nulo_e_codigo_so_no_total_fica_sem_tipo():
    lidas = ler_contas(contas([(0, 3, 50, 1)] + [(20260701, 16, 10, 0)] * 19, {19: 7}))
    assert lidas["movimentos"][0]["data"] is None
    assert {"codigo": 19, "categoria": None, "tipo": None, "valor": 7} in lidas["totais"]


@pytest.mark.parametrize("dados", [
    contas([(20260719, 16, 700, 1)]),                    # salário como receita
    contas([])[:150],
])
def test_contas_estranhas_sao_recusadas(dados):
    with pytest.raises(EstruturaInesperada):
        ler_contas(dados)


@pytest.mark.parametrize("dados", [
    contas([(20260719, 16, 700, 0)], {0: 1000}),                    # total sem lançamento e livro com espaço
    contas([(20260719, 16, 700, 0)], totais_zerados=True),          # totais zerados, lançamentos antigos no livro
])
def test_totais_que_nao_fecham_saem_nulos_sem_perder_os_lancamentos(dados):
    lidas = ler_contas(dados)
    assert lidas["totais"] is None and lidas["movimentosCompletos"] is False
    assert [m["valor"] for m in lidas["movimentos"]] == [700]


def test_codigo_novo_nao_anula_as_contas():
    lidas = ler_contas(contas([(20260719, 16, 700, 0), (20260720, 21, 30, 1)]))
    assert [(m["codigo"], m["categoria"], m["tipo"]) for m in lidas["movimentos"]] == [
        (16, "salarios", "despesa"), (21, None, "receita")]
    assert [t["codigo"] for t in lidas["totais"]] == [16]
    assert lidas["movimentosCompletos"] is False            # o total do código novo não é conhecido


@pytest.mark.parametrize("codigo, receita", [(3, 1), (10, 0)])
def test_categoria_com_um_so_caso_de_prova_sai_sem_nome(codigo, receita):
    lidas = ler_contas(contas([(20260719, codigo, 700, receita)]))
    assert lidas["totais"][0]["categoria"] is None and lidas["movimentos"][0]["categoria"] is None


# Lesões

def test_lesoes_so_do_elenco():
    dados = condicao([(10, 91, 0, 0, 20080101), (11, 12, 2, 40, 20260930), (99, 5, 1, 3, 20260822)],
                     [(11, 1, 7, 20260710), (11, 2, 40, 20260815), (99, 1, 3, 20260814)])
    lesoes = ler_lesoes(dados, {10, 11, 12}, HOJE)
    assert lesoes == [{"id": 11, "inicio": "2026-08-15", "retorno": "2026-09-30"}]


def test_lesao_sem_registro_de_inicio():
    lesoes = ler_lesoes(condicao([(11, 12, 2, 40, 20260930)]), {11}, HOJE)
    assert lesoes == [{"id": 11, "inicio": None, "retorno": "2026-09-30"}]


@pytest.mark.parametrize("dados", [
    condicao([(10, 101, 0, 0, 20080101)]),                                   # fora de 0 a 100
    condicao([(10, 50, 1, 3, 20080101)]),                                    # lesão sem retorno
    condicao([(10, 50, 1, 3, 20260901)], [(10, 1, 3, 20260825)]),            # começa depois de hoje
])
def test_registro_de_lesao_estranho_e_recusado(dados):
    with pytest.raises(EstruturaInesperada):
        ler_lesoes(dados, {10}, HOJE)


# Propostas e negócios

def test_venda_confirmada_pelo_clube_atual_e_pelas_contas():
    dados = (propostas(proposta(10, TERCEIRO, CLUBE, 200_000, 20260704),
                       proposta(10, OUTRO, CLUBE, 300_000, 20260710),
                       proposta(11, OUTRO, CLUBE, 40_000_000, 20260803))
             + contas([], vendas=[(20260711, 300_000, OUTRO, 10)]))
    negocios, lista = ler_negocios(dados, CLUBE, {10: jogador(OUTRO), 11: jogador(CLUBE)}, NOMES, HOJE)
    assert negocios == [{"id": 10, "tipo": "venda", "clubeId": OUTRO, "clube": "Outro Inventado",
                         "valor": 300_000, "data": "2026-07-11", "salarioNovo": 1500}]
    assert [(x["id"], x["clubeId"], x["valor"], x["data"], x["estado"]) for x in lista] == [
        (10, TERCEIRO, 200_000, "2026-07-04", None), (10, OUTRO, 300_000, "2026-07-10", "aceita"),
        (11, OUTRO, 40_000_000, "2026-08-03", None)]


def negocios_de(dados, atuais):
    negocios, lista = ler_negocios(dados, CLUBE, atuais, NOMES, HOJE)
    return ([(x["id"], x["tipo"], x["clubeId"], x["valor"], x["data"], x["salarioNovo"]) for x in negocios],
            [x["estado"] for x in lista])


def test_venda_sem_lancamento_nao_leva_valor_nem_estado():
    # Proposta recusada e jogador que depois foi de graça para o mesmo clube, por exemplo.
    dados = propostas(proposta(10, OUTRO, CLUBE, 300_000, 20260710)) + contas([])
    assert negocios_de(dados, {10: jogador(OUTRO)}) == (
        [(10, "venda", OUTRO, None, None, 1500)], [None])


def test_duas_propostas_do_mesmo_clube_valem_pelo_lancamento():
    registros = (proposta(10, OUTRO, CLUBE, 300_000, 20260710), proposta(10, OUTRO, CLUBE, 350_000, 20260712))
    atuais = {10: jogador(OUTRO)}
    assert negocios_de(propostas(*registros) + contas([]), atuais) == (
        [(10, "venda", OUTRO, None, None, 1500)], [None, None])
    assert negocios_de(propostas(*registros) + contas([], vendas=[(20260712, 350_000, OUTRO, 10)]), atuais) == (
        [(10, "venda", OUTRO, 350_000, "2026-07-12", 1500)], [None, "aceita"])


def test_proposta_repetida_com_o_mesmo_valor_so_a_ultima_antes_do_lancamento_e_aceita():
    dados = (propostas(*(proposta(10, OUTRO, CLUBE, 300_000, dia) for dia in (20260710, 20260712, 20260720)))
             + contas([], vendas=[(20260713, 300_000, OUTRO, 10)]))
    negocios, estados = negocios_de(dados, {10: jogador(OUTRO)})
    assert len(negocios) == 1 and estados == [None, "aceita", None]


@pytest.mark.parametrize("atual", [
    jogador(TERCEIRO, dono=OUTRO),      # o comprador emprestou
    jogador(TERCEIRO),                  # o comprador revendeu
])
def test_venda_lancada_continua_depois_que_o_jogador_muda_de_novo(atual):
    dados = (propostas(proposta(10, OUTRO, CLUBE, 300_000, 20260710))
             + contas([], vendas=[(20260711, 300_000, OUTRO, 10)]))
    negocios, estados = negocios_de(dados, {10: atual})
    assert [x[:5] for x in negocios] == [(10, "venda", OUTRO, 300_000, "2026-07-11")]
    assert estados == ["aceita"]


def test_venda_sem_lancamento_para_quem_emprestou_o_jogador():
    dados = propostas(proposta(10, OUTRO, CLUBE, 300_000, 20260710)) + contas([])
    assert negocios_de(dados, {10: jogador(TERCEIRO, dono=OUTRO)})[0] == [(10, "venda", OUTRO, None, None, 1500)]


def test_emprestado_pelo_clube_nao_foi_vendido():
    dados = propostas(proposta(10, OUTRO, CLUBE, 300_000, 20260710)) + contas([])
    assert negocios_de(dados, {10: jogador(OUTRO, dono=CLUBE)}) == ([], [None])


def test_compra_so_leva_valor_com_lancamento():
    registros = propostas(proposta(10, CLUBE, OUTRO, 500_000, 20260710, do_usuario=False),
                          proposta(11, CLUBE, OUTRO, 0, 20260711, do_usuario=False))
    atuais = {10: jogador(CLUBE), 11: jogador(CLUBE, dono=OUTRO)}       # o segundo é empréstimo
    assert negocios_de(registros + contas([]), atuais) == ([(10, "compra", OUTRO, None, None, 1500)], [None, None])
    assert negocios_de(registros + contas([], vendas=[(20260712, 500_000, OUTRO, 10)]), atuais) == (
        [(10, "compra", OUTRO, 500_000, "2026-07-12", 1500)], ["aceita", None])


def test_compra_de_jogador_vendido_depois():
    dados = (propostas(proposta(10, CLUBE, OUTRO, 500_000, 20260704, do_usuario=False),
                       proposta(10, TERCEIRO, CLUBE, 700_000, 20260801))
             + contas([], vendas=[(20260802, 700_000, TERCEIRO, 10)]))
    assert negocios_de(dados, {10: jogador(TERCEIRO)}) == (
        [(10, "compra", OUTRO, None, None, None), (10, "venda", TERCEIRO, 700_000, "2026-08-02", 1500)],
        [None, "aceita"])


def test_sem_as_contas_as_propostas_continuam():
    dados = propostas(proposta(10, OUTRO, CLUBE, 300_000, 20260710))
    assert negocios_de(dados, {10: jogador(OUTRO)}) == ([(10, "venda", OUTRO, None, None, 1500)], [None])


def test_coincidencias_e_negocios_dos_outros_ficam_de_fora():
    dados = propostas(proposta(10, OUTRO, TERCEIRO, 1, 20260710), proposta(10, OUTRO, CLUBE, 1, 20260821),
                      proposta(77, OUTRO, CLUBE, 1, 20260710)) + contas([])
    assert ler_negocios(dados, CLUBE, {10: jogador(CLUBE)}, NOMES, HOJE) == ([], [])


@pytest.mark.parametrize("dados", [
    propostas(hoje=20260819),                                                # cabeçalho diferente
    propostas(sobra=30_000),                                                 # muito conteúdo e nenhuma proposta
    propostas(proposta(10, OUTRO, CLUBE, 1, 20261399), proposta(10, OUTRO, CLUBE, 1, 20261398)),    # datas ilegíveis
])
def test_propostas_irreconheciveis_sao_recusadas(dados):
    with pytest.raises(EstruturaInesperada):
        ler_negocios(dados + contas([]), CLUBE, {10: jogador(CLUBE)}, NOMES, HOJE)
