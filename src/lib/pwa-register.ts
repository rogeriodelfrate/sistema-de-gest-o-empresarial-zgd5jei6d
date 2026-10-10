/**
 * Registro seguro e simplificado do Service Worker no navegador com detecção
 * e recarregamento automático de nova versão de build
 */
export const APP_VERSION = '0.0.96'

/**
 * Metadados do build para exibição técnica, auditoria e conferência de versão
 */
export const BUILD_INFO = {
  version: APP_VERSION,
  buildLabel: `Build v${APP_VERSION}`,
  appName: 'Sistema de Gestão Empresarial — RD',
  shortName: 'RD Gestão',
  // Data e hora de referência do build atual (v0.0.96)
  buildDate: new Date().toISOString(),
  get backendUrl() {
    return (
      (import.meta.env.VITE_POCKETBASE_URL as string | undefined) ||
      (typeof window !== 'undefined' ? window.location.origin : '')
    )
  },
}

export interface RemoteVersionInfo {
  version: string
  buildTime?: string
  error?: string
}

/**
 * Busca de forma segura o endpoint estático /version.json diretamente da rede (no-store).
 * Retorna null se houver falha de rede ou modo offline (não trava o app).
 */
export async function fetchRemoteVersion(): Promise<RemoteVersionInfo | null> {
  if (typeof window === 'undefined') return null
  try {
    const bust = Date.now()
    const res = await fetch(`/version.json?_t=${bust}`, {
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
      },
    })
    if (!res.ok) {
      console.warn('[PWA] /version.json retornou status HTTP não-OK:', res.status)
      return null
    }
    const data = (await res.json()) as RemoteVersionInfo
    if (data && typeof data.version === 'string') {
      return data
    }
    return null
  } catch (err) {
    // Falha silenciosa quando offline ou sem conectividade
    console.warn('[PWA] Não foi possível consultar /version.json (possível offline):', err)
    return null
  }
}

/**
 * Limpa todos os caches legados do CacheStorage
 */
async function purgeOldCaches(): Promise<void> {
  if (typeof window === 'undefined' || !('caches' in window)) return
  try {
    const names = await window.caches.keys()
    const currentStatic = `rd-gestao-v${APP_VERSION}-app-shell`
    const currentRuntime = `rd-gestao-v${APP_VERSION}-runtime`
    await Promise.all(
      names.map((name) => {
        // Se for cache de versão antiga ou de formato rd-gestao-* antigo, remove
        if (name !== currentStatic && name !== currentRuntime) {
          console.log('[PWA Client] Limpando cache antigo:', name)
          return window.caches.delete(name)
        }
        return Promise.resolve(false)
      }),
    )
  } catch (e) {
    console.warn('[PWA Client] Erro ao purgar caches antigos:', e)
  }
}

/**
 * Registra o Service Worker versionado (/sw-<APP_VERSION>.js) com fallback para /sw.js
 */
async function registerVersionedSW(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null

  const versionedUrl = `/sw-${APP_VERSION}.js`
  const fallbackUrl = `/sw.js?v=${APP_VERSION}`

  try {
    console.log(`[PWA] Tentando registrar Service Worker versionado: ${versionedUrl}`)
    const reg = await navigator.serviceWorker.register(versionedUrl, {
      scope: '/',
      updateViaCache: 'none',
    })
    console.log(`[PWA] Service Worker versionado registrado com sucesso (${versionedUrl})`)
    return reg
  } catch (primaryErr) {
    console.warn(
      `[PWA] Falha ao registrar SW versionado (${versionedUrl}). Tentando fallback para ${fallbackUrl}:`,
      primaryErr,
    )
    try {
      const fallbackReg = await navigator.serviceWorker.register(fallbackUrl, {
        scope: '/',
        updateViaCache: 'none',
      })
      console.log(`[PWA] Fallback de Service Worker registrado (${fallbackUrl})`)
      return fallbackReg
    } catch (fallbackErr) {
      console.error('[PWA] Falha geral ao registrar Service Worker:', fallbackErr)
      return null
    }
  }
}

/**
 * Executa auto-recuperação caso o SW ativo reporte versão defasada
 */
async function handleOutdatedActiveSW(oldVersionDetected: string): Promise<void> {
  console.warn(
    `[PWA Client] SW ativo reportou versão legada (${oldVersionDetected} vs ${APP_VERSION}). Executando auto-recuperação...`,
  )

  // 1. Desregistrar todos os SWs ativos
  try {
    const registrations = await navigator.serviceWorker.getRegistrations()
    await Promise.all(registrations.map((r) => r.unregister()))
    console.log('[PWA Client] SWs antigos desregistrados.')
  } catch (err) {
    console.warn('[PWA Client] Erro ao desregistrar SWs:', err)
  }

  // 2. Limpar todos os caches antigos 'rd-gestao-*'
  await purgeOldCaches()

  // 3. Registrar o novo SW versionado
  await registerVersionedSW()

  // 4. Recarregar a página uma única vez com guard de sessão e timestamp para vencer cache
  const reloadKey = `rd_pwa_sw_reloaded_${APP_VERSION}`
  if (typeof window !== 'undefined' && window.sessionStorage) {
    if (!window.sessionStorage.getItem(reloadKey)) {
      window.sessionStorage.setItem(reloadKey, '1')
      console.warn(`[PWA Client] Recarregando página para ativar build v${APP_VERSION}...`)
      const sep = window.location.search ? '&' : '?'
      const freshUrl =
        window.location.pathname +
        window.location.search +
        sep +
        '_v=' +
        APP_VERSION +
        '_' +
        Date.now() +
        window.location.hash
      window.location.replace(freshUrl)
    }
  }
}

/**
 * Checagem única e silenciosa de versão via /version.json no boot do app.
 * Se a versão retornada pelo servidor for diferente da versão em execução (APP_VERSION),
 * dispara a rotina completa de cura (desregistrar SWs, deletar todos os caches e recarregar
 * com cache-busting), garantida por sessionStorage para ocorrer NO MÁXIMO UMA VEZ por versão/sessão.
 */
export async function checkAndHealFromRemoteVersion(): Promise<boolean> {
  if (typeof window === 'undefined') return false

  try {
    const remote = await fetchRemoteVersion()
    if (!remote || !remote.version) {
      return false
    }

    const serverVersion = remote.version.trim()
    const clientVersion = APP_VERSION.trim()

    // Se as versões forem iguais, tudo em conformidade
    if (serverVersion === clientVersion) {
      return false
    }

    console.warn(
      `[PWA VersionCheck] Nova versão detectada no servidor: v${serverVersion} (em execução: v${clientVersion}). Disparando auto-cura...`,
    )

    // Proteção estrita contra loop: máximo de uma vez por versão e por sessão
    const sessionKey = `rd_pwa_version_healed_to_${serverVersion}`
    if (window.sessionStorage && window.sessionStorage.getItem(sessionKey)) {
      console.warn(
        `[PWA VersionCheck] Auto-cura para v${serverVersion} já executada nesta sessão. Ignorando para prevenir loop de reload.`,
      )
      return false
    }

    if (window.sessionStorage) {
      window.sessionStorage.setItem(sessionKey, '1')
    }

    // Executa rotina completa de cura
    // 1. Desregistrar todos os Service Workers
    if ('serviceWorker' in navigator) {
      try {
        const registrations = await Promise.race([
          navigator.serviceWorker.getRegistrations(),
          new Promise<readonly ServiceWorkerRegistration[]>((resolve) =>
            setTimeout(() => resolve([]), 1500),
          ),
        ])
        for (const reg of registrations) {
          try {
            if (reg.waiting) reg.waiting.postMessage({ type: 'SKIP_WAITING' })
            if (reg.active) reg.active.postMessage({ type: 'SKIP_WAITING' })
            await reg.unregister().catch(() => false)
          } catch {
            // ignora erros pontuais
          }
        }
        console.log('[PWA VersionCheck] Todos os service workers foram desregistrados.')
      } catch (swErr) {
        console.warn('[PWA VersionCheck] Erro ao desregistrar SWs na cura remota:', swErr)
      }
    }

    // 2. Deletar todos os caches do CacheStorage
    if ('caches' in window) {
      try {
        const keys = await Promise.race([
          window.caches.keys(),
          new Promise<string[]>((resolve) => setTimeout(() => resolve([]), 1500)),
        ])
        await Promise.all(keys.map((k) => window.caches.delete(k).catch(() => false)))
        console.log('[PWA VersionCheck] Todos os caches foram limpos com sucesso.')
      } catch (cacheErr) {
        console.warn('[PWA VersionCheck] Erro ao limpar caches na cura remota:', cacheErr)
      }
    }

    // 3. Recarregar via replace com query de timestamp de forma segura
    const sep = window.location.search ? '&' : '?'
    const reloadUrl =
      window.location.pathname +
      window.location.search +
      sep +
      '_v=' +
      Date.now() +
      window.location.hash

    console.warn('[PWA VersionCheck] Recarregando para:', reloadUrl)
    setTimeout(() => {
      try {
        window.location.replace(reloadUrl)
      } catch {
        window.location.href = reloadUrl
      }
    }, 100)

    return true
  } catch (err) {
    console.warn('[PWA VersionCheck] Erro não-bloqueante na verificação remota:', err)
    return false
  }
}

export function registerServiceWorker() {
  if (typeof window === 'undefined') return

  // Dispara a checagem remota única no boot logo na inicialização (silenciosa)
  checkAndHealFromRemoteVersion().catch(() => {})

  if ('serviceWorker' in navigator) {
    // Purga imediata de caches antigos via API CacheStorage do window
    purgeOldCaches()

    const initSW = () => {
      // 1. Verificar se o controller ativo é um legado que não corresponde à APP_VERSION
      if (navigator.serviceWorker.controller) {
        try {
          const channel = new MessageChannel()
          let answered = false

          channel.port1.onmessage = (event) => {
            answered = true
            const data = event.data || {}
            if (data.version && data.version !== APP_VERSION) {
              handleOutdatedActiveSW(data.version)
            }
          }

          navigator.serviceWorker.controller.postMessage({ type: 'GET_VERSION' }, [channel.port2])

          // Se o SW não responder em 600ms, é um SW legado (ex: que não suporta GET_VERSION)
          setTimeout(() => {
            if (!answered) {
              // Checa se a scriptURL do controller contém o arquivo atual
              const scriptUrl = navigator.serviceWorker.controller?.scriptURL || ''
              if (
                !scriptUrl.includes(`sw-${APP_VERSION}.js`) &&
                !scriptUrl.includes(`v=${APP_VERSION}`)
              ) {
                console.warn(
                  '[PWA Client] SW ativo não respondeu ao GET_VERSION e tem URL desatualizada. Purgando...',
                  scriptUrl,
                )
                handleOutdatedActiveSW('desconhecida/sem-resposta')
              }
            }
          }, 600)
        } catch (e) {
          console.warn('[PWA Client] Erro ao consultar versão do SW ativo:', e)
        }
      }

      // 2. Registrar com caminho versionado (/sw-<APP_VERSION>.js) com fallback
      registerVersionedSW()
        .then((registration) => {
          if (!registration) return
          // Checar se há versão mais recente imediatamente
          registration.update().catch(() => {})

          // Se já houver um worker esperando, pedir skipWaiting imediatamente
          if (registration.waiting) {
            console.log('[PWA] Worker em espera detectado na inicialização — forçando ativação...')
            registration.waiting.postMessage({ type: 'SKIP_WAITING' })
          }

          // Checar periodicamente a cada 3 minutos se há novo bundle
          setInterval(
            () => {
              registration.update().catch(() => {})
            },
            3 * 60 * 1000,
          )

          // Checar sempre que o usuário voltar à aba ou desbloquear o celular
          window.addEventListener('focus', () => {
            registration.update().catch(() => {})
          })
          document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') {
              registration.update().catch(() => {})
            }
          })

          // Escuta por novas versões
          registration.addEventListener('updatefound', () => {
            const installingWorker = registration.installing
            if (installingWorker) {
              installingWorker.addEventListener('statechange', () => {
                if (installingWorker.state === 'installed') {
                  if (navigator.serviceWorker.controller) {
                    console.log('[PWA] Nova versão do app disponível. Aplicando atualização...')
                    installingWorker.postMessage({ type: 'SKIP_WAITING' })
                    window.dispatchEvent(
                      new CustomEvent('pwa-update-available', {
                        detail: { version: APP_VERSION },
                      }),
                    )
                  }
                }
              })
            }
          })
        })
        .catch((err) => {
          console.warn('[PWA] Falha ao registrar Service Worker:', err)
        })

      // Recarrega automaticamente caso o controller do SW mude para a nova versão (com guard contra loop)
      let refreshing = false
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!refreshing) {
          refreshing = true
          console.log('[PWA] Novo Service Worker ativado — recarregando para o novo bundle...')
          // Guarda timestamp do último reload no sessionStorage para evitar loop infinito
          const lastReloadKey = 'pwa_last_controller_reload'
          const lastReload = parseInt(sessionStorage.getItem(lastReloadKey) || '0', 10)
          const now = Date.now()
          if (now - lastReload > 10000) {
            sessionStorage.setItem(lastReloadKey, String(now))
            const sep = window.location.search ? '&' : '?'
            const freshUrl =
              window.location.pathname +
              window.location.search +
              sep +
              '_cc=' +
              Date.now() +
              window.location.hash
            window.location.replace(freshUrl)
          }
        }
      })
    }

    // Executar imediatamente se document já estiver pronto, sem atraso
    if (document.readyState === 'complete' || document.readyState === 'interactive') {
      initSW()
    } else {
      window.addEventListener('DOMContentLoaded', initSW)
    }
  }
}

/**
 * Força a atualização do Service Worker, purga caches e recarrega a página.
 * Usado pelo botão "Recarregar/Atualizar app" no diálogo Sobre o Sistema.
 */
export async function forceAppUpdate(): Promise<void> {
  if (typeof window === 'undefined') return

  console.log('[PWA] Iniciando forceAppUpdate (limpeza forçada e reload)...')

  // Limpa qualquer trava de reload de sessão anterior para permitir que a nova versão se instale
  try {
    if (window.sessionStorage) {
      const keysToRemove: string[] = []
      for (let i = 0; i < window.sessionStorage.length; i++) {
        const k = window.sessionStorage.key(i)
        if (k && (k.startsWith('rd_pwa_') || k.startsWith('pwa_'))) {
          keysToRemove.push(k)
        }
      }
      keysToRemove.forEach((k) => window.sessionStorage.removeItem(k))
    }
  } catch (e) {
    console.warn('[PWA] Erro ao limpar sessionStorage guard:', e)
  }

  // 0. Consultar version.json estático para logging / auditoria de versão fresca antes da limpeza
  try {
    const remoteInfo = await fetchRemoteVersion()
    if (remoteInfo) {
      console.log(
        `[PWA] Versão detectada no servidor via /version.json: v${remoteInfo.version} (build: ${remoteInfo.buildTime || 'n/a'})`,
      )
    }
  } catch (vErr) {
    console.warn('[PWA] Aviso ao consultar /version.json durante forceAppUpdate:', vErr)
  }

  // 1. Limpar caches do CacheStorage de forma síncrona/promissificada com timeout de segurança
  try {
    if ('caches' in window) {
      const keys = await Promise.race([
        window.caches.keys(),
        new Promise<string[]>((resolve) => setTimeout(() => resolve([]), 1500)),
      ])
      await Promise.all(
        keys.map((k) =>
          window.caches.delete(k).catch((e) => console.warn('[PWA] Erro ao deletar cache:', k, e)),
        ),
      )
      console.log('[PWA] Todos os caches do CacheStorage foram deletados.')
    }
  } catch (cacheErr) {
    console.warn('[PWA] Erro ao purgar caches durante forceAppUpdate:', cacheErr)
  }

  // 2. Desregistrar e notificar todos os Service Workers registrados
  try {
    if ('serviceWorker' in navigator) {
      const registrations = await Promise.race([
        navigator.serviceWorker.getRegistrations(),
        new Promise<readonly ServiceWorkerRegistration[]>((resolve) =>
          setTimeout(() => resolve([]), 1500),
        ),
      ])

      for (const reg of registrations) {
        try {
          if (reg.waiting) {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' })
          }
          if (reg.active) {
            reg.active.postMessage({ type: 'SKIP_WAITING' })
            reg.active.postMessage({ type: 'PURGE_OLD_CACHES' })
          }
          // No mobile PWA, unregister garante que a nova requisição buscará a versão fresca
          await reg.unregister().catch(() => false)
        } catch (swErr) {
          console.warn('[PWA] Erro ao desregistrar SW específico:', swErr)
        }
      }
      console.log('[PWA] Service Workers desregistrados com sucesso.')
    }
  } catch (err) {
    console.warn('[PWA] Erro durante desregistro de SWs no forceAppUpdate:', err)
  }

  // 3. Forçar reload à prova de cache no mobile/PWA
  const targetUrl =
    window.location.pathname +
    (window.location.search
      ? window.location.search + '&_upd=' + Date.now()
      : '?_upd=' + Date.now()) +
    window.location.hash

  console.log('[PWA] Recarregando via replace para:', targetUrl)

  // Pequeno timeout para garantir que logs e eventos assíncronos finalizem no webview mobile
  setTimeout(() => {
    try {
      window.location.replace(targetUrl)
    } catch {
      window.location.href = targetUrl
    }
  }, 100)
}
