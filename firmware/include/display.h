// Display-Treiber (LovyanGFX)
// Echtes Gerät: Waveshare 1,3" IPS 240x240, ST7789, SPI
// Simulation:   Wokwi kennt kein ST7789 -> ILI9341 (240x320), benutzt wird nur der obere 240x240-Bereich
#pragma once
#include <LittleFS.h>   // vor LovyanGFX, damit drawJpgFile(LittleFS, ...) verfügbar ist
#define LGFX_USE_V1
#include <LovyanGFX.hpp>
#include "config.h"

#if SIMULATION
// Wokwi-ILI9341 erwartet wie die Adafruit-Bibliothek MX im MADCTL, sonst ist das Bild gespiegelt
struct Panel_WokwiILI9341 : public lgfx::Panel_ILI9341 {
  uint8_t getMadCtl(uint8_t r) const override { return r == 0 ? MAD_MX : lgfx::Panel_ILI9341::getMadCtl(r); }
};
#endif

class LGFX : public lgfx::LGFX_Device {
#if SIMULATION
  Panel_WokwiILI9341 _panel;
#else
  lgfx::Panel_ST7789 _panel;
  lgfx::Light_PWM _light;
#endif
  lgfx::Bus_SPI _bus;

 public:
  LGFX() {
    {
      auto cfg = _bus.config();
      cfg.spi_host = SPI2_HOST;
      cfg.spi_mode = 0;
      cfg.freq_write = 40000000;
      cfg.freq_read = 16000000;
      cfg.pin_sclk = PIN_TFT_SCK;
      cfg.pin_mosi = PIN_TFT_MOSI;
      cfg.pin_miso = -1;
      cfg.pin_dc = PIN_TFT_DC;
      cfg.dma_channel = SPI_DMA_CH_AUTO;
      _bus.config(cfg);
      _panel.setBus(&_bus);
    }
    {
      auto cfg = _panel.config();
      cfg.pin_cs = PIN_TFT_CS;
      cfg.pin_rst = -1;        // RST fest an 3V3, Reset per Befehl
      cfg.pin_busy = -1;
      cfg.panel_width = 240;
#if SIMULATION
      cfg.panel_height = 320;
      cfg.invert = false;
#else
      cfg.panel_height = 240;
      cfg.memory_width = 240;
      cfg.memory_height = 320;
      cfg.invert = true;       // IPS-Panel von Waveshare braucht invertierte Farben
#endif
      cfg.readable = false;
      cfg.bus_shared = false;
      _panel.config(cfg);
    }
#if !SIMULATION
    {
      auto cfg = _light.config();
      cfg.pin_bl = PIN_TFT_BL;
      cfg.invert = false;
      cfg.freq = 12000;
      cfg.pwm_channel = 1;
      _light.config(cfg);
      _panel.setLight(&_light);
    }
#endif
    setPanel(&_panel);
  }
};

extern LGFX tft;
