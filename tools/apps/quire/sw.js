/**
 * Service worker: makes Quire installable and usable offline.
 * - App files (same origin): served from cache straight away, refreshed in the
 *   background, so a new version appears on the next visit.
 * - Pinned CDN libraries: cached on first use (their URLs never change).
 * - Everything else (Supabase, Gemini, Crossref, OpenAlex): always network.
 * Bump VERSION when shipping a release to clear old caches.
 */
const VERSION = 'quire-0.4.0';
const CORE = ['./', './index.html', './manifest.webmanifest', './css/tokens.css', './css/app.css', './css/editor.css', './js/main.js', './icons/icon-192.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

const isPinnedCdn = (url) => url.hostname === 'cdn.jsdelivr.net' && /@\d/.test(url.pathname);

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.open(VERSION).then(async (cache) => {
        const cached = await cache.match(req, { ignoreSearch: true });
        const network = fetch(req)
          .then((res) => {
            if (res.ok) cache.put(req, res.clone());
            return res;
          })
          .catch(() => cached);
        return cached || network;
      }),
    );
    return;
  }

  if (isPinnedCdn(url)) {
    event.respondWith(
      caches.open(VERSION).then(async (cache) => {
        const cached = await cache.match(req);
        if (cached) return cached;
        const res = await fetch(req);
        if (res.ok) cache.put(req, res.clone());
        return res;
      }),
    );
  }
  // Other origins: let the browser handle it (network only).
});
