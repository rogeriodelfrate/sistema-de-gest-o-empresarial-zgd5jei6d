import React, { useState } from 'react'
import {
  Smartphone,
  Download,
  CheckCircle2,
  Info,
  Laptop,
  Apple,
  ArrowUpRight,
  HelpCircle,
  Sparkles,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { usePwaInstall } from '@/hooks/use-pwa-install'
import { PwaInstallDialog } from './PwaInstallDialog'
import { AboutDialog } from '@/components/AboutDialog'
import { BUILD_INFO } from '@/lib/pwa-register'

export const PwaSettingsCard: React.FC = () => {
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

  const [installing, setInstalling] = useState(false)
  const [aboutOpen, setAboutOpen] = useState(false)

  const handleInstallClick = async () => {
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
      // Abre o diálogo instrucional completo com aba pré-selecionada no navegador atual
      setIsInstructionOpen(true)
    }
  }

  return (
    <>
      <Card className="border-slate-200 shadow-sm overflow-hidden">
        <CardHeader className="pb-3 border-b border-slate-100 bg-gradient-to-r from-slate-900 via-slate-800 to-slate-900 text-white">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-lg bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
                <Smartphone className="h-5 w-5" />
              </div>
              <div>
                <CardTitle className="text-sm font-semibold text-white flex items-center gap-2">
                  Aplicativo Móvel & PWA (Progressive Web App)
                  {isStandalone ? (
                    <Badge className="bg-teal-500/20 text-teal-300 border-teal-500/30 text-[10px] px-2 py-0">
                      Instalado & Ativo
                    </Badge>
                  ) : (
                    <Badge className="bg-amber-500/20 text-amber-300 border-amber-500/30 text-[10px] px-2 py-0">
                      Disponível
                    </Badge>
                  )}
                </CardTitle>
                <CardDescription className="text-xs text-slate-300">
                  Instale o RD Gestão no celular (Android/iOS) ou no desktop sem precisar baixar de
                  lojas.
                </CardDescription>
              </div>
            </div>
          </div>
        </CardHeader>

        <CardContent className="pt-4 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="p-3 rounded-lg border border-slate-200 bg-slate-50 flex flex-col justify-between space-y-2">
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 font-bold text-slate-800">
                  <Smartphone className="h-4 w-4 text-teal-700" />
                  <span>Celulares & Tablets</span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Abra em tela cheia como um app nativo, com ícone próprio na sua tela inicial.
                </p>
              </div>
              <Badge variant="outline" className="w-fit text-[10px] bg-white text-slate-700">
                Android &amp; iOS
              </Badge>
            </div>

            <div className="p-3 rounded-lg border border-slate-200 bg-slate-50 flex flex-col justify-between space-y-2">
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 font-bold text-slate-800">
                  <Laptop className="h-4 w-4 text-teal-700" />
                  <span>Computador / Desktop</span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Instale no Chrome, Edge ou Brave para abrir em janela limpa e dedicada no
                  Windows/Mac.
                </p>
              </div>
              <Badge variant="outline" className="w-fit text-[10px] bg-white text-slate-700">
                Windows &amp; macOS
              </Badge>
            </div>

            <div className="p-3 rounded-lg border border-slate-200 bg-slate-50 flex flex-col justify-between space-y-2">
              <div className="space-y-1">
                <div className="flex items-center gap-1.5 font-bold text-slate-800">
                  <CheckCircle2 className="h-4 w-4 text-teal-700" />
                  <span>Mesmo Endereço & Nuvem</span>
                </div>
                <p className="text-[11px] text-slate-500">
                  Zero download pesado. Todos os dados permanecem sincronizados em tempo real.
                </p>
              </div>
              <Badge
                variant="outline"
                className="w-fit text-[10px] bg-white text-teal-700 font-semibold"
              >
                Sincronização Nuvem
              </Badge>
            </div>
          </div>

          {/* Informações Técnicas & Versão do Build */}
          <div className="flex items-center justify-between p-3 rounded-lg border border-slate-200 bg-slate-50">
            <div className="flex items-center gap-2.5">
              <div className="h-8 w-8 rounded bg-slate-900 text-teal-400 flex items-center justify-center font-mono text-xs font-bold">
                v{BUILD_INFO.version}
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-800">{BUILD_INFO.buildLabel}</p>
                <p className="text-[11px] text-slate-500">
                  Build de produção com cache PWA inteligente.
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setAboutOpen(true)}
              className="text-xs h-8 bg-white border-slate-300 text-slate-700 hover:text-slate-900"
            >
              <Info className="h-3.5 w-3.5 mr-1 text-teal-600" />
              Ver detalhes do build
            </Button>
          </div>

          {/* Bloco de Instalação Permanente: NUNCA some, mesmo sem evento nativo */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-3.5 rounded-lg bg-teal-50/70 border border-teal-200 text-teal-950">
            <div className="flex items-center gap-2.5">
              <Info className="h-5 w-5 text-teal-700 shrink-0" />
              <div className="text-xs">
                {isStandalone ? (
                  <p className="font-semibold text-teal-900">
                    Você já está utilizando o aplicativo em modo instalado!
                  </p>
                ) : (
                  <p className="font-semibold text-teal-900 flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5 text-amber-600 inline" />
                    Instalar aplicativo no seu dispositivo:
                  </p>
                )}
                <p className="text-[11px] text-teal-800">
                  {isStandalone
                    ? 'O sistema conta com cache inteligente do App Shell e sincronia contínua de dados em tempo real.'
                    : `Detectamos que você está usando ${deviceInfo.browserName} no ${deviceInfo.platformName}. Clique para prosseguir com a instalação.`}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
              {isStandalone ? (
                <div className="flex items-center gap-1.5 text-xs text-teal-700 font-semibold bg-white px-3 py-1.5 rounded-md border border-teal-300">
                  <CheckCircle2 className="h-4 w-4 text-teal-600" />
                  App Instalado
                </div>
              ) : (
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
                  <Button
                    size="sm"
                    onClick={handleInstallClick}
                    disabled={installing}
                    className="w-full sm:w-auto bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs h-9 flex items-center justify-center gap-2 shadow-sm"
                  >
                    <Download className="h-4 w-4" />
                    <span>
                      {installing
                        ? 'Instalando...'
                        : canInstall
                          ? 'Instalar aplicativo agora'
                          : 'Instalar agora'}
                    </span>
                  </Button>

                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setIsInstructionOpen(true)}
                    className="w-full sm:w-auto text-xs h-9 bg-white border-slate-300 text-slate-700 hover:text-slate-900 flex items-center justify-center gap-1.5"
                  >
                    <HelpCircle className="h-3.5 w-3.5 text-slate-500" />
                    <span>Instruções por navegador</span>
                  </Button>
                </div>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Modal unificado de instruções passo a passo para todos os navegadores */}
      <PwaInstallDialog
        open={isInstructionOpen}
        onOpenChange={setIsInstructionOpen}
        deviceInfo={deviceInfo}
        onTryNativePrompt={canInstall ? promptInstall : undefined}
        hasNativePrompt={hasNativePrompt}
      />

      {/* Modal Sobre o Sistema */}
      <AboutDialog open={aboutOpen} onOpenChange={setAboutOpen} />
    </>
  )
}
