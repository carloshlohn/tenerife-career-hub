"""Cada teste começa sem pasta do jogo no ambiente e sem cache de nomes configurado."""
import pytest

from tenerife_leitor.vendor import fc27_save, game_names


@pytest.fixture(autouse=True)
def jogo_isolado(monkeypatch):
    # setenv antes de delenv faz o monkeypatch restaurar mesmo que o teste crie a variável.
    monkeypatch.setenv("FC27_GAME_DIR", "")
    monkeypatch.delenv("FC27_GAME_DIR")
    for nome, valor in (("_workspace", None), ("_loaded", None), ("_loaded_from", None),
                        ("_state", "NOT_READ"), ("_failed", set()), ("_on_first_read", None)):
        monkeypatch.setattr(game_names, nome, valor)
    monkeypatch.setattr(fc27_save, "SQUADS_DIR", None)
