// Keeps a copy of the app so that it opens without the internet. New versions win when online.
const CACHE = 'beatlab-1';
const FILES = ['./', 'index.html', 'manifest.webmanifest', 'css/app.css', 'fonts/lexend.woff2', 'icons/icon-180.png', 'icons/icon-192.png',
  ...['app', 'ui', 'theory', 'wav', 'project', 'drums', 'voices', 'rack', 'engine', 'worklets', 'samples', 'store',
    'views/live', 'views/make', 'views/play', 'views/decks', 'views/sounds', 'views/songs'].map((f) => `js/${f}.js`)];

self.addEventListener('install', (e) => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES))); });
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const { request: r } = e;
  if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const net = fetch(r).then((res) => { if (res.ok) cache.put(r, res.clone()); return res; });
    const slow = new Promise((ok) => setTimeout(ok, 3000));
    // On a slow or missing connection, use the saved copy.
    const first = await Promise.race([net.catch(() => null), slow]);
    return first || (await cache.match(r, { ignoreSearch: true })) || net;
  })());
});
