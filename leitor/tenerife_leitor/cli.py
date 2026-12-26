"""Comando `tenerife-leitor`: copia o save, lê a cópia e grava o arquivo de importação."""
from __future__ import annotations

import argparse
import os
import sys
import tempfile
from pathlib import Path

from .arquivo import gravar
from .extrair import SaveNaoSuportado, conferir_clube, copiar_save, escolher_save, extrair
from .nomes import CsvInvalido, ler_csv, preparar_jogo, resolver_nomes, squads_copiado
from .vendor import game_names

CODIGO_ERRO = 2


def _argumentos(argv: list[str] | None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="tenerife-leitor",
        description="Lê o save do FC 27 (só uma cópia) e gera o arquivo para importar no site.",
    )
    parser.add_argument("--save", type=Path, help="save a ler (padrão: o mais novo do CD Tenerife)")
    parser.add_argument("--csv", type=Path, help="CSV com os nomes dos jogadores que o jogo não der")
    parser.add_argument("--pasta-jogo", type=Path, help="pasta onde o FC 27 está instalado")
    parser.add_argument("--saida", type=Path, help="pasta do arquivo gerado (padrão: Downloads/Tenerife Career Hub)")
    return parser.parse_args(argv)


def _conferir_saida(saida: Path, proibidas: list[Path | None]) -> None:
    if any(pasta and saida.resolve().is_relative_to(pasta.resolve()) for pasta in proibidas):
        raise ValueError("Escolha outra pasta de saída: o leitor não grava na pasta do jogo nem na dos saves.")


def _executar(opcoes: argparse.Namespace) -> None:
    local = Path(os.environ.get("LOCALAPPDATA") or Path.home() / "AppData" / "Local")
    pasta_saves = local / "EA SPORTS FC 27" / "settings"
    # Pasta própria: o navegador não deixa o site acompanhar a pasta Downloads inteira.
    saida = opcoes.saida or Path.home() / "Downloads" / "Tenerife Career Hub"
    for informado in (opcoes.save, opcoes.csv):
        if informado is not None and not informado.is_file():
            raise ValueError(f"Arquivo não encontrado: {informado}")
    if opcoes.csv is not None:
        ler_csv(opcoes.csv)  # recusa um CSV ruim antes da leitura demorada do save
    preparar_jogo(opcoes.pasta_jogo, local / "TenerifeLeitor")
    _conferir_saida(saida, [pasta_saves, opcoes.pasta_jogo, game_names.find_game_folder()])

    with tempfile.TemporaryDirectory() as temporaria:
        copias = Path(temporaria)
        if opcoes.save:
            copia, pulados = copiar_save(opcoes.save, copias / "save"), 0
            conferir_clube(copia)
        else:
            copia, pulados = escolher_save(pasta_saves, copias / "save")
        print("Lendo o save. A primeira leitura dos nomes do jogo pode levar alguns minutos.", flush=True)
        with squads_copiado(pasta_saves, copias / "squads"):
            dados = extrair(copia)

    print(f"Save lido: {copia.name} (data da carreira: {dados['dataCarreira']}).")
    if pulados:
        print(f"Antes dele, pulei {pulados} {'save' if pulados == 1 else 'saves'} de outro clube.")
    dados = resolver_nomes(dados, opcoes.pasta_jogo, opcoes.csv)
    nome = dados["colunas"].index("nome")
    com_nome = sum(1 for linha in dados["linhas"] if linha[nome])
    print(f"Jogadores: {len(dados['linhas'])}, com nome: {com_nome}.")
    print(f"Arquivo gerado: {gravar(dados, saida)}")


def main(argv: list[str] | None = None) -> int:
    opcoes = _argumentos(argv)
    try:
        _executar(opcoes)
    except (SaveNaoSuportado, CsvInvalido, ValueError) as erro:
        print(f"Erro: {erro}", file=sys.stderr)
        return CODIGO_ERRO
    except OSError as erro:
        print(f"Erro ao ler ou gravar um arquivo: {erro}. Feche o que o estiver usando e tente de novo.",
              file=sys.stderr)
        return CODIGO_ERRO
    return 0
