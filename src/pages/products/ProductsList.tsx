import React, { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { ProductModel, ProductGroupModel, StockMovementModel } from '@/types/erp'
import { formatCurrency } from '@/lib/formatters'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'
import {
  Plus,
  Search,
  Edit2,
  Trash2,
  FolderPlus,
  Package,
  Wrench,
  Image as ImageIcon,
} from 'lucide-react'
import { SafeProductImage } from '@/components/products/SafeProductImage'

export default function ProductsList() {
  const [products, setProducts] = useState<ProductModel[]>([])
  const [groups, setGroups] = useState<ProductGroupModel[]>([])
  const [stockMap, setStockMap] = useState<Record<string, number>>({})
  const [search, setSearch] = useState('')
  const [selectedGroup, setSelectedGroup] = useState<string>('all')
  const [selectedType, setSelectedType] = useState<string>('all')
  const [loading, setLoading] = useState(true)
  const [deleteId, setDeleteId] = useState<string | null>(null)

  const { hasPermission, role } = useAuth()
  const { toast } = useToast()

  const loadData = async () => {
    setLoading(true)
    try {
      const [prodsRes, groupsRes, movsRes] = await Promise.all([
        pb.collection('products').getFullList<ProductModel>({
          sort: 'nome',
          expand: 'grupo',
        }),
        pb.collection('product_groups').getFullList<ProductGroupModel>({
          sort: 'nome',
        }),
        pb.collection('stock_movements').getFullList<StockMovementModel>(),
      ])

      // Calcular saldo de estoque por produto
      const map: Record<string, number> = {}
      movsRes.forEach((m) => {
        if (!map[m.produto]) map[m.produto] = 0
        if (m.tipo === 'entrada') map[m.produto] += m.quantidade
        else map[m.produto] -= m.quantidade
      })

      setProducts(prodsRes)
      setGroups(groupsRes)
      setStockMap(map)
    } catch (err) {
      console.error(err)
      toast({
        title: 'Erro',
        description: 'Não foi possível carregar os produtos.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const handleDelete = async () => {
    if (!deleteId) return
    try {
      await pb.collection('products').delete(deleteId)
      toast({ title: 'Item excluído com sucesso.' })
      setDeleteId(null)
      loadData()
    } catch (err: any) {
      toast({
        title: 'Erro',
        description: err?.message || 'Falha ao excluir.',
        variant: 'destructive',
      })
    }
  }

  const filteredProducts = products.filter((p) => {
    const matchesSearch =
      p.nome.toLowerCase().includes(search.toLowerCase()) ||
      p.codigo.toLowerCase().includes(search.toLowerCase())
    const matchesGroup = selectedGroup === 'all' || p.grupo === selectedGroup
    const matchesType = selectedType === 'all' || p.tipo === selectedType
    return matchesSearch && matchesGroup && matchesType
  })

  const canSeeCost = role === 'Admin' || role === 'Financeiro'

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900">Produtos & Serviços</h2>
          <p className="text-xs text-slate-500">
            Cadastre itens, serviços prestados, custos, margens e dados fiscais (NCM, CFOP).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/produtos-servicos/grupos">
            <Button size="sm" variant="outline" className="text-xs border-slate-300">
              <FolderPlus className="mr-1.5 h-3.5 w-3.5" /> Grupos de Produtos
            </Button>
          </Link>
          {hasPermission('produtos', 'create') && (
            <Link to="/produtos-servicos/novo">
              <Button
                size="sm"
                className="bg-teal-700 hover:bg-teal-800 text-white font-medium text-xs"
              >
                <Plus className="mr-1.5 h-3.5 w-3.5" /> Novo Item
              </Button>
            </Link>
          )}
        </div>
      </div>

      {/* Filter Bar */}
      <Card className="border-slate-200 shadow-sm">
        <CardContent className="p-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                placeholder="Buscar por código ou descrição..."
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
            <div>
              <select
                className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-xs"
                value={selectedType}
                onChange={(e) => setSelectedType(e.target.value)}
              >
                <option value="all">Todos os Tipos (Produtos e Serviços)</option>
                <option value="Produto">Somente Produtos</option>
                <option value="Serviço">Somente Serviços</option>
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
                  <th className="px-3 py-3 w-12 text-center">Foto</th>
                  <th className="px-4 py-3">Código</th>
                  <th className="px-4 py-3">Nome / Descrição</th>
                  <th className="px-4 py-3">Grupo</th>
                  <th className="px-4 py-3 text-center">Tipo</th>
                  <th className="px-4 py-3 text-right">Preço Venda</th>
                  {canSeeCost && <th className="px-4 py-3 text-right">Custo Unit.</th>}
                  <th className="px-4 py-3 text-center">Estoque</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredProducts.map((p) => {
                  const currentStock = stockMap[p.id] ?? 0
                  const isLow = p.tipo === 'Produto' && currentStock < (p.estoque_minimo || 0)

                  return (
                    <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="px-3 py-3.5 text-center">
                        <SafeProductImage
                          src={p.foto_url}
                          alt={p.nome}
                          className="h-10 w-10 rounded border border-slate-200 object-cover mx-auto"
                          fallbackClassName="h-10 w-10 rounded bg-slate-100 flex items-center justify-center text-slate-400 border border-slate-200 mx-auto"
                        />
                      </td>
                      <td className="px-4 py-3.5 font-mono font-semibold text-slate-900">
                        {p.codigo}
                      </td>
                      <td className="px-4 py-3.5">
                        <Link
                          to={`/produtos-servicos/${p.id}/editar`}
                          className="font-medium text-slate-900 hover:text-teal-700 hover:underline block"
                        >
                          {p.nome}
                        </Link>
                        {p.tipo === 'Produto' && p.ncm && (
                          <span className="text-[10px] text-slate-400 block font-mono">
                            NCM: {p.ncm} | CFOP: {p.cfop || '-'}
                          </span>
                        )}
                        {p.tipo === 'Serviço' && (p.codigo_emissao || p.lc116) && (
                          <span className="text-[10px] text-slate-400 block font-mono">
                            {p.codigo_emissao ? `Cód: ${p.codigo_emissao}` : ''}
                            {p.lc116 ? ` | LC: ${p.lc116}` : ''}
                            {p.cnae ? ` | CNAE: ${p.cnae}` : ''}
                          </span>
                        )}
                      </td>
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
                        <Badge
                          variant="outline"
                          className={
                            p.tipo === 'Produto'
                              ? 'border-blue-200 text-blue-700 bg-blue-50/50'
                              : 'border-amber-200 text-amber-700 bg-amber-50/50'
                          }
                        >
                          {p.tipo === 'Produto' ? (
                            <Package className="mr-1 h-3 w-3" />
                          ) : (
                            <Wrench className="mr-1 h-3 w-3" />
                          )}
                          {p.tipo}
                        </Badge>
                      </td>
                      <td className="px-4 py-3.5 text-right font-semibold text-slate-900">
                        {formatCurrency(p.preco_venda)}
                      </td>
                      {canSeeCost && (
                        <td className="px-4 py-3.5 text-right text-slate-500">
                          {formatCurrency(p.custo_unitario)}
                        </td>
                      )}
                      <td className="px-4 py-3.5 text-center">
                        {p.tipo === 'Produto' ? (
                          <span
                            className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold ${
                              isLow
                                ? 'bg-rose-100 text-rose-700 border border-rose-200'
                                : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {currentStock} {p.unidade_medida || 'UN'}
                          </span>
                        ) : (
                          <span className="text-slate-400">
                            Serviço ({p.unidade_medida || 'H'})
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        <Badge
                          className={
                            p.status === 'Ativo'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-slate-100 text-slate-600'
                          }
                        >
                          {p.status || 'Ativo'}
                        </Badge>
                      </td>
                      <td className="px-4 py-3.5 text-right space-x-1">
                        <Link to={`/produtos-servicos/${p.id}/editar`}>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-slate-600 hover:text-teal-700"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </Button>
                        </Link>
                        {hasPermission('produtos', 'delete') && (
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setDeleteId(p.id)}
                            className="h-8 w-8 text-slate-400 hover:text-rose-600"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </td>
                    </tr>
                  )
                })}
                {!loading && filteredProducts.length === 0 && (
                  <tr>
                    <td colSpan={canSeeCost ? 10 : 9} className="py-8 text-center text-slate-400">
                      Nenhum produto ou serviço encontrado.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Delete Dialog */}
      <Dialog open={!!deleteId} onOpenChange={(open) => !open && setDeleteId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmar Exclusão</DialogTitle>
            <DialogDescription>
              Tem certeza que deseja excluir este item? Essa ação não poderá ser revertida.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setDeleteId(null)}>
              Cancelar
            </Button>
            <Button variant="destructive" onClick={handleDelete}>
              Excluir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
