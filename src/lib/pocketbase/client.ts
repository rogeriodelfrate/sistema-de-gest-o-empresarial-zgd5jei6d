import PocketBase from 'pocketbase'
import { resolveBackendBaseUrl, staticBackendUrl } from '../backendUrlRuntime'

const pb = new PocketBase(staticBackendUrl())
pb.autoCancellation(false)

// CORREÇÃO ESTRUTURAL: a URL do backend é congelada no build (VITE_POCKETBASE_URL).
// Quando a instância muda, o bundle antigo aponta para um servidor morto.
// Aqui resolvemos em runtime (health check → localStorage → backend-config.json → origin)
// e MUTAMOS pb.baseUrl na MESMA instância, preservando auth store e todos os importadores.
void resolveBackendBaseUrl()
  .then((url) => {
    if (url && url !== pb.baseUrl) {
      // biome-ignore lint/suspicious/noConsole: log de migração de backend
      console.info(`[PocketBase Client] pb.baseUrl mutado em runtime para: ${url}`)
      // pocketbase JS SDK usa this.baseUrl internamente; atribuição direta é suportada
      ;(pb as unknown as { baseUrl: string }).baseUrl = url
    }
  })
  .catch(() => {
    // fallback silencioso: mantém URL estática da env
  })

export default pb
