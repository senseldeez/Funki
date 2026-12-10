// Funki – Sende-Website (statisch, läuft auf GitHub Pages)
// Spricht über MQTT (WebSocket + TLS) mit dem Server, genau wie die Geräte.
//
// Einrichtung: Eine Person richtet einmal die Familie ein (Server, alle Funkis). Jeder Funki bekommt einen
// QR-Code mit dem Funki-Link (link.js). Wer ihn scannt, ist sofort fertig eingerichtet. Die Liste der Funkis
// (Namen, Farben) liegt als P/cfg auf dem Server, nicht im Repo und nicht im QR-Code.
//
// Topics (P = Familien-Kennung, <dev> = Funki-Adresse, z. B. "kueche"):
//   P/cfg               retained: {v:1, funkis:[{id,name,color}]}       -> von "Familie einrichten"
//   P/inbox/<dev>/<id>  retained: Kopfzeile (JSON) + "\n" + JPEG 240×240  -> Funki holt sie ab und löscht sie
//   P/log/<dev>/<id>    retained: Eintrag für den Verlauf (mit Mini-Vorschau)
//   P/evt/<dev>/<id>    retained, von Funki: angekommen / angesehen / gelesen / Reaktion
//   P/status/<dev>      retained, von Funki: online, ungelesen, Empfang ...
import CFG from './config.js';
import { createFace, MOODS } from './face.js';
import { createGlow, MOOD_ANIM, LEGEND, ERRORS } from './glow.js';
import { devId, parseLink, makeLink, wsUrl, parseServerInput, defaultWsPort } from './link.js';
import { makeQr, qrSvg, qrPng, qr3mf } from './qrprint.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const MAX_JPEG = 24000;
const COLORS = ['#35c27e', '#ff5fa2', '#4a9dff', '#ffb020', '#9b7bff', '#ff6b4a', '#1fc7c7', '#c45ad8'];
const MOOD_ICON = { '': '·', joy: '😊', love: '❤️', laugh: '😂', miss: '🥺', party: '🎉', wink: '😉' };

// ---------- Einstellungen (nur in diesem Browser) ----------
// {v:2, server:{host,mport,wport,user,pass}, prefix, me:{id,name}, funkis:[{id,name,color}]}
const KEY = 'funki.settings';
const blank = () => ({ v: 2, server: { host: '', mport: 8883, wport: 0, user: '', pass: '' }, prefix: '', me: { id: '', name: '' }, funkis: [] });
function loadSet() {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { /* kaputt -> neu */ }
  if (!s) return blank();
  if (s.v !== 2) {   // alte Einrichtung (bis 12/2026): wss-URL + Empfängerliste übernehmen
    const sv = parseServerInput(s.server && s.server.url) || { host: '' };
    return { ...blank(), server: { host: sv.host, mport: 8883, wport: sv.wport, user: s.server?.user || '', pass: s.server?.pass || '' }, prefix: s.prefix || '',
      me: { id: s.me?.funki || '', name: s.me?.name || '' }, funkis: (s.contacts || []).map((c) => ({ id: c.id, name: c.name, color: c.color })) };
  }
  return Object.assign(blank(), s);
}
let SET = loadSet();
const saveSet = () => localStorage.setItem(KEY, JSON.stringify(SET));
const ready = () => !!(SET.server.host && SET.prefix);
let P = SET.prefix;
const funkiById = (id) => SET.funkis.find((c) => c.id === id);
const myFunki = () => funkiById(SET.me.id);
const myColor = () => (myFunki() || {}).color || '#ffb547';
const myName = () => SET.me.name || (myFunki() || {}).name || 'Ich';
const randKey = () => 'f' + Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => (b % 36).toString(36)).join('');

// ---------- Kleinkram ----------
let toastT = 0;
function toast(msg, ms = 2600) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), ms); }
function pressGroup(el, attr, val) { for (const b of el.querySelectorAll('button')) b.setAttribute('aria-pressed', b.dataset[attr] === val); }
const onBtn = (el, fn) => el.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && el.contains(b)) fn(b, e); });
const initial = (n) => (String(n || '?').trim()[0] || '?').toUpperCase();
const avatar = (f, cls = '') => `<span class="av ${cls}" style="--c:${esc(f.color)}">${esc(initial(f.name))}</span>`;
const fmtTime = (ts) => {
  if (!ts) return '';
  const d = new Date(ts * 1000), now = new Date();
  return d.toDateString() === now.toDateString() ? d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleString('de-DE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
};
const ago = (ts) => {
  if (!ts) return '';
  const s = Date.now() / 1000 - ts;
  if (s < 90) return 'gerade eben';
  if (s < 3600) return `vor ${Math.round(s / 60)} Min.`;
  if (s < 86400) return `vor ${Math.round(s / 3600)} Std.`;
  return fmtTime(ts);
};
function download(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
async function copy(text, msg) {
  try { await navigator.clipboard.writeText(text); toast(msg); }
  catch { window.prompt('Kopieren:', text); }
}

// ---------- Logo-Funki ----------
const logo = createFace($('#logo'));
logo.start();

// ---------- Ansichten ----------
const APP_VIEWS = ['vSend', 'vHist', 'vDevs', 'vHelp'];
function showView(id) {
  for (const v of document.querySelectorAll('.view')) v.hidden = v.id !== id;
  const inApp = APP_VIEWS.includes(id) || id === 'vMe';
  $('#nav').hidden = !inApp || !ready();
  $('#meBtn').hidden = !ready();
  $('#conn').hidden = !ready();
  document.body.dataset.view = id;
  pressGroup($('#nav'), 'v', id);
  if (id === 'vHist') { seenHist = Date.now() / 1000; renderHist(); }
  if (id === 'vDevs') renderDevs();
  if (id === 'vHelp') helpTab(curHelp);
  if (id === 'vMe') fillMe();
  if (id === 'vHello') hello();
  window.scrollTo(0, 0);
}
onBtn($('#nav'), (b) => showView(b.dataset.v));
$('#meBtn').addEventListener('click', () => showView('vMe'));
$('#home').addEventListener('click', (e) => { e.preventDefault(); showView(ready() ? 'vSend' : 'vHello'); });

function boot() {
  // Der Funki-Link bleibt in der Adresszeile: iPhones übernehmen beim "Zum Home-Bildschirm" die aktuelle
  // Adresse, und die installierte App hat dort einen eigenen Speicher. So ist auch sie sofort eingerichtet.
  const link = parseLink(location.hash);
  if (link) return joinWith(link);
  if (!ready()) return showView('vHello');
  start();
}
function start(view) {
  P = SET.prefix;
  renderMe();
  if (client) { client.end(true); client = null; logs.clear(); evts.clear(); status.clear(); }
  connect();
  initComposer();
  renderTo();
  showView(view || 'vSend');
}
function renderMe() {
  const f = myFunki() || { name: myName(), color: myColor() };
  $('#meAv').outerHTML = `<span class="av" id="meAv" style="--c:${esc(f.color)}">${esc(initial(myName()))}</span>`;
}

// ---------- Willkommen ----------
let helloFace = null;
function hello() { if (!helloFace) { helloFace = createFace($('#helloFace')); helloFace.start(); } }
$('#pasteForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const l = parseLink($('#pasteIn').value);
  if (!l) { toast('Das ist kein Funki-Code.'); return; }
  const v = $('#pasteIn').value.trim();
  history.replaceState(null, '', location.pathname + '#' + v.slice(v.indexOf('f=')));
  joinWith(l);
});
$('#toAdmin').addEventListener('click', () => openAdmin(1));

// QR-Code mit der Kamera lesen (für die installierte App, die keinen Link aus der Kamera-App bekommt)
let scanStream = null;
async function scan() {
  try { scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }); }
  catch { toast('Kamera nicht erlaubt. Den QR-Code mit der Kamera-App scannen.', 4000); return; }
  const v = $('#scanVideo'); v.srcObject = scanStream; $('#scanner').hidden = false; await v.play().catch(() => {});
  let detect;
  if ('BarcodeDetector' in window) { const bd = new BarcodeDetector({ formats: ['qr_code'] }); detect = async () => ((await bd.detect(v))[0] || {}).rawValue; }
  else {
    if (!window.jsQR) await new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = 'vendor/jsQR.js'; sc.onload = res; sc.onerror = rej; document.head.append(sc); });
    const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true });
    detect = async () => { if (!v.videoWidth) return; const k = Math.min(1, 640 / v.videoWidth); c.width = v.videoWidth * k; c.height = v.videoHeight * k; x.drawImage(v, 0, 0, c.width, c.height); return (jsQR(x.getImageData(0, 0, c.width, c.height).data, c.width, c.height) || {}).data; };
  }
  while (scanStream) {
    const t = await detect().catch(() => null);
    const l = t && parseLink(t);
    if (l) { stopScan(); history.replaceState(null, '', location.pathname + '#' + t.split('#')[1]); joinWith(l); return; }
    await new Promise((r) => setTimeout(r, 200));
  }
}
function stopScan() { if (scanStream) scanStream.getTracks().forEach((t) => t.stop()); scanStream = null; $('#scanner').hidden = true; }
$('#scanBtn').addEventListener('click', scan);
$('#scanClose').addEventListener('click', stopScan);
if (!navigator.mediaDevices?.getUserMedia) $('#scanBtn').hidden = true;

// QR-Code gescannt: übernehmen, verbinden, Familienliste vom Server holen
async function joinWith(l) {
  const same = SET.prefix === l.prefix && SET.server.host === l.server.host;
  if (same && SET.joined === l.id && SET.server.pass === l.server.pass) return start('vSend');   // App neu geöffnet: nichts ändern
  SET.joined = l.id;
  SET.server = { ...l.server }; SET.prefix = l.prefix;
  if (!same) { SET.funkis = []; SET.me = { id: l.id, name: '' }; }
  else if (SET.me.id !== l.id) SET.me = { id: l.id, name: '' };
  if (l.name && !funkiById(l.id)) SET.funkis.push({ id: l.id, name: l.name, color: COLORS[0] });
  saveSet();
  start('vSend');
  cfgWaiter = (cfg) => { const f = funkiById(SET.me.id); toast(f ? `Hallo ${f.name}!` : 'Verbunden.'); };
}
let cfgWaiter = null;

// ---------- Familie einrichten ----------
let draft = null, adminStep = 1;
function openAdmin(step) {
  draft = { server: { ...SET.server }, prefix: SET.prefix || randKey(), funkis: SET.funkis.map((f) => ({ ...f })), me: SET.me.id };
  $('#aHost').value = draft.server.host; $('#aUser').value = draft.server.user; $('#aPass').value = draft.server.pass;
  $('#aMport').value = draft.server.mport && draft.server.mport !== 8883 ? draft.server.mport : '';
  $('#aWport').value = draft.server.wport || '';
  $('#aPrefix').value = draft.prefix;
  $('#st1Err').textContent = $('#st2Err').textContent = '';
  showView('vAdmin');
  adminGo(ready() ? step : 1);
}
function adminGo(n) {
  adminStep = n;
  for (const i of [1, 2, 3]) $('#st' + i).hidden = i !== n;
  for (const li of $('#steps').children) {
    const k = +li.firstElementChild.dataset.step;
    li.dataset.s = k < n ? 'done' : k === n ? 'now' : 'todo';
    li.firstElementChild.disabled = k > n && !(k <= 3 && ready());
  }
  if (n === 2) renderFlist();
  if (n === 3) renderQrs();
  window.scrollTo(0, 0);
}
onBtn($('#steps'), (b) => adminGo(+b.dataset.step));
$('#aHost').addEventListener('change', () => {
  const s = parseServerInput($('#aHost').value);
  if (s) { $('#aHost').value = s.host; if (s.wport) $('#aWport').value = s.wport; if (s.mport) $('#aMport').value = s.mport; }
  $('#aWport').placeholder = defaultWsPort($('#aHost').value);
});
$('#useTest').addEventListener('click', () => {
  const t = CFG.testBroker;
  $('#aHost').value = t.host; $('#aUser').value = ''; $('#aPass').value = ''; $('#aMport').value = t.mport; $('#aWport').value = t.wport;
  toast('Testserver: Jeder kann mitlesen. Nur zum Ausprobieren.', 4000);
});

function testConnection(server) {
  return new Promise((res) => {
    const c = mqtt.connect(wsUrl(server), { username: server.user || undefined, password: server.pass || undefined, reconnectPeriod: 0, connectTimeout: 10000 });
    let done = false;
    const end = (ok, why) => { if (done) return; done = true; res({ ok, why, c }); if (!ok) c.end(true); };
    c.on('connect', () => end(true));
    c.on('error', (e) => end(false, e.message));
    c.on('close', () => end(false, 'keine Antwort'));
  });
}
// vorhandene Familienliste vom Server lesen (falls schon einmal eingerichtet)
function readCfg(c, prefix) {
  return new Promise((res) => {
    const t = setTimeout(() => res(null), 1500);
    c.on('message', (topic, p) => { if (topic === prefix + '/cfg') { clearTimeout(t); try { res(JSON.parse(new TextDecoder().decode(p))); } catch { res(null); } } });
    c.subscribe(prefix + '/cfg');
  });
}
$('#st1').addEventListener('submit', async (e) => {
  e.preventDefault();
  const host = (parseServerInput($('#aHost').value) || {}).host || '';
  const server = { host, user: $('#aUser').value.trim(), pass: $('#aPass').value, mport: +$('#aMport').value || 8883, wport: +$('#aWport').value || 0 };
  const prefix = ($('#aPrefix').value.trim() || draft.prefix).replace(/[#+\/\s~]/g, '');
  const err = $('#st1Err');
  if (!host || !host.includes('.')) { err.textContent = 'Adresse fehlt.'; return; }
  err.textContent = ''; err.dataset.busy = '1';
  const btn = e.submitter || $('#st1 .send'); btn.disabled = true; btn.textContent = 'Verbinde …';
  const t = await testConnection(server);
  btn.disabled = false; btn.textContent = 'Weiter'; delete err.dataset.busy;
  if (!t.ok) { err.textContent = /auth|password|user/i.test(t.why || '') ? 'Benutzer oder Passwort stimmt nicht.' : 'Server antwortet nicht. Adresse prüfen.'; return; }
  const cfg = await readCfg(t.c, prefix);
  t.c.end(true);
  draft.server = server; draft.prefix = prefix;
  if (cfg && Array.isArray(cfg.funkis) && !draft.funkis.length) draft.funkis = cfg.funkis;
  if (!draft.funkis.length) draft.funkis.push({ id: '', name: '', color: COLORS[0] });
  adminGo(2);
});

function renderFlist() {
  $('#flist').innerHTML = draft.funkis.map((f, i) => `<li>
    <button type="button" class="sw big" data-col="${i}" style="background:${esc(f.color)}" aria-label="Farbe ändern"></button>
    <input type="text" data-name="${i}" value="${esc(f.name)}" maxlength="18" placeholder="z. B. Oma &amp; Opa" aria-label="Name">
    <button type="button" class="ib" data-rm="${i}" aria-label="Entfernen"><svg><use href="#i-trash"/></svg></button></li>`).join('');
}
$('#flist').addEventListener('input', (e) => { const i = e.target.dataset.name; if (i !== undefined) draft.funkis[+i].name = e.target.value; });
onBtn($('#flist'), (b) => {
  if (b.dataset.rm !== undefined) { draft.funkis.splice(+b.dataset.rm, 1); renderFlist(); return; }
  if (b.dataset.col !== undefined) {
    const f = draft.funkis[+b.dataset.col];
    f.color = COLORS[(COLORS.indexOf(f.color) + 1) % COLORS.length];
    b.style.background = f.color;
  }
});
$('#addF').addEventListener('click', () => {
  const used = new Set(draft.funkis.map((f) => f.color));
  draft.funkis.push({ id: '', name: '', color: COLORS.find((c) => !used.has(c)) || COLORS[draft.funkis.length % COLORS.length] });
  renderFlist();
  $('#flist').lastElementChild.querySelector('input').focus();
});
$('#st2').addEventListener('submit', async (e) => {
  e.preventDefault();
  const list = draft.funkis.map((f) => ({ ...f, name: f.name.trim() })).filter((f) => f.name);
  if (!list.length) { $('#st2Err').textContent = 'Mindestens einen Funki eintragen.'; return; }
  // Adresse einmal aus dem Namen bilden und danach behalten (sie steht im gedruckten QR-Code)
  const ids = new Set();
  for (const f of list) {
    let id = f.id || devId(f.name).slice(0, 16).replace(/-+$/, '') || 'funki';
    if (!f.id) { const base = id; let k = 2; while (ids.has(id) || list.some((o) => o !== f && o.id === id)) id = `${base}-${k++}`; }
    f.id = id; ids.add(id);
  }
  draft.funkis = list;
  SET.server = draft.server; SET.prefix = draft.prefix; SET.funkis = list;
  if (!funkiById(SET.me.id)) SET.me.id = '';
  saveSet();
  start('vAdmin');
  try { await publishCfg(); } catch (er) { $('#st2Err').textContent = 'Speichern auf dem Server hat nicht geklappt: ' + er.message; return; }
  adminGo(3);
});
async function publishCfg() {
  await waitConnected();
  await publish(`${P}/cfg`, JSON.stringify({ v: 1, funkis: SET.funkis, t: Math.floor(Date.now() / 1000) }), { qos: 1, retain: true });
}
function waitConnected(ms = 10000) {
  return new Promise((res, rej) => {
    if (client && client.connected) return res();
    const t0 = Date.now(), iv = setInterval(() => {
      if (client && client.connected) { clearInterval(iv); res(); }
      else if (Date.now() - t0 > ms) { clearInterval(iv); rej(new Error('keine Verbindung')); }
    }, 100);
  });
}

function renderQrs() {
  const sel = $('#aMine');
  sel.innerHTML = '<option value="">Keinem</option>' + SET.funkis.map((f) => `<option value="${esc(f.id)}"${f.id === SET.me.id ? ' selected' : ''}>${esc(f.name)}</option>`).join('');
  const fam = { server: SET.server, prefix: SET.prefix };
  $('#qrgrid').innerHTML = SET.funkis.map((f) => {
    const qr = makeQr(makeLink(fam, f));
    const mm = qr.module.toFixed(2).replace('.', ',');
    return `<li class="qrc" data-id="${esc(f.id)}">
      <div class="qrh">${avatar(f)}<b>${esc(f.name)}</b></div>
      <div class="qrimg">${qrSvg(qr)}</div>
      <div class="qrmeta${qr.module < 0.6 ? ' warn' : ''}" title="Modulgröße im Druck">${qr.n}×${qr.n} · ${mm} mm</div>
      <div class="qra">
        <button type="button" class="btn" data-act="code"><svg><use href="#i-copy"/></svg>Code fürs Gerät</button>
        <button type="button" class="btn ghost" data-act="3mf"><svg><use href="#i-cube"/></svg>3MF</button>
        <button type="button" class="btn ghost" data-act="png"><svg><use href="#i-img"/></svg>PNG</button>
        <button type="button" class="btn ghost" data-act="share"><svg><use href="#i-share"/></svg>Link</button>
      </div></li>`;
  }).join('');
}
$('#aMine').addEventListener('change', (e) => { SET.me = { id: e.target.value, name: '' }; saveSet(); renderMe(); renderTo(); });
onBtn($('#qrgrid'), async (b) => {
  const f = funkiById(b.closest('[data-id]').dataset.id); if (!f) return;
  const fam = { server: SET.server, prefix: SET.prefix };
  const file = devId(f.name) || f.id;
  if (b.dataset.act === 'code') return copy(makeLink(fam, f, true), 'Kopiert. Beim Einrichten des Funki ins Feld „Funki-Code“ einfügen.');
  const qr = makeQr(makeLink(fam, f));
  if (b.dataset.act === '3mf') download(qr3mf(qr, 'Funki QR ' + f.name), `QR_Schild_${file}.3mf`);
  if (b.dataset.act === 'png') qrPng(qr).toBlob((bl) => download(bl, `QR_${file}.png`));
  if (b.dataset.act === 'share') {
    const url = makeLink(fam, f);
    if (navigator.share) { try { await navigator.share({ title: 'Funki ' + f.name, url }); } catch { /* abgebrochen */ } }
    else copy(url, 'Link kopiert.');
  }
});
$('#adminDone').addEventListener('click', () => showView('vSend'));

// ---------- Ich ----------
function fillMe() {
  $('#meFunki').innerHTML = '<option value="">Keiner</option>' + SET.funkis.map((f) => `<option value="${esc(f.id)}"${f.id === SET.me.id ? ' selected' : ''}>${esc(f.name)}</option>`).join('');
  $('#meName').value = SET.me.name; $('#meName').placeholder = (myFunki() || {}).name || 'Name';
}
$('#meFunki').addEventListener('change', () => { $('#meName').placeholder = (funkiById($('#meFunki').value) || {}).name || 'Name'; });
$('#meSave').addEventListener('click', () => {
  SET.me = { id: $('#meFunki').value, name: $('#meName').value.trim() };
  saveSet(); renderMe(); renderTo(); glowLoop(); toast('Gespeichert.'); showView('vSend');
});
$('#meAdmin').addEventListener('click', () => openAdmin(1));

// Als App installieren: Android/Chrome fragt selbst, iPhone/iPad nur über "Teilen"
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let installEvt = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; $('#meInstall').hidden = false; });
addEventListener('appinstalled', () => { installEvt = null; $('#meInstall').hidden = true; });
if (isIOS && !standalone()) $('#meInstall').hidden = false;
$('#meInstall').addEventListener('click', async () => {
  if (installEvt) { installEvt.prompt(); await installEvt.userChoice; installEvt = null; $('#meInstall').hidden = true; }
  else toast('Unten auf Teilen ⬆️ tippen, dann „Zum Home-Bildschirm“.', 6000);
});
$('#meShare').addEventListener('click', () => openAdmin(3));
$('#meForget').addEventListener('click', () => {
  if (!confirm('Funki auf diesem Gerät abmelden?')) return;
  localStorage.removeItem(KEY); localStorage.removeItem('funki.seenHist');
  if (client) { client.end(true); client = null; }
  history.replaceState(null, '', location.pathname);
  location.reload();
});

// ---------- MQTT ----------
let client = null;
const logs = new Map();     // key "<dev>/<id>" -> Eintrag
const evts = new Map();     // key "<dev>/<id>" -> {st, t, re}
const status = new Map();   // dev -> {on, ...}
let seenHist = Number(localStorage.getItem('funki.seenHist') || 0);

const CONN_TXT = { on: 'verbunden', wait: 'verbinde …', off: 'offline' };
function setConn(s) { const c = $('#conn'); c.dataset.s = s; c.lastElementChild.textContent = CONN_TXT[s]; logo.setSignal(s === 'on' ? 0.35 : 0.1); }

function connect() {
  if (client) return;
  setConn('wait');
  client = mqtt.connect(wsUrl(SET.server), {
    username: SET.server.user || undefined, password: SET.server.pass || undefined,
    clientId: 'web-' + (SET.me.id || 'x') + '-' + Math.random().toString(16).slice(2, 8),
    clean: true, reconnectPeriod: 3000, connectTimeout: 15000, protocolVersion: 4,
  });
  client.on('connect', () => {
    setConn('on');
    client.subscribe([`${P}/cfg`, `${P}/log/+/+`, `${P}/evt/+/+`, `${P}/status/+`], { qos: 1 });
  });
  client.on('reconnect', () => setConn('wait'));
  client.on('close', () => setConn('off'));
  client.on('error', (e) => { console.warn('MQTT', e); if (/auth|Not authorized/i.test(e.message)) toast('Der Server lehnt die Zugangsdaten ab.'); });
  client.on('message', (topic, payload) => {
    const rest = topic.slice(P.length + 1).split('/');
    const [k, dev, id] = rest;
    const empty = payload.length === 0;
    let data = null;
    if (!empty) { try { data = JSON.parse(new TextDecoder().decode(payload)); } catch { return; } }
    if (k === 'cfg') { if (data && Array.isArray(data.funkis)) applyCfg(data); }
    else if (k === 'log') { empty ? logs.delete(dev + '/' + id) : logs.set(dev + '/' + id, { ...data, dev, id }); schedule(); }
    else if (k === 'evt') { empty ? evts.delete(dev + '/' + id) : evts.set(dev + '/' + id, data); schedule(); }
    else if (k === 'status') { if (!empty) status.set(dev, data); schedule(); }
  });
}
function applyCfg(cfg) {
  SET.funkis = cfg.funkis.filter((f) => f && f.id && f.name).map((f) => ({ id: String(f.id), name: String(f.name), color: f.color || COLORS[0] }));
  saveSet(); renderMe(); glowLoop(); schedule();
  if (cfgWaiter) { cfgWaiter(cfg); cfgWaiter = null; }
}
let rt = 0;
function schedule() { cancelAnimationFrame(rt); rt = requestAnimationFrame(() => { renderHist(); renderDevs(); renderTo(); }); }
const publish = (topic, payload, opts) => new Promise((res, rej) => client.publish(topic, payload, opts, (err) => (err ? rej(err) : res())));

// ---------- Verfassen ----------
const W = 240;
const FONTS = [
  { id: 'round', n: 'Rund', f: (s) => `800 ${s}px "Baloo 2", Nunito, sans-serif`, lh: 1.08 },
  { id: 'hand', n: 'Hand', f: (s) => `700 ${s}px Caveat, cursive`, lh: 1.0 },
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
  el.innerHTML = items.map(([v, label, extra]) => `<button type="button" class="chip" data-${attr}="${esc(v)}" aria-pressed="${isOn(v)}">${extra || ''}${label ? `<span>${esc(label)}</span>` : ''}</button>`).join('');
}
function swatches(el, items, isOn, attr, title) {
  el.innerHTML = items.map((v) => { const c = typeof v === 'string' ? v : v.bg || myColor(); const n = typeof v === 'string' ? v : v.n; const id = typeof v === 'string' ? v : v.id;
    return `<button type="button" class="sw" data-${attr}="${esc(id)}" aria-pressed="${isOn(id)}" aria-label="${esc(title || '')} ${esc(n)}" title="${esc(n)}" style="background:${c}"></button>`; }).join('');
}

// Empfänger: alle Funkis außer meinem eigenen (gibt es nur einen, darf man auch sich selbst schreiben)
const recipients = () => SET.funkis.filter((f) => f.id !== SET.me.id || SET.funkis.length === 1);
function renderTo() {
  const list = recipients();
  for (const v of [...S.to]) if (!list.some((f) => f.id === v)) S.to.delete(v);
  if (list.length === 1) S.to.add(list[0].id);
  $('#to').innerHTML = list.length ? list.map((f) => {
    const st = status.get(f.id), on = st && st.on;
    return `<button type="button" class="rcp" data-to="${esc(f.id)}" aria-pressed="${S.to.has(f.id)}">${avatar(f, on ? 'on' : '')}<span>${esc(f.name)}</span></button>`;
  }).join('') : '<p class="muted">Noch keine Funkis.</p>';
}

let composerReady = false;
function initComposer() {
  if (composerReady) return; composerReady = true;
  chips($('#fonts'), FONTS.map((f) => [f.id, f.n]), (v) => v === S.font, 'f');
  swatches($('#bgs'), BGS, (v) => v === S.bg, 'b', 'Hintergrund');
  swatches($('#pens'), PENS, (v) => v === S.pen, 'p', 'Farbe');
  $('#sizes').innerHTML = SIZES.map((s) => `<button type="button" class="sw dot" data-s="${s}" aria-pressed="${s === S.size}" aria-label="Dicke ${s}"><span style="width:${s + 2}px;height:${s + 2}px"></span></button>`).join('');
  chips($('#dbgs'), DBGS, (v) => v === S.dbg, 'd');
  chips($('#stickers'), STICKERS.map((s) => [s, s]), (v) => v === S.sticker, 'st');
  $('#moods').innerHTML = Object.entries(MOODS).filter(([k]) => k).map(([k, n]) => `<button type="button" class="mood" data-m="${k}" aria-pressed="${k === S.mood}"><i>${MOOD_ICON[k]}</i><span>${esc(n)}</span></button>`).join('');

  onBtn($('#to'), (b) => { const v = b.dataset.to; S.to.has(v) ? S.to.delete(v) : S.to.add(v); b.setAttribute('aria-pressed', S.to.has(v)); });
  onBtn($('#kind'), (b) => setKind(b.dataset.k));
  $('#tx').addEventListener('input', (e) => { S.text = e.target.value; draw(); });
  onBtn($('#fonts'), (b) => { S.font = b.dataset.f; pressGroup($('#fonts'), 'f', S.font); draw(); });
  onBtn($('#bgs'), (b) => { S.bg = b.dataset.b; pressGroup($('#bgs'), 'b', S.bg); draw(); });
  onBtn($('#align'), (b) => { S.align = b.dataset.a; pressGroup($('#align'), 'a', S.align); draw(); });
  onBtn($('#tool'), (b) => { S.tool = b.dataset.t; pressGroup($('#tool'), 't', S.tool); $('#dtxt').hidden = S.tool !== 'text'; $('#stickers').hidden = S.tool !== 'sticker'; if (S.tool === 'text') $('#dtxt').focus(); });
  onBtn($('#pens'), (b) => { S.pen = b.dataset.p; pressGroup($('#pens'), 'p', S.pen); });
  onBtn($('#sizes'), (b) => { S.size = +b.dataset.s; pressGroup($('#sizes'), 's', String(S.size)); });
  onBtn($('#dbgs'), (b) => { if (b.dataset.d === 'photo' && !S.photo) { setKind('photo'); return; } S.dbg = b.dataset.d; pressGroup($('#dbgs'), 'd', S.dbg); draw(); });
  onBtn($('#stickers'), (b) => { S.sticker = b.dataset.st; pressGroup($('#stickers'), 'st', S.sticker); });
  onBtn($('#moods'), (b) => { S.mood = S.mood === b.dataset.m ? '' : b.dataset.m; pressGroup($('#moods'), 'm', S.mood); if (S.mood) playMood(); });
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
  pv.dataset.kind = k;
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
    if (S.photo) paintBg(ctx, 'photo');
    else { ctx.fillStyle = '#1c2335'; ctx.fillRect(0, 0, W, W); ctx.strokeStyle = '#ffb547'; ctx.lineWidth = 3; ctx.setLineDash([10, 8]); ctx.strokeRect(40, 40, 160, 160); ctx.setLineDash([]); ctx.fillStyle = '#ffb547'; ctx.font = '800 64px Nunito, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('+', W / 2, W / 2 + 2); ctx.textAlign = 'left'; }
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
    if (S.kind === 'photo' && !S.photo) { $('#ph').click(); return; }
    if (S.kind === 'photo' && S.photo) { drag = { ...p, ox: S.ox, oy: S.oy }; pv.setPointerCapture(e.pointerId); return; }
    if (S.kind !== 'draw') return;
    pushUndo();
    if (S.tool === 'text') {
      const t = $('#dtxt').value.trim(); if (!t) { undo.pop(); $('#dtxt').focus(); return; }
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

function nudge(el) { el.classList.remove('nudge'); void el.offsetWidth; el.classList.add('nudge'); }
async function send() {
  if (!S.to.size) { nudge($('#to')); toast('An wen?'); return; }
  if (S.kind === 'text' && !S.text.trim()) { $('#tx').focus(); nudge($('#tx')); return; }
  if (S.kind === 'photo' && !S.photo) { $('#ph').click(); return; }
  if (!client || !client.connected) { toast('Keine Verbindung. Gleich nochmal.'); return; }
  const btn = $('#send'); btn.disabled = true; btn.lastElementChild.textContent = 'Sende …';
  pvGlow.play('send', myColor());
  try {
    const { bytes, canvas } = await toJpeg(MAX_JPEG);
    const th = thumb(canvas), ts = Math.floor(Date.now() / 1000), col = myColor(), me = myName();
    const preview = S.kind === 'text' ? S.text.trim().replace(/\*/g, '').slice(0, 60) : S.kind === 'photo' ? (S.cap || 'Foto') : 'Zeichnung';
    for (const dev of S.to) {
      const id = ts.toString(36) + Math.random().toString(36).slice(2, 6);
      const head = new TextEncoder().encode(JSON.stringify({ id, from: me, col, ts, mood: S.mood }) + '\n');
      const payload = new Uint8Array(head.length + bytes.length); payload.set(head); payload.set(bytes, head.length);
      await publish(`${P}/inbox/${dev}/${id}`, payload, { qos: 1, retain: true });
      await publish(`${P}/log/${dev}/${id}`, JSON.stringify({ id, from: me, fromId: SET.me.id, to: (funkiById(dev) || {}).name || dev, col, ts, mood: S.mood, kind: S.kind, text: preview, size: bytes.length, thumb: th }), { qos: 1, retain: true });
    }
    const names = [...S.to].map((d) => (funkiById(d) || {}).name || d).join(', ');
    toast(`Unterwegs zu ${names}`);
    logo.play('post');
    pvGlow.sendResult(true);
  } catch (e) {
    pvGlow.sendResult(false);
    console.error(e); toast('Hat nicht geklappt: ' + e.message, 5000);
  } finally { btn.disabled = false; btn.lastElementChild.textContent = 'Senden'; }
}

// ---------- Verlauf ----------
const ST_TXT = { delivered: 'angekommen', seen: 'angesehen', read: 'gelesen' };
const RE = { heart: '❤️', like: '👍', laugh: '😂', kiss: '😘' };
let histFilter = 'all', emptyFace = null;
onBtn($('#histFilter'), (b) => { histFilter = b.dataset.h; pressGroup($('#histFilter'), 'h', histFilter); renderHist(); });
const fromMe = (x) => (x.fromId ? x.fromId === SET.me.id : x.from === myName());
function renderHist() {
  const meId = SET.me.id;
  let items = [...logs.values()].sort((a, b) => b.ts - a.ts);
  if (histFilter === 'mine') items = items.filter(fromMe);
  if (histFilter === 'me') items = meId ? items.filter((x) => x.dev === meId) : [];
  items = items.slice(0, 80);
  $('#histEmpty').hidden = items.length > 0;
  if (!items.length && !$('#vHist').hidden && !emptyFace) { emptyFace = createFace($('#emptyFace')); emptyFace.start(); }
  $('#hist').innerHTML = items.map((x) => {
    const ev = evts.get(x.dev + '/' + x.id) || {};
    const st = `<span class="st" data-s="${esc(ev.st || 'way')}">${ev.st ? (ST_TXT[ev.st] || esc(ev.st)) : 'unterwegs'}</span>`;
    const del = fromMe(x) ? `<button class="ib sm" type="button" data-del="${esc(x.dev + '/' + x.id)}" aria-label="Löschen"><svg><use href="#i-trash"/></svg></button>` : '';
    return `<li class="hi"><div class="th"><img src="${esc(x.thumb || '')}" alt="">${ev.re ? `<span class="re">${RE[ev.re] || ''}</span>` : ''}</div>
      <div class="hb"><div class="who"><i style="background:${esc(x.col)}"></i><b>${esc(x.from)}</b><span>→ ${esc(x.to)}</span></div>
      <div class="txt">${esc(x.text)}</div><div class="meta">${esc(fmtTime(x.ts))} ${st}</div></div>${del}</li>`;
  }).join('');
  const fresh = [...evts.entries()].filter(([k, e]) => e.re && e.t > seenHist && fromMe(logs.get(k) || {})).length;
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

// ---------- Funkis ----------
function renderDevs() {
  $('#devs').innerHTML = SET.funkis.map((m) => {
    const st = status.get(m.id), on = st && st.on;
    const err = on && st.err ? ERRORS.find((x) => x.code === st.err) : null;
    const q = on ? Math.max(0, Math.min(100, 2 * (st.rssi + 100))) : 0;
    const bars = [25, 50, 75].map((t) => `<i${q > t ? ' class="on"' : ''}></i>`).join('');
    const line = !st ? 'noch nie online' : on ? (st.unread ? `${st.unread} ungelesen` : 'alles gelesen') : 'zuletzt ' + ago(st.t);
    return `<li class="dv${on ? ' online' : ''}">${avatar(m, on ? 'on' : '')}
      <div class="dvb"><b>${esc(m.name)}${m.id === SET.me.id ? ' <small>ich</small>' : ''}</b><span>${esc(line)}</span>${err ? `<span class="bad">E${err.code} · ${esc(err.t)}</span>` : ''}</div>
      ${on ? `<span class="wifi" title="Empfang ${q} %">${bars}</span>` : '<span class="offl">offline</span>'}</li>`;
  }).join('') || '<li class="muted">Noch keine Funkis.</li>';
}

// ---------- Hilfe ----------
let curHelp = 'keys', legendGlows = null, legendTimer = 0;
onBtn($('#helpTabs'), (b) => helpTab(b.dataset.h));
function helpTab(h) {
  curHelp = h; pressGroup($('#helpTabs'), 'h', h);
  $('#hKeys').hidden = h !== 'keys'; $('#hGlow').hidden = h !== 'glow'; $('#hFix').hidden = h !== 'fix';
  legend(h === 'glow' && !$('#vHelp').hidden);
}
function legendItem(x, glows) {
  const li = document.createElement('li');
  li.innerHTML = `<div class="glow mini">${'<i></i>'.repeat(8)}</div><div><b>${esc(x.t)}</b><span>${esc(x.d)}</span></div>`;
  glows.push({ g: createGlow([...li.querySelectorAll('i')]), x });
  return li;
}
function legend(on) {
  if (!legendGlows) {
    legendGlows = [];
    for (const x of LEGEND) $('#legend').append(legendItem(x, legendGlows));
    for (const x of ERRORS) $('#errLegend').append(legendItem({ ...x, t: `E${x.code} · ${x.t}` }, legendGlows));
  }
  const run = () => {   // Ereignisse wiederholen, damit man sie sieht
    for (const { g, x } of legendGlows) {
      if (x.code) g.setBase('error', [], x.code);
      else if (x.base) g.setBase(x.base, x.base === 'unread' ? ['#ff5fa2', '#4a9dff'] : []);
      else g.setBase('idle');
      if (x.anim) g.play(x.anim, x.anim === 'send' ? '#ff3f7f' : '#35c27e');
      if (x.anim === 'send') setTimeout(() => g.sendResult(true), 1500);
      if (x.hold) { let p = 0; const iv = setInterval(() => { p += 0.04; g.hold(p > 1 ? 0 : p); if (p > 1.3) clearInterval(iv); }, 40); }
    }
  };
  for (const { g } of legendGlows) on ? g.start() : g.stop();
  clearInterval(legendTimer);
  if (on) { run(); legendTimer = setInterval(run, 4500); }
}
document.addEventListener('visibilitychange', () => { if (document.hidden) legend(false); else if (!$('#vHelp').hidden && curHelp === 'glow') legend(true); });

if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
boot();
