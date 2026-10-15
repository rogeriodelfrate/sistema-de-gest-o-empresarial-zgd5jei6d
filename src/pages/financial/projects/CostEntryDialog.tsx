import React, { useState, useEffect, useMemo } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
  ProjectModel,
  ProjectCostEntryModel,
  ProjectLaborCrewMember,
  ProjectCostType,
  InboundInvoiceModel,
  InboundInvoiceItem,
  EmployeeModel,
  CustomerModel,
} from '@/types/erp'
import {
  createCostEntry,
  updateCostEntry,
  getInvoiceAllocations,
  calculateItemAllocationStatus,
  AllocatedItemSummary,
  calculateCrewMemberRoundTripDistance,
  calculateCrewMemberCost,
  getFleetAverageFuelStats,
  parseDecimalInput,
  DEFAULT_ENCARGOS_PERCENTUAL,
  DEFAULT_CONSUMO_KM_L,
  DEFAULT_PRECO_COMBUSTIVEL_LITRO,
} from '@/services/projectCostService'
import pb from '@/lib/pocketbase/client'
import { useToast } from '@/hooks/use-toast'
import { useAuth } from '@/contexts/AuthContext'
import { formatCurrency, formatDate } from '@/lib/formatters'
import {
  Receipt,
  Users,
  Layers,
  Loader2,
  DollarSign,
  AlertCircle,
  Search,
  Plus,
  Trash2,
  MapPin,
  Fuel,
  Briefcase,
  HelpCircle,
  Calculator,
  RefreshCw,
} from 'lucide-react'

interface CostEntryDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  project: ProjectModel
  entryToEdit?: ProjectCostEntryModel | null
  initialType?: ProjectCostType
  onSaved: () => void
}

interface CrewDraftItem {
  id: string // id local temporário
  funcionarioId: string
  funcionarioNome: string
  cargo: string
  tipoContrato: string
  salarioMensal: number
  // Dias de atividade (aceita string com vírgula ou número fracionado)
  diasInput: string
  dias: number
  // Horas equivalentes
  horasInput?: string
  // Parâmetros customizáveis do colaborador
  percentualEncargos: number
  distanciaKmIdaVolta: number
  hasCoordinates: boolean
  consumoKmL: number
  precoLitroCombustivel: number
  custoCombustivelDiarioFixo?: number
  // Resultados calculados
  salarioDiario: number
  encargosDiarios: number
  combustivelDiario: number
  custoDiarioTotal: number
  custoTotalColaborador: number
  observacoes?: string
}

export function CostEntryDialog({
  open,
  onOpenChange,
  project,
  entryToEdit,
  initialType = 'material_nf',
  onSaved,
}: CostEntryDialogProps) {
  const { user } = useAuth()
  const { toast } = useToast()

  const [tipo, setTipo] = useState<ProjectCostType>(initialType)
  const [saving, setSaving] = useState(false)
  const [data, setData] = useState(new Date().toISOString().slice(0, 10))
  const [descricao, setDescricao] = useState('')
  const [categoria, setCategoria] = useState('Insumos NF')
  const [valor, setValor] = useState<number | ''>('')
  const [observacoes, setObservacoes] = useState('')

  // Clientes e contexto da obra
  const [projectCustomer, setProjectCustomer] = useState<CustomerModel | null>(null)

  // Médias de frota
  const [fleetAverages, setFleetAverages] = useState<{
    consumoMedioKmL: number
    precoMedioLitro: number
  }>({
    consumoMedioKmL: DEFAULT_CONSUMO_KM_L,
    precoMedioLitro: DEFAULT_PRECO_COMBUSTIVEL_LITRO,
  })

  // Campos específicos: Material de NF
  const [invoices, setInvoices] = useState<InboundInvoiceModel[]>([])
  const [loadingInvoices, setLoadingInvoices] = useState(false)
  const [selectedInvoiceId, setSelectedInvoiceId] = useState('')
  const [selectedInvoice, setSelectedInvoice] = useState<InboundInvoiceModel | null>(null)
  const [selectedItemCodigo, setSelectedItemCodigo] = useState('')
  const [selectedItem, setSelectedItem] = useState<InboundInvoiceItem | null>(null)
  const [allInvoiceAllocations, setAllInvoiceAllocations] = useState<ProjectCostEntryModel[]>([])
  const [allocationSummary, setAllocationSummary] = useState<AllocatedItemSummary | null>(null)
  const [quantidadeAlocada, setQuantidadeAlocada] = useState<number | ''>('')
  const [modoAlocacao, setModoAlocacao] = useState<'total' | 'parcial'>('total')
  const [filtroNf, setFiltroNf] = useState('')

  // Campos específicos: Mão de Obra Multi-colaborador
  const [employees, setEmployees] = useState<EmployeeModel[]>([])
  const [crewList, setCrewList] = useState<CrewDraftItem[]>([])
  const [globalEncargosPercentual, setGlobalEncargosPercentual] = useState<number>(
    DEFAULT_ENCARGOS_PERCENTUAL,
  )
  const [globalConsumoKmL, setGlobalConsumoKmL] = useState<number>(DEFAULT_CONSUMO_KM_L)
  const [globalPrecoLitro, setGlobalPrecoLitro] = useState<number>(DEFAULT_PRECO_COMBUSTIVEL_LITRO)
  const [colaboradorToAdd, setColaboradorToAdd] = useState('')
  const [diasToAdd, setDiasToAdd] = useState('1')
  const [showConfigAvancadaMo, setShowConfigAvancadaMo] = useState(false)

  // Carregar dependências ao abrir
  useEffect(() => {
    if (!open) return

    setTipo(entryToEdit?.tipo || initialType)
    setData(
      entryToEdit?.data ? entryToEdit.data.slice(0, 10) : new Date().toISOString().slice(0, 10),
    )
    setDescricao(entryToEdit?.descricao || '')
    setCategoria(
      entryToEdit?.categoria ||
        (initialType === 'material_nf'
          ? 'Materiais NF'
          : initialType === 'mao_de_obra'
            ? 'Mão de Obra'
            : 'Outros Custos'),
    )
    setValor(entryToEdit?.valor ?? '')
    setObservacoes(entryToEdit?.observacoes || '')

    // Inicializar campos de NF se edição
    if (entryToEdit?.tipo === 'material_nf') {
      setSelectedInvoiceId(entryToEdit.nota_fiscal || '')
      setSelectedItemCodigo(entryToEdit.item_nf_codigo || '')
      setQuantidadeAlocada(entryToEdit.quantidade_alocada ?? '')
      setModoAlocacao('parcial')
    } else {
      setSelectedInvoiceId('')
      setSelectedItemCodigo('')
      setSelectedItem(null)
      setQuantidadeAlocada('')
      setModoAlocacao('total')
    }

    loadDependencies()
  }, [open, entryToEdit, initialType])

  const loadDependencies = async () => {
    setLoadingInvoices(true)
    try {
      const [invRes, empRes, fleetStats] = await Promise.all([
        pb.collection('inbound_invoices').getFullList<InboundInvoiceModel>({
          sort: '-data_emissao,-created',
        }),
        pb.collection('employees').getFullList<EmployeeModel>({
          sort: 'nome',
          filter: 'status = "Ativo"',
        }),
        getFleetAverageFuelStats(),
      ])
      setInvoices(invRes)
      setEmployees(empRes)
      setFleetAverages(fleetStats)
      setGlobalConsumoKmL(fleetStats.consumoMedioKmL)
      setGlobalPrecoLitro(fleetStats.precoMedioLitro)

      // Carregar cliente do projeto para geolocalização casa->cliente
      if (project.cliente) {
        try {
          const cust = await pb.collection('customers').getOne<CustomerModel>(project.cliente)
          setProjectCustomer(cust)
        } catch {
          /* ignore */
        }
      }

      // Se for edição de mão de obra existente
      if (entryToEdit && entryToEdit.tipo === 'mao_de_obra') {
        if (entryToEdit.taxa_encargos_percentual) {
          setGlobalEncargosPercentual(Number(entryToEdit.taxa_encargos_percentual))
        }

        // Se já tiver equipe_json gravada
        if (
          entryToEdit.equipe_json &&
          Array.isArray(entryToEdit.equipe_json) &&
          entryToEdit.equipe_json.length > 0
        ) {
          const mappedDrafts: CrewDraftItem[] = entryToEdit.equipe_json.map((m, idx) => {
            const emp = empRes.find((e) => e.id === m.funcionarioId)
            return {
              id: `member_${idx}_${Date.now()}`,
              funcionarioId: m.funcionarioId,
              funcionarioNome: m.funcionarioNome || emp?.nome || 'Colaborador',
              cargo: m.cargo || emp?.cargo || '',
              tipoContrato: m.tipoContrato || emp?.tipo_contrato || 'CLT',
              salarioMensal: m.salarioMensal || emp?.salario_base || 0,
              diasInput: String(m.dias).replace('.', ','),
              dias: m.dias,
              horasInput: m.horas ? String(m.horas).replace('.', ',') : '',
              percentualEncargos: m.percentualEncargos ?? DEFAULT_ENCARGOS_PERCENTUAL,
              distanciaKmIdaVolta: m.distanciaKmIdaVolta || 0,
              hasCoordinates: (m.distanciaKmIdaVolta || 0) > 0,
              consumoKmL: m.consumoKmL || fleetStats.consumoMedioKmL,
              precoLitroCombustivel: m.precoLitroCombustivel || fleetStats.precoMedioLitro,
              salarioDiario: m.salarioDiario,
              encargosDiarios: m.encargosDiarios,
              combustivelDiario: m.combustivelDiario,
              custoDiarioTotal: m.custoDiarioTotal,
              custoTotalColaborador: m.custoTotalColaborador,
              observacoes: m.observacoes || '',
            }
          })
          setCrewList(mappedDrafts)
        } else if (entryToEdit.funcionario) {
          // Lançamento antigo de colaborador único -> converter para a nova estrutura de equipe
          const emp = empRes.find((e) => e.id === entryToEdit.funcionario)
          const diasNum =
            entryToEdit.unidade_tempo === 'dias'
              ? Number(entryToEdit.quantidade_tempo) || 1
              : (Number(entryToEdit.quantidade_tempo) || 8) / 8
          const salario = Number(emp?.salario_base) || 0

          const costCalc = calculateCrewMemberCost({
            salarioMensal: salario,
            dias: diasNum,
            tipoContrato: emp?.tipo_contrato || 'CLT',
            percentualEncargos: DEFAULT_ENCARGOS_PERCENTUAL,
            distanciaKmIdaVolta: 0,
            consumoKmL: fleetStats.consumoMedioKmL,
            precoLitroCombustivel: fleetStats.precoMedioLitro,
          })

          setCrewList([
            {
              id: `member_legacy_${Date.now()}`,
              funcionarioId: entryToEdit.funcionario,
              funcionarioNome: emp?.nome || 'Colaborador',
              cargo: emp?.cargo || '',
              tipoContrato: emp?.tipo_contrato || 'CLT',
              salarioMensal: salario,
              diasInput: String(diasNum).replace('.', ','),
              dias: diasNum,
              percentualEncargos: DEFAULT_ENCARGOS_PERCENTUAL,
              distanciaKmIdaVolta: 0,
              hasCoordinates: false,
              consumoKmL: fleetStats.consumoMedioKmL,
              precoLitroCombustivel: fleetStats.precoMedioLitro,
              ...costCalc,
            },
          ])
        }
      } else {
        setCrewList([])
      }
    } catch (err) {
      console.warn('Erro ao carregar dados auxiliares para apontamento:', err)
    } finally {
      setLoadingInvoices(false)
    }
  }

  // Carregar alocações prévias da nota fiscal selecionada
  useEffect(() => {
    if (!selectedInvoiceId) {
      setSelectedInvoice(null)
      setAllInvoiceAllocations([])
      setSelectedItem(null)
      setAllocationSummary(null)
      return
    }

    const matched = invoices.find((inv) => inv.id === selectedInvoiceId)
    setSelectedInvoice(matched || null)

    const fetchAllocations = async () => {
      try {
        const allocs = await getInvoiceAllocations(selectedInvoiceId)
        setAllInvoiceAllocations(allocs)
      } catch (err) {
        console.warn('Erro ao buscar alocações da nota:', err)
        setAllInvoiceAllocations([])
      }
    }
    fetchAllocations()
  }, [selectedInvoiceId, invoices])

  // Recalcular saldo do item selecionado de NF
  useEffect(() => {
    if (!selectedInvoice || !selectedItemCodigo) {
      setSelectedItem(null)
      setAllocationSummary(null)
      return
    }

    const itens = selectedInvoice.itens_json || []
    const item = itens.find(
      (it) => it.codigo === selectedItemCodigo || it.descricao === selectedItemCodigo,
    )
    if (!item) {
      setSelectedItem(null)
      setAllocationSummary(null)
      return
    }

    setSelectedItem(item)

    const summary = calculateItemAllocationStatus({
      invoiceId: selectedInvoice.id,
      itemCodigo: item.codigo,
      itemDescricao: item.descricao,
      quantidadeTotal: Number(item.quantidade) || 0,
      subtotal: Number(item.subtotal) || 0,
      allInvoiceAllocations,
      currentEntryId: entryToEdit?.id,
    })
    setAllocationSummary(summary)

    // Preencher automaticamente valores se for nova entrada ou modo total
    if (!entryToEdit) {
      if (modoAlocacao === 'total') {
        const qtdRestante = summary.quantidadeRestante
        const vlrRestante = summary.valorRestante
        setQuantidadeAlocada(qtdRestante)
        setValor(Number(vlrRestante.toFixed(2)))
      }
      if (!descricao) {
        setDescricao(`NF ${selectedInvoice.numero_nota || ''} - ${item.descricao}`)
      }
    }
  }, [selectedInvoice, selectedItemCodigo, allInvoiceAllocations, modoAlocacao, entryToEdit])

  // Ajuste do cálculo proporcional ao mudar quantidade no modo parcial de NF
  const handleQuantidadeAlocadaChange = (newQtd: number | '') => {
    setQuantidadeAlocada(newQtd)
    if (!selectedItem) return
    const qtdNum = Number(newQtd) || 0
    const precoUnitario =
      Number(selectedItem.preco_unitario) ||
      (selectedItem.quantidade > 0 ? selectedItem.subtotal / selectedItem.quantidade : 0)
    const valorCalculado = Number((qtdNum * precoUnitario).toFixed(2))
    setValor(valorCalculado)
  }

  // Filtragem de notas fiscais
  const filteredInvoices = useMemo(() => {
    if (!filtroNf.trim()) return invoices.slice(0, 30)
    const q = filtroNf.toLowerCase()
    return invoices
      .filter(
        (inv) =>
          (inv.numero_nota || '').toLowerCase().includes(q) ||
          (inv.emitente_nome || '').toLowerCase().includes(q) ||
          (inv.chave_acesso || '').toLowerCase().includes(q),
      )
      .slice(0, 30)
  }, [invoices, filtroNf])

  // -------------------------------------------------------------------------
  // GESTÃO DA EQUIPE DE MÃO DE OBRA MULTI-COLABORADOR
  // -------------------------------------------------------------------------

  /** Adiciona colaborador à equipe da obra */
  const handleAddCrewMember = () => {
    if (!colaboradorToAdd) {
      toast({
        title: 'Selecione um colaborador',
        description: 'Escolha um funcionário da lista para adicionar à equipe.',
        variant: 'destructive',
      })
      return
    }

    const emp = employees.find((e) => e.id === colaboradorToAdd)
    if (!emp) return

    // Verificar se já está na equipe
    if (crewList.some((c) => c.funcionarioId === emp.id)) {
      toast({
        title: 'Colaborador já adicionado',
        description: `${emp.nome} já consta na equipe. Ajuste os dias diretamente na linha correspondente.`,
      })
      return
    }

    const diasNum = parseDecimalInput(diasToAdd) || 1
    const salario = Number(emp.salario_base) || 0

    // Distância calculada casa do colaborador -> cliente
    const distResult = calculateCrewMemberRoundTripDistance(emp, projectCustomer)

    const costCalc = calculateCrewMemberCost({
      salarioMensal: salario,
      dias: diasNum,
      tipoContrato: emp.tipo_contrato || 'CLT',
      percentualEncargos: globalEncargosPercentual,
      distanciaKmIdaVolta: distResult.distanciaIdaVoltaKm,
      consumoKmL: globalConsumoKmL,
      precoLitroCombustivel: globalPrecoLitro,
    })

    const newMember: CrewDraftItem = {
      id: `member_${Date.now()}_${Math.random()}`,
      funcionarioId: emp.id,
      funcionarioNome: emp.nome,
      cargo: emp.cargo || '',
      tipoContrato: emp.tipo_contrato || 'CLT',
      salarioMensal: salario,
      diasInput: diasToAdd,
      dias: diasNum,
      percentualEncargos: globalEncargosPercentual,
      distanciaKmIdaVolta: distResult.distanciaIdaVoltaKm,
      hasCoordinates: distResult.hasCoordinates,
      consumoKmL: globalConsumoKmL,
      precoLitroCombustivel: globalPrecoLitro,
      ...costCalc,
    }

    setCrewList((prev) => [...prev, newMember])
    setColaboradorToAdd('')
    setDiasToAdd('1')
  }

  /** Atualiza dias de atividade de um colaborador (aceita decimais com vírgula ou ponto: ex. 2,5) */
  const handleUpdateCrewDias = (id: string, diasText: string) => {
    const diasNum = parseDecimalInput(diasText)
    setCrewList((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item

        const costCalc = calculateCrewMemberCost({
          salarioMensal: item.salarioMensal,
          dias: diasNum,
          tipoContrato: item.tipoContrato,
          percentualEncargos: item.percentualEncargos,
          distanciaKmIdaVolta: item.distanciaKmIdaVolta,
          consumoKmL: item.consumoKmL,
          precoLitroCombustivel: item.precoLitroCombustivel,
          custoCombustivelDiarioFixo: item.custoCombustivelDiarioFixo,
        })

        return {
          ...item,
          diasInput: diasText,
          dias: diasNum,
          ...costCalc,
        }
      }),
    )
  }

  /** Atualiza distância de combustível em km ida e volta manualmente se desejado */
  const handleUpdateCrewDistancia = (id: string, distKmText: string) => {
    const distKm = parseDecimalInput(distKmText)
    setCrewList((prev) =>
      prev.map((item) => {
        if (item.id !== id) return item

        const costCalc = calculateCrewMemberCost({
          salarioMensal: item.salarioMensal,
          dias: item.dias,
          tipoContrato: item.tipoContrato,
          percentualEncargos: item.percentualEncargos,
          distanciaKmIdaVolta: distKm,
          consumoKmL: item.consumoKmL,
          precoLitroCombustivel: item.precoLitroCombustivel,
          custoCombustivelDiarioFixo: item.custoCombustivelDiarioFixo,
        })

        return {
          ...item,
          distanciaKmIdaVolta: distKm,
          ...costCalc,
        }
      }),
    )
  }

  /** Remove colaborador da equipe */
  const handleRemoveCrewMember = (id: string) => {
    setCrewList((prev) => prev.filter((item) => item.id !== id))
  }

  /** Recalcular toda a equipe com novos parâmetros globais de encargos e combustível */
  const handleRecalculateCrew = (
    newEncargos = globalEncargosPercentual,
    newConsumo = globalConsumoKmL,
    newPreco = globalPrecoLitro,
  ) => {
    setCrewList((prev) =>
      prev.map((item) => {
        const costCalc = calculateCrewMemberCost({
          salarioMensal: item.salarioMensal,
          dias: item.dias,
          tipoContrato: item.tipoContrato,
          percentualEncargos: newEncargos,
          distanciaKmIdaVolta: item.distanciaKmIdaVolta,
          consumoKmL: newConsumo,
          precoLitroCombustivel: newPreco,
          custoCombustivelDiarioFixo: item.custoCombustivelDiarioFixo,
        })

        return {
          ...item,
          percentualEncargos: newEncargos,
          consumoKmL: newConsumo,
          precoLitroCombustivel: newPreco,
          ...costCalc,
        }
      }),
    )
  }

  // Totais consolidados da equipe de mão de obra
  const crewTotals = useMemo(() => {
    let totalCusto = 0
    let totalDias = 0
    let totalCombustivel = 0
    let totalEncargos = 0
    let totalSalario = 0

    crewList.forEach((m) => {
      totalCusto += m.custoTotalColaborador
      totalDias += m.dias
      totalCombustivel += m.combustivelDiario * m.dias
      totalEncargos += m.encargosDiarios * m.dias
      totalSalario += m.salarioDiario * m.dias
    })

    const round2 = (n: number) => Math.round(n * 100) / 100

    return {
      totalCusto: round2(totalCusto),
      totalDias: round2(totalDias),
      totalCombustivel: round2(totalCombustivel),
      totalEncargos: round2(totalEncargos),
      totalSalario: round2(totalSalario),
      totalMembros: crewList.length,
    }
  }, [crewList])

  // Se o tipo selecionado for mão de obra, manter o valor sincronizado com a soma dos colaboradores
  useEffect(() => {
    if (tipo === 'mao_de_obra') {
      setValor(crewTotals.totalCusto)

      // Atualizar descrição padrão automaticamente caso esteja vazia ou padrão
      if (!entryToEdit) {
        if (crewList.length === 0) {
          if (!descricao || descricao.startsWith('Mão de obra:')) {
            setDescricao('Mão de obra da equipe da obra')
          }
        } else if (crewList.length === 1) {
          const m = crewList[0]
          setDescricao(
            `Mão de obra: ${m.funcionarioNome} (${m.diasInput} dia(s) em ${formatDate(data)})`,
          )
        } else {
          setDescricao(
            `Mão de obra da equipe: ${crewList.length} colaboradores (${crewTotals.totalDias} dias totais em ${formatDate(data)})`,
          )
        }
      }
    }
  }, [tipo, crewTotals, crewList, data, entryToEdit])

  // -------------------------------------------------------------------------
  // SUBMISSÃO DO FORMULÁRIO
  // -------------------------------------------------------------------------

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (tipo === 'mao_de_obra' && crewList.length === 0) {
      toast({
        title: 'Equipe Vazia',
        description: 'Adicione pelo menos um colaborador e informe os dias de atividade.',
        variant: 'destructive',
      })
      return
    }

    if (valor === '' || Number(valor) < 0) {
      toast({
        title: 'Valor Obrigatório',
        description: 'Informe um valor válido para o custo a ser apontado.',
        variant: 'destructive',
      })
      return
    }

    if (!descricao.trim()) {
      toast({
        title: 'Descrição Obrigatória',
        description: 'Informe uma descrição para o apontamento.',
        variant: 'destructive',
      })
      return
    }

    if (tipo === 'material_nf' && !selectedInvoiceId) {
      toast({
        title: 'Nota Fiscal Obrigatória',
        description: 'Selecione uma nota fiscal de entrada existente.',
        variant: 'destructive',
      })
      return
    }

    // Validação de alocação excessiva de quantidade de NF
    if (tipo === 'material_nf' && allocationSummary && quantidadeAlocada !== '') {
      const qtdNum = Number(quantidadeAlocada)
      if (qtdNum > allocationSummary.quantidadeRestante + 0.0001) {
        toast({
          title: 'Alocação Superior ao Saldo',
          description: `A quantidade informada (${qtdNum}) excede o saldo restante do item na nota (${allocationSummary.quantidadeRestante}).`,
          variant: 'destructive',
        })
        return
      }
    }

    setSaving(true)
    try {
      const precoUnit =
        selectedItem?.preco_unitario ||
        (selectedItem && selectedItem.quantidade > 0
          ? selectedItem.subtotal / selectedItem.quantidade
          : 0)

      // Converter lista de equipe para formato de persistência
      const equipeJsonPayload: ProjectLaborCrewMember[] =
        tipo === 'mao_de_obra'
          ? crewList.map((m) => ({
              funcionarioId: m.funcionarioId,
              funcionarioNome: m.funcionarioNome,
              cargo: m.cargo,
              tipoContrato: m.tipoContrato,
              salarioMensal: m.salarioMensal,
              salarioDiario: m.salarioDiario,
              encargosDiarios: m.encargosDiarios,
              percentualEncargos: m.percentualEncargos,
              distanciaKmIdaVolta: m.distanciaKmIdaVolta,
              consumoKmL: m.consumoKmL,
              precoLitroCombustivel: m.precoLitroCombustivel,
              combustivelDiario: m.combustivelDiario,
              custoDiarioTotal: m.custoDiarioTotal,
              dias: m.dias,
              horas: m.dias * 8,
              custoTotalColaborador: m.custoTotalColaborador,
              observacoes: m.observacoes,
            }))
          : []

      const primeiroFuncionarioId = crewList.length > 0 ? crewList[0].funcionarioId : undefined
      const totalDiasCalculado = crewTotals.totalDias > 0 ? crewTotals.totalDias : undefined
      const taxaDiariaMedia =
        crewTotals.totalDias > 0
          ? Math.round((crewTotals.totalCusto / crewTotals.totalDias) * 100) / 100
          : undefined

      const payload: Partial<ProjectCostEntryModel> = {
        projeto: project.id,
        tipo,
        descricao: descricao.trim(),
        data,
        valor: Number(valor),
        categoria: categoria.trim() || 'Geral',
        observacoes: observacoes.trim(),

        // Material NF
        nota_fiscal: tipo === 'material_nf' ? selectedInvoiceId || undefined : undefined,
        item_nf_codigo: tipo === 'material_nf' ? selectedItem?.codigo || undefined : undefined,
        item_nf_descricao:
          tipo === 'material_nf' ? selectedItem?.descricao || undefined : undefined,
        quantidade_alocada:
          tipo === 'material_nf' && quantidadeAlocada !== ''
            ? Number(quantidadeAlocada)
            : undefined,
        unidade_medida: tipo === 'material_nf' ? selectedItem?.unidade || undefined : undefined,
        valor_unitario: tipo === 'material_nf' && precoUnit ? precoUnit : undefined,

        // Mão de Obra
        funcionario: tipo === 'mao_de_obra' ? primeiroFuncionarioId : undefined,
        unidade_tempo: tipo === 'mao_de_obra' ? 'dias' : undefined,
        quantidade_tempo: tipo === 'mao_de_obra' ? totalDiasCalculado : undefined,
        valor_taxa_tempo: tipo === 'mao_de_obra' ? taxaDiariaMedia : undefined,
        equipe_json: tipo === 'mao_de_obra' ? equipeJsonPayload : undefined,
        taxa_encargos_percentual: tipo === 'mao_de_obra' ? globalEncargosPercentual : undefined,
        custo_combustivel_total: tipo === 'mao_de_obra' ? crewTotals.totalCombustivel : undefined,
        distancia_km_total:
          tipo === 'mao_de_obra'
            ? Math.round(
                crewList.reduce((acc, c) => acc + c.distanciaKmIdaVolta * c.dias, 0) * 10,
              ) / 10
            : undefined,
      }

      if (entryToEdit) {
        await updateCostEntry(entryToEdit.id, payload)
        toast({ title: 'Apontamento de custo atualizado com sucesso!' })
      } else {
        await createCostEntry(payload, user?.id)
        toast({ title: 'Custo apontado no projeto com sucesso!' })
      }

      onSaved()
      onOpenChange(false)
    } catch (err: any) {
      console.error('Erro ao apontar custo:', err)
      toast({
        title: 'Erro ao salvar apontamento',
        description: err?.message || 'Verifique as informações fornecidas.',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[94vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="p-2 bg-amber-50 text-amber-700 rounded-lg">
              <DollarSign className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle className="text-base font-bold text-slate-900">
                {entryToEdit ? 'Editar Apontamento de Custo' : 'Apontar Despesa / Custo no Projeto'}
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Projeto: <strong className="text-slate-800">{project.nome}</strong> (
                {project.codigo || 'S/C'}) — {project.status.toUpperCase()}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {/* Seletor de Tipo de Apontamento (3 Vias) */}
        {!entryToEdit && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setTipo('material_nf')
                setCategoria('Materiais NF')
              }}
              className={`p-3 rounded-lg border text-left transition-all flex items-start gap-2.5 ${
                tipo === 'material_nf'
                  ? 'border-teal-600 bg-teal-50/70 text-teal-900 shadow-xs'
                  : 'border-slate-200 hover:border-slate-300 text-slate-700 bg-white'
              }`}
            >
              <Receipt
                className={`h-4 w-4 shrink-0 mt-0.5 ${
                  tipo === 'material_nf' ? 'text-teal-600' : 'text-slate-400'
                }`}
              />
              <div>
                <div className="font-bold text-xs">Materiais de Nota Fiscal</div>
                <div className="text-[10px] text-slate-500 leading-tight mt-0.5">
                  Alocação total ou parcial de itens de notas fiscais do sistema.
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setTipo('mao_de_obra')
                setCategoria('Mão de Obra')
              }}
              className={`p-3 rounded-lg border text-left transition-all flex items-start gap-2.5 ${
                tipo === 'mao_de_obra'
                  ? 'border-teal-600 bg-teal-50/70 text-teal-900 shadow-xs'
                  : 'border-slate-200 hover:border-slate-300 text-slate-700 bg-white'
              }`}
            >
              <Users
                className={`h-4 w-4 shrink-0 mt-0.5 ${
                  tipo === 'mao_de_obra' ? 'text-teal-600' : 'text-slate-400'
                }`}
              />
              <div>
                <div className="font-bold text-xs">Mão de Obra / Equipe</div>
                <div className="text-[10px] text-slate-500 leading-tight mt-0.5">
                  Múltiplos colaboradores, dias e cálculo: salário + encargos + combustível.
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setTipo('outro_direto')
                setCategoria('Frete & Logística')
              }}
              className={`p-3 rounded-lg border text-left transition-all flex items-start gap-2.5 ${
                tipo === 'outro_direto'
                  ? 'border-teal-600 bg-teal-50/70 text-teal-900 shadow-xs'
                  : 'border-slate-200 hover:border-slate-300 text-slate-700 bg-white'
              }`}
            >
              <Layers
                className={`h-4 w-4 shrink-0 mt-0.5 ${
                  tipo === 'outro_direto' ? 'text-teal-600' : 'text-slate-400'
                }`}
              />
              <div>
                <div className="font-bold text-xs">Outros Custos Diretos</div>
                <div className="text-[10px] text-slate-500 leading-tight mt-0.5">
                  Fretes, materiais extras, terceiros, locações ou despesas avulsas.
                </div>
              </div>
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 pt-1 text-xs">
          {/* ========================================================================= */}
          {/* VIA A: MATERIAIS DE NOTA FISCAL */}
          {/* ========================================================================= */}
          {tipo === 'material_nf' && (
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-3.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
                  <Receipt className="h-4 w-4 text-teal-700" />
                  Seleção da Nota Fiscal de Entrada / Compra
                </span>
                <Badge
                  variant="outline"
                  className="text-[10px] border-teal-300 text-teal-700 bg-teal-50"
                >
                  Sem baixa automática de estoque
                </Badge>
              </div>

              {/* Busca e seleção da Nota Fiscal */}
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <div className="relative flex-1">
                    <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
                    <Input
                      placeholder="Filtrar por número da nota, fornecedor ou chave..."
                      value={filtroNf}
                      onChange={(e) => setFiltroNf(e.target.value)}
                      className="h-8 pl-8 text-xs"
                    />
                  </div>
                </div>

                <select
                  value={selectedInvoiceId}
                  onChange={(e) => {
                    setSelectedInvoiceId(e.target.value)
                    setSelectedItemCodigo('')
                  }}
                  className="w-full h-9 rounded-md border border-slate-300 bg-white px-3 text-xs"
                  required
                >
                  <option value="">Selecione uma Nota Fiscal...</option>
                  {filteredInvoices.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      NF #{inv.numero_nota} - {inv.emitente_nome} (Total:{' '}
                      {formatCurrency(inv.valor_total)})
                      {inv.data_emissao ? ` - ${formatDate(inv.data_emissao)}` : ''}
                    </option>
                  ))}
                </select>
              </div>

              {/* Seleção do Item da Nota Fiscal Selecionada */}
              {selectedInvoice && (
                <div className="space-y-2 pt-1 border-t border-slate-200">
                  <label className="font-semibold text-slate-700">Item da Nota a Alocar *</label>
                  {selectedInvoice.itens_json && selectedInvoice.itens_json.length > 0 ? (
                    <select
                      value={selectedItemCodigo}
                      onChange={(e) => setSelectedItemCodigo(e.target.value)}
                      className="w-full h-9 rounded-md border border-slate-300 bg-white px-3 text-xs"
                      required
                    >
                      <option value="">Selecione o item da nota fiscal...</option>
                      {selectedInvoice.itens_json.map((it, idx) => (
                        <option key={idx} value={it.codigo || it.descricao}>
                          [{it.codigo}] {it.descricao} — Qtd: {it.quantidade} {it.unidade || 'un'} —
                          Total: {formatCurrency(it.subtotal)}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="p-2 bg-amber-50 text-amber-800 rounded border border-amber-200 text-xs">
                      Esta nota fiscal não possui itens cadastrados em seu registro.
                    </div>
                  )}
                </div>
              )}

              {/* Rastreabilidade e Saldo de Alocação do Item */}
              {allocationSummary && selectedItem && (
                <div className="p-3 bg-white rounded-lg border border-teal-200 space-y-2 shadow-2xs">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800">
                      Rastreabilidade do Item da Nota
                    </span>
                    <Badge
                      className={
                        allocationSummary.quantidadeRestante <= 0
                          ? 'bg-rose-100 text-rose-800 border-rose-300'
                          : 'bg-emerald-100 text-emerald-800 border-emerald-300'
                      }
                    >
                      {allocationSummary.quantidadeRestante <= 0
                        ? 'Item 100% Alocado'
                        : `Disponível: ${allocationSummary.quantidadeRestante} ${selectedItem.unidade || 'un'}`}
                    </Badge>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] pt-1">
                    <div className="p-2 bg-slate-50 rounded">
                      <span className="text-slate-500 block">Total na Nota:</span>
                      <strong className="text-slate-800">
                        {allocationSummary.quantidadeTotalNota} {selectedItem.unidade || 'un'} (
                        {formatCurrency(allocationSummary.valorTotalNota)})
                      </strong>
                    </div>

                    <div className="p-2 bg-slate-50 rounded">
                      <span className="text-slate-500 block">Já Alocado (Outros):</span>
                      <strong className="text-amber-800">
                        {allocationSummary.quantidadeAlocada} {selectedItem.unidade || 'un'} (
                        {formatCurrency(allocationSummary.valorAlocado)})
                      </strong>
                    </div>

                    <div className="p-2 bg-slate-50 rounded">
                      <span className="text-slate-500 block">Saldo Restante:</span>
                      <strong className="text-emerald-700">
                        {allocationSummary.quantidadeRestante} {selectedItem.unidade || 'un'} (
                        {formatCurrency(allocationSummary.valorRestante)})
                      </strong>
                    </div>

                    <div className="p-2 bg-slate-50 rounded">
                      <span className="text-slate-500 block">Preço Unitário:</span>
                      <strong className="text-slate-800">
                        {formatCurrency(
                          selectedItem.preco_unitario ||
                            (selectedItem.quantidade > 0
                              ? selectedItem.subtotal / selectedItem.quantidade
                              : 0),
                        )}
                      </strong>
                    </div>
                  </div>

                  {/* Modo de Alocação: Total ou Parcial */}
                  <div className="pt-2 flex items-center justify-between border-t border-slate-100">
                    <span className="font-medium text-slate-700">Modo de Apontamento:</span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setModoAlocacao('total')
                          setQuantidadeAlocada(allocationSummary.quantidadeRestante)
                          setValor(Number(allocationSummary.valorRestante.toFixed(2)))
                        }}
                        className={`px-2.5 py-1 rounded text-xs font-semibold border ${
                          modoAlocacao === 'total'
                            ? 'bg-teal-700 text-white border-teal-700'
                            : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        Alocar Todo o Saldo Restante
                      </button>
                      <button
                        type="button"
                        onClick={() => setModoAlocacao('parcial')}
                        className={`px-2.5 py-1 rounded text-xs font-semibold border ${
                          modoAlocacao === 'parcial'
                            ? 'bg-teal-700 text-white border-teal-700'
                            : 'bg-white text-slate-700 border-slate-200'
                        }`}
                      >
                        Alocar Parcialmente (Fração)
                      </button>
                    </div>
                  </div>

                  {modoAlocacao === 'parcial' && (
                    <div className="grid grid-cols-2 gap-3 pt-2">
                      <div>
                        <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                          Quantidade a Alocar para este Projeto ({selectedItem.unidade || 'un'}) *
                        </label>
                        <Input
                          type="number"
                          step="0.01"
                          min="0.01"
                          max={allocationSummary.quantidadeRestante}
                          value={quantidadeAlocada}
                          onChange={(e) =>
                            handleQuantidadeAlocadaChange(
                              e.target.value === '' ? '' : Number(e.target.value),
                            )
                          }
                          className="h-8 text-xs font-bold font-mono"
                          required
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                          Valor Proporcional Resultante (R$) *
                        </label>
                        <Input
                          type="number"
                          step="0.01"
                          min="0"
                          value={valor}
                          onChange={(e) =>
                            setValor(e.target.value === '' ? '' : Number(e.target.value))
                          }
                          className="h-8 text-xs font-bold font-mono"
                          required
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ========================================================================= */}
          {/* VIA B: MÃO DE OBRA / EQUIPE DA OBRA (MULTI-COLABORADOR E MULTI-DIAS) */}
          {/* ========================================================================= */}
          {tipo === 'mao_de_obra' && (
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-3.5">
              {/* Cabeçalho explicativo da fórmula */}
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-2 border-b border-slate-200">
                <div className="flex items-center gap-2">
                  <div className="p-1.5 bg-teal-100 text-teal-800 rounded">
                    <Users className="h-4 w-4" />
                  </div>
                  <div>
                    <span className="font-bold text-slate-800 text-xs">
                      Equipe da Obra / Apontamento de Mão de Obra
                    </span>
                    <p className="text-[11px] text-slate-500">
                      Fórmula de custo:{' '}
                      <strong>
                        (Salário + Encargos médios + Combustível ida/volta casa→cliente) × Dias
                      </strong>
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setShowConfigAvancadaMo((s) => !s)}
                    className="h-7 text-[11px] text-slate-600 gap-1 border-slate-300"
                  >
                    <Calculator className="h-3 w-3 text-teal-600" />
                    {showConfigAvancadaMo
                      ? 'Ocultar Parâmetros da Fórmula'
                      : 'Ajustar Encargos & Combustível'}
                  </Button>
                </div>
              </div>

              {/* Painel expansível de parâmetros de encargos e combustível */}
              {showConfigAvancadaMo && (
                <div className="p-3 bg-white rounded-lg border border-slate-200 space-y-2 shadow-2xs text-xs animate-in fade-in duration-150">
                  <div className="flex items-center justify-between pb-1 border-b border-slate-100">
                    <span className="font-semibold text-slate-800 text-[11px] flex items-center gap-1.5">
                      <Fuel className="h-3.5 w-3.5 text-amber-600" />
                      Parâmetros Globais do Cálculo (editáveis com padrões automáticos)
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setGlobalEncargosPercentual(DEFAULT_ENCARGOS_PERCENTUAL)
                        setGlobalConsumoKmL(fleetAverages.consumoMedioKmL)
                        setGlobalPrecoLitro(fleetAverages.precoMedioLitro)
                        handleRecalculateCrew(
                          DEFAULT_ENCARGOS_PERCENTUAL,
                          fleetAverages.consumoMedioKmL,
                          fleetAverages.precoMedioLitro,
                        )
                      }}
                      className="h-6 text-[10px] text-slate-500 hover:text-teal-700 gap-1"
                    >
                      <RefreshCw className="h-3 w-3" /> Restaurar Padrões
                    </Button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
                    <div>
                      <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                        Custo Médio de Encargos (% sobre diária CLT)
                      </label>
                      <div className="flex items-center gap-1">
                        <Input
                          type="number"
                          step="0.5"
                          min="0"
                          max="200"
                          value={globalEncargosPercentual}
                          onChange={(e) => {
                            const val = Number(e.target.value) || 0
                            setGlobalEncargosPercentual(val)
                            handleRecalculateCrew(val, globalConsumoKmL, globalPrecoLitro)
                          }}
                          className="h-8 text-xs font-mono font-bold"
                        />
                        <span className="text-slate-500 font-bold text-xs">%</span>
                      </div>
                      <span className="text-[10px] text-slate-400 leading-tight block mt-0.5">
                        Padrão: 68% (FGTS, INSS, 13º, férias + 1/3, rescisão). Isento para
                        Contratado/PJ.
                      </span>
                    </div>

                    <div>
                      <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                        Consumo Médio da Frota (km / litro)
                      </label>
                      <div className="flex items-center gap-1">
                        <Input
                          type="number"
                          step="0.1"
                          min="1"
                          value={globalConsumoKmL}
                          onChange={(e) => {
                            const val = Number(e.target.value) || 10
                            setGlobalConsumoKmL(val)
                            handleRecalculateCrew(globalEncargosPercentual, val, globalPrecoLitro)
                          }}
                          className="h-8 text-xs font-mono font-bold"
                        />
                        <span className="text-slate-500 text-[11px] whitespace-nowrap">km/l</span>
                      </div>
                      <span className="text-[10px] text-slate-400 leading-tight block mt-0.5">
                        Média apurada nos abastecimentos da frota: {fleetAverages.consumoMedioKmL}{' '}
                        km/l.
                      </span>
                    </div>

                    <div>
                      <label className="text-[11px] font-semibold text-slate-700 block mb-1">
                        Preço Médio do Combustível (R$ / litro)
                      </label>
                      <div className="flex items-center gap-1">
                        <span className="text-slate-500 text-xs font-bold">R$</span>
                        <Input
                          type="number"
                          step="0.01"
                          min="1"
                          value={globalPrecoLitro}
                          onChange={(e) => {
                            const val = Number(e.target.value) || 5.89
                            setGlobalPrecoLitro(val)
                            handleRecalculateCrew(globalEncargosPercentual, globalConsumoKmL, val)
                          }}
                          className="h-8 text-xs font-mono font-bold"
                        />
                      </div>
                      <span className="text-[10px] text-slate-400 leading-tight block mt-0.5">
                        Preço médio apurado na frota:{' '}
                        {formatCurrency(fleetAverages.precoMedioLitro)}/l.
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Barra de Adição de Colaborador */}
              <div className="p-3 bg-white rounded-lg border border-slate-200 space-y-2">
                <span className="font-semibold text-slate-800 text-xs block">
                  Adicionar Colaborador à Equipe da Obra:
                </span>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <div className="sm:col-span-6">
                    <select
                      value={colaboradorToAdd}
                      onChange={(e) => setColaboradorToAdd(e.target.value)}
                      className="w-full h-9 rounded-md border border-slate-300 bg-white px-2.5 text-xs"
                    >
                      <option value="">Selecione o Colaborador...</option>
                      {employees.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.nome} — {emp.cargo || 'Sem cargo'} ({emp.tipo_contrato || 'CLT'} •
                          Salário: {formatCurrency(emp.salario_base || 0)})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-3">
                    <div className="relative">
                      <Input
                        type="text"
                        placeholder="Ex.: 2,5 dias"
                        value={diasToAdd}
                        onChange={(e) => setDiasToAdd(e.target.value)}
                        className="h-9 text-xs font-mono font-bold pl-2 pr-12"
                        title="Aceita números inteiros ou fracionados com vírgula ou ponto (ex.: 2,5; 3,5)"
                      />
                      <span className="absolute right-2.5 top-2.5 text-[10px] font-medium text-slate-400 pointer-events-none">
                        dias
                      </span>
                    </div>
                  </div>

                  <div className="sm:col-span-3">
                    <Button
                      type="button"
                      onClick={handleAddCrewMember}
                      className="w-full h-9 bg-teal-700 hover:bg-teal-800 text-white font-medium text-xs gap-1"
                    >
                      <Plus className="h-4 w-4" /> Adicionar na Equipe
                    </Button>
                  </div>
                </div>
              </div>

              {/* Tabela de Colaboradores Indicados na Obra */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800 text-xs flex items-center gap-1.5">
                    <Briefcase className="h-3.5 w-3.5 text-teal-700" />
                    Colaboradores da Obra ({crewList.length})
                  </span>
                  {projectCustomer?.latitude ? (
                    <Badge
                      variant="outline"
                      className="text-[10px] bg-emerald-50 text-emerald-800 border-emerald-200 flex items-center gap-1"
                    >
                      <MapPin className="h-3 w-3" /> Cliente geolocalizado:{' '}
                      {projectCustomer.nome_fantasia || projectCustomer.nome_razao}
                    </Badge>
                  ) : (
                    <Badge
                      variant="outline"
                      className="text-[10px] bg-slate-50 text-slate-500 border-slate-200 flex items-center gap-1"
                    >
                      <MapPin className="h-3 w-3" /> Cliente sem GPS — distância editável por
                      colaborador
                    </Badge>
                  )}
                </div>

                {crewList.length === 0 ? (
                  <div className="p-6 text-center border-2 border-dashed border-slate-200 rounded-lg bg-white space-y-1">
                    <Users className="h-8 w-8 text-slate-300 mx-auto" />
                    <p className="font-semibold text-slate-700 text-xs">
                      Nenhum colaborador na equipe ainda
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Selecione acima um ou mais colaboradores e indique os dias de atividade de
                      cada um (números inteiros ou fracionados).
                    </p>
                  </div>
                ) : (
                  <div className="border border-slate-200 rounded-lg overflow-x-auto bg-white shadow-2xs">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-100 text-slate-600 font-semibold border-b border-slate-200 text-[11px]">
                        <tr>
                          <th className="px-3 py-2">Colaborador / Cargo</th>
                          <th className="px-2.5 py-2 text-right">Salário / Dia</th>
                          <th className="px-2.5 py-2 text-right">Encargos / Dia</th>
                          <th className="px-2.5 py-2 text-center">Dist. Ida/Volta</th>
                          <th className="px-2.5 py-2 text-right">Combustível / Dia</th>
                          <th className="px-2.5 py-2 text-right bg-teal-50/60 text-teal-900">
                            Diária Total
                          </th>
                          <th className="px-2.5 py-2 text-center min-w-[90px]">Dias de Obra</th>
                          <th className="px-3 py-2 text-right font-bold text-slate-900">
                            Total Obra (R$)
                          </th>
                          <th className="px-2 py-2 text-center w-8">Ação</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {crewList.map((m) => (
                          <tr key={m.id} className="hover:bg-slate-50/70 transition-colors">
                            {/* Colaborador & Cargo */}
                            <td className="px-3 py-2.5">
                              <div className="font-bold text-slate-900 leading-tight">
                                {m.funcionarioNome}
                              </div>
                              <div className="text-[10px] text-slate-500 flex items-center gap-1 mt-0.5">
                                <span>{m.cargo || 'Equipe'}</span>
                                <Badge
                                  variant="outline"
                                  className="text-[9px] px-1 py-0 h-4 border-slate-200 text-slate-600"
                                >
                                  {m.tipoContrato}
                                </Badge>
                              </div>
                            </td>

                            {/* Salário diário */}
                            <td className="px-2.5 py-2.5 text-right font-mono text-[11px]">
                              <span className="text-slate-800">
                                {formatCurrency(m.salarioDiario)}
                              </span>
                              <span className="text-[9px] text-slate-400 block">
                                Base: {formatCurrency(m.salarioMensal)}/mês
                              </span>
                            </td>

                            {/* Encargos diários */}
                            <td className="px-2.5 py-2.5 text-right font-mono text-[11px]">
                              <span className="text-slate-800">
                                {formatCurrency(m.encargosDiarios)}
                              </span>
                              <span className="text-[9px] text-slate-400 block">
                                {m.tipoContrato === 'Contratado' || m.tipoContrato === 'PJ'
                                  ? 'Isento'
                                  : `${m.percentualEncargos}%`}
                              </span>
                            </td>

                            {/* Distância em km ida e volta (editável) */}
                            <td className="px-2.5 py-2.5 text-center">
                              <div className="flex items-center justify-center gap-1">
                                <Input
                                  type="text"
                                  value={m.distanciaKmIdaVolta}
                                  onChange={(e) => handleUpdateCrewDistancia(m.id, e.target.value)}
                                  className="h-7 w-16 text-center text-xs font-mono font-bold px-1"
                                  title="Distância ida e volta em km (calculada por GPS ou informada manualmente)"
                                />
                                <span className="text-[10px] text-slate-500">km</span>
                              </div>
                              {m.hasCoordinates ? (
                                <span className="text-[9px] text-emerald-600 block mt-0.5">
                                  GPS casa→cliente
                                </span>
                              ) : (
                                <span className="text-[9px] text-slate-400 block mt-0.5">
                                  Manual
                                </span>
                              )}
                            </td>

                            {/* Combustível diário */}
                            <td className="px-2.5 py-2.5 text-right font-mono text-[11px]">
                              <span className="text-slate-800">
                                {formatCurrency(m.combustivelDiario)}
                              </span>
                              <span className="text-[9px] text-slate-400 block">
                                {m.consumoKmL}km/l • {formatCurrency(m.precoLitroCombustivel)}/l
                              </span>
                            </td>

                            {/* Diária total (Salário + Encargos + Combustível) */}
                            <td className="px-2.5 py-2.5 text-right font-mono font-bold text-teal-800 bg-teal-50/40">
                              {formatCurrency(m.custoDiarioTotal)}
                              <span className="text-[9px] font-normal text-teal-600 block">
                                por dia
                              </span>
                            </td>

                            {/* Dias de atividade (aceita decimais: 2,5 ou 2.5) */}
                            <td className="px-2.5 py-2.5 text-center">
                              <Input
                                type="text"
                                value={m.diasInput}
                                onChange={(e) => handleUpdateCrewDias(m.id, e.target.value)}
                                className="h-7 w-20 text-center font-bold font-mono text-xs mx-auto border-teal-300 focus:border-teal-500"
                                placeholder="Ex.: 2,5"
                                title="Aceita números inteiros ou fracionados com vírgula ou ponto (ex.: 2,5; 3,5)"
                                required
                              />
                              <span className="text-[9px] text-slate-400 block mt-0.5">
                                {m.dias} dia(s) • {Math.round(m.dias * 8 * 10) / 10}h
                              </span>
                            </td>

                            {/* Custo Total Colaborador */}
                            <td className="px-3 py-2.5 text-right font-mono font-bold text-slate-900 text-xs">
                              {formatCurrency(m.custoTotalColaborador)}
                            </td>

                            {/* Ações */}
                            <td className="px-2 py-2.5 text-center">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                onClick={() => handleRemoveCrewMember(m.id)}
                                className="h-6 w-6 text-slate-400 hover:text-rose-600"
                                title="Remover colaborador da equipe"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>

                      {/* Linha de Totais da Equipe */}
                      <tfoot className="bg-slate-100 font-bold border-t border-slate-200 text-slate-900">
                        <tr>
                          <td className="px-3 py-2.5 text-xs">
                            Total da Equipe ({crewTotals.totalMembros} membros)
                          </td>
                          <td className="px-2.5 py-2.5 text-right font-mono text-[11px] text-slate-700">
                            {formatCurrency(crewTotals.totalSalario)}
                          </td>
                          <td className="px-2.5 py-2.5 text-right font-mono text-[11px] text-slate-700">
                            {formatCurrency(crewTotals.totalEncargos)}
                          </td>
                          <td
                            colSpan={2}
                            className="px-2.5 py-2.5 text-right font-mono text-[11px] text-slate-700"
                          >
                            Combustível: {formatCurrency(crewTotals.totalCombustivel)}
                          </td>
                          <td className="px-2.5 py-2.5 text-right font-mono text-teal-900 bg-teal-100/50">
                            —
                          </td>
                          <td className="px-2.5 py-2.5 text-center font-mono text-xs">
                            {crewTotals.totalDias} dias totais
                          </td>
                          <td className="px-3 py-2.5 text-right font-mono text-sm text-teal-800">
                            {formatCurrency(crewTotals.totalCusto)}
                          </td>
                          <td className="px-2 py-2.5"></td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}
              </div>

              {/* Card Resumo da Composição do Custo de Mão de Obra */}
              {crewList.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 p-2.5 bg-teal-50/70 border border-teal-200 rounded-lg text-xs">
                  <div>
                    <span className="text-[10px] text-teal-700 block">
                      Salários Diários Alocados:
                    </span>
                    <strong className="text-teal-900 font-mono">
                      {formatCurrency(crewTotals.totalSalario)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-teal-700 block">
                      Encargos Médios ({globalEncargosPercentual}%):
                    </span>
                    <strong className="text-teal-900 font-mono">
                      {formatCurrency(crewTotals.totalEncargos)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-teal-700 block">
                      Combustível Deslocamentos:
                    </span>
                    <strong className="text-teal-900 font-mono">
                      {formatCurrency(crewTotals.totalCombustivel)}
                    </strong>
                  </div>
                  <div>
                    <span className="text-[10px] text-teal-700 block font-bold">
                      Custo Total Mão de Obra:
                    </span>
                    <strong className="text-teal-900 text-sm font-mono font-extrabold">
                      {formatCurrency(crewTotals.totalCusto)}
                    </strong>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ========================================================================= */}
          {/* VIA C: OUTROS CUSTOS DIRETOS */}
          {/* ========================================================================= */}
          {tipo === 'outro_direto' && (
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
              <span className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
                <Layers className="h-4 w-4 text-teal-700" />
                Lançamento Livre de Custo Direto
              </span>
              <p className="text-[11px] text-slate-500">
                Despesas avulsas decorrentes da obra ou projeto (fretes, refeições de equipe,
                materiais adquiridos em balcão/extras, caçambas, locação de andaimes ou ferramentas
                especiais).
              </p>
            </div>
          )}

          {/* ========================================================================= */}
          {/* CAMPOS COMUNS A TODOS OS TIPOS (DATA, VALOR, CATEGORIA, DESCRICAO) */}
          {/* ========================================================================= */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Data do Custo *</label>
              <Input
                type="date"
                value={data}
                onChange={(e) => setData(e.target.value)}
                className="h-9 text-xs"
                required
              />
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Categoria do Custo *</label>
              <select
                value={categoria}
                onChange={(e) => setCategoria(e.target.value)}
                className="w-full h-9 rounded-md border border-slate-300 bg-white px-3 text-xs"
                required
              >
                <option value="Mão de Obra">Mão de Obra (Equipe / Diárias)</option>
                <option value="Materiais NF">Materiais NF</option>
                <option value="Materiais Extras">Materiais Extras (Balcão / Emergencial)</option>
                <option value="Frete & Logística">Frete &amp; Logística</option>
                <option value="Serviços Terceirizados">Serviços Terceirizados</option>
                <option value="Locação de Equipamentos">Locação de Equipamentos / Andaimes</option>
                <option value="Atendimento em Garantia">Atendimento em Garantia (Pós-Obra)</option>
                <option value="Outros">Outros</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700">Valor Final a Apontar (R$) *</label>
              <Input
                type="number"
                step="0.01"
                min="0"
                placeholder="0,00"
                value={valor}
                readOnly={tipo === 'mao_de_obra'}
                onChange={(e) => setValor(e.target.value === '' ? '' : Number(e.target.value))}
                className={`h-9 text-xs font-mono font-bold ${
                  tipo === 'mao_de_obra'
                    ? 'bg-teal-50 text-teal-900 border-teal-300'
                    : 'text-slate-900 bg-white'
                }`}
                required
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="font-semibold text-slate-700">Descrição do Custo Apontado *</label>
            <Input
              placeholder="Ex.: Equipe de instalação: 2 técnicos por 2,5 dias na obra"
              value={descricao}
              onChange={(e) => setDescricao(e.target.value)}
              className="h-9 text-xs"
              required
            />
          </div>

          <div className="space-y-1">
            <label className="font-semibold text-slate-700">Observações Adicionais</label>
            <textarea
              rows={2}
              placeholder="Detalhes sobre a aplicação na obra, justificativa de horas/dias extras, etc."
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              className="w-full rounded-md border border-slate-300 bg-white p-2.5 text-xs"
            />
          </div>

          <DialogFooter className="pt-2 gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={saving}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={saving}
              className="bg-teal-700 hover:bg-teal-800 text-white font-medium"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : null}
              {entryToEdit ? 'Atualizar Apontamento' : 'Confirmar Apontamento no Projeto'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
