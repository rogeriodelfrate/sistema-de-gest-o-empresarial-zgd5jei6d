/**
 * Registro seguro e simplificado do Service Worker no navegador
 */
export function registerServiceWorker() {
  if (typeof window === 'undefined') return

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .then((registration) => {
          // Verificar imediatamente se há uma versão mais recente do sw.js
          registration.update().catch(() => {})

          // Escuta por atualizações do SW
          registration.addEventListener('updatefound', () => {
            const installingWorker = registration.installing
            if (installingWorker) {
              installingWorker.addEventListener('statechange', () => {
                if (installingWorker.state === 'installed') {
                  if (navigator.serviceWorker.controller) {
                    console.log('[PWA] Nova versão do app disponível.')
                    // Dispara ativação imediata
                    installingWorker.postMessage({ type: 'SKIP_WAITING' })
                  } else {
                    console.log('[PWA] Aplicativo pronto para uso offline.')
                  }
                }
              })
            }
          })
        })
        .catch((err) => {
          console.warn('[PWA] Falha ao registrar Service Worker:', err)
        })

      // Recarrega automaticamente caso o controller do SW mude para a nova versão
      let refreshing = false
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!refreshing) {
          refreshing = true
          console.log('[PWA] Novo Service Worker ativado.')
        }
      })
    })
  }
}
