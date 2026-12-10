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
- `P` ist die **Familien-Kennung**, `<funki>` die **Funki-Adresse**: der Name, der beim Einrichten des Geräts
  eingegeben wird, klein geschrieben (`Küche` → `kueche`). Funki zeigt beides unter A+B (Status).

## Einrichtung: einmal zentral, dann nur noch QR-Code

Das Repo ist öffentlich und enthält deshalb nichts Persönliches.

- **Familie einrichten (eine Person, einmal):** Website → „Ich richte die Familie ein“ (später ⚙ → Familie einrichten).
  Drei Schritte: Server (Adresse, Benutzer, Passwort), Funkis (Name + Farbe, z. B. „Oma & Opa“), QR-Codes.
  Die Liste der Funkis liegt retained als `P/cfg` auf dem Server, die Zugangsdaten nur im Browser dieser Person.
- **Funki-Link** (`docs/link.js`): `https://senseldeez.github.io/Funki/#f=<server>~<benutzer>~<passwort>~<kennung>~<adresse>[~<name>]`.
  Ein Punkt am Ende des Servers steht für `.emqxsl.com`. Steht im **QR-Code hinten am Funki** (ohne Name, ca. 100 Zeichen,
  QR Version 5 mit 0,64-mm-Modulen auf dem 28-mm-Schild) und ist mit Name der **Funki-Code** fürs Gerät.
- **Pro Funki** gibt es auf der Seite „QR-Codes“: *Code fürs Gerät* (kopieren), *3MF* (mehrfarbiges QR-Schild wie
  `QR_Schild_mehrfarbig.3mf` aus dem FreeCAD-Makro, Grau + Orange, Sichtseite oben), *PNG* (schwarz/weiß) und *Link*.
- **Familienmitglied:** Funki ins eigene WLAN bringen (s. u.), QR-Code mit der Handy-Kamera scannen. Die Website ist
  sofort fertig eingerichtet und kennt alle Funkis. Die Website ist eine installierbare App (PWA, `manifest.webmanifest`,
  `sw.js`); in der installierten App gibt es einen eigenen QR-Scanner (iPhone-Apps haben einen eigenen Speicher).
- **Funki:** Auf der WLAN-Einrichtungsseite („Funki-Setup“) gibt es nur noch ein Feld, den Funki-Code. Ist er einmal
  eingetragen, muss man beim Beschenkten nur noch WLAN und Passwort wählen. A+B 2 s vergisst nur das WLAN.
  Bei Adressen auf `*.emqxsl.com` (EMQX Cloud) und `*.hivemq.cloud` prüft Funki das Zertifikat.
- Der QR-Code enthält die Server-Zugangsdaten. Wer ihn scannt, kann der Familie schreiben. Passwort ändern = neue Codes.

Zum Ausprobieren gibt es den öffentlichen Testserver `broker.hivemq.com` (ohne Passwort, jeder kann mitlesen).

## Bedienung am Gerät

| Taste | Was passiert |
|---|---|
| A kurz | Aufwecken, neue Nachricht öffnen (erst spielt Funki das gewählte Gefühl), weiter |
| A lang | Archiv: A älter, B neuer, A lang zurück |
| B kurz | Gelesen (Funki nickt, das Licht zieht sich zusammen) |
| B lang | Reaktion: A wählt ❤️ 👍 😂 😘, B schickt, A lang bricht ab |
| A+B kurz | Status: WLAN, Server, Post, Speicher |
| A+B 2 s | WLAN vergessen und neues WLAN wählen (Server und Name bleiben) |

Nach 60 s ohne Tastendruck schläft Funki ein (Display aus). Ungelesene Post zeigt dann nur noch die Glowbar.

## Was die Glowbar sagt

Die Leiste spricht immer dieselbe Sprache. Die Website zeigt alles live unter *Hilfe → Lichter*.

| Licht | Bedeutung |
|---|---|
| ganz schwaches, langsames warmes Atmen | Funki ist wach, nichts Neues (nie ganz aus, solange das Display an ist) |
| Atmen in der Farbe des Absenders | ungelesene Post; mehrere Absender teilen sich die Leiste |
| Licht läuft von rechts herein | Post kommt gerade an |
| zieht sich zur Mitte zusammen | gelesen |
| füllt sich von links, dann grün | Reaktion gesendet und angekommen (rot = gerade kein Netz, wird nachgeholt) |
| füllt sich wie ein Balken beim Halten | langer Druck; voll = loslassen. Rot bei A+B = neues WLAN |
| ein Licht wandert hin und her | verbindet sich |
| blaues Atmen | Einrichtung offen (WLAN „Funki-Setup“) |
| aus | schläft, nichts Neues |

Beim Öffnen einer Nachricht spielt die Glowbar dasselbe Gefühl wie Funkis Gesicht: Liebe = rosa Herzschlag,
Lachen = gelbes Hüpfen, Vermissen = Blau von außen nach innen mit „Träne“, Freude = warmes Funkeln,
Party = Regenbogen, Zwinkern = kurzes Blinzeln rechts.

### Fehlercodes: rote Lichter von links zählen

| Code | Bedeutung | Was tun |
|---|---|---|
| E1 (1 rot) | WLAN nicht erreichbar (länger als 30 s) | Router an? WLAN-Passwort geändert? Sonst A+B 2 s halten und WLAN neu wählen |
| E2 (2 rot) | Server nicht erreichbar | Internet da? Server-Adresse und Port prüfen |
| E3 (3 rot) | Server lehnt Benutzer/Passwort ab | A+B 2 s halten und neuen Funki-Code einfügen |
| E4 (4 rot) | Funki-Code fehlt | A+B 2 s halten und Funki-Code einfügen |
| E5 (5 rot) | Speicher (Flash) defekt | Stecker ziehen und wieder einstecken, sonst neu flashen |

Der Code steht auch auf dem Statusbildschirm (A+B kurz) und, solange Funki online ist, auf der Website.

## Firmware bauen und flashen

Voraussetzung: [PlatformIO](https://platformio.org/) (z. B. als VS-Code-Erweiterung).

1. XIAO per USB-C anschließen, dann im Ordner `firmware`: `pio run -e xiao -t upload`
2. Beim ersten Start zeigt Funki „WLAN einrichten“ (Glowbar atmet blau). Am Handy das WLAN **Funki-Setup** wählen,
   „Configure WiFi“, WLAN und Passwort wählen und den **Funki-Code** einfügen (Website → Familie einrichten → QR-Codes
   → *Code fürs Gerät*). Speichern.

Im Flash stehen danach WLAN und Funki-Code; A+B 2 s löscht nur das WLAN. `firmware-merged.bin` löscht alles.

Zusätzlich entsteht `firmware/.pio/build/xiao/firmware-merged.bin` (ein Abbild ab Adresse 0x0).

**Am echten Gerät noch prüfen:** Ist das Bild gespiegelt oder gedreht, in `firmware/include/config.h`
`DISPLAY_ROTATION` ändern (0–7). Die Farben sind auf das IPS-Panel von Waveshare eingestellt (`invert = true`
in `display.h`); sehen sie wie ein Negativ aus, dort auf `false` setzen.

## Simulation in Wokwi

Wokwi kennt kein ST7789, darum gibt es die Umgebung `sim` mit einem ILI9341 (gleiche Grafikbefehle,
benutzt wird nur der obere 240×240-Bereich), dem offenen WLAN „Wokwi-GUEST“ und dem öffentlichen Testserver
(Funki-Adresse `test`, Kennung siehe `platformio.ini`).

- VS Code: `pio run -e sim`, dann mit der Wokwi-Erweiterung `firmware/sim/wokwi.toml` starten.
- Ohne VS Code, per Skript (Node + Playwright):
  `node tools/wokwi-sim.js firmware/.pio/build/sim/firmware-merged.bin firmware/sim/diagram.json ausgabe/`
- Tasten: in Wokwi `A` und `B` auf der Tastatur oder die Knöpfe anklicken. Wokwi läuft deutlich langsamer
  als Echtzeit, lange Drücke deshalb etwas länger halten.

## Website (GitHub Pages)

Die Website liegt komplett in `docs/` und braucht keinen Server.

**Einschalten:** Repo auf GitHub → *Settings* → *Pages* → *Build and deployment*: Source **Deploy from a branch**,
Branch **main**, Ordner **/docs** → *Save*. Nach ca. einer Minute ist sie unter
`https://senseldeez.github.io/Funki/` erreichbar (Groß-/Kleinschreibung wie der Repo-Name).

**EMQX Cloud Serverless** (kostenloses Kontingent, reicht für die Familie locker): Deployment anlegen, unter
*Access Control → Authentication* zwei Zugänge (einen für die Funkis, einen für die Website) erstellen.
Die Website braucht die WebSocket-Adresse `wss://<adresse>.emqxsl.com:8084/mqtt`, die Funkis die Adresse
`<adresse>.emqxsl.com` mit Port 8883. Serverless kennt nur verschlüsselte Verbindungen (8883 und 8084).

**Update ohne neu einzurichten:** `firmware-merged.bin` (ab 0x0) löscht beim Flashen auch WLAN und Server-Zugang.
Für ein Update eines eingerichteten Funki nur `firmware.bin` an Adresse 0x10000 flashen
(`pio run -e xiao -t upload` macht das automatisch).

Lokal testen: im Ordner `docs` z. B. `python3 -m http.server` und `http://localhost:8000` öffnen.

## Bibliotheken

LovyanGFX (Display, Sprites, JPEG), WiFiManager, PubSubClient, Adafruit NeoPixel, ArduinoJson; auf der Website MQTT.js
(liegt in `docs/vendor/`, MIT-Lizenz).
