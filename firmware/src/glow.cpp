// Glowbar: NeoPixel-Stick mit 8 WS2812
#include <Adafruit_NeoPixel.h>
#include "modules.h"

namespace glow {

static Adafruit_NeoPixel strip(GLOW_COUNT, PIN_GLOW, NEO_GRB + NEO_KHZ800);
static Fx baseFx = OFF;
static uint32_t baseCols[GLOW_COUNT];
static uint8_t baseN = 0;
static Fx flashFx = OFF;
static uint32_t flashCol = 0, flashUntil = 0, flashStart = 0;
static bool dim = false;
static float spark[GLOW_COUNT];

void begin() {
  strip.begin();
  strip.setBrightness(255);  // begrenzt wird über GLOW_MAX
  strip.clear();
  strip.show();
}

void setBase(Fx fx, const uint32_t* colors, uint8_t n) {
  baseFx = fx;
  baseN = min<uint8_t>(n, GLOW_COUNT);
  for (uint8_t i = 0; i < baseN; i++) baseCols[i] = colors[i];
  if (baseN == 0) { baseCols[0] = 0xffb547; baseN = 1; }
}
void setBase(Fx fx, uint32_t color) { setBase(fx, &color, 1); }

void flash(Fx fx, uint32_t color, uint16_t ms) {
  flashFx = fx; flashCol = color; flashStart = millis(); flashUntil = flashStart + ms;
}
void setDim(bool d) { dim = d; }

Fx fromName(const char* n) {
  if (!n || !*n) return PULSE;
  if (!strcmp(n, "pulse")) return PULSE;
  if (!strcmp(n, "chase")) return CHASE;
  if (!strcmp(n, "heart")) return HEART;
  if (!strcmp(n, "sparkle")) return SPARKLE;
  if (!strcmp(n, "rainbow")) return RAINBOW;
  return PULSE;
}

static uint32_t scale(uint32_t c, float f) {
  if (f <= 0) return 0;
  if (f > 1) f = 1;
  float m = (dim ? GLOW_MAX * .45f : GLOW_MAX) / 255.f * f;
  uint8_t r = ((c >> 16) & 255) * m, g = ((c >> 8) & 255) * m, b = (c & 255) * m;
  return strip.Color(r, g, b);
}

// Helligkeit 0..1 für LED i zum Zeitpunkt t
static void render(Fx fx, const uint32_t* cols, uint8_t n, uint32_t t) {
  for (int i = 0; i < GLOW_COUNT; i++) {
    uint32_t c = cols[(i * n) / GLOW_COUNT];   // geteilte Leiste: ein Abschnitt pro Absender
    float f = 0;
    switch (fx) {
      case OFF: f = 0; break;
      case PULSE: f = .12f + .88f * (sinf(t / 600.f) + 1) / 2; break;
      case SETUP: c = 0x3a7bff; f = .1f + .5f * (sinf(t / 900.f) + 1) / 2; break;
      case CHASE: {
        float pos = fmodf(t / 110.f, GLOW_COUNT + 3);
        float d = pos - i;
        f = (d >= 0 && d < 4) ? (1 - d / 4) : 0;
        f = .06f + .94f * f * f;
        break;
      }
      case HEART: {
        float p = fmodf(t, 1200) / 1000.f;
        float b1 = expf(-p * 14), b2 = p > .25f ? expf(-(p - .25f) * 12) * .75f : 0;
        f = .1f + .9f * max(b1, b2);
        break;
      }
      case SPARKLE: {
        f = spark[i];
        break;
      }
      case RAINBOW: {
        uint16_t hue = t * 40 + i * 65536L / GLOW_COUNT;
        uint32_t h = strip.gamma32(strip.ColorHSV(hue, 255, dim ? GLOW_MAX * .45f : GLOW_MAX));
        strip.setPixelColor(i, h);
        continue;
      }
      case SCAN: {
        int p = (t / 120) % (2 * GLOW_COUNT - 2);
        if (p >= GLOW_COUNT) p = 2 * GLOW_COUNT - 2 - p;
        f = (i == p) ? 1 : 0;
        c = 0x00ffb0;
        break;
      }
      case ERROR_BLINK: f = ((t / 400) % 2) ? .8f : 0; c = 0xff2020; break;
    }
    strip.setPixelColor(i, scale(c, f));
  }
}

void update() {
  static uint32_t last = 0;
  uint32_t now = millis();
  if (now - last < 30) return;
  last = now;
  // Funkeln: zufällige LEDs leuchten auf und klingen ab
  for (int i = 0; i < GLOW_COUNT; i++) {
    spark[i] *= .86f;
    if ((esp_random() % 100) < 7) spark[i] = .5f + (esp_random() % 50) / 100.f;
  }
  if (flashFx != OFF && (int32_t)(flashUntil - now) > 0) {
    render(flashFx, &flashCol, 1, now - flashStart);
  } else {
    flashFx = OFF;
    render(baseFx, baseCols, baseN, now);
  }
  strip.show();
}

}  // namespace glow
