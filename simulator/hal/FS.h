#pragma once
// LittleFS-Ersatz: Dateien liegen im Speicher des Simulators (und in JavaScript, damit sie einen Neustart überleben)
#define FS_H
#include "Arduino.h"
#include "Stream.h"
#include <memory>
#include <string>
#include <vector>
namespace fs {
enum SeekMode { SeekSet = 0, SeekCur = 1, SeekEnd = 2 };
struct FileData { std::string path; std::vector<uint8_t> data; };
class File : public Stream {
  std::shared_ptr<FileData> f;
  size_t pos = 0;
  bool wr = false;
 public:
  File() {}
  File(std::shared_ptr<FileData> d, bool w, bool app) : f(d), wr(w) { if (app) pos = d->data.size(); }
  size_t write(uint8_t c) override { return write(&c, 1); }
  size_t write(const uint8_t* b, size_t n) override;
  int available() override { return f ? (int)(f->data.size() - pos) : 0; }
  int read() override { return (f && pos < f->data.size()) ? f->data[pos++] : -1; }
  int peek() override { return (f && pos < f->data.size()) ? f->data[pos] : -1; }
  size_t read(uint8_t* b, size_t n) { if (!f) return 0; size_t k = std::min(n, f->data.size() - pos); memcpy(b, f->data.data() + pos, k); pos += k; return k; }
  bool seek(uint32_t p, SeekMode m = SeekSet) { if (!f) return false; long np = m == SeekSet ? p : m == SeekCur ? pos + (int32_t)p : f->data.size() + (int32_t)p; if (np < 0 || (size_t)np > f->data.size()) return false; pos = np; return true; }
  size_t position() const { return pos; }
  size_t size() const { return f ? f->data.size() : 0; }
  void close();
  operator bool() const { return (bool)f; }
};
class FS {
 public:
  File open(const char* path, const char* mode = "r", bool create = false);
  File open(const String& p, const char* mode = "r") { return open(p.c_str(), mode); }
  bool exists(const char* path);
  bool remove(const char* path);
  bool mkdir(const char*) { return true; }
};
}  // namespace fs
using fs::File;
