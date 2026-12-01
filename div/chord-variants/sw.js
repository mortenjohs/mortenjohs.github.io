// Offline support (see docs/DECISIONS.md D20). Hand-written, no build plugin:
// - page navigations: network first, cached copy when offline;
// - everything else from this origin (hashed JS/CSS, icons): cache first, filled as fetched.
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
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('./', copy));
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
