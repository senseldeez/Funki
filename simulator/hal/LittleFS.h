#pragma once
#include "FS.h"
#define _LITTLEFS_H_
namespace fs {
class LittleFSFS : public FS {
 public:
  bool begin(bool formatOnFail = false, const char* = "/littlefs", uint8_t = 10, const char* = "spiffs");
  size_t totalBytes();
  size_t usedBytes();
};
}  // namespace fs
extern fs::LittleFSFS LittleFS;
