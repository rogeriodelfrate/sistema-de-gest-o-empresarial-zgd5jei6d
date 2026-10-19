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
  Volume2,
  Sparkles,
  ShieldCheck,
  ExternalLink,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  BUILD_INFO,
  forceAppUpdate,
  fetchRemoteVersion,
  compareSemver,
  type RemoteVersionInfo,
} from '@/lib/pwa-register'
import { detectDeviceAndBrowser } from '@/lib/pwa-device'
import { formatDateTime } from '@/lib/formatters'
import { rdLogoUrl } from '@/assets/logo'
import { resolveCompanyLogoUrl, handleCompanyLogoError } from '@/lib/companyLogo'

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
  const [isUpdating, setIsUpdating] = useState(false)
  const [swStatus, setSwStatus] = useState<'checking' | 'active' | 'installing' | 'unsupported'>(
    'checking',
  )
  const [serverVersionInfo, setServerVersionInfo] = useState<RemoteVersionInfo | null>(null)
  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  )

  const deviceInfo = detectDeviceAndBrowser()

  useEffect(() => {
    if (!open) return

    // Buscar versão do servidor para log e conferência
    fetchRemoteVersion()
      .then((info) => {
        if (info) {
          setServerVersionInfo(info)
          console.log('[AboutDialog] Versão do servidor /version.json:', info)
        }
      })
      .catch(() => {})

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
      `Versão em execução: ${BUILD_INFO.buildLabel}`,
      `Versão no servidor: ${serverVersionInfo?.version ? `v${serverVersionInfo.version}` : 'Consultando...'}`,
      `Build: ${BUILD_INFO.version}`,
      `Data do Build: ${formatDateTime(BUILD_INFO.buildDate)}`,
      `Backend: ${BUILD_INFO.backendUrl}`,
      `Dispositivo: ${deviceInfo.platformName} (${deviceInfo.browserName})`,
      `Service Worker: ${swStatus}`,
      `Online: ${isOnline ? 'Sim' : 'Não'}`,
      `Timestamp do servidor: ${serverVersionInfo?.buildTime || 'n/a'}`,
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

  const handleForceReload = async () => {
    if (isUpdating) return
    setIsUpdating(true)
    try {
      // 1. Busca version.json e index.html (no-store) direto da rede antes da limpeza para log e exibição
      try {
        const remoteVer = await fetchRemoteVersion()
        if (remoteVer) {
          setServerVersionInfo(remoteVer)
          console.log('[AboutDialog] Versão do servidor antes de recarregar:', remoteVer)
        }
      } catch (err) {
        console.warn('[AboutDialog] Falha não impeditiva ao consultar versão remota:', err)
      }

      // 2. Executa a rotina completa de atualização:
      // (a) registration.update()
      // (b) SKIP_WAITING no waiting worker
      // (c) limpar todos os caches (caches.delete)
      // (d) aguardar controllerchange ou timeout e window.location.replace com cache-busting
      await forceAppUpdate()
    } catch (e) {
      console.warn('[AboutDialog] Erro durante forceAppUpdate:', e)
      const sep = window.location.search ? '&' : '?'
      window.location.replace(
        window.location.pathname +
          window.location.search +
          sep +
          '_upd=' +
          Date.now() +
          window.location.hash,
      )
    } finally {
      // Garantir que o botão nunca fique desabilitado indefinidamente caso o reload demore
      setTimeout(() => {
        setIsUpdating(false)
      }, 6000)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md p-5 sm:p-6 w-[94vw] sm:w-full rounded-2xl border-slate-200">
        <DialogHeader className="text-left space-y-2">
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 rounded-xl bg-slate-900 p-1.5 flex items-center justify-center shrink-0 shadow-sm border border-slate-700 overflow-hidden">
              <img
                src={resolveCompanyLogoUrl(companyLogo)}
                alt="Logo do Sistema"
                className="max-h-full max-w-full object-contain"
                onError={handleCompanyLogoError}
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
            {serverVersionInfo?.version &&
              compareSemver(serverVersionInfo.version, BUILD_INFO.version) > 0 && (
                <Badge className="bg-rose-500 text-white font-mono text-[10px] px-1.5 py-0 font-bold border-0 animate-pulse">
                  v{serverVersionInfo.version} disponível
                </Badge>
              )}
          </div>
          <p className="text-[11px] text-slate-300 mt-1 leading-snug">
            Esta é a versão do aplicativo em execução no seu dispositivo.
            {serverVersionInfo?.version && (
              <span className="block text-[10px] text-slate-400 mt-0.5">
                Servidor:{' '}
                <strong className="text-slate-200 font-mono">v{serverVersionInfo.version}</strong>
                {serverVersionInfo.source ? ` [${serverVersionInfo.source}]` : ''}
                {serverVersionInfo.buildTime
                  ? ` (${formatDateTime(serverVersionInfo.buildTime)})`
                  : ''}
                {compareSemver(serverVersionInfo.version, BUILD_INFO.version) < 0 && (
                  <span className="text-amber-300 ml-1">
                    (servidor reporta versão anterior com cache em transição)
                  </span>
                )}
              </span>
            )}
          </p>
        </div>

        {/* NOVIDADE v0.0.89/v0.0.90/v0.0.91: ATALHO PARA CONCLUSÕES & ÁUDIO */}
        <div className="rounded-xl bg-teal-50 border border-teal-200/80 p-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="p-1.5 rounded-lg bg-teal-600 text-white shrink-0">
              <Volume2 className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <div className="text-xs font-bold text-teal-950 flex items-center gap-1.5">
                <span>Conclusões &amp; Áudio</span>
                <span className="text-[9px] font-mono bg-teal-200/70 text-teal-900 px-1 py-0.2 rounded font-semibold">
                  Novo
                </span>
              </div>
              <p className="text-[11px] text-teal-800 truncate">
                Ouça em voz alta as conclusões finais de todas as entregas.
              </p>
            </div>
          </div>
          <Link
            to="/conclusoes-audio"
            onClick={() => onOpenChange(false)}
            className="shrink-0 text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white shadow-2xs transition-colors"
          >
            Ouvir
          </Link>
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

          {/* Termo e Política de Privacidade LGPD */}
          <div className="flex items-center justify-between p-2.5 rounded-lg bg-blue-50/60 border border-blue-100">
            <div className="flex items-center gap-2 text-slate-700">
              <ShieldCheck className="h-4 w-4 text-blue-600 shrink-0" />
              <span className="font-medium text-slate-800">Conformidade LGPD</span>
            </div>
            <a
              href="/lgpd"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11px] font-semibold text-blue-700 hover:text-blue-900 hover:underline flex items-center gap-1"
            >
              <span>Política de Privacidade</span>
              <ExternalLink className="h-3 w-3" />
            </a>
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
            disabled={isUpdating}
            onClick={handleForceReload}
            className="flex-1 text-xs h-9 bg-teal-600 hover:bg-teal-700 text-white font-medium shadow-xs active:scale-[0.98] transition-transform"
            title="Forçar busca da versão mais recente e limpar todos os caches obsoletos"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 mr-1.5 ${isUpdating ? 'animate-spin' : 'text-teal-200'}`}
            />
            <span>{isUpdating ? 'Atualizando...' : 'Recarregar / Atualizar'}</span>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
export default AboutDialog
