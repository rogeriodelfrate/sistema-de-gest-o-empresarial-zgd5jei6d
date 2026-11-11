/**
 * FONTE ÚNICA DE VERSÃO DO BUILD (correção estrutural v0.0.589).
 * __BUILD_VERSION__ é definido pelo vite.config.ts a partir de package.json
 * (que por sua vez alimenta public/version.json via scripts/prebuild-sync.mjs).
 * NENHUM arquivo (index.html, sw.js, rodapé, banner) deve conter versão hardcoded:
 * todos leem daqui ou de /version.json.
 */
declare const __BUILD_VERSION__: string

export const APP_VERSION: string =
  typeof __BUILD_VERSION__ !== 'undefined' &&
  __BUILD_VERSION__ &&
  !__BUILD_VERSION__.startsWith('__')
    ? __BUILD_VERSION__
    : '0.0.0-dev'

/**
 * Metadados do build para exibição técnica, auditoria e conferência de versão.
 * backendUrl prefere a URL resolvida em runtime (localStorage da última URL boa).
 */
export const BUILD_INFO = {
  version: APP_VERSION,
  buildLabel: `Build v${APP_VERSION}`,
  appName: 'Sistema de Gestão Empresarial — RD',
  shortName: 'RD Gestão',
  buildDate: new Date().toISOString(),
  get backendUrl() {
    if (typeof window !== 'undefined') {
      try {
        const saved = window.localStorage.getItem('rd_backend_base_url')
        if (saved) return saved
      } catch {
        // ignore
      }
    }
    return (
      (import.meta.env.VITE_POCKETBASE_URL as string | undefined) ||
      (typeof window !== 'undefined' ? window.location.origin : '')
    )
  },
}
