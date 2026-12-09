// Verkabelung und gelötete Platinchen nach der Bauanleitung (Etappe 3, Schritte L1–L7).
// Nicht aus FreeCAD: die Kabel gibt es dort nicht. Koordinaten in mm, gleiches System wie das Modell
// (X nach rechts, Y nach hinten, Z nach oben; vorne = kleines Y).

const P = 2.54;
const ROT = '#d8343a', SCHWARZ = '#2b2d33', GELB = '#f0bf1a';
const LCD_FARBEN = ['#7d4dbb', '#3a7bd5', '#2a9d55', '#f0bf1a', '#f08a24', '#9b5a2a', '#eeeeee', '#cc3333'];
const LCD_ADERN = ['VCC', 'GND', 'DIN', 'CLK', 'CS', 'DC', 'RST', 'BL'];
const LCD_ZIEL = ['3V3', 'GND', 'D5', 'D4', 'D8', 'D3', '3V3', 'D10'];

// ---- LED-Platinchen 8 × 6 (Reihe A vorne, Spalte 1 links), Bauteile oben, Lötseite unten ----
const LED = { x0: 10, y0: 18, cols: 8, rows: 6, zTop: 9.0, zBot: 7.4, mounts: [[12, 31.24], [28.32, 20.0]] };
const led = (s) => { const c = +s.slice(1), r = 'ABCDEF'.indexOf(s[0]); return [LED.x0 + P / 2 + (c - 1) * P, LED.y0 + P / 2 + r * P]; };
// ---- Taster-Platine 21 × 4 (Reihe A vorne), Taster oben, Lötseite unten ----
const TAS = { x0: 36 - 21 * P / 2, y0: 35.49, cols: 21, rows: 4, zTop: 44.4, zBot: 42.8, mounts: [[36 - 21 * P / 2 + 4.3, 40.57], [36 + 21 * P / 2 - 4.3, 40.57]] };
const tas = (s) => { const c = +s.slice(1), r = 'ABCD'.indexOf(s[0]); return [TAS.x0 + P / 2 + (c - 1) * P, TAS.y0 + P / 2 + r * P]; };
// ---- XIAO-Pads (Oberseite), USB nach hinten ----
const XL = 38.91, XR = 55.09, XZ = 6.64, XY = [43.33, 40.79, 38.25, 35.71, 33.17, 30.63, 28.09];
const XIAO = {};
['D0', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6'].forEach((n, i) => (XIAO[n] = [XL, XY[i]]));
['5V', 'GND', '3V3', 'D10', 'D9', 'D8', 'D7'].forEach((n, i) => (XIAO[n] = [XR, XY[i]]));
// ---- Stick: Pads hinten am linken Ende (Eingang), von oben: GND, DIN, 5V, GND (am echten Stick prüfen) ----
const STICK = { GND: [10, 9.74, 16.46], DIN: [10, 9.74, 13.92], '5V': [10, 9.74, 11.38], GND2: [10, 9.74, 8.84] };

// Brücken unten (Lötseite) und Lötpunkte
const LED_BRUECKEN = [
  { p: ['B2', 'B1'], t: 'Diodenbein (Anode) nach B1 gebogen' },
  { p: ['B6', 'B7'], t: 'Diodenbein (Kathode, Ring) nach B7' },
  { p: ['E7', 'D7', 'C7', 'B7'], t: 'Elko-Plus E7 über D7, C7 bis B7' },
  { p: ['C7', 'C8'], t: 'Brücke C7–C8 (5V zum Stick)' },
  { p: ['D2', 'D1'], t: 'Widerstandsbein D2 nach D1' },
  { p: ['D6', 'C6', 'C5'], t: 'Widerstandsbein D6 über C6 nach C5' },
  { p: ['F7', 'F6', 'F5', 'F4', 'F3'], t: 'Elko-Minus F7 bis F3 (GND-Bahn)' },
];
const TAS_BEINE = ['A6', 'A8', 'D6', 'D8', 'A14', 'A16', 'D14', 'D16'];
const TAS_BRUECKE = ['D8', 'D9', 'D10', 'D11', 'D12', 'D13', 'D14'];

export const BOARD_INFO = {
  ledboard: `<table class="m3t"><tr><th>Oben</th><td>Diode B2→B6 (Ring bei B6) · 330 Ω D2–D6 · Elko + E7 / – F7</td></tr>
<tr><th>Unten (Zinn)</th><td>${LED_BRUECKEN.map((b) => b.p.join('→')).join(' · ')}</td></tr>
<tr><th>Kabel</th><td><span class="sw-r"></span>B1 ← XIAO 5V · <span class="sw-y"></span>D1 ← XIAO D7 · <span class="sw-k"></span>F3 ← XIAO GND<br><span class="sw-r"></span>C8 → Stick 5V · <span class="sw-y"></span>C5 → Stick DIN · <span class="sw-k"></span>F4 → Stick GND · <span class="sw-k"></span>F5 → Tasten-GND</td></tr></table>
<p class="note">Kameraknopf „Platinchen unten“ zeigt die Lötseite mit den Zinnbahnen.</p>`,
  taster: `<table class="m3t"><tr><th>Taste A</th><td>Beine A6, A8, D6, D8</td></tr><tr><th>Taste B</th><td>Beine A14, A16, D14, D16</td></tr>
<tr><th>Unten</th><td>Brücke D8 → D14 (abgeknipstes Bein)</td></tr>
<tr><th>Kabel</th><td><span class="sw-y"></span>A6 → XIAO D1 · <span class="sw-y"></span>A16 → XIAO D2 · <span class="sw-k"></span>D11 → LED-Platinchen F5</td></tr></table>
<p class="note">Im FreeCAD-Modell ist die Platine noch 20 × 4, die Bauanleitung sagt 21 × 4 (Taster mittig). Hier ist sie wie in der Anleitung gezeigt.</p>`,
};

export function buildWiring(THREE, meta, byKey, clip) {
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const group = new THREE.Group();
  group.name = 'Verkabelung';
  const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color: new THREE.Color(color), roughness: 0.5, metalness: 0, side: THREE.DoubleSide, clippingPlanes: [clip], ...o });
  const zinn = () => mat('#d5d8de', { roughness: 0.3, metalness: 0.35 });
  const ex = (k) => byKey[k]?.find((m) => m.userData?.explode)?.userData.explode.clone() || V(0, 0, 0);
  const EX = { ledboard: ex('ledboard'), taster: ex('taster'), xiao: ex('xiao'), stick: ex('stick'), display: ex('display'), antenne: ex('antenne') };

  // Die FreeCAD-Aderstummel am Display-Stecker ersetzen wir durch die verlegten Adern
  for (const m of byKey.display || []) if (m.userData.ader !== undefined) m.userData.hideAlways = true;
  // Das Antennen-Koaxkabel liegt in FreeCAD gerade und ragt aus dem Gehäuse: hier verlegt
  for (const m of byKey.antenne || []) if (/Feature09[01]$/.test(m.userData.part.name)) m.userData.hideAlways = true;
  // Taster-Beine: in FreeCAD um 90° gedreht gegenüber der Bauanleitung (A6, A8, D6, D8) → hier nach Anleitung
  for (const m of byKey.taster || []) if (m.userData.part && /^Taster_/.test(m.userData.part.group) && m.userData.part.bbox[2] < 41) m.userData.hideAlways = true;

  // ---------- Platinen ----------
  function board(cfg, label, key, rowNames) {
    const g = new THREE.Group(); g.name = label;
    const w = cfg.cols * P, h = cfg.rows * P, t = cfg.zTop - cfg.zBot;
    const plate = new THREE.Mesh(new THREE.BoxGeometry(w, h, t), mat('#b88a4a', { roughness: 0.7 }));
    plate.position.set(cfg.x0 + w / 2, cfg.y0 + h / 2, cfg.zBot + t / 2);
    plate.userData.boardPart = label;
    g.add(plate);
    const holes = [];
    for (let r = 0; r < cfg.rows; r++) for (let c = 0; c < cfg.cols; c++) {
      const x = cfg.x0 + P / 2 + c * P, y = cfg.y0 + P / 2 + r * P;
      if (cfg.mounts.some(([mx, my]) => Math.hypot(mx - x, my - y) < 2.0)) continue;
      holes.push([x, y]);
    }
    const dummy = new THREE.Object3D();
    const inst = (geo, m, z, flip, list) => {
      const im = new THREE.InstancedMesh(geo, m, list.length);
      list.forEach(([x, y], i) => { dummy.position.set(x, y, z); dummy.rotation.set(flip ? Math.PI : 0, 0, 0); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); });
      im.instanceMatrix.needsUpdate = true; return im;
    };
    const dark = mat('#1d140b', { roughness: 0.9 });
    g.add(inst(new THREE.CircleGeometry(0.5, 12), dark, cfg.zTop + 0.02, false, holes));
    g.add(inst(new THREE.RingGeometry(0.5, 1.0, 16), mat('#c77a3c', { roughness: 0.35, metalness: 0.85 }), cfg.zBot - 0.02, true, holes));
    g.add(inst(new THREE.CircleGeometry(0.5, 12), dark, cfg.zBot - 0.03, true, holes));
    g.add(inst(new THREE.CircleGeometry(1.15, 20), dark, cfg.zTop + 0.03, false, cfg.mounts));
    g.add(inst(new THREE.CircleGeometry(1.15, 20), dark, cfg.zBot - 0.04, true, cfg.mounts));
    // Beschriftung der Reihen und Spalten, oben und unten (unten gespiegelt lesbar)
    for (const [z, flip] of [[cfg.zTop + 0.05, false], [cfg.zBot - 0.05, true]]) {
      const cv = document.createElement('canvas'), S = 24;
      cv.width = (cfg.cols + 2) * S; cv.height = (cfg.rows + 2) * S;
      const cx = cv.getContext('2d');
      cx.font = `bold ${S * 0.62}px system-ui, sans-serif`; cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.fillStyle = '#ffe2a8';
      const u = (x) => (flip ? cv.width - x : x);   // unten gespiegelt zeichnen, damit Spalten an der richtigen Stelle stehen
      for (let c = 1; c <= cfg.cols; c++) if (cfg.cols < 10 || c % 5 === 1 || c === cfg.cols || [6, 8, 14, 16].includes(c)) { cx.fillText(c, u((c + 0.5) * S), (cfg.rows + 1.5) * S); }
      for (let r = 0; r < cfg.rows; r++) cx.fillText(rowNames[r], u(0.5 * S), (cfg.rows - r + 0.5) * S);
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
      const pl = new THREE.Mesh(new THREE.PlaneGeometry((cfg.cols + 2) * P, (cfg.rows + 2) * P), new THREE.MeshBasicMaterial({ map: tex, alphaTest: 0.4, clippingPlanes: [clip], side: THREE.FrontSide, depthWrite: false }));
      pl.position.set(cfg.x0 + w / 2, cfg.y0 + h / 2, z);
      if (flip) pl.rotation.y = Math.PI;
      pl.raycast = () => {};
      g.add(pl);
    }
    const b = { key, group: g, cfg, ex: EX[key] };
    return b;
  }
  const ledB = board(LED, 'LED-Platinchen 8 × 6', 'ledboard', 'ABCDEF');
  const tasB = board(TAS, 'Taster-Platine 21 × 4', 'taster', 'ABCD');

  // Zinnbahnen + Lötpunkte auf der Unterseite
  function bridge(b, holeFn, names) {
    const z = b.cfg.zBot - 0.45;
    const pts = names.map((n) => { const [x, y] = holeFn(n); return V(x, y, z); });
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], c = pts[i + 1], len = a.distanceTo(c);
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, len, 10), zinn());
      cyl.position.copy(a).add(c).multiplyScalar(0.5);
      cyl.quaternion.setFromUnitVectors(V(0, 1, 0), c.clone().sub(a).normalize());
      b.group.add(cyl);
    }
  }
  function blobs(b, holeFn, names) {
    const geo = new THREE.SphereGeometry(0.95, 16, 10);
    const m = zinn();
    const im = new THREE.InstancedMesh(geo, m, names.length), d = new THREE.Object3D();
    names.forEach((n, i) => { const [x, y] = holeFn(n); d.position.set(x, y, b.cfg.zBot - 0.25); d.scale.set(1, 1, 0.55); d.updateMatrix(); im.setMatrixAt(i, d.matrix); });
    b.group.add(im);
  }
  for (const br of LED_BRUECKEN) bridge(ledB, led, br.p);
  blobs(ledB, led, [...new Set(LED_BRUECKEN.flatMap((b) => b.p).concat(['B1', 'D1', 'F3', 'C8', 'C5', 'F4', 'F5']))]);
  bridge(tasB, tas, ['D8', 'D14']);
  for (const n of TAS_BEINE) {
    const [x, y] = tas(n), leg = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.35, 3.2), zinn());
    leg.position.set(x, y, TAS.zBot + 0.4); tasB.group.add(leg);
  }
  blobs(tasB, tas, [...new Set([...TAS_BEINE, ...TAS_BRUECKE])]);
  group.add(ledB.group, tasB.group);
  const boards = [ledB, tasB];

  // ---------- Kabel ----------
  // Punkte: [x, y, z, w]; w = 0 hängt am Start-Teil, 1 am Ziel-Teil (für die Explosionsansicht)
  const items = [];
  const HAUBE = new Set(['stick', 'taster', 'display']);
  const xp = (n, dz = 0.35) => { const [x, y] = XIAO[n]; return [x, y, XZ + dz]; };
  function kabel(o) {
    const m = new THREE.Mesh(new THREE.BufferGeometry(), mat(o.color, { roughness: 0.45 }));
    const tipA = new THREE.Mesh(new THREE.SphereGeometry(o.r * 1.6, 12, 8), zinn());
    const tipB = tipA.clone();
    tipA.visible = o.tips?.[0] ?? true; tipB.visible = o.tips?.[1] ?? true;
    m.add(tipA, tipB);
    const it = { mesh: m, o, tipA, tipB };
    m.userData.wire = { title: o.title, from: o.from, to: o.to, colorName: o.colorName, len: o.len, note: o.note, cross: HAUBE.has(o.a) !== HAUBE.has(o.b) };
    items.push(it); group.add(m);
    return it;
  }
  function rebuild(it, e) {
    const { o } = it, eA = EX[o.a], eB = EX[o.b], n = o.pts.length;
    const pts = o.pts.map((p, i) => {
      const w = p[3] ?? (i / (n - 1));
      return V(p[0], p[1], p[2]).addScaledVector(eA, (1 - w) * e).addScaledVector(eB, w * e);
    });
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
    it.mesh.geometry.dispose();
    it.mesh.geometry = new THREE.TubeGeometry(curve, Math.max(24, n * 14), o.r, 8, false);
    if (e === 0) it.mesh.userData.wire.modelLen = curve.getLength();
    it.tipA.position.copy(pts[0]); it.tipB.position.copy(pts[n - 1]);
  }

  const LZ = LED.zTop;                     // Kabel kommen von oben in die Löcher
  const ledTop = (n, dz = 0) => { const [x, y] = led(n); return [x, y, LZ + dz]; };
  const ledHole = (n) => { const [x, y] = led(n); return [x, y, LED.zBot - 0.3, 0]; };   // durchgesteckt, unten verlötet
  const tasLeg = (n) => { const [x, y] = tas(n); return [x, y, TAS.zBot - 0.6]; };

  const W = [
    // XIAO → LED-Platinchen (je 10 cm)
    { title: 'Rot: 5V vom XIAO zum Platinchen', from: 'XIAO 5V (rechts oben)', to: 'LED-Platinchen B1', color: ROT, colorName: 'rot', len: '10 cm', a: 'xiao', b: 'ledboard', r: 0.6,
      pts: [[...xp('5V'), 0], [XR + 1.6, XY[0], 8.2, 0], [63.2, XY[0] + 0.3, 8.8, 0], [64.5, 46, 13, 0.1], [36, 45.5, 15, 0.5], [14, 24, 14, 0.9], [...ledTop('B1', 3), 1], [...ledTop('B1'), 1], [...ledHole('B1').slice(0, 3), 1]] },
    { title: 'Gelb: Daten vom XIAO D7 zum Platinchen', from: 'XIAO D7 (rechts unten)', to: 'LED-Platinchen D1 (vor dem 330 Ω)', color: GELB, colorName: 'gelb', len: '10 cm', a: 'xiao', b: 'ledboard', r: 0.6,
      pts: [[...xp('D7'), 0], [XR + 1.4, XY[6], 9, 0], [57, 25, 12, 0.1], [36, 22.5, 13.5, 0.5], [12.5, 27.5, 13, 0.9], [...ledTop('D1', 3), 1], [...ledTop('D1'), 1], [...ledHole('D1').slice(0, 3), 1]] },
    { title: 'Schwarz: GND vom XIAO zum Platinchen', from: 'XIAO GND (rechts, 2. von oben)', to: 'LED-Platinchen F3', color: SCHWARZ, colorName: 'schwarz', len: '10 cm', a: 'xiao', b: 'ledboard', r: 0.6,
      pts: [[...xp('GND'), 0], [XR + 1.6, XY[1], 8.2, 0], [63.2, XY[1] - 0.4, 8.8, 0], [64.8, 37.5, 13, 0.1], [57, 36.5, 15.5, 0.25], [35, 41.5, 16, 0.5], [17.5, 35, 14, 0.9], [...ledTop('F3', 3), 1], [...ledTop('F3'), 1], [...ledHole('F3').slice(0, 3), 1]] },
    // LED-Platinchen → Stick (je 14 cm)
    { title: 'Rot: 5V zum Stick (hinter der Diode)', from: 'LED-Platinchen C8', to: 'Stick 5V', color: ROT, colorName: 'rot', len: '14 cm', a: 'ledboard', b: 'stick', r: 0.6,
      pts: [[...ledHole('C8').slice(0, 3), 0], [...ledTop('C8'), 0], [...ledTop('C8', 3.5), 0], [26, 17, 13, 0.3], [14, 12.5, 11.6, 0.8], [10.6, 11.2, STICK['5V'][2], 1], [...STICK['5V'], 1]] },
    { title: 'Gelb: Daten zum Stick (hinter dem 330 Ω)', from: 'LED-Platinchen C5', to: 'Stick DIN', color: GELB, colorName: 'gelb', len: '14 cm', a: 'ledboard', b: 'stick', r: 0.6,
      pts: [[...ledHole('C5').slice(0, 3), 0], [...ledTop('C5'), 0], [...ledTop('C5', 4), 0], [19, 17, 14.5, 0.3], [13.5, 12.5, 14, 0.8], [10.6, 11.2, STICK.DIN[2], 1], [...STICK.DIN, 1]] },
    { title: 'Schwarz: GND zum Stick', from: 'LED-Platinchen F4', to: 'Stick GND', color: SCHWARZ, colorName: 'schwarz', len: '14 cm', a: 'ledboard', b: 'stick', r: 0.6,
      pts: [[...ledHole('F4').slice(0, 3), 0], [...ledTop('F4'), 0], [...ledTop('F4', 3), 0], [13, 26, 13.5, 0.3], [9.5, 15, 10.5, 0.75], [10.6, 11.2, STICK.GND2[2], 1], [...STICK.GND2, 1]],
      note: 'Der Stick hat zwei GND-Pads am Eingang; beide sind verbunden. Reihenfolge der Pads am echten Stick prüfen (Aufdruck).' },
    // Tasten (je 15 cm)
    { title: 'Schwarz: Tasten-GND', from: 'Taster-Platine D11 (auf der Brücke)', to: 'LED-Platinchen F5', color: SCHWARZ, colorName: 'schwarz', len: '15 cm', a: 'taster', b: 'ledboard', r: 0.6,
      pts: [[...tasLeg('D11'), 0], [35.9, 44.4, 39, 0], [31, 43, 31, 0.25], [24, 38, 20, 0.6], [...ledTop('F5', 4.5), 1], [...ledTop('F5'), 1], [...ledHole('F5').slice(0, 3), 1]] },
    { title: 'Gelb: Taste A', from: 'Taster-Platine Bein A6 (Taste A)', to: 'XIAO D1', color: GELB, colorName: 'gelb', len: '15 cm', a: 'taster', b: 'xiao', r: 0.6,
      pts: [[...tasLeg('A6'), 0], [23.3, 36.76, 39, 0], [26, 38, 30, 0.3], [29, 40.6, 15, 0.7], [30.4, XY[1], 9.0, 1], [XL - 1.6, XY[1], 8.2, 1], [...xp('D1'), 1]] },
    { title: 'Gelb: Taste B', from: 'Taster-Platine Bein A16 (Taste B)', to: 'XIAO D2', color: GELB, colorName: 'gelb', len: '15 cm', a: 'taster', b: 'xiao', r: 0.6,
      pts: [[...tasLeg('A16'), 0], [48.7, 36.76, 39, 0], [44, 36.5, 30, 0.3], [34.5, 37.8, 17, 0.7], [XL - 1.6, XY[2], 9.5, 1], [...xp('D2'), 1]] },
  ];

  // Display-Kabel: 8 Adern vom PH2.0-Stecker (FreeCAD: Ader_1 … Ader_8) zum XIAO, auf 14 cm gekürzt
  const aders = (byKey.display || []).filter((m) => m.userData.ader !== undefined).sort((a, b) => a.userData.ader - b.userData.ader);
  aders.forEach((m, i) => {
    const bb = m.userData.part.bbox, y = (bb[1] + bb[4]) / 2, z = (bb[2] + bb[5]) / 2, x = bb[0];
    const ziel = LCD_ZIEL[i], [px, py] = XIAO[ziel], rechts = px === XR;
    const spread = (i - 3.5) * 1.1;
    const pts = [[x, y, z, 0], [x + 4, y, z, 0], [63 + spread * 0.3, y - 1, z - 7, 0.15], [64.5 + spread * 0.25, 31 + spread, 19, 0.45]];
    if (rechts && py > 39) pts.push([64.6, py + 1.2, 13, 0.85], [63.4, py + 0.4, 9.0, 1], [XR + 1.6, py, 8.2, 1]);   // unter der Klemme flach heraus
    else if (rechts) pts.push([XR + 2.2, py, 11 + i * 0.15, 0.9], [XR + 0.9, py, 8.2, 1]);
    else pts.push([47, 30 + spread, 12.5 + i * 0.2, 0.7], [XL - 1.8, py, 9.5, 1], [XL - 0.4, py, 7.6, 1]);
    pts.push([...xp(ziel), 1]);
    W.push({ title: `Display-Kabel: ${LCD_ADERN[i]}`, from: `Display-Stecker Pin ${i + 1} (${LCD_ADERN[i]})`, to: `XIAO ${ziel}`, color: LCD_FARBEN[i], colorName: 'Aderfarbe laut Bauanleitung (kann je nach Lieferung abweichen)', len: '14 cm (Kabel gekürzt)', a: 'display', b: 'xiao', r: 0.48, pts, tips: [false, true],
      note: ziel === 'GND' ? 'Liegt unter der XIAO-Klemme: dort sind über den Pads nur 3,2 mm Platz. Kabel flach zur Seite wegführen.' : i === 0 || i === 6 ? 'VCC und RST werden zusammen verdrillt und gemeinsam auf 3V3 gelötet (RST bleibt so dauerhaft „aus“; die Firmware schickt einen Software-Reset).' : '' });
  });

  W.push({ title: 'Antennenkabel (Koax mit U.FL)', from: 'WLAN-Antenne an der Rückwand', to: 'XIAO U.FL-Buchse (vorne auf dem XIAO)', color: '#1b1b1f', colorName: 'schwarz (dünnes Koax)', len: 'fest an der Antenne', a: 'antenne', b: 'xiao', r: 0.56, tips: [false, false],
    pts: [[56, 45.6, 24, 0], [59, 44.5, 21, 0.1], [60, 41, 14.5, 0.35], [52, 32, 11, 0.8], [47, 27.2, 9.4, 1], [47, 26.7, 7.95, 1]],
    note: 'Der U.FL-Stecker wird nur aufgedrückt (klickt hörbar). In FreeCAD liegt dieses Kabel gerade und ragt aus dem Gehäuse; hier ist es so verlegt, wie es im Gerät liegen kann.' });
  const KLEMME = 'Das Pad liegt unter der XIAO-Klemme: dort sind über dem Pad nur 3,2 mm Platz. Kabel flach zur Seite wegführen, Lötstelle klein halten.';
  for (const o of W) if (/XIAO (5V|GND|D0|D1)\b/.test(o.from + ' ' + o.to) && !o.note) o.note = KLEMME;
  for (const o of W) kabel(o);
  function update(e) {
    for (const b of boards) b.group.position.copy(b.ex).multiplyScalar(e);
    for (const it of items) rebuild(it, e);
  }
  update(0);
  return { group, items, boards, update };
}
