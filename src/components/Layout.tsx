import React, { useState, useEffect, useRef } from 'react'
import { Link, useLocation, useNavigate, Outlet } from 'react-router-dom'
import {
  LayoutDashboard,
  Users,
  Package,
  FileSpreadsheet,
  FileText,
  Wrench,
  Boxes,
  DollarSign,
  Receipt,
  Settings,
  LogOut,
  Menu,
  X,
  Search,
  Building2,
  ChevronRight,
  UserCheck,
  Truck,
  Car,
  TableProperties,
  QrCode,
  FileUp,
  Tags,
  PieChart,
  ShieldCheck,
  Sparkles,
  Briefcase,
  Wallet,
  Building,
  Calculator,
  Scale,
  Mail,
  Smartphone,
  ChevronDown,
  FileCheck2,
  Inbox,
  Globe,
} from 'lucide-react'
import { rdLogoUrl } from '@/assets/logo'
import { resolveCompanyLogoUrl, handleCompanyLogoError } from '@/lib/companyLogo'
import { useAuth } from '@/contexts/AuthContext'
import pb from '@/lib/pocketbase/client'
import { CompanySettingsModel, CompanyTipoOperacao } from '@/types/erp'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { PwaInstallBanner } from '@/components/pwa/PwaInstallBanner'
import { PwaUpdateNotificationBanner } from '@/components/pwa/PwaUpdateNotificationBanner'
import { usePwaInstall } from '@/hooks/use-pwa-install'
import { PwaInstallDialog } from '@/components/pwa/PwaInstallDialog'
import { AboutDialog } from '@/components/AboutDialog'
import { BUILD_INFO } from '@/lib/pwa-register'
import { NotificationBellPopover } from '@/components/notifications/NotificationBellPopover'
import { Download, Info, Clock } from 'lucide-react'

interface NavItem {
  label: string
  path: string
  icon: React.ElementType
  module: string
  children?: NavItem[]
}

const navItems: NavItem[] = [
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
  { label: 'Fiscal', path: '/fiscal', icon: Receipt, module: 'fiscal' },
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
    label: 'Contabilidade',
    path: '/contabilidade',
    icon: FileSpreadsheet,
    module: 'financeiro',
  },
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

  { label: 'Notas de Compra (XML)', path: '/notas-compra', icon: FileUp, module: 'fiscal' },
  {
    label: 'Configurações',
    path: '/configuracoes',
    icon: Settings,
    module: 'configuracoes',
    // Sub-menu (mesmo padrão dos blocos Administrativo/Comercial do menu mobile):
    // cada botão que ficava no topo da página Configurações vira um item clicável.
    children: [
      { label: 'Empresa', path: '/configuracoes', icon: Building, module: 'configuracoes' },
      {
        label: 'Precificação',
        path: '/configuracoes?tab=precificacao',
        icon: Calculator,
        module: 'configuracoes',
      },
      {
        label: 'Combinados & Regras',
        path: '/configuracoes?tab=combinados',
        icon: Scale,
        module: 'configuracoes',
      },
      {
        label: 'Usuários & Permissões',
        path: '/configuracoes?tab=usuarios',
        icon: Users,
        module: 'configuracoes',
      },
      {
        label: 'Parâmetros Fiscais',
        path: '/configuracoes?tab=fiscal',
        icon: Receipt,
        module: 'configuracoes',
      },
      {
        label: 'E-mail (SMTP)',
        path: '/configuracoes?tab=smtp',
        icon: Mail,
        module: 'configuracoes',
      },
      {
        label: 'App Celular & PWA',
        path: '/configuracoes?tab=app-pwa',
        icon: Smartphone,
        module: 'configuracoes',
      },
      {
        // LGPD & Privacidade: os antigos botões soltos da tela de gestão LGPD viram
        // submenus — um item por tópico, todos apontando para as rotas existentes.
        label: 'Política de Privacidade',
        path: '/configuracoes/lgpd',
        icon: FileText,
        module: 'configuracoes',
      },
      {
        label: 'Termos de Responsabilidade',
        path: '/lgpd-gestao?tab=termos',
        icon: FileCheck2,
        module: 'configuracoes',
      },
      {
        label: 'Canal do Titular & Pedidos',
        path: '/lgpd-gestao?tab=titulares',
        icon: Inbox,
        module: 'configuracoes',
      },
      {
        label: 'Canal Público',
        path: '/lgpd',
        icon: Globe,
        module: 'configuracoes',
      },
    ],
  },
]

// Ativação de item de sub-menu: compara pathname + parâmetro ?tab= (ex.: /configuracoes?tab=usuarios)
const isNavItemActive = (path: string, location: { pathname: string; search: string }) => {
  const [pathname, query] = path.split('?')
  if (location.pathname !== pathname) return false
  if (!query) return !location.search.includes('tab=')
  if (query.startsWith('tab=')) {
    return new URLSearchParams(location.search).get('tab') === query.slice(4)
  }
  return location.search.includes(query)
}

export default function Layout() {
  const {
    user,
    role,
    nivelAcesso,
    isAdmin,
    logout,
    hasPermission,
    isContratado,
    isTecnicoContratado,
  } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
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

  const [companyLogo, setCompanyLogo] = useState<string>(rdLogoUrl)
  const [companyName, setCompanyName] = useState<string>('RD ENGENHARIA')
  const [tipoOperacao, setTipoOperacao] = useState<CompanyTipoOperacao>('Ambos')
  const isFirstPathEffect = useRef(true)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<{
    customers: { id: string; nome_razao: string; documento: string }[]
    products: { id: string; nome: string; codigo: string; tipo: string }[]
  }>({ customers: [], products: [] })
  const [isSearching, setIsSearching] = useState(false)
  const [showSearchDropdown, setShowSearchDropdown] = useState(false)
  const [aboutOpen, setAboutOpen] = useState(false)
  const searchRef = useRef<HTMLDivElement>(null)
  // Sub-menus expansíveis da barra lateral (padrão Administrativo/Comercial)
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({})

  // Carregar dados de logo da empresa
  useEffect(() => {
    const fetchCompanyLogo = async () => {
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
        // fallback para asset padrão oficial já carregado
      }
    }
    fetchCompanyLogo()
  }, [])

  // Fechar gaveta móvel ao navegar (preserva gaveta aberta na montagem inicial no mobile)
  useEffect(() => {
    if (isFirstPathEffect.current) {
      isFirstPathEffect.current = false
      return
    }
    setMobileOpen(false)
  }, [location.pathname])

  // Busca global (Clientes e Produtos)
  useEffect(() => {
    if (!searchQuery.trim() || searchQuery.length < 2) {
      setSearchResults({ customers: [], products: [] })
      setShowSearchDropdown(false)
      return
    }

    const timer = setTimeout(async () => {
      setIsSearching(true)
      try {
        const [custRes, prodRes] = await Promise.all([
          pb.collection('customers').getList(1, 5, {
            filter: `nome_razao ~ "${searchQuery}" || documento ~ "${searchQuery}" || email ~ "${searchQuery}"`,
          }),
          pb.collection('products').getList(1, 5, {
            filter: `nome ~ "${searchQuery}" || codigo ~ "${searchQuery}"`,
          }),
        ])

        setSearchResults({
          customers: custRes.items.map((i) => ({
            id: i.id,
            nome_razao: i.nome_razao,
            documento: i.documento,
          })),
          products: prodRes.items.map((i) => ({
            id: i.id,
            nome: i.nome,
            codigo: i.codigo,
            tipo: i.tipo,
          })),
        })
        setShowSearchDropdown(true)
      } catch (err) {
        console.error('Erro na busca global:', err)
      } finally {
        setIsSearching(false)
      }
    }, 250)

    return () => clearTimeout(timer)
  }, [searchQuery])

  // Fechar dropdown de busca ao clicar fora
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchRef.current && !searchRef.current.contains(e.target as Node)) {
        setShowSearchDropdown(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  // Obter título da página atual
  const currentNavItem = navItems.find(
    (item) =>
      location.pathname === item.path ||
      (item.path !== '/dashboard' && location.pathname.startsWith(item.path)),
  )
  const pageTitle = currentNavItem ? currentNavItem.label : 'Sistema de Gestão Empresarial'

  const userInitials = (user?.name || user?.email || 'U').slice(0, 2).toUpperCase()

  // PARTE 1 — Técnico Contratado tem acesso SOMENTE a Ordens de Serviço
  const isContratadoPerfil = (isContratado || isTecnicoContratado) && !isAdmin
  const visibleNavItems = (() => {
    const filtered = navItems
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
        // Adaptação dinâmica de rótulo e ícone conforme o tipo_operacao da empresa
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

    // Exceção à regra alfabética solicitada pelo usuário:
    // DASHBOARD no topo, CONFIGURAÇÕES na base. Restante manter em ordem alfabética pt-BR.
    // "Sobre o Sistema" continua fixo por último no rodapé da barra lateral.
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
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* SIDEBAR DESKTOP */}
      <aside className="hidden lg:flex w-64 flex-col fixed inset-y-0 left-0 z-30 bg-[#0F172A] text-slate-200 border-r border-slate-800">
        {/* Brand Header com Logo RD Oficial */}
        <div className="flex h-16 items-center px-4 border-b border-slate-800 gap-3">
          <div className="h-10 w-10 rounded-xl bg-white p-1 flex items-center justify-center shrink-0 shadow-md shadow-slate-950/40 border border-slate-700/60 overflow-hidden">
            <img
              src={companyLogo}
              alt="RD Engenharia & Segurança"
              className="max-h-full max-w-full object-contain"
              onError={handleCompanyLogoError}
            />
          </div>
          <div className="flex flex-col overflow-hidden">
            <span className="font-bold text-white text-xs tracking-wider uppercase truncate">
              {companyName}
            </span>
            <span className="text-[10px] text-teal-400 font-medium tracking-tight truncate">
              Segurança &amp; Engenharia
            </span>
          </div>
        </div>

        {/* Navigation Items */}
        <div className="flex-1 overflow-y-auto py-4 px-3 space-y-1">
          {visibleNavItems.map((item) => {
            const Icon = item.icon
            const isActive =
              location.pathname === item.path ||
              (item.path !== '/dashboard' && location.pathname.startsWith(item.path))
            const isHighlight = item.path === '/notas-recebidas'

            // Item pai com sub-menu (mesmo padrão dos blocos Administrativo/Comercial do menu mobile):
            // botão expansível + itens filhos clicáveis indentados.
            if (item.children && item.children.length > 0) {
              const groupActive = item.children.some((c) => isNavItemActive(c.path, location))
              const isOpen = openGroups[item.path] ?? groupActive
              return (
                <div key={item.path}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    title={`Expandir ${item.label}`}
                    onClick={() => setOpenGroups((prev) => ({ ...prev, [item.path]: !isOpen }))}
                    className={`w-full flex items-center justify-between gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-colors ${
                      groupActive
                        ? 'bg-slate-800 text-amber-400 font-bold border-l-4 border-amber-500 pl-3 shadow-xs'
                        : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-3 truncate">
                      <Icon
                        className={`h-4.5 w-4.5 shrink-0 ${groupActive ? 'text-amber-400' : 'text-slate-400'}`}
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                    />
                  </button>
                  {isOpen && (
                    <div className="mt-1 mb-1.5 space-y-0.5">
                      {item.children.map((child) => {
                        const ChildIcon = child.icon
                        const childActive = isNavItemActive(child.path, location)
                        return (
                          <Link
                            key={child.path}
                            to={child.path}
                            onClick={() => setMobileOpen(false)}
                            className={`flex items-center gap-3 pl-10 pr-4 py-2 rounded-lg text-xs font-medium transition-colors ${
                              childActive
                                ? 'bg-slate-800 text-amber-400 border-l-2 border-amber-500 pl-8'
                                : 'text-slate-400 hover:bg-slate-800/70 hover:text-white'
                            }`}
                          >
                            <ChildIcon
                              className={`h-3.5 w-3.5 shrink-0 ${childActive ? 'text-amber-400' : 'text-slate-500'}`}
                            />
                            <span className="truncate">{child.label}</span>
                          </Link>
                        )
                      })}
                    </div>
                  )}
                </div>
              )
            }

            return (
              <Link
                key={item.path}
                to={item.path}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center justify-between gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-slate-800 text-amber-400 font-bold border-l-4 border-amber-500 pl-3 shadow-xs'
                    : isHighlight
                      ? 'text-sky-300 bg-sky-950/40 hover:bg-slate-800 text-slate-200'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                {' '}
                <span className="flex items-center gap-3 truncate">
                  <Icon
                    className={`h-4.5 w-4.5 shrink-0 ${isActive ? 'text-amber-400' : isHighlight ? 'text-sky-400' : 'text-slate-400'}`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {isHighlight && !isActive && (
                  <span className="text-[9px] bg-sky-500/20 text-sky-300 px-1.5 py-0.5 rounded font-mono shrink-0">
                    DF-e
                  </span>
                )}
              </Link>
            )
          })}
          {/* Atalho rápido para Instalar App no Menu Lateral (some quando já estiver instalado) */}
          {!isStandalone && !isInstalled && (
            <div className="pt-2 mt-2 border-t border-slate-800/80">
              <button
                type="button"
                onClick={() => {
                  if (canInstall) {
                    promptInstall().catch(() => setIsInstructionOpen(true))
                  } else {
                    setIsInstructionOpen(true)
                  }
                }}
                className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-amber-400 hover:text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/20 transition-all text-left shadow-xs"
                title="Instalar aplicativo RD Gestão no computador ou celular"
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Download className="h-4 w-4 shrink-0 text-amber-400" />
                  <span className="truncate">Instalar app</span>
                </span>
                <span className="text-[10px] bg-amber-400/20 text-amber-300 px-1.5 py-0.5 rounded font-mono">
                  PWA
                </span>
              </button>
            </div>
          )}
        </div>

        {/* Rodapé FIXO da Sidebar Desktop: Assistente IA + Sobre o Sistema (com badge) + Perfil & Sair */}
        <div className="border-t border-slate-800 bg-[#0c1322] shrink-0">
          {/* Assistente Inteligente IA no menu lateral antes de Sobre o Sistema (oculto para Contratado) */}
          {!isContratadoPerfil && (
            <div className="p-3 pb-1.5">
              <Link
                to="/assistente"
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-colors border ${
                  location.pathname === '/assistente'
                    ? 'bg-gradient-to-r from-teal-800 to-teal-700 text-white border-teal-400/60 shadow-xs'
                    : 'text-teal-200 hover:text-white bg-teal-950/40 hover:bg-teal-900/60 border-teal-500/30'
                }`}
                title="Assistente de IA com comandos de propostas, e-mails, OS e emissão fiscal"
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Sparkles className="h-4 w-4 shrink-0 text-teal-300" />
                  <span className="truncate font-semibold">Assistente IA</span>
                </span>
                <span className="text-[10px] bg-teal-500/20 text-teal-300 px-1.5 py-0.5 rounded font-mono border border-teal-400/40 font-bold">
                  Agente
                </span>
              </Link>
            </div>
          )}

          {/* Item FIXO "Sobre o Sistema" (continua sendo o último antes do card de perfil) */}
          <div className="px-3 pb-3 pt-0 border-b border-slate-800/70">
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault()
                setAboutOpen(true)
              }}
              className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-medium text-slate-200 hover:text-white bg-slate-800/50 hover:bg-slate-800 transition-colors text-left group border border-slate-700/40"
              title="Informações técnicas e versão do build"
            >
              <span className="flex items-center gap-2.5 truncate">
                <Info className="h-4 w-4 shrink-0 text-teal-400 group-hover:text-teal-300 transition-colors" />
                <span className="truncate font-semibold">Sobre o Sistema</span>
              </span>
              <span className="text-[10px] bg-slate-900 group-hover:bg-slate-950 text-teal-300 px-1.5 py-0.5 rounded font-mono border border-teal-500/30">
                v{BUILD_INFO.version}
              </span>
            </button>
          </div>
          {/* User profile & Logout footer */}
          <div className="p-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3 overflow-hidden">
                <Avatar className="h-9 w-9 border border-teal-500/40 bg-teal-950 shrink-0">
                  <AvatarFallback className="bg-teal-800 text-teal-100 text-xs font-semibold">
                    {userInitials}
                  </AvatarFallback>
                </Avatar>
                <div className="flex flex-col overflow-hidden">
                  <span className="text-xs font-semibold text-white truncate">
                    {user?.name || user?.email}
                  </span>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <Badge
                      variant="outline"
                      className="text-[10px] px-1.5 py-0 border-teal-500/30 text-teal-300 bg-teal-950/50"
                    >
                      {nivelAcesso || role}
                    </Badge>
                  </div>
                </div>
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={logout}
                title="Sair do sistema"
                className="text-slate-400 hover:text-rose-400 hover:bg-slate-800/80 h-8 w-8 shrink-0"
              >
                <LogOut className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>
      </aside>

      {/* MOBILE DRAWER */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          {/* Backdrop */}
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm transition-opacity"
            onClick={() => setMobileOpen(false)}
          />

          {/* Drawer content - meia tela no mobile (68vw max-w-[290px]), gaveta fechável por backdrop/X */}
          <div className="fixed inset-y-0 left-0 w-[68vw] max-w-[290px] sm:w-72 bg-[#0F172A] text-slate-200 flex flex-col shadow-2xl z-50">
            <div className="flex h-16 items-center justify-between px-6 border-b border-slate-800">
              <div className="flex items-center gap-3">
                <div className="h-9 w-9 rounded-xl bg-white p-1 flex items-center justify-center shrink-0 border border-slate-700 overflow-hidden">
                  <img
                    src={companyLogo}
                    alt="RD Engenharia & Segurança"
                    className="max-h-full max-w-full object-contain"
                    onError={handleCompanyLogoError}
                  />
                </div>
                <span className="font-bold text-white text-xs tracking-wider uppercase truncate">
                  {companyName}
                </span>
              </div>
              <Button
                variant="ghost"
                size="icon"
                onClick={() => setMobileOpen(false)}
                className="text-slate-400 hover:text-white"
              >
                <X className="h-5 w-5" />
              </Button>
            </div>

            <div className="flex-1 overflow-y-auto py-4 px-3 space-y-1">
              {visibleNavItems.map((item) => {
                const Icon = item.icon
                const isActive =
                  location.pathname === item.path ||
                  (item.path !== '/dashboard' && location.pathname.startsWith(item.path))
                const isHighlight = item.path === '/notas-recebidas'

                // Item pai com sub-menu (mesmo padrão do desktop)
                if (item.children && item.children.length > 0) {
                  const groupActive = item.children.some((c) => isNavItemActive(c.path, location))
                  const isOpen = openGroups[item.path] ?? groupActive
                  return (
                    <div key={item.path}>
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        title={`Expandir ${item.label}`}
                        onClick={() => setOpenGroups((prev) => ({ ...prev, [item.path]: !isOpen }))}
                        className={`w-full flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                          groupActive
                            ? 'bg-slate-800 text-amber-400 border-l-4 border-amber-500 pl-2.5'
                            : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
                        }`}
                      >
                        <span className="flex items-center gap-3 truncate">
                          <Icon
                            className={`h-4.5 w-4.5 shrink-0 ${groupActive ? 'text-amber-400' : 'text-slate-400'}`}
                          />
                          <span className="truncate">{item.label}</span>
                        </span>
                        <ChevronDown
                          className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                        />
                      </button>
                      {isOpen && (
                        <div className="mt-1 mb-1.5 space-y-0.5">
                          {item.children.map((child) => {
                            const ChildIcon = child.icon
                            const childActive = isNavItemActive(child.path, location)
                            return (
                              <Link
                                key={child.path}
                                to={child.path}
                                onClick={() => setMobileOpen(false)}
                                className={`flex items-center gap-3 pl-9 pr-3.5 py-2 rounded-lg text-xs font-medium transition-colors ${
                                  childActive
                                    ? 'bg-slate-800 text-amber-400 border-l-2 border-amber-500 pl-7'
                                    : 'text-slate-400 hover:bg-slate-800/70 hover:text-white'
                                }`}
                              >
                                <ChildIcon
                                  className={`h-3.5 w-3.5 shrink-0 ${childActive ? 'text-amber-400' : 'text-slate-500'}`}
                                />
                                <span className="truncate">{child.label}</span>
                              </Link>
                            )
                          })}
                        </div>
                      )}
                    </div>
                  )
                }

                return (
                  <Link
                    key={item.path}
                    to={item.path}
                    onClick={() => setMobileOpen(false)}
                    className={`flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-slate-800 text-amber-400 border-l-4 border-amber-500 pl-2.5'
                        : isHighlight
                          ? 'text-sky-300 bg-sky-950/40 hover:bg-slate-800/80 hover:text-white border border-sky-500/20'
                          : 'text-slate-300 hover:bg-slate-800/60 hover:text-white'
                    }`}
                  >
                    <span className="flex items-center gap-3 truncate">
                      <Icon
                        className={`h-4.5 w-4.5 shrink-0 ${isActive ? 'text-amber-400' : isHighlight ? 'text-sky-400' : 'text-slate-400'}`}
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {isHighlight && !isActive && (
                      <span className="text-[9px] bg-sky-500/20 text-sky-300 px-1.5 py-0.5 rounded font-mono shrink-0">
                        DF-e
                      </span>
                    )}
                  </Link>
                )
              })}

              {/* Atalho rápido para Instalar App no Drawer Mobile */}
              {!isStandalone && !isInstalled && (
                <div className="pt-2 mt-2 border-t border-slate-800/80">
                  <button
                    type="button"
                    onClick={() => {
                      setMobileOpen(false)
                      if (canInstall) {
                        promptInstall().catch(() => setIsInstructionOpen(true))
                      } else {
                        setIsInstructionOpen(true)
                      }
                    }}
                    className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-semibold text-amber-400 hover:text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/20 transition-all text-left shadow-xs"
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <Download className="h-4 w-4 shrink-0 text-amber-400" />
                      <span className="truncate">Instalar app RD</span>
                    </span>
                    <span className="text-[10px] bg-amber-400/20 text-amber-300 px-1.5 py-0.5 rounded font-mono">
                      PWA
                    </span>
                  </button>
                </div>
              )}
            </div>

            {/* Rodapé FIXO do Drawer Mobile: Assistente IA + Sobre o Sistema (com badge e fecha drawer) + Perfil & Sair */}
            <div className="border-t border-slate-800 bg-[#0c1322] shrink-0">
              {/* Assistente IA no mobile drawer antes de Sobre o Sistema (oculto para Contratado) */}
              {!isContratadoPerfil && (
                <div className="p-3 pb-1.5">
                  <Link
                    to="/assistente"
                    onClick={() => setMobileOpen(false)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-colors border shadow-xs ${
                      location.pathname === '/assistente'
                        ? 'bg-gradient-to-r from-teal-800 to-teal-700 text-white border-teal-400/60'
                        : 'text-teal-200 hover:text-white bg-teal-950/40 hover:bg-teal-900/60 border-teal-500/30'
                    }`}
                    title="Assistente de IA com comandos de propostas, e-mails, OS e emissão fiscal"
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <Sparkles className="h-4 w-4 shrink-0 text-teal-300" />
                      <span className="truncate font-semibold">Assistente IA</span>
                    </span>
                    <span className="text-[10px] bg-teal-500/20 text-teal-300 px-1.5 py-0.5 rounded font-mono border border-teal-400/40 font-bold">
                      Agente
                    </span>
                  </Link>
                </div>
              )}

              {/* Item FIXO "Sobre o Sistema" (continua sendo o último antes do card de perfil) */}
              <div className="px-3 pb-3 pt-0 border-b border-slate-800/70">
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    setMobileOpen(false)
                    // Pequeno atraso para garantir fechamento suave do drawer mobile antes de abrir o modal
                    setTimeout(() => {
                      setAboutOpen(true)
                    }, 50)
                  }}
                  className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-medium text-slate-200 hover:text-white bg-slate-800/50 hover:bg-slate-800 transition-colors text-left border border-slate-700/40 shadow-xs active:bg-slate-750"
                  title="Informações técnicas e versão do build"
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Info className="h-4 w-4 shrink-0 text-teal-400" />
                    <span className="truncate font-semibold">Sobre o Sistema</span>
                  </span>
                  <span className="text-[10px] bg-slate-900 text-teal-300 px-1.5 py-0.5 rounded font-mono border border-teal-500/30">
                    v{BUILD_INFO.version}
                  </span>
                </button>
              </div>

              <div className="p-3.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3 overflow-hidden">
                    <Avatar className="h-9 w-9 bg-teal-800 text-teal-100 text-xs shrink-0">
                      <AvatarFallback>{userInitials}</AvatarFallback>
                    </Avatar>
                    <div className="flex flex-col overflow-hidden">
                      <span className="text-xs font-semibold text-white truncate max-w-[140px]">
                        {user?.name || user?.email}
                      </span>
                      <span className="text-[10px] text-teal-400">{nivelAcesso || role}</span>
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={logout}
                    className="text-slate-400 hover:text-rose-400 h-8 w-8 shrink-0"
                  >
                    <LogOut className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MAIN CONTAINER */}
      <div className="flex-1 lg:pl-64 flex flex-col min-h-screen print:pl-0 print:min-h-0 print:block">
        {/* BANNER DE ATUALIZAÇÃO DISPONÍVEL (se o servidor tiver versão mais recente que o app em execução) */}
        <PwaUpdateNotificationBanner />

        {/* PWA INSTALL BANNER DISCRETO */}
        <PwaInstallBanner />

        {/* Modal Global de Instruções do PWA para acionamentos via menu lateral */}
        <PwaInstallDialog
          open={isInstructionOpen}
          onOpenChange={setIsInstructionOpen}
          deviceInfo={deviceInfo}
          onTryNativePrompt={canInstall ? promptInstall : undefined}
          hasNativePrompt={hasNativePrompt}
        />

        {/* Modal Sobre o Sistema (acessível no mobile e desktop) */}
        <AboutDialog
          open={aboutOpen}
          onOpenChange={setAboutOpen}
          companyLogo={companyLogo}
          companyName={companyName}
        />

        {/* TOPBAR */}
        <header className="sticky top-0 z-20 flex h-16 w-full items-center justify-between border-b border-slate-200 bg-white/95 px-3 sm:px-4 lg:px-8 backdrop-blur">
          <div className="flex items-center gap-2 sm:gap-3">
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden text-slate-700 hover:bg-slate-100 h-9 w-9 shrink-0"
              onClick={() => setMobileOpen(true)}
              title="Abrir menu lateral"
            >
              <Menu className="h-5 w-5" />
            </Button>

            {/* Logo oficial da empresa em miniatura à esquerda do nome (Regra permanente: logo oficial) */}
            <Link
              to="/inicio"
              className="h-7 w-7 sm:h-8 sm:w-8 rounded-lg bg-white p-0.5 border border-slate-200 shadow-2xs flex items-center justify-center shrink-0 overflow-hidden lg:pointer-events-none"
              title="Ir para o Menu Principal no celular"
            >
              <img
                src={companyLogo}
                alt="RD Gestão"
                className="max-h-full max-w-full object-contain"
                onError={handleCompanyLogoError}
              />
            </Link>

            {/* Nome do sistema e contexto: no mobile mostra 'RD Gestão' com o título da tela */}
            <div className="flex flex-col overflow-hidden">
              <div className="flex items-center gap-1.5">
                <Link
                  to="/inicio"
                  className="text-sm font-black tracking-tight text-slate-900 leading-tight hover:text-teal-700 transition-colors lg:pointer-events-none"
                  title="Ir para o Menu Principal no celular"
                >
                  RD Gestão
                </Link>
                <span className="hidden sm:inline text-slate-300">|</span>
                <span className="hidden sm:inline text-xs font-semibold text-slate-600 truncate">
                  {pageTitle}
                </span>
              </div>
              <span className="text-[10px] text-teal-700 font-medium truncate sm:hidden leading-tight">
                {pageTitle}
              </span>
            </div>

            {/* Botão de retorno ao Menu Principal em tela cheia no Mobile (< 1024px) */}
            <div className="lg:hidden ml-1">
              <Link
                to="/inicio"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold text-teal-700 bg-teal-50 hover:bg-teal-100 border border-teal-200 shadow-2xs transition-colors shrink-0"
                title="Voltar ao Menu Principal em tela cheia"
              >
                <span>Menu</span>
              </Link>
            </div>
          </div>

          {/* Global Search Bar (hidden on small screens) */}
          <div className="relative hidden md:block w-72 lg:w-96" ref={searchRef}>
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                type="text"
                placeholder="Buscar clientes, produtos ou códigos..."
                className="pl-9 pr-4 text-xs h-9 bg-slate-50 focus-visible:bg-white"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onFocus={() => {
                  if (searchResults.customers.length > 0 || searchResults.products.length > 0) {
                    setShowSearchDropdown(true)
                  }
                }}
              />
            </div>

            {/* Results Dropdown */}
            {showSearchDropdown && (
              <div className="absolute right-0 top-11 w-full rounded-lg border border-slate-200 bg-white shadow-xl p-2 z-50 animate-fade-in-up">
                {searchResults.customers.length === 0 && searchResults.products.length === 0 ? (
                  <div className="p-3 text-center text-xs text-slate-500">
                    {isSearching ? 'Buscando...' : 'Nenhum resultado encontrado.'}
                  </div>
                ) : (
                  <div className="space-y-2 max-h-80 overflow-y-auto">
                    {searchResults.customers.length > 0 && (
                      <div>
                        <div className="px-2 py-1 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                          Clientes
                        </div>
                        {searchResults.customers.map((c) => (
                          <div
                            key={c.id}
                            className="flex items-center justify-between px-3 py-2 rounded-md hover:bg-teal-50 text-xs cursor-pointer text-slate-700"
                            onClick={() => {
                              navigate(`/clientes/${c.id}/editar`)
                              setShowSearchDropdown(false)
                              setSearchQuery('')
                            }}
                          >
                            <span className="font-medium text-slate-900">{c.nome_razao}</span>
                            <span className="text-[11px] text-slate-400">{c.documento}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {searchResults.products.length > 0 && (
                      <div>
                        <div className="px-2 py-1 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                          Produtos / Serviços
                        </div>
                        {searchResults.products.map((p) => (
                          <div
                            key={p.id}
                            className="flex items-center justify-between px-3 py-2 rounded-md hover:bg-teal-50 text-xs cursor-pointer text-slate-700"
                            onClick={() => {
                              navigate(`/produtos-servicos/${p.id}/editar`)
                              setShowSearchDropdown(false)
                              setSearchQuery('')
                            }}
                          >
                            <div className="flex items-center gap-2">
                              <Badge variant="outline" className="text-[10px] px-1 py-0">
                                {p.codigo}
                              </Badge>
                              <span className="font-medium text-slate-900">{p.nome}</span>
                            </div>
                            <span className="text-[11px] text-slate-400">{p.tipo}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Ações no Topbar: Notificações + Botão Sobre discreto (visível no mobile e desktop) */}
          <div className="flex items-center gap-2">
            <NotificationBellPopover />

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setAboutOpen(true)}
              className="h-8 px-2.5 text-xs text-slate-600 hover:text-slate-900 border-slate-200 bg-white shadow-2xs hover:bg-slate-50 flex items-center gap-1.5 shrink-0"
              title="Sobre o Sistema e Versão do Build"
            >
              <Info className="h-3.5 w-3.5 text-teal-600" />
              <span className="font-medium">Sobre</span>
              <span className="hidden sm:inline font-mono text-[10px] text-slate-400 bg-slate-100 px-1 py-0.2 rounded border border-slate-200">
                v{BUILD_INFO.version}
              </span>
            </Button>
          </div>
        </header>

        {/* CONTENT AREA */}
        <main className="flex-1 p-4 lg:p-6 overflow-x-hidden print:p-0 print:overflow-visible print:block">
          <Outlet />
        </main>

        {/* FOOTER */}
        <footer className="border-t border-slate-200 bg-white py-3 px-6 text-center text-xs text-slate-400 flex flex-col sm:flex-row items-center justify-between gap-2">
          <span>
            Sistema de Gestão Empresarial &copy; {new Date().getFullYear()} — Mini-ERP Corporativo
            pt-BR
          </span>
          <button
            type="button"
            onClick={() => setAboutOpen(true)}
            className="font-mono text-[11px] text-slate-500 bg-slate-100 hover:bg-slate-200 hover:text-slate-700 px-2.5 py-1 rounded border border-slate-200 transition-colors cursor-pointer flex items-center gap-1.5"
            title="Clique para ver detalhes do build"
          >
            <Info className="h-3 w-3 text-teal-600" />
            <span>{BUILD_INFO.buildLabel}</span>
          </button>
        </footer>
      </div>
    </div>
  )
}
