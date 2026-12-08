// WLAN (WiFiManager) + MQTT über TLS
//
// Topics (P = TOPIC_PREFIX, <dev> = Name dieses Funki, klein geschrieben):
//   P/inbox/<dev>/<id>   retained, von der Website: Kopfzeile (JSON) + '\n' + JPEG
//                        Funki speichert die Nachricht und löscht sie danach auf dem Broker
//   P/evt/<dev>/<id>     retained, von Funki: {"st":"delivered|seen|read","t":...,"re":"heart"}
//   P/status/<dev>       retained, von Funki: {"on":1,...}; beim Verbindungsabbruch {"on":0} (Last Will)
#include <Preferences.h>
#include <PubSubClient.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <time.h>
#if !SIMULATION
#include <WiFiManager.h>
#endif
#include "modules.h"
#include "root_ca.h"
#if __has_include("secrets.h")
#include "secrets.h"
#else
#include "secrets.example.h"
#endif

namespace net {

static WiFiClientSecure tls;
static PubSubClient mqtt(tls);
static MsgHandler handler = nullptr;
static char name[20] = "";
static char devId[20] = "";
static char topicBuf[96];
static bool portal = false;
static uint32_t nextMqttTry = 0, mqttBackoff = 2000, nextWifiTry = 0, lastStatus = 0;
static bool statusDirty = false;

#if !SIMULATION
static WiFiManager wm;
static WiFiManagerParameter* pName = nullptr;
#endif

// ---------- Warteschlangen (Senden passiert in loop(), nie im Empfangs-Callback) ----------
static char evQ[16][16];
static uint8_t evN = 0;
static char clrQ[8][16];
static uint8_t clrN = 0;

static void enqueue(char q[][16], uint8_t& n, uint8_t cap, const char* id) {
  for (uint8_t i = 0; i < n; i++) if (!strcmp(q[i], id)) return;
  if (n >= cap) return;
  strlcpy(q[n++], id, 16);
}
void queueEvent(const char* id) { enqueue(evQ, evN, 16, id); statusDirty = true; }
void queueClear(const char* id) { enqueue(clrQ, clrN, 8, id); }

const char* deviceId() { return devId; }
const char* deviceName() { return name; }
bool wifiOk() { return WiFi.status() == WL_CONNECTED; }
bool mqttOk() { return mqtt.connected(); }
bool portalActive() { return portal; }
const char* wifiName() {
  static String s;
  s = WiFi.SSID();
  return s.c_str();
}
int rssi() { return wifiOk() ? WiFi.RSSI() : 0; }
uint32_t now() {
  time_t t = time(nullptr);
  return t > 1700000000 ? (uint32_t)t : 0;
}

// "Oma Gisela" -> "oma-gisela", Umlaute werden umschrieben
static void makeId(const char* in, char* out, size_t len) {
  size_t o = 0;
  for (const uint8_t* p = (const uint8_t*)in; *p && o + 2 < len; p++) {
    uint8_t c = *p;
    if (c == 0xC3 && p[1]) {  // UTF-8 Umlaute
      uint8_t d = *++p;
      const char* r = d == 0xA4 || d == 0x84 ? "ae" : d == 0xB6 || d == 0x96 ? "oe" : d == 0xBC || d == 0x9C ? "ue" : d == 0x9F ? "ss" : "";
      while (*r && o + 1 < len) out[o++] = *r++;
      continue;
    }
    if (c >= 'A' && c <= 'Z') c += 32;
    if ((c >= 'a' && c <= 'z') || (c >= '0' && c <= '9')) out[o++] = c;
    else if (o && out[o - 1] != '-') out[o++] = '-';
  }
  while (o && out[o - 1] == '-') o--;
  out[o] = 0;
  if (!o) snprintf(out, len, "funki-%04x", (unsigned)(ESP.getEfuseMac() & 0xFFFF));
}

static void loadName() {
  Preferences pr;
  pr.begin("funki", true);
  String s = pr.getString("name", "");
  pr.end();
#if SIMULATION
  if (!s.length()) s = "Test";
#endif
  strlcpy(name, s.c_str(), sizeof(name));
  makeId(name, devId, sizeof(devId));
  if (!name[0]) strlcpy(name, devId, sizeof(name));
}

static void onMqtt(char* topic, byte* payload, unsigned int len) {
  if (!len) return;  // gelöschte retained-Nachricht
  const char* id = strrchr(topic, '/');
  if (!id || !handler) return;
  handler(id + 1, payload, len);
}

static const char* T(const char* kind, const char* id = nullptr) {
  if (id) snprintf(topicBuf, sizeof(topicBuf), "%s/%s/%s/%s", TOPIC_PREFIX, kind, devId, id);
  else snprintf(topicBuf, sizeof(topicBuf), "%s/%s/%s", TOPIC_PREFIX, kind, devId);
  return topicBuf;
}

void publishStatus() {
  if (!mqtt.connected()) return;
  char js[200];
  snprintf(js, sizeof(js), "{\"on\":1,\"name\":\"%s\",\"v\":\"%s\",\"rssi\":%d,\"unread\":%d,\"n\":%d,\"t\":%u,\"heap\":%u}",
           name, FW_VERSION, rssi(), store::unreadCount(), store::count(), (unsigned)now(), (unsigned)ESP.getFreeHeap());
  mqtt.publish(T("status"), js, true);
  lastStatus = millis();
  statusDirty = false;
}

static bool connectMqtt() {
#if MQTT_TLS_CHECK
  tls.setCACert(ROOT_CA);
#else
  tls.setInsecure();
#endif
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setCallback(onMqtt);
#if SIMULATION
  mqtt.setKeepAlive(300);   // Wokwi läuft langsamer als Echtzeit
#else
  mqtt.setKeepAlive(60);
#endif
  mqtt.setSocketTimeout(20);
  if (!mqtt.setBufferSize(MQTT_BUFFER)) Serial.println("[net] Puffer zu gross!");
  char cid[48], will[80];
  snprintf(cid, sizeof(cid), "funki-%s-%04x", devId, (unsigned)(ESP.getEfuseMac() & 0xFFFF));
  snprintf(will, sizeof(will), "{\"on\":0,\"name\":\"%s\"}", name);
  String willTopic = T("status");
  Serial.printf("[net] MQTT %s:%d als %s ...\n", MQTT_HOST, MQTT_PORT, cid);
  bool ok = strlen(MQTT_USER)
                ? mqtt.connect(cid, MQTT_USER, MQTT_PASS, willTopic.c_str(), 1, true, will, true)
                : mqtt.connect(cid, nullptr, nullptr, willTopic.c_str(), 1, true, will, true);
  if (!ok) { Serial.printf("[net] MQTT Fehler rc=%d\n", mqtt.state()); return false; }
  String sub = String(TOPIC_PREFIX) + "/inbox/" + devId + "/+";
  mqtt.subscribe(sub.c_str(), 1);
  Serial.printf("[net] MQTT ok, abonniert %s, Heap frei %u KB\n", sub.c_str(), (unsigned)(ESP.getFreeHeap() / 1024));
  // alle noch nicht gemeldeten Zustände nachholen
  for (int i = 0; i < store::count(); i++) {
    Meta* m = store::at(i);
    if (m->reported != m->state + 1) queueEvent(m->id);
  }
  publishStatus();
  return true;
}

#if !SIMULATION
static void saveParams() {
  if (!pName) return;
  Preferences pr;
  pr.begin("funki", false);
  pr.putString("name", pName->getValue());
  pr.end();
  loadName();
  Serial.printf("[net] Name gespeichert: %s (%s)\n", name, devId);
}
#endif

void begin(MsgHandler onMessage) {
  handler = onMessage;
  loadName();
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  configTzTime("CET-1CEST,M3.5.0,M10.5.0/3", "pool.ntp.org", "time.google.com");
#if SIMULATION
  WiFi.begin("Wokwi-GUEST", "", 6);
#else
  pName = new WiFiManagerParameter("name", "Wem geh&ouml;rt dieser Funki? (z. B. Oma)", name, 19);
  wm.addParameter(pName);
  wm.setSaveParamsCallback(saveParams);
  wm.setTitle("Funki einrichten");
  static std::vector<const char*> menu = {"wifi", "exit"};
  wm.setMenu(menu);
  wm.setConfigPortalBlocking(false);
  wm.setConfigPortalTimeout(300);
  wm.setConnectTimeout(20);
  wm.setClass("invert");
  portal = !wm.autoConnect("Funki-Setup");
#endif
}

void resetWifi() {
#if !SIMULATION
  wm.resetSettings();
#endif
  Preferences pr;
  pr.begin("funki", false);
  pr.clear();
  pr.end();
  delay(300);
  ESP.restart();
}

void loop() {
  uint32_t ms = millis();
#if !SIMULATION
  if (portal) {
    wm.process();
    if (!wm.getConfigPortalActive()) portal = false;  // gespeichert oder Zeit abgelaufen
    if (wifiOk()) portal = false;
  }
#endif
  if (!wifiOk()) {
    if (!portal && (int32_t)(ms - nextWifiTry) > 0) {
      nextWifiTry = ms + 30000;
#if SIMULATION
      WiFi.begin("Wokwi-GUEST", "", 6);
#else
      WiFi.begin();
#endif
    }
    return;
  }
  if (!mqtt.connected()) {
    if ((int32_t)(ms - nextMqttTry) > 0) {
      if (connectMqtt()) mqttBackoff = 2000;
      else mqttBackoff = min<uint32_t>(mqttBackoff * 2, 60000);
      nextMqttTry = millis() + mqttBackoff;
    }
    return;
  }
  mqtt.loop();

  // gelieferte Nachrichten auf dem Broker löschen (leere retained Nachricht)
  while (clrN) {
    clrN--;
    mqtt.publish(T("inbox", clrQ[clrN]), (const uint8_t*)"", 0, true);
  }
  // Zustände melden
  while (evN) {
    evN--;
    int i = store::indexOf(evQ[evN]);
    if (i < 0) continue;
    Meta* m = store::at(i);
    static const char* ST[] = {"delivered", "seen", "read"};
    char js[96];
    snprintf(js, sizeof(js), "{\"st\":\"%s\",\"t\":%u,\"re\":\"%s\"}", ST[m->state], (unsigned)now(), m->react);
    if (mqtt.publish(T("evt", m->id), js, true)) {
      m->reported = m->state + 1;
      store::save();
    }
  }
  if (statusDirty || ms - lastStatus > 300000) publishStatus();
}

}  // namespace net
