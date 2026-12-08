// Funkis Gesicht – Portierung der Vorschau "Funki – Gesicht & Animationen"
// Alles wird aus Formen gezeichnet (keine Bilder im Flash).
#include "face.h"
#include <math.h>
#include "config.h"
#include "display.h"

namespace face {

static const int W = 240;
static LGFX_Sprite spr(&tft);
static bool ready = false;

// ---------- Palette (16 Farben) ----------
static const uint32_t PAL[16] = {
    0x0e1424, 0x1c2335, 0xffb547, 0xffe3b3, 0xff6b8b, 0xff4f7b, 0xffa3bb, 0x4a1f1a,
    0xff7f73, 0x7cc8ff, 0xffd84a, 0xc9d2ff, 0x8a6230, 0x3b3232, 0xffffff, 0x000000};
enum : uint8_t { C_BG = 0, C_LINE = 1, C_AMB = 2, C_CREAM = 3, C_CHEEK = 4, C_HEART = 5,
                 C_PINK = 6, C_MOUTH = 7, C_TONGUE = 8, C_TEAR = 9, C_STAR = 10, C_ZZZ = 11,
                 C_DIM = 12, C_OFF = 13 };

// ---------- Federn ----------
enum P : uint8_t { LX, LY, BOB, SQ, EW, LH, RH, SP, LCB, RCB, LCT, RCT, SAD, ES, HS, CS,
                   MW, MTOP, MBOT, MT, BLUSH, BRIGHT, SIG, SHAKE, NP };
static float BASE[NP] = {0, 0, 0, 0, 45, 63, 63, 52, 0, 0, 0, 0, 0, 1, 0, 0,
                         16, 7, 7, 6, 1, 1, .35f, 0};
struct Spring { float v, vel, tgt, k, d; };   // d = 2*z*sqrt(k)
static Spring S[NP];

enum Pre : uint8_t { SOFT, SNAP, POP, SLOW, SACC };
static const float PRE_K[] = {90, 520, 360, 26, 700};
static const float PRE_Z[] = {1, .95f, .42f, 1, 1};

static void setOne(uint8_t p, float v, uint8_t pre) {
  S[p].tgt = v;
  S[p].k = PRE_K[pre];
  S[p].d = 2 * PRE_Z[pre] * sqrtf(PRE_K[pre]);
}
static inline float v(uint8_t p) { return S[p].v; }

// ---------- Clips ----------
enum Fx : uint8_t { FX_NONE, FX_BURST, FX_HEART3, FX_HEART2, FX_JOY2, FX_TEAR, FX_SHEART,
                    FX_WSPARK, FX_BLINK, FX_BASE };
struct PV { uint8_t p; float v; };
struct Key { uint16_t ms; uint8_t pre; uint8_t fx; uint8_t n; PV pv[12]; };
struct ClipDef { const Key* k; uint8_t n; uint16_t dur; bool stay; };

static const Key K_POST[] = {
    {0, POP, 0, 10, {{LH, 78}, {RH, 78}, {EW, 50}, {MW, 7}, {MTOP, -7}, {MBOT, 7}, {MT, 4}, {BOB, -6}, {SIG, 1}, {BLUSH, 1}}},
    {380, SNAP, 0, 2, {{BOB, -20}, {SQ, -.14f}}},
    {560, POP, 0, 2, {{BOB, 0}, {SQ, .2f}}},
    {600, POP, FX_BURST, 10, {{LCB, .62f}, {RCB, .62f}, {LH, 63}, {RH, 63}, {EW, 48}, {MW, 21}, {MTOP, 2}, {MBOT, 21}, {MT, 6}, {BLUSH, 1.7f}}},
    {760, POP, 0, 1, {{SQ, 0}}},
    {1150, SNAP, 0, 1, {{BOB, -11}}},
    {1330, POP, 0, 2, {{BOB, 0}, {SQ, .12f}}},
    {1450, POP, 0, 1, {{SQ, 0}}}};
static const Key K_LOVE[] = {
    {0, SNAP, 0, 1, {{ES, 0}}},
    {130, POP, FX_HEART3, 6, {{HS, 1}, {BLUSH, 1.9f}, {MW, 17}, {MTOP, 7}, {MBOT, 12}, {LY, -2}}},
    {700, SNAP, 0, 1, {{HS, 1.2f}}},
    {830, POP, 0, 1, {{HS, 1}}},
    {1350, SNAP, FX_HEART2, 1, {{HS, 1.2f}}},
    {1480, POP, 0, 1, {{HS, 1}}},
    {2250, SNAP, 0, 1, {{HS, 0}}},
    {2400, POP, 0, 1, {{ES, 1}}}};
static const Key K_LAUGH[] = {
    {0, SNAP, 0, 1, {{ES, 0}}},
    {120, POP, FX_JOY2, 7, {{CS, 1}, {MW, 25}, {MTOP, 0}, {MBOT, 27}, {MT, 6}, {BLUSH, 1.7f}, {SHAKE, 1}}},
    {900, POP, FX_JOY2, 0, {}},
    {1750, SNAP, 0, 2, {{CS, 0}, {SHAKE, 0}}},
    {1900, POP, 0, 1, {{ES, 1}}}};
static const Key K_MISS[] = {
    {0, SLOW, 0, 10, {{LH, 72}, {RH, 72}, {EW, 50}, {SAD, .72f}, {LY, 7}, {MW, 11}, {MTOP, -5}, {MBOT, -5}, {MT, 5}, {BLUSH, .5f}}},
    {700, SLOW, FX_TEAR, 0, {}},
    {1300, SLOW, FX_SHEART, 0, {}},
    {1600, SLOW, 0, 1, {{LX, -10}}},
    {2400, SLOW, 0, 1, {{LX, 7}}}};
static const Key K_WINK[] = {
    {0, POP, FX_WSPARK, 7, {{RCB, .8f}, {RH, 52}, {MW, 18}, {MTOP, 5}, {MBOT, 12}, {LX, 5}, {BLUSH, 1.4f}}}};
static const Key K_NOD[] = {
    {0, POP, 0, 5, {{LCB, .55f}, {RCB, .55f}, {MW, 18}, {MTOP, 5}, {MBOT, 12}}},
    {150, SNAP, 0, 2, {{LY, 10}, {BOB, 5}}},
    {380, SNAP, 0, 2, {{LY, 0}, {BOB, 0}}},
    {600, SNAP, 0, 2, {{LY, 10}, {BOB, 5}}},
    {830, SNAP, 0, 2, {{LY, 0}, {BOB, 0}}}};
static const Key K_SLEEP[] = {
    {0, SLOW, 0, 8, {{LH, 52}, {RH, 52}, {LY, 4}, {MW, 10}, {MTOP, 4}, {MBOT, 4}, {MT, 5}, {SIG, .2f}}},
    {1100, SLOW, 0, 2, {{LCT, .6f}, {RCT, .6f}}},
    {2100, SLOW, 0, 12, {{LCT, .86f}, {RCT, .86f}, {LH, 30}, {RH, 30}, {MW, 6}, {MTOP, -4}, {MBOT, 4}, {MT, 3}, {BRIGHT, .5f}, {SIG, .08f}, {BLUSH, 0}, {LX, 0}}}};
static const Key K_WAKE[] = {
    {0, SOFT, 0, 6, {{BRIGHT, 1}, {SIG, .35f}, {LCT, .45f}, {RCT, .45f}, {LH, 56}, {RH, 56}}},
    {350, POP, 0, 8, {{LCT, 0}, {RCT, 0}, {LH, 70}, {RH, 70}, {MW, 14}, {MTOP, -5}, {MBOT, 6}, {MT, 4}}},
    {650, SNAP, FX_BLINK, 0, {}},
    {900, SNAP, FX_BLINK, 0, {}},
    {1150, SACC, 0, 1, {{LX, -13}}},
    {1550, SACC, 0, 1, {{LX, 13}}},
    {1950, SOFT, FX_BASE, 0, {}}};
static const Key K_PARTY[] = {
    {0, POP, FX_BURST, 9, {{LCB, .62f}, {RCB, .62f}, {MW, 23}, {MTOP, 1}, {MBOT, 24}, {MT, 6}, {BLUSH, 1.8f}, {BOB, -14}, {SIG, 1}}},
    {250, POP, 0, 2, {{BOB, 0}, {SQ, .15f}}},
    {400, SNAP, 0, 2, {{SQ, 0}, {BOB, -14}}},
    {650, POP, FX_BURST, 2, {{BOB, 0}, {SQ, .15f}}},
    {800, SNAP, 0, 3, {{SQ, 0}, {BOB, -14}, {LX, -9}}},
    {1050, POP, 0, 2, {{BOB, 0}, {SQ, .15f}}},
    {1200, POP, FX_BURST, 2, {{SQ, 0}, {LX, 9}}},
    {1700, SOFT, 0, 1, {{LX, 0}}}};
static const Key K_JOY[] = {
    {0, POP, FX_BURST, 10, {{LCB, .62f}, {RCB, .62f}, {MW, 21}, {MTOP, 2}, {MBOT, 21}, {MT, 6}, {BLUSH, 1.7f}, {SIG, .35f}, {LH, 63}, {RH, 63}}},
    {300, SNAP, 0, 1, {{BOB, -11}}},
    {480, POP, 0, 2, {{BOB, 0}, {SQ, .12f}}},
    {600, POP, 0, 1, {{SQ, 0}}}};

#define CLIPDEF(a, d, s) {a, (uint8_t)(sizeof(a) / sizeof(Key)), d, s}
static const ClipDef CLIPS[CLIP_COUNT] = {
    {nullptr, 0, 0, false},
    CLIPDEF(K_POST, 2300, false),  CLIPDEF(K_LOVE, 2800, false), CLIPDEF(K_LAUGH, 2300, false),
    CLIPDEF(K_MISS, 3600, false),  CLIPDEF(K_WINK, 1300, false), CLIPDEF(K_NOD, 1500, false),
    CLIPDEF(K_SLEEP, 0, true),     CLIPDEF(K_WAKE, 2300, false), CLIPDEF(K_PARTY, 2600, false),
    CLIPDEF(K_JOY, 1800, false)};

static Clip cur = NONE;
static float T = 0, ct0 = 0;  // Sekunden
static uint8_t ki = 0;
static bool sleeping = false;

// ---------- Partikel ----------
enum PT : uint8_t { PT_SPARK, PT_HEART, PT_SHEART, PT_JOY, PT_TEAR, PT_Z };
struct Part { uint8_t type; float x, y, vx, vy, age, life, ph; };
static Part parts[24];
static uint8_t nparts = 0;

static float rnd() { return (esp_random() & 0xFFFF) / 65535.0f; }
static void add(uint8_t t, float x, float y, float vx, float vy, float age, float life, float ph = 0) {
  if (nparts >= 24) return;
  parts[nparts++] = {t, x, y, vx, vy, age, life, ph};
}
static void emit(uint8_t t, int n) {
  for (int i = 0; i < n; i++) {
    float s = (i % 2) ? 1 : -1;
    switch (t) {
      case PT_HEART: add(t, 120 + s * (60 + rnd() * 30), 70 + rnd() * 20, 0, -22, -i * .25f, 1.8f, rnd() * 6); break;
      case PT_JOY: add(t, 120 + s * 86, 96, s * 60, -70, 0, .9f); break;
      case PT_TEAR: add(t, 182, 138, 0, 10, 0, 2.4f); break;
      case PT_SHEART: add(t, 186, 56, 0, -6, 0, 2.2f); break;
      case PT_Z: add(t, 178, 66, 10, -16, 0, 2.6f); break;
      case PT_SPARK: add(t, 186, 70, 8, -14, 0, .9f); break;
    }
  }
}
static void burst(int n) {
  for (int i = 0; i < n; i++) {
    float a = -M_PI * (.1f + .8f * i / (n - 1));
    add(PT_SPARK, 120 + cosf(a) * 92, 100 + sinf(a) * 70, cosf(a) * 25, sinf(a) * 25, -i * .05f, 1.1f);
  }
}

// ---------- Blinzeln / Leerlauf ----------
static float bl = -1, nb = 1.5f, nl = 2.5f, dbl = -1, zt = 0;
static void blink() { bl = 0; }

// ---------- Zeichnen mit "geändertem Bereich" ----------
static int bx0, by0, bx1, by1;           // aktueller Rahmen
static int px0 = 0, py0 = 0, px1 = W - 1, py1 = W - 1;  // Rahmen des letzten Bildes
static bool fullPush = true;

static inline void grow(int x0, int y0, int x1, int y1) {
  if (x0 < bx0) bx0 = x0;
  if (y0 < by0) by0 = y0;
  if (x1 > bx1) bx1 = x1;
  if (y1 > by1) by1 = y1;
}
static void vspan(int x, float y0, float y1, uint8_t c) {
  if (x < 0 || x >= W) return;
  int a = max(0, (int)lroundf(y0)), b = min(W, (int)lroundf(y1));
  if (b <= a) return;
  spr.drawFastVLine(x, a, b - a, c);
  grow(x, a, x, b - 1);
}
static void circ(float cx, float cy, float r, uint8_t c) {
  if (r < .5f) return;
  int x = lroundf(cx), y = lroundf(cy), R = lroundf(r);
  spr.fillCircle(x, y, R, c);
  grow(x - R, y - R, x + R, y + R);
}
static void tri(float ax, float ay, float bx, float by, float cx, float cy, uint8_t c) {
  int x0 = lroundf(ax), y0 = lroundf(ay), x1 = lroundf(bx), y1 = lroundf(by), x2 = lroundf(cx), y2 = lroundf(cy);
  spr.fillTriangle(x0, y0, x1, y1, x2, y2, c);
  grow(min(x0, min(x1, x2)), min(y0, min(y1, y2)), max(x0, max(x1, x2)), max(y0, max(y1, y2)));
}
static void line(float x0, float y0, float x1, float y1, float w, uint8_t c) {
  float dx = x1 - x0, dy = y1 - y0, l = sqrtf(dx * dx + dy * dy);
  if (l < .01f) l = 1;
  float nx = -dy / l * w / 2, ny = dx / l * w / 2;
  tri(x0 + nx, y0 + ny, x1 + nx, y1 + ny, x1 - nx, y1 - ny, c);
  tri(x0 + nx, y0 + ny, x1 - nx, y1 - ny, x0 - nx, y0 - ny, c);
  circ(x0, y0, w / 2, c);
  circ(x1, y1, w / 2, c);
}
static void arc(int cx, int cy, float r0, float r1, uint8_t c) {
  // Bogen nach oben (Funk-Wellen), -140° .. -40°
  spr.fillArc(cx, cy, (int)lroundf(r1), (int)lroundf(r0), 220.f, 320.f, c);
  int R = lroundf(r1);
  grow(cx - R, cy - R, cx + R, cy);
}
static void heart(float cx, float cy, float s, uint8_t c, int hl = -1) {
  if (s < 1) return;
  circ(cx - s * .47f, cy - s * .18f, s * .52f, c);
  circ(cx + s * .47f, cy - s * .18f, s * .52f, c);
  tri(cx - s * .97f, cy - s * .02f, cx + s * .97f, cy - s * .02f, cx, cy + s * .95f, c);
  if (hl >= 0) circ(cx - s * .5f, cy - s * .35f, s * .16f, hl);
}
static void star(float cx, float cy, float s, uint8_t c) {
  if (s < 1) return;
  float t = s * .22f;
  tri(cx - s, cy, cx, cy - t, cx, cy + t, c);
  tri(cx + s, cy, cx, cy - t, cx, cy + t, c);
  tri(cx, cy - s, cx - t, cy, cx + t, cy, c);
  tri(cx, cy + s, cx - t, cy, cx + t, cy, c);
}
static void drop(float cx, float cy, float s, uint8_t c) {
  if (s < .5f) return;
  circ(cx, cy, s, c);
  tri(cx - s * .92f, cy - s * .35f, cx + s * .92f, cy - s * .35f, cx, cy - s * 2.1f, c);
}
static void zed(float cx, float cy, float s, uint8_t c) {
  float w = max(2.f, s * .2f);
  line(cx - s / 2, cy - s / 2, cx + s / 2, cy - s / 2, w, c);
  line(cx + s / 2, cy - s / 2, cx - s / 2, cy + s / 2, w, c);
  line(cx - s / 2, cy + s / 2, cx + s / 2, cy + s / 2, w, c);
}

// Auge: Rundrechteck spaltenweise; cb = Bogen unten weg (Freude), ct = oben weg (Schlaf), sad = schräges Lid
static void eye(float cx, float cy, float w, float h, float cb, float ct, float sad, int side) {
  if (w < 2 || h < 1) return;
  float rr = min(w * .42f, min(w / 2, h / 2)), x0 = cx - w / 2, xe = cx + w / 2;
  float rxB = w * .8f, ryB = h * .75f, cyB = cy + h / 2 - cb * h * .78f + ryB;
  float rxT = w * .8f, ryT = h * .8f, cyT = cy - h / 2 + ct * h * .82f - ryT;
  bool glint = h > 36 && cb < .15f && ct < .15f;
  float gx = cx + w * .18f, gw = w * .2f;
  for (int x = (int)floorf(x0); x < xe; x++) {
    float px = x + .5f;
    if (px < x0 || px > xe) continue;
    float e = min(px - x0, xe - px), ins = 0;
    if (e < rr) { float k = rr - e; ins = rr - sqrtf(max(0.f, rr * rr - k * k)); }
    float top = cy - h / 2 + ins, bot = cy + h / 2 - ins, u = px - cx;
    if (cb > 0 && fabsf(u) < rxB) bot = min(bot, cyB - ryB * sqrtf(1 - (u / rxB) * (u / rxB)));
    if (ct > 0 && fabsf(u) < rxT) top = max(top, cyT + ryT * sqrtf(1 - (u / rxT) * (u / rxT)));
    if (sad > 0) {
      float out = side < 0 ? (xe - px) / w : (px - x0) / w;
      top = max(top, cy - h / 2 + sad * h * .55f * out);
    }
    if (bot > top) {
      vspan(x, top, bot, C_AMB);
      if (glint && fabsf(px - gx) < gw / 2) vspan(x, max(top + 3, cy - h * .36f), min(bot, cy - h * .36f + h * .15f), C_CREAM);
    }
  }
}

// Mund: Fläche zwischen zwei Parabeln
static void mouth(float cx, float cy, float mw, float top, float bot, float t) {
  if (mw < 1) return;
  for (int x = (int)floorf(cx - mw); x <= cx + mw; x++) {
    float u = (x + .5f - cx) / mw;
    if (fabsf(u) > 1) continue;
    float f = 1 - u * u, y0 = cy + top * f, y1 = cy + bot * f + t;
    vspan(x, y0, y1, C_AMB);
    if (y1 - y0 > t + 6) {
      float i0 = y0 + 3, i1 = y1 - 3;
      vspan(x, i0, i1, C_MOUTH);
      float tw = mw * .5f, tu = (x + .5f - cx) / tw;
      if (fabsf(tu) < 1) {
        float th = (i1 - i0) * .42f * sqrtf(1 - tu * tu);
        vspan(x, max(i0, i1 - th), i1, C_TONGUE);
      }
    }
  }
  circ(cx - mw, cy + t / 2, t / 2, C_AMB);
  circ(cx + mw, cy + t / 2, t / 2, C_AMB);
}

static void clearBg(int x0, int y0, int x1, int y1) {
  x0 = max(0, x0); y0 = max(0, y0); x1 = min(W - 1, x1); y1 = min(W - 1, y1);
  if (x1 < x0 || y1 < y0) return;
  spr.fillRect(x0, y0, x1 - x0 + 1, y1 - y0 + 1, C_BG);
  for (int y = (y0 + 7) & ~7; y <= y1; y += 8) spr.drawFastHLine(x0, y, x1 - x0 + 1, C_LINE);
}

static void scene() {
  float sh = v(SHAKE) * sinf(T * 70) * 2.5f;
  float breathe = sleeping ? sinf(T * 1.3f) * 1.6f : sinf(T * 3.9f) * 1.1f;
  float by = v(BOB) + sh + breathe, sq = v(SQ), lx = v(LX), ly = v(LY);
  float lid = 0;
  if (bl >= 0) { float b = bl / .15f; lid = b < .5f ? b * 2 : max(0.f, 2 - b * 2); }

  // Funk-Signal oben
  float sg = v(SIG);
  circ(120, 34, 3.5f, sg > .2f ? C_AMB : C_OFF);
  for (int i = 1; i <= 3; i++) {
    uint8_t c = sg > .2f ? C_DIM : C_OFF;
    if (sg > .7f && ((int)floorf(T * 9)) % 4 >= i) c = C_AMB;
    arc(120, 40, i * 7 - 1.5f, i * 7 + 1.5f, c);
  }
  // Wangen (Pixel-Quadrate)
  int bs = lroundf(5 * min(1.6f, v(BLUSH)) * (sleeping ? 0 : 1));
  if (bs >= 2) {
    for (int sd = -1; sd <= 1; sd += 2) {
      float cx = 120 + sd * 70 + lx * .6f, cy = 146 + ly * .7f + by;
      for (int o = -1; o <= 1; o += 2) {
        int x = lroundf(cx + o * (bs / 2.f + 1) - bs / 2.f), y = lroundf(cy - bs / 2.f);
        spr.fillRect(x, y, bs, bs, C_CHEEK);
        grow(x, y, x + bs - 1, y + bs - 1);
      }
    }
  }
  // Augen
  float es = max(0.f, v(ES)), ew = v(EW) * (1 + sq * .6f) * es;
  for (int sd = -1; sd <= 1; sd += 2) {
    float cx = 120 + sd * v(SP) + lx, cy = 104 + ly + by;
    float h = (sd < 0 ? v(LH) : v(RH)) * (1 - sq) * es * (1 - lid * .9f);
    eye(cx, cy + lid * 6, ew, h, sd < 0 ? v(LCB) : v(RCB), sd < 0 ? v(LCT) : v(RCT), v(SAD), sd);
    float hs = v(HS);
    if (hs > .04f) heart(cx, cy, 30 * hs, C_HEART, C_PINK);
    float cs = v(CS);
    if (cs > .04f) {
      float s = 46 * cs, d = sd < 0 ? 1 : -1;
      line(cx - d * s * .42f, cy - s * .48f, cx + d * s * .38f, cy, 10 * cs, C_AMB);
      line(cx + d * s * .38f, cy, cx - d * s * .42f, cy + s * .48f, 10 * cs, C_AMB);
    }
  }
  // Mund
  mouth(120 + lx * .6f, 170 + ly * .7f + by, v(MW), v(MTOP), v(MBOT), max(2.f, v(MT)));
  // Partikel
  for (int i = 0; i < nparts; i++) {
    Part& p = parts[i];
    if (p.age < 0) continue;
    float q = p.age / p.life, pop = min(1.f, p.age * 6), fade = q > .75f ? 1 - (q - .75f) / .25f : 1;
    switch (p.type) {
      case PT_SPARK: star(p.x, p.y, 11 * pop * fade, C_STAR); break;
      case PT_HEART: heart(p.x + sinf(p.age * 4 + p.ph) * 5, p.y, 8 * pop * fade, C_HEART, C_PINK); break;
      case PT_SHEART: heart(p.x, p.y, (7 + sinf(p.age * 3)) * pop * fade, C_PINK); break;
      case PT_JOY: drop(p.x, p.y, 4 * fade, C_TEAR); break;
      case PT_TEAR: drop(p.x, p.y, 5 * pop * fade, C_TEAR); break;
      case PT_Z: zed(p.x, p.y, (10 + q * 10) * pop * fade, C_ZZZ); break;
    }
  }
}

static void applyBase(uint8_t pre, bool keepSpecial) {
  for (uint8_t i = 0; i < NP; i++) {
    if (keepSpecial && (i == ES || i == HS || i == CS || i == BRIGHT)) continue;
    setOne(i, BASE[i], pre);
  }
}

void play(Clip c) {
  if (c == NONE || c >= CLIP_COUNT) return;
  if (c == WAKE) {  // Zzz weg
    uint8_t n = 0;
    for (uint8_t i = 0; i < nparts; i++) if (parts[i].type != PT_Z) parts[n++] = parts[i];
    nparts = n;
  }
  cur = c; ct0 = T; ki = 0;
  sleeping = (c == SLEEP);
  applyBase(SNAP, true);
}

bool busy() { return cur != NONE && !CLIPS[cur].stay; }
bool asleep() { return sleeping; }
void redrawAll() { fullPush = true; px0 = 0; py0 = 0; px1 = W - 1; py1 = W - 1; }

void setSignal(float s) {
  BASE[SIG] = s;
  if (cur == NONE) setOne(SIG, s, SOFT);
}

Clip clipForMood(const char* m) {
  if (!m || !*m) return POST;
  if (!strcmp(m, "joy")) return JOY;
  if (!strcmp(m, "love")) return LOVE;
  if (!strcmp(m, "laugh")) return LAUGH;
  if (!strcmp(m, "miss")) return MISS;
  if (!strcmp(m, "party")) return PARTY;
  if (!strcmp(m, "wink")) return WINK;
  return POST;
}

float brightness() { return v(BRIGHT); }

void begin() {
  spr.setPsram(false);
  spr.setColorDepth(4);
  if (!spr.createSprite(W, W)) { Serial.println("[face] kein Speicher fuer Sprite!"); return; }
  spr.createPalette();
  for (int i = 0; i < 16; i++) spr.setPaletteColor(i, PAL[i]);
  for (uint8_t i = 0; i < NP; i++) S[i] = {BASE[i], 0, BASE[i], PRE_K[SOFT], 2 * sqrtf(PRE_K[SOFT])};
  clearBg(0, 0, W - 1, W - 1);
  ready = true;
  redrawAll();
}

void update() {
  if (!ready) return;
  static uint32_t last = 0;
  uint32_t now = millis();
  if (now - last < 33) return;  // höchstens ~30 Bilder/s
  float dt = min(0.25f, (now - last) / 1000.f);   // Uhrzeit-genau, auch wenn ein Bild länger dauert
  last = now;
  T += dt;
  static uint32_t frames = 0, busyUs = 0, lastLog = 0;
  uint32_t t0 = micros();

  // Clip abspielen
  if (cur != NONE) {
    const ClipDef& cd = CLIPS[cur];
    float t = (T - ct0) * 1000;
    while (ki < cd.n && cd.k[ki].ms <= t) {
      const Key& k = cd.k[ki];
      for (uint8_t i = 0; i < k.n; i++) setOne(k.pv[i].p, k.pv[i].v, k.pre);
      switch (k.fx) {
        case FX_BURST: burst(5); break;
        case FX_HEART3: emit(PT_HEART, 3); break;
        case FX_HEART2: emit(PT_HEART, 2); break;
        case FX_JOY2: emit(PT_JOY, 2); break;
        case FX_TEAR: emit(PT_TEAR, 1); break;
        case FX_SHEART: emit(PT_SHEART, 1); break;
        case FX_WSPARK: emit(PT_SPARK, 1); break;
        case FX_BLINK: blink(); break;
        case FX_BASE: applyBase(k.pre, false); break;
      }
      ki++;
    }
    if (!cd.stay && t >= cd.dur) { cur = NONE; applyBase(SOFT, false); }
  }

  // Leerlauf: blinzeln, umschauen, im Schlaf Zzz
  if (bl >= 0) { bl += dt; if (bl > .15f) bl = -1; }
  if (sleeping) {
    zt += dt;
    if (zt > 1.5f && T - ct0 > 2.2f) { zt = 0; emit(PT_Z, 1); }
  } else {
    nb -= dt; nl -= dt;
    if (dbl >= 0) { dbl -= dt; if (dbl < 0) blink(); }
    if (nb <= 0) { blink(); nb = 2 + rnd() * 3.5f; if (rnd() < .18f) dbl = .19f; }
    if (nl <= 0 && cur == NONE) {
      setOne(LX, (rnd() * 2 - 1) * 14, SACC);
      setOne(LY, (rnd() * 2 - 1) * 7, SACC);
      nl = 1.4f + rnd() * 2.6f;
    }
  }

  // Federn (Teilschritte von höchstens 12 ms, damit auch steife Federn stabil bleiben)
  int steps = max(1, (int)ceilf(dt / .012f));
  float h = dt / steps;
  for (int n = 0; n < steps; n++)
    for (uint8_t i = 0; i < NP; i++) {
      Spring& s = S[i];
      float f = s.k * (s.tgt - s.v) - s.d * s.vel;
      s.vel += f * h;
      s.v += s.vel * h;
    }

  // Partikel bewegen
  uint8_t n = 0;
  for (uint8_t i = 0; i < nparts; i++) {
    Part& p = parts[i];
    p.age += dt;
    if (p.age >= 0) {
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.type == PT_JOY) p.vy += 260 * dt;
    }
    if (p.age < p.life) parts[n++] = p;
  }
  nparts = n;

  // Zeichnen: alten Bereich löschen, neu zeichnen, Vereinigung schicken
  clearBg(px0, py0, px1, py1);
  bx0 = W; by0 = W; bx1 = -1; by1 = -1;
  scene();
  int ux0 = min(px0, bx0), uy0 = min(py0, by0), ux1 = max(px1, bx1), uy1 = max(py1, by1);
  if (fullPush) { ux0 = 0; uy0 = 0; ux1 = W - 1; uy1 = W - 1; fullPush = false; }
  ux0 = max(0, ux0); uy0 = max(0, uy0); ux1 = min(W - 1, ux1); uy1 = min(W - 1, uy1);
  if (ux1 >= ux0 && uy1 >= uy0) {
    tft.setClipRect(ux0, uy0, ux1 - ux0 + 1, uy1 - uy0 + 1);
    spr.pushSprite(0, 0);
    tft.clearClipRect();
  }
  px0 = bx0; py0 = by0; px1 = bx1; py1 = by1;
  if (bx1 < 0) { px0 = W; py0 = W; px1 = -1; py1 = -1; }
  frames++;
  busyUs += micros() - t0;
  if (now - lastLog > 20000) {
    Serial.printf("[face] %u Bilder, im Schnitt %u ms Rechnen+Senden pro Bild\n", (unsigned)frames, (unsigned)(busyUs / 1000 / max<uint32_t>(1, frames)));
    frames = 0; busyUs = 0; lastLog = now;
  }
}

}  // namespace face
