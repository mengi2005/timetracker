const scope = self.registration.scope;
const cachePrefix = `time-tracker:${scope}:`;
// Increment this version when app shell assets change.
const cacheName = `${cachePrefix}v2`;
const appShell = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './grid.js',
  './ui.js',
  './model.mjs',
  './time.mjs',
  './sync.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
].map(path => new URL(path, scope).href);
const indexUrl = new URL('./index.html', scope).href;
const shellUrls = new Set(appShell);
const navigationPaths = new Set([new URL(scope).pathname, new URL(indexUrl).pathname]);

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache =>
    cache.addAll(appShell.map(url => new Request(url, { cache: 'reload' }))),
  ).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter(key => key.startsWith(cachePrefix) && key !== cacheName)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  let cacheKey = url.href;
  if (request.mode === 'navigate' && navigationPaths.has(url.pathname)) {
    cacheKey = indexUrl;
  } else if (!shellUrls.has(cacheKey)) {
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    return await cache.match(cacheKey) || fetch(request);
  })());
});
