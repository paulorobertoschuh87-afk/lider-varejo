// Líder Varejo — service worker (PWA)
// Cache básico da "casca" do app. A API (/api/) nunca é cacheada:
// diárias, login e agenda sempre vêm frescos do servidor.
const CACHE = 'lider-varejo-v1';
const SHELL = [
  '/', '/index.html', '/styles.css', '/app.js', '/logo.png',
  '/icon-192.png', '/icon-512.png', '/manifest.webmanifest',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.pathname.startsWith('/api/')) return; // rede direta

  if (event.request.mode === 'navigate') {
    // Página: tenta a rede primeiro; sem internet, abre a casca guardada.
    event.respondWith(
      fetch(event.request).catch(() => caches.match('/index.html'))
    );
    return;
  }

  // Arquivos do app: cache primeiro, atualiza em segundo plano.
  event.respondWith(
    caches.match(event.request).then((cached) => {
      const network = fetch(event.request).then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(event.request, copy));
        }
        return res;
      }).catch(() => cached);
      return cached || network;
    })
  );
});
