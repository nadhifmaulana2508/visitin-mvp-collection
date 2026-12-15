self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return

  const requestUrl = new URL(event.request.url)
  if (requestUrl.origin !== self.location.origin || requestUrl.pathname.includes('/api/')) return

  // Keep pages and account data network-only; the worker enables PWA install
  // without caching authenticated responses on shared devices.
  event.respondWith(fetch(event.request))
})
