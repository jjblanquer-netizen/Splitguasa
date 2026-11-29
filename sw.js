// SplitGuasa Service Worker — app nueva en index.html; la antigua queda en v1.html
// Regla de oro: NUNCA tocar Firebase (Firestore, Auth, Google). Solo se cachean
// los archivos propios de la app, las fuentes y el SDK de Firebase (versión fija).
const CACHE = 'splitguasa-v100';
// Ruta base según dónde esté instalado: '/' en splitguasa.app, '/Splitguasa/' en GitHub Pages
const BASE = new URL(self.registration.scope).pathname;
const PRECACHE = [
  BASE,
  BASE + 'index.html',
  BASE + 'manifest-v2.json',
  BASE + 'icon-192-v2.png',
  BASE + 'icon-512-v2.png',
  BASE + 'apple-touch-icon-v2.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      return Promise.all(PRECACHE.map(function (url) { return c.add(url).catch(function () {}); }));
    })
  );
  self.skipWaiting();
});

// Al activar: borrar todas las cachés anteriores y tomar el control
self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

function guardar(req, res) {
  if (res && res.status === 200 && (res.type === 'basic' || res.type === 'cors')) {
    var copy = res.clone();
    caches.open(CACHE).then(function (c) { c.put(req, copy); });
  }
  return res;
}
// Caché primero (archivos que no cambian: fondos, SDK con versión en la URL)
function cacheFirst(req) {
  return caches.match(req).then(function (hit) {
    return hit || fetch(req).then(function (res) { return guardar(req, res); });
  });
}
// Lo de la caché al momento y se actualiza por detrás (fuentes)
function staleWhileRevalidate(req) {
  return caches.match(req).then(function (hit) {
    var red = fetch(req).then(function (res) { return guardar(req, res); }).catch(function () { return hit; });
    return hit || red;
  });
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var u = new URL(req.url);

  // ── Otros dominios: solo SDK de Firebase y fuentes. Todo lo demás (Firestore, Auth, Google…) pasa sin tocar
  if (u.origin !== self.location.origin) {
    if (u.hostname === 'www.gstatic.com' && u.pathname.indexOf('/firebasejs/') === 0) { e.respondWith(cacheFirst(req)); return; }
    if (u.hostname === 'fonts.googleapis.com' || u.hostname === 'fonts.gstatic.com') { e.respondWith(staleWhileRevalidate(req)); return; }
    return;
  }
  if (u.pathname.indexOf(BASE) !== 0) return;

  // Redirecciones (index-firebase.html, splitguasa-v2.html): nunca de caché; sin conexión, a la app
  if (u.pathname.indexOf('index-firebase.html') !== -1 || u.pathname.indexOf('splitguasa-v2.html') !== -1) {
    e.respondWith(fetch(req, { cache: 'no-store' }).catch(function () { return caches.match(BASE); }));
    return;
  }

  // Fondos: caché primero (son grandes y no cambian)
  if (u.pathname.indexOf('/backgrounds/') !== -1) { e.respondWith(cacheFirst(req)); return; }

  // Abrir la app: SIEMPRE la versión más nueva de la red (revalidando con el servidor);
  // sin conexión, la última guardada
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req, { cache: 'no-cache' })   // pregunta al servidor si hay versión nueva: si no, responde "sin cambios" (pocos bytes)
        .then(function (res) { return guardar(req, res); })
        .catch(function () {
          return caches.match(req, { ignoreSearch: true }).then(function (hit) {
            if (hit) return hit;
            return caches.match(BASE);
          });
        })
    );
    return;
  }

  // Resto de archivos propios (iconos, manifiestos…): red primero, caché si no hay conexión
  e.respondWith(
    fetch(req).then(function (res) { return guardar(req, res); })
      .catch(function () { return caches.match(req, { ignoreSearch: true }); })
  );
});
