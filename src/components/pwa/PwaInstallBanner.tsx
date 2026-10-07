import React, { useState, useEffect } from 'react'
import {
  Download,
  Smartphone,
  Laptop,
  X,
  Sparkles,
  HelpCircle,
  Share,
  PlusSquare,
  MoreVertical,
  Compass,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { usePwaInstall } from '@/hooks/use-pwa-install'
import { PwaInstallDialog } from './PwaInstallDialog'

const DISMISSED_KEY = 'rd_pwa_banner_dismissed_until'

export const PwaInstallBanner: React.FC = () => {
  const {
    canInstall,
    isInstalled,
    isStandalone,
    hasNativePrompt,
    deviceInfo,
    promptInstall,
    isInstructionOpen,
    setIsInstructionOpen,
  } = usePwaInstall()

  // Começa como false para que a renderização não fique oculta por padrão
  const [dismissed, setDismissed] = useState(false)
  const [installing, setInstalling] = useState(false)

  useEffect(() => {
    // Verificar se o usuário já dispensou EXPLICITAMENTE pelo X
    try {
      const dismissedUntil = localStorage.getItem(DISMISSED_KEY)
      if (dismissedUntil) {
        const timestamp = parseInt(dismissedUntil, 10)
        if (Number.isFinite(timestamp) && Date.now() < timestamp) {
          setDismissed(true)
          return
        }
      }
    } catch {
      // localStorage indisponível ou em modo privado restrito
    }
    setDismissed(false)
  }, [])

  const handleDismiss = (e: React.MouseEvent) => {
    e.stopPropagation()
    // Dispensar apenas no clique explícito no botão X (válido por 7 dias)
    try {
      const sevenDays = Date.now() + 7 * 24 * 60 * 60 * 1000
      localStorage.setItem(DISMISSED_KEY, sevenDays.toString())
    } catch {
      // ignorar falha silenciosa de storage
    }
    setDismissed(true)
  }

  const handleActionClick = async () => {
    if (canInstall) {
      setInstalling(true)
      try {
        const outcome = await promptInstall()
        if (outcome === 'unsupported') {
          setIsInstructionOpen(true)
        }
      } finally {
        setInstalling(false)
      }
    } else {
      // Em qualquer outro cenário (iOS, Chrome sem evento disparado, Edge, Firefox), abre as instruções
      setIsInstructionOpen(true)
    }
  }

  // 1. Se JÁ estiver instalado em modo standalone (display-mode: standalone), NUNCA exibe banner
  if (isStandalone || isInstalled) {
    return null
  }

  // 2. Se usuário dispensou explicitamente pelo botão X nos últimos 7 dias, respeitar
  if (dismissed) {
    return null
  }

  // Texto contextual de orientação conforme o navegador/dispositivo
  const getContextualText = () => {
    if (canInstall) {
      return 'Acesse mais rápido direto da sua tela inicial ou desktop com 1 clique.'
    }
    if (deviceInfo.isIOS) {
      return 'No Safari do iPhone/iPad: toque em Compartilhar e "Adicionar à Tela de Início".'
    }
    if (deviceInfo.browser === 'chrome' && deviceInfo.isDesktop) {
      return 'Instale via barra de endereço ou no menu ⋮ do Chrome ("Instalar Sistema...").'
    }
    if (deviceInfo.browser === 'edge') {
      return 'Instale via barra de endereço ou menu ... → Apps → "Instalar este site".'
    }
    if (deviceInfo.browser === 'firefox') {
      return 'Crie um atalho na Área de Trabalho ou acesse via Chrome/Edge para modo aplicativo.'
    }
    return 'Adicione o RD Gestão à sua tela inicial ou desktop para uso ágil.'
  }

  return (
    <>
      <aside
        aria-label="Aviso de instalação do aplicativo RD Gestão"
        className="relative isolate flex items-center justify-between gap-x-4 overflow-hidden bg-gradient-to-r from-[#0F172A] via-[#1E293B] to-[#0F172A] px-3.5 py-2.5 sm:px-6 border-b border-slate-700/80 shadow-md text-white text-xs print:hidden animate-fade-in-up"
      >
        {/* Glow decorativo de fundo */}
        <div
          className="absolute left-[max(-7rem,calc(50%-52rem))] top-1/2 -z-10 -translate-y-1/2 transform-gpu blur-2xl"
          aria-hidden="true"
        >
          <div className="aspect-[577/310] w-[36rem] bg-gradient-to-r from-[#0F766E] to-[#F59E0B] opacity-25" />
        </div>

        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          <div className="h-8 w-8 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center shrink-0 text-amber-400 shadow-xs">
            {deviceInfo.isMobile ? (
              <Smartphone className="h-4 w-4" />
            ) : (
              <Laptop className="h-4 w-4" />
            )}
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-0.5 sm:gap-2 truncate">
            <span className="font-bold text-white flex items-center gap-1.5 truncate">
              <Sparkles className="h-3.5 w-3.5 text-amber-400 shrink-0" />
              Instalar o App RD Gestão
            </span>
            <span className="hidden sm:inline text-slate-400">•</span>
            <span className="text-slate-300 text-[11px] truncate">{getContextualText()}</span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {canInstall ? (
            <Button
              size="sm"
              onClick={handleActionClick}
              disabled={installing}
              className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold h-7 px-3 text-[11px] shadow-sm flex items-center gap-1.5"
            >
              <Download className="h-3 w-3" />
              <span>Instalar app</span>
            </Button>
          ) : deviceInfo.isIOS ? (
            <Button
              size="sm"
              onClick={() => setIsInstructionOpen(true)}
              className="bg-slate-800 hover:bg-slate-700 text-amber-400 border border-slate-600 font-semibold h-7 px-3 text-[11px] shadow-sm flex items-center gap-1.5"
            >
              <Share className="h-3 w-3" />
              <span>Ver como instalar</span>
            </Button>
          ) : (
            <Button
              size="sm"
              onClick={() => setIsInstructionOpen(true)}
              className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold h-7 px-3 text-[11px] shadow-sm flex items-center gap-1.5"
            >
              <Download className="h-3 w-3" />
              <span>Instalar app</span>
            </Button>
          )}

          {/* Botão de ajuda / instruções adicionais quando canInstall está ativo */}
          {canInstall && (
            <button
              type="button"
              onClick={() => setIsInstructionOpen(true)}
              title="Ver instruções detalhadas"
              className="hidden md:inline-flex text-slate-400 hover:text-white p-1 rounded-md transition-colors"
            >
              <HelpCircle className="h-4 w-4" />
            </button>
          )}

          {/* Botão X para fechar e dispensar explicitamente por 7 dias */}
          <button
            type="button"
            onClick={handleDismiss}
            title="Dispensar banner por 7 dias"
            className="text-slate-400 hover:text-white p-1 rounded-md transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </aside>

      {/* Modal unificado e detalhado de instruções */}
      <PwaInstallDialog
        open={isInstructionOpen}
        onOpenChange={setIsInstructionOpen}
        deviceInfo={deviceInfo}
        onTryNativePrompt={canInstall ? promptInstall : undefined}
        hasNativePrompt={hasNativePrompt}
      />
    </>
  )
}
