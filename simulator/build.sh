#!/usr/bin/env bash
# Baut die ECHTE Funki-Firmware (firmware/src/*.cpp) als WebAssembly für den Simulator.
# Braucht: emscripten (z. B. apt install emscripten). Bibliotheken in denselben Versionen wie platformio.ini.
set -euo pipefail
cd "$(dirname "$0")"
LIBS=${LIBS:-.libs}
mkdir -p "$LIBS" web/sim
get() { [ -d "$LIBS/$2" ] || git clone -q --depth 1 --branch "$3" "https://github.com/$1" "$LIBS/$2"; }
get lovyan03/LovyanGFX LovyanGFX 1.3.1
get knolleary/pubsubclient pubsubclient v2.8
get bblanchon/ArduinoJson ArduinoJson v7.2.1
OUT=.build; mkdir -p $OUT
FLAGS="-O2 -DARDUINO=10819 -DSIMULATION=0 -DLGFX_USE_V1
  -DARDUINOJSON_ENABLE_ARDUINO_STRING=0 -DARDUINOJSON_ENABLE_ARDUINO_STREAM=0 -DARDUINOJSON_ENABLE_ARDUINO_PRINT=0 -DARDUINOJSON_ENABLE_PROGMEM=0
  -Ioverride -Ihal -I../firmware/include -I$LIBS/LovyanGFX/src -I$LIBS/ArduinoJson/src -I$LIBS/pubsubclient/src
  -Wno-deprecated-declarations -Wno-unused-command-line-argument -Wno-inconsistent-missing-override"
objs=()
build() { local o=$OUT/$(echo "$1" | tr '/.' '__').o; objs+=("$o"); [ "$o" -nt "$1" ] && [ "$o" -nt build.sh ] && return; echo "  $1"; $2 $FLAGS -c "$1" -o "$o"; }
for f in ../firmware/src/*.cpp hal/sim.cpp $LIBS/pubsubclient/src/PubSubClient.cpp \
         $LIBS/LovyanGFX/src/lgfx/v1/{lgfx_fonts,lgfx_v1,lgfx_v1_panel,lgfx_v1_platforms,LGFXBase}.cpp; do build "$f" "em++ -std=gnu++17"; done
for f in $LIBS/LovyanGFX/src/lgfx/utility/lgfx_{tjpgd,pngle,miniz,qoi,qrcode}.c; do build "$f" emcc; done
em++ -O2 "${objs[@]}" -o web/sim/firmware.js \
  -sASYNCIFY -sASYNCIFY_STACK_SIZE=65536 -sMODULARIZE -sEXPORT_NAME=FunkiFirmware -sALLOW_MEMORY_GROWTH -sENVIRONMENT=web \
  -sEXPORTED_FUNCTIONS=_main,_sim_irq,_sim_lcd_buffer -sEXPORTED_RUNTIME_METHODS=HEAPU8 -sINITIAL_MEMORY=16777216
ls -la web/sim/firmware.*
python3 - <<PY
import json, subprocess, datetime
c = lambda *a: subprocess.run(['git', *a], capture_output=True, text=True).stdout.strip()
json.dump({'commit': c('log', '-1', '--format=%h', '--', '../firmware'), 'date': c('log', '-1', '--format=%cs', '--', '../firmware'),
           'built': datetime.date.today().isoformat()}, open('web/sim/build.json', 'w'))
PY
