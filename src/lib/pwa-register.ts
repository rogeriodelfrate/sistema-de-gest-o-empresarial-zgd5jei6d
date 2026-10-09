/**
 * Registro seguro e simplificado do Service Worker no navegador com detecção
 * e recarregamento automático de nova versão de build
 */
export const APP_VERSION = '0.0.76'

/**
 * Metadados do build para exibição técnica, auditoria e conferência de versão
 */
export const BUILD_INFO = {
  version: APP_VERSION,
  buildLabel: `Build v${APP_VERSION}`,
  appName: 'Sistema de Gestão Empresarial — RD',
  shortName: 'RD Gestão',
  // Data e hora de referência do build atual (v0.0.76)
  buildDate: new Date().toISOString(),
  get backendUrl() {
    return (
      (import.meta.env.VITE_POCKETBASE_URL as string | undefined) ||
      (typeof window !== 'undefined' ? window.location.origin : '')
    )
  },
}

export function registerServiceWorker() {
  if (typeof window === 'undefined') return

  if ('serviceWorker' in navigator) {
    // Purga imediata de caches antigos via API CacheStorage do window
    if ('caches' in window) {
      window.caches
        .keys()
        .then((names) => {
          const currentStatic = `rd-gestao-v${APP_VERSION}-app-shell`
          const currentRuntime = `rd-gestao-v${APP_VERSION}-runtime`
          names.forEach((name) => {
            if (name !== currentStatic && name !== currentRuntime) {
              console.log('[PWA Client] Limpando cache antigo localmente:', name)
              window.caches.delete(name)
            }
          })
        })
        .catch(() => {})
    }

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
              console.warn(
                `[PWA Client] SW ativo reportou versão legada (${data.version} vs ${APP_VERSION}). Purgando SWs legados...`,
              )
              navigator.serviceWorker.getRegistrations().then((regs) => {
                regs.forEach((r) => r.unregister())
              })
            }
          }

          navigator.serviceWorker.controller.postMessage({ type: 'GET_VERSION' }, [channel.port2])

          // Se o SW não responder em 600ms, é um SW legado (ex: rd-gestao-v2 que não suporta GET_VERSION)
          setTimeout(() => {
            if (!answered) {
              console.warn(
                '[PWA Client] SW ativo não respondeu ao GET_VERSION (SW legado detectado). Purgando...',
              )
              navigator.serviceWorker.getRegistrations().then((regs) => {
                regs.forEach((r) => r.unregister())
              })
            }
          }, 600)
        } catch (e) {
          console.warn('[PWA Client] Erro ao consultar versão do SW ativo:', e)
        }
      }

      // 2. Registrar com query de versão e updateViaCache: 'none'
      // A query muda a chave de cache da CDN e updateViaCache: 'none' impede o navegador de usar cache HTTP no sw.js
      navigator.serviceWorker
        .register(`/sw.js?v=${APP_VERSION}`, { scope: '/', updateViaCache: 'none' })
        .then((registration) => {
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
            window.location.reload()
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

  try {
    // 1. Limpar caches do CacheStorage
    if ('caches' in window) {
      const keys = await window.caches.keys()
      await Promise.all(keys.map((k) => window.caches.delete(k)))
    }

    // 2. Notificar e atualizar o service worker
    if ('serviceWorker' in navigator) {
      const registrations = await navigator.serviceWorker.getRegistrations()
      for (const reg of registrations) {
        if (reg.waiting) {
          reg.waiting.postMessage({ type: 'SKIP_WAITING' })
        }
        if (reg.active) {
          reg.active.postMessage({ type: 'SKIP_WAITING' })
          reg.active.postMessage({ type: 'PURGE_OLD_CACHES' })
        }
        await reg.update().catch(() => {})
      }
    }
  } catch (err) {
    console.warn('[PWA] Erro durante forceAppUpdate:', err)
  } finally {
    // 3. Forçar reload sem cache
    window.location.href = window.location.pathname + '?_t=' + Date.now()
  }
}
