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
  const [dismissed, setDismissed] = useState(false)

  useEffect(() => {
    let mounted = true

    const handleAutoUpdating = (e: Event) => {
      const custom = e as CustomEvent<{ version?: string }>
      const ver = custom.detail?.version
      if (ver) {
        setUpdateVersion(ver)
        setIsUpdating(true)
      }
    }

    // Ouve evento disparado pelo ciclo automático
    window.addEventListener('pwa-auto-updating', handleAutoUpdating)

    // Ouve eventos disparados pelo Service Worker (updatefound / installed)
    const handleUpdateAvailable = (e: Event) => {
      const custom = e as CustomEvent<{ version?: string }>
      const ver = custom.detail?.version
      if (ver && compareSemver(ver, APP_VERSION) > 0) {
        setUpdateVersion(ver)
      }
    }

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
      aria-label="Aviso de atualização de versão aplicada"
      className="relative isolate flex items-center justify-between gap-x-3 overflow-hidden bg-gradient-to-r from-emerald-950 via-teal-900 to-slate-900 px-3.5 py-2 sm:px-6 border-b border-teal-500/40 shadow-lg text-white text-xs print:hidden animate-fade-in-down z-30"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="p-1.5 rounded-lg bg-teal-500/20 text-teal-300 border border-teal-400/30 shrink-0">
          <ArrowUpCircle className="h-4 w-4 animate-pulse text-emerald-400" />
        </span>
        <div className="flex flex-col sm:flex-row sm:items-center gap-0.5 sm:gap-2 truncate">
          <span className="font-bold text-white flex items-center gap-1.5 truncate">
            Nova versão aplicada
            <span className="font-mono text-emerald-300 bg-emerald-950/80 px-1.5 py-0.2 rounded border border-emerald-500/40">
              v{updateVersion}
            </span>
          </span>
          <span className="hidden sm:inline text-teal-300/60">•</span>
          <span className="text-teal-200 text-[11px] truncate">
            Carregando automaticamente os arquivos mais recentes...
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setDismissed(true)}
          title="Fechar aviso"
          className="text-teal-300 hover:text-white p-1 rounded-md transition-colors"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </aside>
  )
}
export default PwaUpdateNotificationBanner
