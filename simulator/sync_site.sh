#!/usr/bin/env bash
# Kopiert die echte Website (docs/) in den Simulator. Einzige Änderung: eine Zeile, die den
# WebSocket zum Server auf den Broker im Simulator umlenkt (sim/ws-shim.js).
set -euo pipefail
cd "$(dirname "$0")"
rm -rf web/site && cp -r ../docs web/site
python3 - <<'PY'
p = 'web/site/index.html'
s = open(p, encoding='utf-8').read()
tag = '<script src="vendor/mqtt.min.js"></script>'
assert tag in s
s = s.replace(tag, '<script src="../sim/ws-shim.js"></script><!-- Simulator: Server-Verbindung umlenken -->\n' + tag, 1)
open(p, 'w', encoding='utf-8').write(s)
PY
echo "Website kopiert: $(ls web/site | wc -l) Dateien"
