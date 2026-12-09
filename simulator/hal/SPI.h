#pragma once
#include <stdint.h>
#include <stddef.h>
#define SPI_MODE0 0
#define SPI_MODE1 1
#define SPI_MODE2 2
#define SPI_MODE3 3
#define MSBFIRST 1
struct SPISettings { SPISettings() {} SPISettings(uint32_t, uint8_t, uint8_t) {} };
class SPIClass {
 public:
  void begin(int = -1, int = -1, int = -1, int = -1) {}
  void end() {}
  void beginTransaction(SPISettings) {}
  void endTransaction() {}
  uint8_t transfer(uint8_t d) { return d; }
  void transfer(void*, size_t) {}
  uint16_t transfer16(uint16_t d) { return d; }
  void setFrequency(uint32_t) {}
};
extern SPIClass SPI;
