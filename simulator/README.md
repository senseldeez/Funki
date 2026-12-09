# Funki-Vorschau (Simulator + 3D-Modell)

Eine Seite mit drei Ansichten:

- **Simulation**: Die echte Firmware aus `firmware/src` läuft unverändert als WebAssembly im Browser
  (LovyanGFX, PubSubClient, ArduinoJson echt; Hardware-Schicht in `hal/` nachgebaut). Daneben die echte
  Website aus `docs/` als Handy. Beide reden MQTT mit einem kleinen Broker im Browser (`web/sim/broker.js`).
  Einrichtung (WiFiManager-Portal), Ausfälle (WLAN, Internet, Server, Passwort, Speicher) lassen sich durchspielen.
- **3D-Modell**: aus der FreeCAD-Baugruppe exportiert (`model/export_model.py`), mit three.js.
  Kabel, Lochraster-Platinen, Brücken und Lötpunkte nach der Bauanleitung in `web/model/wiring.js`.
- **Was ist echt**: was echt läuft und was nachgebaut ist.

## Bauen

```bash
./build.sh            # Firmware → web/sim/firmware.{js,wasm} (emscripten 3.1.x, holt LovyanGFX/PubSubClient/ArduinoJson nach .libs/)
./sync_site.sh        # docs/ → web/site/ (eine Zeile: WebSocket auf den Simulator-Broker umlenken)
# 3D-Daten aus der FreeCAD-Datei (FreeCAD 26.3, freecadcmd):
FUNKI_FCSTD=/pfad/Funki_Pult.FCStd FUNKI_OUT=web/model freecadcmd -c "exec(open('model/export_model.py').read())"
cd web && python3 -m http.server 8765   # dann http://localhost:8765/
./make_artifact.sh /tmp/funki-artifact   # Ordner für eine Claude-Artifact-Seite (Bibliotheken vom CDN, Modell als Base64)
```

Die erzeugten Dateien (Firmware-WASM, Website-Kopie, 3D-Daten) stehen nicht im Repo.
Die Zugangsdaten in der Simulation (`web/app.js`, `SIM`) sind ausgedacht.
