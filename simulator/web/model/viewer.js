// Funki-Vorschau: 3D-Modell aus den echten FreeCAD-Daten (Funki_Pult.FCStd, exportiert mit export_model.py)
// plus Verkabelung und gelötete Platinchen nach der Bauanleitung.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { buildWiring, BOARD_INFO } from './wiring.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let started = false;
export function show() { if (!started) { started = true; init(); } else resize(); }

// ---------- Gruppen für die Liste, Explosion und Infos ----------
const N = new THREE.Vector3(0, -Math.sin(48.2 * Math.PI / 180), Math.cos(48.2 * Math.PI / 180));   // Normale der Schräge
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const UI = [
  // key, Name, Kategorie, Explosion (Basis + Zusatz), Info
  ['haube', 'Haube (dunkelgrün)', 'druck', [V(0, 0, 45)], 'Oberteil, kopfüber gedruckt. Trägt Frontplatte mit Display, Glowbar-Diffusor mit Stick und die Taster-Platine. Wird von unten mit 4 × M2 × 8 Zylinderkopf (in Senkbohrungen) ans Chassis geschraubt.'],
  ['chassis', 'Chassis: Boden + Rückwand (grau)', 'druck', [V(0, 0, 0)], 'Unterteil mit Rückwand in einem Stück. Hier liegen XIAO, Antenne und das LED-Platinchen. Die Rückwand gleitet in die Nut der Haube.'],
  ['front', 'Frontplatte mit Einlagen', 'druck', [V(0, 0, 45), N.clone().multiplyScalar(30)], 'Frontplatte (schwarz) mit Einlagen „funki bot“ (orange) und „fk-1“ (weiß), Gitter C4 mit oranger Hinterlegung. Bündig in der Vertiefung der Schräge, 4 × M2 × 8 Zylinderkopf, die Köpfe sitzen sichtbar oben auf.'],
  ['diffusor', 'Diffusor (Translucent PETG)', 'druck', [V(0, 0, 45), V(0, -30, 0)], 'Streut das Licht der 8 LEDs zur Glowbar. Der Stick ist mit 2 Schrauben daran befestigt; beides wird von unten in die Schienen der Haube geschoben.'],
  ['tasten', 'Tastenkappen A (orange) + B (weiß)', 'druck', [V(0, 0, 45), V(0, 0, 16)], 'Werden von innen durch den Deckel gesteckt und drücken auf die Stößel der Taster.'],
  ['klemme', 'XIAO-Klemme (schwarz)', 'druck', [V(0, 0, 18)], 'Hält den XIAO ohne Kleber: Nase vor der USB-Buchse, 2 × M2 × 6.'],
  ['qr', 'QR-Schild hinten (grau + orange)', 'druck', [V(0, 18, 0)], 'Wird von hinten in die Tasche der Rückwand gedrückt. Führt zur Funki-Website.'],
  ['display', 'Display 1,3" ST7789 + Stecker', 'kauf', [V(0, 0, 45), N.clone().multiplyScalar(15)], 'Waveshare 1,3" IPS 240 × 240. Hinten der 8-polige PH2.0-Stecker mit dem Display-Kabel (auf 14 cm gekürzt).'],
  ['stick', 'NeoPixel-Stick 8 × WS2812', 'kauf', [V(0, 0, 45), V(0, -16, 0)], 'Die Glowbar. Wird links am Eingang (DIN) angelötet: 5V, DIN, GND.'],
  ['xiao', 'XIAO ESP32-C3', 'kauf', [V(0, 0, 8)], 'Das Gehirn. Alle Kabel werden direkt auf seine Pads gelötet (11 Lötstellen).'],
  ['antenne', 'WLAN-Antenne (FPC)', 'kauf', [V(0, 8, 0)], 'Klebt innen an der Rückwand. Das Kabel läuft im Bogen zur U.FL-Buchse vorne auf dem XIAO (Stecker nur aufdrücken, er klickt).'],
  ['taster', 'Taster A + B auf Taster-Platine', 'kauf', [V(0, 0, 45), V(0, 0, -12)], 'Zwei 6 × 6-mm-Taster auf einem Lochraster-Streifen 21 × 4, hängt an 2 Domen unter dem Deckel.'],
  ['ledboard', 'LED-Platinchen (Diode, 330 Ω, Elko)', 'kauf', [V(0, 0, 12)], 'Lochraster 8 × 6 im Chassis: Diode 1N4001 (B2→B6, Ring bei B6), Widerstand 330 Ω (D2–D6), Elko 100 µF (+ E7, – F7).'],
  ['usb', 'USB-C-Stecker (Platzbedarf)', 'kauf', [V(0, 26, 0)], 'Nur zum Prüfen, ob ein dicker Stecker durch die Rückwand passt.'],
  ['schrauben', 'Schrauben + Einschmelzmuttern', 'norm', null, 'Ruthex-Einschmelzmuttern M2 × 4 und nur Zylinderkopfschrauben M2 (DIN 912) aus einem Sortiment: M2 × 8, × 6, × 5.'],
  ['kabel', 'Kabel (Litze rot/schwarz/gelb + Display-Kabel)', 'wire', null, 'Nach Bauanleitung Etappe 3. Klick auf ein Kabel zeigt Start, Ziel und geplante Länge.'],
];
const UIMAP = Object.fromEntries(UI.map((u) => [u[0], u]));
function uiKey(p) {
  const n = p.name, g = p.group;
  if (n === 'Haube') return 'haube';
  if (n === 'Chassis') return 'chassis';
  if (['Frontplatte', 'Einlage_Orange', 'Einlage_Weiss', 'Gitter_Hinterlegung'].includes(n)) return 'front';
  if (n === 'Diffusor') return 'diffusor';
  if (n.startsWith('Taste_')) return 'tasten';
  if (n === 'XIAO_Klemme') return 'klemme';
  if (n.startsWith('QR_')) return 'qr';
  if (n === 'Lochraster_LED' || ['Diode_1N4001', 'Widerstand_330R', 'Elko_100uF'].includes(g)) return 'ledboard';
  if (n === 'Lochraster_Taster' || g === 'Taster_A' || g === 'Taster_B') return 'taster';
  return { Display_auf_Schraege: 'display', NeoPixel_Stick: 'stick', XIAO_ESP32C001: 'xiao', WLAN_Antenne: 'antenne', Antennenleitung: 'antenne', USB_C_Stecker_gesteckt: 'usb', Normteile: 'schrauben', Normteile_Schraege: 'schrauben' }[g] || 'schrauben';
}
// Schrauben/Muttern explodieren mit dem Teil, in dem sie sitzen
function hostKey(p) {
  const n = p.name;
  const map = [['M25_Haube', 'haube'], ['M2_Haube', 'haube'], ['S_Frontplatte', 'front', V(0, 0, 0).add(N.clone().multiplyScalar(14))], ['S_LCD', 'display', N.clone().multiplyScalar(8)],
    ['S_Tasterplatine', 'taster', V(0, 0, -8)], ['M2_Chassis', 'chassis'], ['S_Klemme', 'klemme', V(0, 0, 10)], ['S_LED', 'ledboard', V(0, 0, 10)], ['S_Stick', 'stick', V(0, -6, 0)], ['S_Boden', 'boden']];
  for (const [pre, k, extra] of map) if (n.startsWith(pre)) return [k, extra];
  return [uiKey(p)];
}
function explodeVec(key, extra) {
  if (key === 'boden') return V(0, 0, -14);
  const u = UIMAP[key];
  const v = V(0, 0, 0);
  if (u && u[3]) for (const x of u[3]) v.add(x);
  if (extra) v.add(extra);
  return v;
}

// ---------- Szene ----------
let renderer, scene, camera, controls, root, meshes = [], byKey = {}, clip, wiring, lcdTex, ledMeshes = [], diffMesh, sel = null, explode = 0;
const state = { glass: new Set(), hidden: new Set(['usb']), wires: true, live: true, cut: 'none', cutPos: 0.5, cutFlip: false };

function ui() {
  const host = $('#v-modell');
  host.innerHTML = `
  <div class="m3">
    <div class="m3view"><canvas id="m3c"></canvas>
      <div class="m3load" id="m3load">Lade 3D-Daten …</div>
      <div class="m3hint">Ziehen = drehen · Rechts/zwei Finger = schieben · Rad = zoomen · Klick = Teil-Info</div>
      <div class="m3info" id="m3info" hidden></div>
    </div>
    <aside class="m3side">
      <div class="card"><h3>Ansicht</h3><div class="m3btns" id="m3cams">
        <button data-c="iso">Schräg</button><button data-c="front">Vorne</button><button data-c="back">Hinten</button><button data-c="top">Oben</button><button data-c="bottom">Unten</button>
        <button data-c="led">LED-Platinchen</button><button data-c="ledb">Platinchen unten</button><button data-c="tast">Taster-Platine</button><button data-c="xiao">XIAO</button></div></div>
      <div class="card"><h3>Auseinanderziehen</h3><input type="range" id="m3exp" min="0" max="1" step="0.01" value="0" aria-label="Explosion">
        <label class="sw"><input type="checkbox" id="m3glass"><span>Gehäuse durchsichtig</span></label>
        <label class="sw"><input type="checkbox" id="m3wires" checked><span>Kabel zeigen</span></label>
        <label class="sw"><input type="checkbox" id="m3live" checked><span>Display + Glowbar live aus der Simulation</span></label></div>
      <div class="card"><h3>Schnitt</h3><div class="m3btns" id="m3cut"><button data-x="none" aria-pressed="true">Aus</button><button data-x="x">Links/Rechts</button><button data-x="y">Vorne/Hinten</button><button data-x="z">Oben/Unten</button></div>
        <input type="range" id="m3cutpos" min="0" max="1" step="0.005" value="0.5" aria-label="Schnitt-Position" disabled>
        <label class="sw"><input type="checkbox" id="m3flip"><span>andere Seite zeigen</span></label></div>
      <div class="card"><h3>Teile</h3><p class="note">Häkchen = sichtbar, ◐ = durchsichtig, Name = hinzoomen.</p><ul class="m3list" id="m3list"></ul></div>
      <p class="note" id="m3src"></p>
    </aside>
  </div>`;
}

async function loadModel() {
  const base = new URL('./', import.meta.url);
  const meta = await (await fetch(new URL('model.json', base))).json();
  // Im Artifact liegt das Modell als Base64-Text (model.b64.txt), lokal als model.bin.gz
  const b64 = document.documentElement.dataset.model === 'b64';
  const res = await fetch(new URL(b64 ? 'model.b64.txt' : 'model.bin.gz', base));
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const total = +res.headers.get('content-length') || 0;
  let got = 0;
  const counter = new TransformStream({ transform(ch, c) { got += ch.length; $('#m3load').textContent = `Lade 3D-Daten … ${(got / 1048576).toFixed(1)} MB${total ? ' von ' + (total / 1048576).toFixed(1) : ''}`; c.enqueue(ch); } });
  let body = res.body.pipeThrough(counter);
  if (b64) {
    const txt = await new Response(body).text(), bin = Uint8Array.from(atob(txt.replace(/\s+/g, '')), (c) => c.charCodeAt(0));
    body = new Blob([bin]).stream();
  }
  const buf = await new Response(body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  return { meta, buf };
}

function mat(p) {
  const [r, g, b] = p.color;
  const metal = /Draehte|Beine|Blech|Zunge|Loetstelle|U\.FL|USB-C|Quarz/.test(p.label + p.name) || (r > 0.7 && g > 0.7 && b > 0.7 && p.kind === 'kauf' && /Pads|Loetaugen|Stifte/.test(p.name));
  const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(r, g, b).convertSRGBToLinear(), roughness: p.kind === 'druck' ? 0.82 : metal ? 0.35 : 0.55, metalness: metal ? 0.8 : 0.02, side: THREE.DoubleSide, clippingPlanes: [clip] });
  if (p.alpha < 1) { m.transparent = true; m.opacity = 0.62; m.roughness = 0.35; m.depthWrite = false; }
  return m;
}

async function init() {
  ui();
  const canvas = $('#m3c');
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.localClippingEnabled = true;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  scene = new THREE.Scene();
  scene.background = new THREE.Color('#0d1320');
  camera = new THREE.PerspectiveCamera(35, 1, 1, 3000);
  camera.up.set(0, 0, 1);
  controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  clip = new THREE.Plane(V(0, 0, -1), 1e6);
  scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x30281e, 1.4));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(-80, -140, 200); scene.add(sun);
  const fill = new THREE.DirectionalLight(0xffe2c0, 0.8); fill.position.set(160, 120, 60); scene.add(fill);
  const grid = new THREE.GridHelper(300, 30, 0x2a3550, 0x1a2236); grid.rotation.x = Math.PI / 2; grid.position.set(36, 25, -0.2); scene.add(grid);
  root = new THREE.Group(); scene.add(root);
  addEventListener('resize', resize);
  resize();
  setCam('iso', true);
  animate();
  let data;
  try { data = await loadModel(); } catch (e) { $('#m3load').textContent = 'Konnte das 3D-Modell nicht laden: ' + e.message; return; }
  const { meta, buf } = data;
  $('#m3src').textContent = `Quelle: ${meta.source} (FreeCAD 26.3), ${meta.parts.length} Teile, Toleranz ${meta.tol} mm.`;
  for (const p of meta.parts) {
    const pos = new Float32Array(buf, p.pos[0], p.pos[1]);
    const idx = new Uint32Array(buf, p.idx[0], p.idx[1]);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat(p));
    const key = uiKey(p), [host, extra] = hostKey(p);
    m.userData = { part: p, key, explode: explodeVec(host, extra), base: V(0, 0, 0) };
    if (p.name === 'Lochraster_LED' || p.name === 'Lochraster_Taster') m.visible = false;    // ersetzt durch Platinen mit Löchern (wiring.js)
    if (/^Ader_/.test(p.label) || (p.group === 'Display_auf_Schraege' && /Feature0(1[89]|2[0-5])$/.test(p.name))) m.userData.ader = +p.name.slice(-2) - 17;
    if (p.name === 'Part__Feature014') m.userData.active = true;
    if (/Part__Feature0(4[3-9]|50)$/.test(p.name)) { m.userData.led = +p.name.slice(-2) - 43; ledMeshes[m.userData.led] = m; }
    if (p.name === 'Diffusor') diffMesh = m;
    meshes.push(m); (byKey[key] ||= []).push(m); root.add(m);
  }
  placeLedBoardParts();
  setupLcd();
  wiring = buildWiring(THREE, meta, byKey, clip);
  root.add(wiring.group);
  for (const w of wiring.items) { w.mesh.userData.key = 'kabel'; (byKey.kabel ||= []).push(w.mesh); }
  for (const b of wiring.boards) { b.group.userData.key = b.key; (byKey[b.key] ||= []).push(b.group); for (const c of b.group.children) c.userData.key = b.key; }
  $('#m3load').hidden = true;
  wire();
  applyState();
  if (window.FunkiSim) window.FunkiSim.glow3d = glow3d;
}

// Diode, Widerstand und Elko an die Löcher aus der Bauanleitung setzen (das FreeCAD-Modell zeigt sie nur ungefähr)
function placeLedBoardParts() {
  const hole = (col, row) => V(10 + 1.27 + (col - 1) * 2.54, 18 + 1.27 + 'ABCDEF'.indexOf(row) * 2.54, 9);
  for (const m of byKey.ledboard || []) {
    const g = m.userData.part.group;
    if (g === 'Diode_1N4001') { const c = hole(2, 'B').add(hole(6, 'B')).multiplyScalar(0.5); m.position.add(V(c.x - 17.08, c.y - 23.0, 0)); }
    if (g === 'Widerstand_330R') { const c = hole(2, 'D').add(hole(6, 'D')).multiplyScalar(0.5); m.position.add(V(c.x - 17.08, c.y - 27.0, 0)); }
    if (g === 'Elko_100uF') {   // um 90° drehen: Minus (Streifen) nach hinten zu F7
      const c = hole(7, 'E').add(hole(7, 'F')).multiplyScalar(0.5);
      m.geometry.translate(-26.5, -29.0, 0); m.geometry.rotateZ(-Math.PI / 2); m.geometry.translate(c.x, c.y, 0); m.geometry.computeBoundingSphere();
    }
    m.userData.base = m.position.clone();
  }
}

// Display: aktive Fläche bekommt das Bild aus der Simulation
function setupLcd() {
  const act = meshes.find((m) => m.userData.active);
  if (!act) return;
  const q = new THREE.Quaternion(0.40817, 0, 0, 0.912906);   // Lage des Displays auf der Schräge (aus model.json)
  const inv = q.clone().invert(), p = act.geometry.attributes.position, v = new THREE.Vector3();
  const lo = V(1e9, 1e9, 1e9), hi = V(-1e9, -1e9, -1e9);
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyQuaternion(inv); lo.min(v); hi.max(v); }
  const w = hi.x - lo.x, h = hi.y - lo.y;
  const geo = new THREE.PlaneGeometry(w, h);
  const c = V((lo.x + hi.x) / 2, (lo.y + hi.y) / 2, hi.z + 0.05).applyQuaternion(q);
  lcdTex = new THREE.CanvasTexture(window.FunkiSim?.lcdCanvas || document.createElement('canvas'));
  lcdTex.colorSpace = THREE.SRGBColorSpace;
  const screen = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: lcdTex, clippingPlanes: [clip], toneMapped: false }));
  screen.quaternion.copy(q); screen.position.copy(c);
  screen.userData = { part: act.userData.part, key: 'display', explode: act.userData.explode, base: c.clone(), screen: true };
  act.visible = false;
  meshes.push(screen); byKey.display.push(screen); root.add(screen);
}

function glow3d(b) {
  if (!state.live) return;
  let sr = 0, sg = 0, sb = 0;
  for (let i = 0; i < 8; i++) {
    const m = ledMeshes[i]; if (!m) continue;
    const r = Math.min(1, b[i * 3] / 40), g = Math.min(1, b[i * 3 + 1] / 40), bl = Math.min(1, b[i * 3 + 2] / 40);
    m.material.emissive.setRGB(r, g, bl); m.material.emissiveIntensity = 3;
    sr += r; sg += g; sb += bl;
  }
  if (diffMesh) { diffMesh.material.emissive.setRGB(sr / 8, sg / 8, sb / 8); diffMesh.material.emissiveIntensity = 1.6; }
}

// ---------- Bedienung ----------
function wire() {
  $('#m3cams').onclick = (e) => { const b = e.target.closest('button'); if (b) setCam(b.dataset.c); };
  $('#m3exp').oninput = (e) => { explode = +e.target.value; applyExplode(); };
  $('#m3glass').onchange = (e) => { for (const k of ['haube', 'chassis']) e.target.checked ? state.glass.add(k) : state.glass.delete(k); applyState(); };
  $('#m3wires').onchange = (e) => { state.wires = e.target.checked; e.target.checked ? state.hidden.delete('kabel') : state.hidden.add('kabel'); applyState(); };
  $('#m3live').onchange = (e) => { state.live = e.target.checked; if (!state.live) { for (const m of ledMeshes) m?.material.emissive.setRGB(0, 0, 0); diffMesh?.material.emissive.setRGB(0, 0, 0); } };
  $('#m3cut').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; state.cut = b.dataset.x; for (const x of $('#m3cut').children) x.setAttribute('aria-pressed', x === b); $('#m3cutpos').disabled = state.cut === 'none'; applyCut(); };
  $('#m3cutpos').oninput = (e) => { state.cutPos = +e.target.value; applyCut(); };
  $('#m3flip').onchange = (e) => { state.cutFlip = e.target.checked; applyCut(); };
  $('#m3list').innerHTML = UI.map(([k, name, cat]) => `<li data-k="${k}"><input type="checkbox" aria-label="${esc(name)} zeigen" ${state.hidden.has(k) ? '' : 'checked'}><button class="gl" title="durchsichtig" aria-label="${esc(name)} durchsichtig">◐</button><button class="nm">${esc(name)}</button><span class="cat c-${cat}">${{ druck: 'Druck', kauf: 'Kauf', norm: 'Norm', wire: 'Kabel' }[cat]}</span></li>`).join('');
  $('#m3list').onclick = (e) => {
    const li = e.target.closest('li'); if (!li) return;
    const k = li.dataset.k;
    if (e.target.matches('input')) { e.target.checked ? state.hidden.delete(k) : state.hidden.add(k); if (k === 'kabel') $('#m3wires').checked = e.target.checked; applyState(); }
    else if (e.target.matches('.gl')) { state.glass.has(k) ? state.glass.delete(k) : state.glass.add(k); applyState(); }
    else if (e.target.matches('.nm')) { focusKey(k); select(byKey[k]?.[0]); }
  };
  // Klick = auswählen (nicht beim Drehen)
  let down = null;
  renderer.domElement.addEventListener('pointerdown', (e) => (down = [e.clientX, e.clientY]));
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return;
    const r = renderer.domElement.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1), camera);
    const hits = ray.intersectObjects([...meshes, ...wiring.items.map((w) => w.mesh), ...wiring.boards.flatMap((b) => b.group.children)], false)
      .filter((h) => h.object.visible && isVisible(h.object) && (state.cut === 'none' || clip.distanceToPoint(h.point) >= 0) && !(state.glass.has(h.object.userData.key) && h.object.userData.key !== 'kabel'));
    select(hits[0]?.object || null);
  });
}
function isVisible(o) { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; }

function applyState() {
  for (const m of meshes) {
    const k = m.userData.key;
    if (m.userData.hideAlways) { m.visible = false; continue; }
    if (!(m.userData.part?.name === 'Lochraster_LED' || m.userData.part?.name === 'Lochraster_Taster' || (m.userData.part?.name === 'Part__Feature014' && !m.userData.screen))) m.visible = !state.hidden.has(k);
    const g = state.glass.has(k);
    if (m.userData.screen) continue;
    const p = m.userData.part, a = p.alpha < 1;
    m.material.transparent = g || a; m.material.opacity = g ? 0.16 : a ? 0.62 : 1; m.material.depthWrite = !(g || a);
  }
  if (wiring) {
    for (const w of wiring.items) w.mesh.visible = !state.hidden.has('kabel');
    for (const b of wiring.boards) { b.group.visible = !state.hidden.has(b.key); for (const c of b.group.children) { c.material.transparent = state.glass.has(b.key); c.material.opacity = state.glass.has(b.key) ? 0.25 : 1; } }
  }
  for (const li of $('#m3list').children) { const k = li.dataset.k; li.querySelector('input').checked = !state.hidden.has(k); li.classList.toggle('gl-on', state.glass.has(k)); }
}

function applyExplode() {
  for (const m of meshes) m.position.copy(m.userData.base).addScaledVector(m.userData.explode, explode);
  wiring?.update(explode);
}

let bbAll = null;
function bounds() { if (!bbAll) bbAll = new THREE.Box3(V(0, 0, 0), V(72, 50, 60)); return bbAll; }
function applyCut() {
  const b = bounds(), ax = state.cut;
  if (ax === 'none') { clip.set(V(0, 0, -1), 1e6); return; }
  const i = { x: 0, y: 1, z: 2 }[ax], lo = b.min.getComponent(i) - 2, hi = b.max.getComponent(i) + 2;
  const pos = lo + (hi - lo) * state.cutPos;
  const n = V(0, 0, 0); n.setComponent(i, state.cutFlip ? 1 : -1);
  clip.set(n, state.cutFlip ? -pos : pos);
}

const CAMS = {
  iso: [V(-70, -150, 110), V(36, 25, 26), 1], front: [V(36, -190, 40), V(36, 25, 28), 1], back: [V(36, 230, 50), V(36, 25, 28), 1],
  top: [V(36, 24, 240), V(36, 25, 20), 1], bottom: [V(36, 10, -190), V(36, 25, 20), 1],
  // Innen-Ansichten: blenden aus, was im Weg ist
  led: [V(2, -6, 70), V(22, 26, 9), 0, ['haube', 'front', 'display', 'tasten', 'taster', 'diffusor'], ['chassis']],
  ledb: [V(14, 12, -50), V(20, 26, 8), 0, ['haube', 'front', 'display', 'tasten', 'taster', 'diffusor', 'xiao', 'klemme'], ['chassis']],
  tast: [V(36, 20, 2), V(36, 41, 43), 0, ['chassis', 'front', 'display', 'diffusor', 'stick', 'xiao', 'klemme', 'ledboard', 'antenne', 'qr'], ['haube']],
  xiao: [V(36, 8, 70), V(47, 35, 7), 0, ['haube', 'front', 'display', 'tasten', 'taster', 'diffusor'], ['chassis']],
};
const DEFAULT_HIDDEN = ['usb'];
function setCam(k, instant) {
  const [p, t, housing, hide = [], glass = []] = CAMS[k];
  if (!instant) {
    state.hidden = new Set([...DEFAULT_HIDDEN, ...(state.wires ? [] : ['kabel']), ...hide]);
    state.glass = new Set(housing ? ($('#m3glass')?.checked ? ['haube', 'chassis'] : []) : glass);
    if (!housing) $('#m3glass').checked = false;
    if (meshes.length) applyState();
  }
  tween(p, t, instant);
}
function focusKey(k) {
  const box = new THREE.Box3();
  for (const m of byKey[k] || []) if (m.visible !== false) box.expandByObject(m);
  if (box.isEmpty()) return;
  const c = box.getCenter(V(0, 0, 0)), s = box.getSize(V(0, 0, 0)).length();
  const dir = camera.position.clone().sub(controls.target).normalize();
  tween(c.clone().addScaledVector(dir, Math.max(40, s * 2.2)), c);
}
let tw = null;
function tween(p, t, instant) {
  if (instant || matchMedia('(prefers-reduced-motion: reduce)').matches) { camera.position.copy(p); controls.target.copy(t); controls.update(); return; }
  tw = { p0: camera.position.clone(), t0: controls.target.clone(), p, t, s: performance.now() };
}

function select(o) {
  if (sel) for (const m of sel) m.material?.emissive?.setHex(m.userData.emis ?? 0);
  sel = null;
  const box = $('#m3info');
  if (!o) { box.hidden = true; return; }
  const k = o.userData.key;
  if (o.userData.wire) {
    const w = o.userData.wire;
    sel = [o]; o.userData.emis = 0; o.material.emissive.setHex(0x333333);
    box.innerHTML = `<b>${esc(w.title)}</b><p>${esc(w.from)} → ${esc(w.to)}</p><p>Farbe: ${esc(w.colorName)} · geplant ${esc(w.len)}${w.modelLen ? ` · Weg im Modell ca. ${(w.modelLen / 10).toFixed(1)} cm` : ''}</p>${w.note ? `<p class="note">${esc(w.note)}</p>` : ''}${w.modelLen && parseFloat(w.len) * 10 > w.modelLen * 1.6 && w.cross ? '<p class="note">Länger als der Weg im Gerät, damit man Haube und Chassis beim Zusammenbau noch auseinanderklappen kann.</p>' : ''}<button class="chip" id="m3close">Schließen</button>`;
  } else {
    const u = UIMAP[k] || ['', k, '', null, ''];
    sel = byKey[k] || [o];
    for (const m of sel) if (m.material?.emissive) { m.userData.emis = m.material.emissive.getHex(); m.material.emissive.setHex(0x3a2a10); }
    const p = o.userData.part;
    const bb = new THREE.Box3(); for (const m of sel) if (m.visible !== false) bb.expandByObject(m);
    const s = bb.getSize(V(0, 0, 0));
    const extra = BOARD_INFO[k] || '';
    box.innerHTML = `<b>${esc(u[1])}</b>${p && p.label !== u[1] ? `<p class="note">Bauteil: ${esc(p.label)}</p>` : ''}<p>${esc(u[4])}</p>${extra}<p class="note">Außenmaß der Gruppe ca. ${s.x.toFixed(1)} × ${s.y.toFixed(1)} × ${s.z.toFixed(1)} mm</p><button class="chip" id="m3close">Schließen</button>`;
  }
  box.hidden = false;
  $('#m3close').onclick = () => select(null);
}

function resize() {
  if (!renderer) return;
  const el = renderer.domElement.parentElement, w = el.clientWidth, h = el.clientHeight;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
}
function animate() {
  requestAnimationFrame(animate);
  if ($('#v-modell').hidden) return;
  if (tw) {
    const u = Math.min(1, (performance.now() - tw.s) / 700), e = u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2;
    camera.position.lerpVectors(tw.p0, tw.p, e); controls.target.lerpVectors(tw.t0, tw.t, e);
    if (u >= 1) tw = null;
  }
  controls.update();
  if (lcdTex && state.live) lcdTex.needsUpdate = true;
  renderer.render(scene, camera);
}
