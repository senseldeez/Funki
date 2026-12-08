// Tasten A (D1) und B (D2) gegen GND, interne Pull-ups.
// Einzeln: kurz / lang (ab LONG_PRESS_MS). Zusammen: kurz / lang (ab RESET_HOLD_MS).
#include "modules.h"

namespace buttons {

struct Btn { uint8_t pin; bool down; uint32_t since; uint32_t changed; };
static Btn a = {PIN_BTN_A, false, 0, 0}, b = {PIN_BTN_B, false, 0, 0};
// Ein Interrupt merkt sich jeden Druck, damit auch ein ganz kurzer Tipp nicht verloren geht,
// während gerade ein Bild gezeichnet wird.
static volatile uint32_t latchA = 0, latchB = 0;   // Zeitpunkt der letzten fallenden Flanke
static void IRAM_ATTR isrA() { latchA = millis() | 1; }
static void IRAM_ATTR isrB() { latchB = millis() | 1; }
static bool chord = false;      // im aktuellen Druck waren beide unten
static bool longDone = false;   // langer Druck wurde schon gemeldet
static uint32_t chordSince = 0;

void begin() {
  pinMode(PIN_BTN_A, INPUT_PULLUP);
  pinMode(PIN_BTN_B, INPUT_PULLUP);
  attachInterrupt(digitalPinToInterrupt(PIN_BTN_A), isrA, FALLING);
  attachInterrupt(digitalPinToInterrupt(PIN_BTN_B), isrB, FALLING);
}

static bool sample(Btn& x, volatile uint32_t& latch, uint32_t now) {
  bool p = digitalRead(x.pin) == LOW;
  // verpassten Tipp nachholen – aber nur, wenn die Flanke deutlich nach dem letzten Loslassen kam
  // (sonst wäre es nur das Prellen beim Loslassen)
  uint32_t lt = latch;
  if (lt) { latch = 0; if (!x.down && (int32_t)(lt - x.changed) > 60) p = true; }
  if (p != x.down && now - x.changed > 25) {   // Entprellen
    x.down = p; x.changed = now;
    if (p) x.since = now;
    return true;
  }
  return false;
}

bool anyDown() { return a.down || b.down; }

float chordProgress() {
  if (!chord || !a.down || !b.down || longDone) return 0;
  return min(1.f, (millis() - chordSince) / (float)RESET_HOLD_MS);
}

float holdProgress() {
  if (chord || longDone || a.down == b.down) return 0;
  uint32_t since = a.down ? a.since : b.since;
  return min(1.f, (millis() - since) / (float)LONG_PRESS_MS);
}

Event poll() {
  uint32_t now = millis();
  bool wasA = a.down, wasB = b.down;
  sample(a, latchA, now);
  sample(b, latchB, now);
  bool startA = a.down && !wasA, startB = b.down && !wasB;
  (void)startA; (void)startB;

  if (a.down && b.down && !chord && !longDone) { chord = true; chordSince = now; }

  // beide gehalten
  if (chord && a.down && b.down && !longDone && now - chordSince >= RESET_HOLD_MS) {
    longDone = true;
    return AB_LONG;
  }
  // einzeln lang
  if (!chord && !longDone) {
    if (a.down && !b.down && now - a.since >= LONG_PRESS_MS) { longDone = true; return A_LONG; }
    if (b.down && !a.down && now - b.since >= LONG_PRESS_MS) { longDone = true; return B_LONG; }
  }
  // alles losgelassen -> kurze Ereignisse
  if (!a.down && !b.down && (wasA || wasB)) {
    Event e = NONE;
    if (!longDone) {
      if (chord) e = AB_SHORT;
      else if (wasA) e = A_SHORT;
      else e = B_SHORT;
    }
    chord = false; longDone = false;
    return e;
  }
  return NONE;
}

}  // namespace buttons
