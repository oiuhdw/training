// Erst Netz, dann Zwischenspeicher: Updates kommen sofort an, offline läuft die letzte Fassung.
const CACHE = 'training-v6';
const FILES = ['./', 'css/app.css', 'js/app.js', 'js/api.js', 'js/store.js', 'js/logic.js', 'js/demo.js', 'js/strength.js', 'js/bodyview.js', 'js/body3d.js', 'js/bodyfit.js', 'js/scan.js', 'js/lock.js', 'js/extras.js', 'js/review.js', 'js/scanmath.js', 'vendor/three.module.min.js', 'assets/body.dat', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png'];
self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES))); });
self.addEventListener('activate', (e) => e.waitUntil(caches.keys()
  .then((ks) => Promise.all(ks.filter((k) => k.startsWith('training-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return; // Gesundheitsdaten nie zwischenspeichern
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then((r) => {
    if (r.ok) { const copy = r.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copy))); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || Response.error())));
});
