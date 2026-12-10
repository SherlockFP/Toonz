// The version token below is replaced with package.json's version at build (vite.config.ts): each release drops old caches on activate.
const VERSION = 'nookhatch-__APP_VERSION__'

self.addEventListener('install', () => self.skipWaiting())

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

async function put(req, res) {
  if (res.ok && res.type === 'basic') (await caches.open(VERSION)).put(req, res.clone())
  return res
}

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return
  if (req.mode === 'navigate') {
    // network-first so deploys show up; cached shell when offline
    e.respondWith(fetch(req).then((r) => put(req, r)).catch(() => caches.match(req).then((r) => r || caches.match('./index.html') || caches.match('./'))))
    return
  }
  // cache-first: hashed assets, img/, manifest, favicon
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((r) => put(req, r))))
})
