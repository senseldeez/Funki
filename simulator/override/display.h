// Funki-Simulator: Ersatz für firmware/include/display.h
// Statt des SPI-Treibers für das ST7789 schreibt LovyanGFX in einen 240×240-Bildspeicher,
// den der Browser 1:1 anzeigt. Alles Zeichnen (Schriften, Formen, JPEG-Dekoder, Sprites)
// ist das echte LovyanGFX 1.3.1 – nur das Kabel zum Display fehlt.
#pragma once
#include <LittleFS.h>
#include <lgfx/v1/misc/DataWrapper.hpp>

namespace lgfx { inline namespace v1 {
// drawJpgFile(LittleFS, ...) wie im ESP32-Teil von LovyanGFX (platforms/esp32/common.hpp)
template <>
struct DataWrapperT<fs::File> : public DataWrapper {
  DataWrapperT(fs::File* fp = nullptr) : DataWrapper{}, _fp{fp} { need_transaction = true; }
  int read(uint8_t* buf, uint32_t len) override { return _fp->read(buf, len); }
  void skip(int32_t offset) override { _fp->seek(offset, fs::SeekCur); }
  bool seek(uint32_t offset) override { return _fp->seek(offset, fs::SeekSet); }
  bool seek(uint32_t offset, fs::SeekMode mode) { return _fp->seek(offset, mode); }
  void close(void) override { if (_fp) _fp->close(); }
  int32_t tell(void) override { return _fp->position(); }
 protected:
  fs::File* _fp;
};
template <>
struct DataWrapperT<fs::FS> : public DataWrapperT<fs::File> {
  DataWrapperT(fs::FS* fs, fs::File* fp = nullptr) : DataWrapperT<fs::File>{fp}, _fs{fs} {}
  bool open(const char* path) override { _file = _fs->open(path, "r"); DataWrapperT<fs::File>::_fp = &_file; return _file; }
 protected:
  fs::FS* _fs;
  fs::File _file;
};
template <>
struct DataWrapperT<fs::LittleFSFS> : public DataWrapperT<fs::FS> {
  DataWrapperT(fs::FS* fs, fs::File* fp = nullptr) : DataWrapperT<fs::FS>(fs, fp) {}
};
}}
#include <LovyanGFX.hpp>
#include <lgfx/v1/panel/Panel_FrameBufferBase.hpp>
#include "config.h"

extern "C" uint8_t* sim_lcd_buffer();
void sim_backlight(uint8_t v);

// Bildspeicher statt ST7789 (RGB565, 240×240)
struct Panel_SimLCD : public lgfx::Panel_FrameBufferBase {
  uint8_t* mem = nullptr;
  bool init(bool use_reset) override {
    if (!mem) {
      mem = sim_lcd_buffer();
      auto lines = (uint8_t**)malloc(240 * sizeof(uint8_t*));
      for (int y = 0; y < 240; y++) lines[y] = mem + y * 240 * 2;
      _lines_buffer = lines;
    }
    setColorDepth(lgfx::color_depth_t::rgb565_2Byte);
    return lgfx::Panel_FrameBufferBase::init(use_reset);
  }
};
// Hintergrundbeleuchtung (auf dem echten Gerät PWM an D10)
struct Light_Sim : public lgfx::ILight {
  bool init(uint8_t b) override { sim_backlight(b); return true; }
  void setBrightness(uint8_t b) override { sim_backlight(b); }
};

class LGFX : public lgfx::LGFX_Device {
  Panel_SimLCD _panel;
  Light_Sim _light;
 public:
  LGFX() {
    auto cfg = _panel.config();
    cfg.panel_width = 240;
    cfg.panel_height = 240;
    cfg.memory_width = 240;
    cfg.memory_height = 240;
    cfg.pin_cs = -1;
    cfg.pin_rst = -1;
    _panel.config(cfg);
    _panel.setLight(&_light);
    setPanel(&_panel);
  }
};

extern LGFX tft;
