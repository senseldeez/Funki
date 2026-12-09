// Funki-Firmware headless in Wokwi laufen lassen (Playwright + Chromium)
//
//   node tools/wokwi-sim.js <firmware-merged.bin> <diagram.json> <ausgabe-ordner> [szenario.js]
//
// Das Szenario ist ein Modul `module.exports = async (sim) => { ... }` mit
//   sim.press('a'|'b'|'ab', ms)   Taste(n) halten
//   sim.snap(name)                Foto vom Display (+ Glowbar) nach <ausgabe>/<name>.png
//   sim.waitSerial(/regex/, ms)   auf serielle Ausgabe warten
//   sim.serial()                  bisherige serielle Ausgabe
//   sim.wait(ms), sim.page, sim.ctx (für weitere Seiten, z. B. die Website)
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const [, , FW, DIAG, OUT, SCEN] = process.argv;
if (!FW || !DIAG || !OUT) { console.log('Aufruf: node tools/wokwi-sim.js <bin> <diagram.json> <out> [szenario.js]'); process.exit(1); }
fs.mkdirSync(OUT, { recursive: true });
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 } });
  // Board-Grafiken kommen von wokwi.github.io; falls gesperrt, über raw.githubusercontent.com holen
  await ctx.route(/wokwi\.github\.io\/wokwi-boards\//, async (r) => {
    const u = r.request().url().replace(/^https:\/\/wokwi\.github\.io\/wokwi-boards\//, 'https://raw.githubusercontent.com/wokwi/wokwi-boards/main/boards/').replace(/\?.*$/, '');
    const res = await ctx.request.get(u);
    const ct = u.endsWith('.svg') ? 'image/svg+xml' : u.endsWith('.json') ? 'application/json' : 'application/octet-stream';
    await r.fulfill({ status: res.status(), body: await res.body(), headers: { 'content-type': ct, 'access-control-allow-origin': '*' } });
  });
  const p = await ctx.newPage();
  const lines = [];
  p.on('console', (m) => {
    const t = m.text();
    if (t.startsWith('[Serial]')) {
      const s = t.replace(/^\[Serial\] %c%s color: blue /, '');
      lines.push(s);
      log('SER', s);
    }
  });
  await p.addInitScript(() => {
    const oc = HTMLInputElement.prototype.click;
    HTMLInputElement.prototype.click = function () { if (this.type === 'file') { window.__fi = this; return; } return oc.call(this); };
  });
  await p.goto('https://wokwi.com/projects/new/esp32-c3', { waitUntil: 'load', timeout: 90000 });
  await p.waitForTimeout(8000);
  await p.getByRole('button', { name: 'diagram.json', exact: true }).click();
  await p.waitForTimeout(1500);
  await p.evaluate((d) => {
    for (const m of window.monaco.editor.getModels()) {
      const k = m.uri.toString();
      if (k === 'vfs:diagram.json') m.setValue(d);
      if (k === 'vfs:sketch.ino') m.setValue('// Firmware wird als Datei hochgeladen\nvoid setup(){}\nvoid loop(){}\n');
    }
  }, fs.readFileSync(DIAG, 'utf8'));
  await p.waitForTimeout(3000);
  await p.locator('.monaco-editor').first().click();
  await p.keyboard.press('F1');
  await p.waitForTimeout(1000);
  await p.keyboard.type('Upload Firmware');
  await p.waitForTimeout(1500);
  await p.locator('.quick-input-list .monaco-list-row').first().click();
  await p.waitForTimeout(2000);
  const h = await p.evaluateHandle(() => window.__fi);
  if (!h.asElement()) { log('Kein Datei-Dialog gefunden'); await browser.close(); process.exit(2); }
  await h.asElement().setInputFiles(FW);
  log('Firmware hochgeladen, Simulation läuft');

  const serial = () => lines.join('\n');
  const wait = (ms) => p.waitForTimeout(ms);
  async function waitSerial(re, ms = 60000) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { if (re.test(serial())) return true; await wait(500); }
    return false;
  }
  async function snap(name) {
    const tft = await p.locator('wokwi-ili9341').boundingBox();
    const gl = await p.locator('wokwi-neopixel-matrix').boundingBox();
    if (!tft) { await p.screenshot({ path: path.join(OUT, name + '.png') }); return; }
    // nur der obere 240x240-Bereich ist Funkis Display; Glowbar mit aufs Bild
    const x0 = Math.min(tft.x, gl ? gl.x : tft.x) - 10, x1 = Math.max(tft.x + tft.width, gl ? gl.x + gl.width : 0) + 10;
    const y0 = Math.min(tft.y, gl ? gl.y : tft.y) - 10, y1 = Math.max(tft.y + tft.height, gl ? gl.y + gl.height : 0) + 10;
    await p.screenshot({ path: path.join(OUT, name + '.png'), clip: { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } });
    log('Foto', name);
  }
  let focused = false;
  async function press(which, ms = 300) {
    if (!focused) { await p.mouse.click(1000, 230); focused = true; }
    if (which === 'ab') {
      // zwei Tasten gleichzeitig: A mit der Maus halten, B über die Tastatur
      const bb = await p.locator('wokwi-pushbutton').first().boundingBox();
      await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2);
      await p.mouse.down(); await wait(80); await p.keyboard.down('b');
      await wait(ms);
      await p.keyboard.up('b'); await p.mouse.up();
    } else {
      await p.keyboard.down(which); await wait(ms); await p.keyboard.up(which);
    }
    await wait(400);
  }
  const sim = { page: p, ctx, browser, serial, wait, waitSerial, snap, press, log, out: OUT };
  try {
    if (SCEN) await require(path.resolve(SCEN))(sim);
    else { await waitSerial(/MQTT ok|MQTT Fehler/, 120000); await wait(3000); await snap('start'); }
  } catch (e) { log('Szenario-Fehler', e.message); }
  fs.writeFileSync(path.join(OUT, 'serielle-ausgabe.txt'), serial());
  await browser.close();
})();
