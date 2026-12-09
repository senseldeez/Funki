// Funkis Gesicht ("Pixel"-Look): Augen + Mund aus einfachen Formen,
// Bewegung über gedämpfte Federn, 16-Farben-Puffer (28,8 KB), nur der
// geänderte Ausschnitt wird ans Display geschickt.
#pragma once
#include <Arduino.h>

namespace face {

enum Clip : uint8_t {
  NONE = 0,
  POST,    // neue Nachricht: überrascht, hüpft, freut sich
  LOVE,    // Herzaugen
  LAUGH,   // > <, Mund weit auf
  MISS,    // traurige große Augen, Träne
  WINK,    // zwinkern
  NOD,     // Danke / gelesen
  SLEEP,   // einschlafen (bleibt)
  WAKE,    // aufwachen
  PARTY,   // Funkeln, Hüpfen
  JOY,     // Freude (ohne Überraschung)
  CLIP_COUNT
};

void begin();
void play(Clip c);
bool busy();             // läuft gerade ein Clip (außer Schlaf)?
bool asleep();
void setSignal(float s); // 0 = kein Netz, 0.35 = normal, 1 = Empfang läuft
void redrawAll();        // nächstes Bild komplett schicken (nach Nachricht/Status)
void update();           // so oft wie möglich aufrufen, zeichnet mit ~30 Bildern/s
Clip clipForMood(const char* mood);
float brightness();       // 0..1, für das Hintergrundlicht (Einschlafen dimmt)

}  // namespace face
