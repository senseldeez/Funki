// Funki-Simulator: Die Website bleibt unverändert. Nur ihr WebSocket zum Server wird hier
// auf den Broker im Simulator umgelenkt (statt ins Internet zu EMQX). mqtt.js merkt keinen Unterschied.
(function () {
  const sim = window.parent && window.parent.FunkiSim;
  if (!sim) return;
  const LAT = 35;   // ms Funk-Latenz Handy <-> Server, nur damit es sich echt anfühlt
  class SimSocket extends EventTarget {
    static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3;
    constructor(url, protocols) {
      super();
      this.url = url; this.protocol = 'mqtt'; this.binaryType = 'blob'; this.bufferedAmount = 0; this.extensions = '';
      this.readyState = 0;
      this.onopen = this.onmessage = this.onclose = this.onerror = null;
      setTimeout(() => {
        let u; try { u = new URL(url); } catch { u = null; }
        const b = sim.broker;
        const ok = u && sim.world.phoneOnline && sim.world.internet !== undefined && b.cfg.online &&
          u.hostname === b.cfg.host && (u.port || (u.protocol === 'wss:' ? '443' : '80')) === '8084' && u.pathname === '/mqtt';
        if (!ok) { this.#fire('error', new Event('error')); this.#closed(1006); return; }
        this.conn = b.accept({
          name: 'web',
          send: (bytes) => setTimeout(() => {
            if (this.readyState !== 1) return;
            const data = this.binaryType === 'arraybuffer' ? bytes.slice().buffer : new Blob([bytes]);
            this.#fire('message', new MessageEvent('message', { data }));
          }, LAT),
          close: () => setTimeout(() => this.#closed(1000), LAT),
        });
        sim.webSockets.add(this);
        this.readyState = 1;
        this.#fire('open', new Event('open'));
      }, 120);
    }
    #fire(type, ev) { const h = this['on' + type]; if (h) h.call(this, ev); this.dispatchEvent(ev); }
    #closed(code) {
      if (this.readyState === 3) return;
      this.readyState = 3;
      sim.webSockets.delete(this);
      const ev = new Event('close'); ev.code = code; ev.wasClean = code === 1000; ev.reason = '';
      this.#fire('close', ev);
    }
    send(data) {
      if (this.readyState !== 1) return;
      const bytes = data instanceof ArrayBuffer ? new Uint8Array(data) : ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new TextEncoder().encode(String(data));
      const copy = bytes.slice();
      setTimeout(() => this.conn && this.conn.data(copy), LAT);
    }
    close() { if (this.readyState >= 2) return; this.readyState = 2; this.conn && this.conn.lost(); this.#closed(1000); }
    // vom Simulator: Handy verliert das Netz
    drop() { if (this.readyState !== 1) return; this.conn && this.conn.lost(); this.#closed(1006); }
  }
  window.WebSocket = SimSocket;
})();
