/**
 * FONTE ÚNICA DE VERSÃO DO BUILD.
 * A versão vem de src/lib/appVersion.ts — módulo GERADO no pré-build
 * (scripts/prebuild-sync.mjs lê package.json e atualiza appVersion.ts,
 * public/version.json e public/sw.js).
 * NENHUM arquivo (index.html, sw.js, rodapé, banner) deve conter versão hardcoded:
 * todos consomem APP_VERSION daqui (que repassa appVersion.ts) ou /version.json.
 */
import { APP_VERSION as _APP_VERSION } from './appVersion'

export const APP_VERSION: string = _APP_VERSION
export const BUILD_APP_VERSION: string = _APP_VERSION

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
