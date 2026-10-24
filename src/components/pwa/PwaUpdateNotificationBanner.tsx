import React, { useState, useEffect } from 'react'
import { RefreshCw, ArrowUpCircle, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  APP_VERSION,
  BUILD_INFO,
  compareSemver,
  fetchRemoteVersion,
  forceAppUpdate,
} from '@/lib/pwa-register'

export const PwaUpdateNotificationBanner: React.FC = () => {
  const [updateVersion, setUpdateVersion] = useState<string | null>(null)
  const [isUpdating, setIsUpdating] = useState(false)
  const [requiresUserAction, setRequiresUserAction] = useState(false)
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    let mounted = true

    const handleAutoUpdating = (e: Event) => {
      if (!mounted) return
      const custom = e as CustomEvent<{ version?: string }>
      const ver = custom.detail?.version
      if (ver) {
        setUpdateVersion(ver)
        setIsUpdating(true)
        setRequiresUserAction(false)
      }
    }

    // Ouve evento disparado pelo ciclo automático e Service Worker
    const handleUpdateAvailable = (e: Event) => {
      if (!mounted) return
      const custom = e as CustomEvent<{ version?: string; requiresUserAction?: boolean }>
      const ver = custom.detail?.version
      const needsAction = !!custom.detail?.requiresUserAction
      if (ver && compareSemver(ver, APP_VERSION) > 0) {
        setUpdateVersion(ver)
        setRequiresUserAction(needsAction)
        setDismissed(false)
      }
    }

    window.addEventListener('pwa-auto-updating', handleAutoUpdating)
    window.addEventListener('pwa-update-available', handleUpdateAvailable)

    return () => {
      mounted = false
      window.removeEventListener('pwa-auto-updating', handleAutoUpdating)
      window.removeEventListener('pwa-update-available', handleUpdateAvailable)
    }
  }, [])

  if (!updateVersion || dismissed) {
    return null
  }

  const handleApplyUpdate = async () => {
    if (isUpdating) return
    setIsUpdating(true)
    try {
      await forceAppUpdate()
    } catch {
      window.location.reload()
    }
  }

  return (
    <aside
      aria-label="Aviso de atualização de versão do aplicativo"
      className="relative isolate flex items-center justify-between gap-x-3 overflow-hidden bg-gradient-to-r from-slate-900 via-teal-950 to-slate-900 px-3.5 py-2 sm:px-6 border-b border-teal-500/50 shadow-md text-white text-xs print:hidden animate-fade-in-down z-40"
    >
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <span className="p-1 rounded-lg bg-teal-500/20 text-teal-300 border border-teal-400/30 shrink-0">
          <ArrowUpCircle className="h-4 w-4 text-emerald-400 animate-pulse" />
        </span>
        <div className="flex flex-col sm:flex-row sm:items-center gap-0.5 sm:gap-2 truncate">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="font-semibold text-white">Nova versão disponível:</span>
            <span className="font-mono text-emerald-300 bg-emerald-950/90 px-1.5 py-0.5 rounded border border-emerald-500/40 font-bold">
              v{updateVersion}
            </span>
          </div>
          <span className="hidden sm:inline text-teal-300/60">•</span>
          <span className="text-teal-200/90 text-[11px] truncate">
            {isUpdating
              ? 'Aplicando atualização e sincronizando...'
              : requiresUserAction
                ? 'Atualize quando concluir a edição atual para carregar os recursos novos.'
                : 'Atualização pronta para carregar.'}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <Button
          type="button"
          size="sm"
          onClick={handleApplyUpdate}
          disabled={isUpdating}
          className="h-7 px-3 bg-emerald-600 hover:bg-emerald-500 text-white font-medium text-xs rounded-md shadow-xs flex items-center gap-1.5 transition-colors cursor-pointer border border-emerald-400/40"
        >
          <RefreshCw className={`h-3 w-3 ${isUpdating ? 'animate-spin' : ''}`} />
          <span>{isUpdating ? 'Atualizando...' : 'Atualizar agora'}</span>
        </Button>

        <button
          type="button"
          onClick={() => setDismissed(true)}
          title="Fechar aviso (lembrar depois)"
          className="text-slate-400 hover:text-white p-1 rounded-md transition-colors"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </aside>
  )
}
export default PwaUpdateNotificationBanner
