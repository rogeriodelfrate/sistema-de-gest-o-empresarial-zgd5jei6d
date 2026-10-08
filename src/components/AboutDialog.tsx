import React, { useState, useEffect } from 'react'
import {
  Info,
  Layers,
  Database,
  Calendar,
  Monitor,
  Wifi,
  WifiOff,
  RefreshCw,
  Copy,
  Check,
  Smartphone,
  Laptop,
} from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { BUILD_INFO } from '@/lib/pwa-register'
import { detectDeviceAndBrowser } from '@/lib/pwa-device'
import { formatDateTime } from '@/lib/formatters'
import { rdLogoUrl } from '@/assets/logo'

interface AboutDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  companyLogo?: string
  companyName?: string
}

export const AboutDialog: React.FC<AboutDialogProps> = ({
  open,
  onOpenChange,
  companyLogo = rdLogoUrl,
  companyName = 'RD ENGENHARIA',
}) => {
  const [copied, setCopied] = useState(false)
  const [swStatus, setSwStatus] = useState<'checking' | 'active' | 'installing' | 'unsupported'>(
    'checking',
  )
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  )

  const deviceInfo = detectDeviceAndBrowser()

  useEffect(() => {
    if (!open) return

    // Verificar status do Service Worker
    if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker
        .getRegistration()
        .then((reg) => {
          if (!reg) {
            setSwStatus('unsupported')
          } else if (reg.active) {
            setSwStatus('active')
          } else if (reg.installing || reg.waiting) {
            setSwStatus('installing')
          } else {
            setSwStatus('active')
          }
        })
        .catch(() => {
          setSwStatus('unsupported')
        })
    } else {
      setSwStatus('unsupported')
    }

    const handleOnline = () => setIsOnline(true)
    const handleOffline = () => setIsOnline(false)

    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)

    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [open])

  const copyTechnicalDetails = () => {
    const textToCopy = [
      `Sistema: ${BUILD_INFO.appName}`,
      `Versão: ${BUILD_INFO.buildLabel}`,
      `Build: ${BUILD_INFO.version}`,
      `Data do Build: ${formatDateTime(BUILD_INFO.buildDate)}`,
      `Backend: ${BUILD_INFO.backendUrl}`,
      `Dispositivo: ${deviceInfo.platformName} (${deviceInfo.browserName})`,
      `Service Worker: ${swStatus}`,
      `Online: ${isOnline ? 'Sim' : 'Não'}`,
      `URL: ${typeof window !== 'undefined' ? window.location.href : ''}`,
      `Data/Hora local: ${new Date().toLocaleString('pt-BR')}`,
    ].join('\n')

    navigator.clipboard
      ?.writeText(textToCopy)
      .then(() => {
        setCopied(true)
        setTimeout(() => setCopied(false), 2000)
      })
      .catch(() => {})
  }

  const handleForceReload = () => {
    if (typeof window !== 'undefined') {
      // Se houver service worker, forçar checagem e recarregar
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker
          .getRegistration()
          .then((reg) => {
            reg?.update().catch(() => {})
          })
          .finally(() => {
            window.location.reload()
          })
      } else {
        window.location.reload()
      }
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md p-5 sm:p-6 w-[94vw] sm:w-full rounded-2xl border-slate-200">
        <DialogHeader className="text-left space-y-2">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-xl bg-slate-900 p-1.5 flex items-center justify-center shrink-0 shadow-sm border border-slate-700 overflow-hidden">
              <img
                src={companyLogo}
                alt={companyName}
                className="max-h-full max-w-full object-contain"
                onError={(e) => {
                  ;(e.currentTarget as HTMLImageElement).src = rdLogoUrl
                }}
              />
            </div>
            <div className="flex-1 min-w-0">
              <DialogTitle className="text-base font-bold text-slate-900 truncate">
                {companyName}
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500 truncate">
                {BUILD_INFO.appName}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {/* BLOCO EM DESTAQUE: VERSÃO DO BUILD (foco da solicitação para celulares) */}
        <div className="mt-2 rounded-xl bg-gradient-to-br from-slate-900 to-slate-800 p-4 text-white shadow-sm border border-slate-700/60">
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="text-[11px] uppercase font-semibold tracking-wider text-teal-300 flex items-center gap-1.5">
              <Layers className="h-3.5 w-3.5 text-teal-400" />
              Versão do Build em Execução
            </span>
            <Badge className="bg-amber-400 text-slate-950 hover:bg-amber-300 font-mono text-[10px] px-1.5 py-0 font-bold border-0">
              ATIVO
            </Badge>
          </div>
          <div className="flex items-baseline gap-2 mt-1">
            <span className="text-2xl sm:text-3xl font-extrabold tracking-tight font-mono text-white">
              {BUILD_INFO.buildLabel}
            </span>
          </div>
          <p className="text-[11px] text-slate-300 mt-1 leading-snug">
            Esta é a versão vigente do aplicativo em execução no seu dispositivo.
          </p>
        </div>

        {/* LISTA DE DETALHES TÉCNICOS */}
        <div className="space-y-2.5 my-1 text-xs">
          {/* Data do Build */}
          <div className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 border border-slate-100">
            <div className="flex items-center gap-2 text-slate-600">
              <Calendar className="h-4 w-4 text-slate-400 shrink-0" />
              <span className="font-medium text-slate-700">Data do Build</span>
            </div>
            <span className="font-mono text-slate-800 text-[11px] font-semibold text-right">
              {formatDateTime(BUILD_INFO.buildDate)}
            </span>
          </div>

          {/* Backend em uso */}
          <div className="flex flex-col gap-1 p-2.5 rounded-lg bg-slate-50 border border-slate-100">
            <div className="flex items-center justify-between text-slate-600">
              <span className="flex items-center gap-2 font-medium text-slate-700">
                <Database className="h-4 w-4 text-slate-400 shrink-0" />
                Backend (PocketBase)
              </span>
              <Badge variant="outline" className="text-[10px] px-1.5 py-0 text-slate-600 bg-white">
                API
              </Badge>
            </div>
            <span
              className="font-mono text-[11px] text-slate-700 break-all select-all bg-white px-2 py-1 rounded border border-slate-200"
              title={BUILD_INFO.backendUrl}
            >
              {BUILD_INFO.backendUrl || 'URL Padrão (PocketBase Cloud)'}
            </span>
          </div>

          {/* Dispositivo e Navegador */}
          <div className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 border border-slate-100">
            <div className="flex items-center gap-2 text-slate-600">
              {deviceInfo.isMobile ? (
                <Smartphone className="h-4 w-4 text-slate-400 shrink-0" />
              ) : (
                <Laptop className="h-4 w-4 text-slate-400 shrink-0" />
              )}
              <span className="font-medium text-slate-700">Dispositivo</span>
            </div>
            <div className="text-right">
              <div className="font-medium text-slate-800 text-[11px]">
                {deviceInfo.platformName}
              </div>
              <div className="text-[10px] text-slate-400">{deviceInfo.browserName}</div>
            </div>
          </div>

          {/* Service Worker e Conexão */}
          <div className="grid grid-cols-2 gap-2">
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100 flex flex-col justify-between">
              <span className="text-[11px] text-slate-500 font-medium">Service Worker</span>
              <div className="flex items-center gap-1.5 mt-1">
                <span
                  className={`h-2 w-2 rounded-full ${
                    swStatus === 'active'
                      ? 'bg-emerald-500 ring-2 ring-emerald-200'
                      : swStatus === 'installing'
                        ? 'bg-amber-500'
                        : 'bg-slate-300'
                  }`}
                />
                <span className="text-[11px] font-semibold text-slate-800">
                  {swStatus === 'active'
                    ? 'Ativo (PWA)'
                    : swStatus === 'installing'
                      ? 'Instalando...'
                      : 'Stand-by'}
                </span>
              </div>
            </div>

            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-100 flex flex-col justify-between">
              <span className="text-[11px] text-slate-500 font-medium">Conectividade</span>
              <div className="flex items-center gap-1.5 mt-1">
                {isOnline ? (
                  <>
                    <Wifi className="h-3.5 w-3.5 text-emerald-600" />
                    <span className="text-[11px] font-semibold text-emerald-700">Online</span>
                  </>
                ) : (
                  <>
                    <WifiOff className="h-3.5 w-3.5 text-rose-600" />
                    <span className="text-[11px] font-semibold text-rose-700">Offline</span>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* AÇÕES: COPIAR DETALHES E FORÇAR ATUALIZAÇÃO */}
        <div className="flex flex-col sm:flex-row gap-2 mt-2 pt-2 border-t border-slate-100">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={copyTechnicalDetails}
            className="flex-1 text-xs h-9 text-slate-700 hover:bg-slate-100"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 mr-1.5 text-emerald-600" />
                <span>Copiado!</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 mr-1.5 text-slate-500" />
                <span>Copiar Informações</span>
              </>
            )}
          </Button>

          <Button
            type="button"
            variant="default"
            size="sm"
            onClick={handleForceReload}
            className="flex-1 text-xs h-9 bg-slate-900 hover:bg-slate-800 text-white"
            title="Recarregar o aplicativo para buscar versão mais recente"
          >
            <RefreshCw className="h-3.5 w-3.5 mr-1.5 text-teal-400" />
            <span>Recarregar App</span>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
export default AboutDialog
