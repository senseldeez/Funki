#pragma once
// NVS-Ersatz: Schlüssel/Werte liegen in JavaScript (überleben einen Neustart des simulierten Funki)
#include "Arduino.h"
class Preferences {
  char ns[16] = "";
  bool ro = true, open = false;
 public:
  bool begin(const char* name, bool readOnly = false);
  void end() { open = false; }
  bool clear();
  bool remove(const char* key);
  String getString(const char* key, const String& def = String());
  size_t putString(const char* key, const char* v);
  size_t putString(const char* key, const String& v) { return putString(key, v.c_str()); }
  uint16_t getUShort(const char* key, uint16_t def = 0);
  size_t putUShort(const char* key, uint16_t v);
  bool isKey(const char* key);
};
