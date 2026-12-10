// Funki-Vorschau: verbindet Handy (echte Website), simulierten Funki (echte Firmware) und Broker.
import { Broker } from './sim/broker.js';
import { SimDevice } from './sim/device.js';
import { LEGEND, ERRORS } from './site/glow.js';
import { makeFragment, makeLink } from './site/link.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- Daten der Simulation (ausgedacht, nur hier gültig) ----------
const SIM = {
  ssid: 'Familie-WLAN', wpass: 'sterne2026',
  host: 'q7c2e0a1.ala.eu-central-1.emqxsl.com', user: 'familie', pass: 'funki-2026',
  pfx: 'fk8m2p', devName: 'Küche', devId: 'kueche',
};
// so wie unter "Familie einrichten" auf der Website angelegt
const FAM = { server: { host: SIM.host, mport: 8883, wport: 0, user: SIM.user, pass: SIM.pass }, prefix: SIM.pfx };
const FUNKIS = [{ id: SIM.devId, name: SIM.devName, color: '#35c27e' }, { id: 'oma-opa', name: 'Oma & Opa', color: '#ff5fa2' }];
const famNow = () => ({ ...FAM, server: { ...FAM.server, pass: broker.cfg.pass } });
const funkiCode = () => makeLink(famNow(), FUNKIS[0], true);           // fürs Gerät ("Code fürs Gerät")
const qrFragment = () => makeFragment(famNow(), FUNKIS[1]);              // QR-Code hinten an "Oma & Opa"
function publishCfg() {
  broker.retained.set(SIM.pfx + '/cfg', { payload: new TextEncoder().encode(JSON.stringify({ v: 1, funkis: FUNKIS, t: Math.floor(Date.now() / 1000) })), qos: 1 });
}

// ---------- Welt ----------
const broker = new Broker();
broker.cfg = { online: true, host: SIM.host, user: SIM.user, pass: SIM.pass };
const world = { wifi: { on: true, ssid: SIM.ssid, pass: SIM.wpass, rssi: -58 }, internet: true, phoneOnline: true, broker };
const webSockets = new Set();
window.FunkiSim = { broker, world, webSockets };

// ---------- Funki ----------
const lcd = $('#lcd'), lcx = lcd.getContext('2d'), img = lcx.createImageData(240, 240);
const leds = Array.from({ length: 8 }, () => { const i = document.createElement('i'); $('#glow').append(i); return i; });
let serialBuf = '', mode = 'Gesicht';
const dev = new SimDevice(world, {
  serial(s) {
    serialBuf = (serialBuf + s).slice(-40000);
    const el = $('#serial'), atEnd = el.scrollTop + el.clientHeight > el.scrollHeight - 30;
    el.textContent = serialBuf;
    if (atEnd) el.scrollTop = el.scrollHeight;
    const m = [...s.matchAll(/\[ui\] \S+ -> (\S+)/g)].pop();
    if (m) { mode = m[1]; showMeaning(); }
    if (/startet/.test(s)) { mode = 'Gesicht'; showMeaning(); }
  },
  glow(b) {
    for (let i = 0; i < 8; i++) {
      // Firmware rechnet mit höchstens 40/255 (GLOW_MAX). Für den Bildschirm heller darstellen.
      let r = b[i * 3] * 255 / 40, g = b[i * 3 + 1] * 255 / 40, bl = b[i * 3 + 2] * 255 / 40;
      const m = Math.max(r, g, bl);
      if (m < 1) { leds[i].style.background = ''; continue; }
      const k = Math.min(255, 255 * Math.pow(m / 255, 0.55)) / m;
      r = Math.min(255, r * k); g = Math.min(255, g * k); bl = Math.min(255, bl * k);
      const a = Math.min(1, m / 255 * 1.6 + 0.15);
      leds[i].style.background = `radial-gradient(ellipse 70% 95% at 50% 50%, rgba(${r|0},${g|0},${bl|0},${a}) 0, rgba(${r|0},${g|0},${bl|0},${a * 0.55}) 45%, rgba(${r|0},${g|0},${bl|0},0) 100%)`;
    }
    window.FunkiSim?.glow3d?.(b);
  },
  state() { renderCreds(); },
  portal(p) { $('#pwifi').hidden = !p || portalOpen; if (!p) closePortal(); else if (portalOpen) renderPortal(); },
});
export { dev };

function drawLcd() {
  const b = dev.lcdBytes();
  if (b) {
    const d = img.data;
    for (let i = 0, j = 0; i < 57600; i++, j += 4) {
      const v = (b[i * 2] << 8) | b[i * 2 + 1];
      d[j] = (v >> 8) & 0xf8 | (v >> 13); d[j + 1] = (v >> 3) & 0xfc | ((v >> 9) & 3); d[j + 2] = (v << 3) & 0xf8 | ((v >> 2) & 7); d[j + 3] = 255;
    }
    lcx.putImageData(img, 0, 0);
    lcd.style.filter = `brightness(${Math.min(1, dev.backlight / 200).toFixed(2)})`;
  } else { lcx.fillStyle = '#000'; lcx.fillRect(0, 0, 240, 240); }
  requestAnimationFrame(drawLcd);
}
requestAnimationFrame(drawLcd);
window.FunkiSim.lcdCanvas = lcd;

// ---------- Tasten ----------
const keyEl = { A: $('#kA'), B: $('#kB') };
function press(k, down) { keyEl[k].classList.toggle('down', down); dev.press(k, down); }
for (const k of ['A', 'B']) {
  const el = keyEl[k];
  el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.setPointerCapture(e.pointerId); press(k, true); });
  for (const t of ['pointerup', 'pointercancel']) el.addEventListener(t, () => press(k, false));
  el.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); press(k, true); } });
  el.addEventListener('keyup', (e) => { if (e.key === ' ' || e.key === 'Enter') press(k, false); });
}
addEventListener('keydown', (e) => { if (e.repeat || e.target.closest?.('input,textarea')) return; const k = e.key.toUpperCase(); if ((k === 'A' || k === 'B') && !$('#v-simulation').hidden) press(k, true); });
addEventListener('keyup', (e) => { const k = e.key.toUpperCase(); if (k === 'A' || k === 'B') press(k, false); });
const hold = (keys, ms) => { keys.forEach((k, i) => setTimeout(() => press(k, true), i * 30)); setTimeout(() => keys.forEach((k) => press(k, false)), ms); };
$('#abShort').onclick = () => hold(['A', 'B'], 300);
$('#abLong').onclick = () => hold(['A', 'B'], 2400);
$('#aLong').onclick = () => hold(['A'], 1000);
$('#bLong').onclick = () => hold(['B'], 1000);

const HELP = {
  Gesicht: '<b>A</b> öffnet neue Post (oder die letzte), <b>A lang</b> Archiv, <b>B</b> nicken, <b>B lang</b> Herzaugen, <b>A+B</b> Status.',
  Intro: 'Funki spielt das Gefühl der Nachricht, dann kommt das Bild. <b>A</b> springt direkt hin.',
  Nachricht: '<b>B</b> = gelesen (Absender sieht es), <b>B lang</b> = Reaktion, <b>A</b> = nächste neue, <b>A lang</b> = Archiv.',
  Archiv: '<b>A</b> älter, <b>B</b> neuer, <b>B lang</b> Reaktion, <b>A lang</b> zurück zum Gesicht.',
  Reaktion: '<b>A</b> wählt Herz, Super, Lachen oder Kuss, <b>B</b> schickt, <b>A lang</b> zurück.',
  Status: 'Statusseite: Fehlercode, Adresse, WLAN, Server, Post, Speicher. Jede Taste geht zurück.',
  Setup: 'Funki wartet auf die Einrichtung: am Handy oben „Funki-Setup“ verbinden.',
  Schlaf: 'Funki schläft (nach 60 s ohne Taste). Die erste Taste weckt ihn nur.',
};
function showMeaning() { $('#meaning').innerHTML = `<b>${esc(mode)}</b> · ${HELP[mode] || ''}`; }

// ---------- Umgebung ----------
const kickDevice = () => broker.kick((c) => c.id.startsWith('funki-'));
const kickAll = () => broker.kick(() => true);
$('#wPower').onchange = (e) => (e.target.checked ? dev.powerOn() : dev.powerOff());
$('#wRouter').onchange = (e) => { world.wifi.on = e.target.checked; dev.wifiCheck(); };
$('#wNet').onchange = (e) => { world.internet = e.target.checked; if (!world.internet) kickDevice(); };
$('#wServer').onchange = (e) => { broker.cfg.online = e.target.checked; if (!e.target.checked) { kickAll(); for (const s of webSockets) s.drop(); } };
$('#wPass').onchange = (e) => { broker.cfg.pass = e.target.checked ? 'neues-passwort-9' : SIM.pass; if (e.target.checked) { kickAll(); for (const s of webSockets) s.drop(); } renderCreds(); };
$('#wFlash').onchange = (e) => { dev.fsBroken = e.target.checked; $('#scNote').textContent = e.target.checked ? 'Speicher gilt ab dem nächsten Start als defekt: Stecker kurz ziehen.' : ''; };
$('#wPhone').onchange = (e) => { world.phoneOnline = e.target.checked; $('#pnet').textContent = e.target.checked ? '5G' : 'kein Netz'; if (!e.target.checked) for (const s of webSockets) s.drop(); };

// ---------- Ausgangslage ----------
function resetWorld() {
  for (const [id, v] of [['wRouter', 1], ['wNet', 1], ['wServer', 1], ['wPass', 0], ['wFlash', 0], ['wPhone', 1], ['wPower', 1]]) $('#' + id).checked = !!v;
  Object.assign(world, { internet: true, phoneOnline: true }); world.wifi.on = true;
  Object.assign(broker.cfg, { online: true, pass: SIM.pass });
  dev.fsBroken = false;
  kickAll();
  broker.retained.clear();
  $('#pnet').textContent = '5G';
  serialBuf = ''; $('#mqtt').textContent = '';
}
function scenario(kind) {
  dev.powerOff();
  resetWorld();
  dev.files.clear();
  try { localStorage.removeItem('funki.seenHist'); } catch {}
  if (kind === 'ready') {
    dev.prefs = { funki: { name: SIM.devName, id: SIM.devId, host: SIM.host, port: 8883, user: SIM.user, pass: SIM.pass, pfx: SIM.pfx } };
    dev.wifiCreds = { ssid: SIM.ssid, pass: SIM.wpass };
    publishCfg();
    try { localStorage.setItem('funki.settings', JSON.stringify({ v: 2, ...FAM, me: { id: 'oma-opa', name: '' }, funkis: FUNKIS })); } catch {}
    $('#scNote').textContent = 'Funki „Küche“ ist im WLAN und am Server. Das Handy gehört zu „Oma & Opa“. Schick der Küche etwas!';
  } else {
    dev.prefs = {}; dev.wifiCreds = null;
    try { localStorage.removeItem('funki.settings'); } catch {}
    $('#scNote').textContent = 'Wie frisch geflasht: Funki öffnet „Funki-Setup“ (dort den Funki-Code einfügen). Am Handy: unten „QR-Code scannen“.';
  }
  closePortal();
  $('#site').src = 'site/index.html?' + Date.now();
  dev.powerOn();
  renderCreds();
}
$('#scReady').onclick = () => scenario('ready');
$('#scNew').onclick = () => scenario('new');

// ---------- Zugangsdaten ----------
function renderCreds() {
  const rows = [['Heim-WLAN', SIM.ssid], ['WLAN-Passwort', SIM.wpass], ['Funki-Code (Küche)', funkiCode()], ['Server', SIM.host],
    ['Benutzer', SIM.user], ['Passwort', broker.cfg.pass], ['Familien-Kennung', SIM.pfx]];
  $('#creds').innerHTML = rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('') +
    '<dd style="grid-column:1/-1;margin-top:8px"><button type="button" class="chip" id="fillSite">QR-Code von „Oma &amp; Opa“ scannen</button></dd>';
  $('#fillSite').onclick = scanQr;
}
// Handy scannt den QR-Code hinten am Funki: Website öffnet sich fertig eingerichtet
function scanQr() {
  if (!broker.retained.has(SIM.pfx + '/cfg')) publishCfg();   // die Familie wurde vorher schon eingerichtet
  $('#site').src = 'site/index.html?' + Date.now() + '#' + qrFragment();
}

// ---------- Einrichtungsseite "Funki-Setup" auf dem Handy ----------
let portalOpen = false, portalPage = 'main';
$('#joinAp').onclick = () => { portalOpen = true; portalPage = 'main'; $('#pwifi').hidden = true; renderPortal(); };
function closePortal() { portalOpen = false; $('#portal').hidden = true; $('#pwifi').hidden = !dev.portal; }
function renderPortal() {
  const p = dev.portal, el = $('#portal');
  if (!p) return closePortal();
  el.hidden = false;
  const head = `<div class="url"><span>192.168.4.1</span><button type="button" data-a="leave">WLAN trennen</button></div>`;
  if (portalPage === 'main') {
    el.innerHTML = head + `<div class="pg"><h1>${esc(p.def.title)}</h1><p class="sm">${esc(p.ap)}</p>
      <button class="w" type="button" data-a="wifi">Configure WiFi</button><button class="w" type="button" data-a="exit">Exit</button>
      <p class="sm">Nachgebaut wie WiFiManager. Felder und Texte kommen aus der Firmware.</p></div>`;
  } else if (portalPage === 'wifi') {
    const nets = [[SIM.ssid, 82], ['FRITZ!Box 7530 RT', 44], ['Vodafone-2A4C', 30]];
    const fields = p.def.params.map((q) => q.html ? q.html : `<label for="pp_${esc(q.id)}">${q.label}</label><input id="pp_${esc(q.id)}" data-id="${esc(q.id)}" maxlength="${q.len}" value="${esc(q.value)}" ${/password/.test(q.custom) ? 'type="password"' : /number/.test(q.custom) ? 'type="number"' : ''}>`).join('');
    el.innerHTML = head + `<div class="pg"><h1>${esc(p.def.title)}</h1>
      ${nets.map(([n, q]) => `<div class="net" data-ssid="${esc(n)}"><span>${esc(n)}</span><span>${q} %</span></div>`).join('')}
      <form id="wmForm"><label for="pw_s">SSID</label><input id="pw_s" autocomplete="off"><label for="pw_p">Password</label><input id="pw_p" type="password">
      ${fields}<button class="w" type="submit">Save</button>
      <button class="w" type="button" data-a="fill" style="background:#444">Simulations-Daten eintragen</button></form></div>`;
    el.querySelectorAll('.net').forEach((n) => (n.onclick = () => { $('#pw_s').value = n.dataset.ssid; $('#pw_p').focus(); }));
    $('#wmForm').onsubmit = (e) => {
      e.preventDefault();
      const v = { _wm_ssid: $('#pw_s').value, _wm_pass: $('#pw_p').value };
      el.querySelectorAll('input[data-id]').forEach((i) => (v[i.dataset.id] = i.value));
      dev.portalSubmit(v);
      portalPage = 'saved'; renderPortal();
    };
  } else {
    el.innerHTML = head + `<div class="pg"><h1>${esc(p.def.title)}</h1><div class="msg">Saving Credentials<br>Trying to connect Funki to network.<br>If it fails reconnect to AP to try again</div></div>`;
  }
  el.querySelectorAll('[data-a]').forEach((b) => (b.onclick = () => {
    const a = b.dataset.a;
    if (a === 'leave') closePortal();
    else if (a === 'wifi') { portalPage = 'wifi'; renderPortal(); }
    else if (a === 'exit') { dev.portalSubmit({ _wm_exit: 1 }); closePortal(); }
    else if (a === 'fill') {
      $('#pw_s').value = SIM.ssid; $('#pw_p').value = SIM.wpass;
      const v = { code: funkiCode() };
      for (const [k, x] of Object.entries(v)) { const i = el.querySelector(`input[data-id="${k}"]`); if (i) i.value = x; }
    }
  }));
}

// ---------- MQTT-Protokoll ----------
const who = (id) => (id || '').startsWith('funki-') ? 'Funki' : (id || '').startsWith('web-') ? 'Handy' : (id || '').startsWith('mqttjs_') ? 'Handy (Verbindungstest)' : id || '?';
broker.listeners.add((e) => {
  const t = (e.topic || '').replace(SIM.pfx + '/', '');
  let line = '';
  if (e.k === 'connect') line = `${who(e.who)} meldet sich an${e.rc ? ` → abgelehnt (Code ${e.rc}, ${e.rc === 4 ? 'Passwort falsch' : 'nicht erlaubt'})` : ''}`;
  else if (e.k === 'sub') line = `${who(e.who)} abonniert ${e.topics.map((x) => x.replace(SIM.pfx + '/', '')).join(', ')}`;
  else if (e.k === 'pub') {
    let info = e.size ? `${e.size} B` : 'leer (löschen)';
    if (e.size && e.size < 300) { try { const j = new TextDecoder().decode(e.payload); if (j[0] === '{') info = j; } catch {} }
    else if (e.size && t.startsWith('inbox/')) info = `${(e.size / 1024).toFixed(1)} KB (Kopfzeile + JPEG)`;
    else if (e.size && t.startsWith('log/')) info = `${(e.size / 1024).toFixed(1)} KB (Verlauf mit Mini-Bild)`;
    line = `${who(e.who)} → ${t}${e.retain ? ' [retained]' : ''}: ${info}`;
  } else if (e.k === 'will') line = `Verbindung zu ${who(e.who)} abgerissen → Last Will ${t}`;
  else if (e.k === 'close') line = `${who(e.who)} getrennt${e.abrupt ? '' : ' (sauber)'}`;
  if (!line) return;
  const el = $('#mqtt'), d = new Date();
  el.textContent = (el.textContent + `${d.toTimeString().slice(0, 8)} ${line}\n`).slice(-30000);
  el.scrollTop = el.scrollHeight;
});

// ---------- Ansichten ----------
function route() {
  const v = ['simulation', 'modell', 'echt'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'simulation';
  for (const s of document.querySelectorAll('.view')) s.hidden = s.id !== 'v-' + v;
  for (const a of document.querySelectorAll('.tabs a')) a.setAttribute('aria-selected', a.dataset.v === v);
  if (v === 'modell') import('./model/viewer.js').then((m) => m.show?.()).catch(() => {});
}
addEventListener('hashchange', route);
route();
setInterval(() => ($('#pclock').textContent = new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })), 10000);
$('#pclock').textContent = new Date().toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
fetch('sim/build.json').then((r) => r.json()).then((b) => ($('#buildinfo').textContent = `Firmware-Stand: Commit ${b.commit} vom ${b.date}, übersetzt am ${b.built}. Glowbar-Legende und Fehlercodes kommen direkt aus docs/glow.js (${LEGEND.length} Zustände, ${ERRORS.length} Fehlercodes).`)).catch(() => {});

scenario('ready');
