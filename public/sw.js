// Service worker ARCHON: офлайн-кэш игровых ресурсов.
// Навигация — network-first: сборка одностраничная (vite-plugin-singlefile кладёт весь код в index.html),
// поэтому cache-first на документе означал бы, что игрок всегда запускает предыдущую версию игры.
const CACHE = 'archon-v3';
self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './manifest.webmanifest', './icon.svg']).catch(() => {})));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

const cachePut = (req, res) => {
  if (!res || !res.ok) return res;
  const copy = res.clone();
  caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
  return res;
};

self.addEventListener('fetch', (e) => {
  const r = e.request;
  if (r.method !== 'GET' || !r.url.startsWith(self.location.origin)) return;
  const isDocument = r.mode === 'navigate' || r.destination === 'document';
  if (isDocument) {
    // сеть в приоритете, кэш — только офлайн-фолбэк
    e.respondWith(
      fetch(r)
        .then((res) => cachePut(r, res))
        .catch(() => caches.match(r).then((hit) => hit || caches.match('./'))),
    );
    return;
  }
  // статика — cache-first с фоновым обновлением
  e.respondWith(
    caches.match(r).then((hit) => hit || fetch(r).then((res) => cachePut(r, res)).catch(() => hit)),
  );
});
