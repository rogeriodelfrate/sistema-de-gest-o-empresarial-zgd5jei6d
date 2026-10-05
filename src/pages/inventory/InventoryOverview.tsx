import React, { useState, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { ProductModel, ProductGroupModel, StockMovementModel } from '@/types/erp'
import { formatCurrency } from '@/lib/formatters'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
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
} from 'lucide-react'

export default function InventoryOverview() {
  const [products, setProducts] = useState<ProductModel[]>([])
  const [groups, setGroups] = useState<ProductGroupModel[]>([])
  const [movements, setMovements] = useState<StockMovementModel[]>([])
  const [search, setSearch] = useState('')
  const [selectedGroup, setSelectedGroup] = useState('all')
  const [loading, setLoading] = useState(true)

  // Movimentação Modal
  const [modalOpen, setModalOpen] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [movData, setMovData] = useState({
    produto: '',
    tipo: 'entrada' as 'entrada' | 'saida',
    quantidade: 1,
    motivo: 'compra' as 'venda' | 'compra' | 'ajuste' | 'perda' | 'os' | 'producao',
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
        pb.collection('stock_movements').getFullList<StockMovementModel>({ sort: '-data' }),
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

  // Mapa de estoque atual por produto
  const stockMap = useMemo(() => {
    const map: Record<string, number> = {}
    movements.forEach((m) => {
      if (!map[m.produto]) map[m.produto] = 0
      if (m.tipo === 'entrada') map[m.produto] += m.quantidade
      else map[m.produto] -= m.quantidade
    })
    return map
  }, [movements])

  // KPIs
  const kpis = useMemo(() => {
    const totalProdutos = products.length
    let valorEstoque = 0
    let abaixoMinimo = 0

    products.forEach((p) => {
      const qtd = stockMap[p.id] ?? 0
      valorEstoque += (p.custo_unitario || 0) * (qtd > 0 ? qtd : 0)
      if (qtd < (p.estoque_minimo || 0)) abaixoMinimo++
    })

    const currentMonth = new Date().toISOString().slice(0, 7)
    const movMes = movements.filter(
      (m) => m.data?.startsWith(currentMonth) || m.created?.startsWith(currentMonth),
    ).length

    return { totalProdutos, valorEstoque, abaixoMinimo, movMes }
  }, [products, stockMap, movements])

  const handleOpenMovement = (prodId?: string) => {
    setMovData({
      produto: prodId || (products[0] ? products[0].id : ''),
      tipo: 'entrada',
      quantidade: 1,
      motivo: 'compra',
      data: new Date().toISOString().slice(0, 10),
      observacoes: '',
    })
    setModalOpen(true)
  }

  const handleSaveMovement = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!movData.produto || movData.quantidade <= 0) {
      toast({
        title: 'Atenção',
        description: 'Informe o produto e uma quantidade válida.',
        variant: 'destructive',
      })
      return
    }

    setSubmitting(true)
    try {
      await pb.collection('stock_movements').create({
        ...movData,
        data: new Date(movData.data).toISOString(),
        usuario: user?.id || null,
      })
      toast({ title: 'Movimentação realizada com sucesso!' })
      setModalOpen(false)
      loadData()
    } catch (err: any) {
      toast({ title: 'Erro ao movimentar', description: err?.message, variant: 'destructive' })
    } finally {
      setSubmitting(false)
    }
  }

  const filtered = products.filter((p) => {
    const matchesSearch =
      p.nome.toLowerCase().includes(search.toLowerCase()) ||
      p.codigo.toLowerCase().includes(search.toLowerCase())
    const matchesGroup = selectedGroup === 'all' || p.grupo === selectedGroup
    return matchesSearch && matchesGroup
  })

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900">
            Controle de Estoque Físico
          </h2>
          <p className="text-xs text-slate-500">
            Acompanhe o saldo em tempo real, valor total armazenado e registre entradas e saídas.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/estoque/movimentacoes">
            <Button size="sm" variant="outline" className="text-xs border-slate-300">
              <History className="mr-1.5 h-3.5 w-3.5" /> Histórico de Movimentações
            </Button>
          </Link>
          {hasPermission('estoque', 'create') && (
            <Button
              size="sm"
              onClick={() => handleOpenMovement()}
              className="bg-teal-700 hover:bg-teal-800 text-white font-medium text-xs"
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" /> Nova Movimentação
            </Button>
          )}
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold text-slate-400 uppercase">
              Produtos Ativos
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-slate-900">{kpis.totalProdutos}</div>
            <span className="text-[11px] text-slate-500">Cadastrados no catálogo</span>
          </CardContent>
        </Card>

        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold text-slate-400 uppercase">
              Valor Total do Estoque
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-teal-800 font-mono">
              {formatCurrency(kpis.valorEstoque)}
            </div>
            <span className="text-[11px] text-slate-500">Baseado no custo médio</span>
          </CardContent>
        </Card>

        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold text-slate-400 uppercase">
              Abaixo do Mínimo
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div
              className={`text-2xl font-bold ${kpis.abaixoMinimo > 0 ? 'text-rose-600' : 'text-slate-900'}`}
            >
              {kpis.abaixoMinimo}
            </div>
            <span className="text-[11px] text-rose-500 font-medium">
              Itens em alerta de reposição
            </span>
          </CardContent>
        </Card>

        <Card className="border-slate-200 shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-semibold text-slate-400 uppercase">
              Movimentações no Mês
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-slate-900">{kpis.movMes}</div>
            <span className="text-[11px] text-slate-500">Entradas e saídas registradas</span>
          </CardContent>
        </Card>
      </div>

      {/* Filter Bar */}
      <Card className="border-slate-200 shadow-sm">
        <CardContent className="p-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                placeholder="Buscar produto por nome ou código..."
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

      {/* Table */}
      <Card className="border-slate-200 shadow-sm">
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Código</th>
                  <th className="px-4 py-3">Produto</th>
                  <th className="px-4 py-3">Grupo</th>
                  <th className="px-4 py-3 text-center">Qtd. Atual</th>
                  <th className="px-4 py-3 text-center">Estoque Mínimo</th>
                  <th className="px-4 py-3 text-right">Custo Médio</th>
                  <th className="px-4 py-3 text-right">Valor em Estoque</th>
                  <th className="px-4 py-3 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((p) => {
                  const currentStock = stockMap[p.id] ?? 0
                  const isLow = currentStock < (p.estoque_minimo || 0)
                  const totalVal = currentStock * (p.custo_unitario || 0)

                  return (
                    <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-4 py-3.5 font-mono font-semibold text-slate-900">
                        {p.codigo}
                      </td>
                      <td className="px-4 py-3.5 font-medium text-slate-800">{p.nome}</td>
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
                      <td className="px-4 py-3.5 text-center">
                        <span
                          className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                            isLow
                              ? 'bg-rose-100 text-rose-700 border border-rose-200'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {currentStock} {p.unidade_medida || 'UN'}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-center text-slate-500">
                        {p.estoque_minimo || 0} {p.unidade_medida || 'UN'}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono text-slate-600">
                        {formatCurrency(p.custo_unitario)}
                      </td>
                      <td className="px-4 py-3.5 text-right font-mono font-bold text-slate-900">
                        {formatCurrency(totalVal > 0 ? totalVal : 0)}
                      </td>
                      <td className="px-4 py-3.5 text-right">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleOpenMovement(p.id)}
                          className="h-7 text-xs border-slate-300 text-slate-700 hover:bg-slate-50"
                        >
                          Movimentar
                        </Button>
                      </td>
                    </tr>
                  )
                })}
                {!loading && filtered.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-400">
                      Nenhum produto cadastrado no estoque.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Movement Modal */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-md">
          <form onSubmit={handleSaveMovement}>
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
                    onClick={() => setMovData({ ...movData, tipo: 'saida', motivo: 'venda' })}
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
                  value={movData.produto}
                  onValueChange={(val) => setMovData({ ...movData, produto: val })}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Selecione o produto..." />
                  </SelectTrigger>
                  <SelectContent>
                    {products.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.codigo} - {p.nome} (Atual: {stockMap[p.id] ?? 0} {p.unidade_medida})
                      </SelectItem>
                    ))}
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
                    className="h-9 text-xs font-bold"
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
              <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={submitting}
                className="bg-teal-700 hover:bg-teal-800 text-white"
              >
                {submitting ? (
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
