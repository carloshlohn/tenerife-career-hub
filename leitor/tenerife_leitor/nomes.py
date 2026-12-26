"""Nomes dos jogadores: primeiro os do jogo instalado, depois um CSV local; sem os dois, ficam nulos.

Os nomes do jogo já chegam preenchidos por `extrair`, porque só a decodificação do save conhece os
códigos de nome de cada jogador. Aqui o jogo é preparado antes da leitura e o CSV completa o que faltar.
"""
from __future__ import annotations

import csv as formato_csv
import os
import sys
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import date, datetime
from pathlib import Path
from typing import Any

from .vendor import fc27_save, game_names
from .vendor.storage import read_shared

COLUNAS_CSV = ("player_id", "common_name", "first_name", "last_name")
FORMATOS_NASCIMENTO = ("%d-%m-%Y", "%Y-%m-%d")
# Nome e nascimento (AAAA-MM-DD) por ID. Sem a coluna birthdate, o nascimento é None e não é conferido.
NomesCsv = dict[int, tuple[str, str | None]]


class CsvInvalido(Exception):
    """O CSV informado não tem o formato esperado."""


def preparar_jogo(pasta_jogo: Path | None, pasta_leitor: Path) -> None:
    """Guarda o cache de nomes na pasta do leitor, para não varrer o jogo a cada execução."""
    if pasta_jogo is not None and not game_names.is_game_folder(pasta_jogo):
        raise ValueError(f"O FC 27 não está em {pasta_jogo}. Informe a pasta que contém o FC27.exe.")
    game_names.configure(pasta_leitor)
    if pasta_jogo is not None:
        os.environ["FC27_GAME_DIR"] = str(pasta_jogo)


@contextmanager
def squads_copiado(pasta_saves: Path, destino: Path) -> Iterator[None]:
    """Entrega ao Scoutlas uma cópia do Squads* mais novo (nomes de atualizações do jogo)."""
    originais = [arquivo for arquivo in pasta_saves.glob("Squads*") if arquivo.is_file()]
    if originais:
        original = max(originais, key=lambda arquivo: arquivo.stat().st_mtime_ns)
        destino.mkdir(parents=True, exist_ok=True)
        (destino / original.name).write_bytes(read_shared(original))
        fc27_save.SQUADS_DIR = destino
    try:
        yield
    finally:
        fc27_save.SQUADS_DIR = None


def _data_iso(texto: str) -> str:
    """Data do CSV em AAAA-MM-DD; o que não for data vira "", que não bate com nenhum jogador."""
    for formato in FORMATOS_NASCIMENTO:
        try:
            data: date = datetime.strptime(texto, formato).date()
        except ValueError:
            continue
        return data.isoformat()
    return ""


def ler_csv(arquivo: Path) -> NomesCsv:
    """Lê e valida o CSV de nomes (colunas e UTF-8)."""
    try:
        with arquivo.open(encoding="utf-8-sig", newline="") as texto:
            leitor = formato_csv.DictReader(texto)
            colunas = leitor.fieldnames or []
            faltando = [coluna for coluna in COLUNAS_CSV if coluna not in colunas]
            if faltando:
                raise CsvInvalido(f"O CSV {arquivo} não tem as colunas {', '.join(faltando)}.")
            nomes = {}
            for linha in leitor:
                partes = {coluna: (linha[coluna] or "").strip() for coluna in COLUNAS_CSV}
                nome = partes["common_name"] or f"{partes['first_name']} {partes['last_name']}".strip()
                if nome and partes["player_id"].isdecimal():
                    nascimento = (_data_iso((linha["birthdate"] or "").strip())
                                  if "birthdate" in colunas else None)
                    nomes[int(partes["player_id"])] = (nome, nascimento)
            return nomes
    except (UnicodeDecodeError, formato_csv.Error) as erro:
        raise CsvInvalido(f"Não foi possível ler o CSV {arquivo}. Salve-o em UTF-8.") from erro


def resolver_nomes(dados: dict[str, Any], pasta_jogo: Path | None, csv: Path | None) -> dict[str, Any]:
    """Completa em `dados` os nomes que o jogo não deu, ligando o CSV pelo ID e pelo nascimento."""
    coluna_id, coluna_nome, coluna_nascimento = (
        dados["colunas"].index(coluna) for coluna in ("id", "nome", "nascimento"))
    if pasta_jogo is not None and not any(linha[coluna_nome] for linha in dados["linhas"]):
        print(f"Aviso: nenhum nome veio da pasta do jogo {pasta_jogo}.", file=sys.stderr)
    if csv is not None:
        nomes = ler_csv(csv)
        casaram = 0
        for linha in dados["linhas"]:
            nome, nascimento = nomes.get(linha[coluna_id], (None, None))
            if nome is None or nascimento not in (None, linha[coluna_nascimento]):
                continue
            casaram += 1
            linha[coluna_nome] = linha[coluna_nome] or nome
        if not casaram:
            print(f"Aviso: nenhum jogador do save está no CSV {csv} (ID e nascimento).", file=sys.stderr)
    return dados
