// Funki-Simulator: Verbindung zwischen der echten Firmware (WebAssembly) und dem Browser.
// Jede Funktion hier ersetzt ein Stück Hardware; die JavaScript-Gegenstücke stehen in Module.hw
// (simulator/web/sim/device.js).
#include <emscripten.h>
#include <malloc.h>
#include "Arduino.h"
#include "Preferences.h"
#include "LittleFS.h"
#include "WiFi.h"
#include "WiFiClientSecure.h"
#include "WiFiManager.h"
#include "Adafruit_NeoPixel.h"
#include "SPI.h"

HardwareSerial Serial;
EspClass ESP;
fs::LittleFSFS LittleFS;
WiFiClass WiFi;
SPIClass SPI;

size_t Print::print(const String& s) { return write(s.c_str()); }
size_t Print::println(const String& s) { return write(s.c_str()) + write("\n"); }

// ---------- Zeit ----------
EM_JS(double, js_millis, (), { return Module.hw.millis(); });
extern "C" unsigned long millis(void) { return (unsigned long)js_millis(); }
extern "C" unsigned long micros(void) { return (unsigned long)(js_millis() * 1000.0); }
extern "C" void delay(uint32_t ms) { emscripten_sleep(ms); }
extern "C" void delayMicroseconds(uint32_t) {}
extern "C" void yield(void) {}
void configTzTime(const char*, const char*, const char*, const char*) {}   // Uhrzeit kommt vom Browser

// ---------- Serieller Monitor ----------
EM_JS(void, js_serial, (const uint8_t* p, size_t n), { Module.hw.serial(HEAPU8.slice(p, p + n)); });
size_t HardwareSerial::write(uint8_t c) { js_serial(&c, 1); return 1; }
size_t HardwareSerial::write(const uint8_t* b, size_t n) { js_serial(b, n); return n; }

// ---------- Pins / Tasten ----------
EM_JS(int, js_pin_read, (int pin), { return Module.hw.pinRead(pin); });
EM_JS(void, js_pin_write, (int pin, int v), { Module.hw.pinWrite(pin, v); });
void pinMode(uint8_t, uint8_t) {}
int digitalRead(uint8_t pin) { return js_pin_read(pin); }
void digitalWrite(uint8_t pin, uint8_t v) { js_pin_write(pin, v); }
static void (*isr[32])(void);
void attachInterrupt(uint8_t pin, void (*fn)(void), int) { if (pin < 32) isr[pin] = fn; }
extern "C" EMSCRIPTEN_KEEPALIVE void sim_irq(int pin) { if (pin >= 0 && pin < 32 && isr[pin]) isr[pin](); }

// ---------- ESP ----------
EM_JS(double, js_mac, (), { return Module.hw.mac; });
EM_JS(void, js_restart, (), { Module.hw.restart(); });
uint64_t EspClass::getEfuseMac() { return (uint64_t)js_mac(); }
uint32_t EspClass::getFreeHeap() { struct mallinfo mi = mallinfo(); return 250000 - (uint32_t)mi.uordblks; }   // ESP32-C3: ca. 250 KB frei nach dem Start
void EspClass::restart() { js_restart(); for (;;) emscripten_sleep(1000); }

// ---------- Preferences (NVS) ----------
EM_JS(int, js_pref_get, (const char* ns, const char* key, char* out, int cap), {
  const v = Module.hw.prefGet(UTF8ToString(ns), UTF8ToString(key));
  if (v === undefined || v === null) return -1;
  stringToUTF8(String(v), out, cap); return 1;
});
EM_JS(void, js_pref_put, (const char* ns, const char* key, const char* v), { Module.hw.prefPut(UTF8ToString(ns), UTF8ToString(key), UTF8ToString(v)); });
EM_JS(void, js_pref_clear, (const char* ns, const char* key), { Module.hw.prefClear(UTF8ToString(ns), key ? UTF8ToString(key) : null); });
bool Preferences::begin(const char* name, bool readOnly) { strlcpy(ns, name, sizeof(ns)); ro = readOnly; open = true; return true; }
bool Preferences::clear() { if (ro) return false; js_pref_clear(ns, nullptr); return true; }
bool Preferences::remove(const char* key) { if (ro) return false; js_pref_clear(ns, key); return true; }
bool Preferences::isKey(const char* key) { char b[4]; return js_pref_get(ns, key, b, 4) > 0; }
String Preferences::getString(const char* key, const String& def) { static char b[256]; return js_pref_get(ns, key, b, sizeof(b)) > 0 ? String(b) : def; }
size_t Preferences::putString(const char* key, const char* v) { if (ro) return 0; js_pref_put(ns, key, v); return strlen(v); }
uint16_t Preferences::getUShort(const char* key, uint16_t def) { char b[16]; return js_pref_get(ns, key, b, sizeof(b)) > 0 ? (uint16_t)atoi(b) : def; }
size_t Preferences::putUShort(const char* key, uint16_t v) { if (ro) return 0; char b[8]; snprintf(b, 8, "%u", v); js_pref_put(ns, key, b); return 2; }

// ---------- LittleFS ----------
EM_JS(int, js_fs_ok, (), { return Module.hw.fsOk() ? 1 : 0; });
EM_JS(int, js_fs_size, (const char* p), { return Module.hw.fsSize(UTF8ToString(p)); });
EM_JS(void, js_fs_read, (const char* p, uint8_t* out), { HEAPU8.set(Module.hw.fsGet(UTF8ToString(p)), out); });
EM_JS(void, js_fs_put, (const char* p, const uint8_t* d, int n), { Module.hw.fsPut(UTF8ToString(p), HEAPU8.slice(d, d + n)); });
EM_JS(int, js_fs_remove, (const char* p), { return Module.hw.fsRemove(UTF8ToString(p)) ? 1 : 0; });
EM_JS(double, js_fs_used, (), { return Module.hw.fsUsed(); });
EM_JS(double, js_fs_total, (), { return Module.hw.fsTotal(); });
namespace fs {
size_t File::write(const uint8_t* b, size_t n) {
  if (!f || !wr) return 0;
  if (js_fs_used() + n > js_fs_total()) return 0;   // voll
  if (pos + n > f->data.size()) f->data.resize(pos + n);
  memcpy(f->data.data() + pos, b, n); pos += n; return n;
}
void File::close() { if (f && wr) js_fs_put(f->path.c_str(), f->data.data(), f->data.size()); f.reset(); pos = 0; }
File FS::open(const char* path, const char* mode, bool) {
  auto d = std::make_shared<FileData>();
  d->path = path;
  bool w = mode[0] == 'w' || mode[0] == 'a';
  int n = js_fs_size(path);
  if (mode[0] == 'r' && n < 0) return File();
  if (mode[0] != 'w' && n > 0) { d->data.resize(n); js_fs_read(path, d->data.data()); }
  if (mode[0] == 'w') js_fs_put(path, nullptr, 0);
  return File(d, w, mode[0] == 'a');
}
bool FS::exists(const char* path) { return js_fs_size(path) >= 0; }
bool FS::remove(const char* path) { return js_fs_remove(path); }
bool LittleFSFS::begin(bool, const char*, uint8_t, const char*) { return js_fs_ok(); }
size_t LittleFSFS::totalBytes() { return (size_t)js_fs_total(); }
size_t LittleFSFS::usedBytes() { return (size_t)js_fs_used(); }
}  // namespace fs

// ---------- WLAN ----------
EM_JS(void, js_wifi_begin, (const char* s, const char* p), { Module.hw.wifiBegin(s ? UTF8ToString(s) : null, p ? UTF8ToString(p) : null); });
EM_JS(int, js_wifi_status, (), { return Module.hw.wifiStatus(); });
EM_JS(int, js_wifi_rssi, (), { return Module.hw.wifiRSSI(); });
EM_JS(void, js_wifi_ssid, (char* out, int cap), { stringToUTF8(Module.hw.wifiSSID() || "", out, cap); });
void WiFiClass::begin() { js_wifi_begin(nullptr, nullptr); }
void WiFiClass::begin(const char* s, const char* p, int) { js_wifi_begin(s, p ? p : ""); }
int WiFiClass::status() { return js_wifi_status(); }
int WiFiClass::RSSI() { return js_wifi_rssi(); }
String WiFiClass::SSID() { char b[40]; js_wifi_ssid(b, sizeof(b)); return String(b); }
void WiFiClass::disconnect(bool, bool) { js_wifi_begin("", ""); }

// ---------- TCP/TLS zum Broker ----------
EM_JS(int, js_tcp_connect, (const char* host, int port, int tls, int insecure), { return Module.hw.tcpConnect(UTF8ToString(host), port, !!tls, !!insecure); });
EM_JS(void, js_tcp_write, (int h, const uint8_t* b, int n), { Module.hw.tcpWrite(h, HEAPU8.slice(b, b + n)); });
EM_JS(int, js_tcp_avail, (int h), { return Module.hw.tcpAvail(h); });
EM_JS(int, js_tcp_read, (int h, uint8_t* out, int n), { const d = Module.hw.tcpRead(h, n); HEAPU8.set(d, out); return d.length; });
EM_JS(int, js_tcp_peek, (int h), { return Module.hw.tcpPeek(h); });
EM_JS(int, js_tcp_connected, (int h), { return Module.hw.tcpConnected(h) ? 1 : 0; });
EM_JS(void, js_tcp_stop, (int h), { Module.hw.tcpStop(h); });
int WiFiClient::connect(const char* host, uint16_t port) { stop(); h = js_tcp_connect(host, port, tls, 1); return h > 0; }
int WiFiClientSecure::connect(const char* host, uint16_t port) { stop(); h = js_tcp_connect(host, port, 1, insecure || !ca); return h > 0; }
size_t WiFiClient::write(const uint8_t* b, size_t n) { if (h <= 0) return 0; js_tcp_write(h, b, n); return n; }
int WiFiClient::available() { return h > 0 ? js_tcp_avail(h) : 0; }
int WiFiClient::read() { uint8_t c; return read(&c, 1) == 1 ? c : -1; }
int WiFiClient::read(uint8_t* b, size_t n) { return h > 0 ? js_tcp_read(h, b, n) : -1; }
int WiFiClient::peek() { return h > 0 ? js_tcp_peek(h) : -1; }
void WiFiClient::stop() { if (h > 0) js_tcp_stop(h); h = 0; }
uint8_t WiFiClient::connected() { return h > 0 && js_tcp_connected(h); }

// ---------- WiFiManager (Einrichtungsseite) ----------
EM_JS(int, js_wifi_saved, (), { return Module.hw.wifiSaved() ? 1 : 0; });
EM_JS(void, js_portal_open, (const char* ap, const char* json), { Module.hw.portalOpen(UTF8ToString(ap), JSON.parse(UTF8ToString(json))); });
EM_JS(void, js_portal_close, (), { Module.hw.portalClose(); });
EM_JS(int, js_portal_poll, (char* out, int cap), {
  const s = Module.hw.portalPoll(); if (!s) return 0;
  stringToUTF8(JSON.stringify(s), out, cap); return 1;
});
EM_JS(void, js_wifi_forget, (), { Module.hw.wifiForget(); });

static String jsonEsc(const String& s) {
  String o;
  for (unsigned i = 0; i < s.length(); i++) { char c = s[i]; if (c == '"' || c == '\\') o += '\\'; o += c; }
  return o;
}
void WiFiManager::openPortal(const char* ap) {
  String j = "{\"title\":\"" + jsonEsc(title) + "\",\"params\":[";
  for (size_t i = 0; i < params.size(); i++) {
    auto* p = params[i];
    if (i) j += ",";
    if (p->html_) j += "{\"html\":\"" + jsonEsc(p->custom_) + "\"}";
    else j += "{\"id\":\"" + jsonEsc(p->id_) + "\",\"label\":\"" + jsonEsc(p->label_) + "\",\"value\":\"" + jsonEsc(p->value_) +
              "\",\"len\":" + String(p->len_) + ",\"custom\":\"" + jsonEsc(p->custom_) + "\"}";
  }
  j += "]}";
  js_portal_open(ap, j.c_str());
  active = true;
  startedAt = millis();
  Serial.printf("*wm:AP IP address: 192.168.4.1\n");
}
bool WiFiManager::autoConnect(const char* ap) {
  Serial.println("*wm:AutoConnect");
  if (js_wifi_saved()) {
    WiFi.begin();
    uint32_t t0 = millis();
    while (millis() - t0 < 4000) { if (WiFi.status() == WL_CONNECTED) { Serial.println("*wm:AutoConnect: SUCCESS"); return true; } delay(50); }
    Serial.println("*wm:AutoConnect: FAILED");
  } else Serial.println("*wm:No wifi saved, skipping");
  openPortal(ap);
  if (!blocking) return false;
  while (active) { process(); delay(10); }
  return WiFi.status() == WL_CONNECTED;
}
bool WiFiManager::startConfigPortal(const char* ap) { openPortal(ap); return false; }
bool WiFiManager::process() {
  if (!active) return false;
  if (timeoutS && millis() - startedAt > timeoutS * 1000UL) {
    Serial.println("*wm:config portal has timed out");
    active = false; js_portal_close(); return false;
  }
  static char buf[2048];
  if (!js_portal_poll(buf, sizeof(buf))) return false;
  // Antwort: {"ssid":"..","pass":"..","v":{"id":"wert",...}}
  auto field = [&](const char* key) -> String {
    String pat = String("\"") + key + "\":\"";
    const char* s = strstr(buf, pat.c_str());
    if (!s) return String();
    s += pat.length();
    String o;
    while (*s && *s != '"') { if (*s == '\\' && s[1]) s++; o += *s++; }
    return o;
  };
  if (strstr(buf, "\"_wm_exit\"")) {   // Menüpunkt "Exit"
    Serial.println("*wm:exiting");
    active = false; js_portal_close(); return false;
  }
  for (auto* p : params) if (!p->html_) p->value_ = field(p->id_.c_str());
  String ssid = field("_wm_ssid"), pw = field("_wm_pass");
  Serial.printf("*wm:Connecting to NEW AP: %s\n", ssid.c_str());
  if (saveParamsCb) saveParamsCb();
  WiFi.begin(ssid.c_str(), pw.c_str());
  uint32_t t0 = millis();
  while (millis() - t0 < 4000 && WiFi.status() != WL_CONNECTED) delay(50);
  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("*wm:Connect to new AP [SUCCESS]");
    active = false; js_portal_close(); return true;
  }
  Serial.println("*wm:[ERROR] Connect to new AP Failed");
  openPortal("Funki-Setup");
  return false;
}
void WiFiManager::resetSettings() { Serial.println("*wm:resetSettings"); js_wifi_forget(); }

// ---------- NeoPixel ----------
EM_JS(void, js_glow, (const uint8_t* p, int n), { Module.hw.glow(HEAPU8.slice(p, p + n * 3)); });
void Adafruit_NeoPixel::setBrightness(uint8_t b) { bright = b + 1; }   // wie Adafruit: 0 = volle Helligkeit intern
void Adafruit_NeoPixel::setPixelColor(uint16_t i, uint8_t r, uint8_t g, uint8_t b) {
  if (i >= n) return;
  if (bright) { r = (r * bright) >> 8; g = (g * bright) >> 8; b = (b * bright) >> 8; }
  px[i * 3] = r; px[i * 3 + 1] = g; px[i * 3 + 2] = b;
}
void Adafruit_NeoPixel::setPixelColor(uint16_t i, uint32_t c) { setPixelColor(i, (c >> 16) & 255, (c >> 8) & 255, c & 255); }
void Adafruit_NeoPixel::show() { js_glow(px, n); }
// aus Adafruit_NeoPixel.cpp (MIT/LGPL, Adafruit Industries)
uint32_t Adafruit_NeoPixel::ColorHSV(uint16_t hue, uint8_t sat, uint8_t val) {
  uint8_t r, g, b;
  hue = (hue * 1530L + 32768) / 65536;
  if (hue < 510) { b = 0; if (hue < 255) { r = 255; g = hue; } else { r = 510 - hue; g = 255; } }
  else if (hue < 1020) { r = 0; if (hue < 765) { g = 255; b = hue - 510; } else { g = 1020 - hue; b = 255; } }
  else if (hue < 1530) { g = 0; if (hue < 1275) { r = hue - 1020; b = 255; } else { r = 255; b = 1530 - hue; } }
  else { r = 255; g = b = 0; }
  uint32_t v1 = 1 + val;
  uint16_t s1 = 1 + sat;
  uint8_t s2 = 255 - sat;
  return ((((((r * s1) >> 8) + s2) * v1) & 0xff00) << 8) | (((((g * s1) >> 8) + s2) * v1) & 0xff00) | (((((b * s1) >> 8) + s2) * v1) >> 8);
}

// ---------- Start ----------
int main() {
  setup();
  for (;;) loop();
}

// ---------- Display ----------
static uint8_t lcd[240 * 240 * 2];
extern "C" EMSCRIPTEN_KEEPALIVE uint8_t* sim_lcd_buffer() { return lcd; }
EM_JS(void, js_backlight, (int v), { Module.hw.backlight(v); });
void sim_backlight(uint8_t v) { js_backlight(v); }
EM_JS(double, js_random, (), { return Math.floor(Math.random() * 4294967296); });
extern "C" uint32_t esp_random(void) { return (uint32_t)js_random(); }
