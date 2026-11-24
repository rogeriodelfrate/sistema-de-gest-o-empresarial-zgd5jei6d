import React, { useState, useEffect, useMemo } from 'react'
import {
  Users,
  Search,
  Plus,
  Edit2,
  Trash2,
  Filter,
  Palmtree,
  Shield,
  ShieldAlert,
  Wrench,
  FileText,
  Calendar,
  Gift,
  Clock,
  History,
  AlertTriangle,
  MapPin,
  Navigation,
  Loader2,
  Building2,
  Clock4,
  ExternalLink,
} from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Checkbox } from '@/components/ui/checkbox'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'

import pb from '@/lib/pocketbase/client'
import {
  EmployeeModel,
  EmployeeItemModel,
  EmployeeAtestadoModel,
  EmployeeCourseModel,
  UserModel,
  VehicleModel,
  EmployeeStatus,
  BeneficioItem,
  BeneficioTipo,
  EscalaSemanal,
  HistoricoCargo,
  SancaoAdministrativa,
  SancaoTipo,
  FeriasItem,
  EmployeeDocumentModel,
  DepartmentModel,
} from '@/types/erp'
import { listActiveAllocationDepartments } from '@/services/dashboardDataService'
import { formatCPFCNPJ, formatDate } from '@/lib/formatters'
import { calculateCltVacation } from '@/lib/cltVacation'
import { sortByNome } from '@/lib/sortUtils'
import {
  buildDefaultEscalaFromLegacy,
  calculateEscalaTotalHoras,
} from '@/services/timeClockService'
import { geocodeAddress, captureCurrentCoordinates } from '@/services/geolocationService'
import { MapPinAdjuster } from '@/components/common/MapPinAdjuster'
import { CepSmartInput } from '@/components/common/CepSmartInput'
import { CepAddressResult } from '@/services/cepService'
import { EscalaSemanalEditor } from '@/components/ponto/EscalaSemanalEditor'
import { ManagerTimeMirrorView } from '@/pages/ponto/ManagerTimeMirrorView'
import { DpDocumentosTab } from '@/pages/dprh/DpDocumentosTab'
import { DpBeneficiosTab } from '@/pages/dprh/DpBeneficiosTab'
import { EmployeeItemsDialog } from '@/pages/employees/EmployeeItemsDialog'
import { EmployeeAtestadosDialog } from '@/pages/employees/EmployeeAtestadosDialog'
import { useToast } from '@/hooks/use-toast'

const BENEFICIOS_OPCOES: BeneficioTipo[] = [
  'VT',
  'VR',
  'Combustível',
  'Ajuda de Custo',
  'Bolsa de Estudo',
]

interface EmployeeManagementTabProps {
  canManage: boolean
  onEmployeeUpdated?: () => void
  currentUserId?: string
  systemUsers?: UserModel[] | Array<{ id: string; name: string; email: string }>
}

export function EmployeeManagementTab({
  canManage,
  onEmployeeUpdated,
  currentUserId,
  systemUsers: initialSystemUsers,
}: EmployeeManagementTabProps) {
  const { toast } = useToast()

  // Sub-seções da aba de gestão de colaboradores
  const [activeSubTab, setActiveSubTab] = useState<
    'cadastros' | 'ponto' | 'documentos' | 'beneficios'
  >('cadastros')

  // Listagens
  const [employees, setEmployees] = useState<EmployeeModel[]>([])
  const [systemUsers, setSystemUsers] = useState<
    Array<{ id: string; name: string; email: string }>
  >(() =>
    initialSystemUsers && initialSystemUsers.length > 0
      ? initialSystemUsers.map((u) => ({
          id: u.id,
          name: (u as any).name || '',
          email: (u as any).email || '',
        }))
      : [],
  )
  const [employeeItems, setEmployeeItems] = useState<EmployeeItemModel[]>([])
  const [employeeAtestados, setEmployeeAtestados] = useState<EmployeeAtestadoModel[]>([])
  const [courses, setCourses] = useState<EmployeeCourseModel[]>([])
  const [vehicles, setVehicles] = useState<VehicleModel[]>([])
  const [departments, setDepartments] = useState<DepartmentModel[]>([])
  const [allDepartments, setAllDepartments] = useState<DepartmentModel[]>([])
  const [jobPositions, setJobPositions] = useState<
    Array<{ id: string; titulo: string; departamento?: string }>
  >([])
  const [loading, setLoading] = useState(true)

  // Filtros de listagem de colaboradores
  const [searchTerm, setSearchTerm] = useState('')
  const [statusFilter, setStatusFilter] = useState<'Todos' | 'Ativo' | 'Férias' | 'Desligado'>(
    'Todos',
  )
  const [departmentFilter, setDepartmentFilter] = useState<string>('all')

  // Modais de Cadastro / Edição
  const [empDialogOpen, setEmpDialogOpen] = useState(false)
  const [editingEmp, setEditingEmp] = useState<EmployeeModel | null>(null)
  const [fetchingEmpGeo, setFetchingEmpGeo] = useState(false)
  const [capturingEmpGps, setCapturingEmpGps] = useState(false)
  const [empPinOpen, setEmpPinOpen] = useState(false)
  const [savingEmpPin, setSavingEmpPin] = useState(false)

  // Modais de Sanções, Férias e Detalhes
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
  const [sancaoToDelete, setSancaoToDelete] = useState<{
    employeeId: string
    sancaoId: string
    sancaoTipo: string
  } | null>(null)
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false)
  const [deletingSancao, setDeletingSancao] = useState(false)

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

  const [detailsDialogOpen, setDetailsDialogOpen] = useState(false)
  const [selectedEmpForDetails, setSelectedEmpForDetails] = useState<EmployeeModel | null>(null)

  // Diálogos de EPIs e Atestados
  const [itemsDialogOpen, setItemsDialogOpen] = useState(false)
  const [itemsDialogMode, setItemsDialogMode] = useState<'epi' | 'tools_uniforms'>('epi')
  const [selectedEmpForItems, setSelectedEmpForItems] = useState<EmployeeModel | null>(null)
  const [atestadosDialogOpen, setAtestadosDialogOpen] = useState(false)
  const [selectedEmpForAtestados, setSelectedEmpForAtestados] = useState<EmployeeModel | null>(null)

  // Formulário do Funcionário
  const [empForm, setEmpForm] = useState<{
    nome: string
    cargo: string
    departamentoId: string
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
    data_mudanca_cargo: string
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
    departamentoId: '',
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

  // Sincronizar systemUsers de forma reativa a partir da prop initialSystemUsers do componente pai
  useEffect(() => {
    if (initialSystemUsers && initialSystemUsers.length > 0) {
      setSystemUsers(
        initialSystemUsers.map((u) => ({
          id: u.id,
          name: (u as any).name || '',
          email: (u as any).email || '',
        })),
      )
    }
  }, [initialSystemUsers])

  // Carregar dados
  const loadData = async () => {
    setLoading(true)
    try {
      // Carregar dados locais da aba; se prop systemUsers não estiver pronta, faz fallback gracioso
      const promises: [
        Promise<EmployeeModel[]>,
        Promise<UserModel[]>,
        Promise<EmployeeItemModel[]>,
        Promise<EmployeeAtestadoModel[]>,
        Promise<EmployeeCourseModel[]>,
        Promise<VehicleModel[]>,
      ] = [
        pb.collection('employees').getFullList<EmployeeModel>({ sort: 'nome' }),
        initialSystemUsers && initialSystemUsers.length > 0
          ? Promise.resolve(initialSystemUsers as UserModel[])
          : pb
              .collection('users')
              .getFullList<UserModel>({ sort: 'name' })
              .catch(() => [] as UserModel[]),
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
          .collection('employee_courses')
          .getFullList<EmployeeCourseModel>({
            sort: 'data_validade',
            expand: 'funcionario',
          })
          .catch(() => [] as EmployeeCourseModel[]),
        pb
          .collection('vehicles')
          .getFullList<VehicleModel>({ sort: 'placa' })
          .catch(() => [] as VehicleModel[]),
      ]

      const [eRes, uRes, itemsRes, atestRes, cRes, vRes] = await Promise.all(promises)

      // Carregar departamentos ativos e legados + cargos de rh_job_positions
      try {
        const deptAllocation = await listActiveAllocationDepartments()
        setDepartments(deptAllocation.active)
        setAllDepartments(deptAllocation.all)
      } catch (errDept) {
        console.warn('Erro ao carregar departamentos:', errDept)
      }

      try {
        const jobsRes = await pb
          .collection('rh_job_positions')
          .getFullList<{ id: string; titulo: string; departamento?: string }>({
            sort: 'titulo',
          })
        setJobPositions(jobsRes)
      } catch (errJobs) {
        console.warn('Erro ao carregar rh_job_positions:', errJobs)
      }

      setEmployees(sortByNome(eRes, (e) => e.nome))
      if (uRes && uRes.length > 0) {
        setSystemUsers(uRes.map((u) => ({ id: u.id, name: u.name || '', email: u.email || '' })))
      }
      setEmployeeItems(itemsRes)
      setEmployeeAtestados(atestRes)
      setCourses(cRes)
      setVehicles(vRes)
    } catch (err) {
      console.error('Erro ao carregar colaboradores no DP/RH:', err)
      toast({
        title: 'Erro ao carregar dados',
        description: 'Não foi possível carregar os colaboradores.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  // Geocodificação residencial
  const triggerEmpGeocoding = async () => {
    if (!empForm.endereco_rua && !empForm.endereco_cep && !empForm.endereco_cidade) return
    setFetchingEmpGeo(true)
    try {
      const geo = await geocodeAddress({
        logradouro: empForm.endereco_rua,
        numero: empForm.endereco_numero,
        bairro: empForm.endereco_bairro,
        cidade: empForm.endereco_cidade,
        uf: empForm.endereco_uf,
        cep: empForm.endereco_cep,
      })
      if (geo) {
        setEmpForm((prev) => ({
          ...prev,
          latitude: geo.latitude,
          longitude: geo.longitude,
        }))
        toast({
          title: 'Coordenadas obtidas',
          description: `Lat: ${geo.latitude.toFixed(5)}, Lon: ${geo.longitude.toFixed(5)}`,
        })
      }
    } catch (err) {
      console.warn('Geocodificação falhou:', err)
    } finally {
      setFetchingEmpGeo(false)
    }
  }

  const handleCaptureEmpGps = async () => {
    setCapturingEmpGps(true)
    try {
      const res = await captureCurrentCoordinates()
      if (res.withoutGeo || res.latitude == null || res.longitude == null) {
        toast({
          title: 'Não foi possível capturar GPS',
          description: res.error || 'Verifique as permissões de localização.',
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
          description: `Lat: ${res.latitude.toFixed(5)}, Lon: ${res.longitude.toFixed(5)}`,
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

  // Ajustar pin: grava a coordenada marcada direto no registro do funcionário
  // (mesmo padrão de SuppliersList — sem geocodificação, o pin é a fonte)
  const persistEmpPin = async (lat: number, lng: number) => {
    if (!editingEmp?.id) {
      setEmpForm((prev) => ({ ...prev, latitude: lat, longitude: lng }))
      toast({ title: 'Pin ajustado', description: 'Salve o cadastro para gravar o colaborador.' })
      return
    }
    setSavingEmpPin(true)
    try {
      await pb.collection('employees').update(editingEmp.id, { latitude: lat, longitude: lng })
      setEmpForm((prev) => ({ ...prev, latitude: lat, longitude: lng }))
      setEmployees((prev) =>
        prev.map((e) => (e.id === editingEmp.id ? { ...e, latitude: lat, longitude: lng } : e)),
      )
      toast({ title: 'Coordenada gravada', description: 'Pin ajustado com sucesso.' })
    } catch (err: any) {
      console.error('Erro ao gravar pin do colaborador:', err)
      toast({
        title: 'Erro ao gravar pin',
        description: err?.message || 'Não foi possível gravar a coordenada.',
        variant: 'destructive',
      })
    } finally {
      setSavingEmpPin(false)
    }
  }

  // Handlers do Formulário de Funcionário
  const handleOpenEmpDialog = (emp?: EmployeeModel) => {
    if (emp) {
      setEditingEmp(emp)
      const benefs: BeneficioItem[] = Array.isArray(emp.beneficios) ? emp.beneficios : []
      setEmpForm({
        nome: emp.nome || '',
        cargo: emp.cargo || '',
        departamentoId: emp.departamento || '',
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
        departamentoId: '',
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
      let currentLat =
        typeof empForm.latitude === 'number' && !isNaN(empForm.latitude) && empForm.latitude !== 0
          ? empForm.latitude
          : undefined
      let currentLng =
        typeof empForm.longitude === 'number' &&
        !isNaN(empForm.longitude) &&
        empForm.longitude !== 0
          ? empForm.longitude
          : undefined

      // Geocodificação automática antes de salvar caso o funcionário tenha endereço mas falte coordenada
      if (
        (currentLat == null || currentLng == null) &&
        (empForm.endereco_rua || empForm.endereco_cep || empForm.endereco_cidade)
      ) {
        try {
          const autoGeo = await geocodeAddress({
            logradouro: empForm.endereco_rua,
            numero: empForm.endereco_numero,
            bairro: empForm.endereco_bairro,
            cidade: empForm.endereco_cidade || 'São Paulo',
            uf: empForm.endereco_uf || 'SP',
            cep: empForm.endereco_cep,
          })
          if (autoGeo && typeof autoGeo.latitude === 'number' && autoGeo.latitude !== 0) {
            currentLat = autoGeo.latitude
            currentLng = autoGeo.longitude
          }
        } catch (geoErr) {
          console.warn('Geocodificação automática de funcionário falhou:', geoErr)
        }
      }

      let finalDataDesligamento = empForm.data_desligamento
      if (empForm.status === 'Desligado' && !finalDataDesligamento) {
        finalDataDesligamento = new Date().toISOString().split('T')[0]
      } else if (empForm.status !== 'Desligado') {
        finalDataDesligamento = ''
      }

      const payload: any = {
        nome: empForm.nome.trim(),
        cargo: empForm.cargo.trim(),
        departamento: empForm.departamentoId || null,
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
        latitude: currentLat ?? null,
        longitude: currentLng ?? null,
      }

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

        await pb.collection('employees').update(editingEmp.id, payload)
        toast({
          title: 'Colaborador atualizado!',
          description: `${payload.nome} salvo com sucesso.`,
        })
      } else {
        await pb.collection('employees').create(payload)
        toast({
          title: 'Colaborador cadastrado!',
          description: `${payload.nome} cadastrado com sucesso no DP/RH.`,
        })
      }

      setEmpDialogOpen(false)
      loadData()
      if (onEmployeeUpdated) onEmployeeUpdated()
    } catch (err: any) {
      console.error(err)
      toast({
        title: 'Erro ao salvar colaborador',
        description: err?.message || 'Falha ao gravar no banco de dados.',
        variant: 'destructive',
      })
    }
  }

  // Alteração rápida de status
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
      setEmployees((prev) => prev.map((e) => (e.id === emp.id ? { ...e, ...updateData } : e)))
      if (onEmployeeUpdated) onEmployeeUpdated()
    } catch (err: any) {
      toast({
        title: 'Erro ao atualizar status',
        description: err?.message,
        variant: 'destructive',
      })
    }
  }

  // Sanções disciplinares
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
    if (!selectedEmpForSancao || !sancaoForm.motivo.trim()) return

    try {
      const sancoesAtuais: SancaoAdministrativa[] = Array.isArray(selectedEmpForSancao.sancoes)
        ? [...selectedEmpForSancao.sancoes]
        : []
      const novaSancao: SancaoAdministrativa = {
        id: Math.random().toString(36).substring(2, 9),
        tipo: sancaoForm.tipo,
        data: sancaoForm.data,
        motivo: sancaoForm.motivo.trim(),
        duracao: sancaoForm.tipo === 'Suspensão' ? sancaoForm.duracao.trim() : undefined,
        registrado_em: new Date().toISOString(),
      }
      const updateData: any = {
        sancoes: [...sancoesAtuais, novaSancao],
      }
      if (sancaoForm.tipo.startsWith('Demissão')) {
        updateData.status = 'Desligado'
        if (!selectedEmpForSancao.data_desligamento) {
          updateData.data_desligamento = sancaoForm.data
        }
      }

      await pb.collection('employees').update(selectedEmpForSancao.id, updateData)
      toast({
        title: 'Sanção registrada',
        description: `${sancaoForm.tipo} registrada para ${selectedEmpForSancao.nome}.`,
      })
      setSancaoDialogOpen(false)
      loadData()
      if (onEmployeeUpdated) onEmployeeUpdated()
    } catch (err: any) {
      toast({
        title: 'Erro ao registrar sanção',
        description: err?.message,
        variant: 'destructive',
      })
    }
  }

  const handleConfirmDeleteSancao = async () => {
    if (!sancaoToDelete) return
    setDeletingSancao(true)
    try {
      const targetEmp = employees.find((e) => e.id === sancaoToDelete.employeeId)
      if (!targetEmp) throw new Error('Colaborador não localizado.')
      const sancoesAtuais: SancaoAdministrativa[] = Array.isArray(targetEmp.sancoes)
        ? [...targetEmp.sancoes]
        : []
      const novaLista = sancoesAtuais.filter((s) => s.id !== sancaoToDelete.sancaoId)
      await pb.collection('employees').update(sancaoToDelete.employeeId, { sancoes: novaLista })
      toast({
        title: 'Sanção excluída',
        description: 'Registro removido com sucesso.',
      })
      setDeleteConfirmOpen(false)
      setSancaoToDelete(null)
      loadData()
      if (onEmployeeUpdated) onEmployeeUpdated()
    } catch (err: any) {
      toast({
        title: 'Erro ao excluir sanção',
        description: err?.message,
        variant: 'destructive',
      })
    } finally {
      setDeletingSancao(false)
    }
  }

  // Férias
  const handleOpenFerias = (emp: EmployeeModel) => {
    setSelectedEmpForFerias(emp)
    const calc = calculateCltVacation(emp.data_admissao)
    setFeriasForm({
      data_inicio: new Date().toISOString().split('T')[0],
      data_fim: '',
      dias: 30,
      status: 'Programada',
      observacao: calc
        ? `Prazo CLT: até ${formatDate(calc.prazoLimiteGozo)} (Aquisitivo: ${formatDate(calc.periodoAquisitivoInicio)} a ${formatDate(calc.periodoAquisitivoFim)})`
        : '',
    })
    setFeriasDialogOpen(true)
  }

  const handleSaveFerias = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedEmpForFerias || !feriasForm.data_inicio) return

    try {
      const calc = calculateCltVacation(selectedEmpForFerias.data_admissao)
      const feriasAtuais: FeriasItem[] = Array.isArray(selectedEmpForFerias.historico_ferias)
        ? [...selectedEmpForFerias.historico_ferias]
        : []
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
      if (feriasForm.status === 'Concedida') {
        updatePayload.status = 'Férias'
      }

      await pb.collection('employees').update(selectedEmpForFerias.id, updatePayload)
      toast({
        title: 'Férias programadas!',
        description: `${feriasForm.dias} dias registrados para ${selectedEmpForFerias.nome}.`,
      })
      setFeriasDialogOpen(false)
      loadData()
      if (onEmployeeUpdated) onEmployeeUpdated()
    } catch (err: any) {
      toast({
        title: 'Erro ao programar férias',
        description: err?.message,
        variant: 'destructive',
      })
    }
  }

  // Mapa de departamentos por ID para consulta rápida e renderização de badge
  const deptMap = useMemo(() => {
    const map = new Map<string, DepartmentModel>()
    allDepartments.forEach((d) => map.set(d.id, d))
    departments.forEach((d) => map.set(d.id, d))
    return map
  }, [departments, allDepartments])

  // Filtragem da lista
  const filteredEmployees = useMemo(() => {
    return employees.filter((emp) => {
      if (statusFilter !== 'Todos' && emp.status !== statusFilter) return false
      if (departmentFilter !== 'all') {
        if (departmentFilter === 'unallocated') {
          if (emp.departamento) return false
        } else if (emp.departamento !== departmentFilter) {
          return false
        }
      }
      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase()
        const matchName = emp.nome?.toLowerCase().includes(term)
        const matchCargo = emp.cargo?.toLowerCase().includes(term)
        const matchCpf = emp.cpf?.includes(term)
        const deptName = emp.departamento ? deptMap.get(emp.departamento)?.nome?.toLowerCase() : ''
        const matchDept = deptName ? deptName.includes(term) : false
        return matchName || matchCargo || matchCpf || matchDept
      }
      return true
    })
  }, [employees, statusFilter, departmentFilter, searchTerm, deptMap])

  const statusCounts = useMemo(
    () => ({
      total: employees.length,
      ativo: employees.filter((e) => e.status === 'Ativo').length,
      ferias: employees.filter((e) => e.status === 'Férias').length,
      desligado: employees.filter((e) => e.status === 'Desligado').length,
    }),
    [employees],
  )

  return (
    <div className="space-y-4">
      {/* Seletor de Sub-seções da Gestão de Colaboradores */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-3 rounded-xl border border-slate-200 shadow-2xs">
        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            size="sm"
            variant={activeSubTab === 'cadastros' ? 'default' : 'ghost'}
            onClick={() => setActiveSubTab('cadastros')}
            className={`text-xs h-8 ${activeSubTab === 'cadastros' ? 'bg-slate-900 text-white font-bold' : 'text-slate-600'}`}
          >
            <Users className="h-3.5 w-3.5 mr-1.5" />
            Cadastros &amp; Edição
          </Button>

          <Button
            type="button"
            size="sm"
            variant={activeSubTab === 'ponto' ? 'default' : 'ghost'}
            onClick={() => setActiveSubTab('ponto')}
            className={`text-xs h-8 ${activeSubTab === 'ponto' ? 'bg-blue-900 text-white font-bold' : 'text-slate-600'}`}
          >
            <Clock4 className="h-3.5 w-3.5 mr-1.5 text-blue-400" />
            Apontamentos &amp; Correção de Ponto
          </Button>

          <Button
            type="button"
            size="sm"
            variant={activeSubTab === 'documentos' ? 'default' : 'ghost'}
            onClick={() => setActiveSubTab('documentos')}
            className={`text-xs h-8 ${activeSubTab === 'documentos' ? 'bg-teal-800 text-white font-bold' : 'text-slate-600'}`}
          >
            <FileText className="h-3.5 w-3.5 mr-1.5 text-teal-300" />
            Inserir Documentos
          </Button>

          <Button
            type="button"
            size="sm"
            variant={activeSubTab === 'beneficios' ? 'default' : 'ghost'}
            onClick={() => setActiveSubTab('beneficios')}
            className={`text-xs h-8 ${activeSubTab === 'beneficios' ? 'bg-indigo-900 text-white font-bold' : 'text-slate-600'}`}
          >
            <Gift className="h-3.5 w-3.5 mr-1.5 text-indigo-300" />
            Editar Benefícios Concedidos
          </Button>
        </div>

        {activeSubTab === 'cadastros' && canManage && (
          <Button
            type="button"
            onClick={() => handleOpenEmpDialog()}
            size="sm"
            className="h-8 bg-blue-900 hover:bg-blue-950 text-white text-xs font-semibold shrink-0"
          >
            <Plus className="h-3.5 w-3.5 mr-1.5" />
            Novo Colaborador
          </Button>
        )}
      </div>

      {/* SUB-SEÇÃO 1: CADASTROS & EDIÇÃO DE COLABORADORES */}
      {activeSubTab === 'cadastros' && (
        <div className="space-y-4">
          {/* Métricas rápidas de status */}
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
                  Total de Colaboradores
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

          {/* Barra de Busca e Filtros */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white p-3 rounded-xl border border-slate-200">
            <div className="flex items-center gap-2 flex-wrap flex-1">
              <div className="flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg p-1 text-xs">
                <Filter className="h-3.5 w-3.5 text-slate-400 ml-1.5 mr-0.5" />
                <span className="text-[11px] font-medium text-slate-500 mr-1">Status:</span>
                {(['Todos', 'Ativo', 'Férias', 'Desligado'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setStatusFilter(st)}
                    className={`px-2.5 py-0.5 rounded text-xs font-medium transition-colors ${
                      statusFilter === st
                        ? st === 'Ativo'
                          ? 'bg-emerald-600 text-white font-bold'
                          : st === 'Férias'
                            ? 'bg-amber-600 text-white font-bold'
                            : st === 'Desligado'
                              ? 'bg-rose-600 text-white font-bold'
                              : 'bg-slate-900 text-white font-bold'
                        : 'text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>

              {/* Filtro por Departamento */}
              <div className="flex items-center gap-1">
                <Building2 className="h-3.5 w-3.5 text-slate-400 ml-1" />
                <Select value={departmentFilter} onValueChange={setDepartmentFilter}>
                  <SelectTrigger className="h-8 text-xs bg-white border-slate-200 min-w-[170px]">
                    <SelectValue placeholder="Filtrar por Departamento" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all" className="text-xs">
                      Todos os Departamentos
                    </SelectItem>
                    <SelectItem value="unallocated" className="text-xs text-amber-700 font-medium">
                      ⚠️ Sem departamento alocado
                    </SelectItem>
                    {departments.map((d) => (
                      <SelectItem key={d.id} value={d.id} className="text-xs">
                        {d.nome} {d.codigo ? `(${d.codigo})` : ''}
                      </SelectItem>
                    ))}
                    {allDepartments
                      .filter((d) => !departments.some((act) => act.id === d.id))
                      .map((d) => (
                        <SelectItem key={d.id} value={d.id} className="text-xs text-slate-400">
                          {d.nome} (Legado)
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="relative flex-1 min-w-[200px]">
                <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                <Input
                  placeholder="Buscar colaborador por nome, cargo, departamento, CPF..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="h-8 pl-8 text-xs bg-white"
                />
              </div>
            </div>
          </div>

          {/* Tabela de Colaboradores com Ações de Edição do DP/RH */}
          <Card className="border-slate-200 shadow-2xs overflow-hidden">
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3">Colaborador / Cargo</th>
                      <th className="px-4 py-3">Admissão / Saída</th>
                      <th className="px-4 py-3">EPIs &amp; Atestados</th>
                      <th className="px-4 py-3">Benefícios Concedidos</th>
                      <th className="px-4 py-3 text-center">Status</th>
                      <th className="px-4 py-3 text-right">Ações de Gestão</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredEmployees.map((emp) => {
                      const vacationCalc = calculateCltVacation(emp.data_admissao)
                      const isDesligado = emp.status === 'Desligado'
                      const beneficiosList = Array.isArray(emp.beneficios) ? emp.beneficios : []
                      const empItems = employeeItems.filter((it) => it.funcionario === emp.id)
                      const empAtestados = employeeAtestados.filter(
                        (at) => at.funcionario === emp.id,
                      )

                      return (
                        <tr
                          key={emp.id}
                          className={`hover:bg-slate-50/80 transition-colors ${
                            isDesligado ? 'bg-slate-50/60 opacity-80' : ''
                          }`}
                        >
                          <td className="px-4 py-3">
                            <div className="font-semibold text-slate-900 text-sm">{emp.nome}</div>
                            <div className="text-[11px] font-medium text-blue-900 mt-0.5">
                              {emp.cargo || 'Cargo não informado'}
                            </div>
                            <div className="flex items-center gap-2 text-[10px] text-slate-400 mt-1 flex-wrap">
                              {emp.departamento ? (
                                (() => {
                                  const d = deptMap.get(emp.departamento)
                                  const isOficial = departments.some(
                                    (act) => act.id === emp.departamento,
                                  )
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
                                      {d?.nome || 'Departamento'} {!isOficial && '(Legado)'}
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

                          <td className="px-4 py-3 space-y-1">
                            <div className="text-[11px]">
                              <span className="text-slate-400 font-medium">Admissão: </span>
                              <span className="font-semibold text-slate-800">
                                {emp.data_admissao ? formatDate(emp.data_admissao) : '-'}
                              </span>
                            </div>
                            {emp.data_desligamento ? (
                              <div className="text-[11px] text-rose-700">
                                <span className="font-medium text-slate-400">Desligamento: </span>
                                <span className="font-semibold font-mono">
                                  {formatDate(emp.data_desligamento)}
                                </span>
                              </div>
                            ) : (
                              <div className="text-[10px] text-slate-400">Contrato ativo</div>
                            )}
                          </td>

                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setSelectedEmpForItems(emp)
                                  setItemsDialogMode('epi')
                                  setItemsDialogOpen(true)
                                }}
                                className="h-6 px-1.5 text-[10px] font-medium text-blue-900 border-blue-200 hover:bg-blue-50"
                              >
                                <Shield className="h-3 w-3 mr-1 text-blue-700" />
                                EPIs ({empItems.filter((i) => i.categoria === 'EPI').length})
                              </Button>

                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setSelectedEmpForAtestados(emp)
                                  setAtestadosDialogOpen(true)
                                }}
                                className="h-6 px-1.5 text-[10px] font-medium text-slate-800 border-slate-300 hover:bg-slate-50"
                              >
                                <FileText className="h-3 w-3 mr-1 text-slate-600" />
                                Atestados ({empAtestados.length})
                              </Button>
                            </div>
                          </td>

                          <td className="px-4 py-3">
                            <div className="flex flex-wrap gap-1 max-w-[220px]">
                              {beneficiosList.length > 0 ? (
                                beneficiosList.slice(0, 3).map((b) => (
                                  <Badge
                                    key={b.id || b.tipo}
                                    variant="outline"
                                    className="text-[9px] bg-blue-50/60 text-blue-900 border-blue-200 py-0"
                                  >
                                    {b.tipo}
                                  </Badge>
                                ))
                              ) : (
                                <span className="text-[10px] text-slate-400">
                                  Sem benefícios concedidos
                                </span>
                              )}
                              {beneficiosList.length > 3 && (
                                <span className="text-[9px] text-slate-400 font-bold">
                                  +{beneficiosList.length - 3}
                                </span>
                              )}
                            </div>
                          </td>

                          <td className="px-4 py-3 text-center">
                            {canManage ? (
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
                              <Badge variant="outline" className="text-xs font-semibold">
                                {emp.status || 'Ativo'}
                              </Badge>
                            )}
                          </td>

                          <td className="px-4 py-3 text-right">
                            <div className="flex items-center justify-end gap-1 flex-wrap">
                              {canManage && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => handleOpenEmpDialog(emp)}
                                  className="h-7 px-2 text-[11px] text-blue-900 border-blue-300 hover:bg-blue-50 font-bold"
                                  title="Editar cadastro completo no DP/RH"
                                >
                                  <Edit2 className="h-3 w-3 mr-1" />
                                  Editar
                                </Button>
                              )}

                              {canManage && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => handleOpenSancao(emp)}
                                  className="h-7 px-2 text-[11px] text-rose-700 border-rose-200 hover:bg-rose-50"
                                  title="Registrar Sanção Disciplinar"
                                >
                                  <ShieldAlert className="h-3 w-3 mr-1 text-rose-600" />
                                  Disciplina
                                </Button>
                              )}

                              {canManage && emp.tipo_contrato !== 'Contratado' && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => handleOpenFerias(emp)}
                                  className="h-7 px-2 text-[11px] text-amber-800 border-amber-200 hover:bg-amber-50"
                                  title="Programar Férias CLT"
                                >
                                  <Palmtree className="h-3 w-3 mr-1 text-amber-600" />
                                  Férias
                                </Button>
                              )}

                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setSelectedEmpForDetails(emp)
                                  setDetailsDialogOpen(true)
                                }}
                                className="h-7 px-2 text-[11px] text-slate-700 hover:bg-slate-100"
                                title="Histórico e detalhes"
                              >
                                <History className="h-3 w-3 mr-1 text-slate-500" />
                                Histórico
                              </Button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}

                    {filteredEmployees.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-12 text-center text-slate-400">
                          <Users className="h-8 w-8 mx-auto text-slate-300 mb-2" />
                          Nenhum colaborador encontrado com os filtros atuais.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* SUB-SEÇÃO 2: APONTAMENTOS & CORREÇÃO DE PONTO (ManagerTimeMirrorView) */}
      {activeSubTab === 'ponto' && (
        <div className="space-y-3">
          <div className="bg-blue-50/80 border border-blue-200 p-3.5 rounded-xl text-xs text-blue-900 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock4 className="h-4 w-4 text-blue-700 shrink-0" />
              <span>
                <strong>Espelho Gerencial de Ponto:</strong> faça inclusões manuais, abonos, aprove
                solicitações de batidas pendentes e consulte banco de horas dos colaboradores
                diretamente pelo DP/RH.
              </span>
            </div>
          </div>
          <ManagerTimeMirrorView />
        </div>
      )}

      {/* SUB-SEÇÃO 3: INSERIR DOCUMENTOS DIGITAIS */}
      {activeSubTab === 'documentos' && (
        <div className="space-y-3">
          <DpDocumentosTab
            employees={employees}
            canManage={canManage}
            currentEmployeeId={currentUserId}
          />
        </div>
      )}

      {/* SUB-SEÇÃO 4: EDITAR BENEFÍCIOS CONCEDIDOS */}
      {activeSubTab === 'beneficios' && (
        <div className="space-y-3">
          <DpBeneficiosTab
            employees={employees}
            canManage={canManage}
            onEmployeeUpdated={() => {
              loadData()
              if (onEmployeeUpdated) onEmployeeUpdated()
            }}
          />
        </div>
      )}

      {/* ========================================================= */}
      {/* MODAL: CADASTRO / EDIÇÃO COMPLETA DO COLABORADOR */}
      {/* ========================================================= */}
      <Dialog open={empDialogOpen} onOpenChange={setEmpDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Users className="h-5 w-5 text-blue-900" />
              {editingEmp
                ? 'Editar Cadastro do Colaborador (DP/RH)'
                : 'Novo Cadastro de Colaborador (DP/RH)'}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Edite campos contratuais, dados pessoais, geocodificação residencial, escala MTE 671 e
              benefícios concedidos.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveEmp} className="space-y-4 pt-2">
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

              {/* Departamento com vínculo na relação departments */}
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                  <Building2 className="h-3.5 w-3.5 text-blue-900" />
                  Departamento *
                </Label>
                <Select
                  value={empForm.departamentoId || 'none'}
                  onValueChange={(val) =>
                    setEmpForm((prev) => ({
                      ...prev,
                      departamentoId: val === 'none' ? '' : val,
                    }))
                  }
                >
                  <SelectTrigger className="h-9 text-xs font-medium">
                    <SelectValue placeholder="Selecione o departamento" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none" className="text-xs text-slate-400">
                      (Nenhum departamento alocado)
                    </SelectItem>
                    {departments.map((d) => (
                      <SelectItem key={d.id} value={d.id} className="text-xs font-medium">
                        {d.nome} {d.codigo ? `(${d.codigo})` : ''}
                      </SelectItem>
                    ))}
                    {/* Se o funcionário editado tiver um departamento legado, exibir com rótulo "(Legado)" */}
                    {allDepartments
                      .filter(
                        (d) =>
                          !departments.some((act) => act.id === d.id) &&
                          (empForm.departamentoId === d.id || !d.ativo),
                      )
                      .map((d) => (
                        <SelectItem
                          key={d.id}
                          value={d.id}
                          className="text-xs text-slate-500 italic"
                        >
                          {d.nome} (Legado)
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
                {empForm.departamentoId ? (
                  (() => {
                    const selectedDept = deptMap.get(empForm.departamentoId)
                    return selectedDept ? (
                      <p className="text-[11px] text-slate-500">
                        Alocado em: <strong>{selectedDept.nome}</strong>
                        {selectedDept.codigo && ` • Código: ${selectedDept.codigo}`}
                      </p>
                    ) : null
                  })()
                ) : (
                  <p className="text-[10px] text-amber-700 font-medium">
                    ⚠️ Selecione um dos 4 departamentos da empresa para organizar relatórios e
                    dashboards.
                  </p>
                )}
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  Status do Colaborador *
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

              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs font-semibold text-slate-700 flex items-center justify-between">
                  <span>Cargo / Função Atual *</span>
                  {empForm.departamentoId && (
                    <span className="text-[10px] text-blue-900 font-normal">
                      Sugestões do departamento disponíveis
                    </span>
                  )}
                </Label>
                <Input
                  list="cargos-sugestoes-dprh"
                  value={empForm.cargo}
                  onChange={(e) => setEmpForm({ ...empForm, cargo: e.target.value })}
                  placeholder="Ex: Técnico de CFTV, Assistente Administrativo..."
                  required
                  className="h-9 text-xs"
                />
                <datalist id="cargos-sugestoes-dprh">
                  {(() => {
                    const selectedDept = deptMap.get(empForm.departamentoId)
                    const deptNome = (selectedDept?.nome || '').toLowerCase()
                    const deptCode = (selectedDept?.codigo || '').toLowerCase()

                    // Filtrar cargos sugeridos vinculados ao departamento selecionado (ou todos se nada filtrado)
                    const matched = jobPositions.filter((pos) => {
                      if (!deptNome) return true
                      const posDept = (pos.departamento || '').toLowerCase()
                      if (!posDept) return true
                      return (
                        posDept.includes(deptNome) ||
                        deptNome.includes(posDept) ||
                        (deptCode && posDept.includes(deptCode)) ||
                        (deptNome.includes('administrativo') && posDept.includes('adm')) ||
                        (deptNome.includes('técnico') &&
                          (posDept.includes('téc') || posDept.includes('tec'))) ||
                        (deptNome.includes('operacional') &&
                          (posDept.includes('oper') || posDept.includes('op'))) ||
                        (deptNome.includes('comercial') &&
                          (posDept.includes('com') || posDept.includes('vend')))
                      )
                    })

                    const suggestions = matched.length > 0 ? matched : jobPositions
                    return suggestions.map((j) => (
                      <option key={j.id} value={j.titulo}>
                        {j.departamento ? `${j.titulo} (${j.departamento})` : j.titulo}
                      </option>
                    ))
                  })()}
                </datalist>
                {editingEmp && editingEmp.cargo !== empForm.cargo && (
                  <div className="p-2 bg-amber-50 rounded border border-amber-200 mt-1">
                    <p className="text-[10px] text-amber-800 font-semibold">
                      Mudança de cargo: "{editingEmp.cargo}" &rarr; "{empForm.cargo}"
                    </p>
                    <Input
                      type="date"
                      value={empForm.data_mudanca_cargo}
                      onChange={(e) =>
                        setEmpForm({ ...empForm, data_mudanca_cargo: e.target.value })
                      }
                      required
                      className="h-7 text-xs bg-white border-amber-300 mt-1"
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Documentos Pessoais & CNH */}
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

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Nº da CNH</Label>
                <Input
                  value={empForm.cnh_numero}
                  onChange={(e) => setEmpForm({ ...empForm, cnh_numero: e.target.value })}
                  placeholder="01234567890"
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
                  placeholder="Ex: B, AB"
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
                  Usuário de Login (Vínculo de Acesso)
                </Label>
                <select
                  value={empForm.userId}
                  onChange={(e) => setEmpForm({ ...empForm, userId: e.target.value })}
                  className="w-full h-9 px-2 text-xs border border-slate-200 rounded-md bg-white text-slate-900"
                >
                  <option value="">Sem usuário vinculado (apenas cadastro)</option>
                  {systemUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name ? `${u.name} (${u.email})` : u.email}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Endereço Residencial & Geocodificação GPS */}
            <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <span className="text-xs font-bold text-slate-900 block flex items-center gap-1.5">
                    <MapPin className="h-4 w-4 text-blue-900" /> Endereço Residencial &amp;
                    Localização GPS
                  </span>
                  <p className="text-[11px] text-slate-500">
                    Utilizado no espelho de ponto para reconhecer batidas com partida de casa.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={triggerEmpGeocoding}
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
                    Capturar GPS
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setEmpPinOpen(true)}
                    disabled={savingEmpPin}
                    className="h-8 text-xs text-red-700 border-red-300 hover:bg-red-50 font-semibold"
                  >
                    <MapPin className="h-3 w-3 mr-1 text-red-600" />
                    Ajustar pin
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
                  <Label className="text-xs font-semibold text-slate-700">Bairro</Label>
                  <Input
                    value={empForm.endereco_bairro}
                    onChange={(e) => setEmpForm({ ...empForm, endereco_bairro: e.target.value })}
                    placeholder="Jardim América"
                    className="h-9 text-xs"
                  />
                </div>

                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-slate-700">Cidade / UF</Label>
                  <div className="flex gap-2">
                    <Input
                      value={empForm.endereco_cidade}
                      onChange={(e) => setEmpForm({ ...empForm, endereco_cidade: e.target.value })}
                      placeholder="São Paulo"
                      className="h-9 text-xs flex-1"
                    />
                    <Input
                      value={empForm.endereco_uf}
                      onChange={(e) =>
                        setEmpForm({ ...empForm, endereco_uf: e.target.value.toUpperCase() })
                      }
                      maxLength={2}
                      placeholder="SP"
                      className="h-9 text-xs w-16 uppercase"
                    />
                  </div>
                </div>
              </div>

              {empForm.latitude != null && empForm.longitude != null && (
                <div className="text-[11px] text-blue-900 bg-blue-50 p-2 rounded border border-blue-200 flex items-center justify-between">
                  <span>
                    Coordenadas residenciais:{' '}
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

            {/* Datas Contratuais, Salário e Regime */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  Admissão {editingEmp ? '(opcional na edição)' : '*'}
                </Label>
                <Input
                  type="date"
                  value={empForm.data_admissao}
                  onChange={(e) => setEmpForm({ ...empForm, data_admissao: e.target.value })}
                  required={!editingEmp}
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Desligamento</Label>
                <Input
                  type="date"
                  value={empForm.data_desligamento}
                  onChange={(e) => setEmpForm({ ...empForm, data_desligamento: e.target.value })}
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Tipo de Contrato</Label>
                <Select
                  value={empForm.tipo_contrato}
                  onValueChange={(val: any) =>
                    setEmpForm((prev) => ({ ...prev, tipo_contrato: val }))
                  }
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="CLT">CLT</SelectItem>
                    <SelectItem value="PJ">PJ</SelectItem>
                    <SelectItem value="Estágio">Estágio</SelectItem>
                    <SelectItem value="Terceirizado">Terceirizado</SelectItem>
                    <SelectItem value="Contratado">Contratado</SelectItem>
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
            </div>

            {/* CNPJ quando for PJ */}
            {empForm.tipo_contrato === 'PJ' && (
              <div className="p-3 bg-indigo-50/60 rounded-lg border border-indigo-200 space-y-1">
                <Label className="text-xs font-semibold text-indigo-900">
                  CNPJ da Empresa Prestadora (PJ) *
                </Label>
                <Input
                  type="text"
                  value={empForm.cnpj || ''}
                  onChange={(e) => setEmpForm({ ...empForm, cnpj: e.target.value })}
                  placeholder="00.000.000/0000-00"
                  className="h-9 text-xs font-mono bg-white"
                />
              </div>
            )}

            {/* Não provisionar férias e 13º */}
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
                    Exclui o colaborador da rotina de provisão mensal de férias e 13º salário.
                  </p>
                </div>
              </label>
            </div>

            {/* Escala Semanal MTE 671 */}
            <div className="p-3 bg-teal-50/40 rounded-lg border border-teal-200/70 space-y-2">
              <span className="text-xs font-bold text-teal-950 block">
                Escala Semanal de Ponto (Portaria MTE 671)
              </span>
              <EscalaSemanalEditor
                value={empForm.escala_semanal}
                onChange={(novaEscala) => {
                  const summary = calculateEscalaTotalHoras(novaEscala)
                  let horasArred = Math.round(summary.minutosSemanais / 60)
                  setEmpForm((prev) => ({
                    ...prev,
                    escala_semanal: novaEscala,
                    jornada_semanal: horasArred || prev.jornada_semanal,
                  }))
                }}
                showCardWrapper={false}
              />
            </div>

            {/* Benefícios Concedidos */}
            <div className="p-3 bg-blue-50/40 rounded-lg border border-blue-200/60 space-y-2">
              <span className="text-xs font-bold text-blue-950 block flex items-center gap-1.5">
                <Gift className="h-4 w-4 text-blue-800" /> Benefícios Concedidos
              </span>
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

                      {isChecked && tipo === 'Ajuda de Custo' && (
                        <div className="mt-2 pt-2 border-t border-slate-100">
                          <Label className="text-[11px] font-semibold text-slate-700">
                            Finalidade *
                          </Label>
                          <Input
                            value={item?.finalidade || ''}
                            onChange={(e) =>
                              updateBeneficioField(tipo, 'finalidade', e.target.value)
                            }
                            placeholder="Ex: Reembolso de deslocamento"
                            className="h-8 text-xs mt-1"
                          />
                        </div>
                      )}

                      {isChecked && tipo === 'Bolsa de Estudo' && (
                        <div className="mt-2 pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div>
                            <Label className="text-[11px] font-semibold text-slate-700">
                              Curso *
                            </Label>
                            <Input
                              value={item?.curso || ''}
                              onChange={(e) => updateBeneficioField(tipo, 'curso', e.target.value)}
                              placeholder="Ex: Engenharia Elétrica"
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
                              placeholder="Ex: 2 anos"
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
                Salvar Colaborador
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ========================================================= */}
      {/* MODAL: SANÇÃO DISCIPLINAR */}
      {/* ========================================================= */}
      <Dialog open={sancaoDialogOpen} onOpenChange={setSancaoDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-rose-900 flex items-center gap-2">
              <ShieldAlert className="h-5 w-5 text-rose-700" /> Sanção Disciplinar
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Colaborador: <strong>{selectedEmpForSancao?.nome}</strong> (
              {selectedEmpForSancao?.cargo})
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveSancao} className="space-y-3 pt-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Tipo de Medida Disciplinar *
              </Label>
              <Select
                value={sancaoForm.tipo}
                onValueChange={(val: SancaoTipo) => setSancaoForm({ ...sancaoForm, tipo: val })}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Advertência Verbal">Advertência Verbal</SelectItem>
                  <SelectItem value="Advertência Escrita">Advertência Escrita</SelectItem>
                  <SelectItem value="Suspensão">Suspensão</SelectItem>
                  <SelectItem value="Demissão sem Justa Causa">Demissão sem Justa Causa</SelectItem>
                  <SelectItem value="Demissão com Justa Causa">Demissão com Justa Causa</SelectItem>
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

            {sancaoForm.tipo === 'Suspensão' && (
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  Duração da Suspensão *
                </Label>
                <Input
                  value={sancaoForm.duracao}
                  onChange={(e) => setSancaoForm({ ...sancaoForm, duracao: e.target.value })}
                  placeholder="Ex: 3 dias"
                  required
                  className="h-9 text-xs"
                />
              </div>
            )}

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Motivo / Descrição dos Fatos *
              </Label>
              <Textarea
                value={sancaoForm.motivo}
                onChange={(e) => setSancaoForm({ ...sancaoForm, motivo: e.target.value })}
                placeholder="Descreva o motivo da sanção..."
                required
                className="text-xs h-20"
              />
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setSancaoDialogOpen(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button type="submit" className="bg-rose-700 hover:bg-rose-800 text-white text-xs">
                Gravar Sanção
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ========================================================= */}
      {/* MODAL: PROGRAMAÇÃO DE FÉRIAS CLT */}
      {/* ========================================================= */}
      <Dialog open={feriasDialogOpen} onOpenChange={setFeriasDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-amber-900 flex items-center gap-2">
              <Palmtree className="h-5 w-5 text-amber-700" /> Programação de Férias CLT
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Colaborador: <strong>{selectedEmpForFerias?.nome}</strong>
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveFerias} className="space-y-3 pt-2">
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
                <Label className="text-xs font-semibold text-slate-700">Dias de Gozo *</Label>
                <Input
                  type="number"
                  value={feriasForm.dias}
                  onChange={(e) =>
                    setFeriasForm({ ...feriasForm, dias: parseInt(e.target.value) || 30 })
                  }
                  min={5}
                  max={30}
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
                  <SelectItem value="Programada">Programada</SelectItem>
                  <SelectItem value="Concedida">Concedida (Em Gozo)</SelectItem>
                  <SelectItem value="Cancelada">Cancelada</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Observações</Label>
              <Textarea
                value={feriasForm.observacao}
                onChange={(e) => setFeriasForm({ ...feriasForm, observacao: e.target.value })}
                className="text-xs h-16"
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
              <Button type="submit" className="bg-amber-700 hover:bg-amber-800 text-white text-xs">
                Salvar Férias
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ========================================================= */}
      {/* MODAL: HISTÓRICO COMPLETO DO COLABORADOR */}
      {/* ========================================================= */}
      <Dialog open={detailsDialogOpen} onOpenChange={setDetailsDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <History className="h-5 w-5 text-blue-900" />
              Histórico do Colaborador: {selectedEmpForDetails?.nome}
            </DialogTitle>
          </DialogHeader>

          {selectedEmpForDetails && (
            <div className="space-y-4 pt-2 text-xs">
              {/* Resumo do Colaborador: Cargo e Departamento */}
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-slate-400 text-[10px] uppercase font-bold block">
                    Cargo Atual
                  </span>
                  <span className="font-semibold text-slate-900 text-sm">
                    {selectedEmpForDetails.cargo || 'Não informado'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] uppercase font-bold block">
                    Departamento Alocado
                  </span>
                  {selectedEmpForDetails.departamento ? (
                    (() => {
                      const d = deptMap.get(selectedEmpForDetails.departamento)
                      return (
                        <Badge
                          variant="outline"
                          className="text-xs font-semibold px-2 py-0.5 border"
                          style={{
                            backgroundColor: d?.cor ? `${d.cor}18` : '#f1f5f9',
                            borderColor: d?.cor ? `${d.cor}60` : '#cbd5e1',
                            color: d?.cor || '#1e293b',
                          }}
                        >
                          <Building2 className="h-3 w-3 mr-1" />
                          {d?.nome || 'Departamento'}
                        </Badge>
                      )
                    })()
                  ) : (
                    <Badge
                      variant="outline"
                      className="text-xs text-amber-700 bg-amber-50 border-amber-300"
                    >
                      Não alocado
                    </Badge>
                  )}
                </div>
              </div>

              {/* Histórico de Cargos */}
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-2">
                <span className="font-bold text-slate-900 block">
                  Evolução de Cargos / Promoções
                </span>
                {Array.isArray(selectedEmpForDetails.historico_cargos) &&
                selectedEmpForDetails.historico_cargos.length > 0 ? (
                  <div className="space-y-1.5">
                    {selectedEmpForDetails.historico_cargos.map((hc) => (
                      <div
                        key={hc.id}
                        className="p-2 bg-white rounded border border-slate-200 flex justify-between items-center"
                      >
                        <div>
                          <strong className="text-blue-900">
                            {hc.cargo_de} &rarr; {hc.cargo_para}
                          </strong>
                          <p className="text-[10px] text-slate-400">
                            Em vigor desde: {formatDate(hc.data)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-slate-400">Nenhuma alteração de cargo registrada.</p>
                )}
              </div>

              {/* Histórico de Férias */}
              <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-2">
                <span className="font-bold text-slate-900 block">Histórico de Férias CLT</span>
                {Array.isArray(selectedEmpForDetails.historico_ferias) &&
                selectedEmpForDetails.historico_ferias.length > 0 ? (
                  <div className="space-y-1.5">
                    {selectedEmpForDetails.historico_ferias.map((f, idx) => (
                      <div
                        key={f.id || idx}
                        className="p-2 bg-white rounded border border-slate-200 flex justify-between items-center"
                      >
                        <div>
                          <strong>
                            {f.dias} dias ({formatDate(f.data_inicio)} a {formatDate(f.data_fim)})
                          </strong>
                          <p className="text-[10px] text-slate-400">
                            {f.observacao || 'Sem observações'}
                          </p>
                        </div>
                        <Badge variant="outline">{f.status}</Badge>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-slate-400">Nenhuma programação de férias registrada.</p>
                )}
              </div>

              {/* Sanções Disciplinares */}
              <div className="p-3 bg-rose-50/50 rounded-lg border border-rose-200 space-y-2">
                <span className="font-bold text-rose-900 block">Sanções Disciplinares</span>
                {Array.isArray(selectedEmpForDetails.sancoes) &&
                selectedEmpForDetails.sancoes.length > 0 ? (
                  <div className="space-y-1.5">
                    {selectedEmpForDetails.sancoes.map((s) => (
                      <div
                        key={s.id}
                        className="p-2 bg-white rounded border border-rose-200 flex justify-between items-center"
                      >
                        <div>
                          <strong className="text-rose-800">{s.tipo}</strong> — {formatDate(s.data)}
                          <p className="text-[11px] text-slate-600">{s.motivo}</p>
                        </div>
                        {canManage && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setSancaoToDelete({
                                employeeId: selectedEmpForDetails.id,
                                sancaoId: s.id,
                                sancaoTipo: s.tipo,
                              })
                              setDeleteConfirmOpen(true)
                            }}
                            className="h-6 w-6 p-0 text-slate-400 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-slate-400">Nenhuma sanção registrada.</p>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* CONFIRMAÇÃO DE EXCLUSÃO DE SANÇÃO */}
      <AlertDialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base text-rose-900 font-bold">
              Excluir Sanção Disciplinar?
            </AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-slate-600">
              Esta ação removerá definitivamente o registro do histórico do colaborador.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="text-xs">Cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={deletingSancao}
              onClick={handleConfirmDeleteSancao}
              className="bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold"
            >
              {deletingSancao ? 'Excluindo...' : 'Sim, Excluir'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* DIÁLOGOS DE EPIS E ATESTADOS */}
      {selectedEmpForItems && (
        <EmployeeItemsDialog
          open={itemsDialogOpen}
          onOpenChange={setItemsDialogOpen}
          employee={selectedEmpForItems}
          mode={itemsDialogMode}
          canManage={canManage}
          isSelfEmployee={Boolean(
            selectedEmpForItems && currentUserId && selectedEmpForItems.user === currentUserId,
          )}
          items={employeeItems.filter((i) => i.funcionario === selectedEmpForItems.id)}
          onItemUpdated={loadData}
        />
      )}

      {selectedEmpForAtestados && (
        <EmployeeAtestadosDialog
          open={atestadosDialogOpen}
          onOpenChange={setAtestadosDialogOpen}
          employee={selectedEmpForAtestados}
          canManage={canManage}
          isSelfEmployee={Boolean(
            selectedEmpForAtestados &&
            currentUserId &&
            selectedEmpForAtestados.user === currentUserId,
          )}
          atestados={employeeAtestados.filter((a) => a.funcionario === selectedEmpForAtestados.id)}
          onAtestadosUpdated={loadData}
        />
      )}

      {/* Ajustar pin — mapa interativo (coordenada = pin do usuário, gravação direta em employees) */}
      <MapPinAdjuster
        open={empPinOpen}
        title="Ajustar pin — Colaborador"
        initialLat={empForm.latitude ?? null}
        initialLng={empForm.longitude ?? null}
        onConfirm={persistEmpPin}
        onClose={() => setEmpPinOpen(false)}
      />
    </div>
  )
}
