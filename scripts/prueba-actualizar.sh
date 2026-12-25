#!/usr/bin/env bash
# Instala una app «antigua», juega, y comprueba que se actualiza sola desde la web publicada sin perder el pueblo.
set -euo pipefail
ID=io.github.alperonoberto.mareta.debug; mkdir -p capturas
abrir() { adb shell am start -W -n "$ID/io.github.alperonoberto.mareta.MainActivity" >/dev/null; sleep "${1:-25}"; conectar; }
conectar() { adb forward --remove-all; adb forward tcp:9222 "localabstract:webview_devtools_remote_$(adb shell pidof "$ID" | tr -d '\r')" >/dev/null; }
js() { node scripts/cdp.mjs "$1"; }
PUBLICADA=$(curl -fsS "https://alperonoberto.github.io/mareta/app/version.json?t=$(date +%s)" | python3 -c 'import json,sys; print(json.load(sys.stdin)["build"])')
adb install -r mareta-vieja.apk >/dev/null; abrir
echo "Instalada: $(js 'document.documentElement.dataset.build')  Publicada: $PUBLICADA"
[ "$(js 'document.documentElement.dataset.build')" = 1 ]
read -r W H < <(adb shell wm size | tail -1 | grep -oE '[0-9]+x[0-9]+' | tr 'x' ' ')
# Por nombre y no por coordenadas: el aviso de versión nueva mueve los botones de la portada
js 'document.querySelector("[data-a=start]").click()' >/dev/null; sleep 6; js 'document.querySelector("[data-t=skip]").click()' >/dev/null; sleep 4
adb shell input tap $((W / 2)) $((H * 45 / 100)); sleep 10
for _ in $(seq 1 30); do E=$(js 'document.documentElement.dataset.update'); echo "Estado: $E $([ "$E" = sin-conexion ] && js 'document.documentElement.dataset.updateError' || true)"; [ "$E" = lista ] && break; sleep 4; done
adb exec-out screencap -p > capturas/6-descargada.png; [ "$E" = lista ] || { adb logcat -d | grep -aiE 'Capacitor/Console|updater' | tail -40; exit 1; }
adb shell input keyevent KEYCODE_HOME; sleep 3; adb shell am force-stop "$ID"; abrir 35
PUEBLO='(()=>{const s=JSON.parse(localStorage.getItem("mareta.save"));return s?Object.keys(s.cells).length:0})()'
echo "Al volver a abrir: $(js 'document.documentElement.dataset.build'), parcelas: $(js "$PUEBLO")"
adb exec-out screencap -p > capturas/7-actualizada.png
[ "$(js 'document.documentElement.dataset.build')" = "$PUBLICADA" ]; [ "$(js "$PUEBLO")" -ge 1 ]
sleep 25; adb shell am force-stop "$ID"; abrir 30
echo "Tercera apertura: $(js 'document.documentElement.dataset.build')"; [ "$(js 'document.documentElement.dataset.build')" = "$PUBLICADA" ]
adb uninstall "$ID" >/dev/null; echo 'ACTUALIZACIÓN CORRECTA'
