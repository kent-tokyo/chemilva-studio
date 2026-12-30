// Serves this build from its own cache, so the app works with no network. Only the files of
// the build are kept: nothing the user opens or types ever reaches the cache.
// BUILD and FILES are written in by the build (vite.config.ts).
const CACHE = `studio-${BUILD}`

// During a deploy a host can answer a missing file with the app's page: that is not the file.
const isFile = (url, response) =>
  response.ok && (url === '/' || url.endsWith('.html') || !response.headers.get('content-type')?.startsWith('text/html'))

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE)
      try {
        await Promise.all(
          FILES.map(async (url) => {
            const response = await fetch(new Request(url, { cache: 'reload' }))
            if (!isFile(url, response)) throw new Error(`Not fetched: ${url}`)
            await cache.put(url, response)
          }),
        )
      } catch (error) {
        // A build is kept whole or not at all; the browser tries again later.
        await caches.delete(CACHE)
        throw error
      }
    })(),
  )
})

self.addEventListener('activate', (event) => {
  // The build before this one is kept for tabs still running it.
  event.waitUntil(
    caches.keys().then(async (names) => {
      const older = names.filter((n) => n.startsWith('studio-') && n !== CACHE)
      await Promise.all(older.slice(0, -1).map((n) => caches.delete(n)))
      await self.clients.claim()
    }),
  )
})

self.addEventListener('message', (event) => {
  if (event.data === 'activate') void self.skipWaiting()
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE)
      // Every address of the app is the same page; a file with an extension is itself.
      const found = await cache.match(request.mode === 'navigate' && !url.pathname.includes('.') ? '/' : request, { ignoreSearch: true, ignoreVary: true })
      if (found) return found
      const kept = await caches.match(request, { ignoreVary: true })
      if (kept) return kept
      const response = await fetch(request)
      // Text recognition is left out of the install and kept once it has been used.
      if (url.pathname.startsWith('/ocr/') && isFile(url.pathname, response)) await cache.put(request, response.clone())
      return response
    })(),
  )
})
