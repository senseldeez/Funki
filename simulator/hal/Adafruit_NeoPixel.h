#pragma once
// NeoPixel-Ersatz: Die Farbrechnung (Helligkeit, ColorHSV) ist aus Adafruit_NeoPixel 1.12 übernommen,
// show() schickt die 8 Farben an die simulierte Glowbar statt über die Datenleitung.
#include "Arduino.h"
#define NEO_GRB ((1 << 6) | (1 << 4) | (0 << 2) | (2))
#define NEO_KHZ800 0x0000
typedef uint16_t neoPixelType;
class Adafruit_NeoPixel {
  uint16_t n;
  uint8_t bright = 0;
  uint8_t* px;
 public:
  Adafruit_NeoPixel(uint16_t count, int16_t pin, neoPixelType t) : n(count) { px = (uint8_t*)calloc(count, 3); (void)pin; (void)t; }
  void begin() {}
  void show();
  void clear() { memset(px, 0, n * 3); }
  void setBrightness(uint8_t b);
  void setPixelColor(uint16_t i, uint32_t c);
  void setPixelColor(uint16_t i, uint8_t r, uint8_t g, uint8_t b);
  uint16_t numPixels() const { return n; }
  static uint32_t Color(uint8_t r, uint8_t g, uint8_t b) { return ((uint32_t)r << 16) | ((uint32_t)g << 8) | b; }
  static uint32_t ColorHSV(uint16_t hue, uint8_t sat = 255, uint8_t val = 255);
};
