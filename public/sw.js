// Keeps the built files on the device, so the game opens quickly after the first visit.
// Files in assets/ carry a hash in their name and never change; the page itself always comes from the network first.
const CACHE = 'drone-rush';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

async function page(request) {
  const cache = await caches.open(CACHE);
  try {
    const fresh = await fetch(request);
    if (fresh.ok) {
      const html = await fresh.clone().text();
      await cache.put('./', fresh.clone());
      // the page names every file it needs, so anything else is from an older version
      for (const old of await cache.keys()) {
        const name = old.url.split('/assets/')[1];
        if (name && !html.includes(name)) await cache.delete(old);
      }
    }
    return fresh;
  } catch (error) {
    const saved = await cache.match('./');
    if (saved) return saved;
    throw error;
  }
}

async function asset(request) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(request);
  if (saved) return saved;
  const fresh = await fetch(request);
  if (fresh.ok) await cache.put(request, fresh.clone());
  return fresh;
}

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (e.request.mode === 'navigate') e.respondWith(page(e.request));
  else if (url.pathname.includes('/assets/')) e.respondWith(asset(e.request));
});
