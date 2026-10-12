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

    const checkForUpdate = async () => {
      try {
        const remote = await fetchRemoteVersion()
        if (!mounted || !remote || !remote.version) return
        if (compareSemver(remote.version, APP_VERSION) > 0) {
          setUpdateVersion(remote.version)
        }
      } catch {
        // silencia erros em offline
      }
    }

    // Checagem imediata
    checkForUpdate()

    // Ouve eventos disparados pelo Service Worker (updatefound / installed)
    const handleUpdateAvailable = (e: Event) => {
      const custom = e as CustomEvent<{ version?: string }>
      const ver = custom.detail?.version
      if (ver && compareSemver(ver, APP_VERSION) > 0) {
        setUpdateVersion(ver)
      } else {
        checkForUpdate()
      }
    }

    window.addEventListener('pwa-update-available', handleUpdateAvailable)

    // Checa ao retornar à tela ou periodicamente a cada 2 minutos
    const handleFocus = () => checkForUpdate()
    window.addEventListener('focus', handleFocus)
    const interval = setInterval(checkForUpdate, 2 * 60 * 1000)

    return () => {
      mounted = false
      window.removeEventListener('pwa-update-available', handleUpdateAvailable)
      window.removeEventListener('focus', handleFocus)
      clearInterval(interval)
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
      aria-label="Aviso de atualização disponível"
      className="relative isolate flex items-center justify-between gap-x-3 overflow-hidden bg-gradient-to-r from-emerald-950 via-teal-900 to-slate-900 px-3.5 py-2 sm:px-6 border-b border-teal-500/40 shadow-lg text-white text-xs print:hidden animate-fade-in-down z-30"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="p-1.5 rounded-lg bg-teal-500/20 text-teal-300 border border-teal-400/30 shrink-0">
          <ArrowUpCircle className="h-4 w-4 animate-pulse text-emerald-400" />
        </span>
        <div className="flex flex-col sm:flex-row sm:items-center gap-0.5 sm:gap-2 truncate">
          <span className="font-bold text-white flex items-center gap-1.5 truncate">
            Nova versão disponível:
            <span className="font-mono text-emerald-300 bg-emerald-950/80 px-1.5 py-0.2 rounded border border-emerald-500/40">
              v{updateVersion}
            </span>
          </span>
          <span className="hidden sm:inline text-teal-300/60">•</span>
          <span className="text-teal-200 text-[11px] truncate">
            Você está usando a v{BUILD_INFO.version}. Atualize para carregar as melhorias recentes.
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <Button
          size="sm"
          onClick={handleApplyUpdate}
          disabled={isUpdating}
          className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold h-7 px-3 text-[11px] shadow-sm flex items-center gap-1.5 active:scale-[0.98] transition-all"
        >
          <RefreshCw className={`h-3 w-3 ${isUpdating ? 'animate-spin' : ''}`} />
          <span>{isUpdating ? 'Atualizando...' : 'Atualizar Agora'}</span>
        </Button>

        <button
          type="button"
          onClick={() => setDismissed(true)}
          title="Fechar aviso de atualização"
          className="text-teal-300 hover:text-white p-1 rounded-md transition-colors"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </aside>
  )
}
export default PwaUpdateNotificationBanner
