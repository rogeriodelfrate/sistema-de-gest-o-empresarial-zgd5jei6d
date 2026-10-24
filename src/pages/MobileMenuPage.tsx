import React, { useState, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard,
  Users,
  Package,
  FileText,
  Wrench,
  Boxes,
  DollarSign,
  Receipt,
  Settings,
  LogOut,
  Building2,
  ChevronRight,
  Truck,
  Car,
  TableProperties,
  QrCode,
  FileUp,
  Tags,
  PieChart,
  Volume2,
  ShieldCheck,
  Sparkles,
  Briefcase,
  Wallet,
  Clock,
  Download,
  Info,
} from 'lucide-react'
import { rdLogoUrl } from '@/assets/logo'
import { resolveCompanyLogoUrl, handleCompanyLogoError } from '@/lib/companyLogo'
import { useAuth } from '@/contexts/AuthContext'
import pb from '@/lib/pocketbase/client'
import { CompanySettingsModel, CompanyTipoOperacao } from '@/types/erp'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { RefreshCw } from 'lucide-react'
import { AboutDialog } from '@/components/AboutDialog'
import { PwaInstallDialog } from '@/components/pwa/PwaInstallDialog'
import { usePwaInstall } from '@/hooks/use-pwa-install'
import { BUILD_INFO, forceAppUpdate } from '@/lib/pwa-register'

interface NavItem {
  label: string
  path: string
  icon: React.ElementType
  module: string
  highlight?: boolean
  badge?: string
}

const baseNavItems: NavItem[] = [
  { label: 'Dashboard', path: '/dashboard', icon: LayoutDashboard, module: 'dashboard' },
  { label: 'Clientes', path: '/clientes', icon: Users, module: 'clientes' },
  { label: 'Produtos & Serviços', path: '/produtos-servicos', icon: Package, module: 'produtos' },
  { label: 'Grupos & Subgrupos', path: '/produtos-grupos', icon: Tags, module: 'grupos' },
  {
    label: 'Ambientes / Sistemas',
    path: '/ambientes-sistemas',
    icon: Building2,
    module: 'ambientes_sistemas',
  },
  {
    label: 'Propostas & Contratos',
    path: '/propostas-contratos',
    icon: FileText,
    module: 'propostas_contratos',
  },
  { label: 'Ordens de Serviço', path: '/ordens-servico', icon: Wrench, module: 'ordens_servico' },
  { label: 'Números de Série', path: '/numeros-serie', icon: QrCode, module: 'estoque' },
  { label: 'Estoque Central', path: '/estoque', icon: Boxes, module: 'estoque' },
  { label: 'Fornecedores', path: '/fornecedores', icon: Truck, module: 'fornecedores' },
  { label: 'Tabelas de Preço', path: '/tabelas-preco', icon: TableProperties, module: 'produtos' },
  { label: 'Veículos / Frota', path: '/frota', icon: Car, module: 'frota' },
  {
    label: 'Área de Colaboradores',
    path: '/funcionarios',
    icon: Users,
    module: 'funcionarios',
  },
  {
    label: 'DP / RH',
    path: '/dp-rh',
    icon: Briefcase,
    module: 'dprh',
  },
  {
    label: 'Ponto & Jornada',
    path: '/ponto-jornada',
    icon: Clock,
    module: 'ponto_jornada',
  },
  { label: 'Financeiro', path: '/financeiro', icon: DollarSign, module: 'financeiro' },
  {
    label: 'Carteiras & Contas',
    path: '/financeiro/carteiras',
    icon: Wallet,
    module: 'financeiro',
  },
  {
    label: 'Projetos & Obras',
    path: '/financeiro/projetos',
    icon: Building2,
    module: 'financeiro',
  },
  { label: 'Centros de Custo', path: '/centros-custo', icon: PieChart, module: 'financeiro' },
  { label: 'Fiscal (Emissão)', path: '/fiscal', icon: Receipt, module: 'fiscal' },
  {
    label: 'Notas Recebidas (DF-e)',
    path: '/notas-recebidas',
    icon: ShieldCheck,
    module: 'fiscal',
    highlight: true,
    badge: 'DF-e',
  },
  { label: 'Notas de Compra (XML)', path: '/notas-compra', icon: FileUp, module: 'fiscal' },
  {
    label: 'LGPD & Privacidade',
    path: '/lgpd-gestao',
    icon: ShieldCheck,
    module: 'configuracoes',
  },
  { label: 'Configurações', path: '/configuracoes', icon: Settings, module: 'configuracoes' },
]

/**
 * MobileMenuPage:
 * Tela inicial do sistema no celular (< 1024px).
 * Em vez de um overlay de meia tela, o usuário tem a tela inicial inteira
 * com barra superior contendo o logo oficial da empresa + "RD Gestão",
 * seguida por botões largos de altura confortável (mínimo 56px) em coluna única.
 */
export default function MobileMenuPage() {
  const {
    user,
    role,
    nivelAcesso,
    isAdmin,
    logout,
    hasPermission,
    isContratado,
    isTecnicoContratado,
    getFirstAllowedPath,
  } = useAuth()
  const navigate = useNavigate()

  const [companyLogo, setCompanyLogo] = useState<string>(rdLogoUrl)
  const [companyName, setCompanyName] = useState<string>('RD ENGENHARIA')
  const [tipoOperacao, setTipoOperacao] = useState<CompanyTipoOperacao>('Ambos')
  const [aboutOpen, setAboutOpen] = useState(false)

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

  // Se o usuário acessar em desktop (>= 1024px), redireciona direto para o primeiro módulo permitido
  useEffect(() => {
    const handleResize = () => {
      if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
        navigate(getFirstAllowedPath(), { replace: true })
      }
    }
    handleResize()
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [navigate, getFirstAllowedPath])

  // Buscar logotipo oficial e configurações
  useEffect(() => {
    const fetchCompanyData = async () => {
      try {
        const res = await pb.collection('company_settings').getFullList<CompanySettingsModel>({
          filter: 'singleton_key = "only"',
        })
        if (res.length > 0) {
          setCompanyLogo(resolveCompanyLogoUrl(res[0].logo_url))
          if (res[0].nome && res[0].nome.trim()) {
            setCompanyName(res[0].nome.trim())
          }
          if (res[0].tipo_operacao) {
            setTipoOperacao(res[0].tipo_operacao)
          }
        }
      } catch (err) {
        // fallback para rdLogoUrl
      }
    }
    fetchCompanyData()
  }, [])

  const isContratadoPerfil = (isContratado || isTecnicoContratado) && !isAdmin
  const userInitials = (user?.name || user?.email || 'U').slice(0, 2).toUpperCase()

  // Filtragem e ordenação padrão acordada:
  // Dashboard fixo no topo, Configurações fixo na base, demais em ordem alfabética pt-BR
  const visibleNavItems = (() => {
    const filtered = baseNavItems
      .filter((item) => {
        if (isContratadoPerfil) {
          return item.module === 'ordens_servico'
        }
        if (item.module === 'frota') {
          if (!hasPermission('frota', 'consultar')) return false
        }
        return true
      })
      .map((item) => {
        if (item.path === '/produtos-servicos') {
          if (tipoOperacao === 'Serviços') {
            return { ...item, label: 'Serviços', icon: Wrench }
          }
          if (tipoOperacao === 'Produtos') {
            return { ...item, label: 'Produtos', icon: Package }
          }
        }
        return item
      })

    const dashboardItem = filtered.find((i) => i.path === '/dashboard')
    const configItem = filtered.find((i) => i.path === '/configuracoes')
    const middleItems = filtered
      .filter((i) => i.path !== '/dashboard' && i.path !== '/configuracoes')
      .sort((a, b) => a.label.localeCompare(b.label, 'pt-BR', { sensitivity: 'base' }))

    const result: NavItem[] = []
    if (dashboardItem) result.push(dashboardItem)
    result.push(...middleItems)
    if (configItem) result.push(configItem)
    return result
  })()

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 flex flex-col selection:bg-teal-500 selection:text-white">
      {/* Topbar com logo oficial em miniatura à esquerda + nome do sistema "RD Gestão" */}
      <header className="sticky top-0 z-30 flex h-16 w-full items-center justify-between border-b border-slate-800 bg-[#0F172A]/95 px-4 backdrop-blur shadow-md">
        <div className="flex items-center gap-3">
          {/* Logo oficial da empresa em miniatura */}
          <div className="h-9 w-9 rounded-xl bg-white p-1 border border-slate-700 shadow-sm flex items-center justify-center shrink-0 overflow-hidden">
            <img
              src={companyLogo}
              alt="RD Gestão"
              className="max-h-full max-w-full object-contain"
              onError={handleCompanyLogoError}
            />
          </div>

          <div className="flex flex-col">
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-black tracking-tight text-white leading-tight">
                RD Gestão
              </span>
              <span className="text-xs text-slate-500">|</span>
              <span className="text-xs font-semibold text-teal-400">Menu Principal</span>
            </div>
            <span className="text-[10px] text-slate-400 font-medium truncate max-w-[200px]">
              {companyName}
            </span>
          </div>
        </div>

        {/* Botão Sobre discreto no topo */}
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setAboutOpen(true)}
            className="h-8 px-2.5 text-xs text-slate-300 hover:text-white hover:bg-slate-800 border border-slate-700/60 bg-slate-800/40 flex items-center gap-1.5 shrink-0"
            title="Sobre o Sistema e Versão do Build"
          >
            <Info className="h-3.5 w-3.5 text-teal-400" />
            <span className="font-mono text-[10px] text-teal-300">v{BUILD_INFO.version}</span>
          </Button>

          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={logout}
            className="text-slate-400 hover:text-rose-400 hover:bg-slate-800 h-8 w-8 shrink-0"
            title="Sair do sistema"
          >
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </header>

      {/* Instrução / Dica ergonômica discreta */}
      <div className="bg-slate-800/50 border-b border-slate-800/80 px-4 py-2.5 flex items-center justify-between">
        <span className="text-xs text-slate-300 font-medium flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-teal-400 animate-pulse" />
          Selecione o módulo para onde deseja ir:
        </span>
        <span className="text-[11px] font-mono text-slate-400">
          {visibleNavItems.length} opções
        </span>
      </div>

      {/* Conteúdo Principal: Botões Largos de Altura Confortável (Mín. 56px) em Coluna Única */}
      <main className="flex-1 p-4 pb-12 max-w-xl mx-auto w-full space-y-2.5">
        {visibleNavItems.map((item) => {
          const Icon = item.icon
          const isDashboard = item.path === '/dashboard'
          const isConfig = item.path === '/configuracoes'
          const isHighlight = item.highlight

          return (
            <Link
              key={item.path}
              to={item.path}
              className={`w-full min-h-[58px] px-4 py-3.5 rounded-xl border flex items-center justify-between gap-3 text-left transition-all duration-150 active:scale-[0.99] shadow-sm ${
                isDashboard
                  ? 'bg-gradient-to-r from-teal-950/80 via-slate-800 to-slate-900 border-teal-500/50 text-white hover:border-teal-400'
                  : isConfig
                    ? 'bg-slate-800/90 border-slate-700 text-slate-200 hover:border-slate-600 hover:text-white'
                    : isHighlight
                      ? 'bg-sky-950/40 border-sky-500/30 text-sky-200 hover:border-sky-400'
                      : 'bg-slate-800/70 border-slate-700/70 text-slate-200 hover:bg-slate-800 hover:border-slate-600 hover:text-white'
              }`}
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div
                  className={`h-11 w-11 rounded-lg flex items-center justify-center shrink-0 border ${
                    isDashboard
                      ? 'bg-teal-500/20 border-teal-400/40 text-teal-300'
                      : isConfig
                        ? 'bg-slate-700/60 border-slate-600 text-slate-300'
                        : isHighlight
                          ? 'bg-sky-500/20 border-sky-400/40 text-sky-300'
                          : 'bg-slate-700/40 border-slate-700 text-teal-400'
                  }`}
                >
                  <Icon className="h-5 w-5 shrink-0" />
                </div>
                <div className="flex flex-col min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-white tracking-tight truncate">
                      {item.label}
                    </span>
                    {item.badge && (
                      <span className="text-[10px] bg-sky-500/20 text-sky-300 px-1.5 py-0.5 rounded font-mono font-semibold border border-sky-500/30">
                        {item.badge}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-400 font-medium truncate">
                    {isDashboard
                      ? 'Visão consolidada da empresa'
                      : isConfig
                        ? 'Parâmetros, combinados e equipe'
                        : item.module}
                  </span>
                </div>
              </div>

              <ChevronRight className="h-5 w-5 text-slate-500 shrink-0" />
            </Link>
          )
        })}

        {/* Ações Especiais / Rodapé do Menu */}
        <div className="pt-3 space-y-2.5">
          {/* Assistente IA */}
          {!isContratadoPerfil && (
            <Link
              to="/assistente"
              className="w-full min-h-[56px] px-4 py-3 rounded-xl border border-teal-500/40 bg-gradient-to-r from-teal-950/60 to-slate-800 text-white flex items-center justify-between gap-3 shadow-sm hover:border-teal-400 transition-all active:scale-[0.99]"
            >
              <div className="flex items-center gap-3.5">
                <div className="h-10 w-10 rounded-lg bg-teal-500/20 border border-teal-400/40 text-teal-300 flex items-center justify-center shrink-0">
                  <Sparkles className="h-5 w-5" />
                </div>
                <div className="flex flex-col">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-teal-200">Assistente IA</span>
                    <Badge
                      variant="outline"
                      className="text-[10px] px-1.5 py-0 border-teal-400 text-teal-300 bg-teal-950/50"
                    >
                      Agente
                    </Badge>
                  </div>
                  <span className="text-[11px] text-slate-400">
                    Comandos rápidos de propostas, OS e relatórios
                  </span>
                </div>
              </div>
              <ChevronRight className="h-5 w-5 text-teal-400 shrink-0" />
            </Link>
          )}

          {/* Conclusões & Áudio */}
          {!isContratadoPerfil && (
            <Link
              to="/conclusoes-audio"
              className="w-full min-h-[56px] px-4 py-3 rounded-xl border border-amber-500/30 bg-slate-800/80 text-white flex items-center justify-between gap-3 shadow-sm hover:border-amber-400 transition-all active:scale-[0.99]"
            >
              <div className="flex items-center gap-3.5">
                <div className="h-10 w-10 rounded-lg bg-amber-500/20 border border-amber-400/30 text-amber-400 flex items-center justify-center shrink-0">
                  <Volume2 className="h-5 w-5" />
                </div>
                <div className="flex flex-col">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-amber-200">Conclusões &amp; Áudio</span>
                    <Badge
                      variant="outline"
                      className="text-[10px] px-1.5 py-0 border-amber-400 text-amber-300 bg-amber-950/50"
                    >
                      Áudio
                    </Badge>
                  </div>
                  <span className="text-[11px] text-slate-400">
                    Ouvir resumos falados das entregas do sistema
                  </span>
                </div>
              </div>
              <ChevronRight className="h-5 w-5 text-amber-400 shrink-0" />
            </Link>
          )}

          {/* Atalho para Instalar App (PWA) */}
          {!isStandalone && !isInstalled && (
            <button
              type="button"
              onClick={() => {
                if (canInstall) {
                  promptInstall().catch(() => setIsInstructionOpen(true))
                } else {
                  setIsInstructionOpen(true)
                }
              }}
              className="w-full min-h-[56px] px-4 py-3 rounded-xl border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 flex items-center justify-between gap-3 shadow-sm transition-all text-left active:scale-[0.99]"
            >
              <div className="flex items-center gap-3.5">
                <div className="h-10 w-10 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-400 flex items-center justify-center shrink-0">
                  <Download className="h-5 w-5" />
                </div>
                <div className="flex flex-col">
                  <span className="text-sm font-bold text-amber-200">
                    Instalar aplicativo no celular
                  </span>
                  <span className="text-[11px] text-amber-400/80">
                    Acesso direto pela tela de início (PWA)
                  </span>
                </div>
              </div>
              <span className="text-[10px] bg-amber-400/20 text-amber-300 px-2 py-1 rounded font-mono font-bold">
                PWA
              </span>
            </button>
          )}

          {/* Botão Sobre o Sistema */}
          <button
            type="button"
            onClick={() => setAboutOpen(true)}
            className="w-full min-h-[56px] px-4 py-3 rounded-xl border border-slate-700 bg-slate-800/50 hover:bg-slate-800 text-slate-200 flex items-center justify-between gap-3 shadow-sm transition-all text-left active:scale-[0.99]"
          >
            <div className="flex items-center gap-3.5">
              <div className="h-10 w-10 rounded-lg bg-slate-700/50 border border-slate-600 text-teal-400 flex items-center justify-center shrink-0">
                <Info className="h-5 w-5" />
              </div>
              <div className="flex flex-col">
                <span className="text-sm font-bold text-white">Sobre o Sistema</span>
                <span className="text-[11px] text-slate-400">
                  Informações técnicas e versão do build
                </span>
              </div>
            </div>
            <span className="text-[10px] bg-slate-900 text-teal-300 px-2 py-1 rounded font-mono border border-teal-500/30">
              v{BUILD_INFO.version}
            </span>
          </button>

          {/* Botão Forçar atualização do sistema (Caminho de escape manual definitivo) */}
          <button
            type="button"
            onClick={() => forceAppUpdate()}
            className="w-full min-h-[56px] px-4 py-3 rounded-xl border border-slate-700 bg-slate-800/50 hover:bg-slate-800 text-slate-200 flex items-center justify-between gap-3 shadow-sm transition-all text-left active:scale-[0.99]"
          >
            <div className="flex items-center gap-3.5">
              <div className="h-10 w-10 rounded-lg bg-slate-700/50 border border-slate-600 text-teal-400 flex items-center justify-center shrink-0">
                <RefreshCw className="h-5 w-5" />
              </div>
              <div className="flex flex-col">
                <span className="text-sm font-bold text-white">Forçar atualização do sistema</span>
                <span className="text-[11px] text-slate-400">
                  Limpa caches e busca a versão mais recente do servidor
                </span>
              </div>
            </div>
            <span className="text-[10px] bg-slate-900 text-teal-300 px-2 py-1 rounded font-mono border border-teal-500/30">
              Escape
            </span>
          </button>
        </div>

        {/* Perfil do Usuário e Logout */}
        <div className="pt-4 border-t border-slate-800">
          <div className="p-3.5 rounded-xl bg-slate-800/70 border border-slate-700/80 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 overflow-hidden">
              <Avatar className="h-10 w-10 border border-teal-500/40 bg-teal-950 shrink-0">
                <AvatarFallback className="bg-teal-800 text-teal-100 text-xs font-semibold">
                  {userInitials}
                </AvatarFallback>
              </Avatar>
              <div className="flex flex-col overflow-hidden">
                <span className="text-xs font-bold text-white truncate max-w-[170px]">
                  {user?.name || user?.email}
                </span>
                <span className="text-[11px] text-teal-400 font-medium">{nivelAcesso || role}</span>
              </div>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={logout}
              className="h-9 px-3 text-xs border-rose-500/30 text-rose-300 bg-rose-500/10 hover:bg-rose-500/20 hover:text-white shrink-0 gap-1.5"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sair</span>
            </Button>
          </div>
        </div>
      </main>

      {/* Modais Globais */}
      <AboutDialog
        open={aboutOpen}
        onOpenChange={setAboutOpen}
        companyLogo={companyLogo}
        companyName={companyName}
      />

      <PwaInstallDialog
        open={isInstructionOpen}
        onOpenChange={setIsInstructionOpen}
        deviceInfo={deviceInfo}
        onTryNativePrompt={canInstall ? promptInstall : undefined}
        hasNativePrompt={hasNativePrompt}
      />
    </div>
  )
}
