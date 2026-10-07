import React, { useState } from 'react'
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
  Share,
  PlusSquare,
  Smartphone,
  Laptop,
  CheckCircle2,
  MoreVertical,
  Download,
  ExternalLink,
  Info,
  Layers,
  ArrowRight,
  Monitor,
} from 'lucide-react'
import { DeviceBrowserInfo, detectDeviceAndBrowser } from '@/lib/pwa-device'

interface PwaInstallDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  deviceInfo?: DeviceBrowserInfo
  onTryNativePrompt?: () => void
  hasNativePrompt?: boolean
}

type TabType = 'auto' | 'ios' | 'chrome' | 'edge' | 'android' | 'firefox'

export const PwaInstallDialog: React.FC<PwaInstallDialogProps> = ({
  open,
  onOpenChange,
  deviceInfo = detectDeviceAndBrowser(),
  onTryNativePrompt,
  hasNativePrompt = false,
}) => {
  // Determina aba padrão baseada no dispositivo detectado
  const defaultTab: TabType = (() => {
    if (deviceInfo.isIOS) return 'ios'
    if (deviceInfo.isAndroid) return 'android'
    if (deviceInfo.browser === 'edge') return 'edge'
    if (deviceInfo.browser === 'firefox') return 'firefox'
    return 'chrome'
  })()

  const [activeTab, setActiveTab] = useState<TabType>(defaultTab)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg bg-white border-slate-200 p-0 overflow-hidden text-slate-900 shadow-2xl">
        {/* Header com estilo elegante RD */}
        <div className="bg-gradient-to-r from-[#0F172A] via-[#1E293B] to-[#0F172A] text-white p-5 border-b border-slate-800">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-slate-800 border border-slate-700 p-2 flex items-center justify-center text-amber-400 shrink-0 shadow-sm">
                {deviceInfo.isMobile ? (
                  <Smartphone className="h-5 w-5" />
                ) : (
                  <Laptop className="h-5 w-5" />
                )}
              </div>
              <div>
                <DialogTitle className="text-base font-bold text-white flex items-center gap-2">
                  Como Instalar o RD Gestão
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-300 mt-0.5">
                  Detectado: <strong className="text-amber-400">{deviceInfo.browserName}</strong> em{' '}
                  <strong className="text-teal-300">{deviceInfo.platformName}</strong>
                </DialogDescription>
              </div>
            </div>
          </div>

          {/* Abas de Navegador / Dispositivo */}
          <div className="flex items-center gap-1.5 mt-4 overflow-x-auto pb-1 text-xs">
            <button
              type="button"
              onClick={() => setActiveTab('chrome')}
              className={`px-2.5 py-1 rounded-md font-medium text-xs transition-colors shrink-0 ${
                activeTab === 'chrome'
                  ? 'bg-amber-500 text-slate-950 font-bold'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              Chrome Desktop
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('ios')}
              className={`px-2.5 py-1 rounded-md font-medium text-xs transition-colors shrink-0 ${
                activeTab === 'ios'
                  ? 'bg-amber-500 text-slate-950 font-bold'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              iPhone / iPad (Safari)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('android')}
              className={`px-2.5 py-1 rounded-md font-medium text-xs transition-colors shrink-0 ${
                activeTab === 'android'
                  ? 'bg-amber-500 text-slate-950 font-bold'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              Android
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('edge')}
              className={`px-2.5 py-1 rounded-md font-medium text-xs transition-colors shrink-0 ${
                activeTab === 'edge'
                  ? 'bg-amber-500 text-slate-950 font-bold'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              Microsoft Edge
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('firefox')}
              className={`px-2.5 py-1 rounded-md font-medium text-xs transition-colors shrink-0 ${
                activeTab === 'firefox'
                  ? 'bg-amber-500 text-slate-950 font-bold'
                  : 'text-slate-300 hover:bg-slate-800'
              }`}
            >
              Firefox / Outros
            </button>
          </div>
        </div>

        {/* Conteúdo com scroll */}
        <div className="p-5 max-h-[60vh] overflow-y-auto space-y-4 text-xs">
          {/* Se houver prompt nativo pronto, destaca um botão de 1 clique no topo */}
          {hasNativePrompt && onTryNativePrompt && (
            <div className="p-3 bg-amber-50 border border-amber-300 rounded-lg flex items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="font-bold text-amber-950 text-xs">Instalação direta disponível!</p>
                <p className="text-[11px] text-amber-800">
                  Seu navegador autorizou o prompt imediato de 1 clique.
                </p>
              </div>
              <Button
                size="sm"
                onClick={() => {
                  onTryNativePrompt()
                  onOpenChange(false)
                }}
                className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold h-8 text-xs shrink-0"
              >
                <Download className="h-3.5 w-3.5 mr-1" />
                Instalar agora
              </Button>
            </div>
          )}

          {/* GUIA CHROME DESKTOP */}
          {activeTab === 'chrome' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
                  <Monitor className="h-4 w-4 text-teal-700" /> No Google Chrome (Windows / Mac)
                </span>
                <Badge variant="outline" className="text-[10px] bg-slate-50 text-slate-600">
                  Sem download de arquivos
                </Badge>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-start gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="h-6 w-6 rounded-full bg-teal-100 text-teal-800 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
                    1
                  </div>
                  <div className="space-y-1">
                    <p className="font-semibold text-slate-900">
                      Procure pelo ícone na barra de endereços (URL)
                    </p>
                    <p className="text-slate-600">
                      No canto direito da barra onde fica o endereço do site, procure o ícone de{' '}
                      <strong>computador com seta para baixo</strong> ou{' '}
                      <strong>"Instalar Sistema de Gestão Empresarial — RD"</strong> e clique nele.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="h-6 w-6 rounded-full bg-teal-100 text-teal-800 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
                    2
                  </div>
                  <div className="space-y-1">
                    <p className="font-semibold text-slate-900">
                      Ou acesse pelo menu do Chrome (três pontinhos ⋮)
                    </p>
                    <p className="text-slate-600 flex items-center gap-1 flex-wrap">
                      Clique no menu <MoreVertical className="h-3.5 w-3.5 text-slate-700 inline" />{' '}
                      no canto superior direito do Chrome &rarr; passe o mouse em{' '}
                      <strong>"Transmitir, salvar e compartilhar"</strong> ou diretamente em{' '}
                      <strong>"Instalar Sistema de Gestão Empresarial — RD..."</strong>.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="h-6 w-6 rounded-full bg-teal-100 text-teal-800 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
                    3
                  </div>
                  <div className="space-y-1">
                    <p className="font-semibold text-slate-900">Confirme a instalação</p>
                    <p className="text-slate-600">
                      Clique em <strong>"Instalar"</strong> no diálogo de confirmação. O sistema
                      abrirá em sua própria janela independente, sem barra de navegação, com ícone
                      na sua Área de Trabalho e barra de tarefas.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* GUIA IOS / IPAD (SAFARI) */}
          {activeTab === 'ios' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
                  <Smartphone className="h-4 w-4 text-teal-700" /> No iPhone ou iPad (Safari)
                </span>
                <Badge variant="outline" className="text-[10px] bg-slate-50 text-slate-600">
                  Requer Safari
                </Badge>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-start gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="h-6 w-6 rounded-full bg-teal-100 text-teal-800 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
                    1
                  </div>
                  <div className="space-y-1">
                    <p className="font-semibold text-slate-900">Abra o site no navegador Safari</p>
                    <p className="text-slate-600">
                      A Apple só permite instalação de apps web através do Safari. Toque no botão{' '}
                      <Share className="h-3.5 w-3.5 text-blue-600 inline" />{' '}
                      <strong>Compartilhar</strong> na barra inferior (no iPhone) ou superior (no
                      iPad).
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="h-6 w-6 rounded-full bg-teal-100 text-teal-800 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
                    2
                  </div>
                  <div className="space-y-1">
                    <p className="font-semibold text-slate-900">
                      Selecione "Adicionar à Tela de Início"
                    </p>
                    <p className="text-slate-600 flex items-center gap-1.5 flex-wrap">
                      Role o menu de compartilhamento para baixo e toque em{' '}
                      <span className="font-semibold text-slate-900 inline-flex items-center gap-1">
                        <PlusSquare className="h-3.5 w-3.5 text-slate-700" /> Adicionar à Tela de
                        Início
                      </span>
                      .
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="h-6 w-6 rounded-full bg-teal-100 text-teal-800 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
                    3
                  </div>
                  <div className="space-y-1">
                    <p className="font-semibold text-slate-900">Toque em "Adicionar"</p>
                    <p className="text-slate-600">
                      No canto superior direito da janela de confirmação, toque em{' '}
                      <strong>"Adicionar"</strong>. O ícone oficial do <strong>RD Gestão</strong>{' '}
                      será adicionado à sua tela de início e rodará em tela cheia como um app
                      nativo.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* GUIA ANDROID */}
          {activeTab === 'android' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
                  <Smartphone className="h-4 w-4 text-teal-700" /> No Android (Chrome ou Samsung)
                </span>
                <Badge variant="outline" className="text-[10px] bg-slate-50 text-slate-600">
                  Chrome / Samsung Internet
                </Badge>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-start gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="h-6 w-6 rounded-full bg-teal-100 text-teal-800 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
                    1
                  </div>
                  <div className="space-y-1">
                    <p className="font-semibold text-slate-900">
                      Toque no menu do navegador (três pontinhos ⋮)
                    </p>
                    <p className="text-slate-600">
                      No canto superior direito do Chrome ou inferior do Samsung Internet.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="h-6 w-6 rounded-full bg-teal-100 text-teal-800 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
                    2
                  </div>
                  <div className="space-y-1">
                    <p className="font-semibold text-slate-900">
                      Selecione "Instalar aplicativo" ou "Adicionar à tela inicial"
                    </p>
                    <p className="text-slate-600">
                      O Android fará o download instantâneo do pacote sem passar pela Play Store.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="h-6 w-6 rounded-full bg-teal-100 text-teal-800 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
                    3
                  </div>
                  <div className="space-y-1">
                    <p className="font-semibold text-slate-900">Confirme a instalação</p>
                    <p className="text-slate-600">
                      O ícone do RD Gestão aparecerá na grade de aplicativos do seu celular e
                      funcionará com abertura instantânea.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* GUIA MICROSOFT EDGE */}
          {activeTab === 'edge' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900 text-sm flex items-center gap-1.5">
                  <Laptop className="h-4 w-4 text-teal-700" /> No Microsoft Edge (Windows / Mac)
                </span>
                <Badge variant="outline" className="text-[10px] bg-slate-50 text-slate-600">
                  Suporte nativo Edge
                </Badge>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-start gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="h-6 w-6 rounded-full bg-teal-100 text-teal-800 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
                    1
                  </div>
                  <div className="space-y-1">
                    <p className="font-semibold text-slate-900">Ícone na barra de endereços</p>
                    <p className="text-slate-600">
                      O Edge exibe um ícone com <strong>3 quadrados e um + (App disponível)</strong>{' '}
                      direto na barra de endereços. Clique nele.
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="h-6 w-6 rounded-full bg-teal-100 text-teal-800 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
                    2
                  </div>
                  <div className="space-y-1">
                    <p className="font-semibold text-slate-900">Ou pelo menu (...)</p>
                    <p className="text-slate-600">
                      Clique no menu{' '}
                      <strong>
                        ... &rarr; Aplicativos &rarr; Instalar este site como um aplicativo
                      </strong>
                      .
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3 p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="h-6 w-6 rounded-full bg-teal-100 text-teal-800 flex items-center justify-center font-bold text-xs shrink-0 mt-0.5">
                    3
                  </div>
                  <div className="space-y-1">
                    <p className="font-semibold text-slate-900">Clique em "Instalar"</p>
                    <p className="text-slate-600">
                      Pronto! Você pode fixá-lo na barra de tarefas ou no menu Iniciar do Windows.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* GUIA FIREFOX / OUTROS */}
          {activeTab === 'firefox' && (
            <div className="space-y-3">
              <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-blue-900 space-y-1.5">
                <p className="font-bold text-xs flex items-center gap-1.5">
                  <Info className="h-4 w-4 text-blue-700" /> Sobre o Mozilla Firefox no Computador
                </p>
                <p className="text-[11px] text-blue-800 leading-relaxed">
                  O Firefox Desktop não oferece suporte para instalação nativa de PWAs como janela
                  independente. Para ter a melhor experiência de aplicativo dedicado no Windows ou
                  Mac, recomendamos abrir o sistema através do <strong>Google Chrome</strong> ou{' '}
                  <strong>Microsoft Edge</strong>.
                </p>
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2">
                <p className="font-semibold text-slate-900">Como criar um atalho no Firefox:</p>
                <ol className="list-decimal list-inside text-slate-600 space-y-1.5 pl-1">
                  <li>
                    Pressione{' '}
                    <kbd className="px-1.5 py-0.5 bg-white border border-slate-300 rounded text-[10px] font-mono">
                      Ctrl + D
                    </kbd>{' '}
                    (ou{' '}
                    <kbd className="px-1.5 py-0.5 bg-white border border-slate-300 rounded text-[10px] font-mono">
                      Cmd + D
                    </kbd>{' '}
                    no Mac) para adicionar aos seus Favoritos.
                  </li>
                  <li>
                    Ou arraste o cadeado ao lado do endereço do site diretamente para a sua Área de
                    Trabalho para criar um atalho rápido.
                  </li>
                </ol>
              </div>
            </div>
          )}

          {/* Vantagens resumo */}
          <div className="p-2.5 rounded-lg bg-teal-50/80 border border-teal-200 text-teal-950 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-teal-700 shrink-0" />
            <span className="text-[11px]">
              O aplicativo sincroniza dados em tempo real na nuvem e não ocupa espaço de
              armazenamento como apps de loja.
            </span>
          </div>
        </div>

        {/* Footer */}
        <div className="p-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
          <span className="text-[11px] text-slate-500">
            PWA Oficial · RD Engenharia &amp; Segurança
          </span>
          <Button
            size="sm"
            onClick={() => onOpenChange(false)}
            className="bg-slate-900 hover:bg-slate-800 text-white text-xs h-8 px-4"
          >
            Entendido
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
