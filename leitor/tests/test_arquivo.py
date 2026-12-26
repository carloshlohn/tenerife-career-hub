"""Testes do arquivo de importação e do comando. Só dados inventados."""
import gzip
import hashlib
import json
import os

import pytest

from falsos import pasta_de_jogo, save_falso
from tenerife_leitor import cli, extrair as modulo
from tenerife_leitor.arquivo import gravar

DADOS = {"dataCarreira": "2026-09-14", "clubeId": 260, "linhas": [[900, "João Inventado", None]]}


def abrir(caminho):
    cabecalho, corpo = gzip.decompress(caminho.read_bytes()).split(b"\n")
    return json.loads(cabecalho), corpo


def test_a_segunda_linha_confere_com_o_sha256(tmp_path):
    caminho = gravar(DADOS, tmp_path / "saida")

    assert caminho == tmp_path / "saida" / "tenerife-2026-09-14.json.gz"
    cabecalho, corpo = abrir(caminho)
    assert set(cabecalho) == {"formato", "versao", "edicao", "geradoEm", "sha256"}
    assert (cabecalho["formato"], cabecalho["versao"], cabecalho["edicao"]) == ("tenerife-save", 2, "FC27")
    assert cabecalho["sha256"] == hashlib.sha256(corpo).hexdigest()
    assert json.loads(corpo) == DADOS
    assert list((tmp_path / "saida").iterdir()) == [caminho]


def test_falha_na_gravacao_nao_deixa_arquivo(tmp_path):
    with pytest.raises(ValueError):
        gravar(DADOS | {"linhas": [[float("nan")]]}, tmp_path)
    assert list(tmp_path.iterdir()) == []


@pytest.fixture
def pc(tmp_path, monkeypatch):
    """Um computador inventado: pasta de saves, Downloads e decodificador falso."""
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path / "local"))
    monkeypatch.setenv("HOME", str(tmp_path / "usuario"))
    monkeypatch.setenv("USERPROFILE", str(tmp_path / "usuario"))
    settings = tmp_path / "local" / "EA SPORTS FC 27" / "settings"
    settings.mkdir(parents=True)
    def ler_clube(copia):
        if not copia.read_bytes().isdigit():
            raise modulo.SaveNaoSuportado("Não foi possível ler o save.")
        return int(copia.read_bytes())

    monkeypatch.setattr(modulo, "ler_clube", ler_clube)
    monkeypatch.setattr(modulo.fc27_save, "decode_fc27_save",
                        lambda bruto: save_falso(managed_club_raw_id=int(bruto)))
    return settings


def arquivos_gerados(raiz):
    return sorted(raiz.rglob("*.json.gz"))


def test_sem_opcoes_grava_em_downloads_pela_data_da_carreira(pc, tmp_path, capsys):
    (pc / "CmMgrC1").write_bytes(b"261")

    assert cli.main([]) == 0

    esperado = tmp_path / "usuario" / "Downloads" / "Tenerife Career Hub" / "tenerife-2026-09-14.json.gz"
    assert arquivos_gerados(tmp_path) == [esperado]
    saida = capsys.readouterr().out
    assert "CmMgrC1" in saida and "2026-09-14" in saida
    assert str(esperado) in saida


def test_informa_quantos_saves_de_outro_clube_pulou(pc, capsys):
    (pc / "CmMgrC1").write_bytes(b"261")
    (pc / "CmMgrC2").write_bytes(b"74")
    os.utime(pc / "CmMgrC1", (1000, 1000))

    assert cli.main([]) == 0

    saida = capsys.readouterr().out
    assert "CmMgrC1" in saida and "1 save de outro clube" in saida


def test_opcoes_save_csv_e_saida(pc, tmp_path):
    save = tmp_path / "CmMgrC9"
    save.write_bytes(b"261")
    csv = tmp_path / "nomes.csv"
    csv.write_text("player_id,common_name,first_name,last_name\n900,Inventado,,\n", encoding="utf-8")

    assert cli.main(["--save", str(save), "--csv", str(csv), "--saida", str(tmp_path / "saida")]) == 0

    _, corpo = abrir(tmp_path / "saida" / "tenerife-2026-09-14.json.gz")
    dados = json.loads(corpo)
    assert dados["linhas"][0][dados["colunas"].index("nome")] == "Inventado"


@pytest.mark.parametrize(("conteudo", "mensagem"), [(b"74", "Tenerife"), (b"lixo", "save")])
def test_save_recusado_termina_com_codigo_2_e_sem_arquivo(pc, tmp_path, capsys, conteudo, mensagem):
    save = tmp_path / "CmMgrC9"
    save.write_bytes(conteudo)

    assert cli.main(["--save", str(save)]) == 2

    assert mensagem in capsys.readouterr().err
    assert arquivos_gerados(tmp_path) == []


def test_pasta_sem_save_do_tenerife(pc, tmp_path, capsys):
    (pc / "CmMgrC1").write_bytes(b"74")
    assert cli.main([]) == 2
    assert "Nenhum save do CD Tenerife" in capsys.readouterr().err
    assert arquivos_gerados(tmp_path) == []


def test_estrutura_desconhecida_termina_com_codigo_2_e_sem_arquivo(pc, tmp_path, monkeypatch, capsys):
    save = save_falso()
    del save["players"][0]["fields"]
    monkeypatch.setattr(modulo.fc27_save, "decode_fc27_save", lambda bruto: save)
    (pc / "CmMgrC1").write_bytes(b"261")

    assert cli.main([]) == 2

    assert "não conhece" in capsys.readouterr().err
    assert arquivos_gerados(tmp_path) == []


@pytest.mark.parametrize("opcao", ["--save", "--csv"])
def test_arquivo_informado_que_nao_existe(pc, tmp_path, capsys, opcao):
    (pc / "CmMgrC1").write_bytes(b"261")
    assert cli.main([opcao, str(tmp_path / "nao-existe")]) == 2
    assert "nao-existe" in capsys.readouterr().err
    assert arquivos_gerados(tmp_path) == []


@pytest.mark.parametrize("dentro", ["saves", "jogo"])
def test_nunca_grava_na_pasta_dos_saves_nem_na_do_jogo(pc, tmp_path, capsys, dentro):
    (pc / "CmMgrC1").write_bytes(b"261")
    jogo = pasta_de_jogo(tmp_path / "jogo")
    destino = (pc if dentro == "saves" else jogo) / "saida"

    assert cli.main(["--pasta-jogo", str(jogo), "--saida", str(destino)]) == 2

    assert "pasta do jogo" in capsys.readouterr().err
    assert not destino.exists()


def test_save_de_outro_clube_e_recusado_antes_da_leitura_demorada(pc, tmp_path, monkeypatch):
    monkeypatch.setattr(modulo.fc27_save, "decode_fc27_save", lambda bruto: pytest.fail("decodificou tudo"))
    save = tmp_path / "CmMgrC9"
    save.write_bytes(b"74")
    assert cli.main(["--save", str(save)]) == 2


@pytest.fixture
def sem_extracao(monkeypatch):
    monkeypatch.setattr(modulo.fc27_save, "decode_fc27_save", lambda bruto: pytest.fail("leu o save"))


def test_pasta_do_jogo_invalida_e_recusada_no_inicio(pc, tmp_path, capsys, sem_extracao):
    (pc / "CmMgrC1").write_bytes(b"261")
    assert cli.main(["--pasta-jogo", str(tmp_path / "nada")]) == 2
    assert "FC 27" in capsys.readouterr().err
    assert arquivos_gerados(tmp_path) == []


@pytest.mark.parametrize("conteudo", [b"id,nome\n1,x\n",
                                      "player_id,common_name,first_name,last_name\n1,Jos\u00e9,,\n".encode("latin-1")])
def test_csv_ruim_e_recusado_antes_da_leitura_do_save(pc, tmp_path, capsys, sem_extracao, conteudo):
    (pc / "CmMgrC1").write_bytes(b"261")
    csv = tmp_path / "nomes.csv"
    csv.write_bytes(conteudo)
    assert cli.main(["--csv", str(csv)]) == 2
    assert "CSV" in capsys.readouterr().err
    assert arquivos_gerados(tmp_path) == []
