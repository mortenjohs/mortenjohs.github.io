// Offline support (see docs/DECISIONS.md D20). Hand-written, no build plugin:
// - page navigations: network first, cached copy when offline;
// - everything else from this origin (hashed JS/CSS, icons): cache first, filled as fetched;
// - after a fresh page arrives, hashed files it no longer uses are removed from the cache
//   (each build has new file names, so they would otherwise pile up).
// Bump VERSION to drop old caches after a breaking change to this file.
const VERSION = 'v1';
const CACHE = `chord-variants-${VERSION}`;

self.addEventListener('install', (event) => {
  // Pre-cache the shell so the first offline visit works after one online visit.
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './manifest.webmanifest', './icon.svg'])));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      // Caches belong to the whole origin, which hosts other apps too: only drop our own.
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('chord-variants-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) {
            const copy = res.clone();
            event.waitUntil(copy.text().then(async (html) => {
              const c = await caches.open(CACHE);
              await c.put('./', new Response(html, { headers: copy.headers }));
              await prune(c, html);
            }));
          }
          return res;
        })
        .catch(() => caches.match('./')),
    );
    return;
  }

  event.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(req, copy));
          }
          return res;
        }),
    ),
  );
});

/**
 * Drop cached build files (assets/…) the current page doesn't reference: they belong to
 * older versions. Everything the app loads is linked from index.html (one JS and one CSS
 * file); if the build ever splits code into lazily loaded chunks, keep those too.
 */
async function prune(cache, html) {
  const used = new Set([...html.matchAll(/assets\/[\w.-]+/g)].map((m) => m[0]));
  const keys = await cache.keys();
  await Promise.all(
    keys
      .filter((req) => {
        const path = new URL(req.url).pathname;
        const i = path.indexOf('/assets/');
        return i !== -1 && !used.has(path.slice(i + 1));
      })
      .map((req) => cache.delete(req)),
  );
}
