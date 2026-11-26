#!/bin/bash
# Sobe o núcleo da Lousa (servidor HTTP local, config e cache temporários) e roda um roteiro no Chrome headless.
# Uso: tests/rodar.sh roteiro.json [pasta-do-projeto]
# O roteiro pode usar __URL__ (endereço da interface) — o script substitui.
set -euo pipefail
AQUI=$(cd "$(dirname "$0")/.." && pwd)
ROTEIRO=$1; PROJETO=${2:-}
TMP=${LOUSA_TESTE_TMP:-$(mktemp -d)}
export LOUSA_CONFIG=${LOUSA_CONFIG:-$TMP/config} LOUSA_CACHE=${LOUSA_CACHE:-$TMP/cache}
[ -n "$PROJETO" ] && export LOUSA_ABRIR="$PROJETO"
LOG=$TMP/servidor.log
python3 "$AQUI/lousa.py" --navegador > "$LOG" 2>&1 &
PID=$!
trap 'kill $PID 2>/dev/null' EXIT
for i in $(seq 50); do grep -q 'http://' "$LOG" 2>/dev/null && break; sleep 0.1; done
URL=$(grep -o 'http://[^ ]*' "$LOG" | head -1)
sed "s#__URL__#${URL//&/\\&}#g" "$ROTEIRO" > "$TMP/roteiro.json"
node "$AQUI/tests/cdp.mjs" "$TMP/roteiro.json"
RC=$?
if grep -qi 'traceback' "$LOG"; then echo "ERRO NO NÚCLEO:"; cat "$LOG"; fi
exit $RC
