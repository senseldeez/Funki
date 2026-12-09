#pragma once
// WiFiManager-Ersatz: Gleiche Schnittstelle wie tzapu/WiFiManager. Die Einrichtungsseite
// ("Funki-Setup", 192.168.4.1) zeigt der Simulator auf dem simulierten Handy, mit genau den
// Feldern, die die Firmware hier anlegt.
#include "Arduino.h"
#include <vector>
#include <functional>
class WiFiManagerParameter {
 public:
  String id_, label_, value_, custom_;
  int len_ = 0;
  bool html_ = false;
  WiFiManagerParameter(const char* custom) : custom_(custom), html_(true) {}
  WiFiManagerParameter(const char* id, const char* label, const char* def, int len, const char* custom = "")
      : id_(id), label_(label), value_(def), custom_(custom), len_(len) {}
  const char* getValue() const { return value_.c_str(); }
  const char* getID() const { return id_.c_str(); }
  void setValue(const char* v, int len) { value_ = String(v); (void)len; }
};
class WiFiManager {
  std::vector<WiFiManagerParameter*> params;
  std::function<void()> saveParamsCb;
  bool active = false, blocking = true;
  uint32_t timeoutS = 0, startedAt = 0;
  String title;
  void openPortal(const char* ap);
 public:
  void addParameter(WiFiManagerParameter* p) { params.push_back(p); }
  void setSaveParamsCallback(std::function<void()> f) { saveParamsCb = f; }
  void setTitle(const String& t) { title = t; }
  void setMenu(std::vector<const char*>&) {}
  void setConfigPortalBlocking(bool b) { blocking = b; }
  void setConfigPortalTimeout(unsigned long s) { timeoutS = s; }
  void setConnectTimeout(unsigned long) {}
  void setClass(const String&) {}
  bool autoConnect(const char* ap);
  bool startConfigPortal(const char* ap);
  bool process();
  bool getConfigPortalActive() { return active; }
  void resetSettings();
};
