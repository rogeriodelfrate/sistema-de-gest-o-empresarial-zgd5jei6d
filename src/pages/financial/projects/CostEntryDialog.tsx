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
  ProjectCostType,
  InboundInvoiceModel,
  InboundInvoiceItem,
  EmployeeModel,
} from '@/types/erp'
import {
  createCostEntry,
  updateCostEntry,
  getInvoiceAllocations,
  calculateItemAllocationStatus,
  AllocatedItemSummary,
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
  FileCheck,
  Search,
  CheckCircle2,
} from 'lucide-react'

interface CostEntryDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  project: ProjectModel
  entryToEdit?: ProjectCostEntryModel | null
  initialType?: ProjectCostType
  onSaved: () => void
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

  // Campos específicos: Mão de Obra
  const [employees, setEmployees] = useState<EmployeeModel[]>([])
  const [selectedEmployeeId, setSelectedEmployeeId] = useState('')
  const [unidadeTempo, setUnidadeTempo] = useState<'horas' | 'dias'>('horas')
  const [quantidadeTempo, setQuantidadeTempo] = useState<number | ''>(8)
  const [valorTaxaTempo, setValorTaxaTempo] = useState<number | ''>('')
  const [modoTaxa, setModoTaxa] = useState<'salario_base' | 'custom'>('salario_base')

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

    // Inicializar campos de Mão de Obra se edição
    if (entryToEdit?.tipo === 'mao_de_obra') {
      setSelectedEmployeeId(entryToEdit.funcionario || '')
      setUnidadeTempo(entryToEdit.unidade_tempo || 'horas')
      setQuantidadeTempo(entryToEdit.quantidade_tempo ?? 8)
      setValorTaxaTempo(entryToEdit.valor_taxa_tempo ?? '')
      setModoTaxa('custom')
    } else {
      setSelectedEmployeeId('')
      setUnidadeTempo('horas')
      setQuantidadeTempo(8)
      setValorTaxaTempo('')
      setModoTaxa('salario_base')
    }

    loadDependencies()
  }, [open, entryToEdit, initialType])

  const loadDependencies = async () => {
    setLoadingInvoices(true)
    try {
      const [invRes, empRes] = await Promise.all([
        pb.collection('inbound_invoices').getFullList<InboundInvoiceModel>({
          sort: '-data_emissao,-created',
        }),
        pb.collection('employees').getFullList<EmployeeModel>({
          sort: 'nome',
          filter: 'status = "Ativo"',
        }),
      ])
      setInvoices(invRes)
      setEmployees(empRes)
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

  // Recalcular saldo do item selecionado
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

  // Atualizar cálculo de Mão de Obra ao selecionar funcionário ou alterar tempo
  useEffect(() => {
    if (tipo !== 'mao_de_obra') return
    if (!selectedEmployeeId) return

    const emp = employees.find((e) => e.id === selectedEmployeeId)
    if (!emp) return

    let taxa = 0
    if (modoTaxa === 'salario_base') {
      const salario = Number(emp.salario_base) || 0
      // Regra padrão CLT brasileira: 220 horas mensais para cálculo de hora regular (salário ÷ 220)
      // Para diária: 30 dias (salário ÷ 30) ou 22 dias úteis (salário ÷ 22)
      if (unidadeTempo === 'horas') {
        taxa = salario > 0 ? Number((salario / 220).toFixed(2)) : 0
      } else {
        taxa = salario > 0 ? Number((salario / 30).toFixed(2)) : 0
      }
      setValorTaxaTempo(taxa)
    } else {
      taxa = Number(valorTaxaTempo) || 0
    }

    const qtd = Number(quantidadeTempo) || 0
    const totalCalculado = Number((qtd * taxa).toFixed(2))
    setValor(totalCalculado)

    if (!descricao || descricao.startsWith('Mão de obra:')) {
      setDescricao(`Mão de obra: ${emp.nome} (${qtd} ${unidadeTempo} em ${formatDate(data)})`)
    }
  }, [tipo, selectedEmployeeId, unidadeTempo, quantidadeTempo, valorTaxaTempo, modoTaxa, data])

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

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

    if (tipo === 'mao_de_obra' && !selectedEmployeeId) {
      toast({
        title: 'Colaborador Obrigatório',
        description: 'Selecione o colaborador para o lançamento de mão de obra.',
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
        funcionario: tipo === 'mao_de_obra' ? selectedEmployeeId || undefined : undefined,
        unidade_tempo: tipo === 'mao_de_obra' ? unidadeTempo : undefined,
        quantidade_tempo:
          tipo === 'mao_de_obra' && quantidadeTempo !== '' ? Number(quantidadeTempo) : undefined,
        valor_taxa_tempo:
          tipo === 'mao_de_obra' && valorTaxaTempo !== '' ? Number(valorTaxaTempo) : undefined,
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
      <DialogContent className="max-w-3xl max-h-[92vh] overflow-y-auto">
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
                  Alocação total ou parcial de itens de notas já lançadas no sistema.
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
                  Horas ou dias trabalhados por colaborador na obra/projeto.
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
                  Fretes, materiais extras, terceiros, locação de andaimes etc.
                </div>
              </div>
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 pt-1 text-xs">
          {/* ========================================================================= */}
          {/* VIA A: MATERIAIS DE NOTA FISCAL (ALOCAÇÃO TOTAL OU PARCIAL) */}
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
          {/* VIA B: MÃO DE OBRA / HORAS OU DIAS TRABALHADOS */}
          {/* ========================================================================= */}
          {tipo === 'mao_de_obra' && (
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-3.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
                  <Users className="h-4 w-4 text-teal-700" />
                  Apontamento de Mão de Obra do Colaborador
                </span>
                <span className="text-[10px] text-slate-500">
                  Baseado no salário do cadastro ou taxa customizada
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="font-semibold text-slate-700">Colaborador / Técnico *</label>
                  <select
                    value={selectedEmployeeId}
                    onChange={(e) => setSelectedEmployeeId(e.target.value)}
                    className="w-full h-9 rounded-md border border-slate-300 bg-white px-3 text-xs"
                    required
                  >
                    <option value="">Selecione o Colaborador...</option>
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>
                        {emp.nome} — {emp.cargo || 'Sem cargo'} (Salário:{' '}
                        {formatCurrency(emp.salario_base || 0)})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-slate-700">Unidade de Medida *</label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setUnidadeTempo('horas')}
                      className={`flex-1 h-9 rounded-md border text-xs font-semibold ${
                        unidadeTempo === 'horas'
                          ? 'bg-teal-700 text-white border-teal-700'
                          : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      Horas Trabalhadas
                    </button>
                    <button
                      type="button"
                      onClick={() => setUnidadeTempo('dias')}
                      className={`flex-1 h-9 rounded-md border text-xs font-semibold ${
                        unidadeTempo === 'dias'
                          ? 'bg-teal-700 text-white border-teal-700'
                          : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      Diárias (Dias)
                    </button>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="font-semibold text-slate-700">
                    Qtd. de {unidadeTempo === 'horas' ? 'Horas' : 'Dias'} *
                  </label>
                  <Input
                    type="number"
                    step="0.5"
                    min="0.1"
                    value={quantidadeTempo}
                    onChange={(e) =>
                      setQuantidadeTempo(e.target.value === '' ? '' : Number(e.target.value))
                    }
                    className="h-9 text-xs font-mono font-bold"
                    required
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="font-semibold text-slate-700">
                      Valor / {unidadeTempo === 'horas' ? 'Hora' : 'Dia'} (R$) *
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setModoTaxa((m) => (m === 'salario_base' ? 'custom' : 'salario_base'))
                      }
                      className="text-[10px] text-teal-700 underline font-medium"
                    >
                      {modoTaxa === 'salario_base' ? 'Digitar Manual' : 'Usar Salário Base'}
                    </button>
                  </div>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    disabled={modoTaxa === 'salario_base'}
                    value={valorTaxaTempo}
                    onChange={(e) =>
                      setValorTaxaTempo(e.target.value === '' ? '' : Number(e.target.value))
                    }
                    className="h-9 text-xs font-mono font-bold bg-white disabled:bg-slate-100"
                    required
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-semibold text-slate-700">
                    Total do Custo Calculado (R$)
                  </label>
                  <Input
                    type="number"
                    step="0.01"
                    value={valor}
                    onChange={(e) => setValor(e.target.value === '' ? '' : Number(e.target.value))}
                    className="h-9 text-xs font-mono font-bold text-teal-800 bg-teal-50/50"
                    required
                  />
                </div>
              </div>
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
                <option value="Materiais NF">Materiais NF</option>
                <option value="Materiais Extras">Materiais Extras (Balcão / Emergencial)</option>
                <option value="Mão de Obra">Mão de Obra (Horas / Diárias)</option>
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
                onChange={(e) => setValor(e.target.value === '' ? '' : Number(e.target.value))}
                className="h-9 text-xs font-mono font-bold text-slate-900"
                required
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="font-semibold text-slate-700">Descrição do Custo Apontado *</label>
            <Input
              placeholder="Ex.: Alocação de 20 conectores RJ45 e 100m cabo UTP da NF 94441"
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
              placeholder="Detalhes sobre a aplicação na obra, justificativa de material extra, etc."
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
