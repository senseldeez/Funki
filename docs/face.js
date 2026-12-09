// Funkis Gesicht ("Pixel"-Look) für die Website – gleiche Formen und Animationen wie auf dem Gerät.
// createFace(canvas) zeichnet in 240×240 mit 16 Farben.
export const MOODS = {
  '': 'Keins', joy: 'Freude', love: 'Liebe', laugh: 'Lachen', miss: 'Vermissen', party: 'Party', wink: 'Zwinkern'
};

export function createFace(canvas, opts = {}) {
  const W = 240, buf = new Uint8Array(W * W);
  const PAL = ['#0e1424', '#1c2335', '#ffb547', '#ffe3b3', '#ff6b8b', '#ff4f7b', '#ffa3bb', '#4a1f1a', '#ff7f73', '#7cc8ff', '#ffd84a', '#c9d2ff', '#8a6230', '#3b3232', '#ffffff', '#000000']
    .map((h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));
  const work = document.createElement('canvas');
  work.width = work.height = W;
  const wx = work.getContext('2d'), img = wx.createImageData(W, W);
  const out = canvas.getContext('2d');

  function vspan(x, y0, y1, c) { x |= 0; if (x < 0 || x >= W) return; const a = Math.max(0, Math.round(y0)), b = Math.min(W, Math.round(y1)); for (let y = a; y < b; y++) buf[y * W + x] = c; }
  function circle(cx, cy, r, c) { if (r <= 0) return; for (let x = Math.floor(cx - r); x <= cx + r; x++) { const d = x + 0.5 - cx; if (Math.abs(d) > r) continue; const h = Math.sqrt(r * r - d * d); vspan(x, cy - h, cy + h, c); } }
  function tri(ax, ay, bx, by, cx, cy, c) {
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx))), y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(W - 1, Math.ceil(Math.max(ay, by, cy)));
    const ar = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); if (!ar) return; const s = ar > 0 ? 1 : -1;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5;
      const e0 = ((bx - ax) * (py - ay) - (by - ay) * (px - ax)) * s, e1 = ((cx - bx) * (py - by) - (cy - by) * (px - bx)) * s, e2 = ((ax - cx) * (py - cy) - (ay - cy) * (px - cx)) * s;
      if (e0 >= 0 && e1 >= 0 && e2 >= 0) buf[y * W + x] = c;
    }
  }
  function line(x0, y0, x1, y1, w, c) { const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1, nx = -dy / l * w / 2, ny = dx / l * w / 2; tri(x0 + nx, y0 + ny, x1 + nx, y1 + ny, x1 - nx, y1 - ny, c); tri(x0 + nx, y0 + ny, x1 - nx, y1 - ny, x0 - nx, y0 - ny, c); circle(x0, y0, w / 2, c); circle(x1, y1, w / 2, c); }
  function arc(cx, cy, r0, r1, a0, a1, c) { for (let y = Math.floor(cy - r1); y <= cy + r1; y++) for (let x = Math.floor(cx - r1); x <= cx + r1; x++) { if (x < 0 || y < 0 || x >= W || y >= W) continue; const dx = x + 0.5 - cx, dy = y + 0.5 - cy, d = Math.hypot(dx, dy); if (d < r0 || d > r1) continue; const a = Math.atan2(dy, dx); if (a >= a0 && a <= a1) buf[y * W + x] = c; } }
  function heart(cx, cy, s, c, hl) { if (s < 1) return; circle(cx - s * 0.47, cy - s * 0.18, s * 0.52, c); circle(cx + s * 0.47, cy - s * 0.18, s * 0.52, c); tri(cx - s * 0.97, cy - s * 0.02, cx + s * 0.97, cy - s * 0.02, cx, cy + s * 0.95, c); if (hl) circle(cx - s * 0.5, cy - s * 0.35, s * 0.16, hl); }
  function star(cx, cy, s, c) { if (s < 1) return; const t = s * 0.22; tri(cx - s, cy, cx, cy - t, cx, cy + t, c); tri(cx + s, cy, cx, cy - t, cx, cy + t, c); tri(cx, cy - s, cx - t, cy, cx + t, cy, c); tri(cx, cy + s, cx - t, cy, cx + t, cy, c); }
  function drop(cx, cy, s, c) { circle(cx, cy, s, c); tri(cx - s * 0.92, cy - s * 0.35, cx + s * 0.92, cy - s * 0.35, cx, cy - s * 2.1, c); }
  function zed(cx, cy, s, c) { const w = Math.max(2, s * 0.2); line(cx - s / 2, cy - s / 2, cx + s / 2, cy - s / 2, w, c); line(cx + s / 2, cy - s / 2, cx - s / 2, cy + s / 2, w, c); line(cx - s / 2, cy + s / 2, cx + s / 2, cy + s / 2, w, c); }
  function eye(cx, cy, w, h, cb, ct, sad, side) {
    if (w < 2 || h < 1) return; const rr = Math.min(w * 0.42, w / 2, h / 2), x0 = cx - w / 2;
    const rxB = w * 0.8, ryB = h * 0.75, cyB = cy + h / 2 - cb * h * 0.78 + ryB, rxT = w * 0.8, ryT = h * 0.8, cyT = cy - h / 2 + ct * h * 0.82 - ryT;
    for (let x = Math.floor(x0); x < cx + w / 2; x++) {
      const px = x + 0.5; if (px < x0 || px > cx + w / 2) continue; const e = Math.min(px - x0, cx + w / 2 - px); let ins = 0; if (e < rr) { const k = rr - e; ins = rr - Math.sqrt(Math.max(0, rr * rr - k * k)); }
      let top = cy - h / 2 + ins, bot = cy + h / 2 - ins; const u = px - cx;
      if (cb > 0 && Math.abs(u) < rxB) bot = Math.min(bot, cyB - ryB * Math.sqrt(1 - (u / rxB) ** 2));
      if (ct > 0 && Math.abs(u) < rxT) top = Math.max(top, cyT + ryT * Math.sqrt(1 - (u / rxT) ** 2));
      if (sad > 0) { const o = side < 0 ? (cx + w / 2 - px) / w : (px - x0) / w; top = Math.max(top, cy - h / 2 + sad * h * 0.55 * o); }
      if (bot > top) { vspan(x, top, bot, 2); if (h > 36 && cb < 0.15 && ct < 0.15) { const gx = cx + w * 0.18, gw = w * 0.2; if (Math.abs(px - gx) < gw / 2) vspan(x, Math.max(top + 3, cy - h * 0.36), Math.min(bot, cy - h * 0.36 + h * 0.15), 3); } }
    }
  }
  function mouth(cx, cy, mw, top, bot, t) {
    if (mw < 1) return;
    for (let x = Math.floor(cx - mw); x <= cx + mw; x++) {
      const u = (x + 0.5 - cx) / mw; if (Math.abs(u) > 1) continue; const f = 1 - u * u, y0 = cy + top * f, y1 = cy + bot * f + t; vspan(x, y0, y1, 2);
      if (y1 - y0 > t + 6) { const i0 = y0 + 3, i1 = y1 - 3; vspan(x, i0, i1, 7); const tw = mw * 0.5, tu = (x + 0.5 - cx) / tw; if (Math.abs(tu) < 1) { const th = (i1 - i0) * 0.42 * Math.sqrt(1 - tu * tu); vspan(x, Math.max(i0, i1 - th), i1, 8); } }
    }
    circle(cx - mw, cy + t / 2, t / 2, 2); circle(cx + mw, cy + t / 2, t / 2, 2);
  }

  const PRE = { soft: [90, 1], snap: [520, 0.95], pop: [360, 0.42], slow: [26, 1], sacc: [700, 1] };
  const BASE = { lx: 0, ly: 0, bob: 0, sq: 0, ew: 45, lh: 63, rh: 63, sp: 52, lcb: 0, rcb: 0, lct: 0, rct: 0, sad: 0, es: 1, hs: 0, cs: 0, mw: 16, mtop: 7, mbot: 7, mt: 6, blush: 1, bright: 1, sig: 0.35, shake: 0 };
  const S = {}; for (const k in BASE) S[k] = { v: BASE[k], vel: 0, tgt: BASE[k], k: 90, z: 1 };
  const set = (o, p) => { const [k, z] = PRE[p]; for (const n in o) { const s = S[n]; s.tgt = o[n]; s.k = k; s.z = z; } };
  const v = (n) => S[n].v;
  let P = [];
  const emit = (type, n) => { for (let i = 0; i < n && P.length < 24; i++) { const s = i % 2 ? 1 : -1;
    if (type === 'heart') P.push({ type, x: 120 + s * (60 + Math.random() * 30), y: 70 + Math.random() * 20, vx: 0, vy: -22, age: -i * 0.25, life: 1.8, ph: Math.random() * 6 });
    if (type === 'joy') P.push({ type, x: 120 + s * 86, y: 96, vx: s * 60, vy: -70, age: 0, life: 0.9 });
    if (type === 'tear') P.push({ type, x: 182, y: 138, vx: 0, vy: 10, age: 0, life: 2.4 });
    if (type === 'sheart') P.push({ type, x: 186, y: 56, vx: 0, vy: -6, age: 0, life: 2.2, ph: 0 });
    if (type === 'wspark') P.push({ type: 'spark', x: 186, y: 70, vx: 8, vy: -14, age: 0, life: 0.9 });
    if (type === 'z') P.push({ type, x: 178, y: 66, vx: 10, vy: -16, age: 0, life: 2.6 }); } };
  const burst = (n) => { for (let i = 0; i < n && P.length < 24; i++) { const a = -Math.PI * (0.1 + 0.8 * i / (n - 1)); P.push({ type: 'spark', x: 120 + Math.cos(a) * 92, y: 100 + Math.sin(a) * 70, vx: Math.cos(a) * 25, vy: Math.sin(a) * 25, age: -i * 0.05, life: 1.1 }); } };
  let bl = -1;
  const blink = () => { bl = 0; };
  const C = {
    post: { dur: 2300, k: [[0, { lh: 78, rh: 78, ew: 50, mw: 7, mtop: -7, mbot: 7, mt: 4, bob: -6, sig: 1 }, 'pop'], [380, { bob: -20, sq: -0.14 }, 'snap'], [560, { bob: 0, sq: 0.2 }, 'pop'], [600, { lcb: 0.62, rcb: 0.62, lh: 63, rh: 63, ew: 48, mw: 21, mtop: 2, mbot: 21, mt: 6, blush: 1.7 }, 'pop', () => burst(5)], [760, { sq: 0 }, 'pop'], [1150, { bob: -11 }, 'snap'], [1330, { bob: 0, sq: 0.12 }, 'pop'], [1450, { sq: 0 }, 'pop']] },
    joy: { dur: 1800, k: [[0, { lcb: 0.62, rcb: 0.62, mw: 21, mtop: 2, mbot: 21, mt: 6, blush: 1.7 }, 'pop', () => burst(5)], [300, { bob: -11 }, 'snap'], [480, { bob: 0, sq: 0.12 }, 'pop'], [600, { sq: 0 }, 'pop']] },
    love: { dur: 2800, k: [[0, { es: 0 }, 'snap'], [130, { hs: 1, blush: 1.9, mw: 17, mtop: 7, mbot: 12, mt: 6, ly: -2 }, 'pop', () => emit('heart', 3)], [700, { hs: 1.2 }, 'snap'], [830, { hs: 1 }, 'pop'], [1350, { hs: 1.2 }, 'snap', () => emit('heart', 2)], [1480, { hs: 1 }, 'pop'], [2250, { hs: 0 }, 'snap'], [2400, { es: 1 }, 'pop']] },
    laugh: { dur: 2300, k: [[0, { es: 0 }, 'snap'], [120, { cs: 1, mw: 25, mtop: 0, mbot: 27, mt: 6, blush: 1.7, shake: 1 }, 'pop', () => emit('joy', 2)], [900, {}, 'pop', () => emit('joy', 2)], [1750, { cs: 0, shake: 0 }, 'snap'], [1900, { es: 1 }, 'pop']] },
    miss: { dur: 3600, k: [[0, { lh: 72, rh: 72, ew: 50, sad: 0.72, ly: 7, mw: 11, mtop: -5, mbot: -5, mt: 5, blush: 0.5 }, 'slow'], [700, {}, 'slow', () => emit('tear', 1)], [1300, {}, 'slow', () => emit('sheart', 1)], [1600, { lx: -10 }, 'slow'], [2400, { lx: 7 }, 'slow']] },
    party: { dur: 2600, k: [[0, { lcb: 0.62, rcb: 0.62, mw: 23, mtop: 1, mbot: 24, mt: 6, blush: 1.8, bob: -14, sig: 1 }, 'pop', () => burst(5)], [250, { bob: 0, sq: 0.15 }, 'pop'], [400, { sq: 0, bob: -14 }, 'snap'], [650, { bob: 0, sq: 0.15 }, 'pop', () => burst(5)], [800, { sq: 0, bob: -14, lx: -9 }, 'snap'], [1050, { bob: 0, sq: 0.15 }, 'pop'], [1200, { sq: 0, lx: 9 }, 'pop', () => burst(5)], [1700, { lx: 0 }, 'soft']] },
    wink: { dur: 1300, k: [[0, { rcb: 0.8, rh: 52, mw: 18, mtop: 5, mbot: 12, lx: 5, blush: 1.4 }, 'pop', () => emit('wspark', 1)]] },
    nod: { dur: 1500, k: [[0, { lcb: 0.55, rcb: 0.55, mw: 18, mtop: 5, mbot: 12 }, 'pop'], [150, { ly: 10, bob: 5 }, 'snap'], [380, { ly: 0, bob: 0 }, 'snap'], [600, { ly: 10, bob: 5 }, 'snap'], [830, { ly: 0, bob: 0 }, 'snap']] },
    sleep: { dur: 0, stay: 1, k: [[0, { lh: 52, rh: 52, ly: 4, mw: 10, mtop: 4, mbot: 4, mt: 5 }, 'slow'], [1100, { lct: 0.6, rct: 0.6 }, 'slow'], [2100, { lct: 0.86, rct: 0.86, lh: 30, rh: 30, mw: 6, mtop: -4, mbot: 4, mt: 3, bright: 0.5, sig: 0.08, blush: 0 }, 'slow']] },
    wake: { dur: 2300, k: [[0, { bright: 1, sig: 0.35, lct: 0.45, rct: 0.45, lh: 56, rh: 56 }, 'soft'], [350, { lct: 0, rct: 0, lh: 70, rh: 70, mw: 14, mtop: -5, mbot: 6, mt: 4 }, 'pop'], [650, {}, 'snap', blink], [900, {}, 'snap', blink], [1150, { lx: -13 }, 'sacc'], [1550, { lx: 13 }, 'sacc'], [1950, BASE, 'soft']] },
  };
  let clip = null, ct0 = 0, ki = 0, sleeping = false, T = 0, onEnd = null;
  function play(id, cb) {
    if (!id) id = 'post';
    clip = C[id] || C.post; ct0 = T; ki = 0; onEnd = cb || null;
    if (id === 'wake') P = P.filter((p) => p.type !== 'z');
    sleeping = id === 'sleep';
    const b = Object.assign({}, BASE); for (const k of ['es', 'hs', 'cs', 'bright']) delete b[k]; set(b, 'snap');
  }
  let nb = 1.5, nl = 2.5, zt = 0;
  function idle(dt) {
    if (sleeping) { zt += dt; if (zt > 1.5 && T - ct0 > 2.2) { zt = 0; emit('z', 1); } return; }
    nb -= dt; nl -= dt;
    if (nb <= 0) { blink(); nb = 2 + Math.random() * 3.5; }
    if (nl <= 0 && !clip) { set({ lx: (Math.random() * 2 - 1) * 14, ly: (Math.random() * 2 - 1) * 7 }, 'sacc'); nl = 1.4 + Math.random() * 2.6; }
  }
  function scene() {
    for (let y = 0; y < W; y++) buf.fill(y % 8 === 0 ? 1 : 0, y * W, y * W + W);
    const sh = v('shake') * Math.sin(T * 70) * 2.5, breathe = sleeping ? Math.sin(T * 1.3) * 1.6 : Math.sin(T * 3.9) * 1.1;
    const by = v('bob') + sh + breathe, sq = v('sq'), lx = v('lx'), ly = v('ly');
    let lid = 0; if (bl >= 0) { const b = bl / 0.15; lid = b < 0.5 ? b * 2 : Math.max(0, 2 - b * 2); }
    const sg = v('sig'); circle(120, 34, 3.5, sg > 0.2 ? 2 : 13);
    for (let i = 1; i <= 3; i++) { let c = sg > 0.2 ? 12 : 13; if (sg > 0.7 && Math.floor(T * 9) % 4 >= i) c = 2; arc(120, 40, i * 7 - 1.5, i * 7 + 1.5, -Math.PI * 0.78, -Math.PI * 0.22, c); }
    const bs = Math.round(5 * Math.min(1.6, v('blush')) * (sleeping ? 0 : 1));
    if (bs >= 2) for (const sd of [-1, 1]) { const cx = 120 + sd * 70 + lx * 0.6, cy = 146 + ly * 0.7 + by; for (const o of [-1, 1]) for (let x = 0; x < bs; x++) vspan(cx + o * (bs / 2 + 1) - bs / 2 + x, cy - bs / 2, cy + bs / 2, 4); }
    const es = Math.max(0, v('es')), ew = v('ew') * (1 + sq * 0.6) * es;
    for (const sd of [-1, 1]) {
      const cx = 120 + sd * v('sp') + lx, cy = 104 + ly + by, h = (sd < 0 ? v('lh') : v('rh')) * (1 - sq) * es * (1 - lid * 0.9);
      eye(cx, cy + lid * 6, ew, h, sd < 0 ? v('lcb') : v('rcb'), sd < 0 ? v('lct') : v('rct'), v('sad'), sd);
      const hs = v('hs'); if (hs > 0.04) heart(cx, cy, 30 * hs, 5, 6);
      const cs = v('cs'); if (cs > 0.04) { const s = 46 * cs, d = sd < 0 ? 1 : -1; line(cx - d * s * 0.42, cy - s * 0.48, cx + d * s * 0.38, cy, 10 * cs, 2); line(cx + d * s * 0.38, cy, cx - d * s * 0.42, cy + s * 0.48, 10 * cs, 2); }
    }
    mouth(120 + lx * 0.6, 170 + ly * 0.7 + by, v('mw'), v('mtop'), v('mbot'), Math.max(2, v('mt')));
    for (const p of P) {
      if (p.age < 0) continue; const q = p.age / p.life, pop = Math.min(1, p.age * 6), fade = q > 0.75 ? 1 - (q - 0.75) / 0.25 : 1;
      if (p.type === 'spark') star(p.x, p.y, 11 * pop * fade, 10);
      if (p.type === 'heart') heart(p.x + Math.sin(p.age * 4 + p.ph) * 5, p.y, 8 * pop * fade, 5, 6);
      if (p.type === 'sheart') heart(p.x, p.y, (7 + Math.sin(p.age * 3)) * pop * fade, 6);
      if (p.type === 'joy') drop(p.x, p.y, 4 * fade, 9);
      if (p.type === 'tear') drop(p.x, p.y, 5 * pop * fade, 9);
      if (p.type === 'z') zed(p.x, p.y, (10 + q * 10) * pop * fade, 11);
    }
  }
  function blit() {
    const b = v('bright'), d = img.data;
    for (let i = 0; i < W * W; i++) { const c = PAL[buf[i]]; d[i * 4] = c[0] * b; d[i * 4 + 1] = c[1] * b; d[i * 4 + 2] = c[2] * b; d[i * 4 + 3] = 255; }
    wx.putImageData(img, 0, 0);
    out.imageSmoothingEnabled = canvas.width < W;
    out.drawImage(work, 0, 0, canvas.width, canvas.height);
  }
  let last = performance.now(), raf = 0, running = false;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now; T += dt;
    if (clip) {
      const t = (T - ct0) * 1000;
      while (ki < clip.k.length && clip.k[ki][0] <= t) { const k = clip.k[ki]; set(k[1], k[2]); if (k[3]) k[3](); ki++; }
      if (!clip.stay && t >= clip.dur) { clip = null; set(BASE, 'soft'); const cb = onEnd; onEnd = null; if (cb) cb(); }
    }
    if (bl >= 0) { bl += dt; if (bl > 0.15) bl = -1; }
    if (!opts.still) idle(dt);
    for (let i = 0; i < 4; i++) for (const k in S) { const s = S[k], h = dt / 4, f = s.k * (s.tgt - s.v) - 2 * s.z * Math.sqrt(s.k) * s.vel; s.vel += f * h; s.v += s.vel * h; }
    for (const p of P) { p.age += dt; if (p.age < 0) continue; p.x += p.vx * dt; p.y += p.vy * dt; if (p.type === 'joy') p.vy += 260 * dt; }
    P = P.filter((p) => p.age < p.life);
    scene(); blit();
    if (running) raf = requestAnimationFrame(frame);
  }
  function start() { if (running) return; running = true; last = performance.now(); if (reduce && !clip) { frame(last); running = false; return; } raf = requestAnimationFrame(frame); }
  function stop() { running = false; cancelAnimationFrame(raf); }
  return { play: (id, cb) => { play(id, cb); start(); }, start, stop, setSignal: (s) => { BASE.sig = s; set({ sig: s }, 'soft'); } };
}
