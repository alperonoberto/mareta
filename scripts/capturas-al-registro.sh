#!/usr/bin/env bash
# Escribe las capturas reducidas en el registro, para revisarlas sin descargar nada.
for f in capturas/*.png; do
  if command -v sips >/dev/null; then sips -Z 900 -s format jpeg -s formatOptions 55 "$f" --out /tmp/c.jpg >/dev/null; else ffmpeg -loglevel error -y -i "$f" -vf scale=-2:900 -q:v 7 /tmp/c.jpg; fi
  echo "CAPTURA $(basename "$f") $(base64 < /tmp/c.jpg | tr -d '\n')"
done
