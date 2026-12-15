const CACHE_NAME = 'menu-cache-v3';
const STATIC_ASSETS = [
  '/',
  '/index.html',
];

const PUBLIC_API = /^\/api\/v1\/public\/(menu|ads)\/[^/]+$/;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      for (const url of STATIC_ASSETS) {
        try {
          const response = await fetch(url);
          if (response.ok) {
            await cache.put(url, response);
          }
        } catch {
          // skip assets that fail to fetch
        }
      }
    })()
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip non-HTTP(S) requests (e.g. chrome-extension://)
  if (!url.protocol.startsWith('http')) return;

  // Only handle same-origin requests. Cross-origin fetches are never cached.
  if (url.origin !== self.location.origin) return;

  // Skip the service worker itself so updates are always fetched fresh.
  if (url.pathname === '/sw.js') return;

  // Bypass dev-server / tooling virtual modules (Angular HMR, Vite internals).
  if (url.pathname.startsWith('/@') || url.pathname.includes('node_modules/.vite')) return;

  // API requests go straight to the network. Orders, tabs and payments belong to
  // one guest and change by the minute, so they are never stored on the phone.
  // Only the menu itself is kept, so it still opens on a bad connection.
  if (url.pathname.startsWith('/api/')) {
    if (request.method === 'GET' && PUBLIC_API.test(url.pathname)) {
      event.respondWith(networkFirstWithCache(request, CACHE_NAME));
    }
    return;
  }

  // App navigation — network-first so new deployments are picked up
  // instead of serving a stale cached index.html forever.
  if (request.mode === 'navigate') {
    event.respondWith(networkFirstNavigation(request));
    return;
  }

  // Static assets — cache-first (hashed filenames make staleness safe)
  event.respondWith(
    caches.match(request).then((cached) => cached || fetch(request).then((response) => {
      if (request.method !== 'GET' || !response.ok) return response;
      const clone = response.clone();
      caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
      return response;
    }))
  );
});

// Every address loads the same page. It is stored once under '/', so addresses
// containing tracking codes do not pile up on the phone.
async function networkFirstNavigation(request) {
  try {
    const response = await fetch(request);
    if (response.ok) {
      const cache = await caches.open(CACHE_NAME);
      cache.put('/', response.clone());
    }
    return response;
  } catch {
    return (await caches.match('/')) || Response.error();
  }
}

async function networkFirstWithCache(request, cacheName) {
  try {
    const response = await fetch(request);
    if (response.ok) {
      const clone = response.clone();
      const cache = await caches.open(cacheName);
      cache.put(request, clone);
    }
    return response;
  } catch {
    const cached = await caches.match(request);
    if (cached) return cached;
    return new Response(JSON.stringify({ offline: true, message: 'You are offline.' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
