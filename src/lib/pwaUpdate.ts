/**
 * Mecanismo CENTRAL de atualização do PWA (cura completa de versão defasada).
 *
 * Um único caminho, usado por TODOS os gatilhos:
 *  - verificação automática no boot / visibilitychange / periódica (pwa-register.ts)
 *  - botão "Recarregar / Atualizar" (AboutDialog)
 *  - botão "Forçar atualização do sistema" (MobileMenuPage)
 *  - banner "Atualizar agora" (PwaUpdateNotificationBanner)
 *
 * Rotina completa, nesta ordem:
 *  1. registration.update() + SKIP_WAITING no worker em espera (novo SW assume já);
 *  2. limpar TODOS os caches do CacheStorage (caches.keys() → delete em cada) —
 *     inclusive os da versão em execução, para nenhum asset/HTML antigo voltar a ser servido;
 *  3. desregistrar TODOS os Service Workers (o reload seguinte busca direto da rede);
 *  4. recarregar a página com cache-busting (window.location.replace).
 *
 * Garantias:
 *  - NUNCA toca em localStorage/auth: o usuário continua logado após a atualização;
 *  - guard anti-loop por TEMPO (não por sessão): se um reload anterior não efetivou
 *    a troca, a próxima verificação (60s / visibilitychange) tenta novamente — o app
 *    SEMPRE acaba na versão mais recente;
 *  - falha de rede nunca bloqueia o app (erros são logados e engolidos).
 */

/** Chave do guard anti-loop por tempo (sessionStorage). */
export const LAST_UPDATE_TS_KEY = 'rd_pwa_last_full_update_ts'

/** Intervalo mínimo entre atualizações AUTOMÁTICAS (proteção contra loop de reload). */
export const MIN_AUTO_INTERVAL_MS = 15_000

/** Parâmetro de query usado para vencer cache HTTP no reload. */
const BUST_PARAM = 'nocache'

export type PwaUpdateTrigger =
  | 'auto-boot'
  | 'auto-visible'
  | 'auto-periodic'
  | 'manual'
  | 'sw-outdated'

export interface PwaUpdateOptions {
  /** Versão de destino (log/diagnóstico). Opcional: a rotina não depende dela. */
  targetVersion?: string
  /** Onde a rotina foi disparada. 'manual' ignora o guard de tempo (botão sempre executa). */
  trigger: PwaUpdateTrigger
}

/** Apaga TODOS os caches do CacheStorage. Retorna quantos foram apagados. */
export async function clearAllPwaCaches(): Promise<number> {
  if (typeof window === 'undefined' || !('caches' in window)) return 0
  try {
    const keys = await Promise.race([
      window.caches.keys(),
      new Promise<string[]>((resolve) => setTimeout(() => resolve([]), 2_000)),
    ])
    let deleted = 0
    await Promise.all(
      keys.map(async (key) => {
        try {
          const ok = await window.caches.delete(key)
          if (ok) deleted++
        } catch (e) {
          console.warn(`[PWA Update] Erro ao deletar cache '${key}':`, e)
        }
      }),
    )
    console.log(`[PWA Update] ${deleted}/${keys.length} cache(s) apagado(s).`)
    return deleted
  } catch (e) {
    console.warn('[PWA Update] Erro ao limpar caches:', e)
    return 0
  }
}

/** Desregistra TODOS os Service Workers. Retorna quantos foram desregistrados. */
export async function unregisterAllServiceWorkers(): Promise<number> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return 0
  try {
    const registrations = await Promise.race([
      navigator.serviceWorker.getRegistrations(),
      new Promise<readonly ServiceWorkerRegistration[]>((resolve) =>
        setTimeout(() => resolve([]), 2_000),
      ),
    ])
    let unregistered = 0
    await Promise.all(
      registrations.map(async (reg) => {
        try {
          const ok = await reg.unregister()
          if (ok) unregistered++
        } catch (e) {
          console.warn('[PWA Update] Erro ao desregistrar SW:', e)
        }
      }),
    )
    console.log(
      `[PWA Update] ${unregistered}/${registrations.length} service worker(s) desregistrado(s).`,
    )
    return unregistered
  } catch (e) {
    console.warn('[PWA Update] Erro ao desregistrar Service Workers:', e)
    return 0
  }
}

/** Pede update() e SKIP_WAITING em todos os registros (novo SW assume sem esperar abas fecharem). */
export async function requestWorkerActivation(): Promise<void> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return
  try {
    const registrations = await navigator.serviceWorker.getRegistrations()
    for (const reg of registrations) {
      try {
        reg.update().catch(() => {})
        if (reg.waiting) reg.waiting.postMessage({ type: 'SKIP_WAITING' })
        if (reg.installing) reg.installing.postMessage({ type: 'SKIP_WAITING' })
      } catch {
        // ignore
      }
    }
    // Pequena janela para o novo worker instalar/assumir antes da limpeza
    await new Promise((resolve) => setTimeout(resolve, 300))
  } catch (e) {
    console.warn('[PWA Update] Erro ao pedir ativação do novo SW:', e)
  }
}

/** Monta a URL de recarga: remove busts anteriores e adiciona nocache=<timestamp>. */
function buildBustUrl(): string {
  const search = window.location.search
  const cleaned = search
    .replace(new RegExp(`[?&]${BUST_PARAM}=\\d+`, 'g'), '')
    .replace(/[?&](_v|_cc|_upd)=\d[^&]*/g, '')
    .replace(/^[?&]/, '')
  const sep = cleaned ? '&' : '?'
  return `${window.location.pathname}${cleaned ? `?${cleaned}` : ''}${sep}${BUST_PARAM}=${Date.now()}${window.location.hash}`
}

/**
 * Executa a atualização completa. Retorna true se o reload foi acionado
 * (a página será descarregada); false se foi suprimida pelo guard de tempo.
 */
export async function applyFullPwaUpdate(opts: PwaUpdateOptions): Promise<boolean> {
  if (typeof window === 'undefined') return false

  const { trigger, targetVersion } = opts

  // Guard anti-loop por TEMPO — só para gatilhos automáticos. Manual sempre executa.
  if (trigger !== 'manual') {
    try {
      const last = parseInt(window.sessionStorage.getItem(LAST_UPDATE_TS_KEY) || '0', 10)
      if (Date.now() - last < MIN_AUTO_INTERVAL_MS) {
        console.warn(
          `[PWA Update] Atualização automática suprimida (última tentativa há menos de ${MIN_AUTO_INTERVAL_MS / 1000}s). Tentará de novo no próximo ciclo.`,
        )
        return false
      }
    } catch {
      // sessionStorage indisponível: segue sem guard
    }
  }
  try {
    window.sessionStorage.setItem(LAST_UPDATE_TS_KEY, String(Date.now()))
  } catch {
    // ignore
  }

  console.warn(
    `[PWA Update] Aplicando atualização completa (gatilho: ${trigger}${targetVersion ? `, destino: v${targetVersion}` : ''}) — SKIP_WAITING, limpeza de TODOS os caches, desregistro do SW e reload...`,
  )

  // 1. Ativa o worker novo que estiver em espera (não bloqueia se falhar)
  await requestWorkerActivation()

  // 2. Limpa TODOS os caches (inclusive os da versão em execução)
  await clearAllPwaCaches()

  // 3. Desregistra TODOS os Service Workers — o reload passa a buscar direto da rede
  await unregisterAllServiceWorkers()

  // 4. Recarrega com cache-busting. localStorage/auth intactos.
  const targetUrl = buildBustUrl()
  console.warn('[PWA Update] Recarregando para:', targetUrl)
  try {
    window.location.replace(targetUrl)
  } catch {
    try {
      window.location.href = targetUrl
    } catch {
      window.location.reload()
    }
  }
  return true
}
