// Funki-Simulator: schlanker Ersatz für den Arduino-ESP32-Kern, damit die ECHTE Firmware
// (firmware/src/*.cpp) unverändert im Browser (WebAssembly) läuft.
// Alles, was hier steht, ersetzt nur Hardware: Pins, Zeit, Flash, WLAN, Funk.
#pragma once
#ifndef __cplusplus
#include <stdint.h>
#include <string.h>
#include <stdlib.h>
#define PROGMEM
#define memcmp_P memcmp
#define memcpy_P memcpy
#define strlen_P strlen
#define pgm_read_byte(a) (*(const uint8_t*)(a))
unsigned long millis(void);
void delay(uint32_t ms);
#else
#include <stdint.h>
#include <stddef.h>
#include <stdlib.h>
#include <string.h>
#include <stdio.h>
#include <stdarg.h>
#include <math.h>
#include <algorithm>
#include "WString.h"
#include "Print.h"

typedef uint8_t byte;
typedef bool boolean;

#define HIGH 1
#define LOW 0
#define INPUT 0x01
#define OUTPUT 0x03
#define INPUT_PULLUP 0x05
#define INPUT_PULLDOWN 0x09
#define FALLING 0x02
#define RISING 0x01
#define CHANGE 0x03
#define IRAM_ATTR
#define PROGMEM
#define PSTR(s) (s)
#define F(s) (s)
#define SPI2_HOST 1
#define SPI_DMA_CH_AUTO 3
#define digitalPinToInterrupt(p) (p)

using std::min;
using std::max;
#ifndef constrain
#define constrain(amt, low, high) ((amt) < (low) ? (low) : ((amt) > (high) ? (high) : (amt)))
#endif

extern "C" {
unsigned long millis(void);
unsigned long micros(void);
void delay(uint32_t ms);
void delayMicroseconds(uint32_t us);
void yield(void);
}
void pinMode(uint8_t pin, uint8_t mode);
int digitalRead(uint8_t pin);
void digitalWrite(uint8_t pin, uint8_t val);
void attachInterrupt(uint8_t pin, void (*fn)(void), int mode);
void configTzTime(const char* tz, const char* s1, const char* s2 = nullptr, const char* s3 = nullptr);

class HardwareSerial : public Print {
 public:
  void begin(unsigned long) {}
  size_t write(uint8_t c) override;
  size_t write(const uint8_t* b, size_t n) override;
  using Print::write;
  operator bool() const { return true; }
};
extern HardwareSerial Serial;

class EspClass {
 public:
  uint64_t getEfuseMac();
  uint32_t getFreeHeap();
  [[noreturn]] void restart();
};
extern EspClass ESP;

void setup();
void loop();
#include "Stream.h"
#define memcpy_P memcpy
#define strlen_P strlen
#define pgm_read_byte(a) (*(const uint8_t*)(a))
#define pgm_read_word(a) (*(const uint16_t*)(a))
#define pgm_read_dword(a) (*(const uint32_t*)(a))
#define pgm_read_ptr(a) (*(void* const*)(a))
extern "C" uint32_t esp_random(void);
#define pgm_read_byte_near(a) pgm_read_byte(a)

#endif
