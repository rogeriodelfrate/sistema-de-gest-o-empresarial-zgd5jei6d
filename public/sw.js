/**
 * Service Worker PWA para o Sistema de Gestão Empresarial — RD
 *
 * Estratégias:
 * 1. App Shell (index.html, JS, CSS, fontes e ícones locais): Stale-While-Revalidate com cache para abrir offline após 1ª visita
 * 2. Dados do PocketBase (APIs /api/*): Network-First estrito, NUNCA armazena respostas POST/PUT/DELETE/PATCH
 * 3. CDN externa e recursos estáticos: Cache-First com fallback para rede
 * 4. Navegação offline: serve index.html (App Shell SPA) para navegação caso a rede caia
 */

const CACHE_VERSION = 'rd-gestao-v4-official-logo'
const CACHE_STATIC_NAME = `${CACHE_VERSION}-app-shell`
const CACHE_RUNTIME_NAME = `${CACHE_VERSION}-runtime`

// App shell essencial inicial
const STATIC_ASSETS = [
  '/',
  '/?rd_pwa=1',
  '/index.html',
  '/manifest.webmanifest',
  '/manifest.webmanifest?v=0.0.43',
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
// Instalação do Service Worker
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_STATIC_NAME)
      .then((cache) => {
        return cache.addAll(STATIC_ASSETS).catch((err) => {
          console.warn('[SW] Aviso ao pre-cachear alguns assets do app shell:', err)
        })
      })
      .then(() => {
        // Ativar imediatamente a nova versão sem travar a aba ativa
        return self.skipWaiting()
      }),
  )
})

// Ativação do Service Worker e limpeza de caches antigos
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((cacheNames) => {
        return Promise.all(
          cacheNames.map((name) => {
            if (name !== CACHE_STATIC_NAME && name !== CACHE_RUNTIME_NAME) {
              return caches.delete(name)
            }
            return null
          }),
        )
      })
      .then(() => {
        return self.clients.claim()
      }),
  )
})

// Interceptação de requisições de rede
self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)

  // 1. Ignorar esquemas não suportados (ex: chrome-extension, blob, etc.)
  if (!url.protocol.startsWith('http')) {
    return
  }

  // 2. Não interceptar requisições que não sejam GET (POST, PUT, DELETE, PATCH nunca vão para cache)
  if (request.method !== 'GET') {
    return
  }

  // 3. PocketBase API e rotas de dados dinâmicos (/api/*): Network-First estrito
  // Garantir que dados de propostas, clientes, estoque e login nunca venham obsoletos!
  if (url.pathname.startsWith('/api/') || url.pathname.includes('/api/collections/')) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          // Apenas retornamos a resposta da rede viva diretamente.
          return response
        })
        .catch(() => {
          // Se a rede falhar completamente, tentar retornar um JSON amigável de erro de conexão
          return new Response(
            JSON.stringify({
              code: 503,
              message:
                'Sem conexão com a internet no momento. Reconecte para sincronizar os dados.',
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

  // 4. Navegações HTML (SPA): Network-First com fallback para o index.html em cache (App Shell Offline)
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.ok) {
            const copy = networkResponse.clone()
            caches.open(CACHE_STATIC_NAME).then((cache) => cache.put(request, copy))
          }
          return networkResponse
        })
        .catch(async () => {
          const cached = await caches.match(request)
          if (cached) return cached

          // Fallback para o index.html da raiz (SPA)
          const indexHtml = await caches.match('/index.html')
          if (indexHtml) return indexHtml

          const root = await caches.match('/')
          if (root) return root

          return new Response('Offline: Aplicativo RD Gestão não pôde carregar.', {
            status: 503,
            headers: { 'Content-Type': 'text/html; charset=utf-8' },
          })
        }),
    )
    return
  }

  // 5. Manifest webmanifest: SEMPRE buscar na rede primeiro para garantir que alterações
  // de nome, ícones ou id sejam atualizadas imediatamente pelo navegador
  if (url.pathname.endsWith('.webmanifest') || url.pathname.includes('manifest')) {
    event.respondWith(
      fetch(request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const copy = networkResponse.clone()
            caches.open(CACHE_RUNTIME_NAME).then((cache) => cache.put(request, copy))
          }
          return networkResponse
        })
        .catch(() => caches.match(request)),
    )
    return
  }

  // 6. Assets estáticos do Vite e PWA (JS, CSS, Imagens, Fontes): Cache-First / Stale-While-Revalidate
  const isStaticAsset =
    url.pathname.startsWith('/assets/') ||
    url.pathname.endsWith('.js') ||
    url.pathname.endsWith('.css') ||
    url.pathname.endsWith('.svg') ||
    url.pathname.endsWith('.png') ||
    url.pathname.endsWith('.ico') ||
    url.pathname.endsWith('.woff2') ||
    url.pathname.endsWith('.woff') ||
    url.hostname.includes('fonts.googleapis.com') ||
    url.hostname.includes('fonts.gstatic.com')

  if (isStaticAsset) {
    event.respondWith(
      caches.match(request).then((cachedResponse) => {
        // Se já temos em cache, retornamos e atualizamos em segundo plano (Stale-While-Revalidate)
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
    return
  }

  // 7. Demais requisições GET padrão: buscar na rede com fallback de cache
  event.respondWith(
    fetch(request)
      .then((networkResponse) => {
        return networkResponse
      })
      .catch(() => {
        return caches.match(request)
      }),
  )
})

// Suporte para mensagem de Skip Waiting enviada pelo cliente caso haja atualização
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting()
  }
})
