/**
 * Service Worker PWA para o Sistema de Gestão Empresarial — RD (Fallback padrão v0.0.105)
 */

const APP_VERSION = '0.0.106'
const CACHE_VERSION = `rd-gestao-v${APP_VERSION}`
const CACHE_STATIC_NAME = `${CACHE_VERSION}-app-shell`
const CACHE_RUNTIME_NAME = `${CACHE_VERSION}-runtime`

// App shell essencial inicial
const STATIC_ASSETS = [
  '/manifest.webmanifest',
  '/manifest.webmanifest?v=' + APP_VERSION,
  '/pwa-icon.svg',
  '/pwa-icon-maskable.svg',
  '/pwa-icon-192.png',
  '/pwa-icon-512.png',
  '/pwa-icon-maskable-512.png',
  '/pwa-192.png',
  '/pwa-512.png',
  '/pwa-512-maskable.png',
  '/apple-touch-icon.png',
  '/favicon.ico',
  '/favicon-32x32.png',
]

self.addEventListener('install', (event) => {
  self.skipWaiting()
  event.waitUntil(
    caches.open(CACHE_STATIC_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS).catch((err) => {
        console.warn('[SW Fallback] Aviso ao pre-cachear assets:', err)
      })
    }),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((cacheNames) => {
        return Promise.all(
          cacheNames.map((name) => {
            if (!name.includes(CACHE_VERSION)) {
              console.log('[SW Fallback] Purgando cache legado:', name)
              return caches.delete(name)
            }
            return null
          }),
        )
      })
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)

  if (!url.protocol.startsWith('http')) return
  if (request.method !== 'GET') return

  if (url.pathname === '/version.json' || url.pathname.endsWith('/version.json')) {
    event.respondWith(
      fetch(request, { cache: 'no-store' }).catch(() => {
        return new Response(JSON.stringify({ error: 'offline', version: APP_VERSION }), {
          status: 503,
          headers: { 'Content-Type': 'application/json; charset=utf-8' },
        })
      }),
    )
    return
  }

  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.includes('/api/collections/') ||
    url.pathname.startsWith('/backend/')
  ) {
    event.respondWith(
      fetch(request).catch(() => {
        return new Response(
          JSON.stringify({
            code: 503,
            message: 'Sem conexão com a internet no momento.',
            data: {},
          }),
          {
            status: 503,
            headers: { 'Content-Type': 'application/json; charset=utf-8' },
          },
        )
      }),
    )
    return
  }

  const isHtmlNavigation =
    request.mode === 'navigate' ||
    request.destination === 'document' ||
    url.pathname === '/' ||
    url.pathname.endsWith('/index.html')

  if (isHtmlNavigation) {
    event.respondWith(
      fetch(request, { cache: 'no-store' }).catch(async () => {
        return new Response(
          'Offline: Conecte-se à internet para carregar o aplicativo RD Gestão.',
          {
            status: 503,
            headers: { 'Content-Type': 'text/html; charset=utf-8' },
          },
        )
      }),
    )
    return
  }

  const isCodeAsset =
    url.pathname.endsWith('.js') ||
    url.pathname.endsWith('.css') ||
    (url.pathname.startsWith('/assets/') &&
      (url.pathname.endsWith('.js') || url.pathname.endsWith('.css')))

  if (isCodeAsset) {
    event.respondWith(
      fetch(request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const copy = networkResponse.clone()
            caches.open(CACHE_RUNTIME_NAME).then((cache) => cache.put(request, copy))
          }
          return networkResponse
        })
        .catch(async () => {
          const cached = await caches.match(request)
          if (cached) return cached
          return new Response('/* Offline: asset não disponível */', {
            status: 503,
            headers: { 'Content-Type': 'application/javascript; charset=utf-8' },
          })
        }),
    )
    return
  }

  event.respondWith(
    caches.match(request).then((cachedResponse) => {
      const fetchPromise = fetch(request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const copy = networkResponse.clone()
            caches.open(CACHE_RUNTIME_NAME).then((cache) => cache.put(request, copy))
          }
          return networkResponse
        })
        .catch(() => cachedResponse)

      return cachedResponse || fetchPromise
    }),
  )
})

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting()
  }
  if (event.data && event.data.type === 'PURGE_OLD_CACHES') {
    caches.keys().then((names) => {
      names.forEach((name) => {
        if (name !== CACHE_STATIC_NAME && name !== CACHE_RUNTIME_NAME) {
          caches.delete(name)
        }
      })
    })
  }
  if (event.data && event.data.type === 'GET_VERSION') {
    event.ports?.[0]?.postMessage({ version: APP_VERSION, cacheVersion: CACHE_VERSION })
  }
})
