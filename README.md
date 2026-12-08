# Funki

Ein kleines Nachrichtengerät für die Familie: 1,3"-Farbdisplay, Leuchtleiste (Glowbar) und zwei Tasten.
Über eine Website schickt man Texte, Zeichnungen und Fotos. Funki zeigt sie an, meldet „angekommen“,
„angesehen“ und „gelesen“ zurück und kann mit ❤️ 👍 😂 😘 antworten. Im Leerlauf ist das ganze Display Funkis Gesicht.

```
firmware/   Firmware für den XIAO ESP32C3 (PlatformIO)
docs/       Sende-Website (statisch, läuft auf GitHub Pages)
tools/      Wokwi-Simulation per Skript
```

## So hängt alles zusammen

```
 Handy / Laptop                    HiveMQ Cloud (MQTT)                 Funki (ESP32-C3)
 Website (GitHub Pages)  ──wss──▶  P/inbox/<funki>/<id>  (retained) ──tls──▶ speichert Bild, löscht es am Broker
                        ◀──────── P/evt/<funki>/<id>    angekommen/angesehen/gelesen/Reaktion
                        ◀──────── P/status/<funki>      online, ungelesen, Empfang
                         ──────▶  P/log/<funki>/<id>    Verlauf (mit Mini-Vorschau)
```

- Die Website rendert **jede** Nachricht (Text, Zeichnung, Foto) zu einem 240×240-JPEG (meist 5–15 KB, höchstens 24 KB).
  Funki muss deshalb keine Schriften oder Emojis kennen, nur JPEG anzeigen.
- Jede Nachricht hat ihr eigenes retained Topic. Ist ein Funki offline, wartet die Nachricht auf dem Broker,
  bis er wieder da ist. Danach liegt sie im Flash des Geräts (ca. 80 Bilder) und wird am Broker gelöscht.
- `P` ist der Topic-Anfang aus `docs/config.js` (`prefix`) und `firmware/include/secrets.h` (`TOPIC_PREFIX`).
  `<funki>` ist der Name, der beim Einrichten des Geräts eingegeben wird, klein geschrieben (`Oma` → `oma`).

## Bedienung am Gerät

| Taste | Was passiert |
|---|---|
| A kurz | Aufwecken, neue Nachricht öffnen (erst spielt Funki das gewählte Gefühl), weiter |
| A lang | Archiv: A älter, B neuer, A lang zurück |
| B kurz | Gelesen (Funki nickt, Glowbar geht aus) |
| B lang | Reaktion: A wählt ❤️ 👍 😂 😘, B schickt, A lang bricht ab |
| A+B kurz | Status: WLAN, Server, Post, Speicher |
| A+B 2 s | WLAN vergessen und neu einrichten |

Nach 60 s ohne Tastendruck schläft Funki ein (Display aus). Ungelesene Post zeigt dann nur noch die Glowbar,
in der Farbe des Absenders (mehrere Absender teilen sich die Leiste) und mit dem gewählten Effekt.

## Firmware bauen und flashen

Voraussetzung: [PlatformIO](https://platformio.org/) (z. B. als VS-Code-Erweiterung).

1. `firmware/include/secrets.example.h` nach `firmware/include/secrets.h` kopieren und ausfüllen
   (HiveMQ-Cloud-Adresse, Geräte-Benutzer, Passwort, `MQTT_TLS_CHECK 1`, gleicher `TOPIC_PREFIX` wie in `docs/config.js`).
   `secrets.h` steht in `.gitignore` und landet nie im Repo. Ohne `secrets.h` baut die Firmware mit dem
   öffentlichen Testbroker (nur zum Ausprobieren, dort kann jeder mitlesen).
2. XIAO per USB-C anschließen, dann im Ordner `firmware`: `pio run -e xiao -t upload`
3. Beim ersten Start zeigt Funki „WLAN einrichten“. Am Handy das WLAN **Funki-Setup** wählen, Heim-WLAN
   eintragen und bei „Wem gehört dieser Funki?“ den Namen genau wie in `docs/config.js` eingeben.

Zusätzlich entsteht `firmware/.pio/build/xiao/firmware-merged.bin` (ein Abbild ab Adresse 0x0).

**Am echten Gerät noch prüfen:** Ist das Bild gespiegelt oder gedreht, in `firmware/include/config.h`
`DISPLAY_ROTATION` ändern (0–7). Die Farben sind auf das IPS-Panel von Waveshare eingestellt (`invert = true`
in `display.h`); sehen sie wie ein Negativ aus, dort auf `false` setzen.

## Simulation in Wokwi

Wokwi kennt kein ST7789, darum gibt es die Umgebung `sim` mit einem ILI9341 (gleiche Grafikbefehle,
benutzt wird nur der obere 240×240-Bereich) und dem offenen WLAN „Wokwi-GUEST“.

- VS Code: `pio run -e sim`, dann mit der Wokwi-Erweiterung `firmware/sim/wokwi.toml` starten.
- Ohne VS Code, per Skript (Node + Playwright):
  `node tools/wokwi-sim.js firmware/.pio/build/sim/firmware-merged.bin firmware/sim/diagram.json ausgabe/`
- Tasten: in Wokwi `A` und `B` auf der Tastatur oder die Knöpfe anklicken. Wokwi läuft deutlich langsamer
  als Echtzeit, lange Drücke deshalb etwas länger halten.

## Website (GitHub Pages)

Die Website liegt komplett in `docs/` und braucht keinen Server.

**Einschalten:** Repo auf GitHub → *Settings* → *Pages* → *Build and deployment*: Source **Deploy from a branch**,
Branch **main**, Ordner **/docs** → *Save*. Nach ca. einer Minute ist sie unter
`https://senseldeez.github.io/funki/` erreichbar.

**Zugangsdaten schützen:** Das Repo ist öffentlich. Deshalb stehen die Broker-Zugangsdaten nicht im Klartext
in der Website, sondern mit dem Familienpasswort verschlüsselt (AES-GCM, Schlüssel per PBKDF2 aus dem Passwort):

1. In HiveMQ Cloud zwei Zugänge anlegen: einen für die Geräte, einen für die Website.
2. `https://senseldeez.github.io/funki/werkzeug.html` öffnen (oder lokal), WebSocket-Adresse
   (`wss://<cluster>.s1.eu.hivemq.cloud:8884/mqtt`), Website-Benutzer, Passwort und das Familienpasswort eingeben.
   Das Werkzeug testet die Verbindung und gibt einen verschlüsselten Block aus.
3. Den Block in `docs/config.js` bei `zugang:` einsetzen, die Familie unter `familie:` eintragen, committen.

Ab dann fragt die Website einmal nach dem Familienpasswort (und merkt es sich auf Wunsch). Wer es nicht kennt,
kommt nicht an die Zugangsdaten. Ein langes Passwort aus mehreren Wörtern macht das Raten praktisch unmöglich.

Lokal testen: im Ordner `docs` z. B. `python3 -m http.server` und `http://localhost:8000` öffnen.

## Bibliotheken

LovyanGFX (Display, Sprites, JPEG), WiFiManager, PubSubClient, Adafruit NeoPixel, ArduinoJson; auf der Website MQTT.js
(liegt in `docs/vendor/`, MIT-Lizenz).
