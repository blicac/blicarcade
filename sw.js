const CACHE_NAME = 'blicarcade-v10';

const PRECACHE_URLS = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './manifest.json',
  './games/sudoku/',
  './games/sudoku/index.html',
  './games/sudoku/style.css',
  './games/sudoku/game.js',
  './games/paper-glide/',
  './games/paper-glide/index.html',
  './games/paper-glide/style.css',
  './games/paper-glide/game.js',
  './games/chomp-town/',
  './games/chomp-town/index.html',
  './games/chomp-town/style.css',
  './games/chomp-town/game.js',
  './games/chess/',
  './games/chess/index.html',
  './games/chess/style.css',
  './games/chess/game.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS))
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

  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then((cached) => {
      if (cached) return cached;

      // Normalize clean directory paths (e.g. /games/sudoku -> /games/sudoku/index.html)
      if (request.mode === 'navigate') {
        const cleanPath = url.pathname.endsWith('/')
          ? `${url.pathname}index.html`
          : `${url.pathname}/index.html`;
        return caches.match(cleanPath, { ignoreSearch: true }).then((fallback) => {
          if (fallback) return fallback;
          return fetchAndCache(request);
        });
      }

      return fetchAndCache(request);
    })
  );
});

function fetchAndCache(request) {
  return fetch(request).then((response) => {
    if (!response || response.status !== 200 || response.type !== 'basic') {
      return response;
    }
    const copy = response.clone();
    caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
    return response;
  });
}
