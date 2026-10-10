import React, { useState, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { ProductModel, ProductGroupModel, StockMovementModel } from '@/types/erp'
import { formatCurrency, formatDate } from '@/lib/formatters'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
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
import {
  Boxes,
  Plus,
  ArrowDownLeft,
  ArrowUpRight,
  Search,
  History,
  AlertTriangle,
  Loader2,
  Package,
  Layers,
  FileText,
  Info,
  CheckCircle2,
  PlusCircle,
  Tag,
} from 'lucide-react'

type ViewFilterType = 'with_entry' | 'in_stock' | 'zero_stock' | 'all'

interface ManualEntryFormState {
  produtoId: string
  quantidade: number
  custoUnitario: number | ''
  atualizarCustoCadastro: boolean
  motivo: 'compra' | 'ajuste' | 'producao'
  data: string
  observacoes: string
  numeroNota: string
  fornecedor: string
}

interface QuickMovementFormState {
  produtoId: string
  tipo: 'entrada' | 'saida'
  quantidade: number
  motivo: 'compra' | 'venda' | 'ajuste' | 'perda' | 'os' | 'producao'
  data: string
  observacoes: string
}

export default function InventoryOverview() {
  const [products, setProducts] = useState<ProductModel[]>([])
  const [groups, setGroups] = useState<ProductGroupModel[]>([])
  const [movements, setMovements] = useState<StockMovementModel[]>([])
  const [search, setSearch] = useState('')
  const [selectedGroup, setSelectedGroup] = useState('all')
  const [viewFilter, setViewFilter] = useState<ViewFilterType>('with_entry')
  const [loading, setLoading] = useState(true)

  // Modal 1: Entrada Manual de Item (destaque pedido pelo usuário)
  const [manualEntryOpen, setManualEntryOpen] = useState(false)
  const [manualEntrySubmitting, setManualEntrySubmitting] = useState(false)
  const [manualEntryForm, setManualEntryForm] = useState<ManualEntryFormState>({
    produtoId: '',
    quantidade: 1,
    custoUnitario: '',
    atualizarCustoCadastro: true,
    motivo: 'compra',
    data: new Date().toISOString().slice(0, 10),
    observacoes: '',
    numeroNota: '',
    fornecedor: '',
  })

  // Modal 2: Movimentação Geral (Entrada / Saída / Baixa)
  const [movementModalOpen, setMovementModalOpen] = useState(false)
  const [movementSubmitting, setMovementSubmitting] = useState(false)
  const [movData, setMovData] = useState<QuickMovementFormState>({
    produtoId: '',
    tipo: 'entrada',
    quantidade: 1,
    motivo: 'compra',
    data: new Date().toISOString().slice(0, 10),
    observacoes: '',
  })

  const { user, hasPermission } = useAuth()
  const { toast } = useToast()

  const loadData = async () => {
    setLoading(true)
    try {
      const [prodsRes, grpsRes, movsRes] = await Promise.all([
        pb.collection('products').getFullList<ProductModel>({
          filter: 'tipo = "Produto"',
          sort: 'nome',
          expand: 'grupo',
        }),
        pb.collection('product_groups').getFullList<ProductGroupModel>({ sort: 'nome' }),
        pb.collection('stock_movements').getFullList<StockMovementModel>({
          sort: '-data',
          expand: 'produto,usuario',
        }),
      ])
      setProducts(prodsRes)
      setGroups(grpsRes)
      setMovements(movsRes)
    } catch (err) {
      console.error(err)
      toast({ title: 'Erro ao carregar estoque', variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  // Estatísticas calculadas por produto a partir dos movimentos
  // Regra de Estoque Real: só contabiliza estoque itens que tiverem pelo menos 1 movimento de entrada
  const stockStats = useMemo(() => {
    const stats: Record<
      string,
      {
        totalEntradas: number
        totalSaidas: number
        saldo: number
        hasEntrada: boolean
        primeiraEntradaData?: string
        ultimaEntradaData?: string
      }
    > = {}

    // Ordenar movimentos cronologicamente para determinar última entrada
    const sortedMovs = [...movements].sort(
      (a, b) => new Date(a.data || a.created).getTime() - new Date(b.data || b.created).getTime(),
    )

    sortedMovs.forEach((m) => {
      if (!stats[m.produto]) {
        stats[m.produto] = {
          totalEntradas: 0,
          totalSaidas: 0,
          saldo: 0,
          hasEntrada: false,
        }
      }
      const st = stats[m.produto]
      if (m.tipo === 'entrada') {
        st.totalEntradas += m.quantidade
        st.saldo += m.quantidade
        st.hasEntrada = true
        if (!st.primeiraEntradaData) st.primeiraEntradaData = m.data || m.created
        st.ultimaEntradaData = m.data || m.created
      } else {
        st.totalSaidas += m.quantidade
        st.saldo -= m.quantidade
      }
    })

    return stats
  }, [movements])

  // KPIs reais — apenas para produtos que de fato entraram no estoque
  const kpis = useMemo(() => {
    let itensComEntrada = 0
    let itensComSaldoPositivo = 0
    let valorTotalEstoque = 0
    let abaixoMinimo = 0

    products.forEach((p) => {
      const st = stockStats[p.id]
      const hasEntrada = Boolean(st?.hasEntrada)
      const saldo = st?.saldo ?? 0

      if (hasEntrada) {
        itensComEntrada++
        if (saldo > 0) {
          itensComSaldoPositivo++
          valorTotalEstoque += (p.custo_unitario || 0) * saldo
        }
        // Alerta de reposição só se aplica se o item de fato é mantido em estoque
        // e tem estoque mínimo configurado > 0 e saldo abaixo dele
        if ((p.estoque_minimo || 0) > 0 && saldo < (p.estoque_minimo || 0)) {
          abaixoMinimo++
        }
      }
    })

    const currentMonth = new Date().toISOString().slice(0, 7)
    const movMes = movements.filter(
      (m) => m.data?.startsWith(currentMonth) || m.created?.startsWith(currentMonth),
    ).length

    return {
      itensComEntrada,
      itensComSaldoPositivo,
      totalCatalogo: products.length,
      valorTotalEstoque,
      abaixoMinimo,
      movMes,
    }
  }, [products, stockStats, movements])

  // Filtro de listagem
  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const st = stockStats[p.id]
      const hasEntrada = Boolean(st?.hasEntrada)
      const saldo = st?.saldo ?? 0

      // Filtro de status de estoque
      if (viewFilter === 'with_entry' && !hasEntrada) return false
      if (viewFilter === 'in_stock' && (!hasEntrada || saldo <= 0)) return false
      if (viewFilter === 'zero_stock' && (!hasEntrada || saldo !== 0)) return false
      // 'all' mostra todos os produtos do catálogo

      const matchesSearch =
        p.nome.toLowerCase().includes(search.toLowerCase()) ||
        p.codigo.toLowerCase().includes(search.toLowerCase()) ||
        (p.fornecedor_padrao || '').toLowerCase().includes(search.toLowerCase()) ||
        (p.fabricante || '').toLowerCase().includes(search.toLowerCase())

      const matchesGroup = selectedGroup === 'all' || p.grupo === selectedGroup

      return matchesSearch && matchesGroup
    })
  }, [products, stockStats, viewFilter, search, selectedGroup])

  // Contadores para abas de visualização
  const filterCounts = useMemo(() => {
    let withEntryCount = 0
    let inStockCount = 0
    let zeroStockCount = 0

    products.forEach((p) => {
      const st = stockStats[p.id]
      if (st?.hasEntrada) {
        withEntryCount++
        if (st.saldo > 0) inStockCount++
        if (st.saldo === 0) zeroStockCount++
      }
    })

    return {
      withEntryCount,
      inStockCount,
      zeroStockCount,
      allCount: products.length,
    }
  }, [products, stockStats])

  // ==================== FLUXO: DAR ENTRADA MANUAL ====================
  const handleOpenManualEntry = (prodId?: string) => {
    const targetProd = prodId ? products.find((p) => p.id === prodId) : products[0] || null

    setManualEntryForm({
      produtoId: targetProd?.id || '',
      quantidade: 1,
      custoUnitario: targetProd?.custo_unitario ? targetProd.custo_unitario : '',
      atualizarCustoCadastro: true,
      motivo: 'compra',
      data: new Date().toISOString().slice(0, 10),
      observacoes: '',
      numeroNota: '',
      fornecedor: targetProd?.fornecedor_padrao || '',
    })
    setManualEntryOpen(true)
  }

  const handleProductSelectInManualEntry = (prodId: string) => {
    const selected = products.find((p) => p.id === prodId)
    setManualEntryForm((prev) => ({
      ...prev,
      produtoId: prodId,
      custoUnitario:
        selected?.custo_unitario && prev.custoUnitario === ''
          ? selected.custo_unitario
          : prev.custoUnitario,
      fornecedor: prev.fornecedor || selected?.fornecedor_padrao || '',
    }))
  }

  const handleSaveManualEntry = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!manualEntryForm.produtoId) {
      toast({
        title: 'Selecione o produto',
        description: 'É necessário escolher qual item do catálogo receberá a entrada.',
        variant: 'destructive',
      })
      return
    }

    if (!manualEntryForm.quantidade || manualEntryForm.quantidade <= 0) {
      toast({
        title: 'Quantidade inválida',
        description: 'Informe uma quantidade de entrada maior que zero.',
        variant: 'destructive',
      })
      return
    }

    setManualEntrySubmitting(true)
    try {
      const targetProd = products.find((p) => p.id === manualEntryForm.produtoId)
      const custoNum =
        typeof manualEntryForm.custoUnitario === 'number'
          ? manualEntryForm.custoUnitario
          : parseFloat(String(manualEntryForm.custoUnitario)) || 0

      // Montar observação estruturada
      const obsParts: string[] = []
      if (manualEntryForm.numeroNota.trim()) {
        obsParts.push(`NF: ${manualEntryForm.numeroNota.trim()}`)
      }
      if (manualEntryForm.fornecedor.trim()) {
        obsParts.push(`Fornecedor: ${manualEntryForm.fornecedor.trim()}`)
      }
      if (custoNum > 0) {
        obsParts.push(`Custo unit: ${formatCurrency(custoNum)}`)
      }
      if (manualEntryForm.observacoes.trim()) {
        obsParts.push(manualEntryForm.observacoes.trim())
      }
      const obsFinal =
        `Entrada manual de estoque` + (obsParts.length > 0 ? ` (${obsParts.join(' | ')})` : '')

      // 1. Gravar registro em stock_movements
      await pb.collection('stock_movements').create({
        produto: manualEntryForm.produtoId,
        tipo: 'entrada',
        quantidade: Number(manualEntryForm.quantidade),
        motivo: manualEntryForm.motivo,
        data: new Date(manualEntryForm.data + 'T12:00:00.000Z').toISOString(),
        observacoes: obsFinal,
        usuario: user?.id || null,
      })

      // 2. Se optou por atualizar custo/fornecedor no cadastro do produto
      if (manualEntryForm.atualizarCustoCadastro && targetProd) {
        const updatePayload: Partial<ProductModel> = {}
        if (custoNum > 0) {
          updatePayload.custo_unitario = custoNum
          updatePayload.ultimo_preco_pago = custoNum
        }
        if (manualEntryForm.fornecedor.trim()) {
          updatePayload.fornecedor_padrao = manualEntryForm.fornecedor.trim()
        }
        if (Object.keys(updatePayload).length > 0) {
          await pb.collection('products').update(targetProd.id, updatePayload)
        }
      }

      toast({
        title: 'Entrada registrada com sucesso!',
        description: `${manualEntryForm.quantidade} ${targetProd?.unidade_medida || 'UN'} de "${targetProd?.nome}" adicionados ao estoque real.`,
      })

      setManualEntryOpen(false)
      loadData()
    } catch (err: any) {
      console.error(err)
      toast({
        title: 'Erro ao registrar entrada manual',
        description: err?.message || 'Falha ao salvar no banco de dados.',
        variant: 'destructive',
      })
    } finally {
      setManualEntrySubmitting(false)
    }
  }

  // ==================== FLUXO: MOVIMENTAÇÃO RÁPIDA (SAÍDA / ENTRADA) ====================
  const handleOpenQuickMovement = (prodId?: string, tipo: 'entrada' | 'saida' = 'entrada') => {
    setMovData({
      produtoId: prodId || (products[0] ? products[0].id : ''),
      tipo,
      quantidade: 1,
      motivo: tipo === 'entrada' ? 'compra' : 'ajuste',
      data: new Date().toISOString().slice(0, 10),
      observacoes: '',
    })
    setMovementModalOpen(true)
  }

  const handleSaveQuickMovement = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!movData.produtoId || movData.quantidade <= 0) {
      toast({
        title: 'Atenção',
        description: 'Informe o produto e uma quantidade válida.',
        variant: 'destructive',
      })
      return
    }

    setMovementSubmitting(true)
    try {
      await pb.collection('stock_movements').create({
        produto: movData.produtoId,
        tipo: movData.tipo,
        quantidade: Number(movData.quantidade),
        motivo: movData.motivo,
        data: new Date(movData.data + 'T12:00:00.000Z').toISOString(),
        observacoes: movData.observacoes,
        usuario: user?.id || null,
      })
      toast({ title: 'Movimentação realizada com sucesso!' })
      setMovementModalOpen(false)
      loadData()
    } catch (err: any) {
      toast({ title: 'Erro ao movimentar', description: err?.message, variant: 'destructive' })
    } finally {
      setMovementSubmitting(false)
    }
  }

  const selectedProdForManual = products.find((p) => p.id === manualEntryForm.produtoId)

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold tracking-tight text-slate-900">
              Controle de Estoque Físico
            </h2>
            <Badge className="bg-teal-50 text-teal-800 border-teal-200 text-[10px] font-mono">
              Estoque Real
            </Badge>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Contabiliza <strong>apenas itens que entraram de fato</strong> via Nota Fiscal ou
            Entrada Manual. Itens sem movimento de entrada não geram saldo indevido.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link to="/estoque/movimentacoes">
            <Button size="sm" variant="outline" className="text-xs border-slate-300">
              <History className="mr-1.5 h-3.5 w-3.5" /> Histórico
            </Button>
          </Link>
          {hasPermission('estoque', 'create') && (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={() => handleOpenQuickMovement()}
                className="text-xs border-slate-300 text-slate-700 hover:bg-slate-50"
              >
                <ArrowUpRight className="mr-1.5 h-3.5 w-3.5 text-rose-600" /> Registrar Saída
              </Button>
              <Button
                size="sm"
                onClick={() => handleOpenManualEntry()}
                className="bg-teal-700 hover:bg-teal-800 text-white font-medium text-xs shadow-sm"
              >
                <PlusCircle className="mr-1.5 h-4 w-4" /> Dar Entrada no Item
              </Button>
            </>
          )}
        </div>
      </div>

      {/* KPI Cards — Números Reais do Estoque */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold text-slate-500 uppercase flex items-center justify-between">
              <span>Itens com Estoque Real</span>
              <Boxes className="h-4 w-4 text-teal-700" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-slate-900 font-mono">
              {kpis.itensComEntrada}
              <span className="text-xs font-normal text-slate-400 ml-1.5">
                de {kpis.totalCatalogo} cadastrados
              </span>
            </div>
            <span className="text-[11px] text-teal-700 font-medium block mt-0.5">
              {kpis.itensComSaldoPositivo} produto(s) com saldo positivo
            </span>
          </CardContent>
        </Card>

        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold text-slate-500 uppercase flex items-center justify-between">
              <span>Valor Total em Estoque</span>
              <Tag className="h-4 w-4 text-teal-700" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-teal-800 font-mono">
              {formatCurrency(kpis.valorTotalEstoque)}
            </div>
            <span className="text-[11px] text-slate-500 block mt-0.5">
              Soma do custo dos itens que entraram
            </span>
          </CardContent>
        </Card>

        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold text-slate-500 uppercase flex items-center justify-between">
              <span>Abaixo do Mínimo</span>
              <AlertTriangle
                className={`h-4 w-4 ${kpis.abaixoMinimo > 0 ? 'text-rose-600' : 'text-slate-400'}`}
              />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div
              className={`text-2xl font-bold font-mono ${
                kpis.abaixoMinimo > 0 ? 'text-rose-600' : 'text-slate-900'
              }`}
            >
              {kpis.abaixoMinimo}
            </div>
            <span className="text-[11px] text-rose-600 font-medium block mt-0.5">
              Itens em estoque com alerta de reposição
            </span>
          </CardContent>
        </Card>

        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold text-slate-500 uppercase flex items-center justify-between">
              <span>Movimentações no Mês</span>
              <History className="h-4 w-4 text-slate-400" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-slate-900 font-mono">{kpis.movMes}</div>
            <span className="text-[11px] text-slate-500 block mt-0.5">
              NF-e de entrada + ajustes manuais
            </span>
          </CardContent>
        </Card>
      </div>

      {/* Filter and Tab Bar */}
      <Card className="border-slate-200 shadow-sm">
        <CardContent className="p-4 space-y-3">
          {/* Abas de filtro do escopo de estoque */}
          <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 pb-3">
            <span className="text-slate-500 text-xs font-semibold mr-2">Visualizar:</span>
            <Button
              type="button"
              size="sm"
              variant={viewFilter === 'with_entry' ? 'default' : 'ghost'}
              onClick={() => setViewFilter('with_entry')}
              className={`h-7 text-xs rounded-md ${
                viewFilter === 'with_entry'
                  ? 'bg-teal-700 text-white hover:bg-teal-800'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Package className="mr-1.5 h-3.5 w-3.5" />
              Itens que Entraram no Estoque ({filterCounts.withEntryCount})
            </Button>
            <Button
              type="button"
              size="sm"
              variant={viewFilter === 'in_stock' ? 'default' : 'ghost'}
              onClick={() => setViewFilter('in_stock')}
              className={`h-7 text-xs rounded-md ${
                viewFilter === 'in_stock'
                  ? 'bg-teal-700 text-white hover:bg-teal-800'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <CheckCircle2 className="mr-1.5 h-3.5 w-3.5 text-emerald-500" />
              Com Saldo Positivo ({filterCounts.inStockCount})
            </Button>
            <Button
              type="button"
              size="sm"
              variant={viewFilter === 'zero_stock' ? 'default' : 'ghost'}
              onClick={() => setViewFilter('zero_stock')}
              className={`h-7 text-xs rounded-md ${
                viewFilter === 'zero_stock'
                  ? 'bg-amber-600 text-white hover:bg-amber-700'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <AlertTriangle className="mr-1.5 h-3.5 w-3.5 text-amber-500" />
              Saldo Zerado ({filterCounts.zeroStockCount})
            </Button>
            <Button
              type="button"
              size="sm"
              variant={viewFilter === 'all' ? 'default' : 'ghost'}
              onClick={() => setViewFilter('all')}
              className={`h-7 text-xs rounded-md ${
                viewFilter === 'all'
                  ? 'bg-slate-800 text-white hover:bg-slate-900'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Layers className="mr-1.5 h-3.5 w-3.5" />
              Todo o Catálogo ({filterCounts.allCount})
            </Button>
          </div>

          {/* Busca e Grupo */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                placeholder="Buscar produto por nome, código, fornecedor..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 text-xs h-9"
              />
            </div>
            <div>
              <select
                className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-xs"
                value={selectedGroup}
                onChange={(e) => setSelectedGroup(e.target.value)}
              >
                <option value="all">Todos os Grupos</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.nome}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Info Banner explicativo da regra */}
      {viewFilter === 'with_entry' && (
        <div className="bg-teal-50/70 border border-teal-200 rounded-lg p-3 text-xs text-teal-900 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Info className="h-4 w-4 text-teal-700 shrink-0" />
            <span>
              Exibindo somente produtos com <strong>movimentação de entrada confirmada</strong> (via
              Nota Fiscal de Entrada ou Entrada Manual). Para ver itens cadastrados que ainda não
              tiveram entrada ou para dar entrada inicial neles, clique em{' '}
              <em>Dar Entrada no Item</em>.
            </span>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => handleOpenManualEntry()}
            className="h-7 text-xs border-teal-300 text-teal-900 bg-white hover:bg-teal-100 shrink-0"
          >
            <Plus className="h-3 w-3 mr-1" /> Nova Entrada
          </Button>
        </div>
      )}

      {/* Tabela de Estoque */}
      <Card className="border-slate-200 shadow-sm">
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Código</th>
                  <th className="px-4 py-3">Produto / Especificação</th>
                  <th className="px-4 py-3">Grupo</th>
                  <th className="px-4 py-3 text-center bg-teal-50/40 border-x border-teal-100 font-bold text-teal-900">
                    Em Estoque (Qtd. Real)
                  </th>
                  <th className="px-4 py-3 text-center">Entradas</th>
                  <th className="px-4 py-3 text-center">Saídas</th>
                  <th className="px-4 py-3 text-center">Mínimo</th>
                  <th className="px-4 py-3 text-right">Custo Médio</th>
                  <th className="px-4 py-3 text-right">Valor em Estoque</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredProducts.map((p) => {
                  const st = stockStats[p.id]
                  const hasEntry = Boolean(st?.hasEntrada)
                  const saldo = st?.saldo ?? 0
                  const isLow =
                    hasEntry && (p.estoque_minimo || 0) > 0 && saldo < (p.estoque_minimo || 0)
                  const totalVal = hasEntry && saldo > 0 ? saldo * (p.custo_unitario || 0) : 0

                  return (
                    <tr
                      key={p.id}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        !hasEntry ? 'bg-slate-50/30 text-slate-500' : ''
                      }`}
                    >
                      {/* Código */}
                      <td className="px-4 py-3.5 font-mono font-semibold text-slate-900">
                        {p.codigo}
                      </td>

                      {/* Nome e Fornecedor */}
                      <td className="px-4 py-3.5">
                        <span className="font-medium text-slate-900 block">{p.nome}</span>
                        <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[10px] text-slate-400">
                          {p.fornecedor_padrao && (
                            <span>
                              Forn:{' '}
                              <strong className="text-slate-600">{p.fornecedor_padrao}</strong>
                            </span>
                          )}
                          {p.ncm && <span>NCM: {p.ncm}</span>}
                          {st?.ultimaEntradaData && (
                            <span className="text-teal-700">
                              Última entrada: {formatDate(st.ultimaEntradaData)}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Grupo */}
                      <td className="px-4 py-3.5">
                        {p.expand?.grupo ? (
                          <span
                            className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium text-white shadow-xs"
                            style={{ backgroundColor: p.expand.grupo.cor || '#0F766E' }}
                          >
                            {p.expand.grupo.nome}
                          </span>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>

                      {/* COLUNA PEDIDA: Em Estoque (Quantidade Real) */}
                      <td className="px-4 py-3.5 text-center bg-teal-50/20 border-x border-teal-100">
                        {hasEntry ? (
                          <span
                            className={`inline-flex px-3 py-1 rounded-full text-xs font-bold font-mono shadow-xs ${
                              saldo <= 0
                                ? 'bg-slate-100 text-slate-600 border border-slate-300'
                                : isLow
                                  ? 'bg-rose-100 text-rose-800 border border-rose-200'
                                  : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                            }`}
                            title={`Saldo apurado: ${st?.totalEntradas || 0} entradas - ${st?.totalSaidas || 0} saídas`}
                          >
                            {saldo} {p.unidade_medida || 'UN'}
                          </span>
                        ) : (
                          <div className="flex flex-col items-center">
                            <span
                              className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 text-slate-500 border border-slate-200"
                              title="Este item foi apenas cadastrado no catálogo. Não possui registro de entrada por NF ou entrada manual."
                            >
                              —{' '}
                              <span className="ml-1 text-[10px] text-slate-400">(sem entrada)</span>
                            </span>
                          </div>
                        )}
                      </td>

                      {/* Total de Entradas */}
                      <td className="px-4 py-3.5 text-center font-mono text-slate-700">
                        {hasEntry ? (
                          <span className="text-emerald-700 font-semibold">
                            +{st?.totalEntradas || 0}
                          </span>
                        ) : (
                          <span className="text-slate-300">0</span>
                        )}
                      </td>

                      {/* Total de Saídas */}
                      <td className="px-4 py-3.5 text-center font-mono text-slate-700">
                        {hasEntry && (st?.totalSaidas || 0) > 0 ? (
                          <span className="text-rose-700 font-semibold">-{st.totalSaidas}</span>
                        ) : (
                          <span className="text-slate-300">0</span>
                        )}
                      </td>

                      {/* Mínimo */}
                      <td className="px-4 py-3.5 text-center text-slate-500 font-mono">
                        {p.estoque_minimo ? `${p.estoque_minimo} ${p.unidade_medida || 'UN'}` : '-'}
                      </td>

                      {/* Custo Médio */}
                      <td className="px-4 py-3.5 text-right font-mono text-slate-600">
                        {formatCurrency(p.custo_unitario)}
                      </td>

                      {/* Valor em Estoque */}
                      <td className="px-4 py-3.5 text-right font-mono font-bold text-slate-900">
                        {hasEntry && totalVal > 0 ? formatCurrency(totalVal) : 'R$ 0,00'}
                      </td>

                      {/* Ações */}
                      <td className="px-4 py-3.5 text-right space-x-1 whitespace-nowrap">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleOpenManualEntry(p.id)}
                          title="Dar entrada manual neste produto (com NF, quantidade e custo)"
                          className="h-7 text-xs border-teal-300 text-teal-800 bg-teal-50/50 hover:bg-teal-100"
                        >
                          <Plus className="h-3 w-3 mr-1 text-teal-700" /> Dar Entrada
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => handleOpenQuickMovement(p.id, 'saida')}
                          title="Registrar saída ou baixa de estoque"
                          className="h-7 text-xs text-slate-600 hover:text-rose-700 hover:bg-rose-50"
                        >
                          Saída
                        </Button>
                      </td>
                    </tr>
                  )
                })}

                {!loading && filteredProducts.length === 0 && (
                  <tr>
                    <td colSpan={10} className="py-12 text-center text-slate-400">
                      <div className="flex flex-col items-center justify-center gap-2">
                        <Package className="h-8 w-8 text-slate-300" />
                        <span className="font-medium text-slate-600">
                          {viewFilter === 'with_entry'
                            ? 'Nenhum item com entrada registrada encontrado para este filtro.'
                            : 'Nenhum produto encontrado.'}
                        </span>
                        {viewFilter === 'with_entry' && (
                          <div className="flex items-center gap-2 mt-1">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setViewFilter('all')}
                              className="text-xs"
                            >
                              Ver Todo o Catálogo ({filterCounts.allCount} itens)
                            </Button>
                            <Button
                              size="sm"
                              onClick={() => handleOpenManualEntry()}
                              className="bg-teal-700 hover:bg-teal-800 text-white text-xs"
                            >
                              <PlusCircle className="mr-1 h-3.5 w-3.5" /> Dar Primeira Entrada
                            </Button>
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* ======================================================== */}
      {/* MODAL 1: DAR ENTRADA MANUAL DE ITEM (REQUISITO PRINCIPAL) */}
      {/* ======================================================== */}
      <Dialog open={manualEntryOpen} onOpenChange={setManualEntryOpen}>
        <DialogContent className="max-w-lg">
          <form onSubmit={handleSaveManualEntry}>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-teal-900">
                <PlusCircle className="h-5 w-5 text-teal-700" />
                Dar Entrada no Item de Estoque
              </DialogTitle>
              <CardDescription className="text-xs text-slate-500">
                Registra manualmente a entrada de mercadorias no estoque físico, gerando
                movimentação real para contabilizar no saldo.
              </CardDescription>
            </DialogHeader>

            <div className="space-y-4 py-3">
              {/* Seleção do Produto */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Produto do Catálogo *
                </Label>
                <Select
                  value={manualEntryForm.produtoId}
                  onValueChange={handleProductSelectInManualEntry}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Selecione o item para dar entrada..." />
                  </SelectTrigger>
                  <SelectContent className="max-h-72">
                    {products.map((p) => {
                      const st = stockStats[p.id]
                      const saldo = st?.saldo ?? 0
                      const hasEntry = Boolean(st?.hasEntrada)
                      return (
                        <SelectItem key={p.id} value={p.id}>
                          <span className="font-mono font-semibold mr-1.5 text-teal-800">
                            {p.codigo}
                          </span>
                          {p.nome}
                          <span className="text-slate-400 text-[10px] ml-2">
                            (
                            {hasEntry
                              ? `Estoque atual: ${saldo} ${p.unidade_medida}`
                              : 'Sem entrada anterior'}
                            )
                          </span>
                        </SelectItem>
                      )
                    })}
                  </SelectContent>
                </Select>
                {selectedProdForManual && (
                  <p className="text-[11px] text-slate-500">
                    Unidade: <strong>{selectedProdForManual.unidade_medida || 'UN'}</strong> | Saldo
                    atual:{' '}
                    <strong>
                      {stockStats[selectedProdForManual.id]?.hasEntrada
                        ? `${stockStats[selectedProdForManual.id]?.saldo} ${selectedProdForManual.unidade_medida}`
                        : 'Nenhuma entrada anterior (0 em estoque)'}
                    </strong>
                  </p>
                )}
              </div>

              {/* Quantidade e Motivo */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Quantidade a Ingressar *
                  </Label>
                  <Input
                    type="number"
                    min="1"
                    step="1"
                    value={manualEntryForm.quantidade}
                    onChange={(e) =>
                      setManualEntryForm({
                        ...manualEntryForm,
                        quantidade: parseInt(e.target.value) || 0,
                      })
                    }
                    required
                    placeholder="Qtd."
                    className="h-9 text-xs font-bold font-mono"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Motivo da Entrada *
                  </Label>
                  <Select
                    value={manualEntryForm.motivo}
                    onValueChange={(val: any) =>
                      setManualEntryForm({ ...manualEntryForm, motivo: val })
                    }
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="compra">Compra / Fornecedor</SelectItem>
                      <SelectItem value="ajuste">Ajuste de Saldo / Inventário</SelectItem>
                      <SelectItem value="producao">Produção Própria / Montagem</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Custo Unitário e Data */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Custo Unitário (R$){' '}
                    <span className="text-slate-400 font-normal">(opcional)</span>
                  </Label>
                  <Input
                    type="number"
                    step="0.01"
                    min="0"
                    value={manualEntryForm.custoUnitario}
                    onChange={(e) =>
                      setManualEntryForm({
                        ...manualEntryForm,
                        custoUnitario: e.target.value === '' ? '' : parseFloat(e.target.value),
                      })
                    }
                    placeholder="Ex: 45.90"
                    className="h-9 text-xs font-mono"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">Data de Entrada *</Label>
                  <Input
                    type="date"
                    value={manualEntryForm.data}
                    onChange={(e) =>
                      setManualEntryForm({ ...manualEntryForm, data: e.target.value })
                    }
                    required
                    className="h-9 text-xs"
                  />
                </div>
              </div>

              {/* NF Fornecedor e Nome do Fornecedor */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">
                    Número da NF-e / Recibo
                  </Label>
                  <Input
                    value={manualEntryForm.numeroNota}
                    onChange={(e) =>
                      setManualEntryForm({ ...manualEntryForm, numeroNota: e.target.value })
                    }
                    placeholder="Ex: 94551 ou R-102"
                    className="h-9 text-xs"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">Fornecedor</Label>
                  <Input
                    value={manualEntryForm.fornecedor}
                    onChange={(e) =>
                      setManualEntryForm({ ...manualEntryForm, fornecedor: e.target.value })
                    }
                    placeholder="Ex: DIPROSEG SP LTDA"
                    className="h-9 text-xs"
                  />
                </div>
              </div>

              {/* Checkbox: atualizar cadastro com novo custo/fornecedor */}
              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-md">
                <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-700 font-medium">
                  <input
                    type="checkbox"
                    checked={manualEntryForm.atualizarCustoCadastro}
                    onChange={(e) =>
                      setManualEntryForm({
                        ...manualEntryForm,
                        atualizarCustoCadastro: e.target.checked,
                      })
                    }
                    className="h-3.5 w-3.5 rounded text-teal-600 focus:ring-teal-500"
                  />
                  <span>Atualizar custo unitário e fornecedor no cadastro do produto</span>
                </label>
              </div>

              {/* Observações */}
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Observações adicionais
                </Label>
                <Textarea
                  value={manualEntryForm.observacoes}
                  onChange={(e) =>
                    setManualEntryForm({ ...manualEntryForm, observacoes: e.target.value })
                  }
                  placeholder="Justificativa, lote, local de armazenamento..."
                  className="text-xs min-h-[55px]"
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setManualEntryOpen(false)}
                disabled={manualEntrySubmitting}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={manualEntrySubmitting}
                className="bg-teal-700 hover:bg-teal-800 text-white"
              >
                {manualEntrySubmitting ? (
                  <>
                    <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> Salvando...
                  </>
                ) : (
                  <>
                    <ArrowDownLeft className="mr-1.5 h-4 w-4" /> Confirmar Entrada
                  </>
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ======================================================== */}
      {/* MODAL 2: MOVIMENTAÇÃO GERAL (SAÍDA OU ENTRADA RÁPIDA)   */}
      {/* ======================================================== */}
      <Dialog open={movementModalOpen} onOpenChange={setMovementModalOpen}>
        <DialogContent className="max-w-md">
          <form onSubmit={handleSaveQuickMovement}>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <Boxes className="h-5 w-5 text-teal-700" />
                Registrar Movimentação de Estoque
              </DialogTitle>
            </DialogHeader>

            <div className="space-y-4 py-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Tipo de Movimento</Label>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant={movData.tipo === 'entrada' ? 'default' : 'outline'}
                    onClick={() => setMovData({ ...movData, tipo: 'entrada', motivo: 'compra' })}
                    className={`h-9 text-xs font-medium ${
                      movData.tipo === 'entrada'
                        ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                        : ''
                    }`}
                  >
                    <ArrowDownLeft className="mr-1.5 h-3.5 w-3.5" /> Entrada de Estoque
                  </Button>
                  <Button
                    type="button"
                    variant={movData.tipo === 'saida' ? 'default' : 'outline'}
                    onClick={() => setMovData({ ...movData, tipo: 'saida', motivo: 'ajuste' })}
                    className={`h-9 text-xs font-medium ${
                      movData.tipo === 'saida' ? 'bg-rose-700 hover:bg-rose-800 text-white' : ''
                    }`}
                  >
                    <ArrowUpRight className="mr-1.5 h-3.5 w-3.5" /> Saída de Estoque
                  </Button>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Produto *</Label>
                <Select
                  value={movData.produtoId}
                  onValueChange={(val) => setMovData({ ...movData, produtoId: val })}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Selecione o produto..." />
                  </SelectTrigger>
                  <SelectContent className="max-h-72">
                    {products.map((p) => {
                      const st = stockStats[p.id]
                      return (
                        <SelectItem key={p.id} value={p.id}>
                          {p.codigo} - {p.nome} (Atual: {st?.saldo ?? 0} {p.unidade_medida})
                        </SelectItem>
                      )
                    })}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">Quantidade *</Label>
                  <Input
                    type="number"
                    min="1"
                    value={movData.quantidade}
                    onChange={(e) =>
                      setMovData({ ...movData, quantidade: parseInt(e.target.value) || 1 })
                    }
                    required
                    className="h-9 text-xs font-bold font-mono"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold text-slate-700">Motivo *</Label>
                  <Select
                    value={movData.motivo}
                    onValueChange={(val: any) => setMovData({ ...movData, motivo: val })}
                  >
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="compra">Compra / Fornecedor</SelectItem>
                      <SelectItem value="venda">Venda / Faturamento</SelectItem>
                      <SelectItem value="ajuste">Ajuste de Balanço</SelectItem>
                      <SelectItem value="perda">Perda / Avaria</SelectItem>
                      <SelectItem value="os">Ordem de Serviço</SelectItem>
                      <SelectItem value="producao">Produção Interna</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Data do Movimento</Label>
                <Input
                  type="date"
                  value={movData.data}
                  onChange={(e) => setMovData({ ...movData, data: e.target.value })}
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">
                  Observações / NF Fornecedor
                </Label>
                <Textarea
                  value={movData.observacoes}
                  onChange={(e) => setMovData({ ...movData, observacoes: e.target.value })}
                  placeholder="Número da NF de entrada, justificativa do ajuste..."
                  className="text-xs min-h-[60px]"
                />
              </div>
            </div>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setMovementModalOpen(false)}
                disabled={movementSubmitting}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={movementSubmitting}
                className="bg-teal-700 hover:bg-teal-800 text-white"
              >
                {movementSubmitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  'Confirmar Movimentação'
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
