// Glowbar-Lichtsprache – gleiche Muster wie in der Firmware (firmware/src/glow.cpp).
// createGlow(elemente) steuert 8 Kreise (<i>) wie die echten LEDs.
const N = 8;
const C = { idle: 0xffc27a, setup: 0x3a7bff, connect: 0x00d0a0, err: 0xff1a1a, ok: 0x35e07e, love: 0xff3f7f, laugh: 0xffd84a, miss: 0x4a7dff, joy: 0xffb547, nod: 0x7fe0a0 };
const DUR = { arrive: 1600, read: 900, love: 2600, laugh: 2600, joy: 2600, party: 2600, miss: 3200, wink: 900, nod: 1000, wake: 900, sleep: 3000, send: 4000, ok: 700, fail: 1400, reset: 1000 };
// Gefühl (wie auf der Website gewählt) -> Glowbar-Ereignis
export const MOOD_ANIM = { '': 'arrive', joy: 'joy', love: 'love', laugh: 'laugh', miss: 'miss', party: 'party', wink: 'wink' };

// Legende für Website und Anleitung
export const LEGEND = [
  { base: 'idle', t: 'Wach, nichts Neues', d: 'Ganz schwaches, langsames Atmen. Funki ist an.' },
  { base: 'unread', t: 'Neue Post', d: 'Atmet in der Farbe der Absender. Bei mehreren teilt sich die Leiste.' },
  { anim: 'arrive', t: 'Post kommt gerade an', d: 'Ein Licht läuft von rechts herein.' },
  { anim: 'read', t: 'Gelesen', d: 'Das Licht zieht sich zur Mitte zusammen.' },
  { anim: 'send', t: 'Reaktion wird gesendet', d: 'Füllt sich von links. Grün = angekommen, rot = klappt gerade nicht (wird nachgeholt).' },
  { hold: true, t: 'Taste lang halten', d: 'Füllt sich wie ein Balken. Voll = jetzt loslassen. Bei A+B rot: neues WLAN.' },
  { base: 'connect', t: 'Verbindet sich', d: 'Ein Licht wandert hin und her.' },
  { base: 'setup', t: 'Einrichtung offen', d: 'Blaues Atmen. Am Handy das WLAN „Funki-Setup“ wählen.' },
  { base: 'off', t: 'Schläft', d: 'Aus, wenn nichts Neues da ist.' },
];
export const ERRORS = [
  { code: 1, t: 'Kein WLAN', d: 'Router an? Neues WLAN-Passwort? Dann A+B 2 s halten und WLAN neu wählen.' },
  { code: 2, t: 'Server nicht erreichbar', d: 'Internet da? Meist erledigt sich das von selbst.' },
  { code: 3, t: 'Server-Zugang falsch', d: 'Funki-Code neu einfügen (fragt die Person, die die Familie eingerichtet hat).' },
  { code: 4, t: 'Funki-Code fehlt', d: 'A+B 2 s halten, mit „Funki-Setup“ verbinden und den Funki-Code einfügen.' },
  { code: 5, t: 'Speicher defekt', d: 'Stecker ziehen und wieder einstecken. Hilft das nicht: neu flashen.' },
];

const breathe = (t, p, lo, hi) => { const s = (1 - Math.cos(t * 6.2832 / p)) / 2; return lo + (hi - lo) * s * s; };
const bump = (x, w) => { x = Math.abs(x) / w; return x >= 1 ? 0 : (1 - x * x) ** 2; };
const hex = (c) => typeof c === 'string' ? parseInt(c.slice(1), 16) : c;

export function createGlow(leds) {
  let base = 'idle', cols = [C.idle], code = 0, anim = null, col = 0, t0 = 0, res = -1, hold = 0, holdCol = 0, raf = 0;
  const px = new Array(N).fill(0), pc = new Array(N).fill(0), spark = new Array(N).fill(0);
  const fill = (c, f) => { for (let i = 0; i < N; i++) { pc[i] = c; px[i] = f; } };

  function renderBase(t) {
    if (base === 'off') fill(0, 0);
    else if (base === 'idle') fill(C.idle, breathe(t, 7000, 0.05, 0.16));
    else if (base === 'setup') fill(C.setup, breathe(t, 3000, 0.08, 0.55));
    else if (base === 'connect') { let p = (t / 160) % (2 * N - 2); if (p >= N - 1) p = 2 * N - 2 - p; for (let i = 0; i < N; i++) { pc[i] = C.connect; px[i] = 0.04 + 0.5 * bump(i - p, 1.6); } }
    else if (base === 'unread') for (let i = 0; i < N; i++) { pc[i] = cols[Math.floor(i * cols.length / N)]; px[i] = breathe(t, 2800, 0.12, 1); }
    else if (base === 'error') { const f = breathe(t, 2400, 0.2, 1); for (let i = 0; i < N; i++) { pc[i] = C.err; px[i] = i < code ? f : 0; } }
  }
  function renderAnim(t) {
    const d = DUR[anim]; if (!anim || t >= d) return false;
    const u = t / d, mid = (N - 1) / 2;
    switch (anim) {
      case 'arrive': { const pos = (N + 1) - u * 1.6 * (N + 2); for (let i = 0; i < N; i++) { pc[i] = col; const tr = i >= pos && i < pos + 3 ? (1 - (i - pos) / 3) * 0.7 : 0; px[i] = Math.max(bump(i - pos, 1.2), tr); if (u > 0.62) px[i] = Math.max(px[i], breathe((u - 0.62) * 1000, 760, 0, 1)); } return true; }
      case 'read': { const h = (1 - u) * N / 2 + 0.3; for (let i = 0; i < N; i++) { pc[i] = col; px[i] = Math.abs(i - mid) < h ? 1 - u * u : 0; } return true; }
      case 'love': { const p = (t % 900) / 900; fill(C.love, 0.12 + 0.88 * Math.max(Math.exp(-p * 16), p > 0.22 ? Math.exp(-(p - 0.22) * 13) * 0.8 : 0)); return true; }
      case 'laugh': { const l = Math.floor(t / 180) % 2 === 1; for (let i = 0; i < N; i++) { pc[i] = C.laugh; px[i] = ((i < N / 2) === l) ? 1 : 0.15; } return true; }
      case 'miss': { for (let i = 0; i < N; i++) { const e = Math.abs(i - mid) / mid; pc[i] = C.miss; px[i] = u < 0.6 ? 0.1 + 0.7 * bump(e - (1 - u / 0.6), 0.45) : 0; } if (u >= 0.6) px[N / 2] = (1 - (u - 0.6) / 0.4) * 0.8; return true; }
      case 'wink': { fill(0, 0); const f = bump(u - 0.5, 0.35); pc[N - 1] = pc[N - 2] = C.joy; px[N - 1] = f; px[N - 2] = f * 0.5; return true; }
      case 'joy': for (let i = 0; i < N; i++) { pc[i] = C.joy; px[i] = 0.1 + 0.9 * spark[i]; } return true;
      case 'party': for (let i = 0; i < N; i++) { pc[i] = 'hsl(' + ((t * 0.25 + i * 45) % 360) + ' 95% 55%)'; px[i] = 1; } return true;
      case 'nod': fill(C.nod, 0.1 + 0.7 * (bump(u - 0.25, 0.2) + bump(u - 0.7, 0.2))); return true;
      case 'wake': { const r = u * (mid + 1.5); for (let i = 0; i < N; i++) { pc[i] = C.idle; px[i] = Math.abs(i - mid) <= r ? 0.6 * (1 - u) + 0.1 : 0; } return true; }
      case 'sleep': fill(C.idle, 0.35 * (1 - u) ** 2); return true;
      case 'send': { const f = Math.min(1, t / 900) * N; for (let i = 0; i < N; i++) { pc[i] = col; px[i] = Math.max(0, Math.min(1, f - i)); }
        if (f >= N) { if (res >= 0) { play(res ? 'ok' : 'fail'); return renderAnim(0); } fill(col, breathe(t, 600, 0.5, 1)); } return true; }
      case 'ok': fill(C.ok, 1 - u); return true;
      case 'fail': fill(C.err, Math.floor(t / 230) % 2 ? 0.05 : 0.9); return true;
      case 'reset': fill(C.err, Math.floor(t / 120) % 2 ? 0.1 : 1); return true;
    }
    return false;
  }
  function play(a, c) { anim = a; col = hex(c ?? C.joy); t0 = performance.now(); if (a === 'send') res = -1; }
  function frame() {
    const now = performance.now();
    for (let i = 0; i < N; i++) { spark[i] *= 0.88; if (Math.random() < 0.06) spark[i] = 0.5 + Math.random() * 0.5; }
    if (anim && !renderAnim(now - t0)) { if (anim === 'send') { play('fail'); renderAnim(0); } else { anim = null; renderBase(now); } }
    else if (!anim) renderBase(now);
    if (hold > 0) { const f = hold * N; for (let i = 0; i < N; i++) { pc[i] = holdCol; px[i] = 0.08 + 0.92 * Math.max(0, Math.min(1, f - i)); } }
    leds.forEach((el, i) => {
      const f = Math.max(0, Math.min(1, px[i])), c = pc[i];
      if (typeof c === 'string') { el.style.background = c; el.style.boxShadow = '0 0 10px ' + c; el.style.opacity = 1; return; }
      const r = c >> 16 & 255, g = c >> 8 & 255, b = c & 255, k = Math.min(1, f * 1.15);
      el.style.opacity = 1;
      el.style.background = `rgb(${58 + (r - 58) * k | 0},${68 + (g - 68) * k | 0},${64 + (b - 64) * k | 0})`;
      el.style.boxShadow = f > 0.25 ? `0 0 ${12 * f}px rgba(${r},${g},${b},${f})` : 'none';
    });
    raf = requestAnimationFrame(frame);
  }
  return {
    start() { if (!raf) frame(); },
    stop() { cancelAnimationFrame(raf); raf = 0; },
    setBase(b, c = [], k = 0) { base = b; cols = c.length ? c.map(hex) : [C.idle]; code = k; },
    play, sendResult(ok) { if (anim === 'send') res = ok ? 1 : 0; },
    hold(p, c = C.joy) { hold = p; holdCol = hex(c); },
    busy: () => !!anim,
  };
}
