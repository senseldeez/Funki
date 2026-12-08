// Glowbar, Tasten, Nachrichtenspeicher, Netz
#pragma once
#include <Arduino.h>
#include "config.h"

// ================= Glowbar =================
namespace glow {
enum Fx : uint8_t { OFF, PULSE, CHASE, HEART, SPARKLE, RAINBOW, SCAN, SETUP, ERROR_BLINK };
void begin();
// Grundzustand: z. B. ungelesene Nachrichten (eine Farbe pro Absender, Leiste wird geteilt)
void setBase(Fx fx, const uint32_t* colors, uint8_t n);
void setBase(Fx fx, uint32_t color);
// kurzer Effekt über dem Grundzustand (z. B. Regenbogen nach einer Reaktion)
void flash(Fx fx, uint32_t color, uint16_t ms);
void setDim(bool dim);   // nachts / im Schlaf etwas dunkler
void update();
Fx fromName(const char* name);
}  // namespace glow

// ================= Tasten =================
namespace buttons {
enum Event : uint8_t { NONE, A_SHORT, A_LONG, B_SHORT, B_LONG, AB_SHORT, AB_LONG };
void begin();
Event poll();
float chordProgress();   // 0..1 solange A+B gehalten werden (für die Reset-Anzeige)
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
const char* deviceId();      // z. B. "oma" (Teil des MQTT-Topics)
const char* deviceName();    // z. B. "Oma"
const char* wifiName();
int rssi();
void queueEvent(const char* id);   // Zustand einer Nachricht melden (wird in loop() gesendet)
void queueClear(const char* id);   // retained Nachricht auf dem Broker löschen
void publishStatus();
void resetWifi();                  // WLAN vergessen und neu starten
uint32_t now();                    // Unix-Zeit (0 = noch keine Uhrzeit)
}  // namespace net
