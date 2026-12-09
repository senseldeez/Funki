// Funki-Simulator: kleiner MQTT-3.1.1-Broker im Browser (statt EMQX Cloud).
// Website (mqtt.js über WebSocket) und Firmware (PubSubClient über "TLS") sprechen echtes
// MQTT-Binärprotokoll mit ihm: CONNECT/CONNACK mit Benutzer+Passwort, PUBLISH QoS 0/1/2,
// retained, Last Will, SUBSCRIBE mit + und #, PING. Keine Verschlüsselung (bleibt ja im Browser).
export class Broker {
  constructor() {
    this.retained = new Map();      // topic -> {payload, qos}
    this.clients = new Set();
    this.cfg = { online: true, host: '', user: '', pass: '' };
    this.listeners = new Set();     // Protokoll fürs MQTT-Fenster
  }
  log(e) { for (const f of this.listeners) f(e); }
  // Eine neue Verbindung. send(bytes) schickt Bytes zum Client, close() trennt.
  accept({ name, send, close }) {
    const c = { name, send, close, buf: new Uint8Array(0), subs: new Map(), id: '', will: null, ok: false, pid: 1, gone: false };
    this.clients.add(c);
    return {
      data: (bytes) => this.#feed(c, bytes),
      lost: () => this.#drop(c, true),
    };
  }
  #drop(c, abrupt) {
    if (c.gone) return;
    c.gone = true;
    this.clients.delete(c);
    if (abrupt && c.ok && c.will) {
      this.log({ k: 'will', who: c.id, topic: c.will.topic });
      this.#publish(c.will.topic, c.will.payload, c.will.qos, c.will.retain, null);
    }
    this.log({ k: 'close', who: c.id || c.name, abrupt });
  }
  // Alle Verbindungen eines Teilnehmers kappen (z. B. WLAN weg, Stecker gezogen)
  kick(pred) { for (const c of [...this.clients]) if (pred(c)) { this.#drop(c, true); c.close(); } }

  #feed(c, bytes) {
    const b = new Uint8Array(c.buf.length + bytes.length);
    b.set(c.buf); b.set(bytes, c.buf.length);
    c.buf = b;
    for (;;) {
      if (c.buf.length < 2) return;
      let len = 0, mul = 1, i = 1, byte;
      do { if (i >= c.buf.length) return; byte = c.buf[i++]; len += (byte & 127) * mul; mul *= 128; } while (byte & 128);
      if (c.buf.length < i + len) return;
      const head = c.buf[0], body = c.buf.subarray(i, i + len);
      c.buf = c.buf.slice(i + len);
      try { this.#packet(c, head, body); } catch (e) { console.warn('[broker]', e); this.#drop(c, true); c.close(); return; }
      if (c.gone) return;
    }
  }
  #packet(c, head, p) {
    const type = head >> 4;
    let o = 0;
    const u16 = () => { const v = (p[o] << 8) | p[o + 1]; o += 2; return v; };
    const bin = () => { const n = u16(); const v = p.subarray(o, o + n); o += n; return v; };
    const str = () => new TextDecoder().decode(bin());
    switch (type) {
      case 1: { // CONNECT
        const proto = str(), level = p[o++], flags = p[o++]; u16();
        c.id = str();
        if (flags & 4) c.will = { topic: str(), payload: bin().slice(), qos: (flags >> 3) & 3, retain: !!(flags & 32) };
        const user = flags & 128 ? str() : '', pass = flags & 64 ? str() : '';
        let rc = 0;
        if (proto !== 'MQTT' || level !== 4) rc = 1;
        else if (this.cfg.user && (user !== this.cfg.user || pass !== this.cfg.pass)) rc = user ? 4 : 5;
        // gleiche Client-ID: alte Verbindung fliegt raus (wie bei jedem Broker)
        if (!rc) for (const x of [...this.clients]) if (x !== c && x.ok && x.id === c.id) { this.#drop(x, true); x.close(); }
        c.send(Uint8Array.of(0x20, 2, 0, rc));
        this.log({ k: 'connect', who: c.id, user, rc });
        if (rc) { this.#drop(c, false); c.close(); return; }
        c.ok = true;
        return;
      }
      case 3: { // PUBLISH
        const qos = (head >> 1) & 3, retain = !!(head & 1);
        const topic = str();
        const id = qos ? u16() : 0;
        const payload = p.slice(o);
        if (qos === 1) c.send(Uint8Array.of(0x40, 2, id >> 8, id & 255));
        if (qos === 2) c.send(Uint8Array.of(0x50, 2, id >> 8, id & 255));
        this.log({ k: 'pub', who: c.id, topic, size: payload.length, retain, payload });
        this.#publish(topic, payload, qos, retain, c);
        return;
      }
      case 6: { const id = u16(); c.send(Uint8Array.of(0x70, 2, id >> 8, id & 255)); return; }  // PUBREL -> PUBCOMP
      case 4: case 5: case 7: return;   // PUBACK/PUBREC/PUBCOMP vom Client
      case 8: { // SUBSCRIBE
        const id = u16(), granted = [], topics = [];
        while (o < p.length) { const f = str(), q = p[o++] & 3; c.subs.set(f, q); granted.push(Math.min(q, 2)); topics.push(f); }
        c.send(Uint8Array.of(0x90, 2 + granted.length, id >> 8, id & 255, ...granted));
        this.log({ k: 'sub', who: c.id, topics });
        for (const f of topics) for (const [t, r] of this.retained) if (match(f, t)) this.#deliver(c, t, r.payload, Math.min(r.qos, c.subs.get(f)), true);
        return;
      }
      case 10: { const id = u16(); while (o < p.length) c.subs.delete(str()); c.send(Uint8Array.of(0xb0, 2, id >> 8, id & 255)); return; }
      case 12: c.send(Uint8Array.of(0xd0, 0)); return;           // PINGREQ
      case 14: this.#drop(c, false); c.close(); return;           // DISCONNECT
    }
  }
  #publish(topic, payload, qos, retain, from) {
    if (retain) {
      if (payload.length) this.retained.set(topic, { payload, qos });
      else this.retained.delete(topic);
    }
    for (const c of this.clients) {
      if (!c.ok) continue;
      let best = -1;
      for (const [f, q] of c.subs) if (match(f, topic)) best = Math.max(best, q);
      if (best >= 0) this.#deliver(c, topic, payload, Math.min(qos, best), false);
    }
  }
  #deliver(c, topic, payload, qos, retainFlag) {
    const t = new TextEncoder().encode(topic);
    const q = Math.min(qos, 1);
    const varLen = 2 + t.length + (q ? 2 : 0) + payload.length;
    const lenBytes = [];
    let n = varLen;
    do { let d = n % 128; n = Math.floor(n / 128); if (n) d |= 128; lenBytes.push(d); } while (n);
    const out = new Uint8Array(1 + lenBytes.length + varLen);
    let o = 0;
    out[o++] = 0x30 | (q << 1) | (retainFlag ? 1 : 0);
    for (const d of lenBytes) out[o++] = d;
    out[o++] = t.length >> 8; out[o++] = t.length & 255; out.set(t, o); o += t.length;
    if (q) { const id = c.pid = (c.pid % 65535) + 1; out[o++] = id >> 8; out[o++] = id & 255; }
    out.set(payload, o);
    c.send(out);
  }
}
export function match(filter, topic) {
  const f = filter.split('/'), t = topic.split('/');
  for (let i = 0; i < f.length; i++) {
    if (f[i] === '#') return true;
    if (i >= t.length) return false;
    if (f[i] !== '+' && f[i] !== t[i]) return false;
  }
  return f.length === t.length;
}
