/**
 * Registro seguro e simplificado do Service Worker no navegador com detecção
 * e recarregamento automático de nova versão de build
 */
export const APP_VERSION = '0.0.54'

/**
 * Metadados do build para exibição técnica, auditoria e conferência de versão
 */
export const BUILD_INFO = {
  version: APP_VERSION,
  buildLabel: `Build v${APP_VERSION}`,
  appName: 'Sistema de Gestão Empresarial — RD',
  shortName: 'RD Gestão',
  // Data e hora de referência do build atual (v0.0.54)
  buildDate: '2025-05-18T17:00:00Z',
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
      // Registrar com query de versão para forçar reavaliação de byte pelo navegador caso haja cache HTTP do sw.js
      navigator.serviceWorker
        .register(`/sw.js?v=${APP_VERSION}`, { scope: '/' })
        .then((registration) => {
          // Checar se há versão mais recente imediatamente
          registration.update().catch(() => {})

          // Se já houver um worker esperando, pedir skipWaiting imediatamente
          if (registration.waiting) {
            console.log('[PWA] Worker em espera detectado na inicialização — forçando ativação...')
            registration.waiting.postMessage({ type: 'SKIP_WAITING' })
          }

          // Checar periodicamente a cada 5 minutos se há novo bundle
          setInterval(
            () => {
              registration.update().catch(() => {})
            },
            5 * 60 * 1000,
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
                    // Notificar app via evento CustomEvent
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

      // Recarrega automaticamente caso o controller do SW mude para a nova versão (apenas uma vez)
      let refreshing = false
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!refreshing) {
          refreshing = true
          console.log('[PWA] Novo Service Worker ativado — recarregando para o novo bundle...')
          window.location.reload()
        }
      })
    }

    if (document.readyState === 'complete') {
      initSW()
    } else {
      window.addEventListener('load', initSW)
    }
  }
}
