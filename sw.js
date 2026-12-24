/* Guarda la app en el equipo para que funcione sin conexión. */
var CACHE = 'gd-cartas-v0.2.0', T = 'vendor/tesseract/';
var FILES = ['./', 'index.html', 'styles.css', 'cards.js', 'reader.js', 'match.js', 'app.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'vendor/xlsx.full.min.js', T + 'tesseract.min.js', T + 'worker.min.js', T + 'lang/eng.traineddata.gz'];
self.addEventListener('install', function (e) { e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES.map(function (f) { return new Request(f, { cache: 'reload' }); })); }).then(function () { return self.skipWaiting(); })); });
// Solo borra versiones viejas de esta app: puede compartir dominio con la de inventario.
self.addEventListener('activate', function (e) { e.waitUntil(caches.keys().then(function (k) { return Promise.all(k.filter(function (x) { return x.indexOf('gd-cartas-') === 0 && x !== CACHE; }).map(function (x) { return caches.delete(x); })); }).then(function () { return self.clients.claim(); })); });
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(function (c) { return c.match(e.request, { ignoreSearch: true }).then(function (hit) { return hit || fetch(e.request).then(function (r) { if (r.ok) c.put(e.request, r.clone()); return r; }); }); }));
});
