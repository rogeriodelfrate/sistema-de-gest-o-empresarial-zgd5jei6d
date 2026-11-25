import React, { useEffect, useState, useMemo } from 'react'
import { Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { formatCurrency, formatDate } from '@/lib/formatters'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  DepartmentModel,
  EmployeeModel,
  InvoiceModel,
  ExpenseModel,
  InboundInvoiceModel,
  PurchaseOrderModel,
  SancaoAdministrativa,
  TimeClockEntryModel,
  SupplierModel,
  HrProvisionModel,
} from '@/types/erp'
import {
  calculateCompanyProvisions,
  saveHrProvisionSnapshot,
  CompanyProvisionsSummary,
} from '@/services/pricingService'
import {
  listDepartments,
  saveDepartment,
  listPurchaseOrders,
  createPurchaseOrder,
  evaluatePurchaseOrder,
} from '@/services/dashboardDataService'
import {
  evaluateSancaoWorkflow,
  publishSancaoWorkflow,
  registerSancaoCiencia,
  submitSancaoWorkflow,
} from '@/services/sanctionsWorkflowService'
import { useAuth } from '@/contexts/AuthContext'
import { useToast } from '@/hooks/use-toast'
import {
  Building2,
  CalendarDays,
  Clock,
  AlertOctagon,
  ShoppingCart,
  FileCheck,
  Receipt,
  PieChart,
  CheckCircle,
  XCircle,
  AlertTriangle,
  Plus,
  Send,
  MessageSquare,
  Eye,
  Filter,
  ChevronRight,
  FileText,
  ExternalLink,
  Check,
  Save,
  RefreshCw,
  Calendar,
} from 'lucide-react'
import {
  DashboardDrilldownModal,
  DashboardKpiCard,
} from '@/components/dashboard/DashboardDrilldownModal'
import { ProvisionamentoComissoesCard } from '@/components/dashboard/ProvisionamentoComissoesCard'
import { CardDespesasAprovadas } from '@/components/dashboard/CardDespesasAprovadas'
import {
  listAllMedicalCertificates,
  acknowledgeMedicalCertificate,
  getMedicalCertificateFileUrl,
  MedicalCertificateModel,
} from '@/services/medicalCertificatesService'

export function DashboardAdministrativoView() {
  const { user, isGestor, isAdmin, isSupervisor, isCoordenador } = useAuth()
  const isGerencia = isGestor || isAdmin
  const { toast } = useToast()

  const [departments, setDepartments] = useState<DepartmentModel[]>([])
  const [employees, setEmployees] = useState<EmployeeModel[]>([])
  const [invoices, setInvoices] = useState<InvoiceModel[]>([])
  const [expenses, setExpenses] = useState<ExpenseModel[]>([])
  const [inboundNfes, setInboundNfes] = useState<InboundInvoiceModel[]>([])
  const [purchaseOrders, setPurchaseOrders] = useState<PurchaseOrderModel[]>([])
  const [suppliers, setSuppliers] = useState<SupplierModel[]>([])
  const [todayPunches, setTodayPunches] = useState<TimeClockEntryModel[]>([])
  const [loading, setLoading] = useState(true)

  // Modais de sanção
  const [evalModalOpen, setEvalModalOpen] = useState(false)
  const [publishModalOpen, setPublishModalOpen] = useState(false)
  const [cienciaModalOpen, setCienciaModalOpen] = useState(false)
  const [selectedSancaoInfo, setSelectedSancaoInfo] = useState<{
    employeeId: string
    employeeName: string
    sancao: SancaoAdministrativa
  } | null>(null)
  const [motivoDecisao, setMotivoDecisao] = useState('')
  const [decisaoAprovado, setDecisaoAprovado] = useState(true)
  const [conversouPreviamente, setConversouPreviamente] = useState(false)
  const [houveComunicacaoVerbalCiencia, setHouveComunicacaoVerbalCiencia] = useState(true)

  // Modal de Pedido de Compra
  const [poModalOpen, setPoModalOpen] = useState(false)
  const [evalPoModalOpen, setEvalPoModalOpen] = useState(false)
  const [selectedPo, setSelectedPo] = useState<PurchaseOrderModel | null>(null)
  const [poDecisao, setPoDecisao] = useState<'Aprovado' | 'Aprovado com Ressalva' | 'Reprovado'>(
    'Aprovado',
  )
  const [poParecer, setPoParecer] = useState('')

  const [newPo, setNewPo] = useState({
    titulo: '',
    fornecedorId: '',
    fornecedorNome: '',
    itemDescricao: '',
    quantidade: 1,
    valorUnitario: 0,
    justificativa: '',
    previsaoEntrega: '',
  })

  // Modal de Detalhe de Ponto
  const [pontoDetailOpen, setPontoDetailOpen] = useState(false)
  const [pontoDetailType, setPontoDetailType] = useState<'no_horario' | 'atrasados' | 'faltaram'>(
    'no_horario',
  )

  // Atestados médicos
  const [medicalCerts, setMedicalCerts] = useState<MedicalCertificateModel[]>([])
  const [acknowledgingCertId, setAcknowledgingCertId] = useState<string | null>(null)

  // Bloco 2: Provisões de Férias e 13º
  const [hrProvisionHistory, setHrProvisionHistory] = useState<HrProvisionModel[]>([])
  const [savingSnapshot, setSavingSnapshot] = useState(false)

  // Seletor de Competência Dinâmica (Ano / Mês)
  const currentYear = new Date().getFullYear()
  const currentMonthNum = new Date().getMonth() + 1
  const [selectedAno, setSelectedAno] = useState<number>(currentYear)
  const [selectedMes, setSelectedMes] = useState<string>(String(currentMonthNum))

  const monthOptions = [
    { value: '1', label: 'Janeiro' },
    { value: '2', label: 'Fevereiro' },
    { value: '3', label: 'Março' },
    { value: '4', label: 'Abril' },
    { value: '5', label: 'Maio' },
    { value: '6', label: 'Junho' },
    { value: '7', label: 'Julho' },
    { value: '8', label: 'Agosto' },
    { value: '9', label: 'Setembro' },
    { value: '10', label: 'Outubro' },
    { value: '11', label: 'Novembro' },
    { value: '12', label: 'Dezembro' },
  ]

  const competenciaFormatada = `${selectedAno}-${String(selectedMes).padStart(2, '0')}`
  const selectedMonthName = monthOptions.find((m) => m.value === selectedMes)?.label || 'Mês'

  // Estados dos modais de drill-down administrativo
  const [adminDrilldownModal, setAdminDrilldownModal] = useState<
    | 'sancoes_pendentes'
    | 'sancoes_autorizadas'
    | 'sancoes_publicadas'
    | 'sancoes_aplicadas'
    | 'faturamento_emitido'
    | 'despesas_total'
    | 'despesas_recorrentes'
    | 'despesas_pontuais'
    | 'pedidos_compra'
    | 'nf_entrada'
    | 'faturas_recentes'
    | 'atestados_pendentes'
    | 'provisao_ferias_13'
    | null
  >(null)

  // Modal Departamento
  const [deptModalOpen, setDeptModalOpen] = useState(false)
  const [newDept, setNewDept] = useState({ nome: '', codigo: '', cor: '#8b5cf6' })

  // Configuração simples de alíquota estimada de imposto (Simples Nacional estimado padrão: 8.5%)
  const [aliquotaImposto, setAliquotaImposto] = useState<number>(8.5)

  const loadAll = async () => {
    try {
      setLoading(true)
      const todayStr = new Date().toISOString().split('T')[0]

      const [depts, emps, invs, exps, inbound, pos, supps, punches, certs] = await Promise.all([
        listDepartments(),
        pb.collection('employees').getFullList<EmployeeModel>({
          sort: 'nome',
          expand: 'departamento,user',
        }),
        pb.collection('invoices').getFullList<InvoiceModel>({
          sort: '-data_emissao',
          filter: 'status != "Cancelada"',
          expand: 'cliente',
        }),
        pb.collection('expenses').getFullList<ExpenseModel>({
          sort: '-data',
          expand: 'categoria,fornecedor',
        }),
        pb.collection('inbound_invoices').getFullList<InboundInvoiceModel>({
          sort: '-created',
        }),
        listPurchaseOrders(),
        pb.collection('suppliers').getFullList<SupplierModel>({
          sort: 'nome_fantasia',
        }),
        pb
          .collection('time_clock_entries')
          .getFullList<TimeClockEntryModel>({
            filter: `created >= "${todayStr} 00:00:00"`,
            expand: 'funcionario',
          })
          .catch(() => [] as TimeClockEntryModel[]),
        listAllMedicalCertificates().catch(() => [] as MedicalCertificateModel[]),
      ])

      setDepartments(depts)
      setEmployees(emps)
      setInvoices(invs)
      setExpenses(exps)
      setInboundNfes(inbound)
      setPurchaseOrders(pos)
      setSuppliers(supps)
      setTodayPunches(punches)
      setMedicalCerts(certs)

      // Carregar histórico de snapshots de provisões de RH
      try {
        const provs = await pb.collection('hr_provisions').getFullList<HrProvisionModel>({
          sort: '-mes_ano',
        })
        setHrProvisionHistory(provs)
      } catch (pErr) {
        console.warn('Coleção hr_provisions vazia ou ainda sem histórico:', pErr)
      }
    } catch (err) {
      console.error('Erro ao carregar Dashboard Administrativo:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
  }, [])

  // 0. Atestados médicos aguardando ciência da gestão
  const atestadosPendentesCiencia = useMemo(() => {
    return medicalCerts.filter((c) => !c.visto)
  }, [medicalCerts])

  const handleDarCienciaAtestado = async (certId: string) => {
    try {
      setAcknowledgingCertId(certId)
      const gestorNome = user?.name || user?.email || 'Gestão RD'
      await acknowledgeMedicalCertificate(certId, gestorNome)
      toast({
        title: 'Ciência registrada com sucesso',
        description: `Visto registrado por ${gestorNome}.`,
      })
      // Atualiza estado local
      setMedicalCerts((prev) =>
        prev.map((c) =>
          c.id === certId
            ? { ...c, visto: true, visto_por: gestorNome, visto_em: new Date().toISOString() }
            : c,
        ),
      )
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Falha ao registrar ciência'
      toast({
        title: 'Erro ao registrar ciência',
        description: msg,
        variant: 'destructive',
      })
    } finally {
      setAcknowledgingCertId(null)
    }
  }

  // Bloco 2: Cálculo on-the-fly da Provisão de Férias e 13º dos colaboradores ativos
  const provisaoCalculada: CompanyProvisionsSummary = useMemo(() => {
    return calculateCompanyProvisions(employees)
  }, [employees])

  const handleSalvarSnapshotProvisao = async () => {
    try {
      setSavingSnapshot(true)
      const gestor = {
        id: user?.id || '',
        nome: user?.name || user?.email || 'Gestor RH',
      }
      const saved = await saveHrProvisionSnapshot(provisaoCalculada, gestor)
      setHrProvisionHistory((prev) => {
        const exists = prev.some((p) => p.mes_ano === saved.mes_ano)
        return exists
          ? prev.map((p) => (p.mes_ano === saved.mes_ano ? saved : p))
          : [saved, ...prev]
      })
      toast({
        title: 'Snapshot de provisão gravado!',
        description: `Provisão de ${provisaoCalculada.mesAno} (Férias + 13º: ${formatCurrency(provisaoCalculada.totalGeral)}) registrada no histórico.`,
      })
    } catch (err: any) {
      console.error('Erro ao salvar snapshot de provisão:', err)
      toast({
        title: 'Erro ao registrar snapshot',
        description: err?.message || 'Falha ao salvar provisão mensal.',
        variant: 'destructive',
      })
    } finally {
      setSavingSnapshot(false)
    }
  }

  // 1. Programação de Férias por Departamento
  const feriasPorDepartamento = useMemo(() => {
    const today = new Date().toISOString().split('T')[0]
    const map = new Map<string, { deptNome: string; cor: string; programadas: any[] }>()

    departments.forEach((d) => {
      map.set(d.id, { deptNome: d.nome, cor: d.cor || '#8b5cf6', programadas: [] })
    })
    map.set('sem_dept', { deptNome: 'Geral / Sem Departamento', cor: '#64748b', programadas: [] })

    employees.forEach((emp) => {
      const deptId = (emp as any).departamento || 'sem_dept'
      const target = map.get(deptId) || map.get('sem_dept')!

      // Férias CLT agendadas ou em andamento (historico_ferias no schema)
      const feriasArr = (emp as any).historico_ferias || (emp as any).ferias_historico
      if (Array.isArray(feriasArr)) {
        feriasArr.forEach((f: any) => {
          if (f.data_fim >= today) {
            target.programadas.push({
              empNome: emp.nome,
              cargo: emp.cargo,
              inicio: f.data_inicio,
              fim: f.data_fim,
              dias: f.dias_gozo || f.dias,
              status: f.status || 'Agendadas',
            })
          }
        })
      }
    })

    return Array.from(map.values())
  }, [departments, employees])

  // 2. Faturamento x Impostos a Provisionar (Faturas emitidas na competência selecionada — sem duplicar filhas bipartidas)
  const provisaoImpostos = useMemo(() => {
    const faturasMes = invoices.filter((inv) => {
      // Se for filha desdobrada vinculada a fatura-mãe existente, desconsidera para não duplicar faturamento
      if (inv.fatura_pai && invoices.some((m) => m.id === inv.fatura_pai)) {
        return false
      }
      const isCur =
        inv.data_emissao?.startsWith(competenciaFormatada) ||
        inv.created?.startsWith(competenciaFormatada)
      return isCur && inv.status !== 'Cancelada'
    })
    const totalFaturamento = faturasMes.reduce((acc, inv) => acc + (Number(inv.valor) || 0), 0)
    const totalImpostoProvisionado = (totalFaturamento * aliquotaImposto) / 100

    return {
      totalFaturamento,
      totalImpostoProvisionado,
      qtdNotas: faturasMes.length,
      aliquota: aliquotaImposto,
    }
  }, [invoices, aliquotaImposto, competenciaFormatada])

  // 3. Painel de Ponto do Dia (No Horário, Atrasados, Faltaram)
  const resumoPontoDia = useMemo(() => {
    const ativos = employees.filter((e) => e.status !== 'Desligado' && e.status !== 'Inativo')
    const totalAtivos = ativos.length

    const marcados = new Set<string>()
    const noHorarioList: any[] = []
    const atrasadosList: any[] = []

    todayPunches.forEach((p) => {
      const empId = p.funcionario
      marcados.add(empId)
      const emp = employees.find((e) => e.id === empId || e.user === empId)

      // Hora local do registro
      const ts = p.timestamp_servidor || p.created || ''
      const hora = ts.includes('T') ? ts.split('T')[1].slice(0, 8) : ts.slice(11, 19)

      // Regra simples MTE 671: batida de entrada após as 08:15 considerada com atraso tolerância
      if (hora > '08:15:00') {
        atrasadosList.push({
          emp: emp?.nome || 'Funcionário',
          hora: hora || '08:30',
          cargo: emp?.cargo,
        })
      } else {
        noHorarioList.push({
          emp: emp?.nome || 'Funcionário',
          hora: hora || '08:00',
          cargo: emp?.cargo,
        })
      }
    })

    const faltaramList: any[] = []
    ativos.forEach((emp) => {
      if (!marcados.has(emp.id)) {
        faltaramList.push({ emp: emp.nome, cargo: emp.cargo })
      }
    })

    return {
      totalAtivos,
      noHorarioCount: noHorarioList.length,
      atrasadosCount: atrasadosList.length,
      faltaramCount: faltaramList.length,
      noHorarioList,
      atrasadosList,
      faltaramList,
    }
  }, [employees, todayPunches])

  // 4. Sanções Administrativas - Coleta geral e estados do workflow
  const todasSancoes = useMemo(() => {
    const list: Array<{
      empId: string
      empNome: string
      empCargo?: string
      sancao: SancaoAdministrativa
    }> = []

    employees.forEach((emp) => {
      if (Array.isArray(emp.sancoes)) {
        emp.sancoes.forEach((s) => {
          list.push({
            empId: emp.id,
            empNome: emp.nome,
            empCargo: emp.cargo,
            sancao: s,
          })
        })
      }
    })

    return list
  }, [employees])

  const sancoesPendentesAprovacao = todasSancoes.filter(
    (item) =>
      item.sancao.status_aprovacao === 'submetida' ||
      (!item.sancao.status_aprovacao && !item.sancao.registrado_em),
  )
  const sancoesAutorizadasAguardandoConversa = todasSancoes.filter(
    (item) => item.sancao.status_aprovacao === 'aprovada',
  )
  const sancoesPublicadasAguardandoCiencia = todasSancoes.filter(
    (item) => item.sancao.status_aprovacao === 'publicada',
  )
  const sancoesAplicadas = todasSancoes.filter(
    (item) => item.sancao.status_aprovacao === 'aplicada',
  )
  const sancoesReprovadas = todasSancoes.filter(
    (item) => item.sancao.status_aprovacao === 'reprovada',
  )

  // 5. Pedidos de Compra Pendentes de Aprovação
  const poAguardando = purchaseOrders.filter((po) => po.status === 'Aguardando Aprovação')

  // 6. Notas fiscais com entrada pendente de conferência
  const nfEntradaPendentes = useMemo(() => {
    return inboundNfes.filter((nf) => {
      const st =
        (nf as any).status_conferencia || (nf.status === 'Importada' ? 'pendente' : 'conferida')
      return st === 'pendente' || st === 'em_conferencia'
    })
  }, [inboundNfes])

  // 7. Notas emitidas no período
  const nfEmitidasRecentes = useMemo(() => {
    return invoices.slice(0, 8)
  }, [invoices])

  // 8. Gastos mensais (Pontuais e Recorrentes — excluindo materiais de projetos/OS, competência dinâmica)
  const custosMensais = useMemo(() => {
    // Exclui despesas explicitamente vinculadas a ordem de serviço / projeto de materiais
    const despesasAdm = expenses.filter((e) => {
      const isCur =
        e.data?.startsWith(competenciaFormatada) || e.created?.startsWith(competenciaFormatada)
      const hasOsVinculada = !!e.ordem_servico
      const isMaterial =
        (e.tipo || '').toLowerCase().includes('material') ||
        (e.categoria || '').toLowerCase().includes('material')
      return isCur && !hasOsVinculada && !isMaterial
    })

    let pontuais = 0
    let recorrentes = 0

    despesasAdm.forEach((e) => {
      const val = Number(e.valor) || 0
      if ((e as any).recorrente || e.tipo === 'Recorrente') {
        recorrentes += val
      } else {
        pontuais += val
      }
    })

    return {
      total: pontuais + recorrentes,
      pontuais,
      recorrentes,
      qtd: despesasAdm.length,
    }
  }, [expenses, competenciaFormatada])

  // Ações de Sanções
  const handleAvaliarSancao = async () => {
    if (!selectedSancaoInfo) return
    if (!motivoDecisao.trim()) {
      toast({
        title: 'Motivo obrigatório',
        description: 'Informe o parecer/motivo da aprovação ou reprovação.',
        variant: 'destructive',
      })
      return
    }

    try {
      await evaluateSancaoWorkflow({
        employeeId: selectedSancaoInfo.employeeId,
        sancaoId: selectedSancaoInfo.sancao.id,
        aprovado: decisaoAprovado,
        motivoDecisao,
        gestorUserId: user?.id || 'admin',
        gestorNome: user?.name || 'Gerência RD',
      })

      toast({
        title: decisaoAprovado ? 'Sanção Aprovada' : 'Sanção Reprovada',
        description: decisaoAprovado
          ? 'Notificação enviada ao supervisor: publicação permitida somente após conversa verbal com o colaborador.'
          : 'A sanção foi recusada e o supervisor foi notificado do motivo.',
      })

      setEvalModalOpen(false)
      loadAll()
    } catch (err: any) {
      toast({ title: 'Erro ao avaliar', description: err.message, variant: 'destructive' })
    }
  }

  const handlePublicarSancao = async () => {
    if (!selectedSancaoInfo) return
    if (!conversouPreviamente) {
      toast({
        title: 'Confirmação necessária',
        description:
          'Marque a confirmação de que já conversou verbalmente com o colaborador antes de publicar.',
        variant: 'destructive',
      })
      return
    }

    try {
      await publishSancaoWorkflow({
        employeeId: selectedSancaoInfo.employeeId,
        sancaoId: selectedSancaoInfo.sancao.id,
        publicadoPorNome: user?.name || 'Responsável',
        conversouPreviamente: true,
      })

      toast({
        title: 'Sanção Publicada com Sucesso!',
        description: 'O colaborador foi notificado para registrar a ciência obrigatória.',
      })
      setPublishModalOpen(false)
      loadAll()
    } catch (err: any) {
      toast({ title: 'Erro ao publicar', description: err.message, variant: 'destructive' })
    }
  }

  // Ações de Pedido de Compra
  const handleCriarPedidoCompra = async () => {
    if (!newPo.titulo || !newPo.itemDescricao || newPo.valorUnitario <= 0) {
      toast({
        title: 'Preencha os campos obrigatórios',
        description: 'Título, item e valor unitário são necessários.',
        variant: 'destructive',
      })
      return
    }

    try {
      const subtotal = newPo.quantidade * newPo.valorUnitario
      await createPurchaseOrder({
        titulo: newPo.titulo,
        solicitanteId: user?.id || 'admin',
        fornecedorId: newPo.fornecedorId || undefined,
        fornecedorNome: newPo.fornecedorNome,
        justificativa: newPo.justificativa,
        previsaoEntrega: newPo.previsaoEntrega,
        itens: [
          {
            descricao: newPo.itemDescricao,
            quantidade: newPo.quantidade,
            valor_unitario: newPo.valorUnitario,
            subtotal,
          },
        ],
      })

      toast({
        title: 'Pedido de Compra Criado',
        description: 'Solicitação enviada para a fila de aprovação.',
      })
      setPoModalOpen(false)
      loadAll()
    } catch (err: any) {
      toast({ title: 'Erro ao criar pedido', description: err.message, variant: 'destructive' })
    }
  }

  const handleAvaliarPedidoCompra = async () => {
    if (!selectedPo) return
    if (poDecisao === 'Reprovado' && !poParecer.trim()) {
      toast({
        title: 'Justificativa obrigatória',
        description: 'Para reprovar o pedido, o motivo deve ser preenchido.',
        variant: 'destructive',
      })
      return
    }

    try {
      await evaluatePurchaseOrder({
        orderId: selectedPo.id,
        decisao: poDecisao,
        gestorUserId: user?.id || 'admin',
        parecerTexto: poParecer,
      })

      toast({
        title: `Pedido ${poDecisao}!`,
        description: 'O solicitante foi notificado da resolução.',
      })
      setEvalPoModalOpen(false)
      loadAll()
    } catch (err: any) {
      toast({ title: 'Erro ao avaliar pedido', description: err.message, variant: 'destructive' })
    }
  }

  const handleCriarDepartamento = async () => {
    if (!newDept.nome.trim()) return
    try {
      await saveDepartment({
        nome: newDept.nome,
        codigo: newDept.codigo,
        cor: newDept.cor,
        ativo: true,
      })
      toast({ title: 'Departamento criado com sucesso' })
      setDeptModalOpen(false)
      setNewDept({ nome: '', codigo: '', cor: '#8b5cf6' })
      loadAll()
    } catch (err: any) {
      toast({ title: 'Erro ao criar', description: err.message, variant: 'destructive' })
    }
  }

  return (
    <div className="space-y-6">
      {/* Header Administrativo */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
        <div className="flex items-center gap-2">
          <span className="p-2 rounded-lg bg-purple-100 text-purple-800">
            <Building2 className="h-5 w-5" />
          </span>
          <div>
            <h2 className="text-xl font-bold text-slate-900">Dashboard Administrativo</h2>
            <p className="text-xs text-slate-500">
              Gestão de pessoal, sanções com aprovação gerencial, compras, provisão tributária e
              ponto diário.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Seletor de Competência (Mês / Ano) */}
          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg p-1 text-xs">
            <Calendar className="w-3.5 h-3.5 text-slate-500 ml-1" />
            <Select value={selectedMes} onValueChange={(val) => setSelectedMes(val)}>
              <SelectTrigger className="h-7 w-28 text-xs border-0 bg-transparent shadow-none focus:ring-0">
                <SelectValue placeholder="Mês" />
              </SelectTrigger>
              <SelectContent>
                {monthOptions.map((m) => (
                  <SelectItem key={m.value} value={m.value}>
                    {m.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={String(selectedAno)}
              onValueChange={(val) => setSelectedAno(Number(val))}
            >
              <SelectTrigger className="h-7 w-20 text-xs border-0 bg-transparent shadow-none focus:ring-0">
                <SelectValue placeholder="Ano" />
              </SelectTrigger>
              <SelectContent>
                {[currentYear - 2, currentYear - 1, currentYear, currentYear + 1].map((y) => (
                  <SelectItem key={y} value={String(y)}>
                    {y}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Button
            size="sm"
            variant="outline"
            className="text-xs h-9 border-slate-300 text-slate-700 hover:bg-slate-50"
            onClick={loadAll}
            title="Atualizar dados do painel"
          >
            <RefreshCw className="h-3.5 w-3.5 mr-1" /> Atualizar
          </Button>

          <Button
            size="sm"
            variant="outline"
            className="text-xs h-9 border-purple-300 text-purple-800 hover:bg-purple-50"
            onClick={() => setDeptModalOpen(true)}
          >
            <Building2 className="h-3.5 w-3.5 mr-1" /> Departamentos
          </Button>
          <Button
            size="sm"
            className="text-xs h-9 bg-purple-700 hover:bg-purple-800 text-white"
            onClick={() => setPoModalOpen(true)}
          >
            <ShoppingCart className="h-3.5 w-3.5 mr-1" /> Novo Pedido de Compra
          </Button>
        </div>
      </div>

      {/* Item 4: SANÇÕES A APLICAR — WORKFLOW COMPLETO DE APROVAÇÃO (Destaque Principal) */}
      <Card className="border-purple-200 bg-gradient-to-r from-purple-50/40 via-white to-indigo-50/40 shadow-sm">
        <CardHeader className="pb-3 flex flex-row items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-purple-600 text-white">
              <AlertOctagon className="h-5 w-5" />
            </div>
            <div>
              <CardTitle className="text-base font-bold text-slate-900">
                Workflow Disciplinar de Sanções Administrativas
              </CardTitle>
              <CardDescription className="text-xs text-slate-600">
                Ciclo obrigatório: Redigida por Coordenador/Supervisor &rarr; Aprovação Gerencial
                &rarr; Diálogo Verbal &rarr; Publicação &rarr; Ciência do Colaborador
              </CardDescription>
            </div>
          </div>
          <Link to="/dprh" className="text-xs font-semibold text-purple-800 hover:underline">
            Ir para DP / RH &rarr;
          </Link>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* Indicadores de Status - Todos Clicáveis com Drill-down */}
          {/* CARD DE PROVISIONAMENTO DE COMISSÕES DO MÊS CORRENTE COM CONTROLE DE STATUS FINANCEIRO (Item 1 e 2) */}
          <ProvisionamentoComissoesCard
            currentUser={user}
            isAdminOrGestor={isGerencia}
            employees={employees}
            users={employees.map((e) => e.expand?.user as any).filter(Boolean)}
            allowStatusActions={isGerencia}
            onRefresh={loadAll}
          />

          {/* PEÇA 2: CARD "DESPESAS APROVADAS" — quem fez, data, valor, quem
              aprovou, data da aprovação, reembolso (colunas exatas pedidas). */}
          <CardDespesasAprovadas />

          {/* CARDS DE DESTAQUE: 1) Atestados Médicos | 2) Provisão de Férias e 13º (Bloco 2) */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-2">
            {/* BLOCO 2: CARD CLICÁVEL COM DRILL-DOWN PROVISÃO DE FÉRIAS E 13º - DESTAQUE TOTAL (Mobile First) */}
            <div className="order-first md:order-last">
              <DashboardKpiCard
                className="border-purple-300 bg-gradient-to-br from-purple-50/70 via-white to-indigo-50/40 shadow-xs ring-1 ring-purple-200/60"
                title="Provisão de Férias e 13º (Ano Vigente)"
                value={
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="text-xl sm:text-2xl font-black text-purple-950">
                      {formatCurrency(provisaoCalculada.totalGeral)}
                    </span>
                    <Badge
                      variant="outline"
                      className="text-[10px] font-mono bg-purple-100 text-purple-900 border-purple-300 font-bold"
                    >
                      {provisaoCalculada.mesesDecorridos}/12 avos
                    </Badge>
                  </div>
                }
                subtitle={
                  provisaoCalculada.totalSemAdmissao > 0
                    ? `Férias: ${formatCurrency(provisaoCalculada.totalProvisaoFerias)} | 13º: ${formatCurrency(provisaoCalculada.totalProvisao13)} • ⚠️ ${provisaoCalculada.totalSemAdmissao} sem data admissão`
                    : `Férias: ${formatCurrency(provisaoCalculada.totalProvisaoFerias)} | 13º: ${formatCurrency(provisaoCalculada.totalProvisao13)} (${provisaoCalculada.totalComAdmissao} ativos)`
                }
                icon={<CalendarDays className="h-5 w-5 text-purple-700 shrink-0" />}
                onClick={() => setAdminDrilldownModal('provisao_ferias_13')}
                colorVariant="purple"
              />
              {provisaoCalculada.totalSemAdmissao > 0 && (
                <div className="mt-1 px-2.5 py-1 text-[11px] bg-amber-50 border border-amber-200 rounded-md text-amber-900 flex items-center justify-between">
                  <span>
                    ⚠️ {provisaoCalculada.totalSemAdmissao} colaborador(es) sem data de admissão —
                    preencha o cadastro
                  </span>
                  <Link
                    to="/colaboradores"
                    className="font-semibold text-amber-950 underline shrink-0 ml-2"
                  >
                    Corrigir
                  </Link>
                </div>
              )}
            </div>

            <DashboardKpiCard
              title="Atestados aguardando ciência"
              value={
                <div className="flex items-center gap-2">
                  <span>{atestadosPendentesCiencia.length}</span>
                  {atestadosPendentesCiencia.length > 0 && (
                    <Badge variant="destructive" className="text-xs px-2 py-0.5 animate-pulse">
                      Ação Requerida
                    </Badge>
                  )}
                </div>
              }
              subtitle={
                atestadosPendentesCiencia.length > 0
                  ? `${atestadosPendentesCiencia.length} documento(s) anexado(s) por colaboradores aguardam visto`
                  : 'Todos os atestados médicos foram vistos pela gestão'
              }
              icon={<FileText className="h-5 w-5 text-rose-600" />}
              onClick={() => setAdminDrilldownModal('atestados_pendentes')}
              colorVariant={atestadosPendentesCiencia.length > 0 ? 'rose' : 'emerald'}
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <DashboardKpiCard
              title="1. Pendentes Avaliação"
              value={sancoesPendentesAprovacao.length}
              subtitle="Aguardando Gerente/Diretor"
              icon={<AlertTriangle className="h-4 w-4 text-amber-600" />}
              onClick={() => setAdminDrilldownModal('sancoes_pendentes')}
              colorVariant="amber"
            />

            <DashboardKpiCard
              title="2. Autorizadas (Conversar)"
              value={sancoesAutorizadasAguardandoConversa.length}
              subtitle="Aguardando diálogo verbal"
              icon={<MessageSquare className="h-4 w-4 text-blue-600" />}
              onClick={() => setAdminDrilldownModal('sancoes_autorizadas')}
              colorVariant="blue"
            />

            <DashboardKpiCard
              title="3. Publicadas (Ciência)"
              value={sancoesPublicadasAguardandoCiencia.length}
              subtitle="Aguardando assinatura"
              icon={<Send className="h-4 w-4 text-indigo-600" />}
              onClick={() => setAdminDrilldownModal('sancoes_publicadas')}
            />

            <DashboardKpiCard
              title="4. Aplicadas & Concluídas"
              value={sancoesAplicadas.length}
              subtitle="Com ciência assinada"
              icon={<CheckCircle className="h-4 w-4 text-emerald-600" />}
              onClick={() => setAdminDrilldownModal('sancoes_aplicadas')}
              colorVariant="emerald"
            />
          </div>

          {/* Tabela de Ações Imediatas (Pendentes de Aprovação pelo Gerente) */}
          {sancoesPendentesAprovacao.length > 0 && (
            <div className="border border-amber-200 rounded-lg bg-white overflow-hidden">
              <div className="bg-amber-100/60 px-4 py-2 text-xs font-bold text-amber-900 flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 text-amber-700" />
                Sanções Submetidas Aguardando Decisão da Gerência (
                {sancoesPendentesAprovacao.length})
              </div>
              <div className="divide-y divide-slate-100 text-xs">
                {sancoesPendentesAprovacao.map((item) => (
                  <div
                    key={item.sancao.id}
                    className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-amber-50/20"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900">{item.empNome}</span>
                        <Badge
                          variant="outline"
                          className="text-[10px] bg-amber-50 border-amber-300 text-amber-800"
                        >
                          {item.sancao.tipo}
                        </Badge>
                        <span className="text-slate-400">
                          • Data: {formatDate(item.sancao.data)}
                        </span>
                      </div>
                      <p className="text-slate-600 mt-1 line-clamp-2">
                        <span className="font-semibold text-slate-700">Motivo:</span>{' '}
                        {item.sancao.motivo}
                      </p>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        Submetida por: {item.sancao.submetido_por_nome || 'Supervisor'}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {isGerencia ? (
                        <>
                          <Button
                            size="sm"
                            className="h-7 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                            onClick={() => {
                              setSelectedSancaoInfo({
                                employeeId: item.empId,
                                employeeName: item.empNome,
                                sancao: item.sancao,
                              })
                              setDecisaoAprovado(true)
                              setMotivoDecisao('')
                              setEvalModalOpen(true)
                            }}
                          >
                            <CheckCircle className="h-3.5 w-3.5 mr-1" /> Aprovar
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs border-rose-300 text-rose-700 hover:bg-rose-50"
                            onClick={() => {
                              setSelectedSancaoInfo({
                                employeeId: item.empId,
                                employeeName: item.empNome,
                                sancao: item.sancao,
                              })
                              setDecisaoAprovado(false)
                              setMotivoDecisao('')
                              setEvalModalOpen(true)
                            }}
                          >
                            <XCircle className="h-3.5 w-3.5 mr-1" /> Reprovar
                          </Button>
                        </>
                      ) : (
                        <span className="text-[11px] text-amber-700 font-medium italic">
                          Aguardando parecer do Gerente
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Tabela de Sanções Autorizadas Aguardando Conversa e Publicação */}
          {sancoesAutorizadasAguardandoConversa.length > 0 && (
            <div className="border border-blue-200 rounded-lg bg-white overflow-hidden">
              <div className="bg-blue-100/60 px-4 py-2 text-xs font-bold text-blue-900 flex items-center gap-1.5">
                <MessageSquare className="h-4 w-4 text-blue-700" />
                Sanções Autorizadas — Fale com o colaborador antes de publicar (
                {sancoesAutorizadasAguardandoConversa.length})
              </div>
              <div className="divide-y divide-slate-100 text-xs">
                {sancoesAutorizadasAguardandoConversa.map((item) => (
                  <div
                    key={item.sancao.id}
                    className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-blue-50/20"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900">{item.empNome}</span>
                        <Badge
                          variant="outline"
                          className="text-[10px] bg-blue-50 border-blue-300 text-blue-800"
                        >
                          {item.sancao.tipo}
                        </Badge>
                      </div>
                      <p className="text-slate-600 mt-1">
                        <span className="font-semibold text-slate-700">Parecer Gerência:</span>{' '}
                        {item.sancao.motivo_aprovacao_reprovacao || 'Aprovada'}
                      </p>
                      <p className="text-[11px] text-amber-700 font-medium mt-0.5">
                        ⚠️ Regra RD: É obrigatório conversar verbalmente antes de liberar o
                        documento no sistema.
                      </p>
                    </div>

                    <Button
                      size="sm"
                      className="h-7 text-xs bg-blue-700 hover:bg-blue-800 text-white shrink-0"
                      onClick={() => {
                        setSelectedSancaoInfo({
                          employeeId: item.empId,
                          employeeName: item.empNome,
                          sancao: item.sancao,
                        })
                        setConversouPreviamente(false)
                        setPublishModalOpen(true)
                      }}
                    >
                      <Send className="h-3.5 w-3.5 mr-1" /> Publicar Sanção
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Grid: 1. Férias por Departamento & 3. Painel de Ponto do Dia */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. Programação de Férias por Departamento */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 flex flex-row items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-lg bg-indigo-100 text-indigo-700">
                <CalendarDays className="h-4 w-4" />
              </div>
              <div>
                <CardTitle className="text-base font-bold text-slate-900">
                  Programação de Férias por Departamento
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Controle de escalas CLT programadas por área
                </CardDescription>
              </div>
            </div>
            <Link to="/dprh" className="text-xs font-semibold text-purple-700 hover:underline">
              Gestão de Férias &rarr;
            </Link>
          </CardHeader>
          <CardContent className="space-y-4">
            {feriasPorDepartamento.map((dept) => (
              <div
                key={dept.deptNome}
                className="p-3 bg-slate-50 rounded-lg border border-slate-200"
              >
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: dept.cor }}
                    />
                    <span className="font-bold text-xs text-slate-900">{dept.deptNome}</span>
                  </div>
                  <Badge variant="outline" className="text-[10px]">
                    {dept.programadas.length} programada(s)
                  </Badge>
                </div>

                {dept.programadas.length > 0 ? (
                  <div className="space-y-1.5 mt-2">
                    {dept.programadas.map((f: any, idx: number) => (
                      <div
                        key={idx}
                        className="flex items-center justify-between text-xs bg-white p-2 rounded border border-slate-100"
                      >
                        <div>
                          <span className="font-semibold text-slate-800">{f.empNome}</span>
                          <span className="text-[10px] text-slate-400 ml-1">
                            ({f.cargo || 'Geral'})
                          </span>
                        </div>
                        <div className="text-right text-slate-600 font-mono text-[11px]">
                          {formatDate(f.inicio)} a {formatDate(f.fim)} ({f.dias}d)
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-400 italic">
                    Nenhuma férias programada no período.
                  </p>
                )}
              </div>
            ))}
          </CardContent>
        </Card>

        {/* 3. Painel de Ponto do Dia (MTE 671) */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 flex flex-row items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-lg bg-teal-100 text-teal-800">
                <Clock className="h-4 w-4" />
              </div>
              <div>
                <CardTitle className="text-base font-bold text-slate-900">
                  Painel de Ponto do Dia
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Apontamentos e escala diária (MTE 671) — clique no quadro para detalhar
                </CardDescription>
              </div>
            </div>
            <Link
              to="/ponto-jornada"
              className="text-xs font-semibold text-teal-700 hover:underline"
            >
              Espelho Ponto &rarr;
            </Link>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
              {/* No horário */}
              <div
                onClick={() => {
                  setPontoDetailType('no_horario')
                  setPontoDetailOpen(true)
                }}
                className="p-3 bg-emerald-50 rounded-lg border border-emerald-200 cursor-pointer hover:bg-emerald-100/50 transition-all text-center"
              >
                <span className="text-[10px] font-bold text-emerald-800 uppercase">No Horário</span>
                <p className="text-2xl font-bold text-emerald-700 mt-0.5">
                  {resumoPontoDia.noHorarioCount}
                </p>
                <p className="text-[10px] text-emerald-600 mt-0.5">Clique para ver lista</p>
              </div>

              {/* Atrasados */}
              <div
                onClick={() => {
                  setPontoDetailType('atrasados')
                  setPontoDetailOpen(true)
                }}
                className="p-3 bg-amber-50 rounded-lg border border-amber-200 cursor-pointer hover:bg-amber-100/50 transition-all text-center"
              >
                <span className="text-[10px] font-bold text-amber-800 uppercase">Atrasaram</span>
                <p className="text-2xl font-bold text-amber-700 mt-0.5">
                  {resumoPontoDia.atrasadosCount}
                </p>
                <p className="text-[10px] text-amber-600 mt-0.5">Clique para ver lista</p>
              </div>

              {/* Faltaram */}
              <div
                onClick={() => {
                  setPontoDetailType('faltaram')
                  setPontoDetailOpen(true)
                }}
                className="p-3 bg-rose-50 rounded-lg border border-rose-200 cursor-pointer hover:bg-rose-100/50 transition-all text-center"
              >
                <span className="text-[10px] font-bold text-rose-800 uppercase">
                  Sem Batida / Falta
                </span>
                <p className="text-2xl font-bold text-rose-700 mt-0.5">
                  {resumoPontoDia.faltaramCount}
                </p>
                <p className="text-[10px] text-rose-600 mt-0.5">Clique para ver lista</p>
              </div>
            </div>

            <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 text-xs flex justify-between items-center">
              <span className="text-slate-600">Total de funcionários ativos em escala:</span>
              <span className="font-bold text-slate-900">
                {resumoPontoDia.totalAtivos} colaboradores
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Grid: 2. Faturamento x Impostos Provisionados & 8. Custos / Gastos Mensais */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 2. Faturamento x Impostos a Provisionar */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 flex flex-row items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-lg bg-teal-100 text-teal-800">
                <Receipt className="h-4 w-4" />
              </div>
              <div>
                <CardTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
                  Faturamento × Provisão de Impostos
                  <Link
                    to="/contabilidade"
                    className="text-xs font-medium text-teal-700 hover:text-teal-900 underline flex items-center gap-1"
                  >
                    <span>Contabilidade & RBT12 &rarr;</span>
                  </Link>
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Estimativa tributária sobre faturas emitidas no mês atual
                  <span className="ml-1 text-teal-700 font-medium">
                    (regra a ser criada/refinada)
                  </span>
                </CardDescription>
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <Label className="text-[10px] text-slate-500">Alíquota:</Label>
              <Input
                type="number"
                step="0.1"
                className="h-7 w-16 text-xs text-right font-mono"
                value={aliquotaImposto}
                onChange={(e) => setAliquotaImposto(Number(e.target.value) || 0)}
              />
              <span className="text-xs text-slate-500">%</span>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <DashboardKpiCard
                title="Faturamento Emitido"
                value={formatCurrency(provisaoImpostos.totalFaturamento)}
                subtitle={`${provisaoImpostos.qtdNotas} fatura(s) emitida(s)`}
                icon={<Receipt className="h-4 w-4 text-slate-600" />}
                onClick={() => setAdminDrilldownModal('faturamento_emitido')}
              />

              <DashboardKpiCard
                title="Provisão Estimada Impostos"
                value={
                  <span className="text-amber-800">
                    {formatCurrency(provisaoImpostos.totalImpostoProvisionado)}
                  </span>
                }
                subtitle={`Simples Nacional (${aliquotaImposto}%)`}
                icon={<Receipt className="h-4 w-4 text-amber-600" />}
                onClick={() => setAdminDrilldownModal('faturamento_emitido')}
                colorVariant="amber"
              />
            </div>

            <div className="p-2.5 bg-slate-50 rounded text-[11px] text-slate-600 border border-slate-200 flex items-center justify-between">
              <span>Resultado líquido estimado após tributação:</span>
              <span className="font-bold text-emerald-700 font-mono">
                {formatCurrency(
                  provisaoImpostos.totalFaturamento - provisaoImpostos.totalImpostoProvisionado,
                )}
              </span>
            </div>
          </CardContent>
        </Card>

        {/* 8. Painel de Custos / Gastos Mensais */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 flex flex-row items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-lg bg-rose-100 text-rose-700">
                <PieChart className="h-4 w-4" />
              </div>
              <div>
                <CardTitle className="text-base font-bold text-slate-900">
                  Custos & Gastos Administrativos ({selectedMonthName}/{selectedAno})
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Pontuais e Recorrentes (excluídos materiais vinculados a projetos/OS)
                </CardDescription>
              </div>
            </div>
            <Link
              to="/financeiro/despesas"
              className="text-xs font-semibold text-rose-700 hover:underline"
            >
              Ver Despesas &rarr;
            </Link>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-3 gap-3">
              <DashboardKpiCard
                title="Total Despesas"
                value={formatCurrency(custosMensais.total)}
                subtitle={`${custosMensais.qtd} lançamento(s)`}
                icon={<PieChart className="h-4 w-4 text-slate-600" />}
                onClick={() => setAdminDrilldownModal('despesas_total')}
              />

              <DashboardKpiCard
                title="Recorrentes"
                value={
                  <span className="text-blue-800">{formatCurrency(custosMensais.recorrentes)}</span>
                }
                subtitle="Aluguel, licenças, etc."
                icon={<PieChart className="h-4 w-4 text-blue-600" />}
                onClick={() => setAdminDrilldownModal('despesas_recorrentes')}
                colorVariant="blue"
              />

              <DashboardKpiCard
                title="Pontuais"
                value={
                  <span className="text-amber-800">{formatCurrency(custosMensais.pontuais)}</span>
                }
                subtitle="Despesas esporádicas"
                icon={<PieChart className="h-4 w-4 text-amber-600" />}
                onClick={() => setAdminDrilldownModal('despesas_pontuais')}
                colorVariant="amber"
              />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Grid: 5. Aprovação de Pedidos de Compra & 6. Notas de Entrada Pendentes de Conferência */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 5. Aprovação de Pedidos de Compra */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 flex flex-row items-center justify-between">
            <button
              type="button"
              onClick={() => setAdminDrilldownModal('pedidos_compra')}
              className="flex items-center gap-2 text-left hover:opacity-80 transition-opacity cursor-pointer group"
            >
              <div className="p-2 rounded-lg bg-orange-100 text-orange-700 group-hover:bg-orange-200 transition-colors">
                <ShoppingCart className="h-4 w-4" />
              </div>
              <div>
                <CardTitle className="text-base font-bold text-slate-900 group-hover:text-orange-950 flex items-center gap-1">
                  Pedidos de Compra ({purchaseOrders.length})
                  <ChevronRight className="h-4 w-4 text-slate-400 group-hover:text-orange-700" />
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Fluxo gerencial de compras (toque para detalhar todos)
                </CardDescription>
              </div>
            </button>
            <Button
              size="sm"
              variant="outline"
              className="text-xs h-7 border-orange-300 text-orange-800 hover:bg-orange-50"
              onClick={() => setPoModalOpen(true)}
            >
              <Plus className="h-3 w-3 mr-1" /> Solicitar
            </Button>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto max-h-[300px]">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500 font-semibold border-y border-slate-200 sticky top-0">
                  <tr>
                    <th className="px-4 py-2.5">Número / Título</th>
                    <th className="px-4 py-2.5 text-right">Valor</th>
                    <th className="px-4 py-2.5 text-center">Status</th>
                    <th className="px-4 py-2.5 text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {purchaseOrders.map((po) => (
                    <tr key={po.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-4 py-3">
                        <div className="font-semibold text-slate-900">{po.numero}</div>
                        <div className="text-[11px] text-slate-500 truncate max-w-[180px]">
                          {po.titulo}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-slate-800">
                        {formatCurrency(po.valor_total)}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <Badge
                          variant="outline"
                          className={`text-[10px] ${
                            po.status === 'Aprovado'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                              : po.status === 'Aprovado com Ressalva'
                                ? 'bg-amber-50 text-amber-800 border-amber-300'
                                : po.status === 'Reprovado'
                                  ? 'bg-rose-50 text-rose-800 border-rose-300'
                                  : 'bg-blue-50 text-blue-800 border-blue-300'
                          }`}
                        >
                          {po.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {po.status === 'Aguardando Aprovação' && isGerencia ? (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs border-purple-300 text-purple-800 hover:bg-purple-50"
                            onClick={() => {
                              setSelectedPo(po)
                              setPoDecisao('Aprovado')
                              setPoParecer('')
                              setEvalPoModalOpen(true)
                            }}
                          >
                            Avaliar
                          </Button>
                        ) : (
                          <span className="text-[11px] text-slate-400">
                            {po.status === 'Aguardando Aprovação' ? 'Pendente' : 'Concluído'}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {purchaseOrders.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-slate-400">
                        Nenhum pedido de compra registrado.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        {/* 6. Notas de Entrada Pendentes de Conferência */}
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-3 flex flex-row items-center justify-between">
            <button
              type="button"
              onClick={() => setAdminDrilldownModal('nf_entrada')}
              className="flex items-center gap-2 text-left hover:opacity-80 transition-opacity cursor-pointer group"
            >
              <div className="p-2 rounded-lg bg-sky-100 text-sky-800 group-hover:bg-sky-200 transition-colors">
                <FileCheck className="h-4 w-4" />
              </div>
              <div>
                <CardTitle className="text-base font-bold text-slate-900 group-hover:text-sky-950 flex items-center gap-1">
                  Notas Fiscais de Entrada Pendentes ({nfEntradaPendentes.length})
                  <ChevronRight className="h-4 w-4 text-slate-400 group-hover:text-sky-700" />
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Notas aguardando conferência de estoque (toque para detalhar)
                </CardDescription>
              </div>
            </button>
            <Link
              to="/financeiro/notas-entrada"
              className="text-xs font-semibold text-sky-700 hover:underline"
            >
              Ir para Conferência &rarr;
            </Link>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto max-h-[300px]">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-50 text-slate-500 font-semibold border-y border-slate-200 sticky top-0">
                  <tr>
                    <th className="px-4 py-2.5">NF / Série</th>
                    <th className="px-4 py-2.5">Emitente</th>
                    <th className="px-4 py-2.5 text-right">Valor</th>
                    <th className="px-4 py-2.5 text-center">Conferência</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {nfEntradaPendentes.map((nf) => (
                    <tr key={nf.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-4 py-3 font-semibold text-slate-900">
                        {nf.numero || 'S/N'} {nf.serie ? `(Série ${nf.serie})` : ''}
                      </td>
                      <td className="px-4 py-3 text-slate-700 truncate max-w-[140px]">
                        {nf.emitente_nome || '—'}
                      </td>
                      <td className="px-4 py-3 text-right font-bold text-slate-800">
                        {formatCurrency(nf.valor_total || 0)}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <Badge
                          variant="outline"
                          className="text-[10px] bg-amber-50 text-amber-800 border-amber-300"
                        >
                          Pendente
                        </Badge>
                      </td>
                    </tr>
                  ))}
                  {nfEntradaPendentes.length === 0 && (
                    <tr>
                      <td colSpan={4} className="py-6 text-center text-slate-400">
                        Nenhuma nota com conferência pendente.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 7. Notas Fiscais Emitidas Recentes */}
      <Card className="border-slate-200 shadow-sm">
        <CardHeader className="pb-3 flex flex-row items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-emerald-100 text-emerald-800">
              <Receipt className="h-4 w-4" />
            </div>
            <div>
              <CardTitle className="text-base font-bold text-slate-900">
                Faturas e Notas Emitidas no Período
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                Últimos documentos fiscais e de cobrança emitidos contra tomadores
              </CardDescription>
            </div>
          </div>
          <Link
            to="/financeiro/faturas"
            className="text-xs font-semibold text-teal-700 hover:underline"
          >
            Todas as Faturas &rarr;
          </Link>
        </CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 font-semibold border-y border-slate-200">
                <tr>
                  <th className="px-4 py-2.5">Número</th>
                  <th className="px-4 py-2.5">Cliente</th>
                  <th className="px-4 py-2.5">Emissão</th>
                  <th className="px-4 py-2.5 text-right">Valor</th>
                  <th className="px-4 py-2.5 text-center">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {nfEmitidasRecentes.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-4 py-3 font-semibold text-slate-900">{inv.numero}</td>
                    <td className="px-4 py-3 text-slate-700 truncate max-w-[200px]">
                      {inv.expand?.cliente?.nome || '—'}
                    </td>
                    <td className="px-4 py-3 text-slate-500">
                      {inv.data_emissao ? formatDate(inv.data_emissao) : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-bold text-slate-900">
                      {formatCurrency(inv.valor || 0)}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <Badge variant="outline" className="text-[10px]">
                        {inv.status}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Modal: Avaliação de Sanção pela Gerência */}
      <Dialog open={evalModalOpen} onOpenChange={setEvalModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              {decisaoAprovado ? 'Aprovar Sanção Disciplinar' : 'Reprovar Sanção Disciplinar'}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Colaborador: <span className="font-semibold">{selectedSancaoInfo?.employeeName}</span>{' '}
              ({selectedSancaoInfo?.sancao.tipo})
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div className="p-3 bg-slate-50 rounded border border-slate-200">
              <span className="font-semibold text-slate-700">Motivo alegado:</span>
              <p className="text-slate-600 mt-1">{selectedSancaoInfo?.sancao.motivo}</p>
            </div>

            <div>
              <Label className="text-xs font-semibold">
                Motivo / Justificativa da Decisão Gerencial (Obrigatório)
              </Label>
              <Textarea
                className="text-xs mt-1 min-h-[80px]"
                placeholder={
                  decisaoAprovado
                    ? 'Ex: Medida condizente com a gravidade do ocorrido. Autorizado proceder.'
                    : 'Ex: Fato não comprovado documentalmente ou proporcionalidade inadequada.'
                }
                value={motivoDecisao}
                onChange={(e) => setMotivoDecisao(e.target.value)}
              />
            </div>

            {decisaoAprovado && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded text-amber-900 text-[11px]">
                ⚠️ <strong>Aviso Importante:</strong> Ao aprovar, o supervisor receberá notificação
                de liberação contendo o aviso expresso de que <u>SÓ PODERÁ PUBLICAR</u> a sanção
                após conversar pessoalmente com o colaborador.
              </div>
            )}
          </div>

          <DialogFooter>
            <Button
              size="sm"
              variant="outline"
              className="text-xs"
              onClick={() => setEvalModalOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              className={`text-xs text-white ${
                decisaoAprovado
                  ? 'bg-emerald-700 hover:bg-emerald-800'
                  : 'bg-rose-700 hover:bg-rose-800'
              }`}
              onClick={handleAvaliarSancao}
            >
              Confirmar Decisão
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal: Publicação de Sanção após Conversa */}
      <Dialog open={publishModalOpen} onOpenChange={setPublishModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Publicar Sanção para o Colaborador
            </DialogTitle>
            <DialogDescription className="text-xs">
              {selectedSancaoInfo?.employeeName} — {selectedSancaoInfo?.sancao.tipo}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            <div className="p-3 bg-amber-50 border border-amber-200 rounded text-amber-950 text-xs leading-relaxed">
              <strong>PROTOCOLO DE RECURSOS HUMANOS:</strong>
              <br />
              Antes de disponibilizar o documento no sistema para assinatura, você deve ter
              conversado verbalmente com o colaborador, explicando o motivo da advertência/suspensão
              e ouvindo sua manifestação.
            </div>

            <label className="flex items-start gap-2 p-3 bg-slate-50 border border-slate-200 rounded cursor-pointer">
              <input
                type="checkbox"
                className="mt-0.5 rounded border-slate-300 text-purple-600 focus:ring-purple-500"
                checked={conversouPreviamente}
                onChange={(e) => setConversouPreviamente(e.target.checked)}
              />
              <span className="text-slate-800 font-medium leading-tight">
                Declaro que conversei pessoalmente/verbalmente com o colaborador sobre esta sanção
                antes de publicá-la no sistema.
              </span>
            </label>
          </div>

          <DialogFooter>
            <Button
              size="sm"
              variant="outline"
              className="text-xs"
              onClick={() => setPublishModalOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              className="bg-purple-700 hover:bg-purple-800 text-white text-xs"
              disabled={!conversouPreviamente}
              onClick={handlePublicarSancao}
            >
              Publicar Sanção
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal: Avaliação de Pedido de Compra */}
      <Dialog open={evalPoModalOpen} onOpenChange={setEvalPoModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Avaliação de Pedido de Compra: {selectedPo?.numero}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Valor Total: {formatCurrency(selectedPo?.valor_total || 0)}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div>
              <Label className="text-xs font-semibold">Decisão Gerencial</Label>
              <Select value={poDecisao} onValueChange={(val: any) => setPoDecisao(val)}>
                <SelectTrigger className="h-8 text-xs mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Aprovado">Aprovar Pedido</SelectItem>
                  <SelectItem value="Aprovado com Ressalva">Aprovar com Ressalva</SelectItem>
                  <SelectItem value="Reprovado">Reprovar Pedido</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-xs font-semibold">
                Parecer / Justificativa {poDecisao === 'Reprovado' ? '(Obrigatório)' : '(Opcional)'}
              </Label>
              <Textarea
                className="text-xs mt-1 min-h-[80px]"
                placeholder="Insira as observações ou a justificativa da recusa..."
                value={poParecer}
                onChange={(e) => setPoParecer(e.target.value)}
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              size="sm"
              variant="outline"
              className="text-xs"
              onClick={() => setEvalPoModalOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              className="bg-purple-700 hover:bg-purple-800 text-white text-xs"
              onClick={handleAvaliarPedidoCompra}
            >
              Confirmar Decisão
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal: Novo Pedido de Compra */}
      <Dialog open={poModalOpen} onOpenChange={setPoModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Solicitar Pedido de Compra
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div>
              <Label className="text-xs">Título / Descrição Resumida</Label>
              <Input
                className="h-8 text-xs mt-1"
                placeholder="Ex: Cabos UTP e conectores para manutenção"
                value={newPo.titulo}
                onChange={(e) => setNewPo({ ...newPo, titulo: e.target.value })}
              />
            </div>

            <div>
              <Label className="text-xs">Fornecedor Sugerido</Label>
              <Select
                value={newPo.fornecedorId || 'outro'}
                onValueChange={(val) => {
                  if (val === 'outro') {
                    setNewPo({ ...newPo, fornecedorId: '', fornecedorNome: '' })
                  } else {
                    const s = suppliers.find((x) => x.id === val)
                    setNewPo({
                      ...newPo,
                      fornecedorId: val,
                      fornecedorNome: s?.nome_fantasia || s?.razao_social || '',
                    })
                  }
                }}
              >
                <SelectTrigger className="h-8 text-xs mt-1">
                  <SelectValue placeholder="Selecione o fornecedor" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="outro">Outro / A Definir</SelectItem>
                  {suppliers.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.nome_fantasia || s.razao_social}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-xs">Item / Descrição</Label>
              <Input
                className="h-8 text-xs mt-1"
                placeholder="Ex: Caixa Cabo de Rede Cat5e 305m"
                value={newPo.itemDescricao}
                onChange={(e) => setNewPo({ ...newPo, itemDescricao: e.target.value })}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs">Quantidade</Label>
                <Input
                  type="number"
                  min={1}
                  className="h-8 text-xs mt-1"
                  value={newPo.quantidade}
                  onChange={(e) => setNewPo({ ...newPo, quantidade: Number(e.target.value) || 1 })}
                />
              </div>
              <div>
                <Label className="text-xs">Valor Unitário Estimado (R$)</Label>
                <Input
                  type="number"
                  step="0.01"
                  className="h-8 text-xs mt-1"
                  value={newPo.valorUnitario}
                  onChange={(e) =>
                    setNewPo({ ...newPo, valorUnitario: Number(e.target.value) || 0 })
                  }
                />
              </div>
            </div>

            <div className="p-2 bg-slate-50 rounded border border-slate-200 flex justify-between items-center">
              <span className="font-semibold text-slate-700">Total Solicitado:</span>
              <span className="font-bold text-slate-900 font-mono">
                {formatCurrency(newPo.quantidade * newPo.valorUnitario)}
              </span>
            </div>

            <div>
              <Label className="text-xs">Justificativa da Solicitação</Label>
              <Textarea
                className="text-xs mt-1 min-h-[60px]"
                placeholder="Por que este material é necessário?"
                value={newPo.justificativa}
                onChange={(e) => setNewPo({ ...newPo, justificativa: e.target.value })}
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              size="sm"
              variant="outline"
              className="text-xs"
              onClick={() => setPoModalOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              className="bg-purple-700 hover:bg-purple-800 text-white text-xs"
              onClick={handleCriarPedidoCompra}
            >
              Submeter Pedido
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal: Detalhe de Ponto */}
      <Dialog open={pontoDetailOpen} onOpenChange={setPontoDetailOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              {pontoDetailType === 'no_horario'
                ? 'Funcionários com Ponto no Horário'
                : pontoDetailType === 'atrasados'
                  ? 'Funcionários com Atraso'
                  : 'Funcionários sem Apontamento / Faltosos'}
            </DialogTitle>
          </DialogHeader>

          <div className="max-h-[350px] overflow-y-auto divide-y divide-slate-100 text-xs">
            {pontoDetailType === 'no_horario' &&
              resumoPontoDia.noHorarioList.map((it, idx) => (
                <div key={idx} className="py-2.5 flex justify-between items-center">
                  <div>
                    <span className="font-semibold text-slate-900">{it.emp}</span>
                    <span className="text-[10px] text-slate-400 ml-1">({it.cargo || 'Geral'})</span>
                  </div>
                  <Badge
                    variant="outline"
                    className="bg-emerald-50 text-emerald-800 border-emerald-300 font-mono text-[10px]"
                  >
                    {it.hora}
                  </Badge>
                </div>
              ))}

            {pontoDetailType === 'atrasados' &&
              resumoPontoDia.atrasadosList.map((it, idx) => (
                <div key={idx} className="py-2.5 flex justify-between items-center">
                  <div>
                    <span className="font-semibold text-slate-900">{it.emp}</span>
                    <span className="text-[10px] text-slate-400 ml-1">({it.cargo || 'Geral'})</span>
                  </div>
                  <Badge
                    variant="outline"
                    className="bg-amber-50 text-amber-800 border-amber-300 font-mono text-[10px]"
                  >
                    {it.hora} (Atraso)
                  </Badge>
                </div>
              ))}

            {pontoDetailType === 'faltaram' &&
              resumoPontoDia.faltaramList.map((it, idx) => (
                <div key={idx} className="py-2.5 flex justify-between items-center">
                  <div>
                    <span className="font-semibold text-slate-900">{it.emp}</span>
                    <span className="text-[10px] text-slate-400 ml-1">({it.cargo || 'Geral'})</span>
                  </div>
                  <Badge
                    variant="outline"
                    className="bg-rose-50 text-rose-800 border-rose-300 text-[10px]"
                  >
                    Sem batida hoje
                  </Badge>
                </div>
              ))}
          </div>

          <DialogFooter>
            <Button
              size="sm"
              variant="outline"
              className="text-xs"
              onClick={() => setPontoDetailOpen(false)}
            >
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal: Novo Departamento */}
      <Dialog open={deptModalOpen} onOpenChange={setDeptModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Cadastrar Departamento
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-2 text-xs">
            <div>
              <Label className="text-xs">Nome do Departamento</Label>
              <Input
                className="h-8 text-xs mt-1"
                placeholder="Ex: Suporte Técnico e Redes"
                value={newDept.nome}
                onChange={(e) => setNewDept({ ...newDept, nome: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs">Código (Sigla)</Label>
                <Input
                  className="h-8 text-xs mt-1 uppercase font-mono"
                  placeholder="Ex: SUP"
                  value={newDept.codigo}
                  onChange={(e) => setNewDept({ ...newDept, codigo: e.target.value })}
                />
              </div>
              <div>
                <Label className="text-xs">Cor Indicativa</Label>
                <Input
                  type="color"
                  className="h-8 w-full p-1 mt-1 cursor-pointer"
                  value={newDept.cor}
                  onChange={(e) => setNewDept({ ...newDept, cor: e.target.value })}
                />
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button
              size="sm"
              variant="outline"
              className="text-xs"
              onClick={() => setDeptModalOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              size="sm"
              className="bg-purple-700 hover:bg-purple-800 text-white text-xs"
              onClick={handleCriarDepartamento}
            >
              Salvar Departamento
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {/* Modais de Drill-Down do Dashboard Administrativo */}
      {/* 1. Sanções - Pendentes de Avaliação */}
      <DashboardDrilldownModal
        open={adminDrilldownModal === 'sancoes_pendentes'}
        onOpenChange={(open) => !open && setAdminDrilldownModal(null)}
        title="Sanções Pendentes de Avaliação Gerencial"
        subtitle="Ocorrências redigidas por coordenadores aguardando parecer da diretoria/gerência"
        data={sancoesPendentesAprovacao}
        columns={[
          {
            header: 'Colaborador',
            render: (item) => <span className="font-bold text-slate-900">{item.empNome}</span>,
          },
          {
            header: 'Tipo',
            render: (item) => (
              <Badge
                variant="outline"
                className="text-[10px] bg-amber-50 text-amber-800 border-amber-300"
              >
                {item.sancao.tipo}
              </Badge>
            ),
          },
          {
            header: 'Motivo',
            render: (item) => item.sancao.motivo || '—',
          },
          {
            header: 'Data Ocorrência',
            render: (item) => formatDate(item.sancao.data),
          },
          {
            header: 'Submetido Por',
            render: (item) => item.sancao.submetido_por_nome || 'Supervisor',
          },
        ]}
        primaryAction={{
          label: 'Ir para DP/RH',
          href: () => '/dprh',
        }}
        viewAllLink={{
          label: 'Aba Sanções no DP/RH',
          href: '/dprh',
        }}
      />

      {/* 2. Sanções - Autorizadas (Aguardando Conversa Verbal) */}
      <DashboardDrilldownModal
        open={adminDrilldownModal === 'sancoes_autorizadas'}
        onOpenChange={(open) => !open && setAdminDrilldownModal(null)}
        title="Sanções Autorizadas (Diálogo Verbal Obrigatório)"
        subtitle="Sanções aprovadas pela gerência pendentes da conversa presencial com o colaborador"
        data={sancoesAutorizadasAguardandoConversa}
        columns={[
          {
            header: 'Colaborador',
            render: (item) => <span className="font-bold text-slate-900">{item.empNome}</span>,
          },
          {
            header: 'Tipo',
            render: (item) => (
              <Badge
                variant="outline"
                className="text-[10px] bg-blue-50 text-blue-800 border-blue-300"
              >
                {item.sancao.tipo}
              </Badge>
            ),
          },
          {
            header: 'Parecer da Gerência',
            render: (item) => item.sancao.motivo_aprovacao_reprovacao || 'Aprovada',
          },
          {
            header: 'Data Ocorrência',
            render: (item) => formatDate(item.sancao.data),
          },
        ]}
        primaryAction={{
          label: 'Ir para DP/RH',
          href: () => '/dprh',
        }}
      />

      {/* 3. Sanções - Publicadas (Aguardando Ciência Digital) */}
      <DashboardDrilldownModal
        open={adminDrilldownModal === 'sancoes_publicadas'}
        onOpenChange={(open) => !open && setAdminDrilldownModal(null)}
        title="Sanções Publicadas (Aguardando Assinatura)"
        subtitle="Documentos emitidos aguardando assinatura digital de ciência do colaborador"
        data={sancoesPublicadasAguardandoCiencia}
        columns={[
          {
            header: 'Colaborador',
            render: (item) => <span className="font-bold text-slate-900">{item.empNome}</span>,
          },
          {
            header: 'Tipo',
            render: (item) => (
              <Badge
                variant="outline"
                className="text-[10px] bg-indigo-50 text-indigo-800 border-indigo-300"
              >
                {item.sancao.tipo}
              </Badge>
            ),
          },
          {
            header: 'Motivo',
            render: (item) => item.sancao.motivo || '—',
          },
          {
            header: 'Data Emissão',
            render: (item) => formatDate(item.sancao.data),
          },
        ]}
        primaryAction={{
          label: 'Ir para DP/RH',
          href: () => '/dprh',
        }}
      />

      {/* 4. Sanções - Aplicadas & Concluídas */}
      <DashboardDrilldownModal
        open={adminDrilldownModal === 'sancoes_aplicadas'}
        onOpenChange={(open) => !open && setAdminDrilldownModal(null)}
        title="Sanções Aplicadas e Concluídas"
        subtitle="Histórico de sanções com ciência assinada digitalmente pelo colaborador"
        data={sancoesAplicadas}
        columns={[
          {
            header: 'Colaborador',
            render: (item) => <span className="font-bold text-slate-900">{item.empNome}</span>,
          },
          {
            header: 'Tipo',
            render: (item) => (
              <Badge
                variant="outline"
                className="text-[10px] bg-emerald-50 text-emerald-800 border-emerald-300"
              >
                {item.sancao.tipo}
              </Badge>
            ),
          },
          {
            header: 'Motivo',
            render: (item) => item.sancao.motivo || '—',
          },
          {
            header: 'Ciência Em',
            render: (item) =>
              item.sancao.data_ciencia ? formatDate(item.sancao.data_ciencia) : 'Assinado',
          },
        ]}
        primaryAction={{
          label: 'Ver DP/RH',
          href: () => '/dprh',
        }}
      />

      {/* 5. Faturamento Emitido do Mês (com impostos) */}
      <DashboardDrilldownModal
        open={adminDrilldownModal === 'faturamento_emitido'}
        onOpenChange={(open) => !open && setAdminDrilldownModal(null)}
        title={`Faturamento Emitido em ${selectedMonthName} de ${selectedAno}`}
        subtitle={`Faturas com emissão em ${competenciaFormatada} com projeção de imposto de ${aliquotaImposto}%`}
        data={invoices.filter((inv) => {
          return (
            (inv.data_emissao?.startsWith(competenciaFormatada) ||
              inv.created?.startsWith(competenciaFormatada)) &&
            inv.status !== 'Cancelada'
          )
        })}
        columns={[
          {
            header: 'Número',
            accessor: 'numero',
            render: (inv) => (
              <span className="font-bold font-mono text-slate-900">{inv.numero}</span>
            ),
          },
          {
            header: 'Cliente',
            render: (inv) => inv.expand?.cliente?.nome || (inv as any).cliente_nome || '—',
          },
          {
            header: 'Emissão',
            render: (inv) => (inv.data_emissao ? formatDate(inv.data_emissao) : '—'),
          },
          {
            header: 'Status',
            render: (inv) => (
              <Badge variant="outline" className="text-[10px]">
                {inv.status}
              </Badge>
            ),
          },
          {
            header: 'Valor Total',
            align: 'right',
            render: (inv) => (
              <span className="font-bold font-mono text-slate-900">
                {formatCurrency(inv.valor || 0)}
              </span>
            ),
          },
          {
            header: `Imposto (${aliquotaImposto}%)`,
            align: 'right',
            render: (inv) => (
              <span className="font-mono text-amber-700">
                {formatCurrency(((inv.valor || 0) * aliquotaImposto) / 100)}
              </span>
            ),
          },
        ]}
        primaryAction={{
          label: 'Ver Fatura',
          href: (inv) => `/financeiro/faturas/${inv.id}`,
        }}
        viewAllLink={{
          label: 'Módulo de Faturas',
          href: '/financeiro/faturas',
        }}
      />

      {/* 6. Despesas - Total / Recorrentes / Pontuais */}
      <DashboardDrilldownModal
        open={
          adminDrilldownModal === 'despesas_total' ||
          adminDrilldownModal === 'despesas_recorrentes' ||
          adminDrilldownModal === 'despesas_pontuais'
        }
        onOpenChange={(open) => !open && setAdminDrilldownModal(null)}
        title={
          adminDrilldownModal === 'despesas_recorrentes'
            ? 'Despesas Recorrentes do Mês'
            : adminDrilldownModal === 'despesas_pontuais'
              ? 'Despesas Pontuais do Mês'
              : 'Todas as Despesas Administrativas do Mês'
        }
        subtitle="Lançamentos do módulo financeiro (excluídos insumos de obras/OS)"
        data={expenses.filter((exp) => {
          const inMonth =
            exp.data?.startsWith(competenciaFormatada) ||
            exp.created?.startsWith(competenciaFormatada)
          if (!inMonth) return false
          if (adminDrilldownModal === 'despesas_recorrentes')
            return (exp as any).recorrente === true
          if (adminDrilldownModal === 'despesas_pontuais') return !(exp as any).recorrente
          return true
        })}
        columns={[
          {
            header: 'Data',
            render: (exp) => (
              <span className="font-mono text-slate-600">{formatDate(exp.data)}</span>
            ),
          },
          {
            header: 'Descrição / Fornecedor',
            render: (exp) => (
              <div>
                <span className="font-semibold text-slate-900">{exp.descricao}</span>
                {(exp as any).fornecedor && (
                  <div className="text-[10px] text-slate-400">{(exp as any).fornecedor}</div>
                )}
              </div>
            ),
          },
          {
            header: 'Categoria',
            render: (exp) => (
              <Badge variant="outline" className="text-[10px]">
                {exp.categoria || 'Geral'}
              </Badge>
            ),
          },
          {
            header: 'Tipo',
            render: (exp) => (
              <Badge
                variant="outline"
                className={`text-[10px] ${
                  (exp as any).recorrente
                    ? 'bg-blue-50 text-blue-800'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                {(exp as any).recorrente ? 'Recorrente' : 'Pontual'}
              </Badge>
            ),
          },
          {
            header: 'Valor',
            align: 'right',
            render: (exp) => (
              <span className="font-bold font-mono text-slate-900">
                {formatCurrency(exp.valor || 0)}
              </span>
            ),
          },
        ]}
        viewAllLink={{
          label: 'Módulo de Despesas',
          href: '/financeiro/despesas',
        }}
      />

      {/* 7. Pedidos de Compra */}
      <DashboardDrilldownModal
        open={adminDrilldownModal === 'pedidos_compra'}
        onOpenChange={(open) => !open && setAdminDrilldownModal(null)}
        title="Pedidos de Compra Cadastrados"
        subtitle="Relação completa de pedidos com status de aprovação gerencial"
        data={purchaseOrders}
        columns={[
          {
            header: 'Número',
            accessor: 'numero',
            render: (po) => <span className="font-bold font-mono text-slate-900">{po.numero}</span>,
          },
          {
            header: 'Título',
            render: (po) => po.titulo,
          },
          {
            header: 'Fornecedor',
            render: (po) =>
              (po as any).expand?.fornecedor?.nome || (po as any).fornecedor_nome || '—',
          },
          {
            header: 'Status',
            render: (po) => (
              <Badge
                variant="outline"
                className={`text-[10px] ${
                  po.status === 'Aprovado'
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                    : po.status === 'Aprovado com Ressalva'
                      ? 'bg-amber-50 text-amber-800 border-amber-300'
                      : po.status === 'Reprovado'
                        ? 'bg-rose-50 text-rose-800 border-rose-300'
                        : 'bg-blue-50 text-blue-800 border-blue-300'
                }`}
              >
                {po.status}
              </Badge>
            ),
          },
          {
            header: 'Valor Total',
            align: 'right',
            render: (po) => (
              <span className="font-bold font-mono text-slate-900">
                {formatCurrency(po.valor_total || 0)}
              </span>
            ),
          },
        ]}
      />

      {/* 8. Notas Fiscais de Entrada Pendentes */}
      <DashboardDrilldownModal
        open={adminDrilldownModal === 'nf_entrada'}
        onOpenChange={(open) => !open && setAdminDrilldownModal(null)}
        title="Notas Fiscais de Entrada com Conferência Pendente"
        subtitle="Notas recebidas de fornecedores aguardando contagem física e aceite de estoque"
        data={nfEntradaPendentes}
        badgeText={`${nfEntradaPendentes.length} pendentes`}
        badgeVariant="destructive"
        columns={[
          {
            header: 'NF / Série',
            render: (nf) => (
              <span className="font-bold font-mono text-slate-900">
                {nf.numero || 'S/N'} {nf.serie ? `(${nf.serie})` : ''}
              </span>
            ),
          },
          {
            header: 'Emitente / Fornecedor',
            render: (nf) => nf.emitente_nome || '—',
          },
          {
            header: 'Emissão',
            render: (nf) => (nf.data_emissao ? formatDate(nf.data_emissao) : '—'),
          },
          {
            header: 'Status Conferência',
            render: () => (
              <Badge
                variant="outline"
                className="text-[10px] bg-amber-50 text-amber-800 border-amber-300"
              >
                Pendente
              </Badge>
            ),
          },
          {
            header: 'Valor Total',
            align: 'right',
            render: (nf) => (
              <span className="font-bold font-mono text-slate-900">
                {formatCurrency(nf.valor_total || 0)}
              </span>
            ),
          },
        ]}
        primaryAction={{
          label: 'Ir para Conferência',
          href: () => '/financeiro/notas-entrada',
        }}
        viewAllLink={{
          label: 'Módulo de Notas de Entrada',
          href: '/financeiro/notas-entrada',
        }}
      />

      {/* 9. Atestados Médicos — Drill-down com Ação de Ciência (Pendência 5) */}
      <DashboardDrilldownModal
        open={adminDrilldownModal === 'atestados_pendentes'}
        onOpenChange={(open) => !open && setAdminDrilldownModal(null)}
        title="Atestados Médicos da Equipe"
        subtitle="Atestados e afastamentos médicos enviados pelos colaboradores — análise e visto gerencial"
        data={medicalCerts}
        badgeText={`${atestadosPendentesCiencia.length} aguardando ciência`}
        badgeVariant={atestadosPendentesCiencia.length > 0 ? 'destructive' : 'default'}
        searchFilter={(cert, query) => {
          const emp =
            cert.expand?.funcionario?.nome_completo ||
            cert.expand?.funcionario?.name ||
            employees.find((e) => e.id === cert.funcionario)?.nome ||
            ''
          const cid = cert.cid || ''
          const crm = cert.medico_crm || ''
          const obs = cert.observacao || ''
          const q = query.toLowerCase()
          return (
            emp.toLowerCase().includes(q) ||
            cid.toLowerCase().includes(q) ||
            crm.toLowerCase().includes(q) ||
            obs.toLowerCase().includes(q)
          )
        }}
        columns={[
          {
            header: 'Colaborador',
            render: (cert) => {
              const emp =
                cert.expand?.funcionario?.nome_completo ||
                cert.expand?.funcionario?.name ||
                employees.find((e) => e.id === cert.funcionario)?.nome ||
                'Funcionário'
              const cargo =
                cert.expand?.funcionario?.cargo ||
                employees.find((e) => e.id === cert.funcionario)?.cargo ||
                ''
              return (
                <div>
                  <div className="font-bold text-slate-900 text-xs">{emp}</div>
                  {cargo && <div className="text-[10px] text-slate-500">{cargo}</div>}
                </div>
              )
            },
          },
          {
            header: 'Data / Afastamento',
            render: (cert) => (
              <div className="text-xs">
                <span className="font-semibold text-slate-800">{formatDate(cert.data)}</span>
                <div className="text-[10px] text-slate-500">
                  {cert.dias > 0 ? `${cert.dias} dia(s) afastado` : 'Comparecimento (0d)'}
                </div>
              </div>
            ),
          },
          {
            header: 'CID / CRM',
            render: (cert) => (
              <div className="text-xs space-y-0.5">
                {cert.cid && (
                  <Badge
                    variant="outline"
                    className="text-[10px] font-mono px-1.5 py-0 bg-slate-50"
                  >
                    CID: {cert.cid}
                  </Badge>
                )}
                {cert.medico_crm && (
                  <div className="text-[10px] text-slate-500">{cert.medico_crm}</div>
                )}
                {!cert.cid && !cert.medico_crm && (
                  <span className="text-slate-400 text-[10px]">—</span>
                )}
              </div>
            ),
          },
          {
            header: 'Documento',
            render: (cert) => {
              const url = getMedicalCertificateFileUrl(cert)
              if (!url) {
                return <span className="text-[10px] text-slate-400 italic">Sem anexo</span>
              }
              return (
                <Button
                  variant="outline"
                  size="sm"
                  asChild
                  className="h-7 px-2 text-[11px] text-blue-900 border-blue-200 hover:bg-blue-50"
                >
                  <a href={url} target="_blank" rel="noopener noreferrer">
                    <ExternalLink className="h-3 w-3 mr-1" />
                    Ver Arquivo
                  </a>
                </Button>
              )
            },
          },
          {
            header: 'Ciência / Gestão',
            align: 'right',
            render: (cert) => {
              if (cert.visto) {
                return (
                  <div className="text-right">
                    <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300 text-[10px] font-semibold gap-1">
                      <Check className="h-3 w-3 text-emerald-600" /> Visto por{' '}
                      {cert.visto_por || 'Gestão'}
                    </Badge>
                    {cert.visto_em && (
                      <div className="text-[9px] text-slate-400 mt-0.5">
                        {new Date(cert.visto_em).toLocaleDateString('pt-BR')}
                      </div>
                    )}
                  </div>
                )
              }

              return (
                <Button
                  size="sm"
                  disabled={acknowledgingCertId === cert.id}
                  onClick={() => handleDarCienciaAtestado(cert.id)}
                  className="h-7 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                >
                  <Check className="h-3.5 w-3.5 mr-1" />
                  {acknowledgingCertId === cert.id ? 'Registrando...' : 'Dar Ciência'}
                </Button>
              )
            },
          },
        ]}
        viewAllLink={{
          label: 'Ir para Módulo de Funcionários & RH',
          href: '/colaboradores',
        }}
      />

      {/* BLOCO 2: DRILLDOWN DE PROVISÃO DE FÉRIAS E 13º */}
      <DashboardDrilldownModal
        open={adminDrilldownModal === 'provisao_ferias_13'}
        onOpenChange={(open) => !open && setAdminDrilldownModal(null)}
        title="Provisão de Férias e 13º Salário"
        subtitle={`Competência ${provisaoCalculada.mesAno} • Pro-rata decorrido: ${provisaoCalculada.mesesDecorridos} mês(es) no ano • Calculado para ${provisaoCalculada.totalAtivos} colaboradores ativos`}
        data={provisaoCalculada.funcionarios}
        badgeText={`Total: ${formatCurrency(provisaoCalculada.totalGeral)}`}
        badgeVariant="default"
        searchFilter={(item, query) => {
          const nome = item.funcionario.nome || ''
          const cargo = item.funcionario.cargo || ''
          const tipo = item.funcionario.tipo_contrato || ''
          const q = query.toLowerCase()
          return (
            nome.toLowerCase().includes(q) ||
            cargo.toLowerCase().includes(q) ||
            tipo.toLowerCase().includes(q)
          )
        }}
        columns={[
          {
            header: 'Colaborador',
            render: (item) => (
              <div>
                <div className="font-bold text-slate-900 text-xs">{item.funcionario.nome}</div>
                <div className="text-[10px] text-slate-500">
                  {item.funcionario.cargo || 'Geral'} • {item.funcionario.tipo_contrato || 'CLT'}
                </div>
              </div>
            ),
          },
          {
            header: 'Salário Base (R$)',
            render: (item) => (
              <span className="font-mono text-xs font-semibold text-slate-800">
                {formatCurrency(item.salario)}
              </span>
            ),
          },
          {
            header: 'Meses no Ano',
            render: (item) => (
              <Badge variant="outline" className="text-[10px] font-mono bg-slate-50">
                {item.mesesDecorridos}/12 avos
              </Badge>
            ),
          },
          {
            header: 'Provisão Férias + 1/3 (R$)',
            render: (item) => (
              <div>
                <span className="font-mono text-xs font-bold text-purple-900">
                  {formatCurrency(item.provisaoFerias)}
                </span>
                <div className="text-[9px] text-slate-400">
                  1/12 + 1/3 ({item.mesesDecorridos} avos)
                </div>
              </div>
            ),
          },
          {
            header: 'Provisão 13º (R$)',
            render: (item) => (
              <div>
                <span className="font-mono text-xs font-bold text-indigo-900">
                  {formatCurrency(item.provisao13)}
                </span>
                <div className="text-[9px] text-slate-400">1/12 ({item.mesesDecorridos} avos)</div>
              </div>
            ),
          },
          {
            header: 'Total Acumulado (R$)',
            align: 'right',
            render: (item) => (
              <span className="font-mono text-xs font-black text-emerald-800">
                {formatCurrency(item.totalProvisao)}
              </span>
            ),
          },
        ]}
        footerNote={
          <div className="space-y-3 w-full">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded">
                <span className="text-[10px] text-slate-500 block">Folha Mensal Base</span>
                <strong className="text-slate-900 font-mono text-xs">
                  {formatCurrency(provisaoCalculada.totalFolhaMensal)}
                </strong>
              </div>
              <div className="p-2.5 bg-purple-50 border border-purple-200 rounded">
                <span className="text-[10px] text-purple-700 block">
                  Total Férias + 1/3 Acumulado
                </span>
                <strong className="text-purple-950 font-mono text-xs">
                  {formatCurrency(provisaoCalculada.totalProvisaoFerias)}
                </strong>
              </div>
              <div className="p-2.5 bg-indigo-50 border border-indigo-200 rounded">
                <span className="text-[10px] text-indigo-700 block">Total 13º Acumulado</span>
                <strong className="text-indigo-950 font-mono text-xs">
                  {formatCurrency(provisaoCalculada.totalProvisao13)}
                </strong>
              </div>
              <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded">
                <span className="text-[10px] text-emerald-700 block">Total Geral Provisionado</span>
                <strong className="text-emerald-950 font-mono text-xs">
                  {formatCurrency(provisaoCalculada.totalGeral)}
                </strong>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2 border-t border-slate-200">
              <div className="text-[11px] text-slate-500">
                {hrProvisionHistory.length > 0
                  ? `Último snapshot gravado: ${hrProvisionHistory[0].mes_ano} (${formatDate(hrProvisionHistory[0].data_referencia || hrProvisionHistory[0].created)})`
                  : 'Nenhum snapshot mensal gravado ainda nesta base.'}
              </div>

              {isGerencia && (
                <Button
                  size="sm"
                  onClick={handleSalvarSnapshotProvisao}
                  disabled={savingSnapshot}
                  className="w-full sm:w-auto h-8 text-xs bg-purple-700 hover:bg-purple-800 text-white font-semibold"
                >
                  <Save className="h-3.5 w-3.5 mr-1.5" />
                  {savingSnapshot ? 'Gravando snapshot...' : 'Registrar Snapshot do Mês'}
                </Button>
              )}
            </div>
          </div>
        }
        viewAllLink={{
          label: 'Ir para Módulo de Folha & Colaboradores',
          href: '/colaboradores',
        }}
      />
    </div>
  )
}
