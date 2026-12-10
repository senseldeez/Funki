// WLAN (WiFiManager) + MQTT über TLS
//
// Server, Zugang, Familien-Kennung und Name kommen beim Einrichten als EIN "Funki-Code" auf der WLAN-Seite
// (die Website erzeugt ihn unter "Familie einrichten", Format siehe parseCode bzw. docs/link.js) und werden im
// Flash (Preferences) gespeichert – nichts davon steht im Code oder im Repo. "WLAN vergessen" (A+B 2 s)
// löscht nur das WLAN: Beim Beschenkten muss man danach nur noch WLAN und Passwort wählen.
//
// Topics (P = Familien-Kennung, <dev> = Funki-Adresse = Name klein geschrieben, z. B. "kueche"):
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

namespace net {

static WiFiClientSecure tls;
static WiFiClient plain;               // nur für Port 1883 (z. B. eigener Server im Heimnetz)
static PubSubClient mqtt(tls);
static MsgHandler handler = nullptr;
static char name[20] = "";
static char host[64] = "", user[48] = "", pass[64] = "", pfx[32] = "";
static uint16_t port = 8883;
static uint32_t wifiLostSince = 0;
static uint8_t mqttFails = 0;
static int lastRc = 0;
static char devId[20] = "";
static char topicBuf[96];
static bool portal = false;
static uint32_t nextMqttTry = 0, mqttBackoff = 2000, nextWifiTry = 0, lastStatus = 0;
static bool statusDirty = false;

#if !SIMULATION
static WiFiManager wm;
static WiFiManagerParameter* pCode;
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

const char* prefix() { return pfx; }
const char* serverHost() { return host; }

uint8_t error() {
  if (portal) return E_NONE;
  if (!host[0] || !pfx[0]) return E_CONFIG;
  uint32_t lost = SIMULATION ? 90000 : 30000;
  if (!wifiOk()) return (wifiLostSince && millis() - wifiLostSince > lost) ? E_WIFI : E_NONE;
  if (mqtt.connected()) return E_NONE;
  if (lastRc == MQTT_CONNECT_BAD_CREDENTIALS || lastRc == MQTT_CONNECT_UNAUTHORIZED) return E_LOGIN;
  return mqttFails >= 2 ? E_SERVER : E_NONE;
}

const char* errorText(uint8_t e) {
  switch (e) {
    case E_WIFI: return "Kein WLAN";
    case E_SERVER: return "Server nicht erreichbar";
    case E_LOGIN: return "Server-Zugang falsch";
    case E_CONFIG: return "Funki-Code fehlt";
    case E_STORAGE: return "Speicher defekt";
    default: return "alles gut";
  }
}

// "Küche oben" -> "kueche-oben", Umlaute werden umschrieben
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

static void loadSettings() {
  Preferences pr;
  pr.begin("funki", true);
  String s = pr.getString("name", "");
  strlcpy(host, pr.getString("host", "").c_str(), sizeof(host));
  strlcpy(user, pr.getString("user", "").c_str(), sizeof(user));
  strlcpy(pass, pr.getString("pass", "").c_str(), sizeof(pass));
  strlcpy(pfx, pr.getString("pfx", "").c_str(), sizeof(pfx));
  port = pr.getUShort("port", 8883);
  String id = pr.getString("id", "");
  pr.end();
#if SIMULATION
  // Wokwi: öffentlicher Testserver (ohne Passwort, jeder kann mitlesen)
  if (!s.length()) s = "Test";
  if (!host[0]) strlcpy(host, "broker.hivemq.com", sizeof(host));
  if (!pfx[0]) strlcpy(pfx, SIM_PREFIX, sizeof(pfx));
#endif
  strlcpy(name, s.c_str(), sizeof(name));
  if (id.length()) strlcpy(devId, id.c_str(), sizeof(devId));   // Adresse aus dem Funki-Code (steht so im QR-Code)
  else makeId(name, devId, sizeof(devId));
  if (!name[0]) strlcpy(name, devId, sizeof(name));
}

// ---------- Funki-Code ----------
// https://senseldeez.github.io/Funki/#f=<server>~<benutzer>~<passwort>~<kennung>~<adresse>~<name>
// <server> = host[:mqtts-port[:wss-port]], ein Punkt am Ende steht für ".emqxsl.com". Felder URL-kodiert.
static String urlDecode(const String& in) {
  String o;
  for (unsigned i = 0; i < in.length(); i++) {
    char c = in[i];
    if (c == '%' && i + 2 < in.length() && isxdigit((unsigned char)in[i + 1]) && isxdigit((unsigned char)in[i + 2])) {
      char h[3] = {in[i + 1], in[i + 2], 0};
      o += (char)strtol(h, nullptr, 16);
      i += 2;
    } else o += (c == '+' ? ' ' : c);
  }
  return o;
}

bool parseCode(const char* code) {
  String s = String(code);
  s.trim();
  int at = s.indexOf("#f=");
  if (at >= 0) s = s.substring(at + 3);
  else if (s.startsWith("f=")) s = s.substring(2);
  else return false;
  String f[6];
  int n = 0, from = 0;
  while (n < 6) {
    int t = s.indexOf('~', from);
    f[n++] = urlDecode(t < 0 ? s.substring(from) : s.substring(from, t));
    if (t < 0) break;
    from = t + 1;
  }
  if (n < 5 || !f[0].length() || !f[3].length() || !f[4].length()) return false;
  String h = f[0];
  uint16_t mp = 8883;
  int c = h.indexOf(':');
  if (c >= 0) { int p = atoi(h.substring(c + 1).c_str()); if (p > 0 && p < 65536) mp = p; h = h.substring(0, c); }
  if (h.endsWith(".")) h += "emqxsl.com";
  h.toLowerCase();
  Preferences pr;
  pr.begin("funki", false);
  pr.putString("host", h);
  pr.putUShort("port", mp);
  pr.putString("user", f[1]);
  pr.putString("pass", f[2]);
  pr.putString("pfx", f[3]);
  pr.putString("id", f[4]);
  pr.putString("name", n >= 6 && f[5].length() ? f[5] : f[4]);
  pr.end();
  return true;
}

static void onMqtt(char* topic, byte* payload, unsigned int len) {
  if (!len) return;  // gelöschte retained-Nachricht
  const char* id = strrchr(topic, '/');
  if (!id || !handler) return;
  handler(id + 1, payload, len);
}

static const char* T(const char* kind, const char* id = nullptr) {
  if (id) snprintf(topicBuf, sizeof(topicBuf), "%s/%s/%s/%s", pfx, kind, devId, id);
  else snprintf(topicBuf, sizeof(topicBuf), "%s/%s/%s", pfx, kind, devId);
  return topicBuf;
}

void publishStatus() {
  if (!mqtt.connected()) return;
  char js[200];
  snprintf(js, sizeof(js), "{\"on\":1,\"name\":\"%s\",\"v\":\"%s\",\"rssi\":%d,\"unread\":%d,\"n\":%d,\"t\":%u,\"heap\":%u,\"err\":%d}",
           name, FW_VERSION, rssi(), store::unreadCount(), store::count(), (unsigned)now(), (unsigned)ESP.getFreeHeap(), store::ok() ? 0 : (int)E_STORAGE);
  mqtt.publish(T("status"), js, true);
  lastStatus = millis();
  statusDirty = false;
}

static bool connectMqtt() {
  if (!host[0] || !pfx[0]) return false;
  if (port == 1883) mqtt.setClient(plain);
  else {
    mqtt.setClient(tls);
    // EMQX Cloud (und HiveMQ Cloud): Zertifikat prüfen. Andere Server: nur verschlüsseln.
    String h(host);
    if (h.endsWith(".emqxsl.com") || h.endsWith(".hivemq.cloud")) tls.setCACert(ROOT_CA);
    else tls.setInsecure();
  }
  mqtt.setServer(host, port);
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
  Serial.printf("[net] MQTT %s:%d als %s ...\n", host, port, cid);
  bool ok = user[0] ? mqtt.connect(cid, user, pass, willTopic.c_str(), 1, true, will, true)
                    : mqtt.connect(cid, nullptr, nullptr, willTopic.c_str(), 1, true, will, true);
  lastRc = mqtt.state();
  if (!ok) {
    if (mqttFails < 255) mqttFails++;
    Serial.printf("[net] MQTT Fehler rc=%d (Versuch %d)\n", lastRc, mqttFails);
    return false;
  }
  mqttFails = 0;
  String sub = String(pfx) + "/inbox/" + devId + "/+";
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
  if (!pCode) return;
  const char* code = pCode->getValue();
  if (!code[0]) return;                            // leer = bisherige Einrichtung behalten
  if (!parseCode(code)) { Serial.println("[net] Funki-Code nicht erkannt"); return; }
  mqttFails = 0; lastRc = 0;
  if (mqtt.connected()) mqtt.disconnect();
  loadSettings();
  Serial.printf("[net] Funki-Code gespeichert: %s (%s) @ %s\n", name, devId, host);
}
#endif

void begin(MsgHandler onMessage) {
  handler = onMessage;
  loadSettings();
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  configTzTime("CET-1CEST,M3.5.0,M10.5.0/3", "pool.ntp.org", "time.google.com");
#if SIMULATION
  WiFi.begin("Wokwi-GUEST", "", 6);
#else
  // Nur ein Feld: der Funki-Code von der Website. Ist der Funki schon eingerichtet (z. B. beim Beschenkten),
  // bleibt es leer und man wählt nur das WLAN. Das Passwort steht deshalb nie sichtbar auf der Seite.
  const bool ready = host[0] && pfx[0];
  static WiFiManagerParameter head(ready ? "<hr><small>Funki ist schon eingerichtet. Nur WLAN w&auml;hlen und speichern.</small>"
                                         : "<hr><h3>Funki-Code</h3><small>Von der Funki-Website: Familie einrichten &rarr; QR-Codes &rarr; Code f&uuml;rs Ger&auml;t.</small>");
  pCode = new WiFiManagerParameter("code", ready ? "Neuer Funki-Code (sonst leer lassen)" : "Funki-Code", "", 300);
  for (WiFiManagerParameter* p : {&head, pCode}) wm.addParameter(p);
  wm.setSaveParamsCallback(saveParams);
  wm.setTitle("Funki einrichten");
  static std::vector<const char*> menu = {"wifi", "exit"};
  wm.setMenu(menu);
  wm.setConfigPortalBlocking(false);
  wm.setConfigPortalTimeout(300);
  wm.setConnectTimeout(20);
  wm.setClass("invert");
  portal = !wm.autoConnect("Funki-Setup");
  if (!portal && (!host[0] || !pfx[0])) {   // WLAN da, aber Server fehlt noch: Einrichtung offen lassen
    wm.startConfigPortal("Funki-Setup");
    portal = true;
  }
#endif
}

void resetWifi() {   // nur das WLAN vergessen; Server, Name und Adresse bleiben
#if !SIMULATION
  wm.resetSettings();
#endif
  delay(300);
  ESP.restart();
}

void loop() {
  uint32_t ms = millis();
#if !SIMULATION
  if (portal) {
    wm.process();
    if (!wm.getConfigPortalActive()) portal = false;  // gespeichert oder Zeit abgelaufen
    if (wifiOk() && host[0] && pfx[0]) portal = false;
  }
#endif
  if (!wifiOk()) {
    if (!wifiLostSince) wifiLostSince = ms | 1;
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
  wifiLostSince = 0;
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
    bool sent = mqtt.publish(T("evt", m->id), js, true);
    if (m->react[0] && m->state == ST_READ) glow::sendResult(sent);   // Reaktion: grün oder rot
    if (sent) {
      m->reported = m->state + 1;
      store::save();
    }
  }
  if (statusDirty || ms - lastStatus > 300000) publishStatus();
}

}  // namespace net
