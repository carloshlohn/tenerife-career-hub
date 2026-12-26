#!/usr/bin/env bash
# Monta, em outra pasta, uma cópia do último commit com histórico novo, sem documentos internos.
set -euo pipefail
raiz=$(cd "$(dirname "$0")/.." && pwd); destino=${1:?informe a pasta de destino}
[ -e "$destino" ] && { echo "A pasta $destino já existe."; exit 1; }
mkdir -p "$destino"
git -C "$raiz" archive HEAD | tar x -C "$destino"
rm -rf "$destino/docs/superpowers"; rmdir "$destino/docs" 2>/dev/null || true
cd "$destino"; git init -q -b main; git add -A
bash scripts/conferir-publico.sh
