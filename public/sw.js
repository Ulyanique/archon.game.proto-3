// Service worker ARCHON: офлайн-кэш игровых ресурсов.
// Навигация — network-first, чтобы обновления игры доезжали сразу; /_next/static (хэшированные) — cache-first.
const CACHE = 'archon-v6';
self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './manifest.webmanifest', './icon.svg']).catch(() => {})));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k.startsWith('archon-') && k !== CACHE).map((k) => caches.delete(k))))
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
  // API (Зал славы, облако) — только сеть, никогда из кэша
  if (new URL(r.url).pathname.startsWith('/api/')) return;
  const isDocument = r.mode === 'navigate' || r.destination === 'document';
  // Dev-чанки могут менять содержимое без смены URL: не подавать старый JS, пока сеть доступна.
  const isNextScript = new URL(r.url).pathname.startsWith('/_next/') && r.destination === 'script';
  if (isDocument || isNextScript) {
    // сеть в приоритете, кэш — только офлайн-фолбэк
    e.respondWith(
      fetch(r)
        .then((res) => cachePut(r, res))
        .catch(() => caches.match(r).then((hit) => hit || (isDocument ? caches.match('./') : Response.error()))),
    );
    return;
  }
  // статика — cache-first с фоновым обновлением
  e.respondWith(
    caches.match(r).then((hit) => hit || fetch(r).then((res) => cachePut(r, res)).catch(() => hit)),
  );
});
