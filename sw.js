// Service Worker: macht die App offline nutzbar.
// Bei Änderungen an der App die Versionsnummer erhöhen.
const CACHE = 'laufbuch-v6';
const FILES = [
  './', './index.html', './styles.css', './app.js', './charts.js',
  './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png',
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(async keys => {
      const old = keys.filter(k => k !== CACHE);
      await Promise.all(old.map(k => caches.delete(k)));
      await self.clients.claim();
      // Nach einem Update offene Fenster neu laden, damit sofort die neue Version erscheint
      if (old.length) {
        const wins = await self.clients.matchAll({ type: 'window' });
        wins.forEach(w => w.navigate(w.url).catch(() => {}));
      }
    }),
  );
});

// Erst das Netz fragen (immer die neueste Version), ohne Verbindung aus dem Cache antworten
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.location.origin)) return;
  e.respondWith(
    caches.open(CACHE).then(async cache => {
      const cached = await cache.match(e.request, { ignoreSearch: true });
      const fresh = fetch(e.request, { cache: 'no-cache' }).then(res => {
        if (res.ok) cache.put(e.request, res.clone());
        return res.ok || !cached ? res : cached;
      });
      if (!cached) return fresh;
      // Bei schlechtem Empfang nicht lange warten
      const slow = new Promise(resolve => setTimeout(resolve, 3000, cached));
      return Promise.race([fresh.catch(() => cached), slow]);
    }),
  );
});
