"""Entrada de `python -m tenerife_leitor` e do executável."""
import sys

from tenerife_leitor.cli import main

codigo = main()
# Aberto com dois cliques, o console fecharia antes de dar para ler o resultado.
if getattr(sys, "frozen", False) and len(sys.argv) == 1 and sys.stdin and sys.stdin.isatty():
    input("Pressione Enter para fechar.")
sys.exit(codigo)
