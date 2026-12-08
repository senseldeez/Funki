// Glowbar: NeoPixel-Stick mit 8 WS2812 – feste Lichtsprache (siehe modules.h und README)
#include <Adafruit_NeoPixel.h>
#include "modules.h"

namespace glow {

static Adafruit_NeoPixel strip(GLOW_COUNT, PIN_GLOW, NEO_GRB + NEO_KHZ800);
static Base base = B_CONNECT;
static uint32_t baseCols[GLOW_COUNT] = {0xffb547};
static uint8_t baseN = 1, errCode = 0;
static Anim anim = A_NONE;
static uint32_t animCol = 0, animT0 = 0;
static int8_t sendRes = -1;            // -1 offen, 0 Fehler, 1 ok
static float holdP = 0;
static uint32_t holdCol = 0;
static bool dim = false;
static float spark[GLOW_COUNT];
static float px[GLOW_COUNT];           // Helligkeit 0..1 pro LED (Rechenpuffer)
static uint32_t pc[GLOW_COUNT];        // Farbe pro LED

static const uint32_t C_IDLE = 0xffc27a, C_SETUP = 0x3a7bff, C_CONNECT = 0x00d0a0, C_ERR = 0xff1a1a, C_OK = 0x35e07e;
static const uint32_t C_LOVE = 0xff3f7f, C_LAUGH = 0xffd84a, C_MISS = 0x4a7dff, C_JOY = 0xffb547, C_NOD = 0x7fe0a0;

// Dauer der Ereignisse in ms (die Gefühle laufen etwa so lange wie Funkis Gesicht)
static uint16_t dur(Anim a) {
  switch (a) {
    case A_ARRIVE: return 1600;
    case A_READ: return 900;
    case A_LOVE: case A_LAUGH: case A_JOY: case A_PARTY: return 2600;
    case A_MISS: return 3200;
    case A_WINK: return 900;
    case A_NOD: return 1000;
    case A_WAKE: return 900;
    case A_SLEEP: return 3000;
    case A_SEND: return 4000;          // spätestens dann gilt "nicht bestätigt"
    case A_OK: return 700;
    case A_FAIL: return 1400;
    case A_RESET: return 1000;
    default: return 0;
  }
}

void begin() {
  strip.begin();
  strip.setBrightness(255);  // begrenzt wird über GLOW_MAX
  strip.clear();
  strip.show();
}

void setBase(Base b, const uint32_t* cols, uint8_t n, uint8_t code) {
  base = b;
  errCode = code;
  baseN = cols ? min<uint8_t>(n, GLOW_COUNT) : 0;
  for (uint8_t i = 0; i < baseN; i++) baseCols[i] = cols[i];
  if (!baseN) { baseCols[0] = C_IDLE; baseN = 1; }
}

void play(Anim a, uint32_t color) {
  anim = a; animCol = color; animT0 = millis();
  if (a == A_SEND) sendRes = -1;
}
void sendResult(bool ok) { if (anim == A_SEND) sendRes = ok; }
void hold(float p, uint32_t color) { holdP = p; holdCol = color; }
void setDim(bool d) { dim = d; }
bool busy() { return anim != A_NONE; }

static float breathe(uint32_t t, float period, float lo, float hi) {
  float s = (1 - cosf(t * 6.2832f / period)) / 2;   // 0..1, weich
  return lo + (hi - lo) * s * s;
}
static float bump(float x, float w) { x = fabsf(x) / w; return x >= 1 ? 0 : (1 - x * x) * (1 - x * x); }
static void fill(uint32_t c, float f) { for (int i = 0; i < GLOW_COUNT; i++) { pc[i] = c; px[i] = f; } }

static void renderBase(uint32_t t) {
  switch (base) {
    case B_OFF: fill(0, 0); break;
    case B_IDLE: fill(C_IDLE, breathe(t, 7000, .05f, .16f)); break;   // nur ein Hauch: "ich bin an"
    case B_SETUP: fill(C_SETUP, breathe(t, 3000, .08f, .55f)); break;
    case B_CONNECT: {
      float pos = fmodf(t / 160.f, 2 * GLOW_COUNT - 2);
      if (pos >= GLOW_COUNT - 1) pos = 2 * GLOW_COUNT - 2 - pos;
      for (int i = 0; i < GLOW_COUNT; i++) { pc[i] = C_CONNECT; px[i] = .04f + .5f * bump(i - pos, 1.6f); }
      break;
    }
    case B_UNREAD:
      for (int i = 0; i < GLOW_COUNT; i++) { pc[i] = baseCols[(i * baseN) / GLOW_COUNT]; px[i] = breathe(t, 2800, .12f, 1.f); }
      break;
    case B_ERROR: {
      // Code = Anzahl roter LEDs von links, langsam atmend. Rest bleibt dunkel.
      float f = breathe(t, 2400, .2f, 1.f);
      for (int i = 0; i < GLOW_COUNT; i++) { pc[i] = C_ERR; px[i] = i < errCode ? f : 0; }
      break;
    }
  }
}

// Ereignis zeichnen; false = vorbei
static bool renderAnim(uint32_t t) {
  float d = dur(anim);
  if (anim == A_NONE || t >= d) return false;
  float u = t / d;              // 0..1
  const float N = GLOW_COUNT;
  switch (anim) {
    case A_ARRIVE: {            // ein Lichtpunkt läuft von rechts herein, dann leuchtet alles kurz auf
      float pos = (N + 1) - u * 1.6f * (N + 2);
      for (int i = 0; i < GLOW_COUNT; i++) {
        pc[i] = animCol;
        float trail = (i >= pos && i < pos + 3) ? (1 - (i - pos) / 3) * .7f : 0;
        px[i] = max(bump(i - pos, 1.2f), trail);
        if (u > .62f) px[i] = max(px[i], breathe((u - .62f) * 1000, 760, 0, 1));
      }
      return true;
    }
    case A_READ: {              // zieht sich zur Mitte zusammen und erlischt
      float half = (1 - u) * N / 2 + .3f, mid = (N - 1) / 2.f;
      for (int i = 0; i < GLOW_COUNT; i++) { pc[i] = animCol; px[i] = fabsf(i - mid) < half ? (1 - u * u) : 0; }
      return true;
    }
    case A_LOVE: {              // Herzschlag (bumm-bumm) wie die pochenden Herzaugen
      float p = fmodf(t, 900) / 900.f;
      float f = max(expf(-p * 16), p > .22f ? expf(-(p - .22f) * 13) * .8f : 0.f);
      fill(C_LOVE, .12f + .88f * f);
      return true;
    }
    case A_LAUGH: {             // gelbes Hüpfen: linke und rechte Hälfte abwechselnd
      bool left = (t / 180) % 2;
      for (int i = 0; i < GLOW_COUNT; i++) { pc[i] = C_LAUGH; px[i] = ((i < N / 2) == left) ? 1 : .15f; }
      return true;
    }
    case A_MISS: {              // langsames Blau von außen nach innen, dann eine "Träne", die verglimmt
      float mid = (N - 1) / 2.f;
      for (int i = 0; i < GLOW_COUNT; i++) {
        float edge = fabsf(i - mid) / mid;      // 1 außen, 0 Mitte
        pc[i] = C_MISS;
        px[i] = u < .6f ? .1f + .7f * bump(edge - (1 - u / .6f), .45f) : 0;
      }
      if (u >= .6f) { px[GLOW_COUNT / 2] = (1 - (u - .6f) / .4f) * .8f; }
      return true;
    }
    case A_WINK: {              // kurzes Blinzeln ganz rechts
      fill(0, 0);
      float f = bump(u - .5f, .35f);
      pc[GLOW_COUNT - 1] = pc[GLOW_COUNT - 2] = C_JOY;
      px[GLOW_COUNT - 1] = f; px[GLOW_COUNT - 2] = f * .5f;
      return true;
    }
    case A_JOY:                 // warmes Funkeln
      for (int i = 0; i < GLOW_COUNT; i++) { pc[i] = C_JOY; px[i] = .1f + .9f * spark[i]; }
      return true;
    case A_PARTY:               // Regenbogen-Lauflicht
      for (int i = 0; i < GLOW_COUNT; i++) {
        uint16_t hue = t * 45 + i * 65536L / GLOW_COUNT;
        pc[i] = strip.ColorHSV(hue, 255, 255) & 0xffffff; px[i] = 1;
      }
      return true;
    case A_NOD:                 // zweimal sanft nicken
      fill(C_NOD, .1f + .7f * (bump(u - .25f, .2f) + bump(u - .7f, .2f)));
      return true;
    case A_WAKE: {              // von der Mitte nach außen aufgehen
      float mid = (N - 1) / 2.f, r = u * (mid + 1.5f);
      for (int i = 0; i < GLOW_COUNT; i++) { pc[i] = C_IDLE; px[i] = fabsf(i - mid) <= r ? .6f * (1 - u) + .1f : 0; }
      return true;
    }
    case A_SLEEP:               // langsam ausatmen
      fill(C_IDLE, .35f * (1 - u) * (1 - u));
      return true;
    case A_SEND: {              // füllt sich von links nach rechts, wartet auf die Bestätigung
      float f = min(1.f, t / 900.f) * N;
      for (int i = 0; i < GLOW_COUNT; i++) { pc[i] = animCol; px[i] = constrain(f - i, 0.f, 1.f); }
      if (f >= N) {
        if (sendRes >= 0) { play(sendRes ? A_OK : A_FAIL); return renderAnim(0); }
        fill(animCol, breathe(t, 600, .5f, 1));   // voll, noch keine Antwort
      }
      return true;
    }
    case A_OK: fill(C_OK, 1 - u); return true;
    case A_FAIL: fill(C_ERR, ((t / 230) % 2) ? .05f : .9f); return true;
    case A_RESET: fill(C_ERR, ((t / 120) % 2) ? .1f : 1); return true;
    default: return false;
  }
}

void update() {
  static uint32_t last = 0;
  uint32_t now = millis();
  if (now - last < 25) return;
  last = now;
  for (int i = 0; i < GLOW_COUNT; i++) {        // Funkeln: zufällige LEDs blitzen auf und klingen ab
    spark[i] *= .85f;
    if ((esp_random() % 100) < 8) spark[i] = .5f + (esp_random() % 50) / 100.f;
  }
  if (anim != A_NONE && !renderAnim(now - animT0)) {
    if (anim == A_SEND) { play(A_FAIL); renderAnim(0); }   // keine Bestätigung bekommen
    else { anim = A_NONE; renderBase(now); }
  } else if (anim == A_NONE) renderBase(now);

  // Fortschrittsbalken für lange Drücke liegt über allem
  if (holdP > 0) {
    float f = holdP * GLOW_COUNT;
    for (int i = 0; i < GLOW_COUNT; i++) { pc[i] = holdCol; px[i] = .08f + .92f * constrain(f - i, 0.f, 1.f); }
  }

  float m = (dim ? GLOW_MAX * .45f : GLOW_MAX) / 255.f;
  for (int i = 0; i < GLOW_COUNT; i++) {
    float f = constrain(px[i], 0.f, 1.f) * m;
    uint32_t c = pc[i];
    strip.setPixelColor(i, strip.Color(((c >> 16) & 255) * f, ((c >> 8) & 255) * f, (c & 255) * f));
  }
  strip.show();
}

}  // namespace glow
