#pragma once
// WLAN-Ersatz: verbindet sich mit dem simulierten Heim-WLAN (Router im Simulator an/aus, Passwort prüfen)
#include "Arduino.h"
#include "Client.h"
#define WL_CONNECTED 3
#define WL_DISCONNECTED 6
#define WL_IDLE_STATUS 0
#define WIFI_STA 1
#define WIFI_AP_STA 3
class WiFiClass {
 public:
  void mode(int) {}
  void setAutoReconnect(bool) {}
  void begin();
  void begin(const char* ssid, const char* pass = nullptr, int ch = 0);
  int status();
  String SSID();
  int RSSI();
  void disconnect(bool = false, bool = false);
};
extern WiFiClass WiFi;

// TCP/TLS-Verbindung zum Broker. Die Bytes laufen 1:1 als MQTT-Pakete zum Broker im Browser.
class WiFiClient : public Client {
 protected:
  int h = 0;
  bool tls = false;
 public:
  int connect(IPAddress, uint16_t) override { return 0; }
  int connect(const char* host, uint16_t port) override;
  size_t write(uint8_t c) override { return write(&c, 1); }
  size_t write(const uint8_t* buf, size_t size) override;
  int available() override;
  int read() override;
  int read(uint8_t* buf, size_t size) override;
  int peek() override;
  void flush() override {}
  void stop() override;
  uint8_t connected() override;
  operator bool() override { return connected(); }
};
