/**
 * Service Worker PWA para o Sistema de Gestão Empresarial — RD (Fallback padrão v0.0.203)
 */
const APP_VERSION = '0.0.547'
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
  // Força o novo Service Worker a assumir imediatamente sem aguardar abas antigas fecharem
  self.skipWaiting()
  event.waitUntil(
    caches.open(CACHE_STATIC_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS).catch((err) => {
        console.warn('[SW] Aviso ao pre-cachear assets estáticos:', err)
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
            // Deletar TODOS os caches que não pertençam à versão atual corrente
            if (name !== CACHE_STATIC_NAME && name !== CACHE_RUNTIME_NAME) {
              console.log('[SW] Purgando cache antigo na ativação:', name)
              return caches.delete(name)
            }
            return null
          }),
        )
      })
      .then(() => {
        // Clientes assumidos imediatamente pelo novo SW ativado
        return self.clients.claim()
      }),
  )
})

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)

  if (!url.protocol.startsWith('http')) return
  if (request.method !== 'GET') return

  // 1. version.json SEMPRE diretamente da rede (network-first estrito com fallback mínimo offline, no-store)
  // Nunca servir de cache para que a detecção de nova versão seja 100% em tempo real
  if (url.pathname === '/version.json' || url.pathname.endsWith('/version.json')) {
    event.respondWith(
      fetch(request, {
        cache: 'no-store',
        headers: {
          'Cache-Control': 'no-cache, no-store, must-revalidate, max-age=0',
          Pragma: 'no-cache',
          Expires: '0',
        },
      }).catch(async () => {
        // Fallback mínimo se rede indisponível
        const cached = await caches.match(request)
        if (cached) return cached
        return new Response(JSON.stringify({ error: 'offline', version: APP_VERSION }), {
          status: 503,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store, no-cache, must-revalidate',
          },
        })
      }),
    )
    return
  }

  // 2. delivery-conclusions.json SEMPRE diretamente da rede (network-first no-store)
  // Garante que novos registros escritos pelo backend apareçam imediatamente
  if (
    url.pathname === '/delivery-conclusions.json' ||
    url.pathname.endsWith('/delivery-conclusions.json')
  ) {
    event.respondWith(
      fetch(request, {
        cache: 'no-store',
        headers: {
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          Pragma: 'no-cache',
        },
      }).catch(async () => {
        // Fallback apenas se rede offline
        const cached = await caches.match(request)
        if (cached) return cached
        return new Response(JSON.stringify({ error: 'offline' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json; charset=utf-8' },
        })
      }),
    )
    return
  }

  // 3. API PocketBase e backend — sempre rede direta (network-only)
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

  // 4. HTML de navegação (index.html e qualquer rota de SPA): Network-First estrito
  // Busca sempre a versão mais nova do servidor para não prender bundles antigos indefinidamente.
  // Salva no cache /index.html canônico para permitir que qualquer rota funcione offline.
  const isHtmlNavigation =
    request.mode === 'navigate' ||
    request.destination === 'document' ||
    url.pathname === '/' ||
    url.pathname.endsWith('/index.html')

  if (isHtmlNavigation) {
    event.respondWith(
      fetch(request, {
        cache: 'no-store',
        headers: {
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          Pragma: 'no-cache',
        },
      })
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const copy1 = networkResponse.clone()
            const copy2 = networkResponse.clone()
            caches.open(CACHE_STATIC_NAME).then((cache) => {
              // Salva tanto na rota atual quanto na chave canônica '/index.html'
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
          const cachedRoot = await caches.match('/')
          if (cachedRoot) return cachedRoot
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
    caches.keys().then((names) => {
      names.forEach((name) => {
        caches.delete(name)
      })
    })
  }
  if (event.data && event.data.type === 'GET_VERSION') {
    event.ports?.[0]?.postMessage({ version: APP_VERSION, cacheVersion: CACHE_VERSION })
  }
})
