// Funki-Simulator: ein simulierter Funki. Startet die echte Firmware (firmware.wasm) und
// liefert ihr die "Hardware": Display-Speicher, Glowbar, Tasten, Flash (NVS + LittleFS), WLAN, TCP zum Broker.
const PIN_A = 3, PIN_B = 4;            // wie firmware/include/config.h (D1, D2)
const FS_TOTAL = 1920 * 1024;           // LittleFS-Partition (partitions.csv), ca. 1,9 MB
const STOP = '__funki_stop__';
window.addEventListener('error', (e) => { if (String(e.message || e.error).includes(STOP)) e.preventDefault(); });
window.addEventListener('unhandledrejection', (e) => { if (String(e.reason).includes(STOP)) e.preventDefault(); });

export class SimDevice {
  constructor(world, ui) {
    this.world = world;           // gemeinsames WLAN, Internet, Broker
    this.ui = ui;                 // Rückmeldungen an die Oberfläche
    this.mac = Math.floor(Math.random() * 2 ** 40);
    this.prefs = {};              // NVS: {namespace: {key: value}}
    this.wifiCreds = null;        // vom ESP-IDF gespeichertes WLAN
    this.files = new Map();       // LittleFS
    this.fsBroken = false;
    this.pins = { [PIN_A]: 1, [PIN_B]: 1 };
    this.on = false;
    this.gen = 0;
  }
  // ---------- Strom ----------
  powerOn() {
    if (this.on) return;
    this.on = true;
    this.boot();
  }
  powerOff() {
    if (!this.on) return;
    this.on = false;
    this.#halt();
    this.ui.lcd?.(null, 0);
    this.ui.glow?.(new Uint8Array(24));
    this.ui.serial?.('\n--- Strom aus ---\n');
  }
  #halt() {
    this.gen++;
    this.mod = null;
    this.wifi = { state: 'off', ssid: '' };
    clearTimeout(this.wifiT);
    this.portal = null; this.ui.portal?.(null);
    for (const t of this.tcp?.values?.() || []) t.conn.lost();
    this.tcp = new Map();
  }
  async boot() {
    this.#halt();
    const gen = this.gen;
    this.ui.serial?.('\nESP-ROM:esp32c3-api1-20210207\nrst:0x1 (POWERON),boot:0xc (SPI_FAST_FLASH_BOOT)\n');
    await new Promise((r) => setTimeout(r, 350));
    if (gen !== this.gen) return;
    this.t0 = performance.now();
    this.tcpN = 0;
    this.backlight = 0;
    const hw = this.#hw(gen);
    this.mod = await window.FunkiFirmware({
      hw, noExitRuntime: true,
      locateFile: (f) => new URL(f, import.meta.url).href,
      print: (s) => this.ui.serial?.(s + '\n'), printErr: (s) => console.warn('[fw]', s),
    });
    if (gen !== this.gen) return;
    this.lcdPtr = this.mod._sim_lcd_buffer();
  }
  lcdBytes() { return this.mod && this.on ? this.mod.HEAPU8.subarray(this.lcdPtr, this.lcdPtr + 240 * 240 * 2) : null; }

  // ---------- Tasten ----------
  press(btn, down) {
    const pin = btn === 'A' ? PIN_A : PIN_B;
    this.pins[pin] = down ? 0 : 1;
    if (down && this.mod) try { this.mod._sim_irq(pin); } catch (e) { if (!String(e).includes(STOP)) throw e; }
  }

  // ---------- Einrichtungsseite (WiFiManager) ----------
  portalSubmit(values) { if (this.portal) this.portal.pending = values; }

  // ---------- WLAN ----------
  wifiCheck() {   // nach Änderungen am Router aufrufen
    const w = this.world.wifi;
    if (this.wifi?.state === 'up' && (!w.on || !this.#credsOk(this.wifi))) this.#wifiDown();
    if (this.wifi?.state === 'down' && w.on && this.wifiCreds) this.#wifiTry(this.wifiCreds);   // AutoReconnect
  }
  #credsOk(c) { const w = this.world.wifi; return c && c.ssid === w.ssid && c.pass === w.pass; }
  #wifiDown() {
    this.wifi = { state: 'down', ssid: '' };
    for (const t of this.tcp.values()) { t.open = false; t.conn.lost(); }
    this.ui.state?.();
  }
  #wifiTry(c) {
    clearTimeout(this.wifiT);
    const gen = this.gen;
    this.wifi = { state: 'connecting', ssid: '' };
    this.wifiT = setTimeout(() => {
      if (gen !== this.gen) return;
      if (this.world.wifi.on && this.#credsOk(c)) this.wifi = { state: 'up', ssid: c.ssid };
      else this.wifi = { state: 'down', ssid: '' };
      this.ui.state?.();
    }, 1200 + Math.random() * 800);
  }

  // ---------- Hardware für die Firmware ----------
  #hw(gen) {
    const self = this;
    const alive = () => { if (gen !== self.gen) throw new Error(STOP); };
    const ns = (n) => (self.prefs[n] ||= {});
    const used = () => { let u = 2 * 4096; for (const d of self.files.values()) u += Math.ceil((d.length + 1) / 4096) * 4096; return u; };
    return {
      mac: self.mac,
      millis() { alive(); return performance.now() - self.t0; },
      serial(b) { alive(); self.ui.serial?.(new TextDecoder().decode(b)); },
      pinRead(p) { alive(); return self.pins[p] ?? 1; },
      pinWrite() {},
      restart() { alive(); self.ui.serial?.('\nets: software reset\n'); setTimeout(() => self.on && self.boot(), 50); self.gen++; throw new Error(STOP); },
      prefGet(n, k) { alive(); return ns(n)[k]; },
      prefPut(n, k, v) { alive(); ns(n)[k] = v; self.ui.state?.(); },
      prefClear(n, k) { alive(); if (k === null) self.prefs[n] = {}; else delete ns(n)[k]; },
      fsOk() { alive(); return !self.fsBroken; },
      fsSize(p) { alive(); const d = self.files.get(p); return d ? d.length : -1; },
      fsGet(p) { alive(); return self.files.get(p); },
      fsPut(p, d) { alive(); self.files.set(p, d); },
      fsRemove(p) { alive(); return self.files.delete(p); },
      fsUsed() { return used(); },
      fsTotal() { return FS_TOTAL; },
      backlight(v) { alive(); self.backlight = v; },
      glow(b) { alive(); self.ui.glow?.(b); },
      // WLAN
      wifiSaved() { return !!self.wifiCreds; },
      wifiForget() { self.wifiCreds = null; },
      wifiBegin(ssid, pass) {
        alive();
        if (ssid === '' && pass === '') { self.#wifiDown(); return; }
        if (ssid !== null) self.wifiCreds = { ssid, pass };   // ESP speichert das WLAN dauerhaft
        if (self.wifiCreds) self.#wifiTry(self.wifiCreds);
      },
      wifiStatus() { alive(); return self.wifi.state === 'up' ? 3 : 6; },
      wifiRSSI() { return self.world.wifi.rssi; },
      wifiSSID() { return self.wifi.ssid; },
      // TCP/TLS
      tcpConnect(host, port, tls) {
        alive();
        const W = self.world;
        if (self.wifi.state !== 'up' || !W.internet) return 0;                 // kein Netz / DNS
        if (!W.broker.cfg.online || host !== W.broker.cfg.host) return 0;     // Server weg oder falsche Adresse
        if (!(tls && port === 8883)) return 0;                               // EMQX: MQTT über TLS auf 8883
        const h = ++self.tcpN;
        const t = { rx: [], open: true };
        t.conn = W.broker.accept({ name: 'funki', send: (b) => t.rx.push(b), close: () => { t.open = false; } });
        self.tcp.set(h, t);
        return h;
      },
      tcpWrite(h, b) { alive(); const t = self.tcp.get(h); if (t?.open) t.conn.data(b); },
      tcpAvail(h) { const t = self.tcp.get(h); return t ? t.rx.reduce((s, x) => s + x.length, 0) : 0; },
      tcpPeek(h) { const t = self.tcp.get(h); return t?.rx.length ? t.rx[0][0] : -1; },
      tcpRead(h, n) {
        const t = self.tcp.get(h);
        if (!t) return new Uint8Array(0);
        const out = new Uint8Array(Math.min(n, this.tcpAvail(h)));
        let o = 0;
        while (o < out.length) {
          const x = t.rx[0], k = Math.min(x.length, out.length - o);
          out.set(x.subarray(0, k), o); o += k;
          if (k === x.length) t.rx.shift(); else t.rx[0] = x.subarray(k);
        }
        return out;
      },
      tcpConnected(h) { const t = self.tcp.get(h); return !!t && (t.open || t.rx.length > 0); },
      tcpStop(h) { const t = self.tcp.get(h); if (t) { if (t.open) t.conn.lost(); t.open = false; self.tcp.delete(h); } },
      // Einrichtungsseite
      portalOpen(ap, def) { alive(); self.portal = { ap, def, pending: null }; self.ui.portal?.(self.portal); },
      portalClose() { self.portal = null; self.ui.portal?.(null); },
      portalPoll() { const p = self.portal?.pending; if (p) self.portal.pending = null; return p; },
    };
  }
}
