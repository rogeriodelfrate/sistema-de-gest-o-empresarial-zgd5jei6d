import React, { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { StockMovementModel, ProductModel } from '@/types/erp'
import { formatDate } from '@/lib/formatters'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { ArrowLeft, ArrowDownLeft, ArrowUpRight, Search } from 'lucide-react'

export default function StockMovements() {
  const [movements, setMovements] = useState<StockMovementModel[]>([])
  const [products, setProducts] = useState<ProductModel[]>([])
  const [search, setSearch] = useState('')
  const [typeFilter, setTypeFilter] = useState('all')
  const [productFilter, setProductFilter] = useState('all')
  const [loading, setLoading] = useState(true)

  const loadData = async () => {
    setLoading(true)
    try {
      const [movsRes, prodsRes] = await Promise.all([
        pb.collection('stock_movements').getFullList<StockMovementModel>({
          sort: '-data,-created',
          expand: 'produto,usuario,localizacao_origem,localizacao_destino',
        }),
        pb.collection('products').getFullList<ProductModel>({ sort: 'nome' }),
      ])
      setMovements(movsRes)
      setProducts(prodsRes)
    } catch (err) {
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const filtered = movements.filter((m) => {
    const prodName = m.expand?.produto?.nome || ''
    const prodCode = m.expand?.produto?.codigo || ''
    const matchesSearch =
      prodName.toLowerCase().includes(search.toLowerCase()) ||
      prodCode.toLowerCase().includes(search.toLowerCase()) ||
      (m.observacoes || '').toLowerCase().includes(search.toLowerCase())

    const matchesType = typeFilter === 'all' || m.tipo === typeFilter
    const matchesProduct = productFilter === 'all' || m.produto === productFilter

    return matchesSearch && matchesType && matchesProduct
  })

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link to="/estoque">
          <Button variant="ghost" size="icon" className="h-9 w-9 text-slate-600">
            <ArrowLeft className="h-4 w-4" />
          </Button>
        </Link>
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900">
            Histórico de Movimentações de Estoque
          </h2>
          <p className="text-xs text-slate-500">
            Registro cronológico detalhado de todas as entradas, saídas e ajustes efetuados.
          </p>
        </div>
      </div>

      <Card className="border-slate-200 shadow-sm">
        <CardContent className="p-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                placeholder="Buscar por produto, código ou obs..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 text-xs h-9"
              />
            </div>
            <div>
              <select
                className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-xs"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
              >
                <option value="all">Todos os Tipos</option>
                <option value="entrada">Entradas</option>
                <option value="saida">Saídas</option>
              </select>
            </div>
            <div>
              <select
                className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-xs"
                value={productFilter}
                onChange={(e) => setProductFilter(e.target.value)}
              >
                <option value="all">Todos os Produtos</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.codigo} - {p.nome}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card className="border-slate-200 shadow-sm">
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Data</th>
                  <th className="px-4 py-3">Produto</th>
                  <th className="px-4 py-3 text-center">Tipo</th>
                  <th className="px-4 py-3 text-center">Origem / Destino</th>
                  <th className="px-4 py-3 text-center">Qtd.</th>
                  <th className="px-4 py-3 text-center">Motivo</th>
                  <th className="px-4 py-3">Responsável</th>
                  <th className="px-4 py-3">Observações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((m) => (
                  <tr key={m.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-4 py-3.5 text-slate-500 font-mono">
                      {formatDate(m.data || m.created)}
                    </td>
                    <td className="px-4 py-3.5 font-medium text-slate-900">
                      <span className="font-mono text-teal-800 mr-2 font-semibold">
                        {m.expand?.produto?.codigo}
                      </span>
                      {m.expand?.produto?.nome}
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      {m.tipo === 'entrada' ? (
                        <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200">
                          <ArrowDownLeft className="mr-1 h-3 w-3" /> Entrada
                        </Badge>
                      ) : (
                        <Badge className="bg-rose-100 text-rose-800 border-rose-200">
                          <ArrowUpRight className="mr-1 h-3 w-3" /> Saída
                        </Badge>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      <div className="flex flex-col items-center gap-0.5 text-[11px]">
                        {m.expand?.localizacao_origem && (
                          <span className="text-slate-600">
                            De:{' '}
                            <strong className="text-slate-800">
                              {m.expand.localizacao_origem.nome}
                            </strong>
                          </span>
                        )}
                        {m.expand?.localizacao_destino && (
                          <span className="text-teal-700">
                            Para:{' '}
                            <strong className="text-teal-900">
                              {m.expand.localizacao_destino.nome}
                            </strong>
                          </span>
                        )}
                        {!m.expand?.localizacao_origem && !m.expand?.localizacao_destino && (
                          <span className="text-slate-400">Estoque Geral</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-center font-bold text-slate-800 font-mono">
                      {m.quantidade} {m.expand?.produto?.unidade_medida || 'UN'}
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      <span className="capitalize text-slate-600 bg-slate-100 px-2 py-0.5 rounded text-[11px]">
                        {m.motivo === 'transferencia' ? 'Transferência' : m.motivo}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-slate-500">
                      {m.expand?.usuario?.name || m.expand?.usuario?.email || 'Sistema'}
                    </td>
                    <td className="px-4 py-3.5 text-slate-500 truncate max-w-[200px]">
                      {m.observacoes || '-'}
                    </td>
                  </tr>
                ))}
                {!loading && filtered.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-400">
                      Nenhuma movimentação encontrada.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
