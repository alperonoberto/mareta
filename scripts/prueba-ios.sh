#!/usr/bin/env bash
# Instala la app en un simulador de iPhone, la abre dos veces y guarda capturas.
set -euo pipefail
ID=io.github.alperonoberto.mareta
mkdir -p capturas
SIM=$(xcrun simctl list devices available -j | python3 -c "import json,sys; d=json.load(sys.stdin)['devices']; print([x['udid'] for r in sorted(d) if 'iOS' in r for x in d[r] if x['name'].startswith('iPhone')][-1])")
hora() { echo "[$SECONDS s] $*"; }
hora "Arrancando $SIM"; xcrun simctl boot "$SIM"
# en las máquinas de GitHub el simulador a veces se atasca: se le da un límite y se reinicia una vez
espera_arranque() { xcrun simctl bootstatus "$SIM" -b & local p=$!; for _ in $(seq 1 60); do kill -0 $p 2>/dev/null || return 0; sleep 5; done; kill $p; return 1; }
espera_arranque || { hora 'Atascado: se reinicia'; xcrun simctl shutdown "$SIM" || true; xcrun simctl erase "$SIM" || true; xcrun simctl boot "$SIM"; espera_arranque; }
hora 'Instalando'; xcrun simctl install "$SIM" build/Build/Products/Debug-iphonesimulator/App.app
for n in 1 2 3; do
  hora "--- apertura $n"
  xcrun simctl launch --console-pty --terminate-running-process "$SIM" "$ID" > "capturas/registro-$n.txt" 2>&1 &
  for _ in $(seq 1 60); do grep -aqE 'Sombras|Sin WebGL 2|Arranque:' "capturas/registro-$n.txt" && break; sleep 3; done # hasta 3 minutos
  hora 'El juego ha contestado o se ha agotado la espera'; sleep 12
  xcrun simctl io "$SIM" screenshot "capturas/$n-portada.png"
  grep -aE '⚡️|WebGL|Sombras|Arranque' "capturas/registro-$n.txt" | cut -c1-300 | tail -12 || true
done
informe() { # por qué se ha cerrado: lo que ha escrito la app y el informe de iOS
  echo 'La app se ha cerrado'; head -c 3000 capturas/registro-3.txt; echo
  for f in $(ls -t ~/Library/Logs/DiagnosticReports/App*.ips 2>/dev/null | head -1); do python3 - "$f" <<'PY'
import json,sys
t=open(sys.argv[1]).read().split('\n',1); d=json.loads(t[1]); print(d.get('exception'),d.get('termination'),d.get('asi')); im=d['usedImages']
for f in d['threads'][d.get('faultingThread',0)]['frames'][:25]: print('  ',im[f['imageIndex']].get('name'),f.get('symbol'),f.get('imageOffset'))
PY
  done; exit 1
}
xcrun simctl spawn "$SIM" launchctl list | grep "$ID" || informe
if grep -aqE 'Sin WebGL 2|Arranque:' capturas/registro-*.txt; then echo 'El juego no ha arrancado bien'; exit 1; fi
grep -aq Sombras capturas/registro-3.txt || { echo 'El juego no ha llegado a dibujarse'; exit 1; }
