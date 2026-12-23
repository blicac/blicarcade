const CACHE_NAME = 'blicarcade-v11';

const PRECACHE_URLS = [
  '/',
  '/style.css',
  '/app.js',
  '/manifest.json',
  '/games/sudoku/',
  '/games/sudoku/style.css',
  '/games/sudoku/game.js',
  '/games/paper-glide/',
  '/games/paper-glide/style.css',
  '/games/paper-glide/game.js',
  '/games/chomp-town/',
  '/games/chomp-town/style.css',
  '/games/chomp-town/game.js',
  '/games/chess/',
  '/games/chess/style.css',
  '/games/chess/game.js'
];

function cleanResponse(response) {
  if (!response || !response.redirected) return response;
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: response.headers
  });
}

function normalizeCleanPath(pathname) {
  let clean = pathname.replace(/\/index\.html$/i, '/');
  if (!clean.endsWith('/') && !/\.[^/]+$/.test(clean)) {
    clean = `${clean}/`;
  }
  return clean;
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.all(
        PRECACHE_URLS.map((url) =>
          fetch(url, { redirect: 'follow' }).then((response) => {
            if (!response || !response.ok) {
              throw new Error(`Failed to precache ${url}: ${response ? response.status : 'no response'}`);
            }
            return cache.put(url, cleanResponse(response));
          })
        )
      )
    )
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    const cleanPath = normalizeCleanPath(url.pathname);
    event.respondWith(
      caches.match(cleanPath, { ignoreSearch: true }).then((cached) => {
        if (cached) return cleanResponse(cached);
        return fetch(cleanPath, { redirect: 'follow' })
          .then((response) => {
            const cleaned = cleanResponse(response);
            if (cleaned && cleaned.status === 200 && cleaned.type === 'basic') {
              const copy = cleaned.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(cleanPath, copy));
            }
            return cleaned;
          })
          .catch(() =>
            caches.match(cleanPath, { ignoreSearch: true }).then((fallback) =>
              fallback ? cleanResponse(fallback) : caches.match('/').then(cleanResponse)
            )
          );
      })
    );
    return;
  }

  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then((cached) => {
      if (cached) return cleanResponse(cached);
      return fetch(request, { redirect: 'follow' }).then((response) => {
        const cleaned = cleanResponse(response);
        if (cleaned && cleaned.status === 200 && cleaned.type === 'basic') {
          const copy = cleaned.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return cleaned;
      });
    })
  );
});
