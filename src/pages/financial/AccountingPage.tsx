import React, { useState, useEffect, useMemo, useCallback } from 'react'
import {
  FileText,
  Plus,
  DollarSign,
  Package,
  Wrench,
  Trash2,
  Edit2,
  AlertCircle,
  Search,
  Sparkles,
  TrendingUp,
  RefreshCw,
  Receipt,
  FileCheck2,
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import { useAuth } from '@/contexts/AuthContext'
import { SearchCheck } from 'lucide-react'
import { accountingService, type MonthSummary } from '@/services/accountingService'
import { downloadContabXlsx } from '@/services/contabCanceladasXlsx'
import type { ContabCsvLinha } from '@/services/contabCanceladasCsv'
import { FileDown, Ban as BanIcon, CheckCircle2 as CheckCircleIcon, PencilLine } from 'lucide-react'
import { ProcessedInvoicesModal } from '@/components/financial/ProcessedInvoicesModal'
import { DriveAccountingImportModal } from '@/components/financial/DriveAccountingImportModal'
import { FolderSearch } from 'lucide-react'
import {
  carregarNotasDoPeriodo,
  type NotasDoPeriodo,
  type NotaContabilRow,
} from '@/services/notasFiscaisContabilidadeService'
import type {
  AccountingInvoiceModel,
  AccountingInvoiceInput,
  AccountingInvoiceTipo,
} from '@/types/erp'

type PeriodPreset = 'mes' | 'trimestre' | 'semestre' | 'ano' | 'personalizado'

export default function AccountingPage() {
  const { toast } = useToast()
  const { isAdmin, isGestor } = useAuth()

  // Lançamentos manuais (Card 2) e loading
  const [invoices, setInvoices] = useState<AccountingInvoiceModel[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  // Notas fiscais lidas DIRETO da coleção `invoices` (fonte de verdade) — Card 1
  const [notas, setNotas] = useState<NotasDoPeriodo>({
    vivas: [],
    canceladas: [],
    operacaoNaoRealizada: [],
    manuais: [],
  } as NotasDoPeriodo)

  // Filtros de visualização da listagem
  const [filterTipo, setFilterTipo] = useState<string>('todos')
  const [filterCompetencia, setFilterCompetencia] = useState<string>('todas')
  const [searchQuery, setSearchQuery] = useState<string>('')

  // Filtro do Resumo por Período
  const now = new Date()
  const currentYear = now.getFullYear()
  const currentMonth = now.getMonth() + 1 // 1..12

  const [resumoPeriodo, setResumoPeriodo] = useState<PeriodPreset>('ano')
  const [resumoAno, setResumoAno] = useState<number>(currentYear)
  const [resumoMes, setResumoMes] = useState<number>(currentMonth)
  const [resumoTrimestre, setResumoTrimestre] = useState<number>(Math.ceil(currentMonth / 3))
  const [resumoSemestre, setResumoSemestre] = useState<number>(currentMonth <= 6 ? 1 : 2)
  const [dataInicioPersonalizada, setDataInicioPersonalizada] = useState<string>(
    `${currentYear}-01-01`,
  )
  const [dataFimPersonalizada, setDataFimPersonalizada] = useState<string>(`${currentYear}-12-31`)

  // Estado do Modal de Criação / Edição
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingInvoice, setEditingInvoice] = useState<AccountingInvoiceModel | null>(null)
  const [submitting, setSubmitting] = useState(false)

  // Form state
  const [formData, setFormData] = useState<{
    competencia: string
    data_emissao: string
    tipo: AccountingInvoiceTipo
    numero_nota: string
    valor_total: string
    cliente: string
    observacao: string
  }>({
    competencia: `${currentYear}-${String(currentMonth).padStart(2, '0')}`,
    data_emissao: now.toISOString().split('T')[0],
    tipo: 'servico',
    numero_nota: '',
    valor_total: '',
    cliente: '',
    observacao: '',
  })

  // Estado de confirmação de exclusão
  const [deletingInvoice, setDeletingInvoice] = useState<AccountingInvoiceModel | null>(null)
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)

  // Estado do modal de consulta de notas processadas pelo sistema
  const [processedModalOpen, setProcessedModalOpen] = useState(false)
  const [processedCompetencia, setProcessedCompetencia] = useState<string>('')
  const [processedLabelMes, setProcessedLabelMes] = useState<string>('')

  // Estado do modal de importação do Google Drive
  const [driveImportModalOpen, setDriveImportModalOpen] = useState(false)

  // Janela de competências do Resumo por Período (para a leitura direta das notas)
  const [competenciaInicio, setCompetenciaInicio] = useState<string>(`${currentYear}-01`)
  const [competenciaFim, setCompetenciaFim] = useState<string>(`${currentYear}-12`)

  // Carregar dados
  const loadData = useCallback(async () => {
    try {
      // Card 2 — lançamentos manuais (accountingService como sempre: origem manual,
      // drive_import e sistema-não-REC). As NOTAS FISCAIS do Card 1 vêm da leitura
      // direta de `invoices` (bloco abaixo) — nunca mais da camada derivada.
      const records = await accountingService.listAll()
      setInvoices(records)
    } catch (err: any) {
      console.error('Erro ao carregar lançamentos contábeis:', err)
      toast({
        title: 'Erro ao carregar dados',
        description: 'Não foi possível carregar os registros de notas da Contabilidade.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [toast])

  // Leitura DIRETA das notas fiscais (coleção invoices) da janela de competências
  // do Resumo — viva a cada abertura/troca de período/Atualizar, sem cache.
  const loadNotas = useCallback(async () => {
    if (!competenciaInicio || !competenciaFim || competenciaFim < competenciaInicio) {
      setNotas({
        vivas: [],
        canceladas: [],
        operacaoNaoRealizada: [],
        manuais: [],
      } as NotasDoPeriodo)
      return
    }
    try {
      const resultado = await carregarNotasDoPeriodo(competenciaInicio, competenciaFim)
      setNotas(resultado)
    } catch (err) {
      console.error('Erro ao ler notas fiscais (fonte direta):', err)
      setNotas({
        vivas: [],
        canceladas: [],
        operacaoNaoRealizada: [],
        manuais: [],
      } as NotasDoPeriodo)
    }
  }, [competenciaInicio, competenciaFim])

  useEffect(() => {
    loadData()
  }, [loadData])

  // Cada abertura/troca de período/Atualizar refaz a leitura direta das notas
  useEffect(() => {
    loadNotas()
  }, [loadNotas])

  const handleRefresh = async () => {
    setRefreshing(true)
    await Promise.all([loadData(), loadNotas()])
  }

  // Abre o modal de consulta de notas processadas pelo sistema em um mês
  const handleOpenProcessedModal = (competencia: string, labelMes?: string) => {
    setProcessedCompetencia(competencia)
    if (labelMes) {
      setProcessedLabelMes(labelMes)
    } else {
      const [anoStr, mesStr] = competencia.split('-')
      const mesNum = parseInt(mesStr, 10)
      setProcessedLabelMes(`${accountingService.monthNames[mesNum - 1]}/${anoStr}`)
    }
    setProcessedModalOpen(true)
  }

  // Prepara modal para novo lançamento (opcionalmente com competência pré-selecionada)
  const handleOpenNewModal = (prefillCompetencia?: string) => {
    const comp = prefillCompetencia || `${currentYear}-${String(currentMonth).padStart(2, '0')}`

    // Tenta sugerir uma data padrão coerente com a competência
    const [compAno, compMes] = comp.split('-')
    const suggestedDay =
      compAno === String(currentYear) && compMes === String(currentMonth).padStart(2, '0')
        ? String(now.getDate()).padStart(2, '0')
        : '15'
    const suggestedDate = `${compAno}-${compMes}-${suggestedDay}`

    setEditingInvoice(null)
    setFormData({
      competencia: comp,
      data_emissao: suggestedDate,
      tipo: 'servico',
      numero_nota: '',
      valor_total: '',
      cliente: '',
      observacao: '',
    })
    setIsModalOpen(true)
  }

  // Recebe item do modal de notas processadas para lançar no resumo (pré-preenchido, somente leitura na origem)
  const handleRequestCreateManualFromProcessed = (item: {
    tipo: 'produto' | 'servico'
    numeroNota: string
    cliente: string
    valor: number
    dataEmissao: string
    observacao: string
  }) => {
    // Fecha o modal de consulta e abre o formulário de lançamento com os dados preenchidos
    setProcessedModalOpen(false)
    setEditingInvoice(null)

    // Extrai competência da data de emissão informada
    const comp =
      item.dataEmissao.slice(0, 7) ||
      processedCompetencia ||
      `${currentYear}-${String(currentMonth).padStart(2, '0')}`

    setFormData({
      competencia: comp,
      data_emissao: item.dataEmissao || `${comp}-01`,
      tipo: item.tipo,
      numero_nota: item.numeroNota,
      valor_total: String(item.valor.toFixed(2)),
      cliente: item.cliente,
      observacao: item.observacao,
    })
    setIsModalOpen(true)
  }

  // Prepara modal para edição
  const handleOpenEditModal = (inv: AccountingInvoiceModel) => {
    setEditingInvoice(inv)
    setFormData({
      competencia: inv.competencia,
      data_emissao: inv.data_emissao ? inv.data_emissao.split(' ')[0] : '',
      tipo: inv.tipo,
      numero_nota: inv.numero_nota,
      valor_total: String(inv.valor_total || ''),
      cliente: inv.cliente || '',
      observacao: inv.observacao || '',
    })
    setIsModalOpen(true)
  }

  // Salvar (criar ou editar)
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!formData.competencia) {
      toast({
        title: 'Atenção',
        description: 'Informe o mês/ano de competência.',
        variant: 'destructive',
      })
      return
    }
    if (!formData.numero_nota.trim()) {
      toast({
        title: 'Atenção',
        description: 'Informe o número da nota fiscal.',
        variant: 'destructive',
      })
      return
    }
    const val = Number(formData.valor_total.replace(',', '.'))
    if (isNaN(val) || val <= 0) {
      toast({
        title: 'Atenção',
        description: 'Informe um valor total válido e positivo.',
        variant: 'destructive',
      })
      return
    }

    setSubmitting(true)
    try {
      const input: AccountingInvoiceInput = {
        competencia: formData.competencia,
        data_emissao: formData.data_emissao,
        tipo: formData.tipo,
        numero_nota: formData.numero_nota.trim(),
        valor_total: val,
        cliente: formData.cliente.trim(),
        observacao: formData.observacao.trim(),
      }

      if (editingInvoice) {
        await accountingService.update(editingInvoice.id, input)
        toast({
          title: 'Lançamento atualizado',
          description: `Nota fiscal nº ${input.numero_nota} atualizada com sucesso.`,
        })
      } else {
        await accountingService.create(input)
        toast({
          title: 'Lançamento registrado',
          description: `Nota fiscal nº ${input.numero_nota} incluída com sucesso na Contabilidade.`,
        })
      }

      setIsModalOpen(false)
      await Promise.all([loadData(), loadNotas()])
    } catch (err: any) {
      console.error('Erro ao salvar lançamento:', err)
      toast({
        title: 'Erro ao salvar',
        description: err.message || 'Ocorreu um erro ao gravar o lançamento.',
        variant: 'destructive',
      })
    } finally {
      setSubmitting(false)
    }
  }

  // Confirmar exclusão
  const handleDeleteConfirm = async () => {
    if (!deletingInvoice) return
    setDeleting(true)
    try {
      await accountingService.delete(deletingInvoice.id)
      toast({
        title: 'Lançamento excluído',
        description: `Nota nº ${deletingInvoice.numero_nota} foi removida da base contábil.`,
      })
      setIsDeleteModalOpen(false)
      setDeletingInvoice(null)
      await Promise.all([loadData(), loadNotas()])
    } catch (err: any) {
      console.error('Erro ao excluir lançamento:', err)
      toast({
        title: 'Erro ao excluir',
        description: 'Não foi possível excluir o lançamento contábil.',
        variant: 'destructive',
      })
    } finally {
      setDeleting(false)
    }
  }

  // Competência do mês selecionado (usada nas seções autorizadas/canceladas e no Excel)
  const competenciaSelecionada = `${resumoAno}-${String(resumoMes).padStart(2, '0')}`
  const labelMesSelecionado = `${accountingService.monthNames[resumoMes - 1]}/${resumoAno}`

  // Linhas da listagem direta da competência selecionada (competência = mês de EMISSÃO)
  const notasDoMes = useMemo(() => {
    const doMes = (lista: NotaContabilRow[]) =>
      lista.filter((r) => (r.data_emissao || '').slice(0, 7) === competenciaSelecionada)
    return {
      vivas: doMes(notas.vivas || []),
      canceladas: doMes(notas.canceladas || []),
      // 'Operação Não Realizada' (MEDCOF 24694/24696/24699) — seção própria,
      // riscadas, com motivo, FORA de todos os totais (v0.0.1010).
      operacaoNaoRealizada: doMes(notas.operacaoNaoRealizada || []),
      // Lançamentos manuais da competência (campo data_emissao AAAA-MM-DD é a
      // competência do lançamento) — seção própria destacada, mas SOMAM ao
      // faturamento (nota emitida fora do sistema por indisponibilidade).
      manuais: (notas.manuais || []).filter(
        (r) => (r.data_emissao || '').slice(0, 7) === competenciaSelecionada,
      ),
    }
  }, [notas, competenciaSelecionada])

  // Gera e baixa o .xlsx (Excel de verdade, células reais) do mês selecionado,
  // agora com a LISTAGEM DIRETA das notas (número oficial, valor, destinatário, emissão).
  // Manuais entram em seção própria e SOMAM ao total geral uma única vez.
  const handleGerarExcel = () => {
    const paraLinha = (r: NotaContabilRow): ContabCsvLinha => ({
      numero: r.numero_nota,
      data: r.data_emissao,
      cliente: r.cliente,
      tipo: r.tipo,
      bipartida: false, // uma nota = uma linha (fatura-mãe bipartida nem entra)
      valor: r.valor_total,
      situacao: r.cancelada ? 'Cancelada' : 'Autorizada',
      motivo: r.motivo || '',
    })
    downloadContabXlsx({
      competencia: competenciaSelecionada,
      label: labelMesSelecionado,
      autorizadas: notasDoMes.vivas.map(paraLinha),
      manuais: notasDoMes.manuais.map((r) => ({
        ...paraLinha(r),
        situacao: 'Lançamento manual',
      })),
      operacaoNaoRealizada: notasDoMes.operacaoNaoRealizada.map((r) => ({
        ...paraLinha(r),
        situacao: 'Operação Não Realizada',
      })),
      canceladas: notasDoMes.canceladas.map(paraLinha),
    })
  }

  // Lista de competências calculadas para o resumo selecionado
  const resumoMeses = useMemo(() => {
    if (resumoPeriodo === 'mes') {
      const mesStr = String(resumoMes).padStart(2, '0')
      const comp = `${resumoAno}-${mesStr}`
      return [
        {
          competencia: comp,
          label: `${accountingService.monthNames[resumoMes - 1]}/${resumoAno}`,
          mes: resumoMes,
          ano: resumoAno,
        },
      ]
    }

    if (resumoPeriodo === 'trimestre') {
      const startMes = (resumoTrimestre - 1) * 3 + 1
      const list = []
      for (let i = 0; i < 3; i++) {
        const m = startMes + i
        const mesStr = String(m).padStart(2, '0')
        list.push({
          competencia: `${resumoAno}-${mesStr}`,
          label: `${accountingService.monthNames[m - 1]}/${resumoAno}`,
          mes: m,
          ano: resumoAno,
        })
      }
      return list
    }

    if (resumoPeriodo === 'semestre') {
      const startMes = (resumoSemestre - 1) * 6 + 1
      const list = []
      for (let i = 0; i < 6; i++) {
        const m = startMes + i
        const mesStr = String(m).padStart(2, '0')
        list.push({
          competencia: `${resumoAno}-${mesStr}`,
          label: `${accountingService.monthNames[m - 1]}/${resumoAno}`,
          mes: m,
          ano: resumoAno,
        })
      }
      return list
    }

    if (resumoPeriodo === 'ano') {
      return accountingService.getMonthsForYear(resumoAno)
    }

    // personalizado
    if (resumoPeriodo === 'personalizado') {
      if (!dataInicioPersonalizada || !dataFimPersonalizada) return []
      const [startAno, startM] = dataInicioPersonalizada.split('-').map(Number)
      const [endAno, endM] = dataFimPersonalizada.split('-').map(Number)

      const list = []
      let currA = startAno
      let currM = startM

      while (currA < endAno || (currA === endAno && currM <= endM)) {
        const mesStr = String(currM).padStart(2, '0')
        list.push({
          competencia: `${currA}-${mesStr}`,
          label: `${accountingService.monthNames[currM - 1]}/${currA}`,
          mes: currM,
          ano: currA,
        })
        currM++
        if (currM > 12) {
          currM = 1
          currA++
        }
      }
      return list
    }

    return accountingService.getMonthsForYear(resumoAno)
  }, [
    resumoPeriodo,
    resumoAno,
    resumoMes,
    resumoTrimestre,
    resumoSemestre,
    dataInicioPersonalizada,
    dataFimPersonalizada,
  ])

  // Janela de competências que alimenta a leitura direta das notas (estado efetivo)
  useEffect(() => {
    if (resumoMeses.length === 0) {
      setCompetenciaInicio('')
      setCompetenciaFim('')
      return
    }
    const inicio = resumoMeses[0].competencia
    const fim = resumoMeses[resumoMeses.length - 1].competencia
    setCompetenciaInicio(inicio < fim ? inicio : fim)
    setCompetenciaFim(inicio < fim ? fim : inicio)
  }, [resumoMeses])

  // Resumo consolidado do período selecionado — dos totais mensais recalculados
  // da LISTAGEM DIRETA das notas (competência = mês de emissão; canceladas não somam)
  const monthlySummaries: MonthSummary[] = useMemo(() => {
    const porCompetencia = new Map<string, { prod: number; serv: number; qtd: number }>()
    const acumular = (lista: NotaContabilRow[]) => {
      lista.forEach((r) => {
        const comp = (r.data_emissao || '').slice(0, 7)
        if (!comp) return
        const atual = porCompetencia.get(comp) || { prod: 0, serv: 0, qtd: 0 }
        if (r.tipo === 'produto') atual.prod += r.valor_total || 0
        else atual.serv += r.valor_total || 0
        atual.qtd += 1
        porCompetencia.set(comp, atual)
      })
    }
    acumular(notas.vivas || []) // canceladas NÃO acumulam — ficam fora por construção

    // Lançamentos manuais SOMAM ao faturamento (emissão feita fora do sistema por
    // indisponibilidade — decisão do usuário), mas contam UMA ÚNICA vez: entram
    // na soma do mês via manuaisPorComp, nunca na lista de vivas da listagem.
    const manuaisPorComp = new Map<string, { prod: number; serv: number; qtd: number }>()
    ;(notas.manuais || []).forEach((r) => {
      const comp = (r.data_emissao || '').slice(0, 7)
      if (!comp) return
      const atual = manuaisPorComp.get(comp) || { prod: 0, serv: 0, qtd: 0 }
      if (r.tipo === 'produto') atual.prod += r.valor_total || 0
      else atual.serv += r.valor_total || 0
      atual.qtd += 1
      manuaisPorComp.set(comp, atual)
    })

    return resumoMeses.map((m) => {
      const agg = porCompetencia.get(m.competencia) || { prod: 0, serv: 0, qtd: 0 }
      const manuais = manuaisPorComp.get(m.competencia) || { prod: 0, serv: 0, qtd: 0 }
      return {
        competencia: m.competencia,
        label: m.label,
        mes: m.mes,
        ano: m.ano,
        totalProdutos: agg.prod + manuais.prod,
        totalServicos: agg.serv + manuais.serv,
        totalGeral: agg.prod + agg.serv + manuais.prod + manuais.serv,
        quantidadeNotas: agg.qtd + manuais.qtd,
        semLancamento: agg.qtd === 0 && manuais.qtd === 0,
      }
    })
  }, [resumoMeses, notas])

  // Totais do período selecionado
  const totalPeriodoProdutos = useMemo(
    () => monthlySummaries.reduce((acc, m) => acc + m.totalProdutos, 0),
    [monthlySummaries],
  )
  const totalPeriodoServicos = useMemo(
    () => monthlySummaries.reduce((acc, m) => acc + m.totalServicos, 0),
    [monthlySummaries],
  )
  const totalPeriodoGeral = useMemo(
    () => monthlySummaries.reduce((acc, m) => acc + m.totalGeral, 0),
    [monthlySummaries],
  )
  const totalPeriodoNotas = useMemo(
    () => monthlySummaries.reduce((acc, m) => acc + m.quantidadeNotas, 0),
    [monthlySummaries],
  )

  // RBT12: últimos 12 meses móveis a partir do mês atual — continua dos
  // LANÇAMENTOS (accountingService.buildMonthlySummaries), intocado (pedido:
  // "RBT12, fechamento e demais telas intocadas").
  const rbt12Months = useMemo(() => {
    return accountingService.getLast12Months(currentYear, currentMonth)
  }, [currentYear, currentMonth])

  const rbt12Summaries = useMemo(() => {
    return accountingService.buildMonthlySummaries(rbt12Months, invoices)
  }, [rbt12Months, invoices])

  const totalRbt12 = useMemo(
    () => rbt12Summaries.reduce((acc, m) => acc + m.totalGeral, 0),
    [rbt12Summaries],
  )
  const totalRbt12Produtos = useMemo(
    () => rbt12Summaries.reduce((acc, m) => acc + m.totalProdutos, 0),
    [rbt12Summaries],
  )
  const totalRbt12Servicos = useMemo(
    () => rbt12Summaries.reduce((acc, m) => acc + m.totalServicos, 0),
    [rbt12Summaries],
  )

  // Lista de competências disponíveis nas notas para o filtro da listagem
  const availableCompetencias = useMemo(() => {
    const set = new Set<string>()
    invoices.forEach((inv) => {
      if (inv.competencia) set.add(inv.competencia)
    })
    // Adicionar também o ano de 2026 completo para facilidade de filtro
    for (let m = 1; m <= 12; m++) {
      set.add(`2026-${String(m).padStart(2, '0')}`)
    }
    return Array.from(set).sort().reverse()
  }, [invoices])

  // Card 2 — Lançamentos manuais (e drive_import), SEM as notas automáticas que
  // agora a página inteira lê direto de `invoices` (nada de duplicar com Card 1).
  // Lançamentos-sistema cujo numero_nota é o número da fatura (REC-xxxx) eram o
  // fallback antigo — nunca foram nota fiscal, seguem fora.
  const filteredInvoices = useMemo(() => {
    const lista = invoices.filter((inv) => {
      // Notas automáticas (lançamento gerado pela emissão) vivem no Card 1,
      // lido direto de `invoices` — não repetem no Card 2.
      if ((inv.origem_lancamento || 'manual') === 'sistema') return false
      if (filterTipo !== 'todos' && inv.tipo !== filterTipo) return false
      if (filterCompetencia !== 'todas' && inv.competencia !== filterCompetencia) return false
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase()
        const matchNum = inv.numero_nota?.toLowerCase().includes(q)
        const matchCli = inv.cliente?.toLowerCase().includes(q)
        const matchObs = inv.observacao?.toLowerCase().includes(q)
        if (!matchNum && !matchCli && !matchObs) return false
      }
      return true
    })
    // Ordenação ÚNICA e NUMÉRICA pelo nº da nota (001, 002, ..., 35, 37):
    // sem fatiamento por data/tipo (bug apontado pelo usuário — v0.0.1014).
    return lista.sort((a, b) => {
      const na = parseInt(String(a.numero_nota || ''), 10)
      const nb = parseInt(String(b.numero_nota || ''), 10)
      if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb
      return String(a.numero_nota || '').localeCompare(String(b.numero_nota || ''), 'pt-BR', {
        numeric: true,
      })
    })
  }, [invoices, filterTipo, filterCompetencia, searchQuery])

  // Formatar competência para exibição amigável
  const formatCompetenciaLabel = (comp: string) => {
    if (!comp) return ''
    const [ano, mes] = comp.split('-')
    const mesIdx = parseInt(mes, 10) - 1
    const nomeMes = accountingService.monthNames[mesIdx] || mes
    return `${nomeMes}/${ano}`
  }

  // Lista de anos para seletor
  const anosDisponiveis = [currentYear + 1, currentYear, currentYear - 1, currentYear - 2]

  return (
    <div className="space-y-6 pb-12">
      {/* HEADER DA PÁGINA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-emerald-100 text-emerald-800 rounded-xl">
              <Receipt className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-900">Contabilidade</h1>
              <p className="text-sm text-slate-500">
                Notas fiscais emitidas (leitura direta da fonte), lançamentos manuais e RBT12
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleRefresh}
            disabled={loading || refreshing}
            className="border-slate-300 text-slate-700 hover:bg-slate-100"
          >
            <RefreshCw className={`h-4 w-4 mr-1.5 ${refreshing ? 'animate-spin' : ''}`} />
            Atualizar
          </Button>

          {(isAdmin || isGestor) && (
            <>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setDriveImportModalOpen(true)}
                className="border-blue-300 text-blue-700 hover:bg-blue-50 font-medium"
              >
                <FolderSearch className="h-4 w-4 mr-1.5 text-blue-600" />
                Importar do Drive
              </Button>

              <Button
                onClick={() => handleOpenNewModal()}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-medium shadow-sm"
              >
                <Plus className="h-4 w-4 mr-1.5" />
                Lançar Nota Emitida
              </Button>
            </>
          )}
        </div>
      </div>

      {/* BANNER INFORMATIVO FISCAL / SIMPLES NACIONAL */}
      <div className="bg-amber-50/80 border border-amber-200/90 rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row gap-4 items-start md:items-center justify-between">
        <div className="flex items-start gap-3">
          <div className="p-2 bg-amber-100 text-amber-800 rounded-lg shrink-0 mt-0.5">
            <AlertCircle className="h-5 w-5" />
          </div>
          <div>
            <h4 className="font-semibold text-amber-950 text-sm">
              Base do Simples Nacional &amp; Composição da RBT12
            </h4>
            <p className="text-xs text-amber-900/80 mt-1 leading-relaxed">
              O faturamento abaixo é lido DIRETO das notas fiscais emitidas (coleção Fiscal) — uma
              nota = uma linha, número oficial da nota, canceladas não somam. Preencha à mão as
              notas de <strong>janeiro a outubro de 2026</strong> (ou anteriores) que não passaram
              pelo sistema para completar a base fiscal da empresa.
              <span className="font-medium text-amber-950 ml-1">
                Aviso: esta tela é estritamente para consulta e registro contábil e NÃO altera
                alíquotas da Precificação.
              </span>
            </p>
          </div>
        </div>
        <div className="flex flex-col items-end shrink-0 w-full md:w-auto bg-white/70 p-3 rounded-xl border border-amber-200">
          <span className="text-[11px] uppercase tracking-wider font-semibold text-slate-500">
            RBT12 Móvel (12 meses)
          </span>
          <span className="text-xl sm:text-2xl font-bold text-emerald-700">
            {accountingService.formatBRL(totalRbt12)}
          </span>
          <span className="text-[10px] text-slate-500 mt-0.5">
            Prod: {accountingService.formatBRL(totalRbt12Produtos)} | Serv:{' '}
            {accountingService.formatBRL(totalRbt12Servicos)}
          </span>
        </div>
      </div>

      {/* CARD 1: RESUMO POR PERÍODO (fonte direta das notas fiscais) */}
      <Card className="border-slate-200 shadow-sm rounded-2xl overflow-hidden">
        <CardHeader className="bg-slate-50/70 border-b border-slate-100 pb-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2">
                <TrendingUp className="h-5 w-5 text-emerald-600" />
                <CardTitle className="text-lg font-bold text-slate-900">
                  Resumo do Faturamento por Período
                </CardTitle>
              </div>
              <CardDescription className="text-xs text-slate-500 mt-1">
                Lido direto das notas fiscais emitidas (competência = mês de emissão); canceladas em
                seção própria, sem somar
              </CardDescription>
            </div>

            {/* SELETORES DO PERÍODO */}
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value={resumoPeriodo}
                onValueChange={(val: PeriodPreset) => setResumoPeriodo(val)}
              >
                <SelectTrigger className="w-[140px] bg-white border-slate-300 text-xs font-semibold">
                  <SelectValue placeholder="Período" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="mes">Mês Específico</SelectItem>
                  <SelectItem value="trimestre">Trimestre</SelectItem>
                  <SelectItem value="semestre">Semestre</SelectItem>
                  <SelectItem value="ano">Ano Completo</SelectItem>
                  <SelectItem value="personalizado">Personalizado</SelectItem>
                </SelectContent>
              </Select>

              {/* Controles contextuais conforme preset */}
              {resumoPeriodo !== 'personalizado' && (
                <Select
                  value={String(resumoAno)}
                  onValueChange={(val) => setResumoAno(Number(val))}
                >
                  <SelectTrigger className="w-[95px] bg-white border-slate-300 text-xs">
                    <SelectValue placeholder="Ano" />
                  </SelectTrigger>
                  <SelectContent>
                    {anosDisponiveis.map((a) => (
                      <SelectItem key={a} value={String(a)}>
                        {a}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}

              {resumoPeriodo === 'mes' && (
                <>
                  <Select
                    value={String(resumoMes)}
                    onValueChange={(val) => setResumoMes(Number(val))}
                  >
                    <SelectTrigger className="w-[130px] bg-white border-slate-300 text-xs">
                      <SelectValue placeholder="Mês" />
                    </SelectTrigger>
                    <SelectContent>
                      {accountingService.monthNames.map((nome, idx) => (
                        <SelectItem key={idx + 1} value={String(idx + 1)}>
                          {nome}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const comp = `${resumoAno}-${String(resumoMes).padStart(2, '0')}`
                      const label = `${accountingService.monthNames[resumoMes - 1]}/${resumoAno}`
                      handleOpenProcessedModal(comp, label)
                    }}
                    className="h-9 px-2.5 text-xs font-semibold bg-white border-emerald-300 text-emerald-800 hover:bg-emerald-50 hover:text-emerald-900 shadow-2xs"
                    title={`Consultar notas fiscais emitidas pelo sistema em ${accountingService.monthNames[resumoMes - 1]}/${resumoAno}`}
                  >
                    <SearchCheck className="h-3.5 w-3.5 mr-1 text-emerald-600" />
                    Notas do Mês
                  </Button>
                </>
              )}

              {resumoPeriodo === 'trimestre' && (
                <Select
                  value={String(resumoTrimestre)}
                  onValueChange={(val) => setResumoTrimestre(Number(val))}
                >
                  <SelectTrigger className="w-[125px] bg-white border-slate-300 text-xs">
                    <SelectValue placeholder="Trimestre" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">1º Trimestre (Jan-Mar)</SelectItem>
                    <SelectItem value="2">2º Trimestre (Abr-Jun)</SelectItem>
                    <SelectItem value="3">3º Trimestre (Jul-Set)</SelectItem>
                    <SelectItem value="4">4º Trimestre (Out-Dez)</SelectItem>
                  </SelectContent>
                </Select>
              )}

              {resumoPeriodo === 'semestre' && (
                <Select
                  value={String(resumoSemestre)}
                  onValueChange={(val) => setResumoSemestre(Number(val))}
                >
                  <SelectTrigger className="w-[125px] bg-white border-slate-300 text-xs">
                    <SelectValue placeholder="Semestre" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">1º Semestre (Jan-Jun)</SelectItem>
                    <SelectItem value="2">2º Semestre (Jul-Dez)</SelectItem>
                  </SelectContent>
                </Select>
              )}

              {resumoPeriodo === 'personalizado' && (
                <div className="flex items-center gap-1 text-xs">
                  <Input
                    type="date"
                    value={dataInicioPersonalizada}
                    onChange={(e) => setDataInicioPersonalizada(e.target.value)}
                    className="h-8 w-[130px] text-xs bg-white border-slate-300"
                  />
                  <span className="text-slate-400">até</span>
                  <Input
                    type="date"
                    value={dataFimPersonalizada}
                    onChange={(e) => setDataFimPersonalizada(e.target.value)}
                    className="h-8 w-[130px] text-xs bg-white border-slate-300"
                  />
                </div>
              )}
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-4 sm:p-6 space-y-6">
          {/* CARDS DE DESTAQUE COM TOTAIS DO PERÍODO */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="bg-slate-900 text-white rounded-2xl p-4 shadow-sm border border-slate-800 flex flex-col justify-between">
              <div className="flex items-center justify-between text-slate-400">
                <span className="text-xs font-semibold uppercase tracking-wider">
                  Total Geral do Período
                </span>
                <DollarSign className="h-4 w-4 text-emerald-400" />
              </div>
              <div className="mt-3">
                <div className="text-2xl sm:text-3xl font-extrabold text-white">
                  {accountingService.formatBRL(totalPeriodoGeral)}
                </div>
                <div className="text-[11px] text-slate-400 mt-1 flex items-center gap-1.5">
                  <FileCheck2 className="h-3.5 w-3.5 text-emerald-400" />
                  <span>{totalPeriodoNotas} nota(s) emitida(s)</span>
                </div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs flex flex-col justify-between">
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-xs font-semibold uppercase tracking-wider">
                  Total Serviços
                </span>
                <div className="p-1.5 bg-blue-50 text-blue-700 rounded-lg">
                  <Wrench className="h-3.5 w-3.5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-xl sm:text-2xl font-bold text-slate-900">
                  {accountingService.formatBRL(totalPeriodoServicos)}
                </div>
                <div className="text-[11px] text-slate-500 mt-1">NFS-e e notas de prestação</div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-xs flex flex-col justify-between">
              <div className="flex items-center justify-between text-slate-500">
                <span className="text-xs font-semibold uppercase tracking-wider">
                  Total Produtos
                </span>
                <div className="p-1.5 bg-emerald-50 text-emerald-700 rounded-lg">
                  <Package className="h-3.5 w-3.5" />
                </div>
              </div>
              <div className="mt-3">
                <div className="text-xl sm:text-2xl font-bold text-slate-900">
                  {accountingService.formatBRL(totalPeriodoProdutos)}
                </div>
                <div className="text-[11px] text-slate-500 mt-1">
                  NF-e de mercadorias &amp; materiais
                </div>
              </div>
            </div>

            <div className="bg-emerald-50/80 border border-emerald-200/80 rounded-2xl p-4 shadow-xs flex flex-col justify-between">
              <div className="flex items-center justify-between text-emerald-800">
                <span className="text-xs font-semibold uppercase tracking-wider">
                  RBT12 Vigente (Últimos 12M)
                </span>
                <Sparkles className="h-4 w-4 text-emerald-600" />
              </div>
              <div className="mt-3">
                <div className="text-xl sm:text-2xl font-bold text-emerald-950">
                  {accountingService.formatBRL(totalRbt12)}
                </div>
                <div className="text-[11px] text-emerald-800 mt-1">
                  Janela móvel ({accountingService.monthNames[currentMonth - 1]}/{currentYear})
                </div>
              </div>
            </div>
          </div>

          {/* SEÇÕES DO MÊS SELECIONADO: AUTORIZADAS x CANCELADAS (fonte direta) */}
          <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-bold text-slate-800">Detalhe do mês:</span>
              <Select value={String(resumoMes)} onValueChange={(val) => setResumoMes(Number(val))}>
                <SelectTrigger className="w-[130px] h-8 bg-white border-slate-300 text-xs">
                  <SelectValue placeholder="Mês" />
                </SelectTrigger>
                <SelectContent>
                  {accountingService.monthNames.map((nome, idx) => (
                    <SelectItem key={idx + 1} value={String(idx + 1)}>
                      {nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={String(resumoAno)} onValueChange={(val) => setResumoAno(Number(val))}>
                <SelectTrigger className="w-[95px] h-8 bg-white border-slate-300 text-xs">
                  <SelectValue placeholder="Ano" />
                </SelectTrigger>
                <SelectContent>
                  {anosDisponiveis.map((a) => (
                    <SelectItem key={a} value={String(a)}>
                      {a}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleGerarExcel}
                className="h-8 px-2.5 text-xs font-semibold bg-white border-emerald-300 text-emerald-800 hover:bg-emerald-50"
                title={`Baixar Excel (.xlsx) de ${labelMesSelecionado} — colunas reais, abre direto no WPS Office/Excel`}
              >
                <FileDown className="h-3.5 w-3.5 mr-1 text-emerald-600" />
                Gerar Excel de {labelMesSelecionado}
              </Button>
            </div>

            {/* SEÇÃO: NOTAS AUTORIZADAS (vivas da fonte direta, somam ao faturamento) */}
            <div className="rounded-xl border border-emerald-200 bg-white p-3">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <CheckCircleIcon className="h-4 w-4 text-emerald-600" />
                  <span className="text-sm font-bold text-emerald-900">
                    Notas autorizadas — {labelMesSelecionado}
                  </span>
                  <Badge
                    variant="outline"
                    className="text-[10px] text-emerald-700 border-emerald-300"
                  >
                    {notasDoMes.vivas.length} nota(s) — somam ao faturamento
                  </Badge>
                </div>
                <span className="text-sm font-bold text-emerald-800">
                  {accountingService.formatBRL(
                    notasDoMes.vivas.reduce((acc, r) => acc + (r.valor_total || 0), 0),
                  )}
                </span>
              </div>
              {notasDoMes.vivas.length === 0 ? (
                <p className="text-xs text-slate-400">Nenhuma nota autorizada neste mês.</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {notasDoMes.vivas.slice(0, 50).map((r) => (
                    <li
                      key={r.id}
                      className="py-1.5 text-xs text-slate-700 flex justify-between gap-2"
                    >
                      <span className="truncate">
                        <span className="font-mono font-semibold">#{r.numero_nota}</span>
                        {' — '}
                        {r.cliente || 'Cliente não informado'}
                        <span className="text-slate-400"> · {r.data_emissao}</span>
                      </span>
                      <span className="font-mono font-semibold text-slate-900 shrink-0">
                        {accountingService.formatBRL(r.valor_total || 0)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* SEÇÃO: NOTAS MANUAIS (lançamentos origem_lancamento='manual' —
                seção PRÓPRIA destacada, fora da listagem de notas automáticas,
                mas SOMAM ao faturamento — nota emitida fora do sistema) */}
            <div className="rounded-xl border border-amber-200 bg-white p-3">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <PencilLine className="h-4 w-4 text-amber-600" />
                  <span className="text-sm font-bold text-amber-900">
                    Notas manuais — {labelMesSelecionado}
                  </span>
                  <Badge variant="outline" className="text-[10px] text-amber-700 border-amber-300">
                    {notasDoMes.manuais.length} lançamento(s) — somam ao faturamento
                  </Badge>
                </div>
                <span className="text-sm font-bold text-amber-800">
                  {accountingService.formatBRL(
                    notasDoMes.manuais.reduce((acc, r) => acc + (r.valor_total || 0), 0),
                  )}
                </span>
              </div>
              {notasDoMes.manuais.length === 0 ? (
                <p className="text-xs text-slate-400">Nenhum lançamento manual neste mês.</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {notasDoMes.manuais.slice(0, 50).map((r) => (
                    <li
                      key={r.id}
                      className="py-1.5 text-xs text-slate-700 flex justify-between gap-2"
                    >
                      <span className="truncate">
                        <span className="font-mono font-semibold">#{r.numero_nota}</span>
                        {' — '}
                        {r.cliente || 'Cliente não informado'}
                        <span className="text-slate-400"> · {r.data_emissao}</span>
                      </span>
                      <span className="font-mono font-semibold text-slate-900 shrink-0">
                        {accountingService.formatBRL(r.valor_total || 0)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* SEÇÃO: OPERAÇÃO NÃO REALIZADA (MEDCOF 24694/24696/24699 —
                seção PRÓPRIA, riscadas, com o motivo, FORA de todos os totais;
                cancelamento extemporâneo pendente na SEFAZ/SIPET-SP) */}
            <div className="rounded-xl border border-orange-300 bg-white p-3">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <BanIcon className="h-4 w-4 text-orange-600" />
                  <span className="text-sm font-bold text-orange-900">
                    Operação Não Realizada — {labelMesSelecionado}
                  </span>
                  <Badge
                    variant="outline"
                    className="text-[10px] text-orange-700 border-orange-400"
                  >
                    {notasDoMes.operacaoNaoRealizada.length} nota(s) — NÃO somam ao faturamento
                  </Badge>
                </div>
              </div>
              {notasDoMes.operacaoNaoRealizada.length === 0 ? (
                <p className="text-xs text-slate-400">
                  Nenhuma nota de Operação Não Realizada neste mês.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {notasDoMes.operacaoNaoRealizada.slice(0, 50).map((r) => (
                    <li key={r.id} className="py-1.5 text-xs text-slate-700">
                      <div className="flex justify-between gap-2">
                        <span className="truncate line-through">
                          <span className="font-mono font-semibold">#{r.numero_nota}</span>
                          {' — '}
                          {r.cliente || 'Cliente não informado'}
                          <span className="text-slate-400"> · {r.data_emissao}</span>
                        </span>
                        <span className="font-mono font-semibold text-slate-400 line-through shrink-0">
                          {accountingService.formatBRL(r.valor_total || 0)}
                        </span>
                      </div>
                      {r.motivo && (
                        <div className="text-[11px] text-orange-700 mt-0.5">
                          <span className="font-semibold">Motivo:</span> {r.motivo}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* SEÇÃO: NOTAS CANCELADAS (fonte direta; listadas à parte, NÃO somam) */}
            <div className="rounded-xl border border-rose-200 bg-white p-3">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <BanIcon className="h-4 w-4 text-rose-600" />
                  <span className="text-sm font-bold text-rose-900">
                    Notas canceladas — {labelMesSelecionado}
                  </span>
                  <Badge variant="outline" className="text-[10px] text-rose-700 border-rose-300">
                    {notasDoMes.canceladas.length} nota(s) — NÃO somam ao faturamento
                  </Badge>
                </div>
              </div>
              {notasDoMes.canceladas.length === 0 ? (
                <p className="text-xs text-slate-400">Nenhuma nota cancelada neste mês.</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {notasDoMes.canceladas.slice(0, 50).map((r) => (
                    <li key={r.id} className="py-1.5 text-xs text-slate-700">
                      <div className="flex justify-between gap-2">
                        <span className="truncate line-through">
                          <span className="font-mono font-semibold">#{r.numero_nota}</span>
                          {' — '}
                          {r.cliente || 'Cliente não informado'}
                          <span className="text-slate-400"> · {r.data_emissao}</span>
                        </span>
                        <span className="font-mono font-semibold text-slate-400 line-through shrink-0">
                          {accountingService.formatBRL(r.valor_total || 0)}
                        </span>
                      </div>
                      {r.motivo && (
                        <div className="text-[11px] text-rose-600 mt-0.5">
                          <span className="font-semibold">Motivo:</span> {r.motivo}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* VISÃO MÊS A MÊS DO PERÍODO ESCOLHIDO (totais da fonte direta) */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2">
                <span>Composição Mês a Mês</span>
                <Badge variant="outline" className="text-[10px] font-normal text-slate-500">
                  {monthlySummaries.length} mês(es)
                </Badge>
              </h3>
              <span className="text-[11px] text-slate-500 hidden sm:inline">
                Clique em "+ Lançar" em qualquer mês em branco para preencher
              </span>
            </div>

            {/* TABELA DESKTOP */}
            <div className="hidden md:block overflow-x-auto border border-slate-200 rounded-xl bg-white shadow-xs">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="bg-slate-50/80 text-slate-600 text-xs font-semibold border-b border-slate-200">
                    <th className="py-3 px-4">Mês / Competência</th>
                    <th className="py-3 px-4 text-right">Produtos (NF-e)</th>
                    <th className="py-3 px-4 text-right">Serviços (NFS-e)</th>
                    <th className="py-3 px-4 text-right font-bold text-slate-800">
                      Total Faturado
                    </th>
                    <th className="py-3 px-4 text-center">Notas</th>
                    <th className="py-3 px-4 text-center">Status</th>
                    <th className="py-3 px-4 text-right">Ações</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {monthlySummaries.map((m) => (
                    <tr
                      key={m.competencia}
                      className={`hover:bg-slate-50/60 transition-colors ${
                        m.semLancamento ? 'bg-amber-50/20' : ''
                      }`}
                    >
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-900">{m.label}</div>
                        <div className="text-[11px] text-slate-400 font-mono">{m.competencia}</div>
                      </td>
                      <td className="py-3 px-4 text-right text-slate-700 font-medium">
                        {m.totalProdutos > 0 ? (
                          accountingService.formatBRL(m.totalProdutos)
                        ) : (
                          <span className="text-slate-400">R$ 0,00</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right text-slate-700 font-medium">
                        {m.totalServicos > 0 ? (
                          accountingService.formatBRL(m.totalServicos)
                        ) : (
                          <span className="text-slate-400">R$ 0,00</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-slate-900">
                        {m.totalGeral > 0 ? (
                          accountingService.formatBRL(m.totalGeral)
                        ) : (
                          <span className="text-slate-400 font-normal">R$ 0,00</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span className="text-xs text-slate-600 bg-slate-100 px-2 py-0.5 rounded-full font-mono">
                          {m.quantidadeNotas}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-center">
                        {m.semLancamento ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 bg-amber-100/80 px-2 py-0.5 rounded-full">
                            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                            sem emissão
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 bg-emerald-100/80 px-2 py-0.5 rounded-full">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                            preenchido
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleOpenProcessedModal(m.competencia, m.label)}
                            className="h-8 px-2.5 text-xs font-semibold text-slate-700 hover:text-emerald-800 hover:bg-emerald-50/60 border-slate-300"
                            title={`Consultar notas fiscais processadas pelo sistema em ${m.label}`}
                          >
                            <SearchCheck className="h-3.5 w-3.5 mr-1 text-emerald-600" />
                            Notas processadas
                          </Button>
                          {(isAdmin || isGestor) && (
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleOpenNewModal(m.competencia)}
                              className="h-8 px-2.5 text-xs text-emerald-700 hover:text-emerald-800 hover:bg-emerald-50"
                              title={`Registrar lançamento manual para ${m.label}`}
                            >
                              <Plus className="h-3.5 w-3.5 mr-1" />
                              Lançar
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-100/80 text-slate-900 font-bold border-t-2 border-slate-300">
                    <td className="py-3 px-4">TOTAL DO PERÍODO</td>
                    <td className="py-3 px-4 text-right text-emerald-800">
                      {accountingService.formatBRL(totalPeriodoProdutos)}
                    </td>
                    <td className="py-3 px-4 text-right text-blue-800">
                      {accountingService.formatBRL(totalPeriodoServicos)}
                    </td>
                    <td className="py-3 px-4 text-right text-slate-950 font-extrabold text-base">
                      {accountingService.formatBRL(totalPeriodoGeral)}
                    </td>
                    <td className="py-3 px-4 text-center font-mono">{totalPeriodoNotas}</td>
                    <td colSpan={2}></td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {/* CARDS MOBILE (AGENDA BOA STYLE: LINHA INTEIRA, ALVOS GRANDES) */}
            <div className="md:hidden space-y-2.5">
              {monthlySummaries.map((m) => (
                <div
                  key={m.competencia}
                  className={`p-3.5 rounded-xl border transition-all ${
                    m.semLancamento
                      ? 'bg-amber-50/40 border-amber-200/80'
                      : 'bg-white border-slate-200 shadow-xs'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="font-bold text-slate-900 text-sm block">{m.label}</span>
                      <span className="text-[10px] text-slate-400 font-mono">{m.competencia}</span>
                    </div>

                    {m.semLancamento ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full">
                        <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                        sem emissão
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                        {m.quantidadeNotas} nota(s)
                      </span>
                    )}
                  </div>

                  <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between">
                    <div>
                      <div className="text-[10px] text-slate-500 uppercase font-semibold">
                        Total Faturado
                      </div>
                      <div className="text-base font-bold text-slate-900">
                        {accountingService.formatBRL(m.totalGeral)}
                      </div>
                    </div>

                    <div className="text-right text-[11px] text-slate-600">
                      <div>Prod: {accountingService.formatBRL(m.totalProdutos)}</div>
                      <div>Serv: {accountingService.formatBRL(m.totalServicos)}</div>
                    </div>
                  </div>

                  <div className="mt-3 pt-2 border-t border-slate-100 flex flex-col sm:flex-row gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleOpenProcessedModal(m.competencia, m.label)}
                      className="w-full h-10 text-xs font-semibold text-slate-700 border-slate-300 hover:bg-emerald-50/60 hover:text-emerald-800"
                    >
                      <SearchCheck className="h-4 w-4 mr-1.5 text-emerald-600" />
                      Notas processadas ({m.label})
                    </Button>
                    {(isAdmin || isGestor) && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleOpenNewModal(m.competencia)}
                        className="w-full h-10 text-xs font-semibold text-emerald-700 border-emerald-300 hover:bg-emerald-50"
                      >
                        <Plus className="h-4 w-4 mr-1.5" />
                        Lançar Nota em {m.label}
                      </Button>
                    )}
                  </div>
                </div>
              ))}

              {/* CARD TOTAL MOBILE */}
              <div className="p-4 rounded-xl bg-slate-900 text-white shadow-sm mt-3">
                <div className="text-xs uppercase text-slate-400 font-semibold tracking-wider">
                  Total do Período ({monthlySummaries.length} meses)
                </div>
                <div className="text-2xl font-extrabold text-white mt-1">
                  {accountingService.formatBRL(totalPeriodoGeral)}
                </div>
                <div className="mt-2 text-xs text-slate-300 flex justify-between border-t border-slate-800 pt-2">
                  <span>Produtos: {accountingService.formatBRL(totalPeriodoProdutos)}</span>
                  <span>Serviços: {accountingService.formatBRL(totalPeriodoServicos)}</span>
                </div>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* CARD 2: LISTAGEM E REGISTRO DE NOTAS EMITIDAS (lançamentos manuais — INTACTO) */}
      <Card className="border-slate-200 shadow-sm rounded-2xl">
        <CardHeader className="border-b border-slate-100 pb-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <CardTitle className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <FileText className="h-5 w-5 text-slate-700" />
                Notas Emitidas Registradas
              </CardTitle>
              <CardDescription className="text-xs text-slate-500 mt-1">
                Lançamentos manuais (e importados do Drive) de notas que não passaram pela emissão
                do sistema, com histórico e ações de edição/exclusão
              </CardDescription>
            </div>

            {(isAdmin || isGestor) && (
              <div className="flex items-center gap-2 self-start sm:self-auto">
                <Button
                  onClick={() => setDriveImportModalOpen(true)}
                  size="sm"
                  variant="outline"
                  className="border-blue-300 text-blue-700 hover:bg-blue-50 font-medium"
                >
                  <FolderSearch className="h-4 w-4 mr-1.5 text-blue-600" />
                  Importar do Drive
                </Button>
                <Button
                  onClick={() => handleOpenNewModal()}
                  size="sm"
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-medium"
                >
                  <Plus className="h-4 w-4 mr-1.5" />
                  Novo Lançamento
                </Button>
              </div>
            )}
          </div>

          {/* BARRA DE FILTROS DA LISTAGEM */}
          <div className="mt-4 pt-3 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <Label className="text-[11px] text-slate-500 mb-1 block">Buscar</Label>
              <div className="relative">
                <Search className="h-3.5 w-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <Input
                  type="text"
                  placeholder="Nº da nota, cliente ou obs..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-8 h-9 text-xs bg-white border-slate-300"
                />
              </div>
            </div>

            <div>
              <Label className="text-[11px] text-slate-500 mb-1 block">Filtrar por Tipo</Label>
              <Select value={filterTipo} onValueChange={setFilterTipo}>
                <SelectTrigger className="h-9 text-xs bg-white border-slate-300">
                  <SelectValue placeholder="Tipo" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todos">Todos os tipos (Produtos &amp; Serviços)</SelectItem>
                  <SelectItem value="servico">Serviços (NFS-e)</SelectItem>
                  <SelectItem value="produto">Produtos (NF-e)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-[11px] text-slate-500 mb-1 block">
                Filtrar por Competência
              </Label>
              <Select value={filterCompetencia} onValueChange={setFilterCompetencia}>
                <SelectTrigger className="h-9 text-xs bg-white border-slate-300">
                  <SelectValue placeholder="Competência" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="todas">Todas as competências</SelectItem>
                  {availableCompetencias.map((comp) => (
                    <SelectItem key={comp} value={comp}>
                      {formatCompetenciaLabel(comp)} ({comp})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-4 sm:p-6">
          {loading ? (
            <div className="py-12 text-center text-slate-400">
              <RefreshCw className="h-6 w-6 animate-spin mx-auto mb-2 text-emerald-600" />
              Carregando lançamentos contábeis...
            </div>
          ) : filteredInvoices.length === 0 ? (
            <div className="py-12 text-center bg-slate-50/50 rounded-xl border border-dashed border-slate-200 p-6">
              <Receipt className="h-10 w-10 text-slate-300 mx-auto mb-2" />
              <h4 className="text-sm font-semibold text-slate-700">Nenhum lançamento encontrado</h4>
              <p className="text-xs text-slate-500 max-w-md mx-auto mt-1">
                {invoices.length === 0
                  ? 'Nenhuma nota foi cadastrada ainda. Utilize o botão "Lançar Nota Emitida" para preencher o faturamento mês a mês.'
                  : 'Nenhum lançamento coincide com os filtros selecionados acima.'}
              </p>
              {(isAdmin || isGestor) && invoices.length === 0 && (
                <Button
                  onClick={() => handleOpenNewModal()}
                  size="sm"
                  className="mt-4 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                >
                  <Plus className="h-3.5 w-3.5 mr-1" />
                  Cadastrar Primeira Nota
                </Button>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {/* TABELA DESKTOP */}
              <div className="hidden lg:block overflow-x-auto border border-slate-200 rounded-xl bg-white">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="bg-slate-50/80 text-slate-600 text-xs font-semibold border-b border-slate-200">
                      <th className="py-3 px-4">Data Emissão</th>
                      <th className="py-3 px-4">Competência</th>
                      <th className="py-3 px-4">Tipo</th>
                      <th className="py-3 px-4">Nº da Nota</th>
                      <th className="py-3 px-4">Cliente / Tomador</th>
                      <th className="py-3 px-4 text-right">Valor Total</th>
                      <th className="py-3 px-4">Observação</th>
                      {(isAdmin || isGestor) && <th className="py-3 px-4 text-center">Ações</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredInvoices.map((inv) => (
                      <tr key={inv.id} className="hover:bg-slate-50/60 transition-colors">
                        <td className="py-3 px-4 text-xs font-medium text-slate-800">
                          {inv.data_emissao
                            ? inv.data_emissao.split(' ')[0].split('-').reverse().join('/')
                            : '-'}
                        </td>
                        <td className="py-3 px-4 text-xs font-mono text-slate-600">
                          {formatCompetenciaLabel(inv.competencia)}
                        </td>
                        <td className="py-3 px-4">
                          {inv.tipo === 'servico' ? (
                            <Badge className="bg-blue-100 text-blue-800 border-blue-200 font-semibold text-[10px] hover:bg-blue-100">
                              <Wrench className="h-3 w-3 mr-1" />
                              Serviço (NFS-e)
                            </Badge>
                          ) : (
                            <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200 font-semibold text-[10px] hover:bg-emerald-100">
                              <Package className="h-3 w-3 mr-1" />
                              Produto (NF-e)
                            </Badge>
                          )}
                        </td>
                        <td className="py-3 px-4 font-mono font-bold text-xs text-slate-900">
                          <div className="flex items-center gap-1.5">
                            <span>#{inv.numero_nota}</span>
                            {inv.origem_lancamento === 'drive_import' && (
                              <Badge
                                variant="outline"
                                className="bg-blue-50 text-blue-700 border-blue-200 text-[9px] px-1 py-0 h-4"
                                title={inv.drive_file_name || 'Importado do Google Drive'}
                              >
                                Drive
                              </Badge>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-700 max-w-[200px] truncate">
                          {inv.cliente || (
                            <span className="text-slate-400 italic">Não informado</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-bold text-slate-900 text-sm">
                          {accountingService.formatBRL(inv.valor_total)}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-500 max-w-[200px] truncate">
                          {inv.observacao || '-'}
                        </td>
                        {(isAdmin || isGestor) && (
                          <td className="py-3 px-4 text-center">
                            <div className="flex items-center justify-center gap-1">
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => handleOpenEditModal(inv)}
                                className="h-7 w-7 p-0 text-slate-500 hover:text-blue-600"
                                title="Editar lançamento"
                              >
                                <Edit2 className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setDeletingInvoice(inv)
                                  setIsDeleteModalOpen(true)
                                }}
                                className="h-7 w-7 p-0 text-slate-500 hover:text-rose-600"
                                title="Excluir lançamento"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* LISTAGEM MOBILE (CARDS RESPONSIVOS) */}
              <div className="lg:hidden space-y-2.5">
                {filteredInvoices.map((inv) => (
                  <div
                    key={inv.id}
                    className="p-3.5 bg-white rounded-xl border border-slate-200 shadow-xs space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        {inv.tipo === 'servico' ? (
                          <Badge className="bg-blue-100 text-blue-800 text-[10px] font-semibold">
                            Serviço
                          </Badge>
                        ) : (
                          <Badge className="bg-emerald-100 text-emerald-800 text-[10px] font-semibold">
                            Produto
                          </Badge>
                        )}
                        <span className="font-mono font-bold text-xs text-slate-900">
                          NF #{inv.numero_nota}
                        </span>
                        {inv.origem_lancamento === 'drive_import' && (
                          <Badge
                            variant="outline"
                            className="bg-blue-50 text-blue-700 border-blue-200 text-[9px] px-1 py-0 h-4"
                          >
                            Drive
                          </Badge>
                        )}
                      </div>

                      <div className="text-sm font-extrabold text-slate-900">
                        {accountingService.formatBRL(inv.valor_total)}
                      </div>
                    </div>

                    <div className="text-xs text-slate-600 flex justify-between items-center">
                      <div>
                        {inv.cliente ? (
                          <span className="font-medium text-slate-800">{inv.cliente}</span>
                        ) : (
                          <span className="text-slate-400 italic">Cliente não informado</span>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-500 font-mono">
                        {inv.data_emissao
                          ? inv.data_emissao.split(' ')[0].split('-').reverse().join('/')
                          : ''}
                      </span>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-[11px] text-slate-500">
                      <span>Comp: {formatCompetenciaLabel(inv.competencia)}</span>

                      {(isAdmin || isGestor) && (
                        <div className="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => handleOpenEditModal(inv)}
                            className="h-7 px-2 text-xs text-slate-600 hover:text-blue-600"
                          >
                            <Edit2 className="h-3 w-3 mr-1" />
                            Editar
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setDeletingInvoice(inv)
                              setIsDeleteModalOpen(true)
                            }}
                            className="h-7 px-2 text-xs text-rose-600 hover:text-rose-700"
                          >
                            <Trash2 className="h-3 w-3 mr-1" />
                            Excluir
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* MODAL: NOVO / EDITAR LANÇAMENTO */}
      <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Receipt className="h-5 w-5 text-emerald-600" />
              {editingInvoice ? 'Editar Nota Emitida' : 'Lançar Nota Emitida'}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Preencha os dados da nota emitida (produtos ou serviços) que NÃO passou pela emissão
              do sistema, para compor a base do faturamento contábil.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-4 py-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Competência (Mês/Ano) */}
              <div>
                <Label className="text-xs font-semibold text-slate-700">
                  Mês/Ano de Competência <span className="text-rose-500">*</span>
                </Label>
                <Input
                  type="month"
                  value={formData.competencia}
                  onChange={(e) => setFormData({ ...formData, competencia: e.target.value })}
                  className="mt-1 text-xs"
                  required
                />
                <span className="text-[10px] text-slate-400">Ex: 2026-01 (Janeiro/2026)</span>
              </div>

              {/* Data de Emissão */}
              <div>
                <Label className="text-xs font-semibold text-slate-700">
                  Data de Emissão <span className="text-rose-500">*</span>
                </Label>
                <Input
                  type="date"
                  value={formData.data_emissao}
                  onChange={(e) => setFormData({ ...formData, data_emissao: e.target.value })}
                  className="mt-1 text-xs"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Tipo de Nota */}
              <div>
                <Label className="text-xs font-semibold text-slate-700">
                  Tipo da Operação <span className="text-rose-500">*</span>
                </Label>
                <Select
                  value={formData.tipo}
                  onValueChange={(val: AccountingInvoiceTipo) =>
                    setFormData({ ...formData, tipo: val })
                  }
                >
                  <SelectTrigger className="mt-1 text-xs">
                    <SelectValue placeholder="Selecione o tipo" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="servico">Serviço (NFS-e Nacional / Municipal)</SelectItem>
                    <SelectItem value="produto">Produto (NF-e Mercadorias)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Número da Nota */}
              <div>
                <Label className="text-xs font-semibold text-slate-700">
                  Número da Nota <span className="text-rose-500">*</span>
                </Label>
                <Input
                  type="text"
                  placeholder="Ex: 0012, 105, 2026/01"
                  value={formData.numero_nota}
                  onChange={(e) => setFormData({ ...formData, numero_nota: e.target.value })}
                  className="mt-1 text-xs font-mono"
                  required
                />
              </div>
            </div>

            {/* Valor Total */}
            <div>
              <Label className="text-xs font-semibold text-slate-700">
                Valor Total (R$) <span className="text-rose-500">*</span>
              </Label>
              <div className="relative mt-1">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
                  R$
                </span>
                <Input
                  type="number"
                  step="0.01"
                  min="0.01"
                  placeholder="0,00"
                  value={formData.valor_total}
                  onChange={(e) => setFormData({ ...formData, valor_total: e.target.value })}
                  className="pl-9 text-sm font-semibold"
                  required
                />
              </div>
            </div>

            {/* Cliente / Tomador (Opcional) */}
            <div>
              <Label className="text-xs font-semibold text-slate-700">
                Cliente / Tomador <span className="text-slate-400 font-normal">(Opcional)</span>
              </Label>
              <Input
                type="text"
                placeholder="Nome da empresa ou cliente tomador do serviço/produto"
                value={formData.cliente}
                onChange={(e) => setFormData({ ...formData, cliente: e.target.value })}
                className="mt-1 text-xs"
              />
            </div>

            {/* Observações */}
            <div>
              <Label className="text-xs font-semibold text-slate-700">
                Observações <span className="text-slate-400 font-normal">(Opcional)</span>
              </Label>
              <Textarea
                rows={2}
                placeholder="Detalhes adicionais, chave de acesso ou histórico..."
                value={formData.observacao}
                onChange={(e) => setFormData({ ...formData, observacao: e.target.value })}
                className="mt-1 text-xs resize-none"
              />
            </div>

            <DialogFooter className="pt-2 gap-2 sm:gap-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsModalOpen(false)}
                disabled={submitting}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={submitting}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-medium"
              >
                {submitting ? 'Gravando...' : editingInvoice ? 'Salvar Alterações' : 'Gravar Nota'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* MODAL: CONFIRMAÇÃO DE EXCLUSÃO */}
      <Dialog open={isDeleteModalOpen} onOpenChange={setIsDeleteModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-rose-600 flex items-center gap-2">
              <Trash2 className="h-5 w-5" />
              Excluir Lançamento Contábil
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600 pt-2">
              Tem certeza que deseja remover o lançamento da nota fiscal nº{' '}
              <strong>{deletingInvoice?.numero_nota}</strong> no valor de{' '}
              <strong>
                {deletingInvoice ? accountingService.formatBRL(deletingInvoice.valor_total) : ''}
              </strong>
              ?
              <br />
              <span className="text-rose-600 font-semibold mt-1 block">
                Esta ação atualizará imediatamente a somatória do período e da RBT12.
              </span>
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="pt-3 gap-2 sm:gap-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsDeleteModalOpen(false)}
              disabled={deleting}
            >
              Cancelar
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={handleDeleteConfirm}
              disabled={deleting}
            >
              {deleting ? 'Excluindo...' : 'Confirmar Exclusão'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MODAL: CONSULTA DE NOTAS FISCAIS PROCESSADAS PELO SISTEMA NO MÊS */}
      <ProcessedInvoicesModal
        open={processedModalOpen}
        onOpenChange={setProcessedModalOpen}
        competencia={processedCompetencia}
        labelMes={processedLabelMes}
        existingManualEntries={invoices}
        onRequestCreateManualFromProcessed={handleRequestCreateManualFromProcessed}
        canDelete={isAdmin || isGestor}
        onManualDeleted={loadData}
      />

      {/* MODAL: VARREDURA E TRANSCRIÇÃO AUTOMÁTICA DO GOOGLE DRIVE */}
      <DriveAccountingImportModal
        open={driveImportModalOpen}
        onOpenChange={setDriveImportModalOpen}
        onImportSuccess={() => {
          loadData()
        }}
      />
    </div>
  )
}
