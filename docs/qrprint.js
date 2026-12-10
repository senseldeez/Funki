// QR-Code für die Rückseite eines Funki: als Bild (SVG/PNG) und als mehrfarbiges 3MF-Druckteil.
// Das 3MF entspricht QR_Schild_mehrfarbig.3mf aus dem FreeCAD-Makro (funki_pult.FCMacro, qr_formen):
// Schild 28 × 28 × 1 mm Grau, oben eine 0,6 mm dünne orange Einlage = heller Hintergrund + Ruhezone,
// die dunklen Module bleiben Grau. Sichtseite oben, ein Objekt aus zwei Teilen (Bambu Studio: Teil je Filament).
import qrcode from './vendor/qrcode.mjs';

export const PLATE = { B: 28, T: 1, IT: 0.6, frame: 0.8, quiet: 2 };   // mm, Ruhezone in Modulen

// kleinster Code; Fehlerkorrektur M, nur wenn L eine Stufe kleiner ist, L (größere Module im Druck)
export function makeQr(text) {
  const enc = (lvl) => { const q = qrcode(0, lvl); q.addData(text, 'Byte'); q.make(); return q; };
  let q = enc('M');
  const l = enc('L');
  if (l.getModuleCount() < q.getModuleCount()) q = l;
  const n = q.getModuleCount();
  const m = [];
  for (let r = 0; r < n; r++) { const row = []; for (let c = 0; c < n; c++) row.push(q.isDark(r, c) ? 1 : 0); m.push(row); }
  const field = PLATE.B - 2 * PLATE.frame;
  return { n, matrix: m, version: (n - 17) / 4, module: field / (n + 2 * PLATE.quiet) };
}

// SVG im Funki-Look: graue Module auf orangem Feld (wie gedruckt)
export function qrSvg(qr, { dark = '#5b6170', light = '#ff9a3c', frame = '#5b6170', px = 6 } = {}) {
  const q = PLATE.quiet, N = qr.n + 2 * q, f = 1;   // f = Rahmen in Modulen
  const size = (N + 2 * f) * px;
  let d = '';
  qr.matrix.forEach((row, r) => {
    let c = 0;
    while (c < qr.n) {
      if (!row[c]) { c++; continue; }
      let k = c; while (k < qr.n && row[k]) k++;
      d += `M${(c + q + f) * px} ${(r + q + f) * px}h${(k - c) * px}v${px}h${-(k - c) * px}z`;
      c = k;
    }
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges">` +
    `<rect width="${size}" height="${size}" rx="${px}" fill="${frame}"/><rect x="${f * px}" y="${f * px}" width="${N * px}" height="${N * px}" fill="${light}"/>` +
    `<path d="${d}" fill="${dark}"/></svg>`;
}

// schlichtes Schwarz-auf-Weiß-PNG (zum Ausdrucken auf Papier/Etikett)
export function qrPng(qr, px = 12) {
  const q = 4, N = qr.n + 2 * q, c = document.createElement('canvas');
  c.width = c.height = N * px;
  const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#000';
  qr.matrix.forEach((row, r) => row.forEach((v, k) => { if (v) x.fillRect((k + q) * px, (r + q) * px, px, px); }));
  return c;
}

// ---------- 3MF ----------
// Voxel-Gitter: Spalten-/Zeilengrenzen in mm, zwei Schichten in Z (0..T-IT grau, T-IT..T grau oder orange)
function plateCells(qr) {
  const { B, T, IT, frame, quiet } = PLATE, n = qr.n, N = n + 2 * quiet, m = qr.module;
  const xs = [0, frame];
  for (let i = 1; i <= N; i++) xs.push(+(frame + i * m).toFixed(4));
  xs[xs.length - 1] = B - frame; xs.push(B);
  const zs = [0, +(T - IT).toFixed(4), T];
  const C = xs.length - 1;                       // Zellen je Richtung (N + 2)
  // mat(ix, iy, iz): 0 leer, 1 grau, 2 orange. iy = 0 ist unten (Y klein) -> QR-Zeile von oben zählen
  const mat = (ix, iy, iz) => {
    if (ix < 0 || iy < 0 || iz < 0 || ix >= C || iy >= C || iz >= 2) return 0;
    if (iz === 0) return 1;
    if (ix === 0 || iy === 0 || ix === C - 1 || iy === C - 1) return 1;   // grauer Rand
    const c = ix - 1 - quiet, r = (C - 2 - iy) - quiet;                  // Modul-Spalte/-Zeile
    if (c < 0 || r < 0 || c >= n || r >= n) return 2;                    // Ruhezone
    return qr.matrix[r][c] ? 1 : 2;
  };
  return { xs, zs, C, mat };
}

function meshFor(cells, want) {
  const { xs, zs, C, mat } = cells;
  const verts = [], tris = [], idx = new Map();
  const v = (i, j, k) => { const key = i + ',' + j + ',' + k; let id = idx.get(key); if (id === undefined) { id = verts.length; idx.set(key, id); verts.push([xs[i], xs[j], zs[k]]); } return id; };
  const quad = (a, b, c, d) => { tris.push([a, b, c], [a, c, d]); };
  for (let i = 0; i < C; i++) for (let j = 0; j < C; j++) for (let k = 0; k < 2; k++) {
    if (mat(i, j, k) !== want) continue;
    // Fläche nach außen, wenn der Nachbar nicht dasselbe Material ist (gegen den Uhrzeigersinn von außen)
    if (mat(i - 1, j, k) !== want) quad(v(i, j, k), v(i, j, k + 1), v(i, j + 1, k + 1), v(i, j + 1, k));
    if (mat(i + 1, j, k) !== want) quad(v(i + 1, j, k), v(i + 1, j + 1, k), v(i + 1, j + 1, k + 1), v(i + 1, j, k + 1));
    if (mat(i, j - 1, k) !== want) quad(v(i, j, k), v(i + 1, j, k), v(i + 1, j, k + 1), v(i, j, k + 1));
    if (mat(i, j + 1, k) !== want) quad(v(i, j + 1, k), v(i, j + 1, k + 1), v(i + 1, j + 1, k + 1), v(i + 1, j + 1, k));
    if (mat(i, j, k - 1) !== want) quad(v(i, j, k), v(i, j + 1, k), v(i + 1, j + 1, k), v(i + 1, j, k));
    if (mat(i, j, k + 1) !== want) quad(v(i, j, k + 1), v(i + 1, j, k + 1), v(i + 1, j + 1, k + 1), v(i, j + 1, k + 1));
  }
  return { verts, tris };
}

function objXml(id, name, mesh) {
  const vs = mesh.verts.map(([x, y, z]) => `<vertex x="${x}" y="${y}" z="${z}"/>`).join('');
  const ts = mesh.tris.map(([a, b, c]) => `<triangle v1="${a}" v2="${b}" v3="${c}"/>`).join('');
  return `<object id="${id}" name="${name}" type="model"><mesh><vertices>${vs}</vertices><triangles>${ts}</triangles></mesh></object>`;
}

export function qr3mfModel(qr, title) {
  const cells = plateCells(qr);
  const grau = meshFor(cells, 1), orange = meshFor(cells, 2);
  const safe = String(title).replace(/[<>&"]/g, '');
  return '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<model unit="millimeter" xml:lang="de-DE" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">' +
    `<metadata name="Title">${safe}</metadata><resources>` +
    objXml(1, 'QR_Schild_Grau', grau) + objXml(2, 'QR_Einlage_Orange', orange) +
    '<object id="3" name="QR_Schild_mehrfarbig" type="model"><components><component objectid="1"/><component objectid="2"/></components></object>' +
    '</resources><build><item objectid="3"/></build></model>';
}

// ---------- kleines ZIP (ohne Kompression) ----------
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = (u8) => { let c = 0xffffffff; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export function zip(files) {   // files: [[name, string|Uint8Array]]
  const te = new TextEncoder(), parts = [], cen = [];
  let off = 0;
  for (const [name, data] of files) {
    const nb = te.encode(name), d = typeof data === 'string' ? te.encode(data) : data, crc = crc32(d);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(8, 0, true);
    h.setUint32(14, crc, true); h.setUint32(18, d.length, true); h.setUint32(22, d.length, true); h.setUint16(26, nb.length, true);
    parts.push(new Uint8Array(h.buffer), nb, d);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true);
    c.setUint32(16, crc, true); c.setUint32(20, d.length, true); c.setUint32(24, d.length, true); c.setUint16(28, nb.length, true);
    c.setUint32(42, off, true);
    cen.push(new Uint8Array(c.buffer), nb);
    off += 30 + nb.length + d.length;
  }
  const size = cen.reduce((s, x) => s + x.length, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
  e.setUint32(12, size, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...cen, new Uint8Array(e.buffer)], { type: 'model/3mf' });
}

export function qr3mf(qr, title) {
  return zip([
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>'],
    ['3D/3dmodel.model', qr3mfModel(qr, title)],
  ]);
}
