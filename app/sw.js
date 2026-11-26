// SOVA service worker: offline after the first visit. Hashed assets and fonts are cache-first;
// the app shell is network-first so a new deploy wins as soon as the network is there.
const CACHE = 'sova-v3';
// Module scripts and fonts are CORS requests (Origin header); stored copies carry Vary: Origin, so match without it.
const MATCH = { ignoreVary: true };
const SHELL = ['/app/', '/app/index.html', '/app/manifest.webmanifest', '/app/fonts/geologica-cyrillic.woff2', '/app/fonts/geologica-latin.woff2', '/app/icons/icon-192.png'];

// Precache the shell plus the hashed bundles that index.html references, so the very first visit is enough for offline.
async function precache() {
  const c = await caches.open(CACHE);
  const html = await (await fetch('/app/index.html', { cache: 'no-store' })).text();
  const assets = [...new Set(html.match(/\/app\/assets\/[^"']+/g) || [])];
  await c.addAll([...SHELL, ...assets]);
}

self.addEventListener('install', (e) => e.waitUntil(precache().then(() => self.skipWaiting())));

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

function store(req, res) {
  if (res.ok) {
    const copy = res.clone(); // clone now: the page may consume the body before the cache opens
    caches.open(CACHE).then((c) => c.put(req, copy));
  }
  return res;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || !url.pathname.startsWith('/app/')) return;
  const immutable = /^\/app\/(assets|fonts|icons)\//.test(url.pathname);
  if (immutable) {
    e.respondWith(caches.match(req, MATCH).then((hit) => hit || fetch(req).then((res) => store(req, res))));
    return;
  }
  e.respondWith(
    fetch(req)
      .then((res) => store(req, res))
      .catch(() => caches.match(req, { ...MATCH, ignoreSearch: true }).then((hit) => hit || caches.match('/app/index.html', MATCH))),
  );
});
