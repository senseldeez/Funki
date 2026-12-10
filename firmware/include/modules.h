// Glowbar, Tasten, Nachrichtenspeicher, Netz
#pragma once
#include <Arduino.h>
#include "config.h"

// ================= Glowbar =================
// Feste Lichtsprache (Legende im README):
//   Grundzustand   wach: ganz langsames, schwaches Atmen (warmweiß) · ungelesen: Atmen in den Absenderfarben
//                  Einrichtung: blaues Atmen · Verbinden: Lauflicht · Schlaf ohne Post: aus
//   Fehler         1..5 rote LEDs von links atmen langsam = Fehlercode E1..E5
//   Ereignisse     Post kommt (Licht läuft von rechts herein), gelesen (zieht sich zur Mitte zusammen),
//                  Senden (füllt sich von links, dann grün = ok / rot = nicht geklappt),
//                  Gefühle synchron zu Funkis Gesicht, langer Tastendruck = Fortschrittsbalken
namespace glow {
enum Base : uint8_t { B_OFF, B_IDLE, B_UNREAD, B_CONNECT, B_SETUP, B_ERROR };
enum Anim : uint8_t { A_NONE, A_ARRIVE, A_READ, A_LOVE, A_LAUGH, A_MISS, A_WINK, A_JOY, A_PARTY, A_NOD, A_WAKE, A_SLEEP,
                      A_SEND, A_OK, A_FAIL, A_RESET };
void begin();
// Grundzustand; cols = Absenderfarben (Leiste wird geteilt), code = Fehlercode 1..5
void setBase(Base b, const uint32_t* cols = nullptr, uint8_t n = 0, uint8_t code = 0);
void play(Anim a, uint32_t color = 0);   // einmaliges Ereignis über dem Grundzustand
void sendResult(bool ok);                // nach play(A_SEND): Server hat bestätigt / nicht
void hold(float p, uint32_t color);      // Fortschrittsbalken für lange Drücke, p = 0 aus
void setDim(bool dim);                   // im Schlaf dunkler
bool busy();
void update();
}  // namespace glow

// ================= Tasten =================
namespace buttons {
enum Event : uint8_t { NONE, A_SHORT, A_LONG, B_SHORT, B_LONG, AB_SHORT, AB_LONG };
void begin();
Event poll();
float chordProgress();   // 0..1 solange A+B gehalten werden (für die Reset-Anzeige)
float holdProgress();    // 0..1 solange A oder B allein gehalten wird (bis "lang")
bool anyDown();
}  // namespace buttons

// ================= Nachrichtenspeicher (LittleFS) =================
enum MsgState : uint8_t { ST_NEW = 0, ST_SEEN = 1, ST_READ = 2 };
struct Meta {
  char id[16];
  char from[20];
  char mood[8];
  char fx[10];
  char react[8];
  uint32_t col;    // Farbe des Absenders (RGB888)
  uint32_t ts;     // Sendezeit (Unix)
  uint8_t state;
  uint8_t reported;  // welcher Zustand schon ans Netz gemeldet wurde (+1), 0 = nichts
};

namespace store {
bool begin();
bool ok();                       // Dateisystem in Ordnung?
int count();
Meta* at(int i);                 // 0 = älteste
int indexOf(const char* id);
// speichert eine neue Nachricht; false, wenn kaputt oder schon vorhanden
bool add(const Meta& m, const uint8_t* jpg, size_t len);
void save();                     // Index sichern (nach Zustandsänderung)
void jpgPath(const Meta& m, char* out, size_t n);
int unreadCount();
int firstUnread();               // -1 = keine
void wipe();
size_t fsFree();
}  // namespace store

// ================= Netz (WLAN + MQTT) =================
namespace net {
typedef void (*MsgHandler)(const char* id, const uint8_t* data, size_t len);
void begin(MsgHandler onMessage);
void loop();
bool wifiOk();
bool mqttOk();
bool portalActive();
// Fehlercodes für Glowbar und Statusseite (0 = alles gut)
enum Err : uint8_t { E_NONE = 0, E_WIFI = 1, E_SERVER = 2, E_LOGIN = 3, E_CONFIG = 4, E_STORAGE = 5 };
uint8_t error();
const char* errorText(uint8_t e);
const char* prefix();        // Familien-Kennung
const char* serverHost();
const char* deviceId();      // Funki-Adresse, z. B. "kueche" (Teil des MQTT-Topics)
const char* deviceName();    // z. B. "Küche"
const char* wifiName();
int rssi();
void queueEvent(const char* id);   // Zustand einer Nachricht melden (wird in loop() gesendet)
void queueClear(const char* id);   // retained Nachricht auf dem Broker löschen
void publishStatus();
void resetWifi();                  // WLAN vergessen (Server/Name bleiben), neu starten
bool parseCode(const char* code);  // Funki-Code von der Website übernehmen (true = erkannt + gespeichert)
uint32_t now();                    // Unix-Zeit (0 = noch keine Uhrzeit)
}  // namespace net
