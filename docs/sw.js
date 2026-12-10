// Funki – Service Worker: macht die Seite installierbar (Startbildschirm) und startet auch bei schlechtem Netz.
// Immer zuerst aus dem Netz (damit Updates sofort ankommen), nur ohne Netz aus dem Speicher.
const CACHE = 'funki-v1';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'config.js', 'face.js', 'glow.js', 'link.js', 'qrprint.js',
  'vendor/mqtt.min.js', 'vendor/qrcode.mjs', 'icon.svg', 'icons/icon-192.png', 'manifest.webmanifest'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('index.html'))));
});
