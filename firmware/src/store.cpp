// Nachrichtenspeicher: jedes Bild als /m/<id>.jpg, Liste der Nachrichten in /idx.bin
#include <LittleFS.h>
#include "modules.h"

namespace store {

static Meta list[MAX_MESSAGES];
static int n = 0;
static const char* IDX = "/idx.bin";
static const uint32_t MAGIC = 0x464b3031;  // "FK01"

void jpgPath(const Meta& m, char* out, size_t len) { snprintf(out, len, "/m/%s.jpg", m.id); }

void save() {
  File f = LittleFS.open(IDX, "w");
  if (!f) return;
  f.write((const uint8_t*)&MAGIC, 4);
  f.write((const uint8_t*)&n, sizeof(n));
  f.write((const uint8_t*)list, sizeof(Meta) * n);
  f.close();
}

static void removeAt(int i) {
  char p[40];
  jpgPath(list[i], p, sizeof(p));
  LittleFS.remove(p);
  for (int k = i; k < n - 1; k++) list[k] = list[k + 1];
  n--;
}

size_t fsFree() { return LittleFS.totalBytes() - LittleFS.usedBytes(); }

static bool fsOk = false;
bool ok() { return fsOk; }

bool begin() {
  if (!LittleFS.begin(true)) { Serial.println("[store] LittleFS fehlt"); return false; }
  fsOk = true;
  LittleFS.mkdir("/m");
  File f = LittleFS.open(IDX, "r");
  if (f) {
    uint32_t mg = 0; int cnt = 0;
    f.read((uint8_t*)&mg, 4);
    f.read((uint8_t*)&cnt, sizeof(cnt));
    if (mg == MAGIC && cnt >= 0 && cnt <= MAX_MESSAGES) {
      n = f.read((uint8_t*)list, sizeof(Meta) * cnt) / sizeof(Meta);
    }
    f.close();
  }
  // Einträge ohne Bilddatei entfernen
  for (int i = n - 1; i >= 0; i--) {
    char p[40];
    jpgPath(list[i], p, sizeof(p));
    if (!LittleFS.exists(p)) removeAt(i);
  }
  Serial.printf("[store] %d Nachrichten, %u KB frei\n", n, (unsigned)(fsFree() / 1024));
  return true;
}

int count() { return n; }
Meta* at(int i) { return (i >= 0 && i < n) ? &list[i] : nullptr; }
int indexOf(const char* id) {
  for (int i = 0; i < n; i++) if (!strcmp(list[i].id, id)) return i;
  return -1;
}

bool add(const Meta& m, const uint8_t* jpg, size_t len) {
  if (len < 4 || jpg[0] != 0xFF || jpg[1] != 0xD8) return false;   // kein JPEG
  if (indexOf(m.id) >= 0) return false;
  // Platz schaffen: älteste gelesene zuerst, sonst älteste überhaupt
  while (n > 0 && (n >= MAX_MESSAGES || fsFree() < len + MIN_FS_FREE)) {
    int victim = 0;
    for (int i = 0; i < n; i++) if (list[i].state == ST_READ) { victim = i; break; }
    removeAt(victim);
  }
  char p[40];
  jpgPath(m, p, sizeof(p));
  File f = LittleFS.open(p, "w");
  if (!f) return false;
  size_t w = f.write(jpg, len);
  f.close();
  if (w != len) { LittleFS.remove(p); return false; }
  // nach Zeit einsortieren
  int pos = n;
  while (pos > 0 && list[pos - 1].ts > m.ts) { list[pos] = list[pos - 1]; pos--; }
  list[pos] = m;
  n++;
  save();
  return true;
}

int unreadCount() {
  int c = 0;
  for (int i = 0; i < n; i++) if (list[i].state != ST_READ) c++;
  return c;
}
int firstUnread() {
  for (int i = 0; i < n; i++) if (list[i].state != ST_READ) return i;
  return -1;
}

void wipe() {
  while (n) removeAt(n - 1);
  save();
}

}  // namespace store
