import { useState, useEffect, useCallback, useMemo } from 'react'
import { detectDeviceAndBrowser, DeviceBrowserInfo } from '@/lib/pwa-device'

// Interface padrão para o evento beforeinstallprompt
export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[]
  readonly userChoice: Promise<{
    outcome: 'accepted' | 'dismissed'
    platform: string
  }>
  prompt(): Promise<void>
}

declare global {
  interface WindowEventMap {
    beforeinstallprompt: BeforeInstallPromptEvent
  }
}

// Chave global para salvar evento capturado caso o hook seja montado depois
let globalDeferredPrompt: BeforeInstallPromptEvent | null = null
const promptListeners = new Set<(e: BeforeInstallPromptEvent | null) => void>()

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e: BeforeInstallPromptEvent) => {
    // Previne banner automático para podermos acionar no momento e locais adequados
    e.preventDefault()
    globalDeferredPrompt = e
    promptListeners.forEach((fn) => fn(e))
  })

  window.addEventListener('appinstalled', () => {
    globalDeferredPrompt = null
    promptListeners.forEach((fn) => fn(null))
  })
}

export interface UsePwaInstallReturn {
  // Estados de instalação
  canInstall: boolean // verdadeiro quando prompt nativo está pronto para disparo direto
  isInstalled: boolean // instalado ou rodando em standalone
  isStandalone: boolean // rodando como app independente (display-mode: standalone)
  hasNativePrompt: boolean // evento beforeinstallprompt capturado com sucesso
  isIOS: boolean
  deviceInfo: DeviceBrowserInfo
  // Ações
  promptInstall: () => Promise<'accepted' | 'dismissed' | 'unsupported'>
  showInstructionModal: () => void
  isInstructionOpen: boolean
  setIsInstructionOpen: (open: boolean) => void
}

export function usePwaInstall(): UsePwaInstallReturn {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(
    () => globalDeferredPrompt,
  )
  const [isInstalled, setIsInstalled] = useState(false)
  const [isStandalone, setIsStandalone] = useState(false)
  const [isInstructionOpen, setIsInstructionOpen] = useState(false)

  const deviceInfo = useMemo(() => {
    return detectDeviceAndBrowser()
  }, [])

  useEffect(() => {
    if (typeof window === 'undefined') return

    // Checar se já está executando em modo standalone (PWA instalado)
    const checkStandalone = () => {
      const isStandaloneMode =
        window.matchMedia('(display-mode: standalone)').matches ||
        window.matchMedia('(display-mode: window-controls-overlay)').matches ||
        window.matchMedia('(display-mode: minimal-ui)').matches ||
        // @ts-expect-error iOS Safari standalone indicator
        Boolean(window.navigator?.standalone) ||
        document.referrer.includes('android-app://')

      setIsStandalone(isStandaloneMode)
      if (isStandaloneMode) {
        setIsInstalled(true)
      }
    }

    checkStandalone()

    // Sincronizar deferredPrompt atual ou atualizações futuras
    if (globalDeferredPrompt && !deferredPrompt) {
      setDeferredPrompt(globalDeferredPrompt)
    }

    const handlePromptUpdate = (e: BeforeInstallPromptEvent | null) => {
      setDeferredPrompt(e)
    }
    promptListeners.add(handlePromptUpdate)

    // Se houver um novo SW esperando ativação, instruir para ativar imediatamente
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.getRegistration().then((reg) => {
        if (reg?.waiting) {
          reg.waiting.postMessage({ type: 'SKIP_WAITING' })
        }
      })
    }

    // Ouvir evento de app instalado
    const handleAppInstalled = () => {
      setIsInstalled(true)
      setDeferredPrompt(null)
      globalDeferredPrompt = null
    }

    window.addEventListener('appinstalled', handleAppInstalled)

    // Ouvir alterações de display-mode
    const mql = window.matchMedia('(display-mode: standalone)')
    const handleDisplayModeChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        setIsStandalone(true)
        setIsInstalled(true)
      }
    }
    mql.addEventListener('change', handleDisplayModeChange)

    return () => {
      promptListeners.delete(handlePromptUpdate)
      window.removeEventListener('appinstalled', handleAppInstalled)
      mql.removeEventListener('change', handleDisplayModeChange)
    }
  }, [deferredPrompt])

  // Função para disparar a instalação nativa quando disponível
  const promptInstall = useCallback(async (): Promise<'accepted' | 'dismissed' | 'unsupported'> => {
    const promptEvent = deferredPrompt || globalDeferredPrompt
    if (!promptEvent) {
      // Se não há prompt nativo disponível, abre as instruções passo a passo
      setIsInstructionOpen(true)
      return 'unsupported'
    }

    try {
      await promptEvent.prompt()
      const choice = await promptEvent.userChoice
      if (choice.outcome === 'accepted') {
        setIsInstalled(true)
      }
      setDeferredPrompt(null)
      globalDeferredPrompt = null
      return choice.outcome
    } catch (err) {
      console.warn('[PWA] Erro ao invocar prompt nativo de instalação:', err)
      setIsInstructionOpen(true)
      return 'unsupported'
    }
  }, [deferredPrompt])

  const showInstructionModal = useCallback(() => {
    setIsInstructionOpen(true)
  }, [])

  const hasNativePrompt = Boolean(deferredPrompt || globalDeferredPrompt)
  const isInstalledFinal = isInstalled || isStandalone
  // canInstall é true se o prompt nativo puder ser chamado diretamente
  const canInstall = hasNativePrompt && !isInstalledFinal

  return {
    canInstall,
    isInstalled: isInstalledFinal,
    isStandalone,
    hasNativePrompt,
    isIOS: deviceInfo.isIOS,
    deviceInfo,
    promptInstall,
    showInstructionModal,
    isInstructionOpen,
    setIsInstructionOpen,
  }
}
