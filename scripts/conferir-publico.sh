#!/usr/bin/env bash
# Recusa saves, bases de jogadores e números da carreira do usuário no repositório público.
set -euo pipefail
cd "$(dirname "$0")/.."
erro=0
ruins=$(git ls-files | grep -E '(^|/)(CmMgr|Squads|FutSquads)[^/]*$|\.json\.gz$|\.csv$|\.bin$|escudo' || true)
if [ -n "$ruins" ]; then echo "Arquivos proibidos:"; echo "$ruins"; erro=1; fi
# Valores montados em partes para este arquivo não acusar a si mesmo.
v="1[.]?447[.]?""189|5[.]?238[.]?""168|230[.]?683[.]?""983"
achados=$(git grep -nE "$v" -- . || true)
if [ -n "$achados" ]; then echo "Números do save do usuário:"; echo "$achados"; erro=1; fi
grandes=$(git ls-files -z | xargs -0 du -k 2>/dev/null | awk '$1>2048' || true)
if [ -n "$grandes" ]; then echo "Arquivos com mais de 2 MB:"; echo "$grandes"; erro=1; fi
[ "$erro" = 0 ] && echo "Nada proibido."
exit $erro
