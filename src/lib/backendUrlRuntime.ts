/**
 * RESOLUÇÃO EM RUNTIME DA URL DO BACKEND POCKETBASE (correção estrutural da atualização).
 *
 * Problema: import.meta.env.VITE_POCKETBASE_URL é congelado no build. Quando o backend
 * muda de instância (ex.: shrd00 → shrd03), o bundle antigo continua apontando para um
 * servidor morto e o app "morre" até limpar cache manualmente.
 *
 * Ordem de resolução (primeira que responder vence):
 *   1. Health check no URL da env VITE_POCKETBASE_URL (se definida)
 *   2. localStorage 'rd_backend_base_url' (última URL boa conhecida)
 *   3. /backend-config.json (gerado no build a partir da mesma env)
 *   4. URL da própria origem (fallback final, ex.: mesmos domínio/origem)
 */

const STORAGE_KEY = 'rd_backend_base_url'
const HEALTH_TIMEOUT_MS = 4000

let resolved: string | null = null
let resolving: Promise<string> | null = null

function normalizeUrl(raw: string): string {
  const trimmed = (raw || '').trim()
  if (!trimmed) return ''
  return trimmed.replace(/\/+$/, '')
}

function isValidHttpUrl(url: string): boolean {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' || u.protocol === 'http:'
  } catch {
    return false
  }
}

async function pingHealth(baseUrl: string): Promise<boolean> {
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), HEALTH_TIMEOUT_MS)
    const res = await fetch(`${baseUrl}/api/health`, {
      cache: 'no-store',
      signal: controller.signal,
    })
    clearTimeout(timer)
    return res.ok
  } catch {
    return false
  }
}

function readLocalStorage(): string {
  if (typeof window === 'undefined') return ''
  try {
    return normalizeUrl(window.localStorage.getItem(STORAGE_KEY) || '')
  } catch {
    return ''
  }
}

export function saveBackendBaseUrl(url: string): void {
  if (typeof window === 'undefined' || !url) return
  try {
    window.localStorage.setItem(STORAGE_KEY, normalizeUrl(url))
  } catch {
    // ignore
  }
}

/** Melhor candidato estático ANTES da resolução em runtime (para exibição imediata). */
export function staticBackendUrl(): string {
  const env = normalizeUrl((import.meta.env.VITE_POCKETBASE_URL as string | undefined) || '')
  if (env) return env
  const saved = readLocalStorage()
  if (saved) return saved
  return typeof window !== 'undefined' ? window.location.origin : ''
}

/** Resolve (aguarda) a URL definitiva do backend em runtime. */
export async function resolveBackendBaseUrl(): Promise<string> {
  if (resolved) return resolved
  if (resolving) return resolving

  resolving = (async () => {
    const candidates: Array<{ url: string; why: string }> = []
    const env = normalizeUrl((import.meta.env.VITE_POCKETBASE_URL as string | undefined) || '')
    if (env) candidates.push({ url: env, why: 'env' })
    const saved = readLocalStorage()
    if (saved && saved !== env) candidates.push({ url: saved, why: 'localStorage' })

    // /backend-config.json gerado no build
    try {
      const res = await fetch('/backend-config.json', { cache: 'no-store' })
      if (res.ok) {
        const data = (await res.json()) as { backendUrl?: string; pocketbaseUrl?: string }
        const cfg = normalizeUrl(data.backendUrl || data.pocketbaseUrl || '')
        if (cfg && isValidHttpUrl(cfg) && !candidates.some((c) => c.url === cfg)) {
          candidates.push({ url: cfg, why: 'backend-config.json' })
        }
      }
    } catch {
      // ignore
    }

    const origin = typeof window !== 'undefined' ? normalizeUrl(window.location.origin) : ''
    if (origin && !candidates.some((c) => c.url === origin)) {
      candidates.push({ url: origin, why: 'origin' })
    }

    for (const candidate of candidates) {
      if (!isValidHttpUrl(candidate.url)) continue
      if (await pingHealth(candidate.url)) {
        resolved = candidate.url
        saveBackendBaseUrl(candidate.url)
        console.info(`[BackendUrlRuntime] Backend resolvido via ${candidate.why}: ${candidate.url}`)
        return candidate.url
      }
      console.warn(
        `[BackendUrlRuntime] Health check falhou para ${candidate.why}: ${candidate.url}`,
      )
    }

    // Nada respondeu: usa o primeiro candidato válido (env → localStorage → config → origin)
    const firstValid = candidates.find((c) => isValidHttpUrl(c.url))
    resolved = firstValid ? firstValid.url : origin || env
    console.warn(`[BackendUrlRuntime] Nenhum health check OK; usando fallback: ${resolved}`)
    return resolved
  })()

  try {
    return await resolving
  } finally {
    resolving = null
  }
}

/** URL resolvida, se a resolução já terminou; '' caso contrário. */
export function getResolvedBackendBaseUrl(): string {
  return resolved || ''
}

/** Revalida em background a URL em uso; se a atual falhar e outra candidata responder, troca. */
export async function revalidateBackendBaseUrl(): Promise<string> {
  resolved = null
  return resolveBackendBaseUrl()
}
