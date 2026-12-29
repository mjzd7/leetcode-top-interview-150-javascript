/* Invariant Service Worker — offline shell & asset caching.
 * Bump CACHE_VERSION whenever you want to force-invalidate cached shell files.
 */
const CACHE_VERSION = 'v2';
const SHELL_CACHE = `invariant-shell-${CACHE_VERSION}`;
const RUNTIME_CACHE = `invariant-runtime-${CACHE_VERSION}`;

const PRECACHE_URLS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/pwa.js',
  '/curriculum-data.js',
  '/chat-widget.js',
  '/assets/theme.css',
  '/assets/cursor.css',
  '/assets/cursor.js',
  '/assets/chat-widget.css',
  '/assets/fonts/fonts.css',
  '/assets/icons/icon.svg',
  '/assets/icons/icon-192.png',
  '/assets/icons/icon-512.png',
  '/assets/icons/icon-maskable-512.png',
  '/assets/icons/apple-touch-icon.png',
];

const CDN_ORIGINS = new Set([
  'https://cdn.tailwindcss.com',
  'https://cdn.jsdelivr.net',
  'https://cdnjs.cloudflare.com',
  'https://fonts.googleapis.com',
  'https://fonts.gstatic.com',
]);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then(async (cache) => {
      // Use allSettled so a single missing optional asset does not block SW install.
      await Promise.allSettled(
        PRECACHE_URLS.map((url) =>
          cache.add(new Request(url, { cache: 'reload' })).catch(() => {})
        )
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== SHELL_CACHE && key !== RUNTIME_CACHE)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  const isSameOrigin = url.origin === self.location.origin;

  // Never cache live API routes (AI chat, QuickJS judge, auth).
  if (isSameOrigin && url.pathname.startsWith('/api/')) return;

  // Page navigations: network-first, falling back to cached app shell when offline.
  if (request.mode === 'navigate' && isSameOrigin) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(SHELL_CACHE).then((cache) => cache.put('/index.html', copy));
          }
          return response;
        })
        .catch(() => caches.match('/index.html').then((cached) => cached || caches.match('/')))
    );
    return;
  }

  // Curriculum & search bundles: network-first so phones always see newly deployed chapters immediately.
  if (isSameOrigin && (url.pathname === '/curriculum-data.js' || url.pathname === '/search-index.json')) {
    event.respondWith(
      fetch(request, { cache: 'no-store' })
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  // Same-origin static assets: stale-while-revalidate for fast loads + background updates.
  if (isSameOrigin) {
    event.respondWith(
      caches.open(RUNTIME_CACHE).then((runtime) =>
        runtime.match(request).then((runtimeCached) =>
          caches.match(request).then((fallbackCached) => {
            const cached = runtimeCached || fallbackCached;
            const network = fetch(request)
              .then((response) => {
                if (response.ok) {
                  runtime.put(request, response.clone());
                }
                return response;
              })
              .catch(() => cached);
            return cached || network;
          })
        )
      )
    );
    return;
  }

  // Known CDN assets (Tailwind, Mermaid, KaTeX, Prism, Google Fonts): cache-first.
  if (CDN_ORIGINS.has(url.origin)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request)
          .then((response) => {
            if (response.ok || response.type === 'opaque') {
              const copy = response.clone();
              caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          })
          .catch(() => cached);
      })
    );
  }
});
