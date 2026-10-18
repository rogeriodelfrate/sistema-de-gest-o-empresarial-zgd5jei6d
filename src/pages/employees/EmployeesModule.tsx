import React, { useState, useEffect, useMemo } from 'react'
import pb from '@/lib/pocketbase/client'
import {
  EmployeeModel,
  EmployeeCourseModel,
  EmployeeStatus,
  SancaoAdministrativa,
  SancaoTipo,
  HistoricoCargo,
  FeriasItem,
  BeneficioItem,
  BeneficioTipo,
  EmployeeItemModel,
  EmployeeAtestadoModel,
  EscalaSemanal,
} from '@/types/erp'
import {
  buildDefaultEscalaFromLegacy,
  calculateEscalaTotalHoras,
} from '@/services/timeClockService'
import { EscalaSemanalEditor } from '@/components/ponto/EscalaSemanalEditor'
import { EmployeeItemsDialog } from './EmployeeItemsDialog'
import { EmployeeAtestadosDialog } from './EmployeeAtestadosDialog'
import { CnhFinesModule } from '@/components/employees/CnhFinesModule'
import { EmployeeContractsReader } from '@/components/dprh/EmployeeContractsReader'
import {
  listPendingAssignmentsForEmployee,
  RhDocumentAssignmentModel,
} from '@/services/rhDocumentsService'
import { PartnerCompaniesTab } from '@/components/dprh/PartnerCompaniesTab'
import {
  PartnerCompanyModel,
  PartnerEmployeeModel,
  PartnerDocumentModel,
  UserModel,
  VehicleModel,
} from '@/types/erp'
import {
  listPartnerCompanies,
  listPartnerEmployees,
  listPartnerDocuments,
} from '@/services/partnerService'
import { formatCurrency, formatDate, formatCPFCNPJ } from '@/lib/formatters'
import { calculateCltVacation } from '@/lib/cltVacation'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { Checkbox } from '@/components/ui/checkbox'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/hooks/use-toast'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  Plus,
  Users,
  Award,
  Calendar,
  AlertTriangle,
  Edit2,
  Filter,
  ShieldAlert,
  Palmtree,
  Gift,
  History,
  Clock,
  ArrowRight,
  UserX,
  FileText,
  Trash2,
  CheckCircle,
  Shield,
  Wrench,
  Shirt,
  FileCheck,
  Car,
  MapPin,
  Navigation,
  Loader2,
  Building2,
} from 'lucide-react'
import { geocodeAddress } from '@/services/geolocationService'
import { captureCurrentCoordinates } from '@/services/timeClockService'
import { formatCEP } from '@/lib/formatters'
import { CepSmartInput } from '@/components/common/CepSmartInput'
import { CepAddressResult } from '@/services/cepService'
import { sortByNome } from '@/lib/sortUtils'
import { submitSancaoWorkflow } from '@/services/sanctionsWorkflowService'

// Tipos exatos de Sanção conforme Requisito 8:
const SANCOES_OPCOES: SancaoTipo[] = [
  'Advertência Verbal',
  'Advertência Escrita',
  'Suspensão',
  'Demissão sem Justa Causa',
  'Demissão com Justa Causa',
]

// Tipos exatos de Benefícios conforme Requisito 10:
const BENEFICIOS_OPCOES: BeneficioTipo[] = [
  'VT',
  'VR',
  'Combustível',
  'Ajuda de Custo',
  'Bolsa de Estudo',
]

/**
 * Calcula a duração legível em anos, meses e dias entre duas datas
 */
function formatRoleDuration(
  startDateStr: string | null | undefined,
  endDateStr: string | null | undefined,
): string {
  if (!startDateStr) return '—'
  const start = new Date(startDateStr.split('T')[0] + 'T00:00:00')
  if (isNaN(start.getTime())) return '—'

  const end = endDateStr ? new Date(endDateStr.split('T')[0] + 'T00:00:00') : new Date()
  if (isNaN(end.getTime())) return '—'

  if (end < start) {
    return '0 dias'
  }

  let years = end.getFullYear() - start.getFullYear()
  let months = end.getMonth() - start.getMonth()
  let days = end.getDate() - start.getDate()

  if (days < 0) {
    months -= 1
    const prevMonthLastDay = new Date(end.getFullYear(), end.getMonth(), 0).getDate()
    days += prevMonthLastDay
  }

  if (months < 0) {
    years -= 1
    months += 12
  }

  const parts: string[] = []
  if (years > 0) {
    parts.push(`${years} ${years === 1 ? 'ano' : 'anos'}`)
  }
  if (months > 0) {
    parts.push(`${months} ${months === 1 ? 'mês' : 'meses'}`)
  }
  if (days > 0 || parts.length === 0) {
    parts.push(`${days} ${days === 1 ? 'dia' : 'dias'}`)
  }

  return parts.join(', ')
}

export default function EmployeesModule() {
  const navigate = useNavigate()
  const { user, hasPermission, isAdmin, isGestor, isSupervisor, isCoordenador, isFuncionarioOnly } =
    useAuth()

  // Perfil com prerrogativas de gestão
  const isGestorOuLider = isAdmin || isGestor || isSupervisor || isCoordenador

  // REGRA: A edição de cadastros foi centralizada no DP/RH.
  // Na Área de Colaboradores, funcionários comuns ficam em modo SOMENTE CONSULTA
  // (consultam seus dados, históricos, documentos e confirmam ciência de EPIs).
  // A edição/criação direta nesta tela fica desativada (canEditEmployees = false).
  const canEditEmployees = false

  // Se o usuário pode ver todos os históricos ou apenas o próprio
  const canViewAllHistories =
    isAdmin || isGestor || isSupervisor || isCoordenador || canEditEmployees

  // Aba Mestre: "Funcionários" vs "Contratados (Terceirizados)"
  const [masterTab, setMasterTab] = useState<'funcionarios' | 'terceirizados'>('funcionarios')

  const [employees, setEmployees] = useState<EmployeeModel[]>([])
  const [partnerCompanies, setPartnerCompanies] = useState<PartnerCompanyModel[]>([])
  const [partnerEmployees, setPartnerEmployees] = useState<PartnerEmployeeModel[]>([])
  const [partnerDocuments, setPartnerDocuments] = useState<PartnerDocumentModel[]>([])
  const [fullSystemUsers, setFullSystemUsers] = useState<UserModel[]>([])
  const [systemUsers, setSystemUsers] = useState<
    Array<{ id: string; name: string; email: string }>
  >([])
  const [employeeItems, setEmployeeItems] = useState<EmployeeItemModel[]>([])
  const [employeeAtestados, setEmployeeAtestados] = useState<EmployeeAtestadoModel[]>([])

  // Diálogos novos: EPIs, Ferramentas/Uniformes, Atestados
  const [itemsDialogOpen, setItemsDialogOpen] = useState(false)
  const [itemsDialogMode, setItemsDialogMode] = useState<'epi' | 'tools_uniforms'>('epi')
  const [selectedEmpForItems, setSelectedEmpForItems] = useState<EmployeeModel | null>(null)

  const [atestadosDialogOpen, setAtestadosDialogOpen] = useState(false)
  const [selectedEmpForAtestados, setSelectedEmpForAtestados] = useState<EmployeeModel | null>(null)
  const [courses, setCourses] = useState<EmployeeCourseModel[]>([])
  const [loading, setLoading] = useState(true)

  // Departamentos cadastrados (Item 3)
  interface DeptItem {
    id: string
    nome: string
    codigo?: string
    cor?: string
    ativo?: boolean
  }
  const [departmentsList, setDepartmentsList] = useState<DeptItem[]>([])
  const deptMap = useMemo(() => {
    const map = new Map<string, DeptItem>()
    departmentsList.forEach((d) => map.set(d.id, d))
    return map
  }, [departmentsList])

  // Filtro de status na listagem: 'Todos' | 'Ativo' | 'Férias' | 'Desligado' (Requisito 6)
  const [statusFilter, setStatusFilter] = useState<'Todos' | 'Ativo' | 'Férias' | 'Desligado'>(
    'Todos',
  )
  const [searchTerm, setSearchTerm] = useState('')
  const [activeTab, setActiveTab] = useState<
    'funcionarios' | 'cursos' | 'multas-cnh' | 'contratos'
  >('funcionarios')
  const [pendingDocsCount, setPendingDocsCount] = useState<number>(0)
  const [vehicles, setVehicles] = useState<VehicleModel[]>([])

  // Dialog Funcionário
  const [empDialogOpen, setEmpDialogOpen] = useState(false)
  const [editingEmp, setEditingEmp] = useState<EmployeeModel | null>(null)

  // Dialog Curso/Treinamento
  const [courseDialogOpen, setCourseDialogOpen] = useState(false)
  const [editingCourse, setEditingCourse] = useState<EmployeeCourseModel | null>(null)

  // Dialog Sanção Administrativa (Requisito 8)
  const [sancaoDialogOpen, setSancaoDialogOpen] = useState(false)
  const [selectedEmpForSancao, setSelectedEmpForSancao] = useState<EmployeeModel | null>(null)
  const [sancaoForm, setSancaoForm] = useState<{
    tipo: SancaoTipo
    data: string
    motivo: string
    duracao: string
  }>({
    tipo: 'Advertência Verbal',
    data: new Date().toISOString().split('T')[0],
    motivo: '',
    duracao: '',
  })

  // Dialog Férias (Requisito 9)
  const [feriasDialogOpen, setFeriasDialogOpen] = useState(false)
  const [selectedEmpForFerias, setSelectedEmpForFerias] = useState<EmployeeModel | null>(null)
  const [feriasForm, setFeriasForm] = useState<{
    data_inicio: string
    data_fim: string
    dias: number
    status: 'Programada' | 'Concedida' | 'Cancelada'
    observacao: string
  }>({
    data_inicio: new Date().toISOString().split('T')[0],
    data_fim: '',
    dias: 30,
    status: 'Programada',
    observacao: '',
  })

  // Dialog Detalhes/Histórico do Funcionário
  const [detailsDialogOpen, setDetailsDialogOpen] = useState(false)
  const [selectedEmpForDetails, setSelectedEmpForDetails] = useState<EmployeeModel | null>(null)

  // Estado para confirmação de exclusão de sanção
  const [sancaoToDelete, setSancaoToDelete] = useState<{
    employeeId: string
    sancaoId: string
    sancaoTipo: string
    sancaoData: string
    employeeNome?: string
  } | null>(null)
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)
  const [deletingSancao, setDeletingSancao] = useState(false)

  const { toast } = useToast()

  // Formulário do Funcionário (inclui datas de admissão, desligamento, status e benefícios)
  const [empForm, setEmpForm] = useState<{
    nome: string
    cargo: string
    cpf: string
    rg: string
    email: string
    telefone: string
    tipo_contrato: 'CLT' | 'PJ' | 'Estágio' | 'Terceirizado' | 'Contratado'
    cnpj: string
    nao_provisionar_ferias_13: boolean
    salario_base: number
    jornada_semanal: number
    horario_trabalho: string
    banco_horas_saldo: number
    folgas_trabalhadas: number
    data_admissao: string
    data_desligamento: string
    status: EmployeeStatus
    observacoes: string
    userId: string
    cnh_numero: string
    cnh_categoria: string
    cnh_validade: string
    departamento: string // ID do departamento (Item 3)
    data_mudanca_cargo: string // Data real (retroativa) caso haja alteração de cargo
    beneficios: BeneficioItem[]
    escala_semanal: EscalaSemanal
    endereco_rua: string
    endereco_numero: string
    endereco_complemento: string
    endereco_bairro: string
    endereco_cidade: string
    endereco_uf: string
    endereco_cep: string
    latitude?: number
    longitude?: number
  }>({
    nome: '',
    cargo: '',
    cpf: '',
    rg: '',
    email: '',
    telefone: '',
    tipo_contrato: 'CLT',
    cnpj: '',
    nao_provisionar_ferias_13: false,
    salario_base: 0,
    jornada_semanal: 44,
    horario_trabalho: '08:00 às 17:48 (Seg a Sex)',
    banco_horas_saldo: 0,
    folgas_trabalhadas: 0,
    data_admissao: '',
    data_desligamento: '',
    status: 'Ativo',
    observacoes: '',
    userId: '',
    cnh_numero: '',
    cnh_categoria: '',
    departamento: '',
    cnh_validade: '',
    data_mudanca_cargo: '',
    beneficios: [],
    escala_semanal: buildDefaultEscalaFromLegacy(),
    endereco_rua: '',
    endereco_numero: '',
    endereco_complemento: '',
    endereco_bairro: '',
    endereco_cidade: '',
    endereco_uf: 'SP',
    endereco_cep: '',
    latitude: undefined,
    longitude: undefined,
  })
  const [fetchingEmpGeo, setFetchingEmpGeo] = useState(false)
  const [capturingEmpGps, setCapturingEmpGps] = useState(false)

  // Geocodificação automática via OpenStreetMap / Nominatim para residência do funcionário
  const triggerEmpGeocoding = async (paramsOverride?: {
    logradouro?: string
    numero?: string
    bairro?: string
    cidade?: string
    uf?: string
    cep?: string
  }) => {
    const params = paramsOverride || {
      logradouro: empForm.endereco_rua,
      numero: empForm.endereco_numero,
      bairro: empForm.endereco_bairro,
      cidade: empForm.endereco_cidade,
      uf: empForm.endereco_uf,
      cep: empForm.endereco_cep,
    }

    if (!params.logradouro && !params.cep && !params.cidade) {
      return
    }

    setFetchingEmpGeo(true)
    try {
      const geo = await geocodeAddress(params)
      if (geo) {
        setEmpForm((prev) => ({
          ...prev,
          latitude: geo.latitude,
          longitude: geo.longitude,
        }))
        toast({
          title: 'Coordenadas da residência obtidas',
          description: `Lat: ${geo.latitude.toFixed(5)}, Lon: ${geo.longitude.toFixed(5)}`,
        })
      }
    } catch (err) {
      console.warn('Geocodificação de funcionário falhou:', err)
    } finally {
      setFetchingEmpGeo(false)
    }
  }

  // Captura manual de coordenadas pelo GPS do aparelho para o funcionário
  const handleCaptureEmpGps = async () => {
    setCapturingEmpGps(true)
    try {
      const res = await captureCurrentCoordinates()
      if (res.withoutGeo || res.latitude == null || res.longitude == null) {
        toast({
          title: 'Não foi possível capturar GPS',
          description: res.error || 'Verifique as permissões de localização no navegador.',
          variant: 'destructive',
        })
      } else {
        setEmpForm((prev) => ({
          ...prev,
          latitude: res.latitude,
          longitude: res.longitude,
        }))
        toast({
          title: 'GPS capturado com sucesso!',
          description: `Lat: ${res.latitude.toFixed(5)}, Lon: ${res.longitude.toFixed(5)} (±${Math.round(res.accuracy || 0)}m)`,
        })
      }
    } catch (err: any) {
      toast({
        title: 'Erro ao capturar GPS',
        description: err?.message || 'Falha ao acessar sensores de localização.',
        variant: 'destructive',
      })
    } finally {
      setCapturingEmpGps(false)
    }
  }

  // Estado para alteração de status de férias no histórico (Requisito: Alterar estado de férias passadas)
  const [feriasStatusDialogOpen, setFeriasStatusDialogOpen] = useState(false)
  const [editingFeriasItem, setEditingFeriasItem] = useState<{
    item: FeriasItem
    employeeId: string
    newStatus: 'Programada' | 'Concedida' | 'Cancelada'
  } | null>(null)
  const [savingFeriasStatus, setSavingFeriasStatus] = useState(false)

  // Estado para edição direta de item do histórico de cargos (Requisito 3)
  const [editingRoleItem, setEditingRoleItem] = useState<{
    id: string
    data: string
    cargo_de: string
    cargo_para: string
    observacao: string
  } | null>(null)
  const [roleEditDialogOpen, setRoleEditDialogOpen] = useState(false)

  // Handlers para editar item do histórico de cargos
  const handleOpenEditRoleItem = (hc: HistoricoCargo) => {
    if (!canEditEmployees) {
      toast({
        title: 'Acesso Restrito',
        description: 'Apenas administradores e gestores podem alterar registros de cargos.',
        variant: 'destructive',
      })
      return
    }
    setEditingRoleItem({
      id: hc.id,
      data: hc.data ? hc.data.split('T')[0] : '',
      cargo_de: hc.cargo_de,
      cargo_para: hc.cargo_para,
      observacao: hc.observacao || '',
    })
    setRoleEditDialogOpen(true)
  }

  const handleSaveRoleItem = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedEmpForDetails || !editingRoleItem) return

    if (!editingRoleItem.data) {
      toast({
        title: 'Atenção',
        description: 'Informe a data real de vigência da mudança de cargo.',
        variant: 'destructive',
      })
      return
    }

    try {
      const historicoAtual: HistoricoCargo[] = Array.isArray(selectedEmpForDetails.historico_cargos)
        ? [...selectedEmpForDetails.historico_cargos]
        : []

      const novoHistorico = historicoAtual.map((h) => {
        if (h.id === editingRoleItem.id) {
          return {
            ...h,
            data: editingRoleItem.data,
            cargo_de: editingRoleItem.cargo_de.trim(),
            cargo_para: editingRoleItem.cargo_para.trim(),
            observacao: editingRoleItem.observacao.trim(),
            atualizado_em: new Date().toISOString(),
          }
        }
        return h
      })

      // Ordenar cronologicamente por data
      novoHistorico.sort((a, b) => new Date(a.data).getTime() - new Date(b.data).getTime())

      await pb.collection('employees').update(selectedEmpForDetails.id, {
        historico_cargos: novoHistorico,
      })

      // Atualiza funcionário em detalhes e na listagem
      setSelectedEmpForDetails((prev) =>
        prev ? { ...prev, historico_cargos: novoHistorico } : prev,
      )
      setEmployees((prev) =>
        prev.map((e) =>
          e.id === selectedEmpForDetails.id ? { ...e, historico_cargos: novoHistorico } : e,
        ),
      )

      toast({
        title: 'Histórico de cargo atualizado!',
        description: 'Data e cargos salvos com sucesso.',
      })
      setRoleEditDialogOpen(false)
    } catch (err: any) {
      console.error(err)
      toast({
        title: 'Erro ao atualizar histórico',
        description: err?.message,
        variant: 'destructive',
      })
    }
  }

  const handleDeleteRoleItem = async (itemId: string) => {
    if (!selectedEmpForDetails) return
    if (!window.confirm('Deseja realmente remover esta alteração do histórico de cargos?')) return

    try {
      const historicoAtual: HistoricoCargo[] = Array.isArray(selectedEmpForDetails.historico_cargos)
        ? [...selectedEmpForDetails.historico_cargos]
        : []

      const novoHistorico = historicoAtual.filter((h) => h.id !== itemId)

      await pb.collection('employees').update(selectedEmpForDetails.id, {
        historico_cargos: novoHistorico,
      })

      setSelectedEmpForDetails((prev) =>
        prev ? { ...prev, historico_cargos: novoHistorico } : prev,
      )
      setEmployees((prev) =>
        prev.map((e) =>
          e.id === selectedEmpForDetails.id ? { ...e, historico_cargos: novoHistorico } : e,
        ),
      )

      toast({
        title: 'Item removido',
        description: 'Mudança de cargo removida do histórico.',
      })
    } catch (err: any) {
      toast({
        title: 'Erro ao excluir item',
        description: err?.message,
        variant: 'destructive',
      })
    }
  }

  // Formulário do Curso
  const [courseForm, setCourseForm] = useState({
    funcionario: '',
    nome_curso: '',
    instituicao: '',
    data_conclusao: new Date().toISOString().split('T')[0],
    data_validade: '',
    carga_horaria: 16,
    numero_certificado: '',
    status: 'Válido' as any,
    observacoes: '',
  })

  const loadPartnerData = async () => {
    try {
      const companies = await listPartnerCompanies()
      setPartnerCompanies(companies)

      const [allEmps, allDocs] = await Promise.all([
        pb
          .collection('partner_employees')
          .getFullList<PartnerEmployeeModel>({ sort: 'nome_completo', requestKey: null })
          .catch(() => [] as PartnerEmployeeModel[]),
        pb
          .collection('partner_documents')
          .getFullList<PartnerDocumentModel>({
            sort: '-created',
            expand: 'colaborador,empresa',
            requestKey: null,
          })
          .catch(() => [] as PartnerDocumentModel[]),
      ])
      setPartnerEmployees(sortByNome(allEmps, (e) => e.nome_completo))
      setPartnerDocuments(allDocs)
    } catch (err) {
      console.error('Erro ao carregar dados de parceiras:', err)
    }
  }

  const loadData = async () => {
    try {
      setLoading(true)
      const [eRes, cRes, itemsRes, atestRes, uRes, vRes, dRes] = await Promise.all([
        pb.collection('employees').getFullList<EmployeeModel>({ sort: 'nome' }),
        pb.collection('employee_courses').getFullList<EmployeeCourseModel>({
          sort: 'data_validade',
          expand: 'funcionario',
        }),
        pb
          .collection('employee_items')
          .getFullList<EmployeeItemModel>({
            sort: '-data_entrega',
            expand: 'funcionario',
          })
          .catch(() => [] as EmployeeItemModel[]),
        pb
          .collection('employee_atestados')
          .getFullList<EmployeeAtestadoModel>({
            sort: '-data_emissao',
            expand: 'funcionario',
          })
          .catch(() => [] as EmployeeAtestadoModel[]),
        pb
          .collection('users')
          .getFullList<UserModel>({ sort: 'name' })
          .then((list) => sortByNome(list, (u) => u.name || u.email))
          .catch(() => [] as UserModel[]),
        pb
          .collection('vehicles')
          .getFullList<VehicleModel>({ sort: 'modelo,placa' })
          .then((list) =>
            sortByNome(
              list,
              (v) =>
                `${(v as any)?.marca_modelo || (v as any)?.modelo || ''} ${v?.placa || ''}`.trim() ||
                v.placa,
            ),
          )
          .catch(() => [] as VehicleModel[]),
        pb
          .collection('departments')
          .getFullList<DeptItem>({ sort: 'created' })
          .catch(() => [] as DeptItem[]),
      ])
      setEmployees(sortByNome(eRes, (emp) => emp.nome))
      setDepartmentsList(dRes || [])
      setCourses(cRes)
      setEmployeeItems(itemsRes)
      setEmployeeAtestados(atestRes)
      setFullSystemUsers(uRes)
      setSystemUsers(uRes.map((u) => ({ id: u.id, name: u.name || '', email: u.email || '' })))
      setVehicles(vRes)
      if (eRes.length > 0 && !courseForm.funcionario) {
        setCourseForm((prev) => ({ ...prev, funcionario: eRes[0].id }))
      }

      await loadPartnerData()
    } catch (err) {
      console.error(err)
      toast({
        title: 'Erro',
        description: 'Falha ao carregar dados de funcionários.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  // Determina o funcionário logado vinculado (via campo user na collection employees)
  const loggedEmployee = useMemo(() => {
    if (!user) return null
    return (
      employees.find((e) => e.user === user.id) ||
      employees.find(
        (e) => e.email && user.email && e.email.toLowerCase() === user.email.toLowerCase(),
      ) ||
      null
    )
  }, [employees, user])

  // Busca de contratos/manuais pendentes do funcionário logado
  useEffect(() => {
    if (!loggedEmployee?.id) return
    let active = true
    listPendingAssignmentsForEmployee(loggedEmployee.id)
      .then((res) => {
        if (!active) return
        const count = res.filter((r) => r.status === 'pendente').length
        setPendingDocsCount(count)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [loggedEmployee?.id])

  // Filtragem de funcionários: Perfil "Funcionário" só vê a própria ficha em modo leitura
  const filteredEmployees = useMemo(() => {
    let baseList = employees

    if (isFuncionarioOnly) {
      if (loggedEmployee) {
        baseList = [loggedEmployee]
      } else {
        baseList = employees.filter(
          (emp) =>
            emp.user === user?.id ||
            (emp.email && user?.email && emp.email.toLowerCase() === user.email.toLowerCase()),
        )
      }
    }

    const filtered = baseList.filter((emp) => {
      // Filtro de status exato: Ativo, Férias, Desligado ou Todos
      if (statusFilter !== 'Todos' && emp.status !== statusFilter) {
        return false
      }
      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase()
        const matchName = emp.nome?.toLowerCase().includes(term)
        const matchCargo = emp.cargo?.toLowerCase().includes(term)
        const matchCpf = emp.cpf?.includes(term)
        return matchName || matchCargo || matchCpf
      }
      return true
    })

    return sortByNome(filtered, (emp) => emp.nome)
  }, [employees, isFuncionarioOnly, loggedEmployee, user, statusFilter, searchTerm])

  // Contadores de status para visualização rápida
  const statusCounts = useMemo(() => {
    const counts = {
      total: employees.length,
      ativo: employees.filter((e) => e.status === 'Ativo').length,
      ferias: employees.filter((e) => e.status === 'Férias').length,
      desligado: employees.filter((e) => e.status === 'Desligado').length,
    }
    return counts
  }, [employees])

  // ==========================================
  // HANDLERS: FUNCIONÁRIO
  // ==========================================
  const handleOpenEmpDialog = (emp?: EmployeeModel) => {
    if (emp) {
      setEditingEmp(emp)
      // Carregar benefícios existentes ou inicializar lista vazia
      const benefs: BeneficioItem[] = Array.isArray(emp.beneficios) ? emp.beneficios : []

      setEmpForm({
        nome: emp.nome || '',
        cargo: emp.cargo || '',
        cpf: emp.cpf || '',
        rg: emp.rg || '',
        email: emp.email || '',
        telefone: emp.telefone || '',
        tipo_contrato: emp.tipo_contrato || 'CLT',
        cnpj: emp.cnpj || '',
        nao_provisionar_ferias_13: !!emp.nao_provisionar_ferias_13,
        salario_base: emp.salario_base || 0,
        jornada_semanal: emp.jornada_semanal || 44,
        horario_trabalho: emp.horario_trabalho || '08:00 às 17:48 (Seg a Sex)',
        banco_horas_saldo: emp.banco_horas_saldo || 0,
        folgas_trabalhadas: emp.folgas_trabalhadas || 0,
        data_admissao: emp.data_admissao ? emp.data_admissao.split('T')[0] : '',
        data_desligamento: emp.data_desligamento ? emp.data_desligamento.split('T')[0] : '',
        status: emp.status === 'Férias' || emp.status === 'Desligado' ? emp.status : 'Ativo',
        observacoes: emp.observacoes || '',
        userId: emp.user || '',
        cnh_numero: emp.cnh_numero || '',
        cnh_categoria: emp.cnh_categoria || '',
        departamento: emp.departamento || '',
        cnh_validade: emp.cnh_validade ? emp.cnh_validade.split('T')[0] : '',
        data_mudanca_cargo: new Date().toISOString().split('T')[0],
        beneficios: benefs,
        escala_semanal:
          emp.escala_semanal ||
          buildDefaultEscalaFromLegacy(
            emp.jornada_entrada_padrao || '08:00',
            emp.jornada_saida_padrao || '17:48',
            emp.jornada_intervalo_minutos || 60,
          ),
        endereco_rua: emp.endereco_rua || '',
        endereco_numero: emp.endereco_numero || '',
        endereco_complemento: emp.endereco_complemento || '',
        endereco_bairro: emp.endereco_bairro || '',
        endereco_cidade: emp.endereco_cidade || '',
        endereco_uf: emp.endereco_uf || 'SP',
        endereco_cep: emp.endereco_cep || '',
        latitude: typeof emp.latitude === 'number' ? emp.latitude : undefined,
        longitude: typeof emp.longitude === 'number' ? emp.longitude : undefined,
      })
    } else {
      setEditingEmp(null)
      setEmpForm({
        nome: '',
        cargo: '',
        cpf: '',
        rg: '',
        email: '',
        telefone: '',
        tipo_contrato: 'CLT',
        cnpj: '',
        nao_provisionar_ferias_13: false,
        salario_base: 0,
        jornada_semanal: 44,
        horario_trabalho: '08:00 às 17:48 (Seg a Sex)',
        banco_horas_saldo: 0,
        folgas_trabalhadas: 0,
        data_admissao: new Date().toISOString().split('T')[0],
        data_desligamento: '',
        status: 'Ativo',
        observacoes: '',
        userId: '',
        cnh_numero: '',
        cnh_categoria: '',
        departamento: '',
        cnh_validade: '',
        data_mudanca_cargo: new Date().toISOString().split('T')[0],
        beneficios: [],
        escala_semanal: buildDefaultEscalaFromLegacy(),
        endereco_rua: '',
        endereco_numero: '',
        endereco_complemento: '',
        endereco_bairro: '',
        endereco_cidade: '',
        endereco_uf: 'SP',
        endereco_cep: '',
        latitude: undefined,
        longitude: undefined,
      })
    }
    setEmpDialogOpen(true)
  }

  // Alternar benefício selecionado
  const toggleBeneficio = (tipo: BeneficioTipo) => {
    setEmpForm((prev) => {
      const exists = prev.beneficios.find((b) => b.tipo === tipo)
      if (exists) {
        return {
          ...prev,
          beneficios: prev.beneficios.filter((b) => b.tipo !== tipo),
        }
      } else {
        const novo: BeneficioItem = {
          id: Math.random().toString(36).substring(2, 9),
          tipo,
          ativo: true,
          finalidade: tipo === 'Ajuda de Custo' ? '' : undefined,
          curso: tipo === 'Bolsa de Estudo' ? '' : undefined,
          duracao: tipo === 'Bolsa de Estudo' ? '' : undefined,
        }
        return {
          ...prev,
          beneficios: [...prev.beneficios, novo],
        }
      }
    })
  }

  const updateBeneficioField = (tipo: BeneficioTipo, field: keyof BeneficioItem, value: any) => {
    setEmpForm((prev) => ({
      ...prev,
      beneficios: prev.beneficios.map((b) => (b.tipo === tipo ? { ...b, [field]: value } : b)),
    }))
  }

  const handleSaveEmp = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!empForm.nome.trim() || !empForm.cargo.trim()) {
      toast({
        title: 'Atenção',
        description: 'Nome e cargo são obrigatórios.',
        variant: 'destructive',
      })
      return
    }

    try {
      // Se status for Desligado e não tiver data_desligamento preenchida, preencher com a data atual se vazia
      let finalDataDesligamento = empForm.data_desligamento
      if (empForm.status === 'Desligado' && !finalDataDesligamento) {
        finalDataDesligamento = new Date().toISOString().split('T')[0]
      } else if (empForm.status !== 'Desligado' && !empForm.data_desligamento) {
        finalDataDesligamento = ''
      }

      const payload: any = {
        nome: empForm.nome.trim(),
        cargo: empForm.cargo.trim(),
        cpf: empForm.cpf.trim(),
        rg: empForm.rg.trim(),
        email: empForm.email.trim(),
        telefone: empForm.telefone.trim(),
        tipo_contrato: empForm.tipo_contrato,
        cnpj: empForm.tipo_contrato === 'PJ' ? empForm.cnpj.trim() : '',
        nao_provisionar_ferias_13: !!empForm.nao_provisionar_ferias_13,
        salario_base: empForm.salario_base || 0,
        jornada_semanal: empForm.jornada_semanal || 44,
        horario_trabalho: empForm.horario_trabalho.trim(),
        banco_horas_saldo: empForm.banco_horas_saldo || 0,
        folgas_trabalhadas: empForm.folgas_trabalhadas || 0,
        data_admissao: empForm.data_admissao || null,
        data_desligamento: finalDataDesligamento || null,
        status: empForm.status,
        observacoes: empForm.observacoes || '',
        user: empForm.userId || null,
        departamento: empForm.departamento || null,
        cnh_numero: empForm.cnh_numero.trim() || null,
        cnh_categoria: empForm.cnh_categoria.trim() || null,
        cnh_validade: empForm.cnh_validade || null,
        beneficios: empForm.beneficios,
        escala_semanal: empForm.escala_semanal,
        endereco_rua: empForm.endereco_rua.trim(),
        endereco_numero: empForm.endereco_numero.trim(),
        endereco_complemento: empForm.endereco_complemento.trim(),
        endereco_bairro: empForm.endereco_bairro.trim(),
        endereco_cidade: empForm.endereco_cidade.trim(),
        endereco_uf: empForm.endereco_uf.trim().toUpperCase(),
        endereco_cep: empForm.endereco_cep.trim(),
        latitude: empForm.latitude,
        longitude: empForm.longitude,
      }

      // Requisito 7: Mudança de cargo no formato "de > para" guardado no histórico
      if (editingEmp) {
        const cargoAntigo = (editingEmp.cargo || '').trim()
        const cargoNovo = empForm.cargo.trim()

        if (cargoAntigo && cargoNovo && cargoAntigo.toLowerCase() !== cargoNovo.toLowerCase()) {
          const historicoExistente: HistoricoCargo[] = Array.isArray(editingEmp.historico_cargos)
            ? [...editingEmp.historico_cargos]
            : []

          const dataReal = empForm.data_mudanca_cargo || new Date().toISOString().split('T')[0]
          const novaMudanca: HistoricoCargo = {
            id: Math.random().toString(36).substring(2, 9),
            data: dataReal,
            cargo_de: cargoAntigo,
            cargo_para: cargoNovo,
            observacao: `Alterado em ${new Date().toLocaleDateString('pt-BR')}`,
            atualizado_em: new Date().toISOString(),
          }

          payload.historico_cargos = [...historicoExistente, novaMudanca]
        }

        // Item C: Rotina de repropagação ao mudar tipo de contrato
        // se editingEmp.tipo_contrato !== empForm.tipo_contrato
        const mudouTipoContrato = editingEmp.tipo_contrato !== empForm.tipo_contrato
        const mudouParaContratado = mudouTipoContrato && empForm.tipo_contrato === 'Contratado'
        const mudouDeContratadoParaClt =
          mudouTipoContrato &&
          editingEmp.tipo_contrato === 'Contratado' &&
          empForm.tipo_contrato !== 'Contratado'

        if (mudouParaContratado) {
          // Forçar escala_semanal para regime 'livre' (carga 0h)
          const escalaLivre = {
            domingo: { trabalha: false, entrada: '', saida: '', intervaloMinutos: 0 },
            segunda: { trabalha: false, entrada: '', saida: '', intervaloMinutos: 0 },
            terca: { trabalha: false, entrada: '', saida: '', intervaloMinutos: 0 },
            quarta: { trabalha: false, entrada: '', saida: '', intervaloMinutos: 0 },
            quinta: { trabalha: false, entrada: '', saida: '', intervaloMinutos: 0 },
            sexta: { trabalha: false, entrada: '', saida: '', intervaloMinutos: 0 },
            sabado: { trabalha: false, entrada: '', saida: '', intervaloMinutos: 0 },
            tipo_regime: 'livre' as const,
          }
          payload.escala_semanal = escalaLivre
          payload.jornada_semanal = 0

          // Inativar registros de férias existentes (marcar inativa_contratado = true — NÃO deletar, preservar histórico)
          const feriasAtuais: FeriasItem[] = Array.isArray(editingEmp.historico_ferias)
            ? [...editingEmp.historico_ferias]
            : []
          if (feriasAtuais.length > 0) {
            payload.historico_ferias = feriasAtuais.map((f) => ({
              ...f,
              inativa_contratado: true,
            }))
          }

          // Congelar/invalidar apurações subsequentes de banco de horas sem apagar batidas de ponto
          payload.banco_horas_saldo = 0
          payload.folgas_trabalhadas = 0

          // Se tiver vínculo com usuário, cancelar movimentações de banco de horas pendentes
          const userVinculado = editingEmp.user || empForm.userId
          if (userVinculado) {
            try {
              const pendentes = await pb.collection('time_bank_movements').getFullList({
                filter: `funcionario = "${userVinculado}" && status_liquidacao = "pendente"`,
                requestKey: null,
              })
              for (const mov of pendentes) {
                await pb.collection('time_bank_movements').update(mov.id, {
                  status_liquidacao: 'compensado',
                  observacao:
                    `${mov.observacao || ''} [Congelado: transição para regime Contratado/Empreitada]`.trim(),
                })
              }
            } catch (bhErr) {
              console.warn('Aviso ao congelar movimentações de banco de horas:', bhErr)
            }
          }

          await pb.collection('employees').update(editingEmp.id, payload)
          toast({
            title: 'Relação alterada para Contratado',
            description:
              'Relação alterada para Contratado: escala redefinida para Livre, programação de férias inativada e OSs configuradas para Mão de Obra Terceirizada.',
          })
        } else if (mudouDeContratadoParaClt) {
          // Mudou DE 'Contratado' para CLT/efetivo: restaurar escala padrão 44h comerciais e reabilitar esteira de férias CLT
          if (!payload.escala_semanal || payload.escala_semanal.tipo_regime === 'livre') {
            payload.escala_semanal = buildDefaultEscalaFromLegacy('08:00', '17:48', 60)
            payload.jornada_semanal = payload.jornada_semanal || 44
          }
          // Reabilitar esteira de férias CLT (desmarcar inativa_contratado)
          const feriasAtuais: FeriasItem[] = Array.isArray(editingEmp.historico_ferias)
            ? [...editingEmp.historico_ferias]
            : []
          if (feriasAtuais.length > 0) {
            payload.historico_ferias = feriasAtuais.map((f) => ({
              ...f,
              inativa_contratado: false,
            }))
          }

          await pb.collection('employees').update(editingEmp.id, payload)
          toast({
            title: 'Regime CLT / Efetivo restaurado',
            description:
              'Escala semanal padrão 44h redefinida e esteira de férias CLT reabilitada com sucesso.',
          })
        } else {
          await pb.collection('employees').update(editingEmp.id, payload)
          toast({ title: 'Funcionário atualizado com sucesso!' })
        }
      } else {
        await pb.collection('employees').create(payload)
        toast({ title: 'Funcionário cadastrado com sucesso!' })
      }

      setEmpDialogOpen(false)
      loadData()
    } catch (err: any) {
      console.error(err)
      toast({
        title: 'Erro ao salvar funcionário',
        description: err?.message || 'Verifique os dados informados.',
        variant: 'destructive',
      })
    }
  }

  // Alteração rápida de status na listagem (Requisito 5)
  const handleQuickStatusChange = async (emp: EmployeeModel, newStatus: EmployeeStatus) => {
    try {
      const updateData: any = { status: newStatus }
      if (newStatus === 'Desligado' && !emp.data_desligamento) {
        updateData.data_desligamento = new Date().toISOString().split('T')[0]
      }
      await pb.collection('employees').update(emp.id, updateData)
      toast({
        title: 'Status atualizado',
        description: `${emp.nome} agora está "${newStatus}".`,
      })
      // Atualiza localmente
      setEmployees((prev) => prev.map((e) => (e.id === emp.id ? { ...e, ...updateData } : e)))
    } catch (err: any) {
      toast({
        title: 'Erro ao atualizar status',
        description: err?.message,
        variant: 'destructive',
      })
    }
  }

  // ==========================================
  // HANDLERS: SANÇÃO ADMINISTRATIVA (Requisito 8)
  // ==========================================
  const handleOpenSancao = (emp: EmployeeModel) => {
    setSelectedEmpForSancao(emp)
    setSancaoForm({
      tipo: 'Advertência Verbal',
      data: new Date().toISOString().split('T')[0],
      motivo: '',
      duracao: '',
    })
    setSancaoDialogOpen(true)
  }

  const handleSaveSancao = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedEmpForSancao) return

    if (!sancaoForm.motivo.trim()) {
      toast({
        title: 'Atenção',
        description: 'Informe o motivo da sanção administrativa.',
        variant: 'destructive',
      })
      return
    }

    if (sancaoForm.tipo === 'Suspensão' && !sancaoForm.duracao.trim()) {
      toast({
        title: 'Atenção',
        description: 'Informe a duração da suspensão (ex: 3 dias).',
        variant: 'destructive',
      })
      return
    }

    try {
      const isDirectManager = isAdmin || isGestor
      await submitSancaoWorkflow({
        employeeId: selectedEmpForSancao.id,
        tipo: sancaoForm.tipo,
        data: sancaoForm.data,
        motivo: sancaoForm.motivo.trim(),
        duracao: sancaoForm.tipo === 'Suspensão' ? sancaoForm.duracao.trim() : undefined,
        authorUserId: user?.id || 'admin',
        authorName: user?.name || user?.email || 'Supervisor',
        isDirectManager,
      })

      const descNotif = isDirectManager
        ? `Registrado: ${sancaoForm.tipo} para ${selectedEmpForSancao.nome}. Lembre-se de conversar antes de publicar.`
        : `Sanção submetida à aprovação do Gerente/Diretor no Dashboard Administrativo.`

      toast({
        title: isDirectManager ? 'Sanção autorizada!' : 'Sanção submetida para aprovação!',
        description: descNotif,
      })
      setSancaoDialogOpen(false)
      loadData()
    } catch (err: any) {
      console.error(err)
      toast({
        title: 'Erro ao registrar sanção',
        description: err?.message,
        variant: 'destructive',
      })
    }
  }

  const handlePromptDeleteSancao = (
    employeeId: string,
    sancaoId: string,
    sancaoTipo: string,
    sancaoData: string,
    employeeNome?: string,
  ) => {
    setSancaoToDelete({
      employeeId,
      sancaoId,
      sancaoTipo,
      sancaoData,
      employeeNome,
    })
    setDeleteConfirmOpen(true)
  }

  const handleConfirmDeleteSancao = async () => {
    if (!sancaoToDelete) return
    const { employeeId, sancaoId, sancaoTipo } = sancaoToDelete
    setDeletingSancao(true)

    try {
      // Localizar o funcionário atual
      const targetEmp =
        employees.find((e) => e.id === employeeId) || selectedEmpForDetails || selectedEmpForSancao
      if (!targetEmp) {
        throw new Error('Funcionário não localizado.')
      }

      const sancoesAtuais: SancaoAdministrativa[] = Array.isArray(targetEmp.sancoes)
        ? [...targetEmp.sancoes]
        : []

      const novaListaSancoes = sancoesAtuais.filter((s) => s.id !== sancaoId)

      // Atualiza no banco de dados (PocketBase) de forma permanente
      await pb.collection('employees').update(employeeId, {
        sancoes: novaListaSancoes,
      })

      // Refletir imediatamente na tela sem recarregar a página
      setEmployees((prev) =>
        prev.map((e) => (e.id === employeeId ? { ...e, sancoes: novaListaSancoes } : e)),
      )

      if (selectedEmpForDetails && selectedEmpForDetails.id === employeeId) {
        setSelectedEmpForDetails((prev) => (prev ? { ...prev, sancoes: novaListaSancoes } : prev))
      }

      if (selectedEmpForSancao && selectedEmpForSancao.id === employeeId) {
        setSelectedEmpForSancao((prev) => (prev ? { ...prev, sancoes: novaListaSancoes } : prev))
      }

      toast({
        title: 'Sanção excluída',
        description: `O registro de "${sancaoTipo}" foi removido definitivamente do histórico.`,
      })

      setDeleteConfirmOpen(false)
      setSancaoToDelete(null)
    } catch (err: any) {
      console.error(err)
      toast({
        title: 'Erro ao excluir sanção',
        description: err?.message || 'Não foi possível excluir a sanção disciplinar.',
        variant: 'destructive',
      })
    } finally {
      setDeletingSancao(false)
    }
  }

  // ==========================================
  // HANDLERS: FÉRIAS (Requisito 9)
  // ==========================================
  const handleOpenFerias = (emp: EmployeeModel) => {
    setSelectedEmpForFerias(emp)
    const calc = calculateCltVacation(emp.data_admissao)
    const today = new Date().toISOString().split('T')[0]

    setFeriasForm({
      data_inicio: today,
      data_fim: '',
      dias: 30,
      status: 'Programada',
      observacao: calc
        ? `Prazo CLT: até ${formatDate(calc.prazoLimiteGozo)} (Aquisitivo: ${formatDate(calc.periodoAquisitivoInicio)} a ${formatDate(calc.periodoAquisitivoFim)})`
        : '',
    })
    setFeriasDialogOpen(true)
  }

  // Confirmação de ciência de programação de férias pelo próprio colaborador
  const handleConfirmCienciaFerias = async (feriasItem: FeriasItem, employeeId: string) => {
    try {
      const targetEmp = employees.find((e) => e.id === employeeId) || selectedEmpForDetails
      if (!targetEmp) throw new Error('Funcionário não localizado.')

      const feriasAtuais: FeriasItem[] = Array.isArray(targetEmp.historico_ferias)
        ? [...targetEmp.historico_ferias]
        : []

      const novaLista = feriasAtuais.map((f) =>
        (f.id && f.id === feriasItem.id) ||
        (!f.id && f.data_inicio === feriasItem.data_inicio && f.dias === feriasItem.dias)
          ? {
              ...f,
              ciencia_funcionario: true,
              data_ciencia_funcionario: new Date().toISOString(),
            }
          : f,
      )

      await pb.collection('employees').update(employeeId, {
        historico_ferias: novaLista,
      })

      setEmployees((prev) =>
        prev.map((e) => (e.id === employeeId ? { ...e, historico_ferias: novaLista } : e)),
      )

      if (selectedEmpForDetails && selectedEmpForDetails.id === employeeId) {
        setSelectedEmpForDetails((prev) => (prev ? { ...prev, historico_ferias: novaLista } : prev))
      }

      toast({
        title: 'Ciência registrada com sucesso!',
        description: 'Você confirmou ciência do período programado de férias.',
      })
    } catch (err: any) {
      console.error(err)
      toast({
        title: 'Erro ao confirmar ciência',
        description: err?.message || 'Falha ao salvar confirmação.',
        variant: 'destructive',
      })
    }
  }

  // Handlers para abrir diálogos de EPIs, Ferramentas/Uniformes e Atestados
  const handleOpenItemsDialog = (emp: EmployeeModel, mode: 'epi' | 'tools_uniforms') => {
    setSelectedEmpForItems(emp)
    setItemsDialogMode(mode)
    setItemsDialogOpen(true)
  }

  const handleOpenAtestadosDialog = (emp: EmployeeModel) => {
    setSelectedEmpForAtestados(emp)
    setAtestadosDialogOpen(true)
  }

  const handleSaveFerias = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedEmpForFerias) return

    if (!feriasForm.data_inicio) {
      toast({
        title: 'Atenção',
        description: 'Informe a data de início das férias.',
        variant: 'destructive',
      })
      return
    }

    try {
      const calc = calculateCltVacation(selectedEmpForFerias.data_admissao)
      const feriasAtuais: FeriasItem[] = Array.isArray(selectedEmpForFerias.historico_ferias)
        ? [...selectedEmpForFerias.historico_ferias]
        : []

      // Calcular data fim se não informada explicitamente
      let dFim = feriasForm.data_fim
      if (!dFim && feriasForm.data_inicio && feriasForm.dias) {
        const dt = new Date(feriasForm.data_inicio)
        dt.setDate(dt.getDate() + (feriasForm.dias - 1))
        dFim = dt.toISOString().split('T')[0]
      }

      const novoItem: FeriasItem = {
        id: Math.random().toString(36).substring(2, 9),
        data_inicio: feriasForm.data_inicio,
        data_fim: dFim || feriasForm.data_inicio,
        dias: feriasForm.dias,
        status: feriasForm.status,
        observacao: feriasForm.observacao,
        periodo_aquisitivo_inicio: calc?.periodoAquisitivoInicio,
        periodo_aquisitivo_fim: calc?.periodoAquisitivoFim,
        prazo_limite_gozo: calc?.prazoLimiteGozo,
      }

      const updatePayload: any = {
        historico_ferias: [...feriasAtuais, novoItem],
      }

      // Se status for Concedida, pode atualizar o status atual do funcionário para "Férias"
      if (feriasForm.status === 'Concedida') {
        updatePayload.status = 'Férias'
      }

      await pb.collection('employees').update(selectedEmpForFerias.id, updatePayload)
      toast({
        title: 'Férias programadas com sucesso!',
        description: `${feriasForm.dias} dias registrados para ${selectedEmpForFerias.nome}.`,
      })
      setFeriasDialogOpen(false)
      loadData()
    } catch (err: any) {
      console.error(err)
      toast({
        title: 'Erro ao programar férias',
        description: err?.message,
        variant: 'destructive',
      })
    }
  }

  const handleOpenChangeFeriasStatus = (item: FeriasItem, employeeId: string) => {
    setEditingFeriasItem({
      item,
      employeeId,
      newStatus:
        item.status === 'Programada' || item.status === 'Concedida' || item.status === 'Cancelada'
          ? item.status
          : 'Programada',
    })
    setFeriasStatusDialogOpen(true)
  }

  const handleSaveFeriasStatus = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingFeriasItem) return
    const { item, employeeId, newStatus } = editingFeriasItem
    setSavingFeriasStatus(true)

    try {
      const targetEmp = employees.find((e) => e.id === employeeId) || selectedEmpForDetails
      if (!targetEmp) {
        throw new Error('Funcionário não localizado.')
      }

      const feriasAtuais: FeriasItem[] = Array.isArray(targetEmp.historico_ferias)
        ? [...targetEmp.historico_ferias]
        : []

      const novaListaFerias = feriasAtuais.map((f) =>
        (f.id && f.id === item.id) ||
        (!f.id && f.data_inicio === item.data_inicio && f.dias === item.dias)
          ? { ...f, status: newStatus }
          : f,
      )

      const updatePayload: any = {
        historico_ferias: novaListaFerias,
      }

      // Se passou para Concedida e o funcionário estiver Ativo, podemos alertar ou ajustar
      // Se estava em Férias e foi cancelada ou gozada, mantemos integridade
      await pb.collection('employees').update(employeeId, updatePayload)

      // Atualiza estado React local imediatamente sem recarregar
      setEmployees((prev) =>
        prev.map((e) => (e.id === employeeId ? { ...e, historico_ferias: novaListaFerias } : e)),
      )

      if (selectedEmpForDetails && selectedEmpForDetails.id === employeeId) {
        setSelectedEmpForDetails((prev) =>
          prev ? { ...prev, historico_ferias: novaListaFerias } : prev,
        )
      }

      toast({
        title: 'Estado de férias atualizado!',
        description: `Status alterado para "${newStatus}" com sucesso.`,
      })

      setFeriasStatusDialogOpen(false)
      setEditingFeriasItem(null)
    } catch (err: any) {
      console.error(err)
      toast({
        title: 'Erro ao alterar estado das férias',
        description: err?.message || 'Falha ao salvar alteração.',
        variant: 'destructive',
      })
    } finally {
      setSavingFeriasStatus(false)
    }
  }

  // ==========================================
  // HANDLERS: CURSOS / TREINAMENTOS (Requisitos 2, 3, 4)
  // ==========================================
  const handleOpenCourseDialog = (course?: EmployeeCourseModel) => {
    if (course) {
      setEditingCourse(course)
      setCourseForm({
        funcionario: course.funcionario,
        nome_curso: course.nome_curso,
        instituicao: course.instituicao || '',
        data_conclusao: course.data_conclusao ? course.data_conclusao.split('T')[0] : '',
        data_validade: course.data_validade ? course.data_validade.split('T')[0] : '',
        carga_horaria: course.carga_horaria || 16,
        numero_certificado: course.numero_certificado || '',
        status: course.status || 'Válido',
        observacoes: course.observacoes || '',
      })
    } else {
      setEditingCourse(null)
      setCourseForm({
        funcionario: employees.length > 0 ? employees[0].id : '',
        nome_curso: '',
        instituicao: '',
        data_conclusao: new Date().toISOString().split('T')[0],
        data_validade: '',
        carga_horaria: 16,
        numero_certificado: '',
        status: 'Válido',
        observacoes: '',
      })
    }
    setCourseDialogOpen(true)
  }

  const handleSaveCourse = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!courseForm.funcionario || !courseForm.nome_curso.trim()) {
      toast({
        title: 'Atenção',
        description: 'Funcionário e nome do curso são obrigatórios.',
        variant: 'destructive',
      })
      return
    }

    try {
      // Checar se validade expirou
      let st = courseForm.status
      if (courseForm.data_validade) {
        const valDate = new Date(courseForm.data_validade)
        if (valDate < new Date()) {
          st = 'Vencido'
        }
      }

      const payload = {
        ...courseForm,
        status: st,
      }

      if (editingCourse) {
        // Requisito 4: Adicionar botão "Editar/Atualizar" para cada linha de curso da listagem
        await pb.collection('employee_courses').update(editingCourse.id, payload)
        toast({ title: 'Curso / Treinamento atualizado com sucesso!' })
      } else {
        await pb.collection('employee_courses').create(payload)
        toast({ title: 'Curso / Treinamento registrado com sucesso!' })
      }

      setCourseDialogOpen(false)
      loadData()
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar curso',
        description: err?.message,
        variant: 'destructive',
      })
    }
  }

  const handleDeleteCourse = async (courseId: string) => {
    if (!window.confirm('Tem certeza que deseja excluir este registro de curso?')) return
    try {
      await pb.collection('employee_courses').delete(courseId)
      toast({ title: 'Curso excluído com sucesso.' })
      loadData()
    } catch (err: any) {
      toast({ title: 'Erro ao excluir', description: err?.message, variant: 'destructive' })
    }
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      {/* BANNER PARA GESTORES: A edição de cadastros foi movida para o DP/RH */}
      {isGestorOuLider && (
        <div className="bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 text-white p-4 rounded-xl border border-blue-800/60 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-blue-500/20 rounded-lg border border-blue-400/30 text-blue-300">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">
                A edição de cadastros de colaboradores e parceiros foi movida para o DP/RH
              </h3>
              <p className="text-xs text-blue-200 mt-0.5">
                Esta área é exclusiva para consulta e ciência dos colaboradores. Para cadastrar,
                editar campos, inserir documentos, apontamentos, corrigir ponto e benefícios, acesse
                o módulo DP/RH.
              </p>
            </div>
          </div>

          <Button
            type="button"
            onClick={() => navigate('/dp-rh')}
            className="bg-white hover:bg-slate-100 text-blue-950 font-bold text-xs h-9 px-4 shrink-0 shadow-xs"
          >
            Acessar DP / RH &rarr;
          </Button>
        </div>
      )}

      {/* CABEÇALHO DA ÁREA: Área de Colaboradores com Abas Mestres */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
            <span>Início</span>
            <span>/</span>
            <span className="font-semibold text-slate-800">Área de Colaboradores</span>
          </div>
          <h2 className="text-xl lg:text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <Users className="h-6 w-6 text-blue-900" /> Área de Colaboradores
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Área de consulta de documentos, fichas de EPIs, histórico e informações contratuais dos
            colaboradores.
          </p>
          <div className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-slate-100 border border-slate-200 text-xs text-slate-700 font-medium">
            <Users className="h-3.5 w-3.5 text-blue-900" />
            <span>
              Área em modo de consulta. Confirmação de recebimento de EPIs e ciências trabalhistas
              ativas.
            </span>
          </div>
        </div>

        {/* Botões de Ação Principais da aba Funcionários */}
        {masterTab === 'funcionarios' && (
          <div className="flex items-center flex-wrap gap-2">
            {/* Botão Cursos / Treinamentos (alterna para a aba de cursos) */}
            <Button
              size="sm"
              variant={activeTab === 'cursos' ? 'default' : 'outline'}
              onClick={() => setActiveTab('cursos')}
              className={`text-xs font-semibold ${
                activeTab === 'cursos'
                  ? 'bg-blue-900 text-white'
                  : 'border-blue-900 text-blue-900 hover:bg-blue-50'
              }`}
            >
              <Award className="mr-1.5 h-3.5 w-3.5" /> Cursos / Treinamentos
            </Button>

            {/* Botão Novo Funcionário (apenas gestores/administradores) */}
            {canEditEmployees && (
              <Button
                size="sm"
                onClick={() => handleOpenEmpDialog()}
                className="bg-blue-900 hover:bg-blue-950 text-white font-semibold text-xs shadow-sm"
              >
                <Plus className="mr-1.5 h-3.5 w-3.5" /> Novo Funcionário
              </Button>
            )}
          </div>
        )}
      </div>

      {/* ABAS MESTRES: "Funcionários" vs "Contratados (Terceirizados)" */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 border-b border-slate-200 pb-2">
        <button
          type="button"
          onClick={() => setMasterTab('funcionarios')}
          className={`flex items-center justify-between sm:justify-start gap-2 px-4 py-2.5 rounded-xl text-sm font-bold transition-all ${
            masterTab === 'funcionarios'
              ? 'bg-blue-900 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-transparent'
          }`}
        >
          <span className="flex items-center gap-2">
            <Users className="h-4 w-4 shrink-0" />
            <span>Funcionários</span>
          </span>
          <Badge
            className={`text-[10px] px-1.5 py-0 ${
              masterTab === 'funcionarios'
                ? 'bg-white text-blue-950 font-black'
                : 'bg-slate-200 text-slate-700'
            }`}
          >
            Equipe Própria ({employees.length})
          </Badge>
        </button>

        <button
          type="button"
          onClick={() => setMasterTab('terceirizados')}
          className={`flex items-center justify-between sm:justify-start gap-2 px-4 py-2.5 rounded-xl text-sm font-bold transition-all ${
            masterTab === 'terceirizados'
              ? 'bg-teal-800 text-white shadow-xs'
              : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-transparent'
          }`}
        >
          <span className="flex items-center gap-2">
            <Wrench className="h-4 w-4 shrink-0" />
            <span>Contratados (Terceirizados)</span>
          </span>
          <Badge
            className={`text-[10px] px-1.5 py-0 ${
              masterTab === 'terceirizados'
                ? 'bg-amber-300 text-amber-950 font-black'
                : 'bg-slate-200 text-slate-700'
            }`}
          >
            Parceiras ({partnerCompanies.length})
          </Badge>
        </button>
      </div>

      {/* CONTEÚDO DA ABA MESTRE: CONTRATADOS (TERCEIRIZADOS) */}
      {masterTab === 'terceirizados' && (
        <div className="space-y-4 pt-1">
          <PartnerCompaniesTab
            companies={partnerCompanies}
            employees={partnerEmployees}
            documents={partnerDocuments}
            systemUsers={fullSystemUsers}
            currentUserId={user?.id}
            canManage={canEditEmployees}
            onRefresh={loadPartnerData}
          />
        </div>
      )}

      {/* CONTEÚDO DA ABA MESTRE: FUNCIONÁRIOS (Preservado integralmente) */}
      {masterTab === 'funcionarios' && (
        <div className="space-y-6">
          {/* CARDS COM MÉTRICAS RÁPIDAS DE STATUS (Requisito 5 e 6) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Card
              onClick={() => setStatusFilter('Todos')}
              className={`cursor-pointer transition-all border ${
                statusFilter === 'Todos'
                  ? 'border-blue-600 bg-blue-50/50 shadow-xs'
                  : 'border-slate-200 hover:bg-slate-50/60'
              }`}
            >
              <CardContent className="p-3">
                <div className="text-[11px] font-medium text-slate-500 uppercase">
                  Total de Funcionários
                </div>
                <div className="text-xl font-bold text-slate-900 mt-0.5">{statusCounts.total}</div>
              </CardContent>
            </Card>

            <Card
              onClick={() => setStatusFilter('Ativo')}
              className={`cursor-pointer transition-all border ${
                statusFilter === 'Ativo'
                  ? 'border-emerald-600 bg-emerald-50/60 shadow-xs'
                  : 'border-slate-200 hover:bg-slate-50/60'
              }`}
            >
              <CardContent className="p-3">
                <div className="text-[11px] font-medium text-emerald-700 uppercase flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 inline-block" /> Ativo
                </div>
                <div className="text-xl font-bold text-emerald-900 mt-0.5">
                  {statusCounts.ativo}
                </div>
              </CardContent>
            </Card>

            <Card
              onClick={() => setStatusFilter('Férias')}
              className={`cursor-pointer transition-all border ${
                statusFilter === 'Férias'
                  ? 'border-amber-600 bg-amber-50/60 shadow-xs'
                  : 'border-slate-200 hover:bg-slate-50/60'
              }`}
            >
              <CardContent className="p-3">
                <div className="text-[11px] font-medium text-amber-700 uppercase flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-amber-500 inline-block" /> Férias
                </div>
                <div className="text-xl font-bold text-amber-900 mt-0.5">{statusCounts.ferias}</div>
              </CardContent>
            </Card>

            <Card
              onClick={() => setStatusFilter('Desligado')}
              className={`cursor-pointer transition-all border ${
                statusFilter === 'Desligado'
                  ? 'border-rose-600 bg-rose-50/60 shadow-xs'
                  : 'border-slate-200 hover:bg-slate-50/60'
              }`}
            >
              <CardContent className="p-3">
                <div className="text-[11px] font-medium text-rose-700 uppercase flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-rose-500 inline-block" /> Desligado
                </div>
                <div className="text-xl font-bold text-rose-900 mt-0.5">
                  {statusCounts.desligado}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* TABS PRINCIPAIS */}
          <Tabs
            value={activeTab}
            onValueChange={(val: any) => setActiveTab(val)}
            className="w-full space-y-4"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <TabsList className="bg-slate-100 p-1 w-full sm:w-auto flex-wrap">
                <TabsTrigger value="funcionarios" className="text-xs font-semibold px-4">
                  <Users className="h-3.5 w-3.5 mr-1.5" /> Funcionários ({filteredEmployees.length})
                </TabsTrigger>
                <TabsTrigger value="contratos" className="text-xs font-semibold px-4 relative">
                  <FileText className="h-3.5 w-3.5 mr-1.5 text-blue-800" /> Contratos &amp; Manuais
                  {pendingDocsCount > 0 && (
                    <Badge className="ml-1.5 bg-rose-600 text-white text-[10px] px-1.5 py-0 h-4">
                      {pendingDocsCount}
                    </Badge>
                  )}
                </TabsTrigger>
                <TabsTrigger value="cursos" className="text-xs font-semibold px-4">
                  <Award className="h-3.5 w-3.5 mr-1.5" /> Cursos & Treinamentos ({courses.length})
                </TabsTrigger>
                <TabsTrigger value="multas-cnh" className="text-xs font-semibold px-4">
                  <Car className="h-3.5 w-3.5 mr-1.5 text-rose-600" /> Multas &amp; Pontuação
                </TabsTrigger>
              </TabsList>

              {/* Requisito 6: Botão de filtro por status na listagem com opções Ativo, Férias, Desligado e Todos */}
              {activeTab === 'funcionarios' && (
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg p-1 text-xs">
                    <Filter className="h-3.5 w-3.5 text-slate-400 ml-1.5 mr-0.5" />
                    <span className="text-[11px] font-medium text-slate-500 mr-1">Status:</span>
                    {(['Todos', 'Ativo', 'Férias', 'Desligado'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setStatusFilter(st)}
                        className={`px-2.5 py-1 rounded text-xs font-medium transition-colors ${
                          statusFilter === st
                            ? st === 'Ativo'
                              ? 'bg-emerald-600 text-white'
                              : st === 'Férias'
                                ? 'bg-amber-600 text-white'
                                : st === 'Desligado'
                                  ? 'bg-rose-600 text-white'
                                  : 'bg-blue-900 text-white'
                            : 'text-slate-600 hover:bg-slate-100'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>

                  <Input
                    placeholder="Buscar funcionário ou cargo..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="h-8 text-xs w-48 lg:w-60 bg-white"
                  />
                </div>
              )}
            </div>

            {/* ========================================================= */}
            {/* TAB 1: LISTAGEM DE FUNCIONÁRIOS */}
            {/* ========================================================= */}
            <TabsContent value="funcionarios" className="m-0 space-y-4">
              <Card className="border-slate-200 shadow-sm overflow-hidden">
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                        <tr>
                          <th className="px-4 py-3">Funcionário / Cargo</th>
                          <th className="px-4 py-3">Datas (Admissão / Saída)</th>
                          <th className="px-4 py-3">EPIs &amp; Ferramentas</th>
                          <th className="px-4 py-3">Férias &amp; Benefícios</th>
                          <th className="px-4 py-3 text-center">Status</th>
                          <th className="px-4 py-3 text-right">Ações</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredEmployees.map((emp) => {
                          const vacationCalc = calculateCltVacation(emp.data_admissao)
                          const isDesligado = emp.status === 'Desligado'
                          const isFerias = emp.status === 'Férias'
                          const sancoesCount = Array.isArray(emp.sancoes) ? emp.sancoes.length : 0
                          const historicoCargoCount = Array.isArray(emp.historico_cargos)
                            ? emp.historico_cargos.length
                            : 0
                          const beneficiosList = Array.isArray(emp.beneficios) ? emp.beneficios : []

                          // Itens do funcionário
                          const empItems = employeeItems.filter((it) => it.funcionario === emp.id)
                          const empEpis = empItems.filter((it) => it.categoria === 'EPI')
                          const empToolsUniforms = empItems.filter(
                            (it) => it.categoria === 'Ferramenta' || it.categoria === 'Uniforme',
                          )
                          const empAtestados = employeeAtestados.filter(
                            (at) => at.funcionario === emp.id,
                          )

                          // Alertas de reposição (30 dias antes do vencimento ou vencido)
                          const todayMs = new Date().setHours(0, 0, 0, 0)
                          const itensAlertaReposicao = empItems.filter((it) => {
                            if (!it.data_validade_reposicao) return false
                            const valMs = new Date(
                              it.data_validade_reposicao.split('T')[0] + 'T00:00:00',
                            ).getTime()
                            const diffDias = Math.ceil((valMs - todayMs) / (1000 * 60 * 60 * 24))
                            return diffDias <= 30
                          })

                          // Alerta de itens pendentes de confirmação de ciência de recebimento
                          const itensPendentesCiencia = empItems.filter(
                            (it) => !it.ciencia_recebimento,
                          )
                          // Alerta de itens pendentes de ciência de desconto (Mau Uso / Extravio)
                          const itensPendentesDesconto = empItems.filter(
                            (it) =>
                              (it.motivo_reposicao === 'Mau Uso' ||
                                it.motivo_reposicao === 'Extravio') &&
                              !it.ciencia_desconto,
                          )

                          const isSelf =
                            (user && emp.user === user.id) ||
                            (user &&
                              emp.email &&
                              user.email &&
                              emp.email.toLowerCase() === user.email.toLowerCase())

                          return (
                            <tr
                              key={emp.id}
                              className={`hover:bg-slate-50/80 transition-colors ${
                                isDesligado ? 'bg-slate-50/60 opacity-80' : ''
                              }`}
                            >
                              {/* Nome e Cargo */}
                              <td className="px-4 py-3">
                                <div className="flex items-center gap-2">
                                  <div className="font-semibold text-slate-900 text-sm">
                                    {emp.nome}
                                  </div>
                                  {isDesligado && (
                                    <Badge
                                      variant="outline"
                                      className="text-[10px] bg-rose-50 text-rose-700 border-rose-200 font-medium"
                                    >
                                      Desligado
                                    </Badge>
                                  )}
                                  {isSelf && (
                                    <Badge className="bg-blue-100 text-blue-900 text-[10px] hover:bg-blue-100 border border-blue-200">
                                      Seu Cadastro
                                    </Badge>
                                  )}
                                </div>
                                <div className="text-[11px] font-medium text-blue-900 mt-0.5">
                                  {emp.cargo}
                                </div>
                                <div className="flex items-center gap-2 text-[10px] text-slate-400 mt-1 flex-wrap">
                                  {/* Badge de Departamento (Item 3) */}
                                  {emp.departamento ? (
                                    (() => {
                                      const d = deptMap.get(emp.departamento)
                                      return (
                                        <Badge
                                          variant="outline"
                                          className="text-[10px] font-semibold px-1.5 py-0 border"
                                          style={{
                                            backgroundColor: d?.cor ? `${d.cor}18` : '#f1f5f9',
                                            borderColor: d?.cor ? `${d.cor}60` : '#cbd5e1',
                                            color: d?.cor || '#1e293b',
                                          }}
                                        >
                                          <Building2 className="h-2.5 w-2.5 mr-1" />
                                          {d?.nome || 'Departamento'}
                                        </Badge>
                                      )
                                    })()
                                  ) : (
                                    <Badge
                                      variant="outline"
                                      className="text-[10px] font-normal text-amber-700 bg-amber-50 border-amber-300 py-0"
                                    >
                                      Sem departamento
                                    </Badge>
                                  )}
                                  {emp.cpf && (
                                    <span className="font-mono">{formatCPFCNPJ(emp.cpf)}</span>
                                  )}
                                  {emp.tipo_contrato && <span>• {emp.tipo_contrato}</span>}
                                </div>
                              </td>

                              {/* Datas: Admissão e Desligamento (Requisito 7) */}
                              <td className="px-4 py-3 space-y-1">
                                <div className="text-[11px]">
                                  <span className="text-slate-400 font-medium">Admissão: </span>
                                  <span className="font-semibold text-slate-800">
                                    {emp.data_admissao ? formatDate(emp.data_admissao) : '-'}
                                  </span>
                                </div>
                                {emp.data_desligamento ? (
                                  <div className="text-[11px] text-rose-700">
                                    <span className="font-medium text-slate-400">
                                      Desligamento:{' '}
                                    </span>
                                    <span className="font-semibold font-mono">
                                      {formatDate(emp.data_desligamento)}
                                    </span>
                                  </div>
                                ) : (
                                  <div className="text-[10px] text-slate-400">Contrato ativo</div>
                                )}
                              </td>

                              {/* EPIs, Ferramentas, Uniformes e Alertas de Reposição (Requisito da tarefa) */}
                              <td className="px-4 py-3">
                                <div className="space-y-1.5">
                                  {/* Alerta Visual de Reposição a 30 dias do vencimento */}
                                  {itensAlertaReposicao.length > 0 && (
                                    <div className="flex items-center gap-1.5 p-1 bg-amber-50 rounded border border-amber-300 text-[10px] text-amber-900 font-semibold animate-pulse">
                                      <AlertTriangle className="h-3 w-3 text-amber-600 shrink-0" />
                                      <span>
                                        {itensAlertaReposicao.length} item(ns) com reposição
                                        pendente/em 30 dias!
                                      </span>
                                    </div>
                                  )}

                                  {/* Alertas de ciência pendente do colaborador */}
                                  {itensPendentesCiencia.length > 0 && (
                                    <div className="text-[10px] text-blue-800 font-medium flex items-center gap-1">
                                      <span className="h-1.5 w-1.5 rounded-full bg-blue-600 inline-block" />
                                      <span>
                                        {itensPendentesCiencia.length} recebimento(s) pendente(s) de
                                        ciência
                                      </span>
                                    </div>
                                  )}
                                  {itensPendentesDesconto.length > 0 && (
                                    <div className="text-[10px] text-rose-700 font-medium flex items-center gap-1">
                                      <span className="h-1.5 w-1.5 rounded-full bg-rose-600 inline-block" />
                                      <span>
                                        {itensPendentesDesconto.length} ciência(s) de desconto
                                        pendente(s)
                                      </span>
                                    </div>
                                  )}

                                  {/* Atalhos rápidos para diálogos */}
                                  <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      onClick={() => handleOpenItemsDialog(emp, 'epi')}
                                      className="h-6 px-1.5 text-[10px] font-medium text-blue-900 border-blue-200 hover:bg-blue-50"
                                      title="Ver e gerenciar EPIs do funcionário"
                                    >
                                      <Shield className="h-3 w-3 mr-1 text-blue-700" />
                                      EPIs ({empEpis.length})
                                    </Button>

                                    <Button
                                      variant="outline"
                                      size="sm"
                                      onClick={() => handleOpenItemsDialog(emp, 'tools_uniforms')}
                                      className="h-6 px-1.5 text-[10px] font-medium text-amber-900 border-amber-200 hover:bg-amber-50"
                                      title="Ver e gerenciar Ferramentas e Uniformes"
                                    >
                                      <Wrench className="h-3 w-3 mr-1 text-amber-700" />
                                      Ferram./Unif. ({empToolsUniforms.length})
                                    </Button>

                                    <Button
                                      variant="outline"
                                      size="sm"
                                      onClick={() => handleOpenAtestadosDialog(emp)}
                                      className="h-6 px-1.5 text-[10px] font-medium text-slate-800 border-slate-300 hover:bg-slate-50"
                                      title="Ver atestados e afastamentos médicos"
                                    >
                                      <FileText className="h-3 w-3 mr-1 text-slate-600" />
                                      Atestados ({empAtestados.length})
                                    </Button>
                                  </div>
                                </div>
                              </td>

                              {/* Férias CLT e Benefícios */}
                              <td className="px-4 py-3">
                                <div className="space-y-1">
                                  {emp.tipo_contrato === 'Contratado' ? (
                                    <Badge
                                      variant="outline"
                                      className="text-[10px] bg-amber-50 text-amber-800 border-amber-300"
                                    >
                                      Regime Livre / Prestador Terceirizado — sem vínculo CLT
                                    </Badge>
                                  ) : vacationCalc && !isDesligado ? (
                                    <div className="flex items-center gap-1.5">
                                      <Palmtree className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                                      <span className="text-[11px] font-medium text-slate-700">
                                        Limite:
                                      </span>
                                      <span
                                        className={`font-semibold font-mono text-[11px] ${
                                          vacationCalc.isVencido
                                            ? 'text-rose-700 bg-rose-50 px-1 rounded'
                                            : vacationCalc.isAlertaProximo
                                              ? 'text-amber-800 bg-amber-50 px-1 rounded'
                                              : 'text-slate-900'
                                        }`}
                                      >
                                        {formatDate(vacationCalc.prazoLimiteGozo)}
                                      </span>
                                    </div>
                                  ) : isDesligado ? (
                                    <span className="text-slate-400 text-[10px]">
                                      Rescisão finalizada
                                    </span>
                                  ) : (
                                    <span className="text-slate-400 text-[10px]">
                                      Sem data de admissão
                                    </span>
                                  )}

                                  <div className="flex flex-wrap gap-1 max-w-[200px] pt-0.5">
                                    {beneficiosList.length > 0 ? (
                                      beneficiosList.slice(0, 3).map((b) => (
                                        <Badge
                                          key={b.id || b.tipo}
                                          variant="outline"
                                          className="text-[9px] bg-blue-50/50 text-blue-900 border-blue-200 py-0"
                                        >
                                          {b.tipo}
                                        </Badge>
                                      ))
                                    ) : (
                                      <span className="text-[10px] text-slate-400">
                                        Sem benefícios
                                      </span>
                                    )}
                                    {beneficiosList.length > 3 && (
                                      <span className="text-[9px] text-slate-400">
                                        +{beneficiosList.length - 3}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </td>

                              {/* Status do Funcionário Editável ou Somente Leitura */}
                              <td className="px-4 py-3 text-center">
                                {canEditEmployees ? (
                                  <Select
                                    value={
                                      emp.status === 'Férias' || emp.status === 'Desligado'
                                        ? emp.status
                                        : 'Ativo'
                                    }
                                    onValueChange={(val: EmployeeStatus) =>
                                      handleQuickStatusChange(emp, val)
                                    }
                                  >
                                    <SelectTrigger
                                      className={`h-7 text-xs font-semibold px-2 border ${
                                        emp.status === 'Ativo'
                                          ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                                          : emp.status === 'Férias'
                                            ? 'bg-amber-50 text-amber-800 border-amber-300'
                                            : 'bg-rose-50 text-rose-800 border-rose-300'
                                      }`}
                                    >
                                      <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                      <SelectItem
                                        value="Ativo"
                                        className="text-xs text-emerald-700 font-medium"
                                      >
                                        Ativo
                                      </SelectItem>
                                      <SelectItem
                                        value="Férias"
                                        className="text-xs text-amber-700 font-medium"
                                      >
                                        Férias
                                      </SelectItem>
                                      <SelectItem
                                        value="Desligado"
                                        className="text-xs text-rose-700 font-medium"
                                      >
                                        Desligado
                                      </SelectItem>
                                    </SelectContent>
                                  </Select>
                                ) : (
                                  <Badge
                                    variant="outline"
                                    className={
                                      emp.status === 'Ativo'
                                        ? 'bg-emerald-50 text-emerald-800 border-emerald-300 text-xs font-semibold'
                                        : emp.status === 'Férias'
                                          ? 'bg-amber-50 text-amber-800 border-amber-300 text-xs font-semibold'
                                          : 'bg-rose-50 text-rose-800 border-rose-300 text-xs font-semibold'
                                    }
                                  >
                                    {emp.status || 'Ativo'}
                                  </Badge>
                                )}
                              </td>

                              {/* Ações da linha do Funcionário */}
                              <td className="px-4 py-3 text-right">
                                <div className="flex items-center justify-end gap-1 flex-wrap">
                                  {/* Botões EPIs, Ferramentas e Atestados com destaque */}
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => handleOpenItemsDialog(emp, 'epi')}
                                    className="h-7 px-2 text-[11px] font-medium text-blue-900 border-blue-300 hover:bg-blue-50"
                                    title="Abrir ficha e termo de EPIs"
                                  >
                                    <Shield className="h-3 w-3 mr-1 text-blue-800" />
                                    EPIs
                                  </Button>

                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => handleOpenItemsDialog(emp, 'tools_uniforms')}
                                    className="h-7 px-2 text-[11px] font-medium text-amber-900 border-amber-300 hover:bg-amber-50"
                                    title="Abrir ficha de Ferramentas e Uniformes"
                                  >
                                    <Wrench className="h-3 w-3 mr-1 text-amber-700" />
                                    Ferramentas / Uniformes
                                  </Button>

                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => handleOpenAtestadosDialog(emp)}
                                    className="h-7 px-2 text-[11px] font-medium text-slate-700 border-slate-300 hover:bg-slate-50"
                                    title="Atestados Médicos e Afastamentos"
                                  >
                                    <FileText className="h-3 w-3 mr-1 text-slate-700" />
                                    Atestados Médicos
                                  </Button>

                                  {/* Sanção Disciplinar (apenas gestão) */}
                                  {canEditEmployees && (
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      onClick={() => handleOpenSancao(emp)}
                                      className="h-7 px-2 text-[11px] font-medium text-rose-700 border-rose-200 hover:bg-rose-50"
                                      title="Disciplina / Sanção Disciplinar"
                                    >
                                      <ShieldAlert className="h-3 w-3 mr-1 text-rose-600" />
                                      Disciplina
                                    </Button>
                                  )}

                                  {/* Requisito 9: Botão de Férias */}
                                  {canEditEmployees && emp.tipo_contrato !== 'Contratado' && (
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      onClick={() => handleOpenFerias(emp)}
                                      className="h-7 px-2 text-[11px] font-medium text-amber-800 border-amber-200 hover:bg-amber-50"
                                      title="Controle de Férias CLT"
                                    >
                                      <Palmtree className="h-3 w-3 mr-1 text-amber-600" />
                                      Férias
                                    </Button>
                                  )}

                                  {/* Ver detalhes e histórico (Funcionário comum vê SOMENTE o próprio; Gestores/Admin/Líderes veem todos) */}
                                  {(canViewAllHistories || isSelf) && (
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      onClick={() => {
                                        setSelectedEmpForDetails(emp)
                                        setDetailsDialogOpen(true)
                                      }}
                                      className="h-7 px-2 text-[11px] text-slate-700 hover:bg-slate-100"
                                      title="Ver Histórico Completo e Ciências"
                                    >
                                      <History className="h-3 w-3 mr-1 text-slate-500" />
                                      Histórico
                                    </Button>
                                  )}

                                  {/* Editar dados gerais (apenas gestão) */}
                                  {canEditEmployees && (
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      onClick={() => handleOpenEmpDialog(emp)}
                                      className="h-7 px-2 text-[11px] text-blue-900 border-blue-900/40 hover:bg-blue-50 font-medium"
                                    >
                                      <Edit2 className="h-3 w-3 mr-1" />
                                      Editar
                                    </Button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          )
                        })}

                        {filteredEmployees.length === 0 && (
                          <tr>
                            <td colSpan={6} className="py-12 text-center text-slate-400">
                              <Users className="h-8 w-8 mx-auto text-slate-300 mb-2" />
                              Nenhum funcionário encontrado com os filtros atuais.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            {/* ========================================================= */}
            {/* TAB 4: CONTRATOS & MANUAIS (ÁREA DO COLABORADOR)          */}
            {/* ========================================================= */}
            <TabsContent value="contratos" className="m-0 space-y-4">
              {loggedEmployee ? (
                <EmployeeContractsReader
                  employeeId={loggedEmployee.id}
                  employeeName={loggedEmployee.nome}
                  onAcknowledged={() => {
                    listPendingAssignmentsForEmployee(loggedEmployee.id).then((res) => {
                      setPendingDocsCount(res.filter((r) => r.status === 'pendente').length)
                    })
                  }}
                />
              ) : (
                <Card className="border-slate-200">
                  <CardContent className="p-8 text-center text-xs text-slate-500">
                    <FileText className="h-8 w-8 mx-auto text-slate-300 mb-2" />
                    <p className="font-semibold text-slate-800">Identificação de Colaborador</p>
                    <p className="text-slate-400 mt-0.5">
                      Vincule seu usuário a uma ficha de funcionário para visualizar seus contratos
                      e manuais.
                    </p>
                  </CardContent>
                </Card>
              )}
            </TabsContent>

            {/* ========================================================= */}
            {/* TAB 3: SEÇÃO DE MULTAS E PONTUAÇÃO CNH                    */}
            {/* ========================================================= */}
            <TabsContent value="multas-cnh" className="m-0 space-y-4">
              <CnhFinesModule
                canManage={canEditEmployees}
                currentUserId={user?.id}
                currentEmployee={loggedEmployee}
                employees={employees}
                vehicles={vehicles}
                onDataChanged={loadData}
              />
            </TabsContent>

            {/* ========================================================= */}
            {/* TAB 2: SEÇÃO DE CURSOS / TREINAMENTOS (Requisitos 2, 3, 4) */}
            {/* ========================================================= */}
            <TabsContent value="cursos" className="m-0 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-lg border border-slate-200">
                <div>
                  <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <Award className="h-5 w-5 text-blue-900" /> Gestão de Cursos & Certificações
                    Técnicas
                  </h3>
                  <p className="text-xs text-slate-500">
                    Monitore reciclagens e validades de normas regulamentadoras (NR-10, NR-35, CFTV,
                    etc).
                  </p>
                </div>

                {/* Requisito 3: Dentro da área de cursos, colocar o botão "Registrar Curso / Treinamento" */}
                <Button
                  size="sm"
                  onClick={() => handleOpenCourseDialog()}
                  className="bg-blue-900 hover:bg-blue-950 text-white font-medium text-xs shadow-xs"
                >
                  <Plus className="mr-1.5 h-3.5 w-3.5" /> Registrar Curso / Treinamento
                </Button>
              </div>

              <Card className="border-slate-200 shadow-sm overflow-hidden">
                <CardContent className="p-0">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                        <tr>
                          <th className="px-4 py-3">Funcionário</th>
                          <th className="px-4 py-3">Curso / Treinamento</th>
                          <th className="px-4 py-3">Instituição</th>
                          <th className="px-4 py-3">Conclusão</th>
                          <th className="px-4 py-3">Validade</th>
                          <th className="px-4 py-3 text-center">Status Validade</th>
                          <th className="px-4 py-3 text-right">Ações</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {courses.map((c) => {
                          const isExpired =
                            c.data_validade && new Date(c.data_validade) < new Date()
                          return (
                            <tr key={c.id} className="hover:bg-slate-50/80">
                              <td className="px-4 py-3 font-semibold text-slate-900">
                                {c.expand?.funcionario?.nome || '-'}
                                {c.expand?.funcionario?.cargo && (
                                  <div className="text-[10px] text-slate-400 font-normal">
                                    {c.expand?.funcionario?.cargo}
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-3">
                                <div className="font-bold text-blue-900">{c.nome_curso}</div>
                                {c.carga_horaria && (
                                  <div className="text-[10px] text-slate-400">
                                    Carga horária: {c.carga_horaria}h
                                  </div>
                                )}
                                {c.numero_certificado && (
                                  <div className="text-[10px] font-mono text-slate-400">
                                    Cert.: {c.numero_certificado}
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-3 text-slate-600">{c.instituicao || '-'}</td>
                              <td className="px-4 py-3 text-slate-600 font-mono">
                                {formatDate(c.data_conclusao)}
                              </td>
                              <td className="px-4 py-3 font-mono font-medium">
                                {c.data_validade ? (
                                  <span
                                    className={
                                      isExpired ? 'text-rose-600 font-bold' : 'text-slate-800'
                                    }
                                  >
                                    {formatDate(c.data_validade)}
                                  </span>
                                ) : (
                                  <span className="text-slate-400">Sem expiração</span>
                                )}
                              </td>
                              <td className="px-4 py-3 text-center">
                                <Badge
                                  className={
                                    isExpired || c.status === 'Vencido'
                                      ? 'bg-rose-100 text-rose-800'
                                      : 'bg-emerald-100 text-emerald-800'
                                  }
                                >
                                  {isExpired ? 'Vencido' : c.status || 'Válido'}
                                </Badge>
                              </td>

                              {/* Requisito 4: botão "Editar/Atualizar" para cada linha de curso da listagem */}
                              <td className="px-4 py-3 text-right">
                                <div className="flex items-center justify-end gap-1">
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => handleOpenCourseDialog(c)}
                                    className="h-7 px-2 text-xs text-blue-900 border-blue-200 hover:bg-blue-50 font-medium"
                                  >
                                    <Edit2 className="h-3 w-3 mr-1" /> Editar/Atualizar
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => handleDeleteCourse(c.id)}
                                    className="h-7 w-7 p-0 text-slate-400 hover:text-rose-600"
                                    title="Excluir curso"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </Button>
                                </div>
                              </td>
                            </tr>
                          )
                        })}
                        {courses.length === 0 && (
                          <tr>
                            <td colSpan={7} className="py-12 text-center text-slate-400">
                              Nenhum treinamento ou curso técnico cadastrado.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </div>
      )}

      {/* ========================================================= */}
      {/* DIALOG: CADASTRO / EDIÇÃO DE FUNCIONÁRIO (Requisitos 5, 7, 9, 10) */}
      {/* ========================================================= */}
      <Dialog open={empDialogOpen} onOpenChange={setEmpDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Users className="h-5 w-5 text-blue-900" />
              {editingEmp ? 'Editar Funcionário' : 'Novo Funcionário'}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Preencha os dados do colaborador, dados contratuais, datas de admissão/desligamento e
              benefícios.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveEmp} className="space-y-4 pt-2">
            {/* Dados Pessoais & Cargo */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs font-semibold text-slate-700">Nome Completo *</Label>
                <Input
                  value={empForm.nome}
                  onChange={(e) => setEmpForm({ ...empForm, nome: e.target.value })}
                  placeholder="Ex: Carlos Eduardo da Silva"
                  required
                  className="h-9 text-xs"
                />
              </div>

              {/* Cargo com indicação do formato De > Para se em edição (Requisito 3) */}
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  Cargo / Função Atual *
                </Label>
                <Input
                  value={empForm.cargo}
                  onChange={(e) => setEmpForm({ ...empForm, cargo: e.target.value })}
                  placeholder="Ex: Técnico de CFTV"
                  required
                  className="h-9 text-xs"
                />
                {editingEmp && editingEmp.cargo !== empForm.cargo && (
                  <div className="p-2.5 bg-amber-50/90 rounded border border-amber-200 space-y-1.5 mt-1">
                    <p className="text-[11px] text-amber-800 font-semibold">
                      Mudança detectada: "{editingEmp.cargo}" &rarr; "{empForm.cargo}"
                    </p>
                    <div>
                      <Label className="text-[10px] font-semibold text-amber-900 block">
                        Data Real da Mudança de Cargo (permite retroativa) *
                      </Label>
                      <Input
                        type="date"
                        value={empForm.data_mudanca_cargo}
                        onChange={(e) =>
                          setEmpForm({ ...empForm, data_mudanca_cargo: e.target.value })
                        }
                        required
                        className="h-7 text-xs bg-white border-amber-300 mt-0.5"
                      />
                      <span className="text-[10px] text-amber-700 block mt-0.5">
                        Indique a data em que o novo cargo passou a vigorar.
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Status do funcionário editável: Ativo, Férias, Desligado (Requisito 5) */}
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  Status do Funcionário *
                </Label>
                <Select
                  value={empForm.status}
                  onValueChange={(val: EmployeeStatus) => setEmpForm({ ...empForm, status: val })}
                >
                  <SelectTrigger className="h-9 text-xs font-semibold">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Ativo">Ativo</SelectItem>
                    <SelectItem value="Férias">Férias</SelectItem>
                    <SelectItem value="Desligado">Desligado</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Seletor de Departamento com os 4 Oficiais (Item 3) */}
              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                  <Building2 className="h-3.5 w-3.5 text-teal-700" />
                  Departamento da Empresa
                </Label>
                <Select
                  value={empForm.departamento || 'none'}
                  onValueChange={(val) =>
                    setEmpForm({ ...empForm, departamento: val === 'none' ? '' : val })
                  }
                >
                  <SelectTrigger className="h-9 text-xs font-medium">
                    <SelectValue placeholder="Selecione o departamento" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none" className="text-xs text-slate-400">
                      (Nenhum departamento vinculado)
                    </SelectItem>
                    {/* 4 Oficiais com destaque */}
                    {departmentsList
                      .filter(
                        (d) =>
                          d.nome.startsWith('Departamento ') ||
                          (['ADM', 'COM', 'OPER', 'TEC'].includes(d.codigo || '') &&
                            ['#8b5cf6', '#10b981', '#0d9488', '#0284c7'].includes(d.cor || '')),
                      )
                      .map((d) => (
                        <SelectItem key={d.id} value={d.id} className="text-xs font-semibold">
                          <span
                            className="inline-block w-2.5 h-2.5 rounded-full mr-1.5 align-middle"
                            style={{ backgroundColor: d.cor || '#0d9488' }}
                          />
                          {d.nome} {d.codigo ? `(${d.codigo})` : ''}
                        </SelectItem>
                      ))}
                    {/* Departamentos adicionais / legados */}
                    {departmentsList
                      .filter(
                        (d) =>
                          !(
                            d.nome.startsWith('Departamento ') ||
                            (['ADM', 'COM', 'OPER', 'TEC'].includes(d.codigo || '') &&
                              ['#8b5cf6', '#10b981', '#0d9488', '#0284c7'].includes(d.cor || ''))
                          ),
                      )
                      .map((d) => (
                        <SelectItem key={d.id} value={d.id} className="text-xs text-slate-600">
                          <span
                            className="inline-block w-2.5 h-2.5 rounded-full mr-1.5 align-middle"
                            style={{ backgroundColor: d.cor || '#94a3b8' }}
                          />
                          {d.nome} {d.codigo ? `(${d.codigo})` : ''} (Legado)
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
                {empForm.departamento ? (
                  (() => {
                    const sel = deptMap.get(empForm.departamento)
                    return sel ? (
                      <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                        <span
                          className="w-2 h-2 rounded-full inline-block"
                          style={{ backgroundColor: sel.cor || '#0d9488' }}
                        />
                        Vinculado a: <strong>{sel.nome}</strong>
                        {sel.codigo && <span className="font-mono">({sel.codigo})</span>}
                      </p>
                    ) : null
                  })()
                ) : (
                  <p className="text-[10px] text-amber-700 font-medium">
                    ⚠️ Selecione um departamento para organizar os colaboradores em relatórios e
                    espelho de ponto.
                  </p>
                )}
              </div>
            </div>

            {/* Documentos & Contato */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">CPF</Label>
                <Input
                  value={empForm.cpf}
                  onChange={(e) => setEmpForm({ ...empForm, cpf: formatCPFCNPJ(e.target.value) })}
                  placeholder="000.000.000-00"
                  className="h-9 text-xs font-mono"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">RG</Label>
                <Input
                  value={empForm.rg}
                  onChange={(e) => setEmpForm({ ...empForm, rg: e.target.value })}
                  placeholder="00.000.000-0"
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Telefone</Label>
                <Input
                  value={empForm.telefone}
                  onChange={(e) => setEmpForm({ ...empForm, telefone: e.target.value })}
                  placeholder="(00) 00000-0000"
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">E-mail</Label>
                <Input
                  type="email"
                  value={empForm.email}
                  onChange={(e) => setEmpForm({ ...empForm, email: e.target.value })}
                  placeholder="email@empresa.com"
                  className="h-9 text-xs"
                />
              </div>

              {/* Dados CNH do Funcionário */}
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Nº da CNH</Label>
                <Input
                  value={empForm.cnh_numero}
                  onChange={(e) => setEmpForm({ ...empForm, cnh_numero: e.target.value })}
                  placeholder="Ex: 01234567890"
                  className="h-9 text-xs font-mono"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Categoria CNH</Label>
                <Input
                  value={empForm.cnh_categoria}
                  onChange={(e) =>
                    setEmpForm({ ...empForm, cnh_categoria: e.target.value.toUpperCase() })
                  }
                  placeholder="Ex: B, AB, D"
                  className="h-9 text-xs uppercase"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Validade CNH</Label>
                <Input
                  type="date"
                  value={empForm.cnh_validade}
                  onChange={(e) => setEmpForm({ ...empForm, cnh_validade: e.target.value })}
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs font-semibold text-slate-700">
                  Usuário de Login do Sistema (Vínculo de Acesso)
                </Label>
                <select
                  value={empForm.userId}
                  onChange={(e) => setEmpForm({ ...empForm, userId: e.target.value })}
                  className="w-full h-9 px-2 text-xs border border-slate-200 rounded-md bg-white text-slate-900 focus:outline-none focus:ring-1 focus:ring-blue-500"
                >
                  <option value="">Sem usuário vinculado (apenas cadastro de funcionário)</option>
                  {systemUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name ? `${u.name} (${u.email})` : u.email}
                    </option>
                  ))}
                </select>
                <p className="text-[10px] text-slate-400">
                  Permite que este colaborador acesse o sistema com o perfil "Funcionário" e
                  visualize sua própria ficha.
                </p>
              </div>
            </div>

            {/* Endereço Residencial do Colaborador & Coordenadas GPS */}
            <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-bold text-slate-900 block flex items-center gap-1.5">
                    <MapPin className="h-4 w-4 text-blue-900" /> Endereço Residencial & Localização
                    GPS
                  </span>
                  <p className="text-[11px] text-slate-500">
                    Utilizado no espelho de ponto para reconhecer quando o funcionário inicia o
                    expediente direto de casa.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => triggerEmpGeocoding()}
                    disabled={fetchingEmpGeo}
                    className="h-8 text-xs text-slate-700 border-slate-300"
                  >
                    {fetchingEmpGeo ? (
                      <Loader2 className="h-3 w-3 animate-spin mr-1 text-blue-900" />
                    ) : (
                      <MapPin className="h-3 w-3 mr-1 text-blue-900" />
                    )}
                    Geocodificar
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleCaptureEmpGps}
                    disabled={capturingEmpGps}
                    className="h-8 text-xs text-blue-900 border-blue-300 hover:bg-blue-50 font-semibold"
                  >
                    {capturingEmpGps ? (
                      <Loader2 className="h-3 w-3 animate-spin mr-1 text-blue-900" />
                    ) : (
                      <Navigation className="h-3 w-3 mr-1 text-blue-900" />
                    )}
                    Capturar GPS do Aparelho
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <CepSmartInput
                    value={empForm.endereco_cep}
                    onChange={(cep) => setEmpForm((prev) => ({ ...prev, endereco_cep: cep }))}
                    currentAddress={{
                      logradouro: empForm.endereco_rua,
                      numero: empForm.endereco_numero,
                      bairro: empForm.endereco_bairro,
                      cidade: empForm.endereco_cidade,
                      uf: empForm.endereco_uf,
                    }}
                    onAddressResolved={(resolved: CepAddressResult) => {
                      setEmpForm((prev) => ({
                        ...prev,
                        endereco_cep: resolved.cep || prev.endereco_cep,
                        endereco_rua: resolved.logradouro || prev.endereco_rua,
                        endereco_bairro: resolved.bairro || prev.endereco_bairro,
                        endereco_cidade: resolved.cidade || prev.endereco_cidade,
                        endereco_uf: resolved.uf || prev.endereco_uf,
                        latitude: resolved.latitude ?? prev.latitude,
                        longitude: resolved.longitude ?? prev.longitude,
                      }))
                    }}
                    showStatusBanner={false}
                  />
                </div>

                <div className="sm:col-span-2 space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">Rua / Logradouro</Label>
                  <Input
                    value={empForm.endereco_rua}
                    onChange={(e) => setEmpForm({ ...empForm, endereco_rua: e.target.value })}
                    placeholder="Ex: Rua das Flores"
                    className="h-9 text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">Número</Label>
                  <Input
                    value={empForm.endereco_numero}
                    onChange={(e) => setEmpForm({ ...empForm, endereco_numero: e.target.value })}
                    placeholder="123"
                    className="h-9 text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">Complemento</Label>
                  <Input
                    value={empForm.endereco_complemento}
                    onChange={(e) =>
                      setEmpForm({ ...empForm, endereco_complemento: e.target.value })
                    }
                    placeholder="Apto 101, Bloco B"
                    className="h-9 text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">Bairro</Label>
                  <Input
                    value={empForm.endereco_bairro}
                    onChange={(e) => setEmpForm({ ...empForm, endereco_bairro: e.target.value })}
                    placeholder="Jardim América"
                    className="h-9 text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">Cidade</Label>
                  <Input
                    value={empForm.endereco_cidade}
                    onChange={(e) => setEmpForm({ ...empForm, endereco_cidade: e.target.value })}
                    placeholder="São Paulo"
                    className="h-9 text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">Estado (UF)</Label>
                  <Input
                    value={empForm.endereco_uf}
                    onChange={(e) =>
                      setEmpForm({ ...empForm, endereco_uf: e.target.value.toUpperCase() })
                    }
                    maxLength={2}
                    placeholder="SP"
                    className="h-9 text-xs uppercase"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-slate-200">
                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold text-slate-600">
                    Latitude Residência
                  </Label>
                  <Input
                    type="number"
                    step="any"
                    value={empForm.latitude != null ? empForm.latitude : ''}
                    onChange={(e) =>
                      setEmpForm({
                        ...empForm,
                        latitude: e.target.value !== '' ? parseFloat(e.target.value) : undefined,
                      })
                    }
                    placeholder="Ex: -23.561684"
                    className="h-8 text-xs font-mono bg-white"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-[11px] font-semibold text-slate-600">
                    Longitude Residência
                  </Label>
                  <Input
                    type="number"
                    step="any"
                    value={empForm.longitude != null ? empForm.longitude : ''}
                    onChange={(e) =>
                      setEmpForm({
                        ...empForm,
                        longitude: e.target.value !== '' ? parseFloat(e.target.value) : undefined,
                      })
                    }
                    placeholder="Ex: -46.655981"
                    className="h-8 text-xs font-mono bg-white"
                  />
                </div>
              </div>

              {empForm.latitude != null && empForm.longitude != null && (
                <div className="text-[11px] text-blue-900 bg-blue-50 p-2 rounded border border-blue-200 flex items-center justify-between">
                  <span>
                    ✓ Coordenadas residenciais salvas:{' '}
                    <strong>
                      {empForm.latitude.toFixed(6)}, {empForm.longitude.toFixed(6)}
                    </strong>
                  </span>
                  <a
                    href={`https://www.google.com/maps?q=${empForm.latitude},${empForm.longitude}`}
                    target="_blank"
                    rel="noreferrer"
                    className="underline font-semibold hover:text-blue-950 ml-2"
                  >
                    Ver no Google Maps ↗
                  </a>
                </div>
              )}
            </div>

            {/* Datas do Funcionário: Admissão e Desligamento (Requisito 7) */}
            <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-2">
              <span className="text-xs font-bold text-slate-900 block flex items-center gap-1.5">
                <Calendar className="h-4 w-4 text-blue-900" /> Datas Contratuais (Requisito 7 & 9)
              </span>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">
                    Data de Admissão {editingEmp ? '(opcional na edição)' : '*'}
                  </Label>
                  <Input
                    type="date"
                    value={empForm.data_admissao}
                    onChange={(e) => setEmpForm({ ...empForm, data_admissao: e.target.value })}
                    required={!editingEmp}
                    className="h-9 text-xs"
                  />
                  <p className="text-[10px] text-slate-400">
                    Base de cálculo para o período aquisitivo e concessivo de férias (CLT). Não é
                    exigida novamente ao editar outros dados.
                  </p>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">
                    Data de Desligamento
                  </Label>
                  <Input
                    type="date"
                    value={empForm.data_desligamento}
                    onChange={(e) => setEmpForm({ ...empForm, data_desligamento: e.target.value })}
                    className="h-9 text-xs"
                  />
                  <p className="text-[10px] text-slate-400">
                    Obrigatório se o funcionário estiver com status "Desligado".
                  </p>
                </div>
              </div>
            </div>

            {/* Contrato e Jornada */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Tipo de Contrato</Label>
                <Select
                  value={empForm.tipo_contrato}
                  onValueChange={(val: any) => {
                    if (val === 'Contratado') {
                      const escalaLivre: EscalaSemanal = {
                        domingo: { trabalha: false, entrada: '', saida: '', intervaloMinutos: 0 },
                        segunda: { trabalha: false, entrada: '', saida: '', intervaloMinutos: 0 },
                        terca: { trabalha: false, entrada: '', saida: '', intervaloMinutos: 0 },
                        quarta: { trabalha: false, entrada: '', saida: '', intervaloMinutos: 0 },
                        quinta: { trabalha: false, entrada: '', saida: '', intervaloMinutos: 0 },
                        sexta: { trabalha: false, entrada: '', saida: '', intervaloMinutos: 0 },
                        sabado: { trabalha: false, entrada: '', saida: '', intervaloMinutos: 0 },
                        tipo_regime: 'livre',
                      }
                      setEmpForm((prev) => ({
                        ...prev,
                        tipo_contrato: val,
                        escala_semanal: escalaLivre,
                        jornada_semanal: 0,
                      }))
                    } else {
                      setEmpForm((prev) => ({ ...prev, tipo_contrato: val }))
                    }
                  }}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="CLT">CLT</SelectItem>
                    <SelectItem value="PJ">PJ</SelectItem>
                    <SelectItem value="Estágio">Estágio</SelectItem>
                    <SelectItem value="Terceirizado">Terceirizado</SelectItem>
                    <SelectItem value="Contratado">
                      Contratado (Empreitada / Terceirizado)
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Salário Base (R$)</Label>
                <Input
                  type="number"
                  step="50"
                  value={empForm.salario_base || ''}
                  onChange={(e) =>
                    setEmpForm({ ...empForm, salario_base: parseFloat(e.target.value) || 0 })
                  }
                  placeholder="0,00"
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Jornada Semanal (h)</Label>
                <Input
                  type="number"
                  value={empForm.jornada_semanal || ''}
                  onChange={(e) =>
                    setEmpForm({ ...empForm, jornada_semanal: parseInt(e.target.value) || 44 })
                  }
                  placeholder="44"
                  className="h-9 text-xs"
                />
              </div>
            </div>

            {/* Campo condicional para CNPJ quando for PJ */}
            {empForm.tipo_contrato === 'PJ' && (
              <div className="p-3 bg-indigo-50/60 rounded-lg border border-indigo-200 space-y-1">
                <Label className="text-xs font-semibold text-indigo-900">
                  CNPJ da Empresa do Colaborador PJ *
                </Label>
                <Input
                  type="text"
                  value={empForm.cnpj || ''}
                  onChange={(e) => setEmpForm({ ...empForm, cnpj: e.target.value })}
                  placeholder="00.000.000/0000-00"
                  className="h-9 text-xs font-mono bg-white"
                />
                <p className="text-[10px] text-indigo-700">
                  Informe o CNPJ da empresa prestadora para fins fiscais e contratuais.
                </p>
              </div>
            )}

            {/* Flag no cadastro: Não provisionar férias e 13º */}
            <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
              <label className="flex items-center gap-2 cursor-pointer text-xs font-medium text-slate-700">
                <Checkbox
                  checked={empForm.nao_provisionar_ferias_13}
                  onCheckedChange={(checked) =>
                    setEmpForm({ ...empForm, nao_provisionar_ferias_13: !!checked })
                  }
                />
                <div>
                  <span className="font-semibold text-slate-900">Não provisionar férias e 13º</span>
                  <p className="text-[11px] text-slate-500">
                    Quando marcado, este colaborador é excluído do cálculo mensal de provisões
                    trabalhistas nos dashboards.
                  </p>
                </div>
              </label>
            </div>

            {/* SEÇÃO DE ESCALA SEMANAL POR FUNCIONÁRIO (Ponto & Jornada MTE 671) */}
            {empForm.tipo_contrato === 'Contratado' ? (
              <div className="p-3 bg-amber-50/70 rounded-lg border border-amber-300 text-xs text-amber-900 space-y-1">
                <div className="font-semibold flex items-center gap-1.5">
                  <Badge className="bg-amber-600 text-white text-[10px]">Regime Livre</Badge>
                  <span>Prestador Terceirizado — sem escala / sem vínculo CLT</span>
                </div>
                <p className="text-[11px] text-amber-800">
                  Colaboradores cadastrados como Contratado têm escala livre forçada, não acumulam
                  banco de horas e não geram previsão de jornada.
                </p>
              </div>
            ) : (
              <div className="p-3 bg-teal-50/40 rounded-lg border border-teal-200/70 space-y-3">
                <EscalaSemanalEditor
                  value={empForm.escala_semanal}
                  onChange={(novaEscala) => {
                    const summary = calculateEscalaTotalHoras(novaEscala)
                    // Atualiza a escala e sincroniza a carga horária semanal e descrição
                    let horasArred = Math.round(summary.minutosSemanais / 60)
                    if (
                      novaEscala.tipo_regime === '12x36_dia' ||
                      novaEscala.tipo_regime === '12x36_noite'
                    ) {
                      horasArred = 42
                    } else if (novaEscala.tipo_regime === '4x3_plantao') {
                      horasArred = 48
                    } else if (novaEscala.tipo_regime === 'livre') {
                      horasArred = 0
                    }

                    setEmpForm((prev) => {
                      return {
                        ...prev,
                        escala_semanal: novaEscala,
                        jornada_semanal: horasArred || prev.jornada_semanal,
                      }
                    })
                  }}
                  showCardWrapper={false}
                />
              </div>
            )}

            {/* SEÇÃO DE BENEFÍCIOS (Requisito 10) */}
            <div className="p-3 bg-blue-50/40 rounded-lg border border-blue-200/60 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <span className="text-xs font-bold text-blue-950 flex items-center gap-1.5">
                    <Gift className="h-4 w-4 text-blue-800" /> Benefícios do Funcionário (Requisito
                    10)
                  </span>
                  <p className="text-[10px] text-slate-500">
                    Marque os benefícios concedidos e preencha os campos específicos quando
                    aplicável.
                  </p>
                </div>
              </div>

              {/* Lista dos tipos EXATOS: VT, VR, Combustível, Ajuda de Custo, Bolsa de Estudo */}
              <div className="space-y-2">
                {BENEFICIOS_OPCOES.map((tipo) => {
                  const item = empForm.beneficios.find((b) => b.tipo === tipo)
                  const isChecked = !!item

                  return (
                    <div
                      key={tipo}
                      className={`p-2.5 rounded-md border transition-colors ${
                        isChecked
                          ? 'bg-white border-blue-300 shadow-2xs'
                          : 'bg-slate-50/60 border-slate-200'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-800">
                          <Checkbox
                            checked={isChecked}
                            onCheckedChange={() => toggleBeneficio(tipo)}
                          />
                          <span>{tipo}</span>
                        </label>

                        {isChecked && (
                          <span className="text-[10px] text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded font-medium">
                            Ativo
                          </span>
                        )}
                      </div>

                      {/* Campos extras conforme Requisito 10:
                          - Ajuda de Custo com campo "finalidade"
                          - Bolsa de Estudo com indicação do curso e duração */}
                      {isChecked && tipo === 'Ajuda de Custo' && (
                        <div className="mt-2 pt-2 border-t border-slate-100">
                          <Label className="text-[11px] font-semibold text-slate-700">
                            Finalidade da Ajuda de Custo *
                          </Label>
                          <Input
                            value={item?.finalidade || ''}
                            onChange={(e) =>
                              updateBeneficioField(tipo, 'finalidade', e.target.value)
                            }
                            placeholder="Ex: Reembolso de deslocamento operacional / Home office"
                            className="h-8 text-xs mt-1"
                          />
                        </div>
                      )}

                      {isChecked && tipo === 'Bolsa de Estudo' && (
                        <div className="mt-2 pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div>
                            <Label className="text-[11px] font-semibold text-slate-700">
                              Curso / Formação *
                            </Label>
                            <Input
                              value={item?.curso || ''}
                              onChange={(e) => updateBeneficioField(tipo, 'curso', e.target.value)}
                              placeholder="Ex: Engenharia Elétrica / Pós-Graduação"
                              className="h-8 text-xs mt-1"
                            />
                          </div>
                          <div>
                            <Label className="text-[11px] font-semibold text-slate-700">
                              Duração *
                            </Label>
                            <Input
                              value={item?.duracao || ''}
                              onChange={(e) =>
                                updateBeneficioField(tipo, 'duracao', e.target.value)
                              }
                              placeholder="Ex: 2 anos / 4 semestres"
                              className="h-8 text-xs mt-1"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Observações Gerais</Label>
              <Textarea
                value={empForm.observacoes}
                onChange={(e) => setEmpForm({ ...empForm, observacoes: e.target.value })}
                placeholder="Anotações de RH, restrições médicas, etc."
                className="text-xs h-16"
              />
            </div>

            <DialogFooter className="gap-2 pt-2 border-t border-slate-100">
              <Button
                type="button"
                variant="outline"
                onClick={() => setEmpDialogOpen(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button type="submit" className="bg-blue-900 hover:bg-blue-950 text-white text-xs">
                Salvar Funcionário
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ========================================================= */}
      {/* DIALOG: REGISTRAR / EDITAR CURSO (Requisitos 3 e 4) */}
      {/* ========================================================= */}
      <Dialog open={courseDialogOpen} onOpenChange={setCourseDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Award className="h-5 w-5 text-blue-900" />
              {editingCourse ? 'Editar / Atualizar Curso' : 'Registrar Curso / Treinamento'}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Vincule um treinamento, reciclagem ou certificação técnica a um funcionário.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveCourse} className="space-y-4 pt-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Funcionário *</Label>
              <Select
                value={courseForm.funcionario}
                onValueChange={(val) => setCourseForm({ ...courseForm, funcionario: val })}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Selecione o funcionário..." />
                </SelectTrigger>
                <SelectContent>
                  {employees.map((e) => (
                    <SelectItem key={e.id} value={e.id}>
                      {e.nome} — {e.cargo}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Nome do Curso / Treinamento *
              </Label>
              <Input
                value={courseForm.nome_curso}
                onChange={(e) => setCourseForm({ ...courseForm, nome_curso: e.target.value })}
                placeholder="Ex: NR-35 Trabalho em Altura / NR-10 Segurança em Eletricidade"
                required
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Instituição Ministrante
              </Label>
              <Input
                value={courseForm.instituicao}
                onChange={(e) => setCourseForm({ ...courseForm, instituicao: e.target.value })}
                placeholder="Ex: SENAI / Intelbras ITEC / SGS"
                className="h-9 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Data Conclusão *</Label>
                <Input
                  type="date"
                  value={courseForm.data_conclusao}
                  onChange={(e) => setCourseForm({ ...courseForm, data_conclusao: e.target.value })}
                  required
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Data de Validade</Label>
                <Input
                  type="date"
                  value={courseForm.data_validade}
                  onChange={(e) => setCourseForm({ ...courseForm, data_validade: e.target.value })}
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Carga Horária (h)</Label>
                <Input
                  type="number"
                  value={courseForm.carga_horaria || ''}
                  onChange={(e) =>
                    setCourseForm({ ...courseForm, carga_horaria: parseInt(e.target.value) || 0 })
                  }
                  placeholder="16"
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Nº do Certificado</Label>
                <Input
                  value={courseForm.numero_certificado}
                  onChange={(e) =>
                    setCourseForm({ ...courseForm, numero_certificado: e.target.value })
                  }
                  placeholder="Ex: CERT-2026-981"
                  className="h-9 text-xs font-mono"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Status da Certificação</Label>
              <Select
                value={courseForm.status}
                onValueChange={(val: any) => setCourseForm({ ...courseForm, status: val })}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Válido">Válido</SelectItem>
                  <SelectItem value="Reciclagem Pendente">Reciclagem Pendente</SelectItem>
                  <SelectItem value="Vencido">Vencido</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setCourseDialogOpen(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button type="submit" className="bg-blue-900 hover:bg-blue-950 text-white text-xs">
                {editingCourse ? 'Atualizar Curso' : 'Salvar Curso'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ========================================================= */}
      {/* DIALOG: SANÇÃO ADMINISTRATIVA (Requisito 8) */}
      {/* ========================================================= */}
      <Dialog open={sancaoDialogOpen} onOpenChange={setSancaoDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-rose-900 flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-rose-700" /> Sanção Disciplinar
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Funcionário:{' '}
              <span className="font-semibold text-slate-800">
                {selectedEmpForSancao?.nome} ({selectedEmpForSancao?.cargo})
              </span>
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            {/* Histórico existente de sanções deste funcionário com botão Excluir */}
            {selectedEmpForSancao?.sancoes && selectedEmpForSancao.sancoes.length > 0 && (
              <div className="p-3 bg-rose-50/50 rounded-lg border border-rose-200/80 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-rose-900 uppercase tracking-wider flex items-center gap-1.5">
                    <ShieldAlert className="h-3.5 w-3.5 text-rose-700" />
                    Histórico Registrado ({selectedEmpForSancao.sancoes.length})
                  </span>
                  <span className="text-[10px] text-rose-700/80">Sanções já lançadas</span>
                </div>
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {selectedEmpForSancao.sancoes.map((sanc, idx) => (
                    <div
                      key={sanc.id || idx}
                      className="p-2 bg-white rounded border border-rose-200 text-xs shadow-2xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <Badge className="bg-rose-700 text-white text-[10px] font-semibold">
                            {sanc.tipo}
                          </Badge>
                          <span className="font-mono text-slate-500 text-[10px]">
                            {formatDate(sanc.data)}
                          </span>
                        </div>
                        {canEditEmployees && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              handlePromptDeleteSancao(
                                selectedEmpForSancao.id,
                                sanc.id,
                                sanc.tipo,
                                sanc.data,
                                selectedEmpForSancao.nome,
                              )
                            }
                            className="h-6 px-1.5 text-[10px] text-rose-700 hover:text-rose-900 hover:bg-rose-50 font-medium"
                            title="Excluir esta sanção"
                          >
                            <Trash2 className="h-3 w-3 mr-1 text-rose-600" />
                            Excluir
                          </Button>
                        )}
                      </div>
                      {sanc.duracao && (
                        <div className="text-[10px] text-amber-800 font-medium">
                          Duração: {sanc.duracao}
                        </div>
                      )}
                      <p className="text-slate-700 text-[11px] leading-tight break-words">
                        {sanc.motivo}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <form onSubmit={handleSaveSancao} className="space-y-4">
              <div className="text-[11px] font-bold text-slate-700 uppercase tracking-wider border-b border-slate-100 pb-1">
                Lançar Nova Sanção
              </div>

              {/* Opções EXATAS conforme Requisito 8:
                  Advertência Verbal, Advertência Escrita, Suspensão, Demissão sem Justa Causa, Demissão com Justa Causa */}
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Tipo de Sanção *</Label>
                <Select
                  value={sancaoForm.tipo}
                  onValueChange={(val: SancaoTipo) => setSancaoForm({ ...sancaoForm, tipo: val })}
                >
                  <SelectTrigger className="h-9 text-xs font-semibold">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {SANCOES_OPCOES.map((opc) => (
                      <SelectItem key={opc} value={opc}>
                        {opc}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Data da Ocorrência *</Label>
                <Input
                  type="date"
                  value={sancaoForm.data}
                  onChange={(e) => setSancaoForm({ ...sancaoForm, data: e.target.value })}
                  required
                  className="h-9 text-xs"
                />
              </div>

              {/* Duração se aplica especificamente no caso de Suspensão (ex. dias) conforme Requisito 8 */}
              {sancaoForm.tipo === 'Suspensão' && (
                <div className="space-y-1 p-2.5 bg-amber-50 rounded border border-amber-200">
                  <Label className="text-xs font-semibold text-amber-900">
                    Duração da Suspensão * (ex: 3 dias)
                  </Label>
                  <Input
                    value={sancaoForm.duracao}
                    onChange={(e) => setSancaoForm({ ...sancaoForm, duracao: e.target.value })}
                    placeholder="Ex: 3 dias / 1 semana"
                    required
                    className="h-8 text-xs bg-white"
                  />
                </div>
              )}

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Motivo e Descrição *</Label>
                <Textarea
                  value={sancaoForm.motivo}
                  onChange={(e) => setSancaoForm({ ...sancaoForm, motivo: e.target.value })}
                  placeholder="Descreva o fato gerador da sanção disciplinar, testemunhas ou cláusulas contratuais infringidas..."
                  required
                  className="text-xs h-24"
                />
              </div>

              {(sancaoForm.tipo === 'Demissão sem Justa Causa' ||
                sancaoForm.tipo === 'Demissão com Justa Causa') && (
                <div className="p-2.5 bg-rose-50 border border-rose-200 rounded text-[11px] text-rose-800 flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
                  <span>
                    Ao salvar uma sanção de demissão, o status do funcionário será atualizado para{' '}
                    <strong>"Desligado"</strong> e a data de desligamento será preenchida.
                  </span>
                </div>
              )}

              <DialogFooter className="gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setSancaoDialogOpen(false)}
                  className="text-xs"
                >
                  Cancelar
                </Button>
                {canEditEmployees && (
                  <Button
                    type="submit"
                    className="bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold"
                  >
                    Registrar Sanção Disciplinar
                  </Button>
                )}
              </DialogFooter>
            </form>
          </div>
        </DialogContent>
      </Dialog>

      {/* ========================================================= */}
      {/* DIALOG: CONTROLE DE FÉRIAS CLT (Requisito 9) */}
      {/* ========================================================= */}
      <Dialog open={feriasDialogOpen} onOpenChange={setFeriasDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-amber-900 flex items-center gap-2">
              <Palmtree className="h-5 w-5 text-amber-700" /> Programação de Férias (CLT)
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Colaborador:{' '}
              <span className="font-semibold text-slate-800">{selectedEmpForFerias?.nome}</span>
            </DialogDescription>
          </DialogHeader>

          {/* Cálculo do Prazo Limite conforme CLT */}
          {selectedEmpForFerias && (
            <div className="p-3 bg-amber-50/70 rounded-lg border border-amber-200 space-y-2 text-xs">
              {(() => {
                const calc = calculateCltVacation(selectedEmpForFerias.data_admissao)
                if (!calc) {
                  return (
                    <div className="text-rose-700 font-medium">
                      O funcionário não possui data de admissão cadastrada para o cálculo CLT.
                    </div>
                  )
                }

                return (
                  <>
                    <div className="flex justify-between items-center text-[11px] border-b border-amber-200/60 pb-1">
                      <span className="text-slate-600">Data de Admissão:</span>
                      <span className="font-semibold text-slate-900 font-mono">
                        {formatDate(calc.admissao.toISOString())}
                      </span>
                    </div>
                    <div className="flex justify-between items-center text-[11px] border-b border-amber-200/60 pb-1">
                      <span className="text-slate-600">Período Aquisitivo:</span>
                      <span className="font-semibold text-slate-900 font-mono">
                        {formatDate(calc.periodoAquisitivoInicio)} até{' '}
                        {formatDate(calc.periodoAquisitivoFim)}
                      </span>
                    </div>
                    <div className="flex justify-between items-center pt-1 font-semibold">
                      <span className="text-amber-950">Prazo Limite de Gozo (CLT):</span>
                      <span
                        className={`font-mono text-sm ${
                          calc.isVencido ? 'text-rose-700 font-bold' : 'text-amber-900'
                        }`}
                      >
                        {formatDate(calc.prazoLimiteGozo)}
                      </span>
                    </div>
                    <p className="text-[10px] text-amber-900/80">
                      * Conforme CLT, o gozo deve ocorrer em até 12 meses após o término do período
                      aquisitivo correspondente.
                    </p>
                  </>
                )
              })()}
            </div>
          )}

          <form onSubmit={handleSaveFerias} className="space-y-4 pt-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Data de Início *</Label>
                <Input
                  type="date"
                  value={feriasForm.data_inicio}
                  onChange={(e) => setFeriasForm({ ...feriasForm, data_inicio: e.target.value })}
                  required
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Duração (dias)</Label>
                <Input
                  type="number"
                  min="1"
                  max="30"
                  value={feriasForm.dias}
                  onChange={(e) =>
                    setFeriasForm({ ...feriasForm, dias: parseInt(e.target.value) || 30 })
                  }
                  required
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Status das Férias</Label>
              <Select
                value={feriasForm.status}
                onValueChange={(val: any) => setFeriasForm({ ...feriasForm, status: val })}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Programada">Programada (agendada)</SelectItem>
                  <SelectItem value="Concedida">Concedida (já gozada / passada)</SelectItem>
                  <SelectItem value="Cancelada">Cancelada</SelectItem>
                </SelectContent>
              </Select>
              <p className="text-[11px] text-slate-500">
                Selecione &quot;Concedida (já gozada / passada)&quot; para lançamentos de férias
                anteriores ou retroativas.
              </p>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Observações / Abono</Label>
              <Input
                value={feriasForm.observacao}
                onChange={(e) => setFeriasForm({ ...feriasForm, observacao: e.target.value })}
                placeholder="Ex: 20 dias + 10 dias de abono pecuniário"
                className="h-9 text-xs"
              />
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setFeriasDialogOpen(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                className="bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold"
              >
                Gravar no Histórico de Férias
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ========================================================= */}
      {/* DIALOG: DETALHES & HISTÓRICO COMPLETO DO FUNCIONÁRIO */}
      {/* ========================================================= */}
      <Dialog open={detailsDialogOpen} onOpenChange={setDetailsDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <History className="h-5 w-5 text-blue-900" />
              Histórico do Funcionário — {selectedEmpForDetails?.nome}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Cargo atual:{' '}
              <span className="font-semibold text-blue-900">{selectedEmpForDetails?.cargo}</span> •
              Status:{' '}
              <Badge variant="outline" className="text-[10px] ml-1">
                {selectedEmpForDetails?.status || 'Ativo'}
              </Badge>
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-6 pt-2">
            {/* 1. Histórico de Mudanças de Cargo e Linha do Tempo (Requisito 3) */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5 uppercase tracking-wider text-slate-500">
                  <ArrowRight className="h-3.5 w-3.5 text-blue-900" /> Histórico de Cargos & Linha
                  do Tempo
                </h4>
                <span className="text-[10px] text-slate-400">
                  Ordenado por data real de início do cargo
                </span>
              </div>

              {/* Cargo Atual em Destaque com período */}
              <div className="p-3 bg-blue-50/70 rounded-lg border border-blue-200 text-xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Badge className="bg-blue-900 text-white text-[10px]">Cargo Atual</Badge>
                    <span className="font-bold text-blue-950 text-sm">
                      {selectedEmpForDetails?.cargo}
                    </span>
                  </div>
                  <span className="text-[11px] font-semibold text-blue-900 bg-white px-2 py-0.5 rounded border border-blue-200">
                    Em aberto (vigente)
                  </span>
                </div>
                <div className="text-[11px] text-slate-600 mt-1.5 flex items-center justify-between flex-wrap gap-1">
                  <span>
                    <strong>Início neste cargo: </strong>
                    {(() => {
                      const hist = selectedEmpForDetails?.historico_cargos
                      if (hist && hist.length > 0) {
                        const sorted = [...hist].sort(
                          (a, b) => new Date(a.data).getTime() - new Date(b.data).getTime(),
                        )
                        const last = sorted[sorted.length - 1]
                        return formatDate(last.data)
                      }
                      return selectedEmpForDetails?.data_admissao
                        ? `${formatDate(selectedEmpForDetails.data_admissao)} (Admissão)`
                        : 'Desde a admissão'
                    })()}
                  </span>
                  <span className="text-slate-500 font-medium">
                    {(() => {
                      const hist = selectedEmpForDetails?.historico_cargos
                      let startDateStr = selectedEmpForDetails?.data_admissao
                      if (hist && hist.length > 0) {
                        const sorted = [...hist].sort(
                          (a, b) => new Date(a.data).getTime() - new Date(b.data).getTime(),
                        )
                        startDateStr = sorted[sorted.length - 1].data
                      }
                      return formatRoleDuration(startDateStr, null)
                    })()}
                  </span>
                </div>
              </div>

              {/* Lista dos registros de mudanças no histórico com data editável e período calculado */}
              {selectedEmpForDetails?.historico_cargos &&
              selectedEmpForDetails.historico_cargos.length > 0 ? (
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold text-slate-700 flex items-center gap-1">
                    <History className="h-3.5 w-3.5 text-slate-500" />
                    Transições e Cargos Anteriores:
                  </div>

                  {(() => {
                    const sorted = [...selectedEmpForDetails.historico_cargos].sort(
                      (a, b) => new Date(a.data).getTime() - new Date(b.data).getTime(),
                    )

                    return sorted.map((hc, idx) => {
                      // O cargo_de foi exercido da data anterior (ou admissão) até a data deste registro
                      const prevChange = idx > 0 ? sorted[idx - 1] : null
                      const cargoDeInicio = prevChange
                        ? prevChange.data
                        : selectedEmpForDetails.data_admissao || null
                      const cargoDeFim = hc.data
                      const duracaoCargoDe = formatRoleDuration(cargoDeInicio, cargoDeFim)

                      // O cargo_para vigora a partir de hc.data até o próximo registro (se houver)
                      const nextChange = idx < sorted.length - 1 ? sorted[idx + 1] : null
                      const cargoParaFim = nextChange ? nextChange.data : null
                      const duracaoCargoPara = formatRoleDuration(hc.data, cargoParaFim)

                      return (
                        <div
                          key={hc.id || idx}
                          className="p-3 bg-slate-50 hover:bg-slate-100/70 transition-colors rounded-lg border border-slate-200 text-xs space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="font-semibold text-slate-900 flex items-center gap-2 flex-wrap">
                                <span className="text-slate-500 line-through bg-slate-200/60 px-1.5 py-0.5 rounded">
                                  {hc.cargo_de}
                                </span>
                                <span className="text-blue-900 font-bold">&rarr;</span>
                                <span className="text-blue-950 font-bold bg-blue-100/70 px-1.5 py-0.5 rounded text-sm">
                                  {hc.cargo_para}
                                </span>
                              </div>
                              {hc.observacao && (
                                <div className="text-[11px] text-slate-500 mt-1">
                                  {hc.observacao}
                                </div>
                              )}
                              {hc.atualizado_em && (
                                <div className="text-[10px] text-slate-400">
                                  Registrado / editado em:{' '}
                                  {new Date(hc.atualizado_em).toLocaleString('pt-BR')}
                                </div>
                              )}
                            </div>

                            {canEditEmployees && (
                              <div className="flex items-center gap-1 shrink-0">
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => handleOpenEditRoleItem(hc)}
                                  className="h-7 px-2 text-[11px] font-medium border-blue-300 text-blue-900 hover:bg-blue-50"
                                  title="Editar data retroativa e dados deste cargo"
                                >
                                  <Edit2 className="h-3 w-3 mr-1" /> Editar Data
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleDeleteRoleItem(hc.id)}
                                  className="h-7 w-7 p-0 text-slate-400 hover:text-rose-600"
                                  title="Excluir do histórico"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            )}
                          </div>

                          {/* Período de duração detalhado */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 border-t border-slate-200/70 text-[11px]">
                            <div className="bg-white p-2 rounded border border-slate-200">
                              <span className="text-slate-400 block text-[10px] uppercase font-semibold">
                                Cargo Anterior ({hc.cargo_de}):
                              </span>
                              <div className="font-medium text-slate-700">
                                {cargoDeInicio ? formatDate(cargoDeInicio) : 'Início'} até{' '}
                                {formatDate(cargoDeFim)}
                              </div>
                              <div className="text-[10px] text-slate-500 font-semibold">
                                Duração: {duracaoCargoDe}
                              </div>
                            </div>

                            <div className="bg-white p-2 rounded border border-slate-200">
                              <span className="text-blue-900 block text-[10px] uppercase font-semibold">
                                Cargo Promovido ({hc.cargo_para}):
                              </span>
                              <div className="font-medium text-blue-950 font-mono">
                                Início: {formatDate(hc.data)}
                                {cargoParaFim ? ` até ${formatDate(cargoParaFim)}` : ' (em aberto)'}
                              </div>
                              <div className="text-[10px] text-blue-900 font-semibold">
                                Duração: {duracaoCargoPara}
                              </div>
                            </div>
                          </div>
                        </div>
                      )
                    })
                  })()}
                </div>
              ) : (
                <p className="text-xs text-slate-400 italic bg-slate-50 p-3 rounded border border-slate-100">
                  Nenhuma mudança de cargo anterior registrada. O cargo atual é o mesmo desde a
                  contratação.
                </p>
              )}
            </div>

            {/* 2. Histórico de Sanções Administrativas (Requisito 8) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5 uppercase tracking-wider text-slate-500">
                  <ShieldAlert className="h-3.5 w-3.5 text-rose-700" /> Sanções Administrativas
                </h4>
                {selectedEmpForDetails?.sancoes && selectedEmpForDetails.sancoes.length > 0 && (
                  <span className="text-[10px] text-rose-700 font-medium">
                    {selectedEmpForDetails.sancoes.length} registro(s)
                  </span>
                )}
              </div>
              {selectedEmpForDetails?.sancoes && selectedEmpForDetails.sancoes.length > 0 ? (
                <div className="space-y-2">
                  {selectedEmpForDetails.sancoes.map((sanc, idx) => {
                    const isOwnColab = user && selectedEmpForDetails?.user === user.id
                    // A sanção SÓ APARECE PARA O FUNCIONÁRIO após a publicação
                    if (
                      isOwnColab &&
                      sanc.status_aprovacao !== 'publicada' &&
                      sanc.status_aprovacao !== 'aplicada'
                    ) {
                      return null
                    }

                    return (
                      <div
                        key={sanc.id || idx}
                        className="p-3 bg-rose-50/60 rounded-lg border border-rose-200 text-xs space-y-1 relative"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Badge className="bg-rose-700 text-white text-[11px] font-semibold">
                              {sanc.tipo}
                            </Badge>
                            <span className="font-mono text-slate-600 text-[11px]">
                              {formatDate(sanc.data)}
                            </span>
                          </div>
                          {canEditEmployees && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() =>
                                handlePromptDeleteSancao(
                                  selectedEmpForDetails.id,
                                  sanc.id,
                                  sanc.tipo,
                                  sanc.data,
                                  selectedEmpForDetails.nome,
                                )
                              }
                              className="h-7 px-2 text-[11px] text-rose-700 hover:text-rose-900 hover:bg-rose-100 font-medium"
                              title="Excluir sanção disciplinar"
                            >
                              <Trash2 className="h-3 w-3 mr-1 text-rose-600" />
                              Excluir
                            </Button>
                          )}
                        </div>
                        {sanc.duracao && (
                          <div className="text-[11px] text-amber-900 font-semibold">
                            Duração da Suspensão: {sanc.duracao}
                          </div>
                        )}
                        <p className="text-slate-700 text-[11px] pt-1">
                          <strong>Motivo:</strong> {sanc.motivo}
                        </p>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <p className="text-xs text-slate-400 italic bg-slate-50 p-2.5 rounded border border-slate-100">
                  Nenhuma sanção disciplinar registrada para este colaborador.
                </p>
              )}
            </div>

            {/* 3. Histórico de Férias Concedidas / Programadas (Requisito 9) */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5 uppercase tracking-wider text-slate-500">
                <Palmtree className="h-3.5 w-3.5 text-amber-700" /> Histórico de Férias
              </h4>
              {selectedEmpForDetails?.tipo_contrato === 'Contratado' ? (
                <div className="p-3 bg-amber-50/70 rounded-lg border border-amber-300 text-xs text-amber-900 flex items-center gap-2">
                  <Badge variant="outline" className="bg-amber-100 text-amber-900 border-amber-300">
                    Regime Livre / Prestador Terceirizado — sem vínculo CLT
                  </Badge>
                  <span>Não aplicável a Contratado (sem férias nem banco de horas CLT).</span>
                </div>
              ) : selectedEmpForDetails?.historico_ferias &&
                selectedEmpForDetails.historico_ferias.length > 0 ? (
                <div className="space-y-2">
                  {selectedEmpForDetails.historico_ferias.map((fer, idx) => (
                    <div
                      key={fer.id || idx}
                      className="p-2.5 bg-amber-50/50 rounded-lg border border-amber-200 text-xs flex items-center justify-between gap-2"
                    >
                      <div className="space-y-0.5">
                        <div className="font-semibold text-slate-900">
                          {fer.dias} dias — {formatDate(fer.data_inicio)} até{' '}
                          {formatDate(fer.data_fim)}
                        </div>
                        {fer.observacao && (
                          <div className="text-[10px] text-slate-500">{fer.observacao}</div>
                        )}
                        {fer.prazo_limite_gozo && (
                          <div className="text-[10px] text-amber-900">
                            Prazo limite CLT: {formatDate(fer.prazo_limite_gozo)}
                          </div>
                        )}
                        {/* Status de ciência do funcionário */}
                        {fer.ciencia_funcionario ? (
                          <div className="text-[10px] text-emerald-700 font-medium flex items-center gap-1 pt-0.5">
                            <CheckCircle className="h-3 w-3 text-emerald-600" />
                            <span>
                              Ciência confirmada pelo colaborador em{' '}
                              {formatDate(fer.data_ciencia_funcionario || '')}
                            </span>
                          </div>
                        ) : (
                          <div className="text-[10px] text-amber-800 font-medium pt-0.5">
                            Pendente de confirmação de ciência pelo colaborador
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0 flex-wrap justify-end">
                        <Badge
                          variant="outline"
                          className={
                            fer.status === 'Concedida'
                              ? 'bg-emerald-100 text-emerald-800 border-emerald-300 font-semibold'
                              : fer.status === 'Cancelada'
                                ? 'bg-rose-100 text-rose-800 border-rose-300 font-semibold'
                                : 'bg-amber-100 text-amber-800 border-amber-300 font-semibold'
                          }
                        >
                          {fer.status}
                        </Badge>

                        {/* Botão para o próprio colaborador dar ciência da programação */}
                        {!fer.ciencia_funcionario &&
                          fer.status === 'Programada' &&
                          ((user && selectedEmpForDetails.user === user.id) ||
                            (user &&
                              selectedEmpForDetails.email &&
                              user.email &&
                              selectedEmpForDetails.email.toLowerCase() ===
                                user.email.toLowerCase())) && (
                            <Button
                              type="button"
                              size="sm"
                              onClick={() =>
                                handleConfirmCienciaFerias(fer, selectedEmpForDetails.id)
                              }
                              className="h-7 px-2 text-[11px] bg-emerald-700 hover:bg-emerald-800 text-white font-medium"
                              title="Confirmar ciência do período programado de férias"
                            >
                              <FileCheck className="h-3 w-3 mr-1" />
                              Confirmar Ciência de Férias
                            </Button>
                          )}

                        {canEditEmployees && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              handleOpenChangeFeriasStatus(fer, selectedEmpForDetails.id)
                            }
                            className="h-7 px-2 text-[11px] font-medium border-amber-300 text-amber-900 hover:bg-amber-100"
                            title="Alterar o estado deste lançamento de férias"
                          >
                            <Edit2 className="h-3 w-3 mr-1" /> Alterar estado
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-400 italic bg-slate-50 p-2.5 rounded border border-slate-100">
                  Nenhum registro de férias armazenado ainda.
                </p>
              )}
            </div>

            {/* 4. Benefícios Ativos (Requisito 10) */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5 uppercase tracking-wider text-slate-500">
                <Gift className="h-3.5 w-3.5 text-blue-800" /> Benefícios Atribuídos
              </h4>
              {selectedEmpForDetails?.beneficios && selectedEmpForDetails.beneficios.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {selectedEmpForDetails.beneficios.map((b, idx) => (
                    <div
                      key={b.id || idx}
                      className="p-2.5 bg-blue-50/40 rounded-lg border border-blue-200 text-xs space-y-0.5"
                    >
                      <div className="font-bold text-blue-950 flex items-center justify-between">
                        <span>{b.tipo}</span>
                        <span className="text-[10px] text-emerald-700 bg-emerald-50 px-1 rounded">
                          Ativo
                        </span>
                      </div>
                      {b.finalidade && (
                        <div className="text-[11px] text-slate-600">
                          <strong>Finalidade:</strong> {b.finalidade}
                        </div>
                      )}
                      {b.curso && (
                        <div className="text-[11px] text-slate-600">
                          <strong>Curso:</strong> {b.curso}
                        </div>
                      )}
                      {b.duracao && (
                        <div className="text-[11px] text-slate-600">
                          <strong>Duração:</strong> {b.duracao}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-400 italic bg-slate-50 p-2.5 rounded border border-slate-100">
                  Nenhum benefício associado a este colaborador.
                </p>
              )}
            </div>

            {/* 5. Dados da Habilitação / CNH e Multas */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-slate-900 flex items-center gap-1.5 uppercase tracking-wider text-slate-500">
                  <Car className="h-3.5 w-3.5 text-blue-900" /> Habilitação (CNH) e Infrações
                </h4>
                {selectedEmpForDetails?.cnh_numero && (
                  <Badge
                    variant="outline"
                    className="text-[10px] font-mono bg-blue-50 text-blue-900 border-blue-200"
                  >
                    CNH: {selectedEmpForDetails.cnh_numero}
                  </Badge>
                )}
              </div>

              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-xs">
                {selectedEmpForDetails?.cnh_numero ? (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div>
                      <span className="text-slate-500 block text-[10px]">Número da CNH</span>
                      <strong className="font-mono text-slate-900">
                        {selectedEmpForDetails.cnh_numero}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[10px]">Categoria</span>
                      <strong className="text-slate-900">
                        {selectedEmpForDetails.cnh_categoria || 'Não informada'}
                      </strong>
                    </div>
                    <div>
                      <span className="text-slate-500 block text-[10px]">Validade da CNH</span>
                      <strong className="text-slate-900">
                        {selectedEmpForDetails.cnh_validade
                          ? formatDate(selectedEmpForDetails.cnh_validade)
                          : 'Não informada'}
                      </strong>
                    </div>
                  </div>
                ) : (
                  <p className="text-slate-400 italic">
                    Nenhuma CNH cadastrada para este colaborador. Para adicionar, edite os dados do
                    funcionário.
                  </p>
                )}
              </div>
            </div>
          </div>

          <DialogFooter className="pt-4 border-t border-slate-100">
            <Button
              type="button"
              variant="outline"
              onClick={() => setDetailsDialogOpen(false)}
              className="text-xs"
            >
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ========================================================= */}
      {/* DIALOG: EDITAR DATA RETROATIVA / DETALHES DE CARGO */}
      {/* ========================================================= */}
      <Dialog open={roleEditDialogOpen} onOpenChange={setRoleEditDialogOpen}>
        <DialogContent className="max-w-md">
          <form onSubmit={handleSaveRoleItem}>
            <DialogHeader>
              <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Edit2 className="h-5 w-5 text-blue-900" />
                Editar Histórico de Cargo
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Ajuste a data real (retroativa) de início do cargo para que os períodos de duração
                fiquem fiéis à realidade.
              </DialogDescription>
            </DialogHeader>

            {editingRoleItem && (
              <div className="space-y-3 py-3">
                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">
                    Data Real da Mudança (Data de Início do Novo Cargo) *
                  </Label>
                  <Input
                    type="date"
                    value={editingRoleItem.data}
                    onChange={(e) =>
                      setEditingRoleItem({ ...editingRoleItem, data: e.target.value })
                    }
                    required
                    className="h-9 text-xs"
                  />
                  <span className="text-[10px] text-slate-500">
                    Esta data define o término do cargo anterior e o início do novo.
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-slate-700">
                      Cargo Anterior (De) *
                    </Label>
                    <Input
                      value={editingRoleItem.cargo_de}
                      onChange={(e) =>
                        setEditingRoleItem({ ...editingRoleItem, cargo_de: e.target.value })
                      }
                      required
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold text-slate-700">
                      Novo Cargo (Para) *
                    </Label>
                    <Input
                      value={editingRoleItem.cargo_para}
                      onChange={(e) =>
                        setEditingRoleItem({ ...editingRoleItem, cargo_para: e.target.value })
                      }
                      required
                      className="h-8 text-xs font-semibold text-blue-950"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">
                    Observações / Motivo da Promoção
                  </Label>
                  <Textarea
                    value={editingRoleItem.observacao}
                    onChange={(e) =>
                      setEditingRoleItem({ ...editingRoleItem, observacao: e.target.value })
                    }
                    rows={2}
                    placeholder="Ex: Promoção por mérito, aprovação em teste técnico..."
                    className="text-xs"
                  />
                </div>
              </div>
            )}

            <DialogFooter className="pt-3 border-t border-slate-100">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setRoleEditDialogOpen(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                className="bg-blue-900 hover:bg-blue-800 text-white text-xs font-semibold"
              >
                Salvar Alterações
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ========================================================= */}
      {/* DIALOG: ALTERAR ESTADO DAS FÉRIAS ANTERIORES */}
      {/* ========================================================= */}
      <Dialog open={feriasStatusDialogOpen} onOpenChange={setFeriasStatusDialogOpen}>
        <DialogContent className="max-w-md">
          <form onSubmit={handleSaveFeriasStatus}>
            <DialogHeader>
              <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Palmtree className="h-5 w-5 text-amber-700" />
                Alterar Estado das Férias
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Altere o estado deste lançamento de férias no histórico do colaborador.
              </DialogDescription>
            </DialogHeader>

            {editingFeriasItem && (
              <div className="space-y-4 py-3">
                <div className="p-3 bg-amber-50/70 rounded-lg border border-amber-200 text-xs space-y-1">
                  <div className="font-semibold text-slate-900">
                    Período: {formatDate(editingFeriasItem.item.data_inicio)} até{' '}
                    {formatDate(editingFeriasItem.item.data_fim)} ({editingFeriasItem.item.dias}{' '}
                    dias)
                  </div>
                  {editingFeriasItem.item.observacao && (
                    <div className="text-[11px] text-slate-600">
                      <strong>Obs:</strong> {editingFeriasItem.item.observacao}
                    </div>
                  )}
                  <div className="text-[11px] text-slate-600 flex items-center gap-2 pt-1">
                    <span>Estado atual:</span>
                    <Badge
                      variant="outline"
                      className={
                        editingFeriasItem.item.status === 'Concedida'
                          ? 'bg-emerald-100 text-emerald-800 border-emerald-300 font-semibold'
                          : editingFeriasItem.item.status === 'Cancelada'
                            ? 'bg-rose-100 text-rose-800 border-rose-300 font-semibold'
                            : 'bg-amber-100 text-amber-800 border-amber-300 font-semibold'
                      }
                    >
                      {editingFeriasItem.item.status}
                    </Badge>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Novo Estado das Férias *
                  </Label>
                  <Select
                    value={editingFeriasItem.newStatus}
                    onValueChange={(val: 'Programada' | 'Concedida' | 'Cancelada') =>
                      setEditingFeriasItem({ ...editingFeriasItem, newStatus: val })
                    }
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Programada">
                        Programada (agendada / pendente de gozo)
                      </SelectItem>
                      <SelectItem value="Concedida">Concedida (já gozada / concluída)</SelectItem>
                      <SelectItem value="Cancelada">
                        Cancelada (revogada ou não usufruída)
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  <p className="text-[11px] text-slate-500">
                    Ao selecionar &quot;Concedida&quot;, as férias são confirmadas como usufruídas
                    no histórico.
                  </p>
                </div>
              </div>
            )}

            <DialogFooter className="pt-3 border-t border-slate-100">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={savingFeriasStatus}
                onClick={() => {
                  setFeriasStatusDialogOpen(false)
                  setEditingFeriasItem(null)
                }}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={savingFeriasStatus}
                className="bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold"
              >
                {savingFeriasStatus ? 'Salvando...' : 'Confirmar e Atualizar Estado'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ========================================================= */}
      {/* ALERT DIALOG: CONFIRMAÇÃO DE EXCLUSÃO DE SANÇÃO */}
      {/* ========================================================= */}
      <AlertDialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base font-bold text-rose-900 flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-rose-600" />
              Excluir esta sanção do histórico?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-slate-600 space-y-2 pt-1">
              <div>Você está prestes a remover permanentemente a sanção:</div>
              {sancaoToDelete && (
                <div className="p-2.5 bg-rose-50 rounded border border-rose-200 text-xs text-slate-800 font-medium">
                  <div>
                    <strong>Tipo:</strong> {sancaoToDelete.sancaoTipo}
                  </div>
                  <div>
                    <strong>Data:</strong> {formatDate(sancaoToDelete.sancaoData)}
                  </div>
                  {sancaoToDelete.employeeNome && (
                    <div>
                      <strong>Colaborador:</strong> {sancaoToDelete.employeeNome}
                    </div>
                  )}
                </div>
              )}
              <p className="text-[11px] text-slate-500">
                Esta exclusão é permanente e removerá o registro de sanção do banco de dados,
                mantendo intactos todos os demais dados (cargos, férias, benefícios e status).
              </p>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2">
            <AlertDialogCancel
              disabled={deletingSancao}
              onClick={() => {
                setDeleteConfirmOpen(false)
                setSancaoToDelete(null)
              }}
              className="text-xs"
            >
              Cancelar
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={deletingSancao}
              onClick={handleConfirmDeleteSancao}
              className="bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold"
            >
              {deletingSancao ? 'Excluindo...' : 'Sim, Excluir Sanção'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* ========================================================= */}
      {/* DIÁLOGOS INTEGRADORES: EPIS, FERRAMENTAS/UNIFORMES E ATESTADOS */}
      {/* ========================================================= */}
      <EmployeeItemsDialog
        open={itemsDialogOpen}
        onOpenChange={setItemsDialogOpen}
        employee={selectedEmpForItems}
        mode={itemsDialogMode}
        canManage={canEditEmployees}
        isSelfEmployee={Boolean(
          selectedEmpForItems &&
          user &&
          (selectedEmpForItems.user === user.id ||
            (selectedEmpForItems.email &&
              user.email &&
              selectedEmpForItems.email.toLowerCase() === user.email.toLowerCase())),
        )}
        items={
          selectedEmpForItems
            ? employeeItems.filter((i) => i.funcionario === selectedEmpForItems.id)
            : []
        }
        onItemUpdated={loadData}
      />

      <EmployeeAtestadosDialog
        open={atestadosDialogOpen}
        onOpenChange={setAtestadosDialogOpen}
        employee={selectedEmpForAtestados}
        canManage={canEditEmployees}
        isSelfEmployee={Boolean(
          selectedEmpForAtestados &&
          user &&
          (selectedEmpForAtestados.user === user.id ||
            (selectedEmpForAtestados.email &&
              user.email &&
              selectedEmpForAtestados.email.toLowerCase() === user.email.toLowerCase())),
        )}
        atestados={
          selectedEmpForAtestados
            ? employeeAtestados.filter((a) => a.funcionario === selectedEmpForAtestados.id)
            : []
        }
        onAtestadosUpdated={loadData}
      />
    </div>
  )
}
