import React, { useState, useEffect, useMemo } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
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
  ShieldCheck,
  Sparkles,
  Briefcase,
  Wallet,
  Clock,
  Download,
  Info,
  ArrowLeft,
  FileCheck2,
  Inbox,
  Globe,
  GraduationCap,
  HeartHandshake,
  UserCheck,
  Building,
  Calculator,
  Scale,
  Mail,
  Smartphone,
  HardHat,
  FileSpreadsheet,
  Award,
  Layers,
  HelpCircle,
  FolderLock,
  Compass,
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

// Guarda defensiva: só aceita blocos conhecidos. Bloco desconhecido/vazio volta para a home
// em vez de quebrar o render com valor indefinido.
const VALID_MOBILE_BLOCKS: MobileBlockId[] = [
  'administrativo',
  'comercial',
  'operacional',
  'fiscal',
  'financeiro',
  'dprh',
  'documentos',
  'veiculos',
  'configuracoes',
  'lgpd',
]

// Erro de mount no celular com valor indefinido (dados de menu ou perfil vindos vazios):
// a página captura o próprio erro e cai num fallback amigável em vez de tela branca.
interface MobileMenuErrorState {
  hasError: boolean
}

class MobileMenuPageErrorBoundary extends React.Component<
  { children: React.ReactNode },
  MobileMenuErrorState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false }
  }

  static getDerivedStateFromError(): MobileMenuErrorState {
    return { hasError: true }
  }

  componentDidCatch(error: unknown) {
    console.error('[MobileMenuPage] Erro na montagem/renderização:', error)
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-dvh bg-slate-900 text-slate-100 flex flex-col items-center justify-center px-6 text-center gap-4">
          <div className="h-14 w-14 rounded-2xl bg-amber-500/15 border border-amber-500/40 text-amber-300 flex items-center justify-center">
            <Info className="h-7 w-7" />
          </div>
          <h1 className="text-lg font-black text-white tracking-tight">
            Não foi possível carregar o menu
          </h1>
          <p className="text-sm text-slate-400 max-w-xs">
            Ocorreu um erro inesperado ao abrir esta tela. Tente novamente.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="min-h-[48px] px-6 rounded-xl bg-teal-500 text-slate-900 text-sm font-bold active:scale-[0.98] transition-transform"
          >
            Tentar novamente
          </button>
        </div>
      )
    }
    return this.props.children
  }
}

function SafeMobileMenuPage() {
  try {
    return <MobileMenuPage />
  } catch (error) {
    // Erro síncrono no próprio mount (dado indefinido antes do primeiro paint)
    console.error('[MobileMenuPage] Falha síncrona no mount:', error)
    return (
      <div className="min-h-dvh bg-slate-900 text-slate-100 flex flex-col items-center justify-center px-6 text-center gap-4">
        <div className="h-14 w-14 rounded-2xl bg-amber-500/15 border border-amber-500/40 text-amber-300 flex items-center justify-center">
          <Info className="h-7 w-7" />
        </div>
        <h1 className="text-lg font-black text-white tracking-tight">
          Menu temporariamente indisponível
        </h1>
        <p className="text-sm text-slate-400 max-w-xs">Tente novamente em instantes.</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="min-h-[48px] px-6 rounded-xl bg-teal-500 text-slate-900 text-sm font-bold active:scale-[0.98] transition-transform"
        >
          Recarregar
        </button>
      </div>
    )
  }
}

export { MobileMenuPageErrorBoundary, SafeMobileMenuPage }

export type MobileBlockId =
  | 'administrativo'
  | 'comercial'
  | 'operacional'
  | 'fiscal'
  | 'financeiro'
  | 'dprh'
  | 'documentos'
  | 'veiculos'
  | 'configuracoes'
  | 'lgpd'

interface SubModuleCard {
  label: string
  sublabel?: string
  path: string
  icon: React.ElementType
  module: string
  requiredAction?: 'consultar' | 'incluir' | 'editar' | 'excluir'
  badge?: string
  badgeVariant?: 'default' | 'outline' | 'amber' | 'rose' | 'emerald'
  color?: string
  // v0.0.1056: título/subtítulo 15% menores — uso pontual (card Contabilidade
  // do submenu Administrativo); demais cards ignoram e mantêm o padrão.
  compactText?: boolean
}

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
  const [searchParams, setSearchParams] = useSearchParams()

  const [companyLogo, setCompanyLogo] = useState<string>(rdLogoUrl)
  const [companyName, setCompanyName] = useState<string>('RD ENGENHARIA E SEGURANÇA')
  const [tipoOperacao, setTipoOperacao] = useState<CompanyTipoOperacao>('Ambos')
  const [aboutOpen, setAboutOpen] = useState(false)

  // Contadores reativos em tempo real para acervo e pendências
  const [medicalCertsCount, setMedicalCertsCount] = useState<number>(0)
  const [medicalCertsPendingCount, setMedicalCertsPendingCount] = useState<number>(0)
  const [employeeDocsCount, setEmployeeDocsCount] = useState<number>(0)
  const [corporateDocsCount, setCorporateDocsCount] = useState<number>(0)
  const [rhDocumentsCount, setRhDocumentsCount] = useState<number>(0)

  // Bloco ativo vindo da URL (ex.: /inicio?bloco=administrativo)
  const currentBlock = (searchParams.get('bloco') as MobileBlockId | null) || null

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

  // Se desktop (>= 1024px), redireciona direto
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

  // Buscar logo oficial e configurações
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
      } catch {
        // fallback
      }
    }
    fetchCompanyData()
  }, [])

  // Carregar contadores reativos do acervo (medical_certificates, employee_documents, rh_documents, corporate_documents)
  // Consulta única e leve por coleção no carregamento e ao voltar para a tela (ou alterar bloco)
  useEffect(() => {
    let isCancelled = false

    const loadCounts = async () => {
      try {
        // 1. Atestados médicos (medical_certificates)
        // Se for gestor/admin: vê todo o acervo ativo
        // Se for colaborador comum: vê seus próprios atestados
        let certFilter: string | undefined = undefined
        if (!isAdmin && nivelAcesso !== 'Gestor' && role !== 'Admin') {
          // Busca o employeeId do usuário atual se não for gestor
          if (user?.id) {
            try {
              const myEmp = await pb
                .collection('employees')
                .getFirstListItem(`user = "${user.id}" || email = "${user.email}"`)
              if (myEmp) {
                certFilter = `funcionario = "${myEmp.id}"`
              }
            } catch {
              // fallback
            }
          }
        }

        const [medCerts, empDocs, rhDocs, corpDocs] = await Promise.all([
          pb
            .collection('medical_certificates')
            .getFullList({
              filter: certFilter,
              sort: '-created',
              requestKey: null,
            })
            .catch(() => []),
          pb
            .collection('employee_documents')
            .getFullList({
              filter: certFilter,
              sort: '-created',
              requestKey: null,
            })
            .catch(() => []),
          pb
            .collection('rh_documents')
            .getFullList({
              sort: '-created',
              requestKey: null,
            })
            .catch(() => []),
          pb
            .collection('corporate_documents')
            .getFullList({
              sort: '-created',
              requestKey: null,
            })
            .catch(() => []),
        ])

        if (!isCancelled) {
          // Total de atestados ativos (aprovados + pendentes)
          setMedicalCertsCount(medCerts.length)
          // Pendências de visto gerencial
          const pendingCerts = medCerts.filter((c: any) => !c.visto).length
          setMedicalCertsPendingCount(pendingCerts)

          setEmployeeDocsCount(empDocs.length)
          setRhDocumentsCount(rhDocs.length)
          setCorporateDocsCount(corpDocs.length)
        }
      } catch (err) {
        console.warn('Erro ao carregar contagens reativas no menu mobile:', err)
      }
    }

    loadCounts()

    // Atualização leve ao retornar foco à janela/tela
    const handleFocus = () => {
      loadCounts()
    }
    window.addEventListener('focus', handleFocus)

    return () => {
      isCancelled = true
      window.removeEventListener('focus', handleFocus)
    }
  }, [user, isAdmin, nivelAcesso, role, currentBlock])

  const isContratadoPerfil = (isContratado || isTecnicoContratado) && !isAdmin
  const userInitials = (user?.name || user?.email || 'U').slice(0, 2).toUpperCase()

  // Helper para verificar permissão
  const canAccessModule = (moduleName: string): boolean => {
    if (isAdmin) return true
    if (isContratadoPerfil) {
      return moduleName === 'ordens_servico' || moduleName === 'frota'
    }
    return hasPermission(moduleName, 'consultar')
  }

  // Navegar para bloco
  const openBlock = (block: MobileBlockId) => {
    setSearchParams({ bloco: block })
  }

  const goBackToHome = () => {
    setSearchParams({})
  }

  // Voltar um nível inteligente
  const handleBlockBack = () => {
    if (['fiscal', 'financeiro', 'dprh', 'documentos'].includes(currentBlock || '')) {
      openBlock('administrativo')
    } else if (currentBlock === 'veiculos') {
      openBlock('operacional')
    } else {
      goBackToHome()
    }
  }

  // =========================================================================
  // DEFINIÇÕES EXATAS DOS BLOCOS E SUB-MÓDULOS (CONFORME OS TRÊS DESENHOS)
  // =========================================================================

  // Total consolidado de documentos em DP/RH: atestados médicos + documentos de colaboradores
  const totalDprhAcervo = medicalCertsCount + employeeDocsCount

  // ADMINISTRATIVO: Contabilidade, Fiscal, Financeiro, DP / RH, Documentos
  const adminMainCards: SubModuleCard[] = [
    {
      label: 'Contabilidade',
      sublabel: 'RBT12 & faturamento',
      path: '/contabilidade',
      icon: FileSpreadsheet,
      module: 'financeiro',
      badge: 'RBT12',
      badgeVariant: 'amber',
      compactText: true,
    },
    {
      label: 'Fiscal',
      sublabel: 'fiscal',
      path: 'block:fiscal',
      icon: Receipt,
      module: 'fiscal',
    },
    {
      label: 'Financeiro',
      sublabel: 'financeiro',
      path: 'block:financeiro',
      icon: DollarSign,
      module: 'financeiro',
    },
    {
      label: 'DP / RH',
      sublabel: 'dprh',
      path: 'block:dprh',
      icon: Briefcase,
      module: 'funcionarios',
      badge: totalDprhAcervo > 0 ? String(totalDprhAcervo) : undefined,
      badgeVariant: totalDprhAcervo > 0 ? 'emerald' : undefined,
    },
    {
      label: 'Documentos',
      sublabel: 'documentos',
      path: 'block:documentos',
      icon: FolderLock,
      module: 'funcionarios',
      badge:
        corporateDocsCount + rhDocumentsCount > 0
          ? String(corporateDocsCount + rhDocumentsCount)
          : undefined,
      badgeVariant: corporateDocsCount + rhDocumentsCount > 0 ? 'default' : undefined,
    },
  ]

  // CONFIGURACOES: mesma composição do sub-menu "Configurações" da sidebar web (Layout.tsx):
  // cada botão que ficava no topo da página Configurações vira um card clicável.
  const configuracoesCards: SubModuleCard[] = [
    {
      label: 'Empresa',
      sublabel: 'dados da empresa',
      path: '/configuracoes',
      icon: Building,
      module: 'configuracoes',
    },
    {
      label: 'Precificação',
      sublabel: 'tabelas e regras de preço',
      path: '/configuracoes?tab=precificacao',
      icon: Calculator,
      module: 'configuracoes',
    },
    {
      label: 'Combinados & Regras',
      sublabel: 'regras combinadas do sistema',
      path: '/configuracoes?tab=combinados',
      icon: Scale,
      module: 'configuracoes',
    },
    {
      label: 'Usuários & Permissões',
      sublabel: 'equipe e acessos',
      path: '/configuracoes?tab=usuarios',
      icon: Users,
      module: 'configuracoes',
    },
    {
      label: 'Parâmetros Fiscais',
      sublabel: 'impostos e parâmetros',
      path: '/configuracoes?tab=fiscal',
      icon: Receipt,
      module: 'configuracoes',
    },
    {
      label: 'E-mail (SMTP)',
      sublabel: 'envio de e-mails',
      path: '/configuracoes?tab=smtp',
      icon: Mail,
      module: 'configuracoes',
    },
    {
      label: 'App Celular & PWA',
      sublabel: 'instalação e atualização',
      path: '/configuracoes?tab=app-pwa',
      icon: Smartphone,
      module: 'configuracoes',
    },
    {
      label: 'LGPD & Privacidade',
      sublabel: 'política, termos e canal do titular',
      path: 'block:lgpd',
      icon: ShieldCheck,
      module: 'configuracoes',
    },
  ]

  // LGPD: sub-bloco dentro de Configurações — os antigos botões soltos da tela de
  // gestão LGPD viram um submenu (um card por tópico), sem rota nova criada:
  // o destino continua sendo /lgpd-gestao e /configuracoes/lgpd.
  const lgpdCards: SubModuleCard[] = [
    {
      label: 'Política de Privacidade',
      sublabel: 'política vigente e aceites registrados',
      path: '/configuracoes/lgpd',
      icon: FileText,
      module: 'configuracoes',
    },
    {
      label: 'Termos de Responsabilidade',
      sublabel: 'termos para terceiros e confidencialidade',
      path: '/lgpd-gestao?tab=termos',
      icon: FileCheck2,
      module: 'configuracoes',
    },
    {
      label: 'Canal do Titular & Pedidos',
      sublabel: 'solicitações e prazos legais (15 dias)',
      path: '/lgpd-gestao?tab=titulares',
      icon: Inbox,
      module: 'configuracoes',
    },
    {
      label: 'Canal Público',
      sublabel: 'abrir canal externo do titular (/lgpd)',
      path: '/lgpd',
      icon: Globe,
      module: 'configuracoes',
    },
  ]

  // FISCAL: Notas de Compra (XML), Notas Recebidas, Notas Emitidas
  const fiscalCards: SubModuleCard[] = [
    {
      label: 'Notas de Compra (XML)',
      sublabel: 'XML & importação',
      path: '/notas-compra',
      icon: FileUp,
      module: 'fiscal',
    },
    {
      label: 'Notas Recebidas',
      sublabel: 'fiscal (DF-e)',
      path: '/notas-recebidas',
      icon: ShieldCheck,
      module: 'fiscal',
      badge: 'DF-e',
    },
    {
      label: 'Notas Emitidas',
      sublabel: 'emissão oficial',
      path: '/fiscal',
      icon: Receipt,
      module: 'fiscal',
    },
  ]

  // FINANCEIRO: Contas a Pagar, Contas a Receber, Centros de Custo, Carteiras & Contas
  const financeiroCards: SubModuleCard[] = [
    {
      label: 'Contabilidade (RBT12)',
      sublabel: 'resumo faturamento anual',
      path: '/contabilidade',
      icon: FileSpreadsheet,
      module: 'financeiro',
    },
    {
      label: 'Contas a Pagar',
      sublabel: 'despesas & gastos',
      path: '/financeiro/despesas',
      icon: Receipt,
      module: 'financeiro',
    },
    {
      label: 'Contas a Receber',
      sublabel: 'faturas & receitas',
      path: '/financeiro/faturas',
      icon: DollarSign,
      module: 'financeiro',
    },
    {
      label: 'Centros de Custo',
      sublabel: 'financeiro',
      path: '/centros-custo',
      icon: PieChart,
      module: 'financeiro',
    },
    {
      label: 'Carteiras & Contas',
      sublabel: 'financeiro',
      path: '/financeiro/carteiras',
      icon: Wallet,
      module: 'financeiro',
    },
  ]

  // DP / RH: Área de Colaboradores, Escalas de Trabalho, Ponto & Jornada, Contratos de Trabalho, Folha de Ponto, Benefícios, Departamentos, Atestados Médicos, Documentos Digitais
  const dprhCards: SubModuleCard[] = [
    {
      label: 'Área de Colaboradores',
      sublabel: 'funcionarios',
      path: '/funcionarios',
      icon: Users,
      module: 'funcionarios',
    },
    {
      label: 'Atestados Médicos',
      sublabel:
        medicalCertsPendingCount > 0
          ? `${medicalCertsPendingCount} aguardando visto`
          : 'acervo médico ocupacional',
      path: '/dp-rh?section=dp&tab=epis-atestados',
      icon: ShieldCheck,
      module: 'funcionarios',
      badge:
        medicalCertsCount > 0
          ? medicalCertsPendingCount > 0
            ? `${medicalCertsCount} (${medicalCertsPendingCount} pend)`
            : String(medicalCertsCount)
          : undefined,
      badgeVariant:
        medicalCertsPendingCount > 0 ? 'amber' : medicalCertsCount > 0 ? 'emerald' : undefined,
    },
    {
      label: 'Documentos do Colaborador',
      sublabel: 'RG, CPF, CNH, ASO e certidões',
      path: '/dp-rh?section=dp&tab=documentos',
      icon: FileText,
      module: 'funcionarios',
      badge: employeeDocsCount > 0 ? String(employeeDocsCount) : undefined,
      badgeVariant: employeeDocsCount > 0 ? 'default' : undefined,
    },
    {
      label: 'Escalas de Trabalho',
      sublabel: 'jornadas',
      path: '/ponto-jornada?tab=espelho',
      icon: Clock,
      module: 'ponto_jornada',
    },
    {
      label: 'Ponto & Jornada',
      sublabel: 'ponto_jornada',
      path: '/ponto-jornada',
      icon: Clock,
      module: 'ponto_jornada',
    },
    {
      label: 'Contratos de Trabalho',
      sublabel: 'CLT & manuais',
      path: '/dp-rh?section=dp&tab=contratos',
      icon: FileCheck2,
      module: 'funcionarios',
      badge: rhDocumentsCount > 0 ? String(rhDocumentsCount) : undefined,
      badgeVariant: rhDocumentsCount > 0 ? 'default' : undefined,
    },
    {
      label: 'Folha de Ponto',
      sublabel: 'espelho MTE',
      path: '/ponto-jornada?tab=espelho',
      icon: FileSpreadsheet,
      module: 'ponto_jornada',
    },
    {
      label: 'Benefícios',
      sublabel: 'VT, VR e benefícios',
      path: '/dp-rh?section=dp&tab=beneficios',
      icon: HeartHandshake,
      module: 'funcionarios',
    },
    {
      label: 'Departamentos',
      sublabel: 'cargos & faixas',
      path: '/dp-rh?section=rh&tab=cargos',
      icon: Building2,
      module: 'funcionarios',
    },
  ]

  // DOCUMENTOS: Empresa, Segurança do Trabalho, Certidões, CREA + Documentos de Colaboradores
  const documentosCards: SubModuleCard[] = [
    {
      label: 'Documentos de Colaboradores',
      sublabel: 'RG, CPF, CNH, ASO e certidões',
      path: '/dp-rh?section=dp&tab=documentos',
      icon: FileText,
      module: 'funcionarios',
      badge: employeeDocsCount > 0 ? String(employeeDocsCount) : undefined,
      badgeVariant: employeeDocsCount > 0 ? 'default' : undefined,
    },
    {
      label: 'Atestados Médicos',
      sublabel:
        medicalCertsPendingCount > 0
          ? `${medicalCertsPendingCount} aguardando visto`
          : 'acervo médico ocupacional',
      path: '/dp-rh?section=dp&tab=epis-atestados',
      icon: ShieldCheck,
      module: 'funcionarios',
      badge:
        medicalCertsCount > 0
          ? medicalCertsPendingCount > 0
            ? `${medicalCertsCount} (${medicalCertsPendingCount} pend)`
            : String(medicalCertsCount)
          : undefined,
      badgeVariant:
        medicalCertsPendingCount > 0 ? 'amber' : medicalCertsCount > 0 ? 'emerald' : undefined,
    },
    {
      label: 'CREA',
      sublabel: 'responsável técnico & certidões',
      path: '/documentos-empresa?categoria=crea',
      icon: Award,
      module: 'configuracoes',
    },
    {
      label: 'Empresa',
      sublabel: 'atos societários & CNPJ',
      path: '/documentos-empresa?categoria=empresa',
      icon: Building,
      module: 'configuracoes',
    },
    {
      label: 'Segurança do Trabalho',
      sublabel: 'EPIs, NRs, LTCAT e PCMSO',
      path: '/documentos-empresa?categoria=seguranca_trabalho',
      icon: HardHat,
      module: 'configuracoes',
    },
    {
      label: 'Certidões',
      sublabel: 'CNDs e certidões negativas',
      path: '/documentos-empresa?categoria=certidoes',
      icon: FileCheck2,
      module: 'configuracoes',
    },
  ]

  // COMERCIAL: Propostas, Contratos, Produtos, Serviços, Tabelas de Preço, Projetos, Ambientes / Sistemas, Grupos & Subgrupos
  const comercialCards: SubModuleCard[] = [
    {
      label: 'Propostas',
      sublabel: 'comerciais',
      path: '/propostas-contratos?view=propostas',
      icon: FileText,
      module: 'propostas_contratos',
    },
    {
      label: 'Contratos',
      sublabel: 'contratos ativos',
      path: '/propostas-contratos/contratos',
      icon: FileCheck2,
      module: 'propostas_contratos',
    },
    {
      label: 'Produtos',
      sublabel: 'produtos',
      path: '/produtos-servicos?tab=produtos',
      icon: Package,
      module: 'produtos',
    },
    {
      label: 'Serviços',
      sublabel: 'serviços',
      path: '/produtos-servicos?tab=servicos',
      icon: Wrench,
      module: 'produtos',
    },
    {
      label: 'Tabelas de Preço',
      sublabel: 'preços',
      path: '/tabelas-preco',
      icon: TableProperties,
      module: 'produtos',
    },
    {
      label: 'Projetos',
      sublabel: 'em breve',
      path: '/projetos-comerciais',
      icon: Building2,
      module: 'propostas_contratos',
    },
    {
      label: 'Ambientes / Sistemas',
      sublabel: 'ambientes_sistemas',
      path: '/ambientes-sistemas',
      icon: Layers,
      module: 'ambientes_sistemas',
    },
    {
      label: 'Grupos & Subgrupos',
      sublabel: 'grupos',
      path: '/produtos-servicos/grupos',
      icon: Tags,
      module: 'grupos',
    },
  ]

  // OPERACIONAL: Veículos/Frota, Ordens de Serviço, Estoque, Fornecedores, Controle de Obras, Projetos & Obras, Instaladores Parceiros
  const operacionalCards: SubModuleCard[] = [
    {
      label: 'Veículos / Frota',
      sublabel: 'frota',
      path: 'block:veiculos',
      icon: Car,
      module: 'frota',
    },
    {
      label: 'Ordens de Serviço',
      sublabel: 'ordens_servico',
      path: '/ordens-servico',
      icon: Wrench,
      module: 'ordens_servico',
    },
    {
      label: 'Lançamento de Despesas',
      sublabel: 'despesas de campo (cupom por foto)',
      path: '/operacional/despesas',
      icon: Receipt,
      module: 'ordens_servico',
    },
    {
      label: 'Estoque',
      sublabel: 'estoque',
      path: '/estoque',
      icon: Boxes,
      module: 'estoque',
    },
    {
      label: 'Fornecedores',
      sublabel: 'fornecedores',
      path: '/fornecedores',
      icon: Truck,
      module: 'fornecedores',
    },
    {
      label: 'Controle de Obras',
      sublabel: 'em breve',
      path: '/controle-obras',
      icon: HardHat,
      module: 'financeiro',
    },
    {
      label: 'Projetos & Obras',
      sublabel: 'financeiro',
      path: '/financeiro/projetos',
      icon: Building2,
      module: 'financeiro',
    },
    {
      label: 'Instaladores Parceiros',
      sublabel: 'em breve',
      path: '/instaladores-parceiros',
      icon: UserCheck,
      module: 'funcionarios',
    },
  ]

  // VEÍCULOS / FROTA (do desenho): Diário de Bordo, Histórico, Avarias e Sinistros, Custos de Operação
  const veiculosCards: SubModuleCard[] = [
    {
      label: 'Diário de Bordo',
      sublabel: 'Iniciar, Chegada, Fim, Abastecer',
      path: '/diario-bordo',
      icon: Compass,
      module: 'frota',
      badge: 'Hub',
    },
    {
      label: 'Histórico',
      sublabel: 'linha do tempo de viagens',
      path: '/frota?tab=diario',
      icon: Clock,
      module: 'frota',
    },
    {
      label: 'Avarias e Sinistros',
      sublabel: 'registro & laudos',
      path: '/frota?tab=avarias',
      icon: ShieldCheck,
      module: 'frota',
    },
    {
      label: 'Custos de Operação',
      sublabel: 'combustível & despesas',
      path: '/frota?tab=despesas',
      icon: DollarSign,
      module: 'frota',
    },
  ]

  // Renderizador unificado do card de SUBMENU: coluna única, largura total (100%),
  // mesma proporção dos cards da lista vertical do menu principal (Cenário B):
  // ícone em quadrado arredondado à esquerda, título grande, subtítulo legível,
  // badge ao lado do título e chevron à direita. NADA de grade 2 colunas.
  const renderGridCard = (item: SubModuleCard) => {
    const Icon = item.icon
    const isBlockLink = item.path.startsWith('block:')
    const targetBlock = isBlockLink ? (item.path.replace('block:', '') as MobileBlockId) : null

    // Checagem de permissão
    if (!canAccessModule(item.module)) return null

    const getBadgeClass = (variant?: 'default' | 'outline' | 'amber' | 'rose' | 'emerald') => {
      switch (variant) {
        case 'emerald':
          return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30'
        case 'amber':
          return 'bg-amber-500/20 text-amber-300 border-amber-500/30'
        case 'rose':
          return 'bg-rose-500/20 text-rose-300 border-rose-500/30'
        default:
          return 'bg-teal-500/20 text-teal-300 border-teal-500/30'
      }
    }

    const content = (
      <div className="w-full px-3 py-1 rounded-xl border border-slate-700/80 bg-slate-800/80 hover:bg-slate-800 hover:border-slate-600 active:scale-[0.99] transition-all text-left shadow-sm flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-11 w-11 rounded-xl bg-teal-500/15 border border-teal-500/30 text-teal-300 flex items-center justify-center shrink-0">
            <Icon className="h-11 w-11" />
          </div>
          <div className="flex flex-col min-w-0">
            <div className="flex items-center gap-2.5">
              {/* v0.0.1090: letras −20% nos cards de submenu (pedido do usuário).
                  Rodada atual: mais −20% sobre o valor anterior (×0.8 de novo):
                  1.26rem × 0.8 = 1.008rem | 0.945rem × 0.8 = 0.756rem
                  card Contabilidade (compactText): 1.071rem × 0.8 = 0.8568rem | 0.80328rem × 0.8 = 0.642624rem */}
              <span
                className={`${
                  item.compactText ? 'text-[0.8568rem]' : 'text-[1.008rem]'
                } font-bold text-white tracking-tight leading-none line-clamp-2 break-words [overflow-wrap:anywhere]`}
              >
                {item.label}
              </span>
              {item.badge && (
                <span
                  className={`text-xs px-2 py-0.5 rounded font-mono font-semibold border shrink-0 ${getBadgeClass(
                    item.badgeVariant,
                  )}`}
                >
                  {item.badge}
                </span>
              )}
            </div>
            {item.sublabel && (
              <span
                className={`${
                  item.compactText ? 'text-[0.642624rem]' : 'text-[0.756rem]'
                } text-slate-400 font-medium leading-none line-clamp-2 break-words [overflow-wrap:anywhere]`}
              >
                {item.sublabel}
              </span>
            )}
          </div>
        </div>
        <ChevronRight className="h-7 w-7 text-slate-500 shrink-0" />
      </div>
    )

    if (isBlockLink && targetBlock) {
      return (
        <button
          key={item.label}
          type="button"
          onClick={() => openBlock(targetBlock)}
          className="text-left w-full focus:outline-hidden"
        >
          {content}
        </button>
      )
    }

    return (
      <Link key={item.label} to={item.path} className="w-full focus:outline-hidden">
        {content}
      </Link>
    )
  }

  // Renderizador de listagem vertical (usado em Veículos/Frota)
  // Card compacto (−60% pedido): sem min-h, py-1, sem flex-1 (não estica);
  // letras −20% cumulativas: título text-[1.008rem] e subtítulo text-[0.756rem].
  const renderVerticalCard = (item: SubModuleCard) => {
    const Icon = item.icon
    if (!canAccessModule(item.module)) return null

    return (
      <Link
        key={item.label}
        to={item.path}
        className="w-full px-3 py-1 rounded-xl border border-slate-700/80 bg-slate-800/70 hover:bg-slate-800 hover:border-slate-600 text-white flex items-center justify-between gap-4 shadow-sm transition-all"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-11 w-11 rounded-xl bg-teal-500/15 border border-teal-500/30 text-teal-300 flex items-center justify-center shrink-0">
            <Icon className="h-11 w-11" />
          </div>
          <div className="flex flex-col min-w-0">
            <div className="flex items-center gap-2.5">
              <span className="text-[1.008rem] font-bold text-white tracking-tight leading-none line-clamp-2 break-words [overflow-wrap:anywhere]">
                {item.label}
              </span>
              {item.badge && (
                <span className="text-xs bg-teal-500/20 text-teal-300 px-2 py-0.5 rounded font-mono font-semibold border border-teal-500/30">
                  {item.badge}
                </span>
              )}
            </div>
            {item.sublabel && (
              <span className="text-[0.756rem] text-slate-400 font-medium leading-none line-clamp-2 break-words [overflow-wrap:anywhere]">
                {item.sublabel}
              </span>
            )}
          </div>
        </div>
        <ChevronRight className="h-7 w-7 text-slate-500 shrink-0" />
      </Link>
    )
  }

  // Informações do bloco atual (título e subtítulo exibidos em destaque no topo)
  const blockHeaderInfo = useMemo(() => {
    switch (currentBlock) {
      case 'administrativo':
        return {
          title: 'Administrativo',
          sub: 'Gestão fiscal, financeira, RH e documentos corporativos',
          cards: adminMainCards,
          isGrid: true,
        }
      case 'fiscal':
        return {
          title: 'Fiscal',
          sub: 'Notas de compra, notas recebidas e notas emitidas',
          cards: fiscalCards,
          isGrid: true,
        }
      case 'financeiro':
        return {
          title: 'Financeiro',
          sub: 'Contas a pagar, contas a receber, centros de custo e contas',
          cards: financeiroCards,
          isGrid: true,
        }
      case 'dprh':
        return {
          title: 'DP / RH',
          sub: 'Colaboradores, escalas, ponto, contratos e benefícios',
          cards: dprhCards,
          isGrid: true,
        }
      case 'documentos':
        return {
          title: 'Documentos',
          sub: 'Empresa, segurança do trabalho, certidões e CREA',
          cards: documentosCards,
          isGrid: true,
        }
      case 'comercial':
        return {
          title: 'Comercial',
          sub: 'Propostas, contratos, produtos, serviços e tabelas',
          cards: comercialCards,
          isGrid: true,
        }
      case 'operacional':
        return {
          title: 'Operacional',
          sub: 'Frota, ordens de serviço, estoque, fornecedores e obras',
          cards: operacionalCards,
          isGrid: true,
        }
      case 'veiculos':
        return {
          title: 'Veículos / Frota',
          sub: 'Diário de bordo, histórico, avarias e custos',
          cards: veiculosCards,
          isGrid: false, // lista vertical de 4 itens como no desenho
        }
      case 'configuracoes':
        return {
          title: 'Configurações',
          sub: 'Parâmetros, combinados e equipe',
          cards: configuracoesCards,
          isGrid: true,
        }
      case 'lgpd':
        return {
          title: 'LGPD & Privacidade',
          sub: 'política, termos, canal do titular e canal público',
          cards: lgpdCards,
          isGrid: true,
        }
      default:
        return null
    }
  }, [currentBlock])

  // Defesa estrutural: se o bloco ativo veio inválido/estranho mas o useMemo retornou algo,
  // ou se o array de cards não vier como array, a tela cai de volta para a home em vez de quebrar.
  const blockCards = Array.isArray(blockHeaderInfo?.cards) ? blockHeaderInfo.cards : []
  React.useEffect(() => {
    if (currentBlock && !VALID_MOBILE_BLOCKS.includes(currentBlock)) {
      goBackToHome()
    }
  }, [currentBlock])

  const safeBlockHeaderInfo = blockHeaderInfo ? { ...blockHeaderInfo, cards: blockCards } : null

  return (
    <div className="min-h-dvh bg-slate-900 text-slate-100 flex flex-col selection:bg-teal-500 selection:text-white">
      {/* Topbar com logo oficial em miniatura à esquerda + "RD Gestão" + "RD ENGENHARIA E SEGURANÇA" + Link Menu Principal + versão + logout */}
      <header className="sticky top-0 z-30 flex h-16 w-full items-center justify-between border-b border-slate-800 bg-[#0F172A]/95 px-4 backdrop-blur shadow-md">
        <div className="flex items-center gap-3">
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
              <button
                type="button"
                onClick={goBackToHome}
                className="text-xs font-semibold text-teal-400 hover:text-teal-300 underline underline-offset-2"
              >
                Menu Principal
              </button>
            </div>
            <span className="text-[10px] text-slate-400 font-medium truncate max-w-[200px]">
              {companyName}
            </span>
          </div>
        </div>

        {/* Versão do Build + Botão Logout */}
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

      {/* ========================================================================= */}
      {/* CENÁRIO A: DENTRO DE UM BLOCO (Página dedicada do bloco com grade/lista)  */}
      {/* ========================================================================= */}
      {safeBlockHeaderInfo ? (
        <main className="flex-1 flex flex-col p-4 pb-12 w-full space-y-4">
          {/* Barra de voltar ao nível anterior */}
          <div className="flex items-center justify-between pb-1 border-b border-slate-800">
            <button
              type="button"
              onClick={handleBlockBack}
              className="flex items-center gap-1.5 text-xs font-semibold text-teal-400 hover:text-teal-300 py-1"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>
                Voltar{' '}
                {['fiscal', 'financeiro', 'dprh', 'documentos'].includes(currentBlock || '')
                  ? 'ao Administrativo'
                  : currentBlock === 'veiculos'
                    ? 'ao Operacional'
                    : 'ao Menu'}
              </span>
            </button>
            <button
              type="button"
              onClick={goBackToHome}
              className="text-[11px] text-slate-400 hover:text-slate-200"
            >
              Tela Inicial
            </button>
          </div>

          {/* Cabeçalho do Bloco em Destaque (Título grande no topo como no desenho) */}
          <div className="pt-1">
            <h1 className="text-2xl font-black text-white tracking-tight flex items-center gap-2">
              {safeBlockHeaderInfo.title}
            </h1>
            <p className="text-xs text-slate-400 mt-0.5">{safeBlockHeaderInfo.sub}</p>
          </div>

          {/* Subitens em DUAS COLUNAS (grade 2 colunas — v0.0.1054): cards compactos
              (sem min-h, py-1, sem flex-1/auto-rows-fr para não esticar);
              letras, glifos de ícone e quebra de título em 2 linhas mantidos —
              só padding/margens internos e leading reduzidos. */}
          {safeBlockHeaderInfo.isGrid ? (
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              {safeBlockHeaderInfo.cards.map((card) => renderGridCard(card))}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              {safeBlockHeaderInfo.cards.map((card) => renderVerticalCard(card))}
            </div>
          )}

          {/* Rodapé fixo do bloco com atalhos de sistema (ancorado na base da viewport).
              !mt-auto: o space-y do main gera .space-y > * ~ * (especificidade 0,2,0) que
              sobrescreve .mt-auto (0,1,0) — sem o !, o rodapé nunca desce até o fundo. */}
          <div className="!mt-auto pt-6 border-t border-slate-800 space-y-2.5">
            {/* Assistente IA */}
            {!isContratadoPerfil && (
              <Link
                to="/assistente"
                className="w-full min-h-[96px] px-5 py-5 rounded-xl border border-teal-500/40 bg-gradient-to-r from-teal-950/60 to-slate-800 text-white flex items-center justify-between gap-4 shadow-sm hover:border-teal-400 transition-all active:scale-[0.99]"
              >
                <div className="flex items-center gap-4">
                  <div className="h-14 w-14 rounded-xl bg-teal-500/20 border border-teal-400/40 text-teal-300 flex items-center justify-center shrink-0">
                    <Sparkles className="h-7 w-7" />
                  </div>
                  <div className="flex flex-col">
                    <div className="flex items-center gap-2.5">
                      <span className="text-[0.7875rem] font-bold text-teal-200">
                        Assistente IA
                      </span>
                      <Badge
                        variant="outline"
                        className="text-xs px-2 py-0 border-teal-400 text-teal-300 bg-teal-950/50"
                      >
                        Agente
                      </Badge>
                    </div>
                  </div>
                </div>
                <ChevronRight className="h-6 w-6 text-teal-400 shrink-0" />
              </Link>
            )}

            {/* Sobre o Sistema */}
            <button
              type="button"
              onClick={() => setAboutOpen(true)}
              className="w-full min-h-[96px] px-5 py-5 rounded-xl border border-slate-700 bg-slate-800/50 hover:bg-slate-800 text-slate-200 flex items-center justify-between gap-4 shadow-sm transition-all text-left active:scale-[0.99]"
            >
              <div className="flex items-center gap-4">
                <div className="h-14 w-14 rounded-xl bg-slate-700/50 border border-slate-600 text-teal-400 flex items-center justify-center shrink-0">
                  <Info className="h-7 w-7" />
                </div>
                <span className="text-[0.7875rem] font-bold text-white">Sobre o Sistema</span>
              </div>
              <span className="text-xs bg-slate-900 text-teal-300 px-2.5 py-1 rounded font-mono border border-teal-500/30">
                v{BUILD_INFO.version}
              </span>
            </button>
          </div>
        </main>
      ) : (
        /* ========================================================================= */
        /* CENÁRIO B: TELA INICIAL (EXATAMENTE COMO O DESENHO "PAGINA INICIAL")      */
        /* 7 itens grandes verticais: Dashboard, Administrativo, Comercial,         */
        /* Operacional, Clientes, LGPD & Privacidade, Configurações + Rodapé fixo   */
        /* ========================================================================= */
        <main className="flex-1 flex flex-col p-4 pb-12 w-full space-y-2.5">
          {/* v0.0.1090: letras dos cards do menu principal −20% (pedido do usuário).
              Rodada atual: mais −20% sobre o valor anterior (×0.8 de novo):
              título 1.512rem × 0.8 = 1.2096rem | subtítulo 1.134rem × 0.8 = 0.9072rem.
              v0.0.1090: letras dos cards do rodapé −30% (×0.7): text-lg→0.7875rem,
              text-sm→0.6125rem, text-base→0.7rem, text-xs→0.525rem. Sem tocar em min-h/tile. */}
          {/* 1. Dashboard — "Visão consolidada da empresa" */}
          {canAccessModule('dashboard') && (
            <Link
              to="/dashboard"
              className="w-full px-6 py-1 rounded-xl border border-teal-500/50 bg-gradient-to-r from-teal-950/80 via-slate-800 to-slate-900 text-white flex items-center justify-between gap-4 shadow-sm hover:border-teal-400 active:scale-[0.99] transition-all"
            >
              <div className="flex items-center gap-5 min-w-0">
                <div className="h-11 w-11 rounded-xl bg-teal-500/20 border border-teal-400/40 text-teal-300 flex items-center justify-center shrink-0">
                  <LayoutDashboard className="h-11 w-11" />
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="text-[1.2096rem] font-bold text-white tracking-tight leading-none">
                    Dashboard
                  </span>
                  <span className="text-[0.9072rem] text-slate-400 font-medium truncate leading-none">
                    Visão consolidada da empresa
                  </span>
                </div>
              </div>
              <ChevronRight className="h-7 w-7 text-slate-500 shrink-0" />
            </Link>
          )}

          {/* 2. Administrativo — bloco que ABRE subitens (Fiscal, Financeiro, DP/RH, Documentos) */}
          {(canAccessModule('fiscal') ||
            canAccessModule('financeiro') ||
            canAccessModule('funcionarios')) && (
            <button
              type="button"
              onClick={() => openBlock('administrativo')}
              className="w-full px-6 py-1 rounded-xl border border-slate-700/80 bg-slate-800/80 hover:bg-slate-800 hover:border-slate-600 text-white flex items-center justify-between gap-4 shadow-sm active:scale-[0.99] transition-all text-left"
            >
              <div className="flex items-center gap-5 min-w-0">
                <div className="h-11 w-11 rounded-xl bg-emerald-500/20 border border-emerald-500/30 text-emerald-400 flex items-center justify-center shrink-0">
                  <DollarSign className="h-11 w-11" />
                </div>
                <div className="flex flex-col min-w-0">
                  <div className="flex items-center gap-2.5">
                    <span className="text-[1.2096rem] font-bold text-white tracking-tight leading-none">
                      Administrativo
                    </span>
                    {totalDprhAcervo > 0 && (
                      <span className="text-xs bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded font-mono font-semibold border border-emerald-500/30">
                        {totalDprhAcervo} doc{totalDprhAcervo > 1 ? 's' : ''}
                      </span>
                    )}
                  </div>
                  <span className="text-[0.9072rem] text-slate-400 font-medium truncate leading-none">
                    Fiscal, Financeiro, DP/RH e Documentos
                  </span>
                </div>
              </div>
              <ChevronRight className="h-7 w-7 text-slate-500 shrink-0" />
            </button>
          )}

          {/* 3. Comercial — bloco que ABRE subitens (Propostas, Contratos, Produtos, Serviços...) */}
          {(canAccessModule('propostas_contratos') || canAccessModule('produtos')) && (
            <button
              type="button"
              onClick={() => openBlock('comercial')}
              className="w-full px-6 py-1 rounded-xl border border-slate-700/80 bg-slate-800/80 hover:bg-slate-800 hover:border-slate-600 text-white flex items-center justify-between gap-4 shadow-sm active:scale-[0.99] transition-all text-left"
            >
              <div className="flex items-center gap-5 min-w-0">
                <div className="h-11 w-11 rounded-xl bg-sky-500/20 border border-sky-500/30 text-sky-400 flex items-center justify-center shrink-0">
                  <FileText className="h-11 w-11" />
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="text-[1.2096rem] font-bold text-white tracking-tight leading-none">
                    Comercial
                  </span>
                  <span className="text-[0.9072rem] text-slate-400 font-medium truncate leading-none">
                    Propostas, Contratos, Produtos, Serviços e Tabelas
                  </span>
                </div>
              </div>
              <ChevronRight className="h-7 w-7 text-slate-500 shrink-0" />
            </button>
          )}

          {/* 4. Operacional — bloco que ABRE subitens (Veículos/Frota, OS, Estoque, Fornecedores...) */}
          {(canAccessModule('ordens_servico') ||
            canAccessModule('frota') ||
            canAccessModule('estoque') ||
            canAccessModule('fornecedores')) && (
            <button
              type="button"
              onClick={() => openBlock('operacional')}
              className="w-full px-6 py-1 rounded-xl border border-slate-700/80 bg-slate-800/80 hover:bg-slate-800 hover:border-slate-600 text-white flex items-center justify-between gap-4 shadow-sm active:scale-[0.99] transition-all text-left"
            >
              <div className="flex items-center gap-5 min-w-0">
                <div className="h-11 w-11 rounded-xl bg-cyan-500/20 border border-cyan-500/30 text-cyan-400 flex items-center justify-center shrink-0">
                  <Truck className="h-11 w-11" />
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="text-[1.2096rem] font-bold text-white tracking-tight leading-none">
                    Operacional
                  </span>
                  <span className="text-[0.9072rem] text-slate-400 font-medium truncate leading-none">
                    Veículos/Frota, Ordens de Serviço, Estoque e Obras
                  </span>
                </div>
              </div>
              <ChevronRight className="h-7 w-7 text-slate-500 shrink-0" />
            </button>
          )}

          {/* 5. Clientes — "clientes" */}
          {canAccessModule('clientes') && (
            <Link
              to="/clientes"
              className="w-full px-6 py-1 rounded-xl border border-slate-700/80 bg-slate-800/70 hover:bg-slate-800 hover:border-slate-600 text-white flex items-center justify-between gap-4 shadow-sm active:scale-[0.99] transition-all"
            >
              <div className="flex items-center gap-5 min-w-0">
                <div className="h-11 w-11 rounded-xl bg-indigo-500/20 border border-indigo-500/30 text-indigo-400 flex items-center justify-center shrink-0">
                  <Users className="h-11 w-11" />
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="text-[1.2096rem] font-bold text-white tracking-tight leading-none">
                    Clientes
                  </span>
                  <span className="text-[0.9072rem] text-slate-400 font-medium truncate leading-none">
                    clientes
                  </span>
                </div>
              </div>
              <ChevronRight className="h-7 w-7 text-slate-500 shrink-0" />
            </Link>
          )}

          {/* 6. Configurações — bloco que ABRE subitens (mesma composição do sub-menu da sidebar web).
              O LGPD vive DENTRO dele: card "LGPD & Privacidade" abre o sub-bloco 'lgpd'. */}
          {canAccessModule('configuracoes') && (
            <button
              type="button"
              onClick={() => openBlock('configuracoes')}
              className="w-full px-6 py-1 rounded-xl border border-slate-700/80 bg-slate-800/90 hover:bg-slate-800 hover:border-slate-600 text-white flex items-center justify-between gap-4 shadow-sm active:scale-[0.99] transition-all text-left"
            >
              <div className="flex items-center gap-5 min-w-0">
                <div className="h-11 w-11 rounded-xl bg-slate-700/60 border border-slate-600 text-slate-300 flex items-center justify-center shrink-0">
                  <Settings className="h-11 w-11" />
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="text-[1.2096rem] font-bold text-white tracking-tight leading-none">
                    Configurações
                  </span>
                  <span className="text-[0.9072rem] text-slate-400 font-medium truncate leading-none">
                    Parâmetros, combinados e equipe
                  </span>
                </div>
              </div>
              <ChevronRight className="h-7 w-7 text-slate-500 shrink-0" />
            </button>
          )}

          {/* ========================================================================= */}
          {/* RODAPÉ FIXO DA TELA INICIAL (CONFORME O DESENHO "PAGINA INICIAL")         */}
          {/* Ancorado na base da viewport (mt-auto): menu no topo, sessão no rodapé   */}
          {/* ========================================================================= */}
          <div className="!mt-auto pt-3 space-y-2.5">
            {/* Assistente IA com badge "Agente" */}
            {!isContratadoPerfil && (
              <Link
                to="/assistente"
                className="w-full min-h-[96px] px-5 py-5 rounded-xl border border-teal-500/40 bg-gradient-to-r from-teal-950/60 to-slate-800 text-white flex items-center justify-between gap-4 shadow-sm hover:border-teal-400 transition-all active:scale-[0.99]"
              >
                <div className="flex items-center gap-4">
                  <div className="h-14 w-14 rounded-xl bg-teal-500/20 border border-teal-400/40 text-teal-300 flex items-center justify-center shrink-0">
                    <Sparkles className="h-7 w-7" />
                  </div>
                  <div className="flex flex-col">
                    <div className="flex items-center gap-2.5">
                      <span className="text-[0.7875rem] font-bold text-teal-200">
                        Assistente IA
                      </span>
                      <Badge
                        variant="outline"
                        className="text-xs px-2 py-0 border-teal-400 text-teal-300 bg-teal-950/50"
                      >
                        Agente
                      </Badge>
                    </div>
                    <span className="text-[0.6125rem] text-slate-400">
                      Comandos rápidos de propostas, OS e relatórios
                    </span>
                  </div>
                </div>
                <ChevronRight className="h-6 w-6 text-teal-400 shrink-0" />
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
                className="w-full min-h-[96px] px-5 py-5 rounded-xl border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 flex items-center justify-between gap-4 shadow-sm transition-all text-left active:scale-[0.99]"
              >
                <div className="flex items-center gap-4">
                  <div className="h-14 w-14 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-400 flex items-center justify-center shrink-0">
                    <Download className="h-7 w-7" />
                  </div>
                  <div className="flex flex-col">
                    <span className="text-[0.7875rem] font-bold text-amber-200">
                      Instalar aplicativo no celular
                    </span>
                    <span className="text-[0.6125rem] text-amber-400/80">
                      Acesso direto pela tela de início (PWA)
                    </span>
                  </div>
                </div>
                <span className="text-xs bg-amber-400/20 text-amber-300 px-2.5 py-1 rounded font-mono font-bold">
                  PWA
                </span>
              </button>
            )}

            {/* Sobre o Sistema com badge da versão do build */}
            <button
              type="button"
              onClick={() => setAboutOpen(true)}
              className="w-full min-h-[96px] px-5 py-5 rounded-xl border border-slate-700 bg-slate-800/50 hover:bg-slate-800 text-slate-200 flex items-center justify-between gap-4 shadow-sm transition-all text-left active:scale-[0.99]"
            >
              <div className="flex items-center gap-4">
                <div className="h-14 w-14 rounded-xl bg-slate-700/50 border border-slate-600 text-teal-400 flex items-center justify-center shrink-0">
                  <Info className="h-7 w-7" />
                </div>
                <div className="flex flex-col">
                  <span className="text-[0.7875rem] font-bold text-white">Sobre o Sistema</span>
                  <span className="text-[0.6125rem] text-slate-400">
                    Informações técnicas e versão do build
                  </span>
                </div>
              </div>
              <span className="text-xs bg-slate-900 text-teal-300 px-2.5 py-1 rounded font-mono border border-teal-500/30">
                v{BUILD_INFO.version}
              </span>
            </button>

            {/* Forçar atualização do sistema */}
            <button
              type="button"
              onClick={() => forceAppUpdate()}
              className="w-full min-h-[88px] px-5 py-4 rounded-xl border border-slate-700 bg-slate-800/40 hover:bg-slate-800 text-slate-300 flex items-center justify-between gap-4 shadow-sm transition-all text-left active:scale-[0.99]"
            >
              <div className="flex items-center gap-4">
                <div className="h-12 w-12 rounded-xl bg-slate-700/40 border border-slate-600 text-teal-400 flex items-center justify-center shrink-0">
                  <RefreshCw className="h-6 w-6" />
                </div>
                <div className="flex flex-col">
                  <span className="text-[0.7rem] font-bold text-white">
                    Forçar atualização do sistema
                  </span>
                  <span className="text-[0.525rem] text-slate-400">
                    Limpa caches e busca a versão mais recente
                  </span>
                </div>
              </div>
              <span className="text-xs bg-slate-900 text-teal-300 px-2.5 py-1 rounded font-mono border border-teal-500/30">
                Escape
              </span>
            </button>
          </div>

          {/* Perfil do Usuário e Botão Sair */}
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
                  <span className="text-[11px] text-teal-400 font-medium">
                    {nivelAcesso || role}
                  </span>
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
      )}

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
