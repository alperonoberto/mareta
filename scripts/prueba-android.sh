#!/usr/bin/env bash
# Instala la app en el emulador, la abre, juega un poco y guarda capturas.
set -euo pipefail
ID=io.github.alperonoberto.mareta.debug
mkdir -p capturas
adb install -r mareta-pruebas.apk
adb logcat -c
adb shell am start -W -n "$ID/io.github.alperonoberto.mareta.MainActivity"
sleep 30; adb exec-out screencap -p > capturas/1-portada.png
read -r W H < <(adb shell wm size | tail -1 | grep -oE '[0-9]+x[0-9]+' | tr 'x' ' ')
adb shell input tap $((W / 2)) $((H * 745 / 1000)); sleep 8; adb exec-out screencap -p > capturas/2-empezar.png
adb shell input tap $((W / 2)) $((H * 45 / 100)); sleep 6; adb shell input tap $((W / 2)) $((H * 44 / 100)); sleep 8; adb exec-out screencap -p > capturas/3-construir.png
adb shell input keyevent KEYCODE_HOME; sleep 3; adb shell am force-stop "$ID"; adb shell am start -W -n "$ID/io.github.alperonoberto.mareta.MainActivity"; sleep 25; adb exec-out screencap -p > capturas/4-volver.png
adb logcat -d > capturas/registro.txt
grep -a 'Sombras' capturas/registro.txt || true
adb shell pidof "$ID" || { echo 'La app se ha cerrado'; exit 1; }
# Solo cuentan los fallos de Mareta, no los del propio emulador
if grep -aE "AndroidRuntime: Process: $ID|Capacitor/Console.*(Uncaught|Arranque:|Sin WebGL 2)" capturas/registro.txt; then exit 1; fi
