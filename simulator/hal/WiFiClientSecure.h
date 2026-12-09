#pragma once
#include "WiFi.h"
class WiFiClientSecure : public WiFiClient {
  bool insecure = false;
  const char* ca = nullptr;
 public:
  WiFiClientSecure() { tls = true; }
  void setInsecure() { insecure = true; ca = nullptr; }
  void setCACert(const char* c) { ca = c; insecure = false; }
  int connect(const char* host, uint16_t port) override;
};
