#!/usr/bin/env bash
# Baut aus web/ einen Ordner für die Claude-Artifact-Seite: Bibliotheken (three.js, mqtt.js) kommen dort
# vom CDN statt aus vendor/, sonst ist alles gleich.  Aufruf: ./make_artifact.sh ZIELORDNER
set -euo pipefail
cd "$(dirname "$0")"
out="${1:?Zielordner angeben}"
mkdir -p "$out" && cp -r web/. "$out/"
rm -rf "$out/test.html" "$out/model/vendor" "$out/site/vendor" "$out/site/.nojekyll" "$out/site/manifest.webmanifest" "$out/site/sw.js"
python3 - "$out" <<'PY'
import sys
o = sys.argv[1]
p = f'{o}/index.html'; s = open(p, encoding='utf-8').read()
a = '"three":"./model/vendor/three.module.min.js","three/addons/controls/OrbitControls.js":"./model/vendor/OrbitControls.js"'
assert a in s
s = s.replace(a, '"three":"https://cdn.jsdelivr.net/npm/three@0.182.0/build/three.module.min.js","three/addons/":"https://cdn.jsdelivr.net/npm/three@0.182.0/examples/jsm/"')
s = s.replace('<html lang="de">', '<html lang="de" data-model="b64">', 1)
assert 'data-model="b64"' in s
open(p, 'w', encoding='utf-8').write(s)
import base64, os
raw = open(f'{o}/model/model.bin.gz', 'rb').read()
open(f'{o}/model/model.b64.txt', 'w').write(base64.b64encode(raw).decode())
os.remove(f'{o}/model/model.bin.gz')
p = f'{o}/site/index.html'; s = open(p, encoding='utf-8').read()
t = '<script src="vendor/mqtt.min.js"></script>'
assert t in s
s = s.replace(t, '<script src="https://cdn.jsdelivr.net/npm/mqtt@5.17.0/dist/mqtt.min.js"></script>')
open(p, 'w', encoding='utf-8').write(s)
# QR-Bibliotheken ebenfalls vom CDN (gleiche Versionen wie docs/vendor)
p = f'{o}/site/qrprint.js'; s = open(p, encoding='utf-8').read()
t = "from './vendor/qrcode.js'"; assert t in s
s = s.replace(t, "from 'https://cdn.jsdelivr.net/npm/qrcode-generator@2.0.4/dist/qrcode.mjs'")
open(p, 'w', encoding='utf-8').write(s)
p = f'{o}/site/app.js'; s = open(p, encoding='utf-8').read()
t = "sc.src = 'vendor/jsQR.js'"; assert t in s
s = s.replace(t, "sc.src = 'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js'")
open(p, 'w', encoding='utf-8').write(s)
PY
echo "Artifact-Ordner: $out ($(find "$out" -type f | wc -l) Dateien)"
