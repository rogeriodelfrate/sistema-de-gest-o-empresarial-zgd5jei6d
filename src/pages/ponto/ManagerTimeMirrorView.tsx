import React, { useState, useEffect, useRef, useMemo } from 'react'
import {
  Calendar as CalendarIcon,
  Clock,
  User,
  FileText,
  Printer,
  Download,
  CheckCircle2,
  XCircle,
  AlertCircle,
  PlusCircle,
  RotateCcw,
  ShieldCheck,
  Search,
  ChevronLeft,
  ChevronRight,
  Filter,
  Sliders,
  Camera,
  MapPin,
  Lock,
  CalendarCheck,
  Building2,
  Home,
  Truck,
  Building,
  HelpCircle,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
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
import { useAuth } from '@/contexts/AuthContext'
import { toast } from '@/hooks/use-toast'
import pb from '@/lib/pocketbase/client'
import {
  TimeClockEntryModel,
  TimeClockType,
  TimeAdjustmentModel,
  TimeAdjustmentType,
  TimeBankMovementModel,
  UserModel,
  EmployeeModel,
  CompanySettingsModel,
  CustomerModel,
  SupplierModel,
  ClientAddressModel,
  EscalaSemanal,
} from '@/types/erp'
import {
  KnownLocation,
  findClosestKnownLocation,
  ProximityMatch,
} from '@/services/geolocationService'
import {
  calculateMonthMirror,
  formatMinutesToHHMM,
  DayMirrorRecord,
  createDirectManagerAdjustment,
  reviewTimeAdjustment,
  getEligibleEmployeesList,
  getEmployeeRecordByUserId,
  getEmployeeTimeBankConfig,
  getEmployeeTimeBankMovements,
  summarizeEmployeeTimeBank,
  syncMonthMirrorToTimeBank,
  updateEmployeeEscalaSemanal,
  buildDefaultEscalaFromLegacy,
  calculateEscalaTotalHoras,
  BankSummaryResult,
  TimeBankConfig,
} from '@/services/timeClockService'
import { EscalaSemanalEditor } from '@/components/ponto/EscalaSemanalEditor'
import { FolhaAprovacaoPanel } from '@/components/ponto/FolhaAprovacaoPanel'
import { formatDate, formatDateTime } from '@/lib/formatters'
import { rdLogoUrl } from '@/assets/logo'
import { resolveCompanyLogoUrl, handleCompanyLogoError } from '@/lib/companyLogo'

export function ManagerTimeMirrorView() {
  const { user, canManagePonto, isAdmin, isGestor } = useAuth()
  const printRef = useRef<HTMLDivElement>(null)

  // Filtros
  const [employees, setEmployees] = useState<UserModel[]>([])
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>('')
  const [currentYear, setCurrentYear] = useState<number>(new Date().getFullYear())
  const [currentMonth, setCurrentMonth] = useState<number>(new Date().getMonth() + 1) // 1-12

  // Dados
  const [isLoading, setIsLoading] = useState<boolean>(false)
  const [entries, setEntries] = useState<TimeClockEntryModel[]>([])
  const [adjustments, setAdjustments] = useState<TimeAdjustmentModel[]>([])
  const [pendingAdjustments, setPendingAdjustments] = useState<TimeAdjustmentModel[]>([])
  const [bankMovements, setBankMovements] = useState<TimeBankMovementModel[]>([])
  const [bankSummary, setBankSummary] = useState<BankSummaryResult | null>(null)
  const [employeeRecord, setEmployeeRecord] = useState<EmployeeModel | null>(null)
  const [bankConfig, setBankConfig] = useState<TimeBankConfig>(getEmployeeTimeBankConfig())
  const [isSyncingBank, setIsSyncingBank] = useState<boolean>(false)

  // Modal de Ajuste Manual pelo Gestor
  const [isAdjustmentModalOpen, setIsAdjustmentModalOpen] = useState<boolean>(false)
  const [adjustmentForm, setAdjustmentForm] = useState<{
    dataReferencia: string
    tipoAjuste: TimeAdjustmentType
    tipoMarcacao: TimeClockType
    horarioAjustado: string
    justificativa: string
  }>({
    dataReferencia: new Date().toISOString().slice(0, 10),
    tipoAjuste: 'inclusao_manual',
    tipoMarcacao: 'entrada',
    horarioAjustado: '08:00',
    justificativa: '',
  })
  const [isSubmittingAdjustment, setIsSubmittingAdjustment] = useState<boolean>(false)

  // Modal de Avaliação de Ajuste Pendente
  const [reviewModalAdjustment, setReviewModalAdjustment] = useState<TimeAdjustmentModel | null>(
    null,
  )
  const [reviewDecision, setReviewDecision] = useState<'aprovado' | 'rejeitado'>('aprovado')
  const [reviewParecer, setReviewParecer] = useState<string>('')
  const [isSubmittingReview, setIsSubmittingReview] = useState<boolean>(false)

  // Configuração da Empresa para cabeçalho do espelho
  const [company, setCompany] = useState<CompanySettingsModel | null>(null)

  // Locais conhecidos para cruzamento de geolocalização das batidas
  const [knownLocations, setKnownLocations] = useState<KnownLocation[]>([])

  // Carrega Funcionários, Empresa e Locais Conhecidos (Clientes, Fornecedores, Residências de Funcionários, Sede)
  useEffect(() => {
    const initData = async () => {
      try {
        const [empList, compList, customersRes, suppliersRes, allEmployeesRes, clientAddressesRes] =
          await Promise.all([
            getEligibleEmployeesList(),
            pb
              .collection('company_settings')
              .getList<CompanySettingsModel>(1, 1, { filter: 'singleton_key = "only"' }),
            pb
              .collection('customers')
              .getFullList<CustomerModel>({
                filter: 'latitude != null && longitude != null',
              })
              .catch(() => [] as CustomerModel[]),
            pb
              .collection('suppliers')
              .getFullList<SupplierModel>({
                filter: 'latitude != null && longitude != null',
              })
              .catch(() => [] as SupplierModel[]),
            pb
              .collection('employees')
              .getFullList<EmployeeModel>({
                filter: 'latitude != null && longitude != null',
              })
              .catch(() => [] as EmployeeModel[]),
            pb
              .collection('client_addresses')
              .getFullList<ClientAddressModel>({
                filter: 'latitude != null && longitude != null',
                expand: 'cliente',
              })
              .catch(() => [] as ClientAddressModel[]),
          ])

        setEmployees(empList)
        if (empList.length > 0 && !selectedEmployeeId) {
          // Seleciona o primeiro funcionário ou o próprio usuário logado
          const found = empList.find((e) => e.id === user?.id) || empList[0]
          setSelectedEmployeeId(found.id)
        }

        const comp = compList.items.length > 0 ? compList.items[0] : null
        if (comp) {
          setCompany(comp)
        }

        // Monta lista unificada de locais conhecidos com deduplicação por id
        const locMap = new Map<string, KnownLocation>()

        // 1. Sede da Empresa (company_settings)
        if (
          comp &&
          typeof comp.latitude === 'number' &&
          typeof comp.longitude === 'number' &&
          !isNaN(comp.latitude) &&
          !isNaN(comp.longitude)
        ) {
          const sedeKey = `empresa_${comp.id || 'sede'}`
          locMap.set(sedeKey, {
            id: sedeKey,
            tipo: 'empresa',
            type: 'empresa',
            nome: comp.nome || 'Sede da Empresa',
            label: comp.nome ? `Sede (${comp.nome})` : 'Sede da Empresa',
            latitude: comp.latitude,
            longitude: comp.longitude,
            enderecoTexto: comp.endereco || '',
            address: comp.endereco || '',
            descricaoDetalhada: 'Sede / Escritório Central da Empresa',
          })
        }

        // 2. Clientes com coordenadas
        customersRes.forEach((c) => {
          if (
            typeof c.latitude === 'number' &&
            typeof c.longitude === 'number' &&
            !isNaN(c.latitude) &&
            !isNaN(c.longitude)
          ) {
            const labelNome = c.nome_fantasia || c.nome_razao || 'Cliente'
            const key = `cliente_${c.id}`
            const fullAddr = [c.logradouro, c.numero, c.bairro, c.cidade, c.uf]
              .filter(Boolean)
              .join(', ')
            locMap.set(key, {
              id: key,
              tipo: 'cliente',
              type: 'cliente',
              nome: labelNome,
              label: `Cliente ${labelNome}`,
              latitude: c.latitude,
              longitude: c.longitude,
              enderecoTexto: fullAddr,
              address: fullAddr,
              descricaoDetalhada: `Cliente: ${labelNome}`,
            })
          }
        })

        // 2.1 Unidades / Obras de Clientes com coordenadas (client_addresses)
        clientAddressesRes.forEach((ca) => {
          if (
            typeof ca.latitude === 'number' &&
            typeof ca.longitude === 'number' &&
            !isNaN(ca.latitude) &&
            !isNaN(ca.longitude)
          ) {
            // Tenta obter o nome do cliente pelo expand ou busca nos clientes já trazidos
            const clienteRel = ca.expand?.cliente || customersRes.find((c) => c.id === ca.cliente)
            const clienteNome = clienteRel?.nome_fantasia || clienteRel?.nome_razao || 'Cliente'
            const nomeUnidade = (ca.nome_unidade || 'Unidade').trim()
            const key = `cliente_unidade_${ca.id}`
            const fullAddr = [ca.logradouro, ca.numero, ca.bairro, ca.cidade, ca.uf]
              .filter(Boolean)
              .join(', ')

            // Formato claro com nome do cliente E nome da unidade: "Cliente Acme — Obra Jd. Paulista"
            const labelTexto = `${clienteNome} — ${nomeUnidade}`

            locMap.set(key, {
              id: key,
              tipo: 'cliente',
              type: 'cliente',
              nome: labelTexto,
              label: labelTexto,
              latitude: ca.latitude,
              longitude: ca.longitude,
              enderecoTexto: fullAddr,
              address: fullAddr,
              descricaoDetalhada: `Unidade de Cliente: ${clienteNome} (${nomeUnidade})`,
            })
          }
        })

        // 3. Fornecedores com coordenadas
        suppliersRes.forEach((s) => {
          if (
            typeof s.latitude === 'number' &&
            typeof s.longitude === 'number' &&
            !isNaN(s.latitude) &&
            !isNaN(s.longitude)
          ) {
            const labelNome = s.nome_fantasia || s.nome_razao || 'Fornecedor'
            const key = `fornecedor_${s.id}`
            const fullAddr = [s.logradouro, s.numero, s.bairro, s.cidade, s.uf]
              .filter(Boolean)
              .join(', ')
            locMap.set(key, {
              id: key,
              tipo: 'fornecedor',
              type: 'fornecedor',
              nome: labelNome,
              label: `Fornecedor ${labelNome}`,
              latitude: s.latitude,
              longitude: s.longitude,
              enderecoTexto: fullAddr,
              address: fullAddr,
              descricaoDetalhada: `Fornecedor: ${labelNome}`,
            })
          }
        })

        // 4. Residências dos Funcionários
        allEmployeesRes.forEach((e) => {
          if (
            typeof e.latitude === 'number' &&
            typeof e.longitude === 'number' &&
            !isNaN(e.latitude) &&
            !isNaN(e.longitude)
          ) {
            const key = `residencia_${e.id}`
            const fullAddr = [
              e.endereco_rua,
              e.endereco_numero,
              e.endereco_bairro,
              e.endereco_cidade,
              e.endereco_uf,
            ]
              .filter(Boolean)
              .join(', ')
            locMap.set(key, {
              id: key,
              tipo: 'residencia_funcionario',
              type: 'residencia',
              nome: `Residência de ${e.nome}`,
              label: `Residência (${e.nome})`,
              latitude: e.latitude,
              longitude: e.longitude,
              enderecoTexto: fullAddr,
              address: fullAddr,
              funcionarioUserId: e.user || undefined,
              descricaoDetalhada: `Residência do Colaborador: ${e.nome}`,
            })
          }
        })

        setKnownLocations(Array.from(locMap.values()))
      } catch (err) {
        console.error('Erro ao inicializar dados do espelho de ponto:', err)
      }
    }
    initData()
  }, [user])

  // Carrega marcações e ajustes do funcionário e período selecionados
  const fetchMonthData = async () => {
    if (!selectedEmployeeId) return
    setIsLoading(true)
    try {
      const daysInMonth = new Date(currentYear, currentMonth, 0).getDate()
      const startStr = `${currentYear}-${String(currentMonth).padStart(2, '0')}-01T00:00:00.000Z`
      const endStr = `${currentYear}-${String(currentMonth).padStart(2, '0')}-${String(daysInMonth).padStart(2, '0')}T23:59:59.999Z`

      // 1. Batidas
      const entriesRes = await pb
        .collection('time_clock_entries')
        .getFullList<TimeClockEntryModel>({
          filter: `funcionario = "${selectedEmployeeId}" && timestamp_servidor >= "${startStr}" && timestamp_servidor <= "${endStr}"`,
          sort: 'timestamp_servidor',
        })
      setEntries(entriesRes)

      // 2. Ajustes do funcionário
      const startYMD = `${currentYear}-${String(currentMonth).padStart(2, '0')}-01`
      const endYMD = `${currentYear}-${String(currentMonth).padStart(2, '0')}-${String(daysInMonth).padStart(2, '0')}`
      const adjRes = await pb.collection('time_adjustments').getFullList<TimeAdjustmentModel>({
        filter: `funcionario = "${selectedEmployeeId}" && data_referencia >= "${startYMD}" && data_referencia <= "${endYMD}"`,
        sort: '-created',
        expand: 'solicitado_por,aprovado_por',
      })
      setAdjustments(adjRes)

      // 3. Ajustes Pendentes Gerais (para a barra de notificações do gestor)
      if (canManagePonto) {
        const pendingRes = await pb
          .collection('time_adjustments')
          .getFullList<TimeAdjustmentModel>({
            filter: `status = "pendente"`,
            sort: '-created',
            expand: 'funcionario,solicitado_por',
          })
        setPendingAdjustments(pendingRes)
      }

      // 4. Carrega ficha de funcionário e movimentos de banco de horas (Portaria MTE 671/2021)
      const [empRec, bMovs] = await Promise.all([
        getEmployeeRecordByUserId(selectedEmployeeId),
        getEmployeeTimeBankMovements(selectedEmployeeId),
      ])
      setEmployeeRecord(empRec)
      const cfg = getEmployeeTimeBankConfig(empRec || undefined)
      setBankConfig(cfg)
      setBankMovements(bMovs)
      setBankSummary(summarizeEmployeeTimeBank(bMovs, cfg))
    } catch (err) {
      console.error('Erro ao buscar dados do espelho:', err)
      toast({
        title: 'Erro ao carregar espelho',
        description: 'Não foi possível buscar as marcações deste período.',
        variant: 'destructive',
      })
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    fetchMonthData()
  }, [selectedEmployeeId, currentYear, currentMonth])

  const isContratado = employeeRecord?.tipo_contrato === 'Contratado'

  // Cálculo do espelho do mês respeitando a escala semanal do funcionário e regras de Contratado
  const mirrorData = calculateMonthMirror({
    year: currentYear,
    month: currentMonth,
    entries,
    adjustments,
    escalaSemanal: employeeRecord?.escala_semanal || null,
    tipoContrato: employeeRecord?.tipo_contrato || null,
  })

  const selectedEmployee = employees.find((e) => e.id === selectedEmployeeId)

  // Mapa de batidas por chave dia_tipo para rápida consulta e exibição na tabela
  const entryByDayAndType = useMemo(() => {
    const map = new Map<string, TimeClockEntryModel>()
    entries.forEach((e) => {
      // Usa fuso horário de São Paulo para associar ao dia civil correto
      const rawDate = e.timestamp_servidor || e.timestamp_dispositivo || ''
      const ymd = rawDate
        ? new Intl.DateTimeFormat('en-CA', {
            timeZone: 'America/Sao_Paulo',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
          }).format(new Date(rawDate))
        : ''
      if (ymd && e.tipo) {
        const key = `${ymd}_${e.tipo}`
        // se houver mais de uma, preserva a primeira ou mais relevante
        if (!map.has(key)) {
          map.set(key, e)
        }
      }
    })
    return map
  }, [entries])

  // Resolução de proximidade para uma batida de ponto
  const resolvePunchProximity = (entry?: TimeClockEntryModel | null): ProximityMatch | null => {
    if (!entry) return null
    if (
      entry.sem_geolocalizacao ||
      entry.latitude == null ||
      entry.longitude == null ||
      isNaN(entry.latitude) ||
      isNaN(entry.longitude) ||
      knownLocations.length === 0
    ) {
      return null
    }

    return findClosestKnownLocation({
      latitude: entry.latitude,
      longitude: entry.longitude,
      knownLocations,
      thresholdMeters: 500,
    })
  }

  // Componente discreto para renderizar o chip de proximidade da batida
  const renderLocationChip = (entry?: TimeClockEntryModel | null) => {
    if (!entry) return null

    if (entry.sem_geolocalizacao || entry.latitude == null || entry.longitude == null) {
      return (
        <span
          title="Batida realizada sem registro de coordenadas de GPS"
          className="inline-flex items-center gap-1 mt-0.5 px-1.5 py-0.2 rounded text-[9px] font-medium bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400 border border-amber-200 dark:border-amber-800 print:hidden"
        >
          <HelpCircle className="w-2.5 h-2.5 text-amber-600 shrink-0" />
          <span>Local desconhecido</span>
        </span>
      )
    }

    const match = resolvePunchProximity(entry)

    if (!match || match.isUnknownOrFar || !match.location) {
      return (
        <span
          title={
            match
              ? `Local desconhecido (+ de 500m do ponto mais próximo: ${match.distanceFormatted})`
              : 'Local desconhecido'
          }
          className="inline-flex items-center gap-1 mt-0.5 px-1.5 py-0.2 rounded text-[9px] font-medium bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400 border border-amber-200 dark:border-amber-800 print:hidden"
        >
          <HelpCircle className="w-2.5 h-2.5 text-amber-600 shrink-0" />
          <span>Local desconhecido</span>
        </span>
      )
    }

    const loc = match.location
    const locType = loc.tipo || loc.type
    const icon =
      locType === 'empresa' ? (
        <Building2 className="w-2.5 h-2.5 text-teal-600 shrink-0" />
      ) : locType === 'residencia' || locType === 'residencia_funcionario' ? (
        <Home className="w-2.5 h-2.5 text-indigo-600 shrink-0" />
      ) : locType === 'fornecedor' ? (
        <Truck className="w-2.5 h-2.5 text-blue-600 shrink-0" />
      ) : loc.id?.startsWith('cliente_unidade_') ? (
        <MapPin className="w-2.5 h-2.5 text-emerald-600 shrink-0" />
      ) : (
        <Building className="w-2.5 h-2.5 text-emerald-600 shrink-0" />
      )

    const labelText = loc.label || loc.nome || 'Local Conhecido'
    const fullTooltip = `${labelText} — ${match.distanceFormatted} (${loc.enderecoTexto || loc.address || 'Endereço cadastrado'})`

    return (
      <span
        title={fullTooltip}
        className="inline-flex items-center gap-1 mt-0.5 px-1.5 py-0.2 rounded text-[9px] font-medium bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200 border border-slate-200 dark:border-slate-700 max-w-[160px] truncate print:hidden"
      >
        {icon}
        <span className="truncate">{labelText}</span>
        <span className="text-[8px] text-slate-500 font-mono shrink-0">
          • {match.distanceFormatted}
        </span>
      </span>
    )
  }

  // Contagem de batidas sem geolocalização ou acima da tolerância (500m) no mês
  const unknownLocationEntriesCount = useMemo(() => {
    return entries.filter((entry) => {
      if (entry.sem_geolocalizacao || entry.latitude == null || entry.longitude == null) {
        return true
      }
      const match = resolvePunchProximity(entry)
      return !match || match.isUnknownOrFar
    }).length
  }, [entries, knownLocations])

  // Sincroniza horas extras/faltas do espelho do mês para o banco de horas
  const handleSyncMirrorToBank = async () => {
    if (!selectedEmployeeId || !user) return
    setIsSyncingBank(true)
    try {
      const res = await syncMonthMirrorToTimeBank({
        userId: selectedEmployeeId,
        year: currentYear,
        month: currentMonth,
        mirrorDays: mirrorData.days,
        employeeConfig: bankConfig,
        gestorId: user.id,
      })

      toast({
        title: 'Banco de Horas Sincronizado',
        description: `Apuração concluída: ${res.addedCount} novo(s) movimento(s) gerado(s) e ${res.updatedCount} atualizado(s).`,
      })
      await fetchMonthData()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Falha na sincronização'
      toast({
        title: 'Erro ao apurar banco de horas',
        description: msg,
        variant: 'destructive',
      })
    } finally {
      setIsSyncingBank(false)
    }
  }

  // Movimentos de banco de horas do mês atual
  const monthBankMovements = bankMovements.filter((m) => {
    const ymd = m.data_referencia ? m.data_referencia.slice(0, 7) : ''
    const currentPrefix = `${currentYear}-${String(currentMonth).padStart(2, '0')}`
    return ymd === currentPrefix
  })

  // Submeter Ajuste Manual Direto do Gestor
  const handleSaveDirectAdjustment = async () => {
    if (!user || !selectedEmployeeId) return
    if (!adjustmentForm.justificativa.trim()) {
      toast({
        title: 'Justificativa obrigatória',
        description:
          'Conforme a norma MTE 671, todo ajuste manual exige justificativa formal detalhada.',
        variant: 'destructive',
      })
      return
    }

    setIsSubmittingAdjustment(true)
    try {
      await createDirectManagerAdjustment({
        funcionarioId: selectedEmployeeId,
        tipoAjuste: adjustmentForm.tipoAjuste,
        tipoMarcacao: adjustmentForm.tipoMarcacao,
        dataReferencia: adjustmentForm.dataReferencia,
        horarioAjustado: adjustmentForm.horarioAjustado,
        justificativa: adjustmentForm.justificativa.trim(),
        gestorId: user.id,
      })

      toast({
        title: 'Ajuste Realizado',
        description:
          'O ajuste foi registrado e incorporado ao espelho com preservação de auditoria.',
      })
      setIsAdjustmentModalOpen(false)
      setAdjustmentForm({
        dataReferencia: new Date().toISOString().slice(0, 10),
        tipoAjuste: 'inclusao_manual',
        tipoMarcacao: 'entrada',
        horarioAjustado: '08:00',
        justificativa: '',
      })
      await fetchMonthData()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Falha na gravação'
      toast({
        title: 'Erro ao registrar ajuste',
        description: msg,
        variant: 'destructive',
      })
    } finally {
      setIsSubmittingAdjustment(false)
    }
  }

  // Submeter Decisão de Ajuste Pendente
  const handleReviewPendingAdjustment = async () => {
    if (!user || !reviewModalAdjustment) return

    setIsSubmittingReview(true)
    try {
      await reviewTimeAdjustment({
        adjustmentId: reviewModalAdjustment.id,
        status: reviewDecision,
        aprovadorId: user.id,
        parecerGestor: reviewParecer.trim() || undefined,
      })

      toast({
        title: `Solicitação ${reviewDecision === 'aprovado' ? 'Aprovada' : 'Rejeitada'}`,
        description: 'O status do ajuste foi atualizado com sucesso.',
      })
      setReviewModalAdjustment(null)
      setReviewParecer('')
      await fetchMonthData()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Falha na revisão'
      toast({
        title: 'Erro ao revisar solicitação',
        description: msg,
        variant: 'destructive',
      })
    } finally {
      setIsSubmittingReview(false)
    }
  }

  // Modal de edição da escala semanal a partir do Espelho
  const [isEscalaModalOpen, setIsEscalaModalOpen] = useState(false)
  const [isSavingEscala, setIsSavingEscala] = useState(false)
  const [editingEscala, setEditingEscala] = useState<EscalaSemanal>(buildDefaultEscalaFromLegacy())

  const handleOpenEscalaModal = () => {
    const esc =
      employeeRecord?.escala_semanal ||
      buildDefaultEscalaFromLegacy(
        employeeRecord?.jornada_entrada_padrao || '08:00',
        employeeRecord?.jornada_saida_padrao || '17:48',
        employeeRecord?.jornada_intervalo_minutos || 60,
      )
    setEditingEscala(esc)
    setIsEscalaModalOpen(true)
  }

  const handleSaveEscalaFromMirror = async () => {
    if (!employeeRecord) {
      toast({
        title: 'Funcionário não vinculado',
        description: 'Vincule este usuário a um cadastro em Funcionários para salvar a escala.',
        variant: 'destructive',
      })
      return
    }
    setIsSavingEscala(true)
    try {
      await updateEmployeeEscalaSemanal({
        employeeId: employeeRecord.id,
        escalaSemanal: editingEscala,
      })
      toast({
        title: 'Escala Semanal Atualizada',
        description: `Escala de ${employeeRecord.nome} atualizada! O espelho e apurações foram recalculados.`,
      })
      setIsEscalaModalOpen(false)
      await fetchMonthData()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Falha ao salvar'
      toast({
        title: 'Erro ao salvar escala semanal',
        description: msg,
        variant: 'destructive',
      })
    } finally {
      setIsSavingEscala(false)
    }
  }

  // Impressão / Exportação PDF usando layout oficial
  const handlePrintMirror = () => {
    window.print()
  }

  const monthsNames = [
    'Janeiro',
    'Fevereiro',
    'Março',
    'Abril',
    'Maio',
    'Junho',
    'Julho',
    'Agosto',
    'Setembro',
    'Outubro',
    'Novembro',
    'Dezembro',
  ]

  return (
    <div className="space-y-6">
      {/* MODAL: EDIÇÃO DA ESCALA SEMANAL A PARTIR DO ESPELHO */}
      <Dialog open={isEscalaModalOpen} onOpenChange={setIsEscalaModalOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <CalendarCheck className="w-5 h-5 text-teal-600" />
              Escala Semanal de Trabalho — {employeeRecord?.nome || selectedEmployee?.name}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Defina a jornada para cada dia da semana. Ex: 44h compensada (Seg a Qui 8h-18h + Sex
              8h-17h, Sáb/Dom folga). A apuração do espelho mensal e os débitos de falta se
              ajustarão automaticamente.
            </DialogDescription>
          </DialogHeader>

          <div className="py-2">
            <EscalaSemanalEditor
              value={editingEscala}
              onChange={setEditingEscala}
              showCardWrapper={false}
            />
          </div>

          <DialogFooter className="gap-2 border-t pt-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsEscalaModalOpen(false)}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleSaveEscalaFromMirror}
              disabled={isSavingEscala}
              className="bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs"
            >
              {isSavingEscala ? 'Salvando...' : 'Salvar e Recalcular Espelho'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* SEÇÃO NÃO IMPRESSA: CABEÇALHO DE CONTROLE E FILTROS */}
      <div className="print:hidden space-y-4">
        {/* FILTROS SUPERIORES: FUNCIONÁRIO E PERÍODO */}
        <Card className="border-slate-200 dark:border-slate-800 shadow-sm bg-white dark:bg-slate-900">
          <CardContent className="p-4 flex flex-col md:flex-row items-center justify-between gap-4">
            <div className="flex flex-col sm:flex-row items-center gap-3 w-full md:w-auto">
              <div className="w-full sm:w-64">
                <Label className="text-sm lg:text-xs text-slate-600 dark:text-slate-400 mb-1.5 block font-medium">
                  Colaborador
                </Label>
                <Select
                  value={selectedEmployeeId}
                  onValueChange={setSelectedEmployeeId}
                  disabled={!canManagePonto && selectedEmployeeId === user?.id}
                >
                  <SelectTrigger className="text-base lg:text-xs h-12 lg:h-9">
                    <SelectValue placeholder="Selecione o colaborador" />
                  </SelectTrigger>
                  <SelectContent>
                    {employees.map((emp) => (
                      <SelectItem key={emp.id} value={emp.id} className="text-base lg:text-xs">
                        {emp.name || emp.email}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="w-full sm:w-40">
                <Label className="text-sm lg:text-xs text-slate-600 dark:text-slate-400 mb-1.5 block font-medium">
                  Mês
                </Label>
                <Select
                  value={String(currentMonth)}
                  onValueChange={(val) => setCurrentMonth(Number(val))}
                >
                  <SelectTrigger className="text-base lg:text-xs h-12 lg:h-9">
                    <SelectValue placeholder="Mês" />
                  </SelectTrigger>
                  <SelectContent>
                    {monthsNames.map((name, idx) => (
                      <SelectItem
                        key={idx + 1}
                        value={String(idx + 1)}
                        className="text-base lg:text-xs"
                      >
                        {name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="w-full sm:w-28">
                <Label className="text-sm lg:text-xs text-slate-600 dark:text-slate-400 mb-1.5 block font-medium">
                  Ano
                </Label>
                <Select
                  value={String(currentYear)}
                  onValueChange={(val) => setCurrentYear(Number(val))}
                >
                  <SelectTrigger className="text-base lg:text-xs h-12 lg:h-9">
                    <SelectValue placeholder="Ano" />
                  </SelectTrigger>
                  <SelectContent>
                    {[currentYear - 2, currentYear - 1, currentYear, currentYear + 1].map((yr) => (
                      <SelectItem key={yr} value={String(yr)} className="text-base lg:text-xs">
                        {yr}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* BOTÕES DE AÇÃO: AJUSTE MANUAL E IMPRESSÃO/PDF */}
            <div className="flex flex-wrap items-center gap-2 w-full md:w-auto justify-end">
              {canManagePonto && (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleOpenEscalaModal}
                    className="text-xs gap-1.5 h-9 border-teal-500/50 text-teal-800 dark:text-teal-200 bg-teal-500/10 hover:bg-teal-500/20 font-semibold"
                    title="Configurar escala de horários deste colaborador (ex: 44h compensada seg-qui 8h-18h sex 8h-17h)"
                  >
                    <CalendarCheck className="w-4 h-4 text-teal-600" />
                    Escala Semanal
                  </Button>

                  {isContratado ? (
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        disabled
                        className="text-xs gap-1.5 h-9 border-slate-300 text-slate-400 bg-slate-50 cursor-not-allowed font-medium opacity-60"
                        title="Contratado — sem escala/extras/férias (empreitada)"
                      >
                        <Clock className="w-4 h-4 text-slate-400" />
                        Apurar Banco no Mês
                      </Button>
                      <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-700 px-2 py-1 rounded-md">
                        Contratado — sem escala/extras/férias (empreitada)
                      </span>
                    </div>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleSyncMirrorToBank}
                      disabled={isSyncingBank}
                      className="text-xs gap-1.5 h-9 border-teal-500/50 text-teal-700 dark:text-teal-300 hover:bg-teal-500/10 font-medium"
                    >
                      <Clock
                        className={`w-4 h-4 text-teal-600 ${isSyncingBank ? 'animate-spin' : ''}`}
                      />
                      Apurar Banco no Mês
                    </Button>
                  )}

                  <Button
                    type="button"
                    onClick={() => setIsAdjustmentModalOpen(true)}
                    className="bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs gap-1.5 h-9"
                  >
                    <PlusCircle className="w-4 h-4" />
                    Novo Ajuste Manual
                  </Button>
                </>
              )}

              <Button
                type="button"
                variant="outline"
                onClick={handlePrintMirror}
                className="text-xs gap-1.5 h-9 border-slate-300 dark:border-slate-700"
              >
                <Printer className="w-4 h-4 text-teal-600" />
                Imprimir / Salvar PDF
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* ALERTA DE AJUSTES PENDENTES SE EXISTIREM */}
        {canManagePonto && pendingAdjustments.length > 0 && (
          <Card className="border-amber-400 bg-amber-500/10 shadow-xs">
            <CardContent className="p-4">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300 font-bold text-xs">
                  <AlertCircle className="w-4 h-4 text-amber-500" />
                  Solicitações de Ajuste Pendentes ({pendingAdjustments.length})
                </div>
                <span className="text-[11px] text-amber-700 dark:text-amber-400">
                  Requerem aprovação de gestor
                </span>
              </div>
              <div className="space-y-2">
                {pendingAdjustments.slice(0, 3).map((adj) => (
                  <div
                    key={adj.id}
                    className="flex items-center justify-between p-2.5 rounded-lg bg-white dark:bg-slate-900 border text-xs"
                  >
                    <div>
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {adj.expand?.funcionario?.name || 'Colaborador'}:
                      </span>{' '}
                      <span className="text-slate-600 dark:text-slate-300">
                        Ajuste de {adj.tipo_marcacao} para{' '}
                        {adj.horarioajustado || adj.horario_ajustado} em{' '}
                        {formatDate(adj.data_referencia)}.
                      </span>
                      <div className="text-[11px] text-slate-500 italic mt-0.5">
                        "{adj.justificativa}"
                      </div>
                    </div>
                    <Button
                      size="sm"
                      onClick={() => {
                        setReviewModalAdjustment(adj)
                        setReviewDecision('aprovado')
                        setReviewParecer('')
                      }}
                      className="bg-teal-600 hover:bg-teal-700 text-white text-[11px] h-7 px-2.5"
                    >
                      Avaliar
                    </Button>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* CARDS RESUMO DO MÊS */}
        <div className="grid grid-cols-2 sm:grid-cols-6 gap-3">
          <Card className="p-3 bg-white dark:bg-slate-900 border-slate-200">
            <span className="text-[11px] font-medium text-slate-500 block">Horas Trabalhadas</span>
            <span className="text-xl font-bold font-mono text-teal-600 mt-1 block">
              {formatMinutesToHHMM(mirrorData.totalWorkedMinutes)}
            </span>
            <span className="text-[10px] text-slate-400">
              Previsto: {formatMinutesToHHMM(mirrorData.totalExpectedMinutes)}
            </span>
          </Card>

          <Card className="p-3 bg-white dark:bg-slate-900 border-slate-200">
            <span className="text-[11px] font-medium text-slate-500 block">Horas Extras</span>
            <span className="text-xl font-bold font-mono text-emerald-600 mt-1 block">
              +{formatMinutesToHHMM(mirrorData.totalExtraMinutes)}
            </span>
            <span className="text-[10px] text-slate-400">Acima da jornada</span>
          </Card>

          <Card className="p-3 bg-white dark:bg-slate-900 border-slate-200">
            <span className="text-[11px] font-medium text-slate-500 block">Faltas / Atrasos</span>
            <span className="text-xl font-bold font-mono text-rose-600 mt-1 block">
              -{formatMinutesToHHMM(mirrorData.totalMissingMinutes)}
            </span>
            <span className="text-[10px] text-slate-400">A compensar/descontar</span>
          </Card>

          <Card className="p-3 bg-white dark:bg-slate-900 border-slate-200">
            <span className="text-[11px] font-medium text-slate-500 block">
              Adicional Noturno (CLT)
            </span>
            <span className="text-xl font-bold font-mono text-indigo-600 mt-1 block">
              {mirrorData.horasNoturnasTotalFormatada}
            </span>
            <span className="text-[10px] text-slate-400">Hora reduzida (Art. 73)</span>
          </Card>

          <Card className="p-3 bg-white dark:bg-slate-900 border-slate-200">
            <span className="text-[11px] font-medium text-slate-500 block">Dias Incompletos</span>
            <span className="text-xl font-bold font-mono text-amber-600 mt-1 block">
              {mirrorData.incompleteDaysCount}
            </span>
            <span className="text-[10px] text-slate-400">Sem batida de saída</span>
          </Card>

          <Card
            className={`p-3 bg-white dark:bg-slate-900 border ${
              unknownLocationEntriesCount > 0
                ? 'border-amber-300 dark:border-amber-700/60 bg-amber-50/40 dark:bg-amber-950/20'
                : 'border-slate-200'
            }`}
          >
            <span className="text-[11px] font-medium text-slate-500 flex items-center justify-between">
              <span>Local Desconhecido</span>
              <MapPin
                className={`w-3.5 h-3.5 ${
                  unknownLocationEntriesCount > 0 ? 'text-amber-500' : 'text-slate-400'
                }`}
              />
            </span>
            <span
              className={`text-xl font-bold font-mono mt-1 block ${
                unknownLocationEntriesCount > 0
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-slate-700 dark:text-slate-300'
              }`}
            >
              {unknownLocationEntriesCount}
            </span>
            <span className="text-[10px] text-slate-400">
              {unknownLocationEntriesCount > 0
                ? '> 500m ou sem coordenadas'
                : 'Todas batidas reconhecidas'}
            </span>
          </Card>
        </div>
      </div>

      {/* FASE 1 DO DP (FOLHA): APROVAÇÃO DE HORAS / AJUSTE DE PONTO — PAINEL DO GESTOR */}
      {user && selectedEmployeeId && (
        <FolhaAprovacaoPanel
          employees={employees}
          selectedEmployeeId={selectedEmployeeId}
          currentYear={currentYear}
          currentMonth={currentMonth}
          totalExtraMinutes={mirrorData.totalExtraMinutes}
          totalMissingMinutes={mirrorData.totalMissingMinutes}
          totalWorkedMinutes={mirrorData.totalWorkedMinutes}
          totalExpectedMinutes={mirrorData.totalExpectedMinutes}
          totalMinutosNoturnosClt={mirrorData.totalMinutosNoturnosClt}
          saldoBancoMinutos={bankSummary?.saldoAtualMinutos || 0}
          bankConfig={bankConfig}
          onAdjustmentSaved={fetchMonthData}
        />
      )}

      {/* DOCUMENTO FORMAL ESPELHO DE PONTO (OTIMIZADO PARA TELA E IMPRESSÃO EM PDF) */}
      <div
        ref={printRef}
        className="bg-white text-slate-900 p-6 sm:p-8 rounded-xl border border-slate-200 shadow-sm print:p-0 print:border-none print:shadow-none print:m-0"
      >
        {/* CABEÇALHO DO DOCUMENTO TIMBRADO NO PADRÃO RD */}
        <div className="border-b-2 border-slate-900 pb-4 mb-6 flex items-start justify-between">
          <div className="flex items-center gap-4">
            <div className="h-14 w-14 rounded-lg border border-slate-300 p-1 flex items-center justify-center bg-white shrink-0 overflow-hidden print:block print:border-slate-400">
              <img
                src={resolveCompanyLogoUrl(company?.logo_url)}
                alt={company?.nome || 'RD Engenharia & Segurança'}
                crossOrigin={
                  company?.logo_url?.trim()?.startsWith('http') ? 'anonymous' : undefined
                }
                className="max-h-full max-w-full object-contain"
                onError={handleCompanyLogoError}
              />
            </div>
            <div>
              <h2 className="text-lg font-black tracking-wider uppercase text-slate-950">
                {company?.nome || 'RD ENGENHARIA & SEGURANÇA'}
              </h2>
              <p className="text-xs text-slate-600">
                CNPJ: {company?.cnpj || 'Consulte cadastro'} —{' '}
                {company?.endereco || 'São Paulo - SP'}
              </p>
              <p className="text-[11px] font-semibold text-teal-800 uppercase tracking-wider mt-0.5">
                Espelho de Ponto Eletrônico — Portaria MTE 671/2021
              </p>
            </div>
          </div>

          <div className="text-right">
            <span className="inline-block px-2.5 py-1 rounded bg-slate-900 text-white font-mono text-xs font-bold uppercase tracking-wider">
              {monthsNames[currentMonth - 1]} / {currentYear}
            </span>
            <p className="text-[10px] text-slate-400 mt-1 font-mono">
              Emissão: {new Date().toLocaleDateString('pt-BR')}
            </p>
          </div>
        </div>

        {/* IDENTIFICAÇÃO DO COLABORADOR */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3.5 rounded-lg bg-slate-50 border border-slate-200 mb-6 text-xs">
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-slate-500 font-medium block text-[10px] uppercase">
                Empregado
              </span>
              {isContratado && (
                <Badge className="bg-purple-100 text-purple-800 border-purple-300 text-[9px] px-1.5 py-0 font-bold">
                  Contratado (Empreitada)
                </Badge>
              )}
            </div>
            <strong className="text-slate-900 text-sm truncate block">
              {selectedEmployee?.name || selectedEmployee?.email}
            </strong>
          </div>
          <div>
            <span className="text-slate-500 font-medium block text-[10px] uppercase">
              E-mail / ID
            </span>
            <span className="text-slate-700 truncate block">{selectedEmployee?.email}</span>
          </div>
          <div>
            <span className="text-slate-500 font-medium block text-[10px] uppercase">
              Escala &amp; Jornada Prevista
            </span>
            <span className="text-slate-700 block font-medium">
              {(() => {
                if (isContratado) {
                  return 'Regime Livre / Prestador Terceirizado — sem vínculo CLT'
                }
                const esc = employeeRecord?.escala_semanal
                if (!esc) {
                  return `${employeeRecord?.jornada_entrada_padrao || '08:00'} às ${employeeRecord?.jornada_saida_padrao || '17:48'} (44h Uniforme)`
                }
                if (esc.tipo_regime === '12x36_dia') {
                  return `12x36 Plantão Dia (07:00–19:00) — Início: ${esc.data_referencia_ciclo || 'Padrão'}`
                }
                if (esc.tipo_regime === '12x36_noite') {
                  return `12x36 Plantão Noite (19:00–07:00) Noturno — Início: ${esc.data_referencia_ciclo || 'Padrão'}`
                }
                if (esc.tipo_regime === '4x3_plantao') {
                  return `4x3 Plantão 12h Dia/Noite (Rodízio) — Início: ${esc.data_referencia_ciclo || 'Padrão'}`
                }
                if (esc.tipo_regime === 'livre') {
                  return 'Regime Livre (Terceirizado / Sem Horário Fixo)'
                }
                if (
                  esc.segunda?.entrada === '07:00' &&
                  esc.segunda?.saida === '17:00' &&
                  esc.sexta?.saida === '16:00'
                ) {
                  return '5x2 Seg-Qui 7h-17h / Sex 7h-16h (44h Compensada CLT)'
                }
                if (
                  esc.segunda?.entrada === '08:00' &&
                  esc.segunda?.saida === '18:00' &&
                  esc.sexta?.saida === '17:00'
                ) {
                  return 'Seg-Qui 8h-18h / Sex 8h-17h (44h Compensada CLT)'
                }
                const sum = calculateEscalaTotalHoras(esc)
                return `${sum.horasSemanaisFormatada}h semanais (${sum.diasTrabalhados} dias ativos)`
              })()}
            </span>
          </div>
          <div>
            <span className="text-slate-500 font-medium block text-[10px] uppercase">
              Acordo de Banco de Horas
            </span>
            <span className="text-slate-700 block font-semibold">
              {isContratado
                ? 'Não aplicável (Contratado / Empreitada)'
                : bankConfig.tipoAcordo === 'tacito'
                  ? 'Tácito (Mês atual)'
                  : bankConfig.tipoAcordo === 'individual_escrito'
                    ? `Individual Escrito (${bankConfig.limiteMesesCompensacao} meses)`
                    : bankConfig.tipoAcordo === 'acordo_coletivo'
                      ? `Acordo Coletivo (${bankConfig.limiteMesesCompensacao} meses)`
                      : 'Sem Banco'}
            </span>
          </div>
        </div>

        {/* TABELA DIÁRIA DO ESPELHO DE PONTO */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="bg-slate-900 text-white font-semibold text-[11px] uppercase tracking-wider">
                <th className="p-2 border border-slate-800">Dia</th>
                <th className="p-2 border border-slate-800 text-center">Previsto (Escala)</th>
                <th className="p-2 border border-slate-800 text-center">Entrada</th>
                <th className="p-2 border border-slate-800 text-center">Saída Int.</th>
                <th className="p-2 border border-slate-800 text-center">Ret. Int.</th>
                <th className="p-2 border border-slate-800 text-center">Saída</th>
                <th className="p-2 border border-slate-800 text-center">Trabalhado</th>
                <th className="p-2 border border-slate-800 text-center">Extra</th>
                <th className="p-2 border border-slate-800 text-center">Falta</th>
                <th className="p-2 border border-slate-800">Ocorrências / Escala</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {mirrorData.days.map((day) => {
                const isHighlightFolga = day.isFolga
                const rowBg = day.isIncomplete
                  ? 'bg-amber-50/70 font-medium'
                  : isHighlightFolga
                    ? 'bg-slate-50/80 text-slate-500'
                    : 'hover:bg-slate-50'

                const previstoTexto = day.isFolga
                  ? 'Folga / DSR'
                  : day.regimeTipo === 'livre'
                    ? 'Livre (Terceirizado)'
                    : `${day.previstoEntrada || '08:00'}–${day.previstoSaida || '17:48'}`

                return (
                  <tr key={day.dateYMD} className={rowBg}>
                    <td className="p-1.5 border border-slate-200 font-mono text-[11px]">
                      <strong>{String(day.dayOfMonth).padStart(2, '0')}</strong> ({day.dayOfWeek})
                    </td>
                    <td className="p-1.5 border border-slate-200 text-center font-mono text-[10px] text-slate-600">
                      {day.isFolga ? (
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 text-[9px] font-medium border border-slate-200">
                          {day.regimeRotulo || 'Folga'}
                        </span>
                      ) : day.regimeTipo === 'livre' ? (
                        <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[9px] font-medium border border-indigo-200">
                          Livre
                        </span>
                      ) : (
                        <span className="font-semibold text-slate-700">
                          {day.regimeRotulo && day.regimeTipo !== 'semanal_padrao' && (
                            <span className="block text-[8px] uppercase tracking-wider text-purple-700 dark:text-purple-400 font-bold">
                              {day.regimeRotulo}
                            </span>
                          )}
                          {previstoTexto}
                          <span className="text-[9px] text-slate-400 block">
                            ({formatMinutesToHHMM(day.expectedMinutes)})
                          </span>
                        </span>
                      )}
                    </td>
                    <td className="p-1.5 border border-slate-200 text-center font-mono font-medium">
                      <div>{day.entrada || '—'}</div>
                      {day.entrada &&
                        renderLocationChip(entryByDayAndType.get(`${day.dateYMD}_entrada`))}
                    </td>
                    <td className="p-1.5 border border-slate-200 text-center font-mono text-slate-600">
                      <div>{day.intervaloSaida || '—'}</div>
                      {day.intervaloSaida &&
                        renderLocationChip(entryByDayAndType.get(`${day.dateYMD}_intervalo_saida`))}
                    </td>
                    <td className="p-1.5 border border-slate-200 text-center font-mono text-slate-600">
                      <div>{day.intervaloRetorno || '—'}</div>
                      {day.intervaloRetorno &&
                        renderLocationChip(
                          entryByDayAndType.get(`${day.dateYMD}_intervalo_retorno`),
                        )}
                    </td>
                    <td className="p-1.5 border border-slate-200 text-center font-mono font-medium">
                      <div>{day.saida || '—'}</div>
                      {day.saida &&
                        renderLocationChip(entryByDayAndType.get(`${day.dateYMD}_saida`))}
                    </td>
                    <td className="p-1.5 border border-slate-200 text-center font-mono font-bold text-slate-900">
                      {day.totalWorkedMinutes > 0
                        ? formatMinutesToHHMM(day.totalWorkedMinutes)
                        : '—'}
                    </td>
                    <td className="p-1.5 border border-slate-200 text-center font-mono text-emerald-600 font-semibold">
                      {day.extraMinutes > 0 ? `+${formatMinutesToHHMM(day.extraMinutes)}` : '—'}
                    </td>
                    <td className="p-1.5 border border-slate-200 text-center font-mono text-rose-600 font-semibold">
                      {day.missingMinutes > 0 ? `-${formatMinutesToHHMM(day.missingMinutes)}` : '—'}
                    </td>
                    <td className="p-1.5 border border-slate-200 text-[10px] text-slate-600">
                      {day.observacoes.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {day.observacoes.map((obs, i) => (
                            <span
                              key={i}
                              className={`px-1.5 py-0.2 rounded border text-[9px] ${
                                obs.includes('incompleta')
                                  ? 'bg-amber-100 text-amber-800 border-amber-300 font-bold'
                                  : obs.includes('folga')
                                    ? 'bg-teal-100 text-teal-800 border-teal-300 font-semibold'
                                    : obs.includes('Noturno')
                                      ? 'bg-purple-100 text-purple-800 border-purple-300 font-semibold'
                                      : obs.includes('Livre')
                                        ? 'bg-indigo-100 text-indigo-800 border-indigo-300 font-semibold'
                                        : 'bg-slate-100 text-slate-700 border-slate-200'
                              }`}
                            >
                              {obs}
                            </span>
                          ))}
                          {day.minutosNoturnosClt != null && day.minutosNoturnosClt > 0 && (
                            <span className="px-1.5 py-0.2 rounded border text-[9px] bg-purple-50 text-purple-700 border-purple-200 font-mono font-semibold">
                              Noturno CLT: {day.horasNoturnasFormatada}
                            </span>
                          )}
                        </div>
                      ) : isHighlightFolga ? (
                        <span className="text-slate-400">Folga prevista na escala</span>
                      ) : (
                        'Jornada cumprida'
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
            <tfoot>
              <tr className="bg-slate-100 font-bold text-slate-900 text-xs border-t-2 border-slate-900">
                <td colSpan={6} className="p-2 border border-slate-300 text-right uppercase">
                  Totais Consolidados do Mês:
                </td>
                <td className="p-2 border border-slate-300 text-center font-mono text-teal-800 font-black">
                  {formatMinutesToHHMM(mirrorData.totalWorkedMinutes)}
                </td>
                <td className="p-2 border border-slate-300 text-center font-mono text-emerald-700 font-black">
                  +{formatMinutesToHHMM(mirrorData.totalExtraMinutes)}
                </td>
                <td className="p-2 border border-slate-300 text-center font-mono text-rose-700 font-black">
                  -{formatMinutesToHHMM(mirrorData.totalMissingMinutes)}
                </td>
                <td className="p-2 border border-slate-300 text-[10px] text-slate-500">
                  <div>Previsto: {formatMinutesToHHMM(mirrorData.totalExpectedMinutes)}</div>
                  {mirrorData.totalMinutosNoturnosClt > 0 && (
                    <div className="text-purple-700 font-semibold font-mono">
                      Noturno CLT: {mirrorData.horasNoturnasTotalFormatada}
                    </div>
                  )}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* EXTRATO DO BANCO DE HORAS NO ESPELHO CONFORME PORTARIA MTE 671/2021 */}
        <div className="mt-8 pt-6 border-t-2 border-slate-900 page-break-inside-avoid">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-900">
                Demonstrativo de Banco de Horas (Portaria MTE 671/2021)
              </h3>
              <p className="text-[10px] text-slate-500">
                Movimentações de créditos, débitos, folgas compensatórias e saldo acumulado no
                período.
              </p>
            </div>
            <div className="text-right">
              <span className="text-[10px] uppercase text-slate-500 block">Saldo Consolidado</span>
              <strong
                className={`text-sm font-mono ${
                  (bankSummary?.saldoAtualMinutos || 0) >= 0 ? 'text-teal-700' : 'text-rose-700'
                }`}
              >
                {(bankSummary?.saldoAtualMinutos || 0) >= 0 ? '+' : ''}
                {formatMinutesToHHMM(bankSummary?.saldoAtualMinutos || 0)}
              </strong>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse border border-slate-200">
              <thead>
                <tr className="bg-slate-100 text-slate-800 font-semibold text-[10px] uppercase tracking-wider">
                  <th className="p-1.5 border border-slate-200">Data</th>
                  <th className="p-1.5 border border-slate-200">Tipo de Movimento</th>
                  <th className="p-1.5 border border-slate-200 text-center">Horas</th>
                  <th className="p-1.5 border border-slate-200 text-center">Data Limite</th>
                  <th className="p-1.5 border border-slate-200">Histórico / Descrição</th>
                  <th className="p-1.5 border border-slate-200 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {monthBankMovements.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="p-3 text-center text-[10px] text-slate-400 italic bg-slate-50"
                    >
                      Sem movimentações adicionais de banco de horas registradas neste mês de{' '}
                      {monthsNames[currentMonth - 1]}/{currentYear}.
                    </td>
                  </tr>
                ) : (
                  monthBankMovements.map((mov) => {
                    const isCredit =
                      mov.tipo === 'credito' || (mov.tipo === 'ajuste_gestor' && mov.minutos > 0)
                    const isDebit =
                      mov.tipo === 'debito' || (mov.tipo === 'ajuste_gestor' && mov.minutos < 0)

                    return (
                      <tr key={mov.id} className="text-[10px]">
                        <td className="p-1.5 border border-slate-200 font-mono">
                          {formatDate(mov.data_referencia)}
                        </td>
                        <td className="p-1.5 border border-slate-200 font-medium">
                          {mov.tipo === 'credito' && 'Crédito de Horas Extras'}
                          {mov.tipo === 'debito' && 'Débito / Falta / Atraso'}
                          {mov.tipo === 'compensacao_folga' && 'Compensação (Folga)'}
                          {mov.tipo === 'ajuste_gestor' && 'Ajuste Manual da Gestão'}
                          {mov.tipo === 'pagamento_rescisao' && 'Quitação na Rescisão'}
                          {mov.tipo === 'pagamento_expirado' && 'Quitação Horas Extras'}
                        </td>
                        <td className="p-1.5 border border-slate-200 text-center font-mono font-bold">
                          <span
                            className={
                              isCredit
                                ? 'text-emerald-700'
                                : isDebit
                                  ? 'text-rose-700'
                                  : 'text-slate-800'
                            }
                          >
                            {isCredit ? '+' : ''}
                            {isDebit ? '-' : ''}
                            {formatMinutesToHHMM(Math.abs(mov.minutos))}
                          </span>
                        </td>
                        <td className="p-1.5 border border-slate-200 text-center font-mono text-slate-600">
                          {mov.data_limite_compensacao
                            ? formatDate(mov.data_limite_compensacao)
                            : '—'}
                        </td>
                        <td className="p-1.5 border border-slate-200 text-slate-600">
                          {mov.observacao || '—'}
                        </td>
                        <td className="p-1.5 border border-slate-200 text-center font-semibold text-[9px]">
                          {mov.status_liquidacao === 'pago' ? (
                            <span className="text-emerald-700">Pago em Folha</span>
                          ) : mov.status_liquidacao === 'compensado' ? (
                            <span className="text-indigo-700">Compensado</span>
                          ) : (
                            <span className="text-slate-500">Pendente</span>
                          )}
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
              <tfoot>
                <tr className="bg-slate-50 font-semibold text-[10px] text-slate-800">
                  <td colSpan={2} className="p-1.5 border border-slate-200 text-right uppercase">
                    Posição Acumulada do Banco:
                  </td>
                  <td className="p-1.5 border border-slate-200 text-center font-mono font-black text-slate-950">
                    {(bankSummary?.saldoAtualMinutos || 0) >= 0 ? '+' : ''}
                    {formatMinutesToHHMM(bankSummary?.saldoAtualMinutos || 0)}
                  </td>
                  <td
                    colSpan={3}
                    className="p-1.5 border border-slate-200 text-[9px] text-slate-500"
                  >
                    Limite: {bankConfig.limiteMesesCompensacao} meses ({bankConfig.tipoAcordo}) •
                    Tolerância legal: ±{bankConfig.toleranciaMinutos} min
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* REQUISITO CENTRAL DA PORTARIA 671: CAMPO FORMAL DE CIÊNCIA E ASSINATURA DO EMPREGADO */}
        <div className="mt-12 pt-8 border-t-2 border-slate-900 page-break-inside-avoid">
          <p className="text-[11px] text-slate-600 text-justify mb-8 leading-relaxed">
            Reconheço a exatidão das marcações de ponto acima transcritas, correspondentes ao
            período de{' '}
            <strong>
              01/{String(currentMonth).padStart(2, '0')}/{currentYear}
            </strong>{' '}
            a{' '}
            <strong>
              {new Date(currentYear, currentMonth, 0).getDate()}/
              {String(currentMonth).padStart(2, '0')}/{currentYear}
            </strong>
            , declarando não haver outras horas trabalhadas além das registradas, para os fins do
            Art. 84 e da Portaria MTE nº 671/2021.
          </p>

          <div className="grid grid-cols-2 gap-12 mt-10">
            <div className="text-center">
              <div className="border-t border-slate-900 pt-2 mx-8">
                <strong className="block text-xs uppercase text-slate-900">
                  {company?.nome || 'RD ENGENHARIA & SEGURANÇA'}
                </strong>
                <span className="text-[10px] text-slate-500">Empregador / Gestão de RH</span>
              </div>
            </div>

            <div className="text-center">
              <div className="border-t border-slate-900 pt-2 mx-8">
                <strong className="block text-xs uppercase text-slate-900">
                  {selectedEmployee?.name || selectedEmployee?.email}
                </strong>
                <span className="text-[10px] text-slate-500">
                  Assinatura do Empregado / Colaborador
                </span>
              </div>
            </div>
          </div>

          <div className="mt-8 text-center text-[10px] text-slate-400 font-mono">
            Documento gerado eletronicamente pelo Sistema de Gestão Empresarial RD • Rastreado via
            SHA-256
          </div>
        </div>
      </div>

      {/* MODAL: NOVO AJUSTE MANUAL PELO GESTOR */}
      <Dialog open={isAdjustmentModalOpen} onOpenChange={setIsAdjustmentModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <PlusCircle className="w-5 h-5 text-amber-500" />
              Lançar Ajuste de Ponto Manual
            </DialogTitle>
            <DialogDescription className="text-xs">
              Conforme a Portaria MTE 671/2021, a marcação original nunca é alterada; este ajuste
              será anexado com justificativa obrigatória e registro de auditoria.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div>
              <Label className="text-xs text-slate-600">Colaborador</Label>
              <Input
                disabled
                value={selectedEmployee?.name || selectedEmployee?.email || ''}
                className="text-xs h-9 bg-slate-100 font-semibold"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs text-slate-600">Data de Referência</Label>
                <Input
                  type="date"
                  value={adjustmentForm.dataReferencia}
                  onChange={(e) =>
                    setAdjustmentForm((prev) => ({ ...prev, dataReferencia: e.target.value }))
                  }
                  className="text-xs h-9"
                />
              </div>

              <div>
                <Label className="text-xs text-slate-600">Horário Ajustado</Label>
                <Input
                  type="time"
                  value={adjustmentForm.horarioAjustado}
                  onChange={(e) =>
                    setAdjustmentForm((prev) => ({ ...prev, horarioAjustado: e.target.value }))
                  }
                  className="text-xs h-9 font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs text-slate-600">Tipo de Ajuste</Label>
                <Select
                  value={adjustmentForm.tipoAjuste}
                  onValueChange={(val: TimeAdjustmentType) =>
                    setAdjustmentForm((prev) => ({ ...prev, tipoAjuste: val }))
                  }
                >
                  <SelectTrigger className="text-xs h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="inclusao_manual">Inclusão Manual</SelectItem>
                    <SelectItem value="correcao_horario">Correção de Horário</SelectItem>
                    <SelectItem value="estorno">Estorno de Marcação</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label className="text-xs text-slate-600">Tipo da Marcação</Label>
                <Select
                  value={adjustmentForm.tipoMarcacao}
                  onValueChange={(val: TimeClockType) =>
                    setAdjustmentForm((prev) => ({ ...prev, tipoMarcacao: val }))
                  }
                >
                  <SelectTrigger className="text-xs h-9">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="entrada">Entrada</SelectItem>
                    <SelectItem value="intervalo_saida">Saída Intervalo</SelectItem>
                    <SelectItem value="intervalo_retorno">Retorno Intervalo</SelectItem>
                    <SelectItem value="saida">Saída Final</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div>
              <Label className="text-xs text-slate-600">
                Justificativa Obrigatória <span className="text-rose-500">*</span>
              </Label>
              <Textarea
                rows={3}
                placeholder="Ex: Esquecimento de marcação de retorno de intervalo devido a atendimento emergencial na OS 104."
                value={adjustmentForm.justificativa}
                onChange={(e) =>
                  setAdjustmentForm((prev) => ({ ...prev, justificativa: e.target.value }))
                }
                className="text-xs"
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsAdjustmentModalOpen(false)}
              disabled={isSubmittingAdjustment}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={handleSaveDirectAdjustment}
              disabled={isSubmittingAdjustment}
              className="text-xs bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold"
            >
              {isSubmittingAdjustment ? 'Gravando...' : 'Gravar Ajuste Oficial'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: REVISÃO DE AJUSTE PENDENTE PELO GESTOR */}
      <Dialog
        open={!!reviewModalAdjustment}
        onOpenChange={(open) => !open && setReviewModalAdjustment(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-teal-600" />
              Avaliar Solicitação de Ajuste de Ponto
            </DialogTitle>
            <DialogDescription className="text-xs">
              Aprovação formal com registro de parecer e data/hora para auditoria do MTE.
            </DialogDescription>
          </DialogHeader>

          {reviewModalAdjustment && (
            <div className="space-y-3 py-2 text-xs">
              <div className="p-3 bg-slate-50 dark:bg-slate-900 rounded-lg border space-y-1">
                <div>
                  <strong className="text-slate-900 dark:text-slate-100">Colaborador:</strong>{' '}
                  {reviewModalAdjustment.expand?.funcionario?.name || 'Colaborador'}
                </div>
                <div>
                  <strong className="text-slate-900 dark:text-slate-100">Data / Tipo:</strong>{' '}
                  {formatDate(reviewModalAdjustment.data_referencia)} —{' '}
                  {reviewModalAdjustment.tipo_marcacao} ({reviewModalAdjustment.horario_ajustado})
                </div>
                <div>
                  <strong className="text-slate-900 dark:text-slate-100">Justificativa:</strong>{' '}
                  <span className="italic text-slate-600 dark:text-slate-300">
                    "{reviewModalAdjustment.justificativa}"
                  </span>
                </div>
              </div>

              <div>
                <Label className="text-xs text-slate-600">Decisão</Label>
                <div className="grid grid-cols-2 gap-2 mt-1">
                  <Button
                    type="button"
                    variant={reviewDecision === 'aprovado' ? 'default' : 'outline'}
                    onClick={() => setReviewDecision('aprovado')}
                    className={`text-xs ${reviewDecision === 'aprovado' ? 'bg-teal-600 text-white' : ''}`}
                  >
                    <CheckCircle2 className="w-4 h-4 mr-1.5" />
                    Aprovar Ajuste
                  </Button>
                  <Button
                    type="button"
                    variant={reviewDecision === 'rejeitado' ? 'default' : 'outline'}
                    onClick={() => setReviewDecision('rejeitado')}
                    className={`text-xs ${reviewDecision === 'rejeitado' ? 'bg-rose-600 text-white' : ''}`}
                  >
                    <XCircle className="w-4 h-4 mr-1.5" />
                    Rejeitar
                  </Button>
                </div>
              </div>

              <div>
                <Label className="text-xs text-slate-600">Parecer do Gestor (Opcional)</Label>
                <Textarea
                  rows={2}
                  placeholder="Observação da chefia imediata..."
                  value={reviewParecer}
                  onChange={(e) => setReviewParecer(e.target.value)}
                  className="text-xs"
                />
              </div>
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setReviewModalAdjustment(null)}
              disabled={isSubmittingReview}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={handleReviewPendingAdjustment}
              disabled={isSubmittingReview}
              className="text-xs bg-teal-600 hover:bg-teal-700 text-white font-bold"
            >
              {isSubmittingReview ? 'Salvando...' : 'Confirmar Decisão'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
