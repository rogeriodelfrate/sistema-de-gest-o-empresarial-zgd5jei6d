import React, { useState, useEffect } from 'react'
import { Download, Smartphone, X, Sparkles, CheckCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { usePwaInstall } from '@/hooks/use-pwa-install'
import { IosInstallDialog } from './IosInstallDialog'

const DISMISSED_KEY = 'rd_pwa_banner_dismissed_until'

export const PwaInstallBanner: React.FC = () => {
  const { canInstall, isInstalled, isIOS, isStandalone, promptInstall } = usePwaInstall()
  const [dismissed, setDismissed] = useState(true)
  const [iosDialogOpen, setIosDialogOpen] = useState(false)
  const [installing, setInstalling] = useState(false)

  useEffect(() => {
    // Verificar se o usuário já dispensou temporariamente
    const dismissedUntil = localStorage.getItem(DISMISSED_KEY)
    if (dismissedUntil) {
      const timestamp = parseInt(dismissedUntil, 10)
      if (Date.now() < timestamp) {
        setDismissed(true)
        return
      }
    }
    setDismissed(false)
  }, [])

  const handleDismiss = () => {
    // Dispensar por 7 dias para não ser agressivo nem incomodar o uso diário
    const sevenDays = Date.now() + 7 * 24 * 60 * 60 * 1000
    localStorage.setItem(DISMISSED_KEY, sevenDays.toString())
    setDismissed(true)
  }

  const handleInstallClick = async () => {
    if (isIOS) {
      setIosDialogOpen(true)
      return
    }

    if (canInstall) {
      setInstalling(true)
      try {
        await promptInstall()
      } finally {
        setInstalling(false)
      }
    }
  }

  // Não exibir se já estiver instalado em modo standalone ou se foi dispensado
  if (isStandalone || isInstalled || dismissed) {
    return null
  }

  // Mostrar se o browser suportar beforeinstallprompt OU se for iOS (Safari)
  const shouldShow = canInstall || isIOS

  if (!shouldShow) {
    return null
  }

  return (
    <>
      <div className="relative isolate flex items-center justify-between gap-x-4 overflow-hidden bg-gradient-to-r from-[#0F172A] via-[#1E293B] to-[#0F172A] px-4 py-2.5 sm:px-6 border-b border-slate-700/80 shadow-md text-white text-xs print:hidden animate-fade-in-up">
        {/* Glow decorativo de fundo */}
        <div
          className="absolute left-[max(-7rem,calc(50%-52rem))] top-1/2 -z-10 -translate-y-1/2 transform-gpu blur-2xl"
          aria-hidden="true"
        >
          <div className="aspect-[577/310] w-[36rem] bg-gradient-to-r from-[#0F766E] to-[#F59E0B] opacity-25" />
        </div>

        <div className="flex items-center gap-3 min-w-0">
          <div className="h-8 w-8 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center shrink-0 text-amber-400 shadow-xs">
            <Smartphone className="h-4 w-4" />
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-0.5 sm:gap-2 truncate">
            <span className="font-bold text-white flex items-center gap-1.5 truncate">
              <Sparkles className="h-3.5 w-3.5 text-amber-400 shrink-0" />
              Instalar o App RD Gestão
            </span>
            <span className="hidden sm:inline text-slate-400">•</span>
            <span className="text-slate-300 text-[11px] truncate">
              Acesse mais rápido direto da sua tela inicial, sem lojas de apps.
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            size="sm"
            onClick={handleInstallClick}
            disabled={installing}
            className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold h-7 px-3 text-[11px] shadow-sm flex items-center gap-1.5"
          >
            <Download className="h-3 w-3" />
            <span>Instalar app</span>
          </Button>

          <button
            type="button"
            onClick={handleDismiss}
            title="Dispensar por 7 dias"
            className="text-slate-400 hover:text-white p-1 rounded-md transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Modal instrucional para iOS */}
      <IosInstallDialog open={iosDialogOpen} onOpenChange={setIosDialogOpen} />
    </>
  )
}
