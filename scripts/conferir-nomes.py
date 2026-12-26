"""Recusa nomes de jogadores do elenco no que vai ser publicado.

Uso: conferir-nomes.py <arquivo tenerife-*.json.gz local> <pasta a publicar>
Roda só no computador de quem publica: a lista de nomes vem do arquivo do save e nunca entra no repositório.
"""
import gzip
import json
import re
import subprocess
import sys
from pathlib import Path

save, pasta = Path(sys.argv[1]), Path(sys.argv[2])
dados = json.loads(gzip.open(save).read().split(b"\n", 1)[1])
jogadores = [dict(zip(dados["colunas"], linha)) for linha in dados["linhas"]]
elenco = set(dados["elencoIds"])
# Nome de uma palavra só entra com 6 letras ou mais: os curtos coincidem com palavras comuns.
nomes = {j["nome"] for j in jogadores if j["id"] in elenco and j["nome"] and (" " in j["nome"] or len(j["nome"]) >= 6)}
padrao = re.compile("|".join(rf"(?<!\w){re.escape(nome)}(?!\w)" for nome in sorted(nomes)))
achados = []
for nome in subprocess.check_output(["git", "-C", pasta, "ls-files", "-z"], text=True).split("\0"):
    if not nome or "/vendor/" in nome:
        continue
    try:
        texto = (pasta / nome).read_text(encoding="utf-8")
    except (UnicodeDecodeError, OSError):
        continue
    achados += [f"{nome}: {achado}" for achado in sorted(set(padrao.findall(texto)))]
print("\n".join(["Nomes do elenco:", *achados]) if achados else f"Nenhum dos {len(nomes)} nomes do elenco.")
sys.exit(bool(achados))
