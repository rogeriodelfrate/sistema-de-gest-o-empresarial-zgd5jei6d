/**
 * Registro seguro e simplificado do Service Worker no navegador com detecção
 * e recarregamento automático de nova versão de build
 */
export const APP_VERSION = '0.0.366'

/**
 * Metadados do build para exibição técnica, auditoria e conferência de versão
 */
export const BUILD_INFO = {
  version: APP_VERSION,
  buildLabel: `Build v${APP_VERSION}`,
  appName: 'Sistema de Gestão Empresarial — RD',
  shortName: 'RD Gestão',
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
  source?: 'version.json' | 'index.html' | 'highest'
}

/**
 * Utilitário de comparação de versões semver simples (ex: "0.0.180" vs "0.0.179").
 * Retorna:
 *  1 se v1 > v2
 * -1 se v1 < v2
 *  0 se v1 === v2
 */
export function compareSemver(v1: string, v2: string): number {
  const clean1 = (v1 || '').replace(/^[^\d]*/, '').trim()
  const clean2 = (v2 || '').replace(/^[^\d]*/, '').trim()
  if (!clean1 && !clean2) return 0
  if (!clean1) return -1
  if (!clean2) return 1

  const p1 = clean1.split('.').map((n) => parseInt(n, 10) || 0)
  const p2 = clean2.split('.').map((n) => parseInt(n, 10) || 0)
  const maxLen = Math.max(p1.length, p2.length)
  for (let i = 0; i < maxLen; i++) {
    const num1 = p1[i] ?? 0
    const num2 = p2[i] ?? 0
    if (num1 > num2) return 1
    if (num1 < num2) return -1
  }
  return 0
}

/**
 * Busca de forma segura o endpoint estático /version.json diretamente da rede (no-store com cache-busting).
 * Retorna null se houver falha de rede ou modo offline (não trava o app).
 */
export async function fetchVersionJson(): Promise<RemoteVersionInfo | null> {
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
    if (data && typeof data.version === 'string' && data.version.trim()) {
      return {
        version: data.version.trim(),
        buildTime: data.buildTime,
        source: 'version.json',
      }
    }
    return null
  } catch (err) {
    console.warn('[PWA] Não foi possível consultar /version.json (possível offline):', err)
    return null
  }
}

/**
 * Busca secundária de verdade: lê index.html direto da rede com cache-busting e extrai a versão
 * declarada em <meta name="app-version" content="..."> ou em CURRENT_APP_VERSION = '...'.
 * Isso protege contra servidores de borda/edge que servem version.json defasado enquanto o index.html
 * ou novo bundle já está ativo.
 */
export async function fetchIndexHtmlVersion(): Promise<RemoteVersionInfo | null> {
  if (typeof window === 'undefined') return null
  try {
    const bust = Date.now()
    const res = await fetch(`/?_html_t=${bust}`, {
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
      },
    })
    if (!res.ok) return null
    const htmlText = await res.text()
    if (!htmlText) return null

    // 1. Tentar meta tag <meta name="app-version" content="...">
    const metaMatch = htmlText.match(
      /<meta[^>]*name=["']app-version["'][^>]*content=["']([^"']+)["']/i,
    )
    if (metaMatch && metaMatch[1]) {
      return {
        version: metaMatch[1].trim(),
        source: 'index.html',
      }
    }

    // 2. Tentar script inline CURRENT_APP_VERSION = '...'
    const scriptMatch = htmlText.match(/CURRENT_APP_VERSION\s*=\s*['"]([^'"]+)['"]/i)
    if (scriptMatch && scriptMatch[1]) {
      return {
        version: scriptMatch[1].trim(),
        source: 'index.html',
      }
    }

    // 3. Tentar link manifest com ?v=...
    const manifestMatch = htmlText.match(/manifest\.webmanifest\?v=([0-9.]+)/i)
    if (manifestMatch && manifestMatch[1]) {
      return {
        version: manifestMatch[1].trim(),
        source: 'index.html',
      }
    }

    return null
  } catch (err) {
    console.warn('[PWA] Não foi possível consultar index.html remoto:', err)
    return null
  }
}

/**
 * Busca consolidada e resiliente da versão remota:
 * Consulta simultaneamente /version.json e /index.html com cache-busting.
 * Se houver divergência, prevalece SEMPRE a MAIOR versão entre as duas fontes,
 * tornando o app totalmente imune a edge cache defasado no version.json.
 */
export async function fetchRemoteVersion(): Promise<RemoteVersionInfo | null> {
  if (typeof window === 'undefined') return null

  try {
    const [jsonRes, htmlRes] = await Promise.allSettled([
      fetchVersionJson(),
      fetchIndexHtmlVersion(),
    ])

    const jsonInfo = jsonRes.status === 'fulfilled' ? jsonRes.value : null
    const htmlInfo = htmlRes.status === 'fulfilled' ? htmlRes.value : null

    if (!jsonInfo && !htmlInfo) {
      return null
    }

    if (jsonInfo && !htmlInfo) {
      return jsonInfo
    }

    if (!jsonInfo && htmlInfo) {
      return htmlInfo
    }

    // Ambos retornaram: compara e escolhe o maior
    const vJson = jsonInfo!.version
    const vHtml = htmlInfo!.version
    const comp = compareSemver(vJson, vHtml)

    if (comp >= 0) {
      return {
        version: vJson,
        buildTime: jsonInfo?.buildTime,
        source: comp === 0 ? 'version.json' : 'highest',
      }
    } else {
      console.warn(
        `[PWA] Inconsistência de cache detectada no servidor: /version.json reporta v${vJson}, mas index.html reporta v${vHtml}. Prevalecendo versão mais recente v${vHtml}!`,
      )
      return {
        version: vHtml,
        buildTime: jsonInfo?.buildTime,
        source: 'highest',
      }
    }
  } catch (err) {
    console.warn('[PWA] Erro na consulta consolidada de versão remota:', err)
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
 * Registra o Service Worker na URL canônica estável (/sw.js) com updateViaCache: 'none'.
 * Usar URL canônica estável é crucial para o ciclo nativo de ciclo de vida do Service Worker
 * (a especificação do navegador faz diff byte a byte contra o script da mesma URL).
 */
export async function registerVersionedSW(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null

  // URL canônica estável sem query params para permitir diff nativo pelo browser,
  // mas garantindo busca fresca do servidor sem cache HTTP
  const canonicalUrl = '/sw.js'

  // Garante que o sw.js seja sempre buscado do servidor (cache: 'no-store')
  // antes ou durante o registro para nunca registrar um sw.js velho do cache
  try {
    await fetch(`/sw.js?_t=${Date.now()}`, {
      cache: 'no-store',
      headers: {
        'Cache-Control': 'no-cache, no-store, must-revalidate',
        Pragma: 'no-cache',
      },
    }).catch(() => {})
  } catch {
    // ignore
  }

  try {
    const reg = await navigator.serviceWorker.register(canonicalUrl, {
      scope: '/',
      updateViaCache: 'none',
    })
    console.log(`[PWA] Service Worker registrado com sucesso (${canonicalUrl})`)
    // Dispara update explícito imediato para garantir que a versão mais fresca seja carregada
    reg.update().catch(() => {})
    return reg
  } catch (primaryErr) {
    console.warn(
      `[PWA] Falha ao registrar SW canônico (${canonicalUrl}), tentando com query:`,
      primaryErr,
    )
    try {
      const fallbackReg = await navigator.serviceWorker.register(
        `/sw.js?v=${APP_VERSION}&_t=${Date.now()}`,
        {
          scope: '/',
          updateViaCache: 'none',
        },
      )
      fallbackReg.update().catch(() => {})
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
/**
 * Detecta de forma heurística e confiável se há formulário aberto ou em edição na tela,
 * para NUNCA recarregar automaticamente e perder dados que o usuário esteja digitando.
 */
export function isUserEditingOrFormOpen(): boolean {
  if (typeof document === 'undefined') return false

  try {
    // 1. Elemento com foco ativo é campo de entrada (input, textarea, select, contenteditable)
    const active = document.activeElement
    if (active) {
      const tagName = active.tagName.toLowerCase()
      if (
        tagName === 'textarea' ||
        tagName === 'select' ||
        (tagName === 'input' &&
          !['button', 'submit', 'reset', 'checkbox', 'radio'].includes(
            (active as HTMLInputElement).type,
          )) ||
        active.getAttribute('contenteditable') === 'true'
      ) {
        return true
      }
    }

    // 2. Modais ou diálogos abertos com formulário dentro
    const openModals = document.querySelectorAll(
      '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]',
    )
    if (openModals.length > 0) {
      for (const modal of Array.from(openModals)) {
        // Se há inputs dentro do modal aberto, considera formulário em edição
        if (modal.querySelector('input, textarea, select')) {
          return true
        }
      }
    }

    // 3. Qualquer formulário da página com campos com valor preenchido ou marcado como sujo
    const forms = document.querySelectorAll('form')
    for (const form of Array.from(forms)) {
      // Ignora forms de pura busca simples sem digitação recente se não houver foco
      const textInputs = form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
        'input[type="text"], input[type="search"], input[type="number"], input[type="email"], textarea',
      )
      for (const input of Array.from(textInputs)) {
        // Se houver valor digitado pelo usuário diferente de vazio e com comprimento relevante
        if (input.value && input.value.trim().length > 0 && input.dataset.dirty === 'true') {
          return true
        }
      }
    }

    // 4. Verificação de inputs genéricos com marcação de dirty ou digitação ativa
    const dirtyInputs = document.querySelectorAll('[data-dirty="true"]')
    if (dirtyInputs.length > 0) return true

    // 5. Rotas de formulário ativas (ex: /nova, /novo, /editar)
    if (typeof window !== 'undefined' && window.location) {
      const pathname = window.location.pathname.toLowerCase()
      if (
        pathname.includes('/novo') ||
        pathname.includes('/nova') ||
        pathname.includes('/editar') ||
        pathname.includes('/edit')
      ) {
        // Em rotas de formulário explícitas, se houver qualquer input com valor, respeita
        const anyInputWithValue = document.querySelector('input:not([type="hidden"]), textarea')
        if (anyInputWithValue && (anyInputWithValue as HTMLInputElement).value) {
          return true
        }
      }
    }

    return false
  } catch (e) {
    console.warn('[PWA] Erro ao verificar estado de edição do usuário:', e)
    return false
  }
}

/**
 * Notifica a interface sobre uma nova versão disponível (evento CustomEvent).
 */
export function dispatchUpdateAvailable(newVersion: string, requiresUserAction = false) {
  if (typeof window === 'undefined') return
  try {
    window.dispatchEvent(
      new CustomEvent('pwa-update-available', {
        detail: { version: newVersion, requiresUserAction },
      }),
    )
  } catch {
    // ignore
  }
}

/**
 * Ativa imediatamente o novo Service Worker instalando/waiting sem esperar fechamento de abas.
 */
export async function activateNewServiceWorker(): Promise<void> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return
  try {
    const registrations = await navigator.serviceWorker.getRegistrations()
    for (const reg of registrations) {
      try {
        await reg.update().catch(() => {})
        if (reg.waiting) {
          reg.waiting.postMessage({ type: 'SKIP_WAITING' })
        }
        if (reg.installing) {
          reg.installing.postMessage({ type: 'SKIP_WAITING' })
        }
        if (reg.active) {
          reg.active.postMessage({ type: 'SKIP_WAITING' })
          reg.active.postMessage({ type: 'PURGE_OLD_CACHES' })
        }
      } catch {
        // ignore
      }
    }
  } catch (err) {
    console.warn('[PWA] Erro ao ativar novo Service Worker:', err)
  }
}

/**
 * Aplica o recarregamento com cache-busting definitivo para a versão especificada.
 */
export async function executeReloadForVersion(targetVersion: string): Promise<void> {
  if (typeof window === 'undefined') return

  // 1. Forçar ativação e purga de caches do SW
  await activateNewServiceWorker()

  // 2. Limpar caches no navegador cliente via CacheStorage
  if ('caches' in window) {
    try {
      const keys = await window.caches.keys()
      await Promise.all(
        keys.map((k) => {
          // Deletar caches que não pertençam à nova versão
          if (!k.includes(targetVersion)) {
            return window.caches.delete(k).catch(() => false)
          }
          return Promise.resolve(false)
        }),
      )
    } catch (e) {
      console.warn('[PWA] Erro ao limpar caches antes do reload:', e)
    }
  }

  // 3. Recarregar a página com query de versão
  const sep = window.location.search ? '&' : '?'
  const reloadUrl =
    window.location.pathname +
    window.location.search +
    sep +
    '_v=' +
    encodeURIComponent(targetVersion) +
    '_' +
    Date.now() +
    window.location.hash

  console.log(`[PWA] Recarregando para versão v${targetVersion}:`, reloadUrl)
  try {
    window.location.replace(reloadUrl)
  } catch {
    window.location.reload()
  }
}

/**
 * Verifica periodicamente (intervalo curto de 60s), ao focar/retornar ao app (visibilitychange/focus),
 * ou ao registrar o Service Worker se há versão nova.
 *
 * Regras mandatórias:
 * 1. Ao detectar versão nova:
 *    - Se a tela estiver ociosa (sem formulário em edição / aberto): aplica a atualização automaticamente.
 *    - Se houver formulário aberto / sujo / usuário editando: NÃO recarrega automaticamente;
 *      dispara o banner discreto e clicável "Nova versão disponível — Atualizar agora" e aguarda o toque.
 * 2. Guarda contra loop de reload por versão.
 */
export async function checkAndApplyUpdateAutomatically(): Promise<boolean> {
  if (typeof window === 'undefined') return false

  try {
    const remote = await fetchRemoteVersion()
    if (!remote || !remote.version) {
      console.log(
        `[PWA VersionCheck] Versão remota não disponível no momento. Em execução: v${APP_VERSION}`,
      )
      return false
    }

    const serverVersion = remote.version.trim()
    const clientVersion = APP_VERSION.trim()
    const semverDiff = compareSemver(serverVersion, clientVersion)

    // Log no console sempre que APP_VERSION em execução diferir da versão detectada no servidor
    if (serverVersion !== clientVersion) {
      console.warn(
        `[PWA VersionCheck] DIVERGÊNCIA DE VERSÃO DETECTADA: APP_VERSION em execução v${clientVersion} difere da versão do servidor v${serverVersion} (fonte: ${remote.source || 'remota'}, diff: ${semverDiff})`,
      )
    } else {
      console.log(
        `[PWA VersionCheck] Versões alinhadas: em execução v${clientVersion} === servidor v${serverVersion} (fonte: ${remote.source || 'remota'})`,
      )
    }

    // Garante registration.update() explícito caso tenhamos serviceWorker
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .getRegistrations()
        .then((registrations) => {
          for (const reg of registrations) {
            reg.update().catch(() => {})
          }
        })
        .catch(() => {})
    }

    // Só atualiza se a versão remota for estritamente mais recente que a local
    if (semverDiff <= 0) {
      return false
    }

    console.log(
      `[PWA VersionCheck] Nova versão detectada: v${serverVersion} (em execução: v${clientVersion}, fonte: ${remote.source || 'remota'}). Disparando atualização imediata...`,
    )

    // Aciona o Service Worker para atualizar em background imediatamente
    activateNewServiceWorker().catch(() => {})

    // Verifica se o usuário está no meio de algo (formulário aberto ou digitando)
    const isEditing = isUserEditingOrFormOpen()

    if (isEditing) {
      console.warn(
        `[PWA VersionCheck] Usuário está com formulário aberto ou em edição. Exibindo banner discreto sem recarregar.`,
      )
      // Exibe banner discreto e clicável "Nova versão disponível — Atualizar agora"
      dispatchUpdateAvailable(serverVersion, true)
      return false
    }

    // Tela ociosa: verificar guard contra loop por versão
    const sessionKey = `rd_pwa_auto_updated_to_${serverVersion}`
    if (window.sessionStorage && window.sessionStorage.getItem(sessionKey)) {
      // Já foi tentado nessa sessão; exibe o banner para opção manual sem forçar loop
      dispatchUpdateAvailable(serverVersion, true)
      return false
    }

    if (window.sessionStorage) {
      window.sessionStorage.setItem(sessionKey, '1')
    }

    console.log(
      `[PWA VersionCheck] Tela ociosa: aplicando atualização automática para v${serverVersion}...`,
    )

    // Notifica visualmente a UI sobre a atualização em curso
    dispatchUpdateAvailable(serverVersion, false)

    // Breve delay de 600ms para o usuário perceber a transição suave
    setTimeout(() => {
      executeReloadForVersion(serverVersion).catch(() => {
        window.location.reload()
      })
    }, 600)

    return true
  } catch (err) {
    console.warn('[PWA VersionCheck] Erro não bloqueante na verificação automática:', err)
    return false
  }
}

export async function checkAndHealFromRemoteVersion(): Promise<boolean> {
  if (typeof window === 'undefined') return false

  try {
    const remote = await fetchRemoteVersion()
    if (!remote || !remote.version) {
      return false
    }

    const serverVersion = remote.version.trim()
    const clientVersion = APP_VERSION.trim()

    // Verifica se a versão remota é de fato mais recente que a local usando compareSemver
    const comp = compareSemver(serverVersion, clientVersion)
    if (comp <= 0) {
      // Versão remota é igual ou menor que a versão atual — nada a curar
      return false
    }

    console.warn(
      `[PWA VersionCheck] Nova versão detectada no servidor: v${serverVersion} (em execução: v${clientVersion}, fonte: ${remote.source || 'remota'}). Disparando auto-cura...`,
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
    }, 120)
    return true
  } catch (err) {
    console.warn('[PWA VersionCheck] Erro não-bloqueante na verificação remota:', err)
    return false
  }
}

export function registerServiceWorker() {
  if (typeof window === 'undefined') return

  // Diagnóstico visível de versão em execução
  console.log(
    `[PWA] Inicializando aplicação RD Gestão — versão do bundle em execução: v${APP_VERSION}`,
  )

  // Dispara a checagem remota inteligente no boot logo na inicialização (sem qualquer bloqueio de visibility)
  checkAndApplyUpdateAutomatically().catch(() => {})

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
              // Se a URL do script for uma versão antiga (ex: sw-0.0.120.js ou sw.js?v=0.0.120)
              const hasLegacyVersionInUrl =
                /sw-0\.\d+\.\d+\.js/.test(scriptUrl) ||
                (scriptUrl.includes('?v=') && !scriptUrl.includes(`v=${APP_VERSION}`))
              if (hasLegacyVersionInUrl) {
                console.warn(
                  '[PWA Client] SW ativo não respondeu ao GET_VERSION e tem URL desatualizada legada. Purgando...',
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

          // Se já houver um worker esperando, ativar automaticamente via postMessage SKIP_WAITING
          if (registration.waiting) {
            console.log('[PWA] Worker em espera detectado na inicialização — forçando ativação...')
            try {
              registration.waiting.postMessage({ type: 'SKIP_WAITING' })
            } catch (err) {
              console.warn('[PWA] Falha ao enviar SKIP_WAITING ao waiting worker:', err)
            }
          }

          // Escuta por novas versões instaladas
          registration.addEventListener('updatefound', () => {
            const installingWorker = registration.installing
            if (installingWorker) {
              installingWorker.addEventListener('statechange', () => {
                if (installingWorker.state === 'installed') {
                  if (navigator.serviceWorker.controller) {
                    console.log('[PWA] Nova versão do app disponível. Ativando automaticamente...')
                    try {
                      installingWorker.postMessage({ type: 'SKIP_WAITING' })
                    } catch {
                      // ignore
                    }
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

          // Item 3: Verificação periódica em intervalo curto (60s), carga inicial e ao focar/retornar ao app
          const triggerPeriodicUpdate = () => {
            console.log(
              `[PWA] Verificando atualizações periódicas (60s / evento) — bundle local v${APP_VERSION}...`,
            )
            registration.update().catch(() => {})
            checkAndApplyUpdateAutomatically().catch(() => {})
          }

          // registration.update() explícito na carga inicial do app
          registration.update().catch(() => {})

          // Verificação imediata logo na carga / registro
          setTimeout(triggerPeriodicUpdate, 800)

          // Intervalo curto de 60s conforme requisito (60 * 1000 ms)
          const periodicIntervalId = setInterval(triggerPeriodicUpdate, 60 * 1000)

          // Ao focar na janela ou voltar de segundo plano no celular (visibilitychange / focus / pageshow)
          window.addEventListener('focus', triggerPeriodicUpdate)
          window.addEventListener('pageshow', triggerPeriodicUpdate)
          document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') {
              triggerPeriodicUpdate()
            }
          })

          // No reconectamento (evento 'online')
          window.addEventListener('online', () => {
            console.log('[PWA] Conexão restaurada (online) — verificando atualizações...')
            triggerPeriodicUpdate()
          })
        })
        .catch((err) => {
          console.warn('[PWA] Falha ao registrar Service Worker:', err)
        })

      // Recarrega automaticamente uma única vez caso o controller do SW mude (guard estrito contra loop)
      let refreshing = false
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (refreshing) return
        refreshing = true
        console.log(
          '[PWA] Novo Service Worker assumiu o controle — recarregando para o novo bundle...',
        )

        // Guarda timestamp do último reload no sessionStorage para evitar loop infinito
        const lastReloadKey = 'pwa_last_controller_reload'
        const lastReload = parseInt(sessionStorage.getItem(lastReloadKey) || '0', 10)
        const now = Date.now()

        if (now - lastReload > 15000) {
          sessionStorage.setItem(lastReloadKey, String(now))
          const sep = window.location.search ? '&' : '?'
          const freshUrl =
            window.location.pathname +
            window.location.search +
            sep +
            '_cc=' +
            Date.now() +
            window.location.hash
          setTimeout(() => {
            try {
              window.location.replace(freshUrl)
            } catch {
              window.location.href = freshUrl
            }
          }, 80)
        } else {
          console.warn('[PWA] controllerchange suprimido para evitar loop recente (<15s).')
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
 * Executa, estritamente em ordem:
 * 1. registration.update() (se disponível);
 * 2. aguardar/ativar o SW waiting via postMessage({type: 'SKIP_WAITING'});
 * 3. limpar TODOS os caches via caches.keys() / caches.delete();
 * 4. window.location.reload() (ou window.location.replace com timestamp).
 * Usado pelo botão "Recarregar/Atualizar app" no diálogo Sobre o Sistema e tela Conclusões & Áudio.
 */
/**
 * Força a atualização irrestrita do aplicativo (caminho de escape manual definitivo):
 * (a) Desregistra TODOS os Service Workers (navigator.serviceWorker.getRegistrations() -> unregister() em cada);
 * (b) Apaga TODOS os caches do CacheStorage (caches.keys() -> caches.delete(key) em cada);
 * (c) Recarrega forçando busca do servidor com parâmetro de cache-busting (nocache=Date.now()).
 */
export async function forceAppUpdate(): Promise<void> {
  if (typeof window === 'undefined') return

  console.warn(
    '[PWA] Iniciando forceAppUpdate de escape definitivo: unregister de TODOS os SWs, purge de TODOS os caches e reload forçado...',
  )

  // 1. Limpa travas de reload de sessão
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

  // (a) Desregistra TODOS os Service Workers
  if ('serviceWorker' in navigator) {
    try {
      const registrations = await Promise.race([
        navigator.serviceWorker.getRegistrations(),
        new Promise<readonly ServiceWorkerRegistration[]>((resolve) =>
          setTimeout(() => resolve([]), 2000),
        ),
      ])
      console.log(
        `[PWA forceAppUpdate] Desregistrando ${registrations.length} service worker(s)...`,
      )
      await Promise.all(
        registrations.map(async (reg) => {
          try {
            if (reg.waiting) reg.waiting.postMessage({ type: 'SKIP_WAITING' })
            if (reg.active) {
              reg.active.postMessage({ type: 'SKIP_WAITING' })
              reg.active.postMessage({ type: 'PURGE_ALL_CACHES' })
            }
            const ok = await reg.unregister()
            console.log('[PWA forceAppUpdate] SW unregister result:', ok)
          } catch (err) {
            console.warn('[PWA forceAppUpdate] Falha pontual ao desregistrar SW:', err)
          }
        }),
      )
    } catch (err) {
      console.warn('[PWA forceAppUpdate] Falha geral ao desregistrar Service Workers:', err)
    }
  }

  // (b) Apaga TODOS os caches do CacheStorage
  try {
    if ('caches' in window) {
      const keys = await Promise.race([
        window.caches.keys(),
        new Promise<string[]>((resolve) => setTimeout(() => resolve([]), 2000)),
      ])
      console.log(`[PWA forceAppUpdate] Apagando ${keys.length} cache(s) do CacheStorage...`)
      await Promise.all(
        keys.map(async (key) => {
          try {
            const deleted = await window.caches.delete(key)
            console.log(`[PWA forceAppUpdate] Cache '${key}' deletado:`, deleted)
          } catch (e) {
            console.warn(`[PWA forceAppUpdate] Erro ao deletar cache '${key}':`, e)
          }
        }),
      )
    }
  } catch (cacheErr) {
    console.warn('[PWA forceAppUpdate] Erro ao purgar caches:', cacheErr)
  }

  // (c) Recarrega forçando busca do servidor — burlar cache HTTP via replace com nocache
  const nocacheParam = 'nocache=' + Date.now()
  const currentSearch = window.location.search
  let targetSearch = ''
  if (!currentSearch) {
    targetSearch = '?' + nocacheParam
  } else {
    // Remove parâmetro nocache anterior se houver e adiciona o novo
    const cleanSearch = currentSearch.replace(/[?&]nocache=\d+/g, '').replace(/^[?&]/, '')
    targetSearch = '?' + (cleanSearch ? cleanSearch + '&' : '') + nocacheParam
  }

  const targetUrl = window.location.pathname + targetSearch + window.location.hash
  console.warn('[PWA forceAppUpdate] Recarregando forçado para:', targetUrl)

  try {
    window.location.replace(targetUrl)
  } catch {
    try {
      window.location.href = targetUrl
    } catch {
      window.location.reload()
    }
  }
}
