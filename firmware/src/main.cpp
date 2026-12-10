// Funki – Nachrichtengerät für die Familie
// XIAO ESP32C3 + 1,3" ST7789 240x240 + NeoPixel-Glowbar + 2 Tasten
//
// Bedienung:
//   A kurz  aufwecken / Nachricht öffnen / weiter       A lang  Archiv (A älter, B neuer, A lang zurück)
//   B kurz  gelesen                                      B lang  Reaktion senden (A wählt, B schickt)
//   A+B kurz  Status                                     A+B 2 s WLAN vergessen und neu waehlen
#include <ArduinoJson.h>
#include <driver/gpio.h>
#include "config.h"
#include "display.h"
#include "face.h"
#include "modules.h"

LGFX tft;

enum Mode : uint8_t { M_FACE, M_INTRO, M_MSG, M_ARCHIVE, M_REACT, M_STATUS, M_SETUP, M_SLEEP };
static const char* MODE_NAME[] = {"Gesicht", "Intro", "Nachricht", "Archiv", "Reaktion", "Status", "Setup", "Schlaf"};
static Mode mode = M_FACE, reactFrom = M_MSG;
static int cur = -1;                 // angezeigte Nachricht
static uint32_t lastInput = 0, modeT0 = 0, barUntil = 0;
static bool screenOff = false, barShown = false, resetShown = false;
static int reactSel = 0;
static volatile bool arrived = false;
static char arrivedFrom[20];
static uint32_t arrivedCol = COL_AMBER;

static const char* REACT_ID[] = {"heart", "like", "laugh", "kiss"};
static const char* REACT_TXT[] = {"Herz", "Super", "Lachen", "Kuss"};
#define BL_ON 200

// ---------- kleine Helfer ----------
static uint16_t c565(uint32_t c) { return tft.color565((c >> 16) & 255, (c >> 8) & 255, c & 255); }

// Umlaute für die eingebauten Schriften umschreiben
static String de(const char* s) {
  String o;
  for (const uint8_t* p = (const uint8_t*)s; *p; p++) {
    if (*p == 0xC3 && p[1]) {
      uint8_t d = *++p;
      o += d == 0xA4 ? "ae" : d == 0xB6 ? "oe" : d == 0xBC ? "ue" : d == 0x84 ? "Ae" : d == 0x96 ? "Oe" : d == 0x9C ? "Ue" : d == 0x9F ? "ss" : "";
    } else if (*p < 0x80) o += (char)*p;
  }
  return o;
}

static void setMode(Mode m) {
  if (m != mode) Serial.printf("[ui] %s -> %s\n", MODE_NAME[mode], MODE_NAME[m]);
  mode = m;
  modeT0 = millis();
}

static void backlight(uint8_t v) { tft.setBrightness(v); }

// ---------- Glowbar: Grundzustand aus Netz, Fehlern und Nachrichten ableiten ----------
static uint8_t currentError() { return store::ok() ? net::error() : (uint8_t)net::E_STORAGE; }

static void updateGlowBase() {
  if (net::portalActive()) { glow::setBase(glow::B_SETUP); return; }
  uint8_t err = currentError();
  if (err) { glow::setBase(glow::B_ERROR, nullptr, 0, err); return; }
  if (!net::mqttOk()) { glow::setBase(glow::B_CONNECT); return; }
  uint32_t cols[GLOW_COUNT];
  uint8_t n = 0;
  int newest = -1;
  for (int i = 0; i < store::count(); i++) {
    Meta* m = store::at(i);
    if (m->state == ST_READ) continue;
    newest = i;
    bool dup = false;
    for (uint8_t k = 0; k < n; k++) dup |= cols[k] == m->col;
    if (!dup && n < GLOW_COUNT) cols[n++] = m->col;
  }
  if (newest >= 0) glow::setBase(glow::B_UNREAD, cols, n);
  else if (mode == M_SLEEP && screenOff) glow::setBase(glow::B_OFF);
  else glow::setBase(glow::B_IDLE);     // wach: nie ganz aus, nur ein ruhiges Atmen
}

// Funkis Gesicht und Glowbar spielen dasselbe Gefühl
static void feel(face::Clip c, uint32_t col = COL_AMBER) {
  face::play(c);
  static const glow::Anim G[] = {glow::A_NONE, glow::A_ARRIVE, glow::A_LOVE, glow::A_LAUGH, glow::A_MISS, glow::A_WINK,
                                 glow::A_NOD, glow::A_SLEEP, glow::A_WAKE, glow::A_PARTY, glow::A_JOY};
  if (c < sizeof(G) / sizeof(G[0]) && G[c] != glow::A_NONE) glow::play(G[c], col);
}

// ---------- Bildschirme ----------
static void drawSenderBar(const Meta& m, int idx, int total) {
  uint16_t bg = c565(m.col);
  uint32_t c = m.col;
  int lum = ((c >> 16) & 255) * 3 + ((c >> 8) & 255) * 6 + (c & 255);
  uint16_t fg = lum > 1300 ? TFT_BLACK : TFT_WHITE;
  tft.fillRoundRect(8, 196, 224, 36, 18, bg);
  tft.setFont(&fonts::FreeSansBold12pt7b);
  tft.setTextColor(fg);
  tft.setTextDatum(middle_left);
  tft.drawString(("von " + de(m.from)).c_str(), 22, 214);
  tft.setFont(&fonts::FreeSans9pt7b);
  tft.setTextDatum(middle_right);
  char right[24] = "";
  if (total > 0) snprintf(right, sizeof(right), "%d/%d", idx + 1, total);
  else if (m.ts) {
    time_t t = m.ts;
    struct tm tmv;
    localtime_r(&t, &tmv);
    strftime(right, sizeof(right), "%H:%M", &tmv);
  }
  tft.drawString(right, 222, 214);
}

static void drawMessage(int i, bool bar) {
  Meta* m = store::at(i);
  if (!m) return;
  char p[40];
  store::jpgPath(*m, p, sizeof(p));
  tft.startWrite();
  if (!tft.drawJpgFile(LittleFS, p, 0, 0, 240, 240)) {
    tft.fillRect(0, 0, 240, 240, c565(COL_BG));
    tft.setFont(&fonts::FreeSansBold12pt7b);
    tft.setTextColor(c565(COL_AMBER));
    tft.setTextDatum(middle_center);
    tft.drawString("Bild kaputt :(", 120, 110);
  }
  if (bar) drawSenderBar(*m, i, mode == M_ARCHIVE ? store::count() : 0);
  tft.endWrite();
  barShown = bar;
  barUntil = millis() + SENDER_BAR_MS;
}

static void drawIcon(int k, int cx, int cy, int s, bool sel) {
  if (sel) tft.fillCircle(cx, cy, s + 6, c565(COL_AMBER));
  tft.fillCircle(cx, cy, s + 2, c565(0x1c2335));
  uint16_t yel = c565(0xffd84a), dark = c565(0x4a1f1a), red = c565(0xff4f7b);
  int r = s * 2 / 3;
  switch (k) {
    case 0:  // Herz
      tft.fillCircle(cx - r / 2, cy - r / 4, r / 2 + 1, red);
      tft.fillCircle(cx + r / 2, cy - r / 4, r / 2 + 1, red);
      tft.fillTriangle(cx - r, cy - r / 8, cx + r, cy - r / 8, cx, cy + r, red);
      break;
    case 1:  // Daumen hoch
      tft.fillRoundRect(cx - r / 2, cy - r / 6, r + r / 3, r, r / 5, yel);
      tft.fillRoundRect(cx - r / 2 + 2, cy - r, r / 2, r, r / 5, yel);
      tft.fillRect(cx - r, cy - r / 6, r / 3, r, c565(0xff7f73));
      break;
    case 2:  // Lachen
      tft.fillCircle(cx, cy, r, yel);
      tft.drawLine(cx - r / 2, cy - r / 2, cx - r / 5, cy - r / 4, dark);
      tft.drawLine(cx - r / 5, cy - r / 4, cx - r / 2, cy, dark);
      tft.drawLine(cx + r / 2, cy - r / 2, cx + r / 5, cy - r / 4, dark);
      tft.drawLine(cx + r / 5, cy - r / 4, cx + r / 2, cy, dark);
      tft.fillArc(cx, cy + r / 8, r / 2, 0, 0, 180, dark);
      break;
    case 3:  // Kuss
      tft.fillCircle(cx, cy, r, yel);
      tft.fillCircle(cx - r / 3, cy - r / 4, 2, dark);
      tft.drawLine(cx + r / 5, cy - r / 4, cx + r / 2, cy - r / 4, dark);
      tft.fillCircle(cx, cy + r / 3, r / 6, dark);
      tft.fillCircle(cx + r / 2 + 2, cy + r / 3, r / 5, red);
      tft.fillCircle(cx + r / 2 + r / 4, cy + r / 3, r / 5, red);
      tft.fillTriangle(cx + r / 2 - 2, cy + r / 3 + 1, cx + r + 4, cy + r / 3 + 1, cx + r / 2 + r / 8, cy + r / 3 + r / 2, red);
      break;
  }
}

static void drawReact() {
  tft.startWrite();
  tft.fillRoundRect(4, 128, 232, 108, 16, c565(COL_BG));
  tft.drawRoundRect(4, 128, 232, 108, 16, c565(COL_AMBER));
  for (int k = 0; k < 4; k++) drawIcon(k, 36 + k * 56, 170, 18, k == reactSel);
  tft.setFont(&fonts::FreeSansBold9pt7b);
  tft.setTextDatum(middle_center);
  tft.setTextColor(c565(COL_CREAM), c565(COL_BG));
  tft.fillRect(10, 200, 220, 30, c565(COL_BG));
  tft.drawString(REACT_TXT[reactSel], 120, 206);
  tft.setFont(&fonts::Font0);
  tft.setTextColor(c565(0x8a6230), c565(COL_BG));
  tft.drawString("A: weiter   B: senden   A lang: zurueck", 120, 226);
  tft.endWrite();
}

static void drawStatus() {
  tft.startWrite();
  tft.fillRect(0, 0, 240, 240, c565(COL_BG));
  tft.setFont(&fonts::FreeSansBold12pt7b);
  tft.setTextColor(c565(COL_AMBER));
  tft.setTextDatum(top_left);
  tft.drawString(("Funki " + de(net::deviceName())).c_str(), 12, 10);
  tft.drawFastHLine(12, 40, 216, c565(0x8a6230));
  tft.setFont(&fonts::FreeSans9pt7b);
  char l[64];
  int y = 48;
  auto row = [&](const char* k, const String& v, bool ok) {
    tft.setTextColor(c565(0xc9d2ff));
    tft.drawString(k, 12, y);
    tft.setTextColor(ok ? c565(COL_CREAM) : c565(0xff7f73));
    if (tft.textWidth(v.c_str()) <= 128) tft.drawString(v.c_str(), 100, y);
    else {
      tft.setFont(&fonts::Font2);                                     // lange Werte kleiner
      if (tft.textWidth(v.c_str()) <= 136) tft.drawString(v.c_str(), 100, y + 2);
      else {                                                          // passt nicht: eigene Zeile darunter
        y += 18;
        tft.setFont(&fonts::FreeSans9pt7b);
        if (tft.textWidth(v.c_str()) > 204) tft.setFont(&fonts::Font2);
        tft.drawString(v.c_str(), 24, y);
      }
      tft.setFont(&fonts::FreeSans9pt7b);
    }
    y += 20;
  };
  uint8_t err = currentError();
  if (err) snprintf(l, sizeof(l), "E%d %s", err, net::errorText(err));
  row("Fehler", err ? String(l) : String("keiner"), !err);
  row("Adresse", net::deviceId(), true);
  row("Kennung", net::prefix()[0] ? String(net::prefix()) : String("fehlt"), net::prefix()[0]);
  if (net::wifiOk()) {
    int q = constrain(2 * (net::rssi() + 100), 0, 100);
    snprintf(l, sizeof(l), "%s (%d %%)", de(net::wifiName()).c_str(), q);
    row("WLAN", l, q > 30);
  } else row("WLAN", "getrennt", false);
  row("Server", net::mqttOk() ? String("verbunden") : String("getrennt"), net::mqttOk());
  snprintf(l, sizeof(l), "%d, davon %d neu", store::count(), store::unreadCount());
  row("Post", l, true);
  snprintf(l, sizeof(l), "%u KB frei", (unsigned)(store::fsFree() / 1024));
  row("Speicher", l, store::fsFree() > MIN_FS_FREE);
  row("Version", FW_VERSION, true);
  tft.setFont(&fonts::Font0);
  tft.setTextColor(c565(0x8a6230));
  tft.setTextDatum(bottom_center);
  tft.drawString("Taste druecken: zurueck", 120, 236);
  tft.endWrite();
}

static void drawSetup() {
  tft.startWrite();
  tft.fillRect(0, 0, 240, 240, c565(COL_BG));
  tft.setTextDatum(top_left);
  tft.setFont(&fonts::FreeSansBold12pt7b);
  tft.setTextColor(c565(COL_AMBER));
  tft.drawString("WLAN einrichten", 12, 10);
  tft.drawFastHLine(12, 40, 216, c565(0x8a6230));
  tft.setFont(&fonts::FreeSans9pt7b);
  const bool ready = net::serverHost()[0] && net::prefix()[0];
  const char* lines[] = {"1. Am Handy das WLAN", "   \"Funki-Setup\" waehlen.", "2. Die Seite oeffnet sich", "   von selbst (sonst", "   192.168.4.1 aufrufen).",
                         ready ? "3. Dein WLAN waehlen," : "3. WLAN waehlen und", ready ? "   Passwort eingeben." : "   Funki-Code einfuegen.", "4. Speichern. Fertig!"};
  int y = 52;
  for (auto s : lines) {
    tft.setTextColor(s[0] == ' ' ? c565(0xc9d2ff) : c565(COL_CREAM));
    tft.drawString(s, 12, y);
    y += 22;
  }
  tft.endWrite();
}

static void drawResetBar(float p) {
  tft.startWrite();
  tft.fillRoundRect(10, 176, 220, 56, 12, c565(0x1c2335));
  tft.setFont(&fonts::FreeSansBold9pt7b);
  tft.setTextColor(c565(0xff7f73));
  tft.setTextDatum(top_center);
  tft.drawString("Neues WLAN: halten...", 120, 184);
  tft.drawRoundRect(20, 210, 200, 14, 7, c565(0xff7f73));
  tft.fillRoundRect(22, 212, (int)(196 * p), 10, 5, c565(0xff7f73));
  tft.endWrite();
}

// Bildschirm zum aktuellen Modus neu aufbauen
static void redraw() {
  switch (mode) {
    case M_FACE: case M_INTRO: case M_SLEEP: face::redrawAll(); break;
    case M_MSG: case M_ARCHIVE: drawMessage(cur, true); break;
    case M_REACT: drawMessage(cur, false); drawReact(); break;
    case M_STATUS: drawStatus(); break;
    case M_SETUP: drawSetup(); break;
  }
}

// ---------- Aktionen ----------
static void markSeen(int i) {
  Meta* m = store::at(i);
  if (m && m->state == ST_NEW) {
    m->state = ST_SEEN;
    store::save();
    net::queueEvent(m->id);
  }
}

static void showMsg(int i, Mode m) {
  cur = i;
  setMode(m);
  markSeen(i);
  drawMessage(i, true);
  Serial.printf("[ui] zeige Nachricht %s von %s\n", store::at(i)->id, store::at(i)->from);
  updateGlowBase();
}

static void openUnread(int i) {   // erst Funkis Gefühl, dann das Bild
  cur = i;
  Meta* m = store::at(i);
  setMode(M_INTRO);
  face::redrawAll();
  feel(face::clipForMood(m->mood), m->col);
}

static void toFace(face::Clip c = face::NONE) {
  setMode(M_FACE);
  face::redrawAll();
  if (c != face::NONE) feel(c);
}

static void markRead(int i) {
  Meta* m = store::at(i);
  if (!m) return;
  if (m->state != ST_READ) {
    m->state = ST_READ;
    store::save();
    net::queueEvent(m->id);
  }
  updateGlowBase();
}

static int nextUnreadAfter(int i) {
  for (int k = i + 1; k < store::count(); k++) if (store::at(k)->state != ST_READ) return k;
  return store::firstUnread();
}

// ---------- Neue Nachricht vom Netz ----------
static uint32_t parseColor(const char* s) {
  if (!s || *s != '#') return COL_AMBER;
  return strtoul(s + 1, nullptr, 16);
}

static void onMessage(const char* id, const uint8_t* data, size_t len) {
  const uint8_t* nl = (const uint8_t*)memchr(data, '\n', min<size_t>(len, 600));
  if (!nl) { Serial.println("[msg] ohne Kopfzeile, verworfen"); net::queueClear(id); return; }
  JsonDocument doc;
  if (deserializeJson(doc, (const char*)data, nl - data)) { Serial.println("[msg] Kopfzeile kaputt"); net::queueClear(id); return; }
  Meta m = {};
  strlcpy(m.id, id, sizeof(m.id));
  strlcpy(m.from, doc["from"] | "?", sizeof(m.from));
  strlcpy(m.mood, doc["mood"] | "", sizeof(m.mood));
  strlcpy(m.fx, doc["fx"] | "pulse", sizeof(m.fx));
  m.col = parseColor(doc["col"] | "#ffb547");
  m.ts = doc["ts"] | net::now();
  m.state = ST_NEW;
  const uint8_t* jpg = nl + 1;
  size_t jl = len - (jpg - data);
  bool ok = store::add(m, jpg, jl);
  Serial.printf("[msg] %s von %s, %u Bytes JPEG, Gefuehl '%s', Glowbar '%s' -> %s\n", m.id, m.from, (unsigned)jl, m.mood, m.fx,
                ok ? "gespeichert" : "schon da/kaputt");
  net::queueClear(id);
  if (ok) {
    net::queueEvent(m.id);
    strlcpy(arrivedFrom, m.from, sizeof(arrivedFrom));
    arrivedCol = m.col;
    arrived = true;
  }
}

// ---------- Tasten ----------
static void handle(buttons::Event e) {
  using namespace buttons;
  if (e == NONE) return;
  static const char* EN[] = {"", "A kurz", "A lang", "B kurz", "B lang", "A+B kurz", "A+B lang"};
  Serial.printf("[taste] %s (%s)\n", EN[e], MODE_NAME[mode]);
  lastInput = millis();

  if (e == AB_LONG) {
    tft.fillRect(0, 0, 240, 240, c565(COL_BG));
    tft.setFont(&fonts::FreeSansBold12pt7b);
    tft.setTextColor(c565(COL_AMBER));
    tft.setTextDatum(middle_center);
    tft.drawString("WLAN vergessen...", 120, 110);
    tft.drawString("Neustart", 120, 140);
    glow::hold(0, 0);
    glow::play(glow::A_RESET);
    for (int i = 0; i < 40; i++) { glow::update(); delay(25); }
    net::resetWifi();
    return;
  }
  if (mode == M_SLEEP) {               // erster Druck weckt nur
    screenOff = false;
    backlight(BL_ON);
    toFace(face::WAKE);
    updateGlowBase();
    return;
  }
  if (mode == M_SETUP) { if (e == AB_SHORT) { setMode(M_STATUS); drawStatus(); } return; }
  if (e == AB_SHORT) { setMode(M_STATUS); drawStatus(); return; }
  if (mode == M_STATUS) { toFace(); return; }

  switch (mode) {
    case M_FACE:
    case M_INTRO:
      if (e == A_SHORT) {
        if (mode == M_INTRO) { showMsg(cur, M_MSG); break; }
        int u = store::firstUnread();
        if (u >= 0) openUnread(u);
        else if (store::count()) showMsg(store::count() - 1, M_MSG);
        else feel(face::WINK);
      } else if (e == A_LONG) {
        if (store::count()) showMsg(store::count() - 1, M_ARCHIVE);
        else feel(face::MISS);
      } else if (e == B_SHORT) {
        feel(face::NOD);
      } else if (e == B_LONG) {
        feel(face::LOVE);
      }
      break;

    case M_MSG:
      if (e == A_SHORT) {
        int n = nextUnreadAfter(cur);
        if (n >= 0 && n != cur) openUnread(n);
        else toFace(face::JOY);
      } else if (e == B_SHORT) {
        markRead(cur);
        toFace();
        face::play(face::NOD);
        glow::play(glow::A_READ, store::at(cur)->col);
      } else if (e == B_LONG) {
        reactFrom = mode; reactSel = 0; setMode(M_REACT); drawReact();
      } else if (e == A_LONG) {
        showMsg(store::count() - 1, M_ARCHIVE);
      }
      break;

    case M_ARCHIVE:
      if (e == A_SHORT) { if (cur > 0) showMsg(cur - 1, M_ARCHIVE); }
      else if (e == B_SHORT) { if (cur < store::count() - 1) showMsg(cur + 1, M_ARCHIVE); }
      else if (e == A_LONG) toFace();
      else if (e == B_LONG) { reactFrom = mode; reactSel = 0; setMode(M_REACT); drawReact(); }
      break;

    case M_REACT:
      if (e == A_SHORT) { reactSel = (reactSel + 1) % 4; drawReact(); }
      else if (e == B_SHORT) {
        Meta* m = store::at(cur);
        strlcpy(m->react, REACT_ID[reactSel], sizeof(m->react));
        m->state = ST_SEEN;   // damit markRead den neuen Zustand meldet
        markRead(cur);
        Serial.printf("[ui] Reaktion %s an %s\n", REACT_ID[reactSel], m->from);
        static const face::Clip RC[] = {face::LOVE, face::NOD, face::LAUGH, face::LOVE};
        static const uint32_t RCOL[] = {0xff3f7f, 0xffd84a, 0xffd84a, 0xff5fa2};
        toFace();
        face::play(RC[reactSel]);
        glow::play(glow::A_SEND, RCOL[reactSel]);   // füllt sich, dann grün (angekommen) oder rot
      } else if (e == A_LONG) {
        setMode(reactFrom);
        drawMessage(cur, true);
      }
      break;
    default: break;
  }
}

// ---------- Arduino ----------
void setup() {
  Serial.begin(115200);
  delay(50);
  Serial.printf("\n[funki] Version %s startet, Heap %u KB\n", FW_VERSION, (unsigned)(ESP.getFreeHeap() / 1024));
  tft.init();
#if !SIMULATION
  // Weichere Flanken auf den Display-Leitungen (ca. 10 statt 20 mA Treiberstärke):
  // weniger Klingeln am 14-cm-Kabel, siehe Elektrik-Prüfung (ngspice) 09.12.
  for (gpio_num_t p : {(gpio_num_t)PIN_TFT_SCK, (gpio_num_t)PIN_TFT_MOSI, (gpio_num_t)PIN_TFT_DC, (gpio_num_t)PIN_TFT_CS})
    gpio_set_drive_capability(p, GPIO_DRIVE_CAP_1);
#endif
  tft.setRotation(DISPLAY_ROTATION);
  tft.fillScreen(TFT_BLACK);
  backlight(BL_ON);
  glow::begin();
  buttons::begin();
  store::begin();
  face::begin();
  face::setSignal(.1f);
  glow::setBase(glow::B_CONNECT);
  net::begin(onMessage);
  if (net::portalActive()) { setMode(M_SETUP); drawSetup(); }
  updateGlowBase();
  feel(face::WAKE);
  lastInput = millis();
  Serial.printf("[funki] Name '%s' (Adresse '%s', Kennung '%s'), Heap %u KB\n", net::deviceName(), net::deviceId(), net::prefix(), (unsigned)(ESP.getFreeHeap() / 1024));
}

void loop() {
  static bool wasMqtt = false, wasPortal = false;
  net::loop();
  uint32_t now = millis();

  // Verbindungszustand
  bool mq = net::mqttOk();
  if (mq != wasMqtt) {
    wasMqtt = mq;
    face::setSignal(mq ? .35f : .1f);
    updateGlowBase();
  }
  bool po = net::portalActive();
  if (po != wasPortal) {
    wasPortal = po;
    if (po) { setMode(M_SETUP); drawSetup(); }
    else if (mode == M_SETUP) toFace(face::JOY);
    updateGlowBase();
  }

  // neue Nachricht angekommen
  if (arrived) {
    arrived = false;
    updateGlowBase();
    if (mode == M_FACE && !screenOff) feel(face::POST, arrivedCol);
    else glow::play(glow::A_ARRIVE, arrivedCol);
    net::publishStatus();
  }

  // Tasten
  buttons::Event e = buttons::poll();
  float cp = buttons::chordProgress();
  // langer Druck: Glowbar füllt sich als Fortschrittsbalken (erst nach kurzer Zeit, damit Tipps ruhig bleiben)
  float hp = buttons::holdProgress();
  if (cp > .25f) glow::hold((cp - .25f) / .75f, 0xff1a1a);
  else if (hp > .2f) glow::hold((hp - .2f) / .8f, COL_AMBER);
  else glow::hold(0, 0);
  if (cp > .15f && mode != M_SLEEP) { drawResetBar(cp); resetShown = true; }
  else if (resetShown && !buttons::anyDown()) { resetShown = false; if (e == buttons::NONE) redraw(); }
  handle(e);
  now = millis();

  // Zeitabläufe
  switch (mode) {
    case M_INTRO:
      if ((!face::busy() && now - modeT0 > 600) || now - modeT0 > 4000) showMsg(cur, M_MSG);
      break;
    case M_MSG: case M_ARCHIVE:
      if (barShown && (int32_t)(now - barUntil) > 0) drawMessage(cur, false);
      if (now - lastInput > VIEW_TIMEOUT_MS) toFace();
      break;
    case M_REACT:
      if (now - lastInput > REACT_TIMEOUT_MS) { setMode(reactFrom); drawMessage(cur, true); }
      break;
    case M_STATUS:
      if (now - modeT0 > STATUS_TIMEOUT_MS) toFace();
      break;
    case M_FACE:
      if (now - lastInput > SLEEP_AFTER_MS && !face::busy()) { setMode(M_SLEEP); feel(face::SLEEP); }
      break;
    case M_SLEEP:
      if (!screenOff && now - modeT0 > 3500) { screenOff = true; backlight(0); Serial.println("[ui] Display aus"); }
      break;
    default: break;
  }

  if (mode == M_FACE || mode == M_INTRO || (mode == M_SLEEP && !screenOff)) {
    face::update();
    if (!screenOff) backlight((uint8_t)(BL_ON * constrain(face::brightness(), .2f, 1.f)));
  }
  static uint32_t lastBase = 0;
  if (now - lastBase > 250) { lastBase = now; updateGlowBase(); }
  glow::setDim(mode == M_SLEEP);
  glow::update();
  delay(1);
}
