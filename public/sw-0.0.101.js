/**
 * Service Worker PWA para o Sistema de Gestão Empresarial — RD
 *
 * Estratégias:
 * 1. App Shell (index.html, JS, CSS, fontes e ícones locais): Stale-While-Revalidate com cache para abrir offline após 1ª visita
 * 2. Dados do PocketBase (APIs /api/*): Network-First estrito, NUNCA armazena respostas POST/PUT/DELETE/PATCH
 * 3. CDN externa e recursos estáticos: Cache-First com fallback para rede
 * 4. Navegação offline: serve index.html (App Shell SPA) para navegação caso a rede caia
 */

const APP_VERSION = '0.0.101'
const CACHE_VERSION = `rd-gestao-v${APP_VERSION}`
const CACHE_STATIC_NAME = `${CACHE_VERSION}-app-shell`
const CACHE_RUNTIME_NAME = `${CACHE_VERSION}-runtime`

// App shell essencial inicial (apenas arquivos estáticos fixos, sem index.html ou hashes para evitar bundle preso!)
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

// Instalação do Service Worker — ativação imediata com skipWaiting
self.addEventListener('install', (event) => {
  self.skipWaiting()
  event.waitUntil(
    caches.open(CACHE_STATIC_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS).catch((err) => {
        console.warn('[SW] Aviso ao pre-cachear alguns assets do app shell:', err)
      })
    }),
  )
})

// Ativação do Service Worker — limpeza agressiva de todos os caches antigos que não contenham CACHE_VERSION e clients.claim imediato
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((cacheNames) => {
        return Promise.all(
          cacheNames.map((name) => {
            // Deletar todo cache cujo nome não contenha a CACHE_VERSION vigente
            if (!name.includes(CACHE_VERSION)) {
              console.log('[SW] Purgando cache legado (não contém ' + CACHE_VERSION + '):', name)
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

  // 2.1. Arquivo de versão estático /version.json: SEMPRE buscar diretamente da rede (NUNCA cachear)
  // Permite que qualquer cliente, mesmo sob SW antigo, descubra a versão viva do servidor
  if (url.pathname === '/version.json' || url.pathname.endsWith('/version.json')) {
    event.respondWith(
      fetch(request, { cache: 'no-store' }).catch(() => {
        // Se a rede estiver totalmente offline, responde com erro ou vazio (não cacheia)
        return new Response(JSON.stringify({ error: 'offline', version: APP_VERSION }), {
          status: 503,
          headers: { 'Content-Type': 'application/json; charset=utf-8' },
        })
      }),
    )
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

  // 4. Navegações HTML (SPA) e index.html: NETWORK-FIRST ESTRITO com cache: 'no-store'
  // NUNCA cacheia index.html (no-store) para que atualizações de build entrem imediatamente no celular e browser
  const isHtmlNavigation =
    request.mode === 'navigate' ||
    request.destination === 'document' ||
    url.pathname === '/' ||
    url.pathname.endsWith('/index.html')

  if (isHtmlNavigation) {
    event.respondWith(
      fetch(request, { cache: 'no-store' })
        .then((networkResponse) => {
          return networkResponse
        })
        .catch(async () => {
          // Fallback somente se a rede estiver totalmente offline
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

  // 6. Assets JS e CSS da aplicação (scripts compilados do Vite): NETWORK-FIRST ESTRITO
  // Garante que o usuário NUNCA rode bundle de código desatualizado por causa do Service Worker!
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
          // Fallback para cache apenas se a rede estiver completamente offline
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

  // 7. Recursos estáticos de mídia (imagens locais, fontes, ícones): Cache-First com atualização
  const isMediaAsset =
    url.pathname.endsWith('.svg') ||
    url.pathname.endsWith('.png') ||
    url.pathname.endsWith('.ico') ||
    url.pathname.endsWith('.woff2') ||
    url.pathname.endsWith('.woff') ||
    url.hostname.includes('fonts.googleapis.com') ||
    url.hostname.includes('fonts.gstatic.com')

  if (isMediaAsset) {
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

// Suporte para mensagens enviadas pelo cliente (Skip Waiting, verificação de versão ou purga de caches)
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting()
  }
  if (event.data && event.data.type === 'PURGE_OLD_CACHES') {
    caches.keys().then((names) => {
      names.forEach((name) => {
        if (name !== CACHE_STATIC_NAME && name !== CACHE_RUNTIME_NAME) {
          console.log('[SW] Purgando cache legado via mensagem:', name)
          caches.delete(name)
        }
      })
    })
  }
  if (event.data && event.data.type === 'GET_VERSION') {
    event.ports?.[0]?.postMessage({ version: APP_VERSION, cacheVersion: CACHE_VERSION })
  }
})
