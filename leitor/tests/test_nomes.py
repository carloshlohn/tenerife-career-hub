"""Testes dos nomes. Só jogadores inventados."""
import os

import pytest

from falsos import pasta_de_jogo
from tenerife_leitor import nomes
from tenerife_leitor.extrair import COLUNAS
from tenerife_leitor.vendor import fc27_save, game_names


def dados_com(*jogadores, nascimento="2000-01-02"):
    """DadosSave mínimo: cada jogador é (id, nome que veio do jogo)."""
    linhas = [[{"id": i, "nome": nome, "nascimento": nascimento}.get(coluna) for coluna in COLUNAS]
              for i, nome in jogadores]
    return {"colunas": list(COLUNAS), "linhas": linhas}


def nomes_de(dados):
    return [linha[dados["colunas"].index("nome")] for linha in dados["linhas"]]


def escrever_csv(pasta, *linhas, cabecalho="player_id,common_name,first_name,last_name,overall_rating"):
    arquivo = pasta / "jogadores.csv"
    arquivo.write_text("\n".join([cabecalho, *linhas]) + "\n", encoding="utf-8-sig")
    return arquivo


def test_o_jogo_tem_prioridade_sobre_o_csv(tmp_path):
    csv = escrever_csv(tmp_path, "1,Do Csv,,,60", "2,Só No Csv,,,60")
    dados = nomes.resolver_nomes(dados_com((1, "Do Jogo"), (2, None)), None, csv)
    assert nomes_de(dados) == ["Do Jogo", "Só No Csv"]


def test_sem_jogo_e_sem_csv_o_nome_fica_nulo():
    assert nomes_de(nomes.resolver_nomes(dados_com((1, None)), None, None)) == [None]


def test_csv_usa_nome_comum_ou_nome_e_sobrenome(tmp_path):
    csv = escrever_csv(
        tmp_path,
        "1,Apelido,João,Inventado,60",
        "2,,João,Inventado,60",
        "3,,,Sobrenome,60",
        "4,,,,60",
        "abc,Linha Ruim,,,60",
    )
    dados = nomes.resolver_nomes(dados_com((1, None), (2, None), (3, None), (4, None), (5, None)), None, csv)
    assert nomes_de(dados) == ["Apelido", "João Inventado", "Sobrenome", None, None]


def test_csv_sem_as_colunas_esperadas_e_recusado(tmp_path):
    csv = escrever_csv(tmp_path, "1,Fulano", cabecalho="id,nome")
    with pytest.raises(nomes.CsvInvalido, match="player_id"):
        nomes.resolver_nomes(dados_com((1, None)), None, csv)


def test_pasta_do_jogo_que_nao_deu_nomes_gera_aviso(tmp_path, capsys):
    nomes.resolver_nomes(dados_com((1, None)), tmp_path, None)
    assert "pasta do jogo" in capsys.readouterr().err
    nomes.resolver_nomes(dados_com((1, "Do Jogo")), tmp_path, None)
    assert capsys.readouterr().err == ""


def test_prepara_o_jogo_com_cache_do_leitor(tmp_path):
    jogo = pasta_de_jogo(tmp_path / "jogo")
    nomes.preparar_jogo(jogo, tmp_path / "leitor")
    assert game_names._workspace == tmp_path / "leitor"
    assert os.environ["FC27_GAME_DIR"] == str(jogo)


def test_pasta_que_nao_e_do_jogo_e_recusada(tmp_path):
    with pytest.raises(ValueError, match="FC 27"):
        nomes.preparar_jogo(tmp_path, tmp_path / "leitor")
    assert "FC27_GAME_DIR" not in os.environ


def test_cada_teste_comeca_sem_jogo_configurado():
    # Vale mesmo com FC27_GAME_DIR no ambiente de quem roda e depois do teste que prepara o jogo.
    assert "FC27_GAME_DIR" not in os.environ
    assert game_names._workspace is None


@pytest.mark.parametrize(("nascimento_csv", "esperado"), [
    ("02-01-2000", "Inventado"),
    ("2000-01-02", "Inventado"),
    ("01-02-2000", None),    # outro jogador com o mesmo ID
    ("", None),
    ("ontem", None),
])
def test_nome_do_csv_so_vale_com_o_mesmo_nascimento(tmp_path, nascimento_csv, esperado):
    csv = escrever_csv(tmp_path, f"1,Inventado,,,{nascimento_csv}",
                       cabecalho="player_id,common_name,first_name,last_name,birthdate")
    assert nomes_de(nomes.resolver_nomes(dados_com((1, None)), None, csv)) == [esperado]


def test_csv_que_nao_casa_com_ninguem_gera_aviso(tmp_path, capsys):
    csv = escrever_csv(tmp_path, "7,Outro,,,60")
    nomes.resolver_nomes(dados_com((1, None)), None, csv)
    assert "nenhum jogador" in capsys.readouterr().err
    nomes.resolver_nomes(dados_com((7, "Do Jogo")), None, csv)
    assert capsys.readouterr().err == ""


def test_o_scoutlas_le_uma_copia_do_squads(tmp_path):
    pasta, copia = tmp_path / "settings", tmp_path / "copia"
    pasta.mkdir()
    for indice, nome in enumerate(("Squads1", "Squads2"), start=1):
        (pasta / nome).write_bytes(nome.encode())
        os.utime(pasta / nome, (indice * 1000, indice * 1000))
    with nomes.squads_copiado(pasta, copia):
        assert fc27_save.SQUADS_DIR == copia
        assert [(arquivo.name, arquivo.read_bytes()) for arquivo in copia.iterdir()] == [("Squads2", b"Squads2")]
    assert fc27_save.SQUADS_DIR is None


def test_sem_pasta_copiada_o_scoutlas_nao_abre_a_pasta_de_saves(tmp_path, monkeypatch):
    settings = tmp_path / "EA SPORTS FC 27" / "settings"
    settings.mkdir(parents=True)
    (settings / "Squads1").write_bytes(b"x")
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path))
    monkeypatch.setattr(fc27_save, "read_shared", lambda arquivo: pytest.fail(f"abriu {arquivo}"))
    assert fc27_save._squads_dc_names() == ({}, None)
