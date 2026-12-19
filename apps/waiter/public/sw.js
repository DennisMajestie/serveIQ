const CACHE_NAME = 'serveiq-cache-v3';
const API_CACHE = 'serveiq-api-v2';
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/icon-192x192.png',
  '/icon-512x512.png',
];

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
      Promise.all(keys.filter((k) => k !== CACHE_NAME && k !== API_CACHE).map((k) => caches.delete(k)))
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
  // These only exist during development but would 404/ERR_FAILED if a stale
  // dev bundle ever ends up behind this worker.
  if (url.pathname.startsWith('/@') || url.pathname.includes('node_modules/.vite')) return;

  // API requests — network-first, cache fallback (GET only)
  if (url.pathname.startsWith('/api/')) {
    if (request.method === 'GET') {
      event.respondWith(networkFirstWithCache(request, API_CACHE));
    }
    return;
  }

  // App navigation — network-first so new deployments are picked up
  // instead of serving a stale cached index.html forever.
  if (request.mode === 'navigate') {
    event.respondWith(networkFirstWithCache(request, CACHE_NAME, '/'));
    return;
  }

  // Static assets — cache-first (hashed filenames make staleness safe)
  event.respondWith(
    caches.match(request).then((cached) => cached || fetch(request).then((response) => {
      if (request.method !== 'GET') return response;
      const clone = response.clone();
      caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
      return response;
    }))
  );
});

// ===== Phone alerts =====
// Runs when the server sends an alert, even with the app closed or the screen
// off. The phone plays its own notification sound; a page cannot choose it.
self.addEventListener('push', (event) => {
  let alert = {};
  try {
    alert = event.data.json();
  } catch {
    // An alert that cannot be read still has to show something.
  }
  event.waitUntil(showAlert(alert));
});

async function showAlert(alert) {
  if (alert.kind === 'kitchen') {
    // Only chefs get these, and their open screen already reads the order aloud.
    const pages = await self.clients.matchAll({ type: 'window' });
    const open = pages.some((page) => page.visibilityState === 'visible');
    // Safari cancels alerts for an app that receives one without showing it.
    if (open && !/iPhone|iPad|Macintosh/.test(self.navigator.userAgent)) return;
  }
  await self.registration.showNotification(alert.title || 'ServeIQ', {
    body: alert.body || 'Open the app to see what is new.',
    // Same tag: a repeat replaces the last one, and renotify makes it ring again.
    tag: alert.tag || 'serveiq',
    renotify: true,
    requireInteraction: alert.kind !== 'test',
    vibrate: [500, 200, 500, 200, 900],
    icon: '/icon-192x192.png',
    badge: '/favicon-96x96.png',
    data: { url: alert.url || '/', seen: alert.seen },
  });
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const { url, seen } = event.notification.data || {};
  event.waitUntil(Promise.all([openApp(url || '/'), seen && markSeen(seen)]));
});

async function openApp(url) {
  const [page] = await self.clients.matchAll({ type: 'window' });
  if (!page) return self.clients.openWindow(url);
  page.postMessage({ type: 'open', url });
  return page.focus();
}

/** Stops the repeats. If it fails they end by themselves after a few rings. */
function markSeen(token) {
  return fetch('/api/v1/push/seen', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  }).catch(() => undefined);
}

async function networkFirstWithCache(request, cacheName, fallbackUrl) {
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
    if (fallbackUrl) {
      const fallback = await caches.match(fallbackUrl);
      if (fallback) return fallback;
    }
    return new Response(JSON.stringify({ offline: true, message: 'You are offline. Cached data may be stale.' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}
