// Garde l'appli entière sur l'appareil pour qu'elle s'ouvre sans réseau.
// VERSION est remplacée par le commit à la mise en ligne : chaque version a son cache.
const VERSION = '__VERSION__';
const CACHE = 'muscu-' + VERSION;
const FILES = ['./', 'css/app.css', 'manifest.webmanifest', 'icons/192.png', 'icons/512.png',
  'js/catalog.js', 'js/logic.js', 'js/config.js', 'js/native.js', 'js/cloud.js', 'js/store.js', 'js/team.js', 'js/app.js',
  'vendor/firebase-app-compat.js', 'vendor/firebase-auth-compat.js', 'vendor/firebase-firestore-compat.js',
  'fonts/barlow-latin-400-normal.woff2', 'fonts/barlow-latin-500-normal.woff2',
  'fonts/barlow-latin-600-normal.woff2', 'fonts/barlow-condensed-latin-700-normal.woff2'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('muscu-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then((c) => c.match(e.request, { ignoreSearch: true })).then((r) => r || fetch(e.request)));
});
