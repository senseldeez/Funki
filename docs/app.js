// Funki – Sende-Website (statisch, läuft auf GitHub Pages)
// Spricht über MQTT (WebSocket + TLS) mit dem Broker, genau wie die Geräte.
// Im Repo stehen keine Namen und keine Zugangsdaten: Jede Person trägt Server, eigenen Namen und
// die Adressen der Funkis auf ihrer eigenen Seite ein. Das bleibt nur in diesem Browser (localStorage).
//
// Topics (P = Familien-Kennung, <dev> = Funki-Adresse, z. B. "kueche"):
//   P/inbox/<dev>/<id>  retained: Kopfzeile (JSON) + "\n" + JPEG 240×240  -> Funki holt sie ab und löscht sie
//   P/log/<dev>/<id>    retained: Eintrag für den Verlauf (mit Mini-Vorschau)
//   P/evt/<dev>/<id>    retained, von Funki: angekommen / angesehen / gelesen / Reaktion
//   P/status/<dev>      retained, von Funki: online, ungelesen, Empfang ...
import CFG from './config.js';
import { createFace, MOODS } from './face.js';
import { encryptSecret, decryptSecret } from './crypto.js';
import { createGlow, MOOD_ANIM, LEGEND, ERRORS } from './glow.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MAX_JPEG = 24000;
const COLORS = ['#35c27e', '#ff5fa2', '#4a9dff', '#ffb020', '#9b7bff', '#ff6b4a', '#1fc7c7', '#c45ad8'];

// Gleiche Regel wie in der Firmware: "Küche oben" -> "kueche-oben"
export function devId(name) {
  return String(name).toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

// ---------- Einstellungen (nur in diesem Browser) ----------
const KEY = 'funki.settings';
const blank = () => ({ server: { url: '', user: '', pass: '' }, prefix: '', me: { name: '', color: COLORS[0], funki: '' }, contacts: [] });
let SET = (() => { try { return Object.assign(blank(), JSON.parse(localStorage.getItem(KEY) || 'null') || {}); } catch { return blank(); } })();
const saveSet = () => localStorage.setItem(KEY, JSON.stringify(SET));
const ready = () => SET.server.url && SET.prefix && SET.me.name;
let P = SET.prefix;
const contactById = (id) => SET.contacts.find((c) => c.id === id);
const myColor = () => SET.me.color || COLORS[0];
const randKey = () => 'funki-' + Array.from(crypto.getRandomValues(new Uint8Array(5)), (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 8);

// ---------- Kleinkram ----------
let toastT = 0;
function toast(msg, ms = 2600) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), ms); }
function pressGroup(el, attr, val) { for (const b of el.querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset[attr] === val); }
const fmtTime = (ts) => {
  if (!ts) return '';
  const d = new Date(ts * 1000), now = new Date();
  const same = d.toDateString() === now.toDateString();
  return same ? d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }) : d.toLocaleString('de-DE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};
const ago = (ts) => {
  if (!ts) return '';
  const s = Date.now() / 1000 - ts;
  if (s < 90) return 'gerade eben';
  if (s < 3600) return `vor ${Math.round(s / 60)} Min.`;
  if (s < 86400) return `vor ${Math.round(s / 3600)} Std.`;
  return fmtTime(ts);
};

// ---------- Logo-Funki ----------
const logo = createFace($('#logo'));
logo.start();

// ---------- Ansichten ----------
function showView(id) {
  for (const v of document.querySelectorAll('.view')) v.hidden = v.id !== id;
  const inApp = ['vSend', 'vHist', 'vDevs'].includes(id);
  $('#nav').hidden = !inApp;
  $('#meWrap').hidden = !inApp;
  pressGroup($('#nav'), 'v', id);
  if (id === 'vHist') { seenHist = Date.now() / 1000; renderHist(); }
  if (id === 'vDevs') renderDevs();
  if (id === 'vSetup') fillSetup();
  window.scrollTo(0, 0);
}
$('#nav').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) showView(b.dataset.v); });
$('#meWrap').addEventListener('click', () => showView('vSetup'));

function boot() {
  const m = location.hash.match(/#import=([^&]+)/);
  if (m) return askImport(decodeURIComponent(m[1]));
  if (!ready()) return showView('vSetup');
  start();
}
function start() {
  P = SET.prefix;
  $('#meName').textContent = SET.me.name;
  $('#meDot').style.background = myColor();
  if (client) { client.end(true); client = null; logs.clear(); evts.clear(); status.clear(); }
  connect();
  initComposer();
  renderTo();
  showView(SET.contacts.length ? 'vSend' : 'vSetup');
}

// ---------- Einrichtung ----------
let draftContacts = [];
function fillSetup() {
  $('#sUrl').value = SET.server.url; $('#sUser').value = SET.server.user; $('#sPass').value = SET.server.pass;
  $('#sPrefix').value = SET.prefix || randKey();
  $('#sName').value = SET.me.name;
  $('#sFunki').value = SET.me.funki || '';
  swatches($('#sColor'), COLORS, (v) => v === myColor(), 'c', 'Meine Farbe');
  $('#sColor').dataset.v = myColor();
  draftContacts = SET.contacts.map((c) => ({ ...c }));
  renderContacts();
  $('#setupErr').textContent = '';
  $('#cancelSetup').hidden = !ready();
}
function renderContacts() {
  $('#contacts').innerHTML = draftContacts.length ? draftContacts.map((c, i) => `<li class="dv"><span class="dot" style="background:${esc(c.color)}"></span><div><b>${esc(c.name)}</b><div class="meta">Adresse: ${esc(c.id)}</div></div><button class="del" type="button" data-rm="${i}">entfernen</button></li>`).join('') : '<li class="note">Noch kein Funki eingetragen.</li>';
}
$('#sColor').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; $('#sColor').dataset.v = b.dataset.c; pressGroup($('#sColor'), 'c', b.dataset.c); });
$('#contacts').addEventListener('click', (e) => { const b = e.target.closest('[data-rm]'); if (!b) return; draftContacts.splice(+b.dataset.rm, 1); renderContacts(); });
$('#addContact').addEventListener('click', () => {
  const name = $('#cName').value.trim(), id = devId($('#cId').value || name);
  if (!name || !id) { toast('Name und Adresse des Funki eintragen.'); return; }
  if (draftContacts.some((c) => c.id === id)) { toast('Diese Adresse ist schon eingetragen.'); return; }
  draftContacts.push({ name, id, color: COLORS[draftContacts.length % COLORS.length] });
  $('#cName').value = ''; $('#cId').value = ''; renderContacts(); $('#cName').focus();
});
$('#useTest').addEventListener('click', () => { $('#sUrl').value = CFG.testBroker; $('#sUser').value = ''; $('#sPass').value = ''; toast('Testserver eingetragen. Dort kann jeder mitlesen, nur zum Ausprobieren.', 4000); });
$('#reroll').addEventListener('click', () => { $('#sPrefix').value = randKey(); });
$('#cancelSetup').addEventListener('click', () => showView('vSend'));
$('#forget').addEventListener('click', () => {
  localStorage.removeItem(KEY); localStorage.removeItem('funki.seenHist');
  if (client) { client.end(true); client = null; }
  location.replace(location.pathname);
});

function testConnection(server) {
  return new Promise((res) => {
    const c = mqtt.connect(server.url, { username: server.user || undefined, password: server.pass || undefined, reconnectPeriod: 0, connectTimeout: 10000 });
    const done = (ok, why) => { c.end(true); res({ ok, why }); };
    c.on('connect', () => done(true));
    c.on('error', (e) => done(false, e.message));
    c.on('close', () => done(false, 'keine Verbindung'));
  });
}
$('#setupForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const server = { url: $('#sUrl').value.trim(), user: $('#sUser').value.trim(), pass: $('#sPass').value };
  const prefix = $('#sPrefix').value.trim().replace(/[#+\/\s]/g, '');
  const name = $('#sName').value.trim();
  if (!/^wss?:\/\//.test(server.url)) { $('#setupErr').textContent = 'Die Server-Adresse beginnt mit wss://'; return; }
  if (!prefix) { $('#setupErr').textContent = 'Bitte eine Familien-Kennung eintragen.'; return; }
  if (!name) { $('#setupErr').textContent = 'Wie heißt du?'; return; }
  $('#setupErr').textContent = 'Teste die Verbindung …';
  const t = await testConnection(server);
  if (!t.ok) { $('#setupErr').textContent = 'Der Server antwortet nicht oder lehnt die Zugangsdaten ab (' + (t.why || '') + ').'; return; }
  SET = { server, prefix, me: { name, color: $('#sColor').dataset.v || COLORS[0], funki: devId($('#sFunki').value) }, contacts: draftContacts };
  saveSet();
  $('#setupErr').textContent = '';
  toast('Gespeichert.');
  start();
});

// ---------- Einrichtung teilen (verschlüsselter Link) ----------
$('#shareBtn').addEventListener('click', async () => {
  const pw = $('#sharePw').value;
  if (pw.length < 8) { toast('Bitte ein Passwort mit mindestens 8 Zeichen wählen.'); return; }
  if (!ready()) { toast('Erst die Einrichtung speichern.'); return; }
  const box = await encryptSecret({ server: SET.server, prefix: SET.prefix, contacts: SET.contacts }, pw);
  const link = location.origin + location.pathname + '#import=' + encodeURIComponent(btoa(JSON.stringify(box)));
  $('#shareOut').value = link; $('#shareOut').hidden = false; $('#shareOut').select();
  try { await navigator.clipboard.writeText(link); toast('Link kopiert. Das Passwort sagst du getrennt dazu.', 4000); } catch { toast('Link markiert, bitte kopieren.'); }
});
let hello = null;
function askImport(code) {
  showView('vImport');
  if (!hello) { hello = createFace($('#hello')); hello.start(); }
  $('#importForm').onsubmit = async (e) => {
    e.preventDefault();
    try {
      const data = await decryptSecret(JSON.parse(atob(code)), $('#importPw').value);
      SET.server = data.server; SET.prefix = data.prefix;
      for (const c of data.contacts || []) if (!contactById(c.id)) SET.contacts.push(c);
      saveSet();
      history.replaceState(null, '', location.pathname);
      toast('Übernommen. Jetzt noch deinen Namen eintragen.', 4000);
      showView('vSetup');
    } catch { $('#importErr').textContent = 'Das Passwort passt nicht zu diesem Link.'; }
  };
  $('#importSkip').onclick = () => { history.replaceState(null, '', location.pathname); boot(); };
}

// ---------- MQTT ----------
let client = null;
const logs = new Map();     // key "<dev>/<id>" -> Eintrag
const evts = new Map();     // key "<dev>/<id>" -> {st, t, re}
const status = new Map();   // dev -> {on, ...}
let seenHist = Number(localStorage.getItem('funki.seenHist') || 0);

function setConn(s, text) { const c = $('#conn'); c.dataset.s = s; c.textContent = text; logo.setSignal(s === 'on' ? 0.35 : 0.1); }

function connect() {
  if (client) return;
  setConn('wait', 'verbinde …');
  client = mqtt.connect(SET.server.url, {
    username: SET.server.user || undefined, password: SET.server.pass || undefined,
    clientId: 'web-' + (devId(SET.me.name) || 'x') + '-' + Math.random().toString(16).slice(2, 8),
    clean: true, reconnectPeriod: 3000, connectTimeout: 15000, protocolVersion: 4,
  });
  client.on('connect', () => {
    setConn('on', 'verbunden');
    client.subscribe([`${P}/log/+/+`, `${P}/evt/+/+`, `${P}/status/+`], { qos: 1 });
  });
  client.on('reconnect', () => setConn('wait', 'verbinde …'));
  client.on('close', () => setConn('off', 'offline'));
  client.on('error', (e) => { console.warn('MQTT', e); if (/auth|Not authorized/i.test(e.message)) toast('Der Server lehnt die Zugangsdaten ab.'); });
  client.on('message', (topic, payload) => {
    const rest = topic.slice(P.length + 1).split('/');
    const [k, dev, id] = rest;
    const empty = payload.length === 0;
    let data = null;
    if (!empty) { try { data = JSON.parse(new TextDecoder().decode(payload)); } catch { return; } }
    if (k === 'log') { empty ? logs.delete(dev + '/' + id) : logs.set(dev + '/' + id, { ...data, dev, id }); schedule(); }
    else if (k === 'evt') { empty ? evts.delete(dev + '/' + id) : evts.set(dev + '/' + id, data); schedule(); }
    else if (k === 'status') { if (!empty) status.set(dev, data); schedule(); }
  });
}
let rt = 0;
function schedule() { cancelAnimationFrame(rt); rt = requestAnimationFrame(() => { renderHist(); renderDevs(); renderTo(); }); }
const publish = (topic, payload, opts) => new Promise((res, rej) => client.publish(topic, payload, opts, (err) => (err ? rej(err) : res())));

// ---------- Verfassen ----------
const W = 240;
const FONTS = [
  { id: 'round', n: 'Rund', f: (s) => `800 ${s}px "Baloo 2", Nunito, sans-serif`, lh: 1.08 },
  { id: 'hand', n: 'Handschrift', f: (s) => `700 ${s}px Caveat, cursive`, lh: 1.0 },
  { id: 'clear', n: 'Klar', f: (s) => `800 ${s}px Nunito, sans-serif`, lh: 1.15 },
  { id: 'pixel', n: 'Pixel', f: (s) => `400 ${s}px Silkscreen, monospace`, lh: 1.3 },
];
const BGS = [
  { id: 'night', n: 'Nacht', bg: '#0e1424', fg: '#ffe3b3', hl: '#ffb547' },
  { id: 'paper', n: 'Papier', bg: '#fff7ea', fg: '#2b2330', hl: '#e0631f' },
  { id: 'rose', n: 'Rosa', bg: '#ff6f91', fg: '#ffffff', hl: '#fff27a' },
  { id: 'mint', n: 'Minze', bg: '#bdf0dc', fg: '#17493a', hl: '#d1336b' },
  { id: 'sun', n: 'Sonne', bg: '#ffd23f', fg: '#3b2a00', hl: '#c2185b' },
  { id: 'fir', n: 'Tanne', bg: '#1f4d36', fg: '#fff3d6', hl: '#ff6b6b' },
  { id: 'me', n: 'Meine Farbe', bg: null, fg: '#1f1a24', hl: '#ffffff' },
];
const PENS = ['#1f1a24', '#ffffff', '#ff4f7b', '#ffb547', '#ffd84a', '#35c27e', '#4a9dff', '#9b7bff'];
const SIZES = [3, 7, 14];
const DBGS = [['paper', 'Papier'], ['night', 'Nacht'], ['grid', 'Kariert'], ['lines', 'Liniert'], ['photo', 'Foto']];
const STICKERS = ['❤️', '⭐', '😀', '😘', '🎄', '🎁', '☀️', '🌙', '👍', '🐱'];

const S = {
  kind: 'text', text: '', font: 'round', bg: 'night', align: 'center',
  tool: 'pen', pen: PENS[2], size: 7, dbg: 'paper', sticker: '❤️',
  photo: null, zoom: 1, ox: 0, oy: 0, cap: '', mood: 'joy', to: new Set(),
};
const strokes = document.createElement('canvas'); strokes.width = strokes.height = W;
const sx = strokes.getContext('2d');
const undo = [];
const pv = $('#pv'), px = pv.getContext('2d');
let previewFace = null, faceShowing = false;

function chips(el, items, isOn, attr) {
  el.innerHTML = items.map(([v, label, extra]) => `<button type="button" class="chip" data-${attr}="${esc(v)}" aria-pressed="${isOn(v)}">${extra || ''}${esc(label)}</button>`).join('');
}
function swatches(el, items, isOn, attr, title) {
  el.innerHTML = items.map((v) => { const c = typeof v === 'string' ? v : v.bg || myColor(); const n = typeof v === 'string' ? v : v.n; const id = typeof v === 'string' ? v : v.id;
    return `<button type="button" class="sw" data-${attr}="${esc(id)}" aria-pressed="${isOn(id)}" aria-label="${esc(title || '')} ${esc(n)}" title="${esc(n)}" style="background:${c}"></button>`; }).join('');
}

function renderTo() {
  for (const v of [...S.to]) if (!contactById(v)) S.to.delete(v);
  chips($('#to'), SET.contacts.map((m) => { const st = status.get(m.id); const on = st && st.on; return [m.id, m.name + (m.id === SET.me.funki ? ' (ich)' : ''), `<span class="dot" style="background:${esc(m.color)};${on ? '' : 'opacity:.35'}"></span>`]; }), (v) => S.to.has(v), 'to');
  $('#toEmpty').hidden = SET.contacts.length > 0;
}

let composerReady = false;
function initComposer() {
  if (composerReady) return; composerReady = true;
  renderTo();
  chips($('#fonts'), FONTS.map((f) => [f.id, f.n]), (v) => v === S.font, 'f');
  swatches($('#bgs'), BGS, (v) => v === S.bg, 'b', 'Hintergrund');
  swatches($('#pens'), PENS, (v) => v === S.pen, 'p', 'Farbe');
  $('#sizes').innerHTML = SIZES.map((s) => `<button type="button" class="sw" data-s="${s}" aria-pressed="${s === S.size}" aria-label="Dicke ${s}" style="background:var(--card)"><span style="display:block;width:${s + 2}px;height:${s + 2}px;border-radius:50%;background:var(--ink)"></span></button>`).join('');
  chips($('#dbgs'), DBGS, (v) => v === S.dbg, 'd');
  chips($('#stickers'), STICKERS.map((s) => [s, s]), (v) => v === S.sticker, 'st');
  chips($('#moods'), Object.entries(MOODS).map(([k, n]) => [k, n]), (v) => v === S.mood, 'm');

  $('#to').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; const v = b.dataset.to; S.to.has(v) ? S.to.delete(v) : S.to.add(v); b.setAttribute('aria-pressed', S.to.has(v)); });
  $('#kind').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setKind(b.dataset.k); });
  $('#tx').addEventListener('input', (e) => { S.text = e.target.value; draw(); });
  $('#fonts').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; S.font = b.dataset.f; pressGroup($('#fonts'), 'f', S.font); draw(); });
  $('#bgs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; S.bg = b.dataset.b; pressGroup($('#bgs'), 'b', S.bg); draw(); });
  $('#align').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; S.align = b.dataset.a; pressGroup($('#align'), 'a', S.align); draw(); });
  $('#tool').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; S.tool = b.dataset.t; pressGroup($('#tool'), 't', S.tool); $('#dtxt').hidden = S.tool !== 'text'; $('#stickers').hidden = S.tool !== 'sticker'; if (S.tool === 'text') $('#dtxt').focus(); });
  $('#pens').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; S.pen = b.dataset.p; pressGroup($('#pens'), 'p', S.pen); });
  $('#sizes').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; S.size = +b.dataset.s; pressGroup($('#sizes'), 's', String(S.size)); });
  $('#dbgs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.d === 'photo' && !S.photo) { setKind('photo'); toast('Erst ein Foto auswählen.'); return; } S.dbg = b.dataset.d; pressGroup($('#dbgs'), 'd', S.dbg); draw(); });
  $('#stickers').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; S.sticker = b.dataset.st; pressGroup($('#stickers'), 'st', S.sticker); });
  $('#moods').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; S.mood = b.dataset.m; pressGroup($('#moods'), 'm', S.mood); playMood(); });
  $('#undo').addEventListener('click', () => { const u = undo.pop(); if (u) { sx.clearRect(0, 0, W, W); sx.putImageData(u, 0, 0); draw(); } });
  $('#clr').addEventListener('click', () => { pushUndo(); sx.clearRect(0, 0, W, W); draw(); });
  $('#ph').addEventListener('change', loadPhoto);
  $('#zoom').addEventListener('input', (e) => { S.zoom = +e.target.value; clampPhoto(); draw(); });
  $('#cap').addEventListener('input', (e) => { S.cap = e.target.value; draw(); });
  $('#toDraw').addEventListener('click', () => { S.dbg = 'photo'; pressGroup($('#dbgs'), 'd', 'photo'); setKind('draw'); });
  $('#playMood').addEventListener('click', playMood);
  $('#send').addEventListener('click', send);
  initPointer();
  document.fonts.ready.then(draw);
  draw();
  glowLoop();
}

function setKind(k) {
  S.kind = k; pressGroup($('#kind'), 'k', k);
  $('#pText').hidden = k !== 'text'; $('#pDraw').hidden = k !== 'draw'; $('#pPhoto').hidden = k !== 'photo';
  draw();
}

// ---------- Zeichnen der Nachricht (Vorschau = späteres JPEG) ----------
function photoRect() {
  const im = S.photo; const s = Math.max(W / im.width, W / im.height) * S.zoom;
  const w = im.width * s, h = im.height * s;
  return { x: (W - w) / 2 + S.ox, y: (W - h) / 2 + S.oy, w, h };
}
function clampPhoto() {
  if (!S.photo) return; const r = photoRect();
  const mx = (r.w - W) / 2, my = (r.h - W) / 2;
  S.ox = Math.max(-mx, Math.min(mx, S.ox)); S.oy = Math.max(-my, Math.min(my, S.oy));
}
function paintBg(ctx, id) {
  if (id === 'photo' && S.photo) { const r = photoRect(); ctx.drawImage(S.photo, r.x, r.y, r.w, r.h); return; }
  const night = id === 'night';
  ctx.fillStyle = night ? '#0e1424' : '#fff7ea'; ctx.fillRect(0, 0, W, W);
  if (id === 'grid' || id === 'lines') {
    ctx.strokeStyle = 'rgba(70,110,170,.28)'; ctx.lineWidth = 1;
    for (let y = 20.5; y < W; y += 20) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    if (id === 'grid') for (let x = 20.5; x < W; x += 20) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, W); ctx.stroke(); }
    else { ctx.strokeStyle = 'rgba(220,80,80,.45)'; ctx.beginPath(); ctx.moveTo(28.5, 0); ctx.lineTo(28.5, W); ctx.stroke(); }
  }
}
// Text mit *Hervorhebung* so groß wie möglich in die Fläche setzen
function layoutText(ctx, text, font, maxW, maxH) {
  // Text in Stücke zerlegen: *so* = hervorgehoben; sp = Leerzeichen davor, br = neue Zeile
  const tokens = [];
  let sp = false;
  text.split(/(\*[^*\n]+\*)/).forEach((seg) => {
    const hl = /^\*[^*]+\*$/.test(seg);
    if (hl) seg = seg.slice(1, -1);
    for (const part of seg.split(/(\s+)/)) {
      if (!part) continue;
      if (/^\s+$/.test(part)) { for (let i = 0; i < (part.match(/\n/g) || []).length; i++) tokens.push({ br: true }); sp = !/\n/.test(part); continue; }
      tokens.push({ w: part, hl, sp: sp && tokens.length > 0 && !tokens[tokens.length - 1].br });
      sp = false;
    }
  });
  for (let size = 72; size >= 14; size -= 2) {
    ctx.font = font.f(size);
    const space = ctx.measureText(' ').width, lines = [[]], widths = [0];
    let ok = true;
    for (const t of tokens) {
      if (t.br) { lines.push([]); widths.push(0); continue; }
      const tw = ctx.measureText(t.w).width;
      if (tw > maxW) { ok = false; break; }
      const L = lines.length - 1, add = (lines[L].length && t.sp ? space : 0) + tw;
      if (widths[L] + add > maxW && lines[L].length && t.sp) { lines.push([{ ...t, tw, sp: false }]); widths.push(tw); }
      else { lines[L].push({ ...t, tw }); widths[L] += add; }
    }
    const lh = size * font.lh;
    if (ok && widths.every((w) => w <= maxW) && lines.length * lh <= maxH) return { size, lines, widths, lh, space };
  }
  ctx.font = font.f(14);
  return { size: 14, lines: [[{ w: text.slice(0, 40), tw: maxW }]], widths: [maxW], lh: 18, space: 4 };
}
function paintText(ctx) {
  const bg = BGS.find((b) => b.id === S.bg) || BGS[0];
  ctx.fillStyle = bg.bg || myColor(); ctx.fillRect(0, 0, W, W);
  const font = FONTS.find((f) => f.id === S.font) || FONTS[0];
  const text = S.text.trim() || 'Hallo!';
  const pad = 16, L = layoutText(ctx, text, font, W - pad * 2, W - pad * 2);
  ctx.font = font.f(L.size); ctx.textBaseline = 'middle';
  let y = W / 2 - (L.lines.length * L.lh) / 2 + L.lh / 2;
  L.lines.forEach((line, i) => {
    let x = S.align === 'center' ? (W - L.widths[i]) / 2 : pad;
    line.forEach((t, j) => {
      if (j && t.sp) x += L.space;
      ctx.fillStyle = t.hl ? bg.hl : bg.fg;
      ctx.fillText(t.w, x, y + (font.id === 'hand' ? L.size * 0.06 : 0));
      x += t.tw;
    });
    y += L.lh;
  });
}
function paintCaption(ctx) {
  if (!S.cap.trim()) return;
  ctx.font = '800 20px "Baloo 2", Nunito, sans-serif'; ctx.textBaseline = 'middle';
  const tw = Math.min(W - 24, ctx.measureText(S.cap).width + 24);
  ctx.fillStyle = 'rgba(14,20,36,.72)';
  ctx.beginPath(); ctx.roundRect((W - tw) / 2, W - 44, tw, 32, 16); ctx.fill();
  ctx.fillStyle = '#ffe3b3'; ctx.textAlign = 'center'; ctx.fillText(S.cap, W / 2, W - 27, W - 36); ctx.textAlign = 'left';
}
function paint(ctx) {
  if (S.kind === 'text') paintText(ctx);
  else if (S.kind === 'draw') { paintBg(ctx, S.dbg); ctx.drawImage(strokes, 0, 0); if (S.dbg === 'photo') paintCaption(ctx); }
  else {
    if (S.photo) paintBg(ctx, 'photo'); else { ctx.fillStyle = '#1c2335'; ctx.fillRect(0, 0, W, W); ctx.fillStyle = '#ffe3b3'; ctx.font = '800 20px Nunito, sans-serif'; ctx.textAlign = 'center'; ctx.fillText('Foto auswählen', W / 2, W / 2); ctx.textAlign = 'left'; }
    ctx.drawImage(strokes, 0, 0); paintCaption(ctx);
  }
}
function draw() { if (faceShowing) return; px.save(); paint(px); px.restore(); }

// ---------- Malen / Foto verschieben ----------
function pushUndo() { undo.push(sx.getImageData(0, 0, W, W)); if (undo.length > 20) undo.shift(); }
function initPointer() {
  let last = null, drag = null;
  const pos = (e) => { const r = pv.getBoundingClientRect(); return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * W / r.height }; };
  pv.addEventListener('pointerdown', (e) => {
    if (faceShowing) return;
    const p = pos(e);
    if (S.kind === 'photo' && S.photo) { drag = { ...p, ox: S.ox, oy: S.oy }; pv.setPointerCapture(e.pointerId); return; }
    if (S.kind !== 'draw') return;
    pushUndo();
    if (S.tool === 'text') {
      const t = $('#dtxt').value.trim(); if (!t) { toast('Erst oben Text eingeben.'); undo.pop(); return; }
      sx.font = `800 ${10 + S.size * 2}px "Baloo 2", Nunito, sans-serif`; sx.fillStyle = S.pen; sx.textAlign = 'center'; sx.textBaseline = 'middle'; sx.fillText(t, p.x, p.y); draw(); return;
    }
    if (S.tool === 'sticker') { sx.font = `${20 + S.size * 3}px sans-serif`; sx.textAlign = 'center'; sx.textBaseline = 'middle'; sx.fillText(S.sticker, p.x, p.y); draw(); return; }
    last = p; pv.setPointerCapture(e.pointerId); stroke(p, p);
  });
  pv.addEventListener('pointermove', (e) => {
    const p = pos(e);
    if (drag) { S.ox = drag.ox + p.x - drag.x; S.oy = drag.oy + p.y - drag.y; clampPhoto(); draw(); return; }
    if (!last) return; stroke(last, p); last = p;
  });
  const end = () => { last = null; drag = null; };
  pv.addEventListener('pointerup', end); pv.addEventListener('pointercancel', end);
}
function stroke(a, b) {
  sx.save();
  sx.globalCompositeOperation = S.tool === 'erase' ? 'destination-out' : 'source-over';
  sx.strokeStyle = S.pen; sx.lineWidth = S.tool === 'erase' ? S.size * 2.5 : S.size; sx.lineCap = 'round'; sx.lineJoin = 'round';
  sx.beginPath(); sx.moveTo(a.x, a.y); sx.lineTo(b.x + 0.01, b.y); sx.stroke(); sx.restore();
  draw();
}
function loadPhoto(e) {
  const f = e.target.files[0]; if (!f) return;
  const url = URL.createObjectURL(f), im = new Image();
  im.onload = () => {
    // vorab auf handliche Größe bringen (Handyfotos sind riesig)
    const s = Math.min(1, 960 / Math.max(im.width, im.height)), c = document.createElement('canvas');
    c.width = Math.round(im.width * s); c.height = Math.round(im.height * s);
    c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
    S.photo = c; S.zoom = 1; S.ox = S.oy = 0; $('#zoom').value = 1; $('#phCtl').hidden = false; URL.revokeObjectURL(url); draw();
  };
  im.onerror = () => toast('Dieses Bild kann der Browser nicht öffnen.');
  im.src = url;
}

// ---------- Gefühl in der Vorschau abspielen ----------
function playMood() {
  if (!previewFace) previewFace = createFace(pv, { still: false });
  faceShowing = true;
  pvGlow.play(MOOD_ANIM[S.mood] || 'arrive', myColor());
  previewFace.play(S.mood || 'post', () => { previewFace.stop(); faceShowing = false; draw(); });
}

// ---------- Glowbar-Vorschau ----------
// zeigt, was beim Empfänger passiert: Gefühl synchron zum Gesicht, danach Atmen in meiner Farbe (ungelesen)
const pvGlow = createGlow([...document.querySelectorAll('#glowPv i')]);
function glowLoop() { pvGlow.setBase('unread', [myColor()]); pvGlow.start(); }

// ---------- Senden ----------
async function toJpeg(maxBytes) {
  const c = document.createElement('canvas'); c.width = c.height = W;
  const ctx = c.getContext('2d'); paint(ctx);
  for (let q = 0.9; q >= 0.35; q -= 0.08) {
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', q));
    if (blob.size <= maxBytes || q < 0.4) return { bytes: new Uint8Array(await blob.arrayBuffer()), q, canvas: c };
  }
}
function thumb(canvas) { const t = document.createElement('canvas'); t.width = t.height = 64; t.getContext('2d').drawImage(canvas, 0, 0, 64, 64); return t.toDataURL('image/jpeg', 0.6); }

async function send() {
  if (!S.to.size) { toast('Wähle oben, wer die Nachricht bekommt.'); return; }
  if (S.kind === 'text' && !S.text.trim()) { toast('Schreib erst etwas.'); $('#tx').focus(); return; }
  if (S.kind === 'photo' && !S.photo) { toast('Wähle erst ein Foto aus.'); return; }
  if (!client || !client.connected) { toast('Keine Verbindung zum Server. Gleich nochmal versuchen.'); return; }
  const btn = $('#send'); btn.disabled = true; btn.textContent = 'Sende …';
  pvGlow.play('send', myColor());
  try {
    const { bytes, canvas } = await toJpeg(MAX_JPEG);
    const th = thumb(canvas), ts = Math.floor(Date.now() / 1000), col = myColor(), me = SET.me.name;
    const preview = S.kind === 'text' ? S.text.trim().replace(/\*/g, '').slice(0, 60) : S.kind === 'photo' ? (S.cap || 'Foto') : 'Zeichnung';
    for (const dev of S.to) {
      const id = ts.toString(36) + Math.random().toString(36).slice(2, 6);
      const head = new TextEncoder().encode(JSON.stringify({ id, from: me, col, ts, mood: S.mood }) + '\n');
      const payload = new Uint8Array(head.length + bytes.length); payload.set(head); payload.set(bytes, head.length);
      await publish(`${P}/inbox/${dev}/${id}`, payload, { qos: 1, retain: true });
      await publish(`${P}/log/${dev}/${id}`, JSON.stringify({ id, from: me, to: (contactById(dev) || {}).name || dev, col, ts, mood: S.mood, kind: S.kind, text: preview, size: bytes.length, thumb: th }), { qos: 1, retain: true });
    }
    const names = [...S.to].map((d) => (contactById(d) || {}).name || d).join(', ');
    toast(`Unterwegs zu ${names} (${(bytes.length / 1024).toFixed(1).replace('.', ',')} KB)`);
    $('#size').textContent = `zuletzt ${(bytes.length / 1024).toFixed(1).replace('.', ',')} KB`;
    logo.play('post');
    pvGlow.sendResult(true);
  } catch (e) {
    pvGlow.sendResult(false);
    console.error(e); toast('Senden hat nicht geklappt: ' + e.message, 5000);
  } finally { btn.disabled = false; btn.textContent = 'Senden'; }
}

// ---------- Verlauf ----------
const ST_TXT = { delivered: 'angekommen', seen: 'angesehen', read: 'gelesen' };
const RE = { heart: '❤️', like: '👍', laugh: '😂', kiss: '😘' };
let histFilter = 'all';
$('#histFilter').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; histFilter = b.dataset.h; pressGroup($('#histFilter'), 'h', histFilter); renderHist(); });
function renderHist() {
  const me = SET.me.name, meId = SET.me.funki;
  let items = [...logs.values()].sort((a, b) => b.ts - a.ts);
  if (histFilter === 'mine') items = items.filter((x) => x.from === me);
  if (histFilter === 'me') items = meId ? items.filter((x) => x.dev === meId) : [];
  items = items.slice(0, 80);
  $('#histEmpty').hidden = items.length > 0;
  $('#hist').innerHTML = items.map((x) => {
    const ev = evts.get(x.dev + '/' + x.id) || {};
    const st = ev.st ? `<span class="st" data-s="${esc(ev.st)}">${ST_TXT[ev.st] || esc(ev.st)}${ev.t ? ' · ' + esc(fmtTime(ev.t)) : ''}</span>` : '<span class="st">unterwegs</span>';
    const del = x.from === me ? `<button class="del" type="button" data-del="${esc(x.dev + '/' + x.id)}">löschen</button>` : '';
    return `<li class="hi"><img src="${esc(x.thumb || '')}" alt=""><div><b><span style="color:${esc(x.col)}">●</span> ${esc(x.from)} → ${esc(x.to)}</b><div class="txt">${esc(x.text)}</div><div class="meta">${esc(fmtTime(x.ts))}${x.mood ? ' · ' + esc(MOODS[x.mood] || '') : ''}</div>${st} ${del}</div><span class="re" aria-label="Reaktion">${RE[ev.re] || ''}</span></li>`;
  }).join('');
  const fresh = [...evts.entries()].filter(([k, e]) => e.re && e.t > seenHist && (logs.get(k) || {}).from === me).length;
  const hb = $('#hb'); hb.hidden = !fresh || !$('#vHist').hidden; hb.textContent = fresh;
  if (!$('#vHist').hidden) localStorage.setItem('funki.seenHist', String(Math.floor(seenHist)));
}
$('#hist').addEventListener('click', async (e) => {
  const b = e.target.closest('[data-del]'); if (!b) return;
  const key = b.dataset.del;
  await publish(`${P}/log/${key}`, '', { qos: 1, retain: true });
  await publish(`${P}/evt/${key}`, '', { qos: 1, retain: true });
  if (!evts.has(key)) await publish(`${P}/inbox/${key}`, '', { qos: 1, retain: true });   // noch nicht abgeholt: zurückziehen
  logs.delete(key); evts.delete(key); renderHist(); toast('Gelöscht.');
});

// ---------- Geräte ----------
function renderDevs() {
  $('#devs').innerHTML = SET.contacts.map((m) => {
    const st = status.get(m.id);
    const on = st && st.on;
    const meta = !st ? 'noch nie verbunden' : on
      ? `${st.unread ? st.unread + ' ungelesen · ' : ''}${st.n ?? 0} gespeichert · Empfang ${Math.max(0, Math.min(100, 2 * (st.rssi + 100)))} %`
      : 'zuletzt ' + ago(st.t);
    const err = st && st.on && st.err ? ` · Fehler E${st.err}` : '';
    return `<li class="dv"><span class="dot" style="background:${esc(m.color)}"></span><div><b>${esc(m.name)}</b><div class="meta">Adresse ${esc(m.id)} · ${esc(meta)}${esc(err)}${st && st.v ? ' · v' + esc(st.v) : ''}</div></div><span class="${on ? 'on' : 'off'}">${on ? 'online' : 'offline'}</span></li>`;
  }).join('');
}

// ---------- Legende der Glowbar ----------
function legendItem(x, glows) {
  const li = document.createElement('li');
  li.innerHTML = `<div class="glow mini">${'<i></i>'.repeat(8)}</div><div><b>${esc(x.t)}</b><div class="meta">${esc(x.d)}</div></div>`;
  const g = createGlow([...li.querySelectorAll('i')]);
  glows.push({ g, x });
  return li;
}
(() => {
  const glows = [];
  for (const x of LEGEND) $('#legend').append(legendItem(x, glows));
  for (const x of ERRORS) $('#errLegend').append(legendItem({ ...x, t: `E${x.code} · ${x.t}` }, glows));
  let timer = 0;
  const run = () => {   // Ereignisse wiederholen, damit man sie sieht
    for (const { g, x } of glows) {
      if (x.code) g.setBase('error', [], x.code);
      else if (x.base) g.setBase(x.base, x.base === 'unread' ? ['#ff5fa2', '#4a9dff'] : []);
      else g.setBase('idle');
      if (x.anim) g.play(x.anim, x.anim === 'send' ? '#ff3f7f' : '#35c27e');
      if (x.anim === 'send') setTimeout(() => g.sendResult(true), 1500);
      if (x.hold) { let p = 0; const iv = setInterval(() => { p += 0.04; g.hold(p > 1 ? 0 : p); if (p > 1.3) clearInterval(iv); }, 40); }
    }
  };
  $('#legend').closest('details').addEventListener('toggle', (e) => {
    const open = e.target.open;
    for (const { g } of glows) open ? g.start() : g.stop();
    clearInterval(timer);
    if (open) { run(); timer = setInterval(run, 4500); }
  });
})();

boot();
