const prefix = 'collyge-family-operations-';
const cacheName = prefix + '1.0.0';
const files = [
  './', './index.html', './manifest.webmanifest', './version.json',
  './src/ui/theme-red-black.css', './src/ui/app-shell.js', './src/ui/pwa-install-modal.js',
  './src/ui/fast-keypad.js', './src/core/module-registry.js', './src/core/state.js', './src/core/env-config.js'
];
const scope = self.registration.scope;
const urls = new Set(files.map(file => new URL(file, scope).href));

self.addEventListener('install', event => {
  event.waitUntil(precache());
});

async function precache() {
  const cache = await caches.open(cacheName);
  await cache.addAll(files.map(file => new Request(new URL(file, scope), { cache: 'reload' })));
  await self.skipWaiting();
}

self.addEventListener('activate', event => {
  event.waitUntil(activate());
});

async function activate() {
  const names = await caches.keys();
  const old = names.filter(name => name.startsWith(prefix) && name !== cacheName);
  await Promise.all(old.map(name => caches.delete(name)));
  await self.clients.claim();
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const key = request.mode === 'navigate' && request.url.split('?')[0] === scope ? scope : request.url;
  if (urls.has(key)) event.respondWith(cacheFirst(request, key));
});

async function cacheFirst(request, key) {
  let timer;
  try {
    const deadline = new Promise(resolve => {
      timer = setTimeout(resolve, 1200);
    });
    const hit = await Promise.race([caches.match(key, { cacheName }), deadline]);
    if (hit) return hit;
  } catch (error) {
    console.warn('Shell cache unavailable', error.name);
  } finally {
    clearTimeout(timer);
  }
  return fetch(request);
}
