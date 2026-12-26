// Bump CACHE when you change any app file, so phones pick up the new version.
const CACHE = 'planner-v7';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './tickets.css',
  './home.css',
  './icons.js',
  './tickets.js',
  './calendar.js',
  './app.js',
  './vendor/jsqr.js',
  './vendor/qrcode.js',
  './manifest.webmanifest',
  './icon.svg'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Cache first, then network. Works fully offline once the app has loaded once.
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((response) => {
        const copy = response.clone();
        caches.open(CACHE).then((cache) => cache.put(event.request, copy));
        return response;
      });
    })
  );
});
