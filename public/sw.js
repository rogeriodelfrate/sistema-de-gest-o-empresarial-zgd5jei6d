/**
 * Service Worker PWA — Sistema de Gestão Empresarial RD (v0.0.590, mecanismo definitivo)
 *
 * Estratégia:
 * - Purge por versão no activate (apaga QUALQUER cache que não seja desta versão)
 * - version.json, delivery-conclusions.json e HTML: network-first estrito (no-store)
 * - API/backend: network-only
 * - Assets com hash em /assets/: cache-first (imutáveis)
 * - skipWaiting + clients.claim: nova versão assume imediatamente
 */
const APP_VERSION = '0.0.1005'
const CACHE_STATIC_NAME = `rd-gestao-v${APP_VERSION}-app-shell`
const CACHE_RUNTIME_NAME = `rd-gestao-v${APP_VERSION}-runtime`

// App shell essencial inicial
const STATIC_ASSETS = [
  '/manifest.webmanifest',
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
    caches.open(CACHE_STATIC_NAME).then((cache) =>
      cache.addAll(STATIC_ASSETS).catch((err) => {
        console.warn('[SW] Aviso ao pre-cachear assets estáticos:', err)
      }),
    ),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((cacheNames) =>
        Promise.all(
          cacheNames.map((name) => {
            // PURGE POR VERSÃO: qualquer cache que não pertença a ESTA versão é apagado
            if (name !== CACHE_STATIC_NAME && name !== CACHE_RUNTIME_NAME) {
              console.log('[SW] Purge por versão — apagando cache antigo:', name)
              return caches.delete(name)
            }
            return null
          }),
        ),
      )
      .then(() => self.clients.claim()),
  )
})

function noStoreHeaders() {
  return {
    cache: 'no-store',
    headers: {
      'Cache-Control': 'no-cache, no-store, must-revalidate, max-age=0',
      Pragma: 'no-cache',
      Expires: '0',
    },
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)

  if (!url.protocol.startsWith('http')) return
  if (request.method !== 'GET') return
  if (url.origin !== self.location.origin) return

  // 1. version.json / delivery-conclusions.json: SEMPRE rede, nunca cache
  if (
    url.pathname.endsWith('/version.json') ||
    url.pathname.endsWith('/delivery-conclusions.json')
  ) {
    event.respondWith(
      fetch(request, noStoreHeaders()).catch(
        async () =>
          (await caches.match(request)) ||
          new Response(JSON.stringify({ error: 'offline' }), {
            status: 503,
            headers: { 'Content-Type': 'application/json; charset=utf-8' },
          }),
      ),
    )
    return
  }

  // 2. backend-config.json: sempre rede (determina para onde o app aponta)
  if (url.pathname.endsWith('/backend-config.json')) {
    event.respondWith(
      fetch(request, noStoreHeaders()).catch(
        async () => (await caches.match(request)) || Response.error(),
      ),
    )
    return
  }

  // 3. API PocketBase e backend: network-only
  if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/backend/')) {
    event.respondWith(
      fetch(request).catch(
        () =>
          new Response(
            JSON.stringify({
              code: 503,
              message: 'Sem conexão com a internet no momento.',
              data: {},
            }),
            { status: 503, headers: { 'Content-Type': 'application/json; charset=utf-8' } },
          ),
      ),
    )
    return
  }

  // 4. HTML de navegação (SPA): network-first estrito, sem servir HTML de cache se houver rede
  const isHtmlNavigation =
    request.mode === 'navigate' ||
    request.destination === 'document' ||
    url.pathname === '/' ||
    url.pathname.endsWith('/index.html')

  if (isHtmlNavigation) {
    event.respondWith(
      fetch(request, noStoreHeaders())
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const copy1 = networkResponse.clone()
            const copy2 = networkResponse.clone()
            caches.open(CACHE_STATIC_NAME).then((cache) => {
              cache.put(request, copy1).catch(() => {})
              cache.put('/index.html', copy2).catch(() => {})
            })
          }
          return networkResponse
        })
        .catch(async () => {
          const cachedExact = await caches.match(request)
          if (cachedExact) return cachedExact
          const cachedIndex = await caches.match('/index.html')
          if (cachedIndex) return cachedIndex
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

  // 5. Assets com hash em /assets/: imutáveis → cache-first com refresh em background
  const isHashedAsset = url.pathname.startsWith('/assets/')
  if (isHashedAsset) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((networkResponse) => {
            if (networkResponse && networkResponse.status === 200) {
              const copy = networkResponse.clone()
              caches.open(CACHE_RUNTIME_NAME).then((cache) => cache.put(request, copy))
            }
            return networkResponse
          }),
      ),
    )
    return
  }

  // 6. Outros recursos (ícones, imagens estáticas): stale-while-revalidate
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
  if (event.data && (event.data.type === 'SKIP_WAITING' || event.data === 'SKIP_WAITING')) {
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
  if (event.data && event.data.type === 'PURGE_ALL_CACHES') {
    caches.keys().then((names) => names.forEach((name) => caches.delete(name)))
  }
  if (event.data && event.data.type === 'GET_VERSION') {
    event.ports?.[0]?.postMessage({ version: APP_VERSION, cacheVersion: CACHE_STATIC_NAME })
  }
})
