/* Service worker mínimo: hace que el juego sea INSTALABLE y abra sin conexión al shell */
const CACHE = 'obby-v1';
const SHELL = ['/', '/index.html', '/game.js', '/manifest.webmanifest',
  '/icon-192.png', '/icon-512.png', '/apple-touch-icon.png', '/logo-menu.png'];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => { }));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/ws')) return;  // red siempre

  const esImagen = /\.(png|jpe?g|svg|webp|ico|woff2?)$/i.test(url.pathname);
  if (esImagen) {
    // imágenes: primero caché
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      const cl = res.clone(); caches.open(CACHE).then(c => c.put(req, cl)); return res;
    }).catch(() => hit)));
    return;
  }
  // html/js: primero red (así nunca se queda con una versión vieja), caché si no hay internet
  e.respondWith(
    fetch(req).then(res => {
      const cl = res.clone(); caches.open(CACHE).then(c => c.put(req, cl)); return res;
    }).catch(() => caches.match(req).then(h => h || caches.match('/index.html')))
  );
});
