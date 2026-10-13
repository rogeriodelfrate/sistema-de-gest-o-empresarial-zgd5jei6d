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
  Check,
  X,
  FileText,
  Download,
  Upload,
  AlertCircle,
  ShieldCheck,
  Building2,
} from 'lucide-react'
import { SafeProductImage } from '@/components/products/SafeProductImage'
import { Lc116Combobox } from '@/components/products/Lc116Combobox'
import {
  exportIncompleteServicesCsv,
  isServiceFiscalIncomplete,
} from '@/services/fiscalImportExportService'
import { ImportFiscalDialog } from '@/components/products/ImportFiscalDialog'
import { sortByNome } from '@/lib/sortUtils'

export default function ProductsList() {
  const [products, setProducts] = useState<ProductModel[]>([])
  const [groups, setGroups] = useState<ProductGroupModel[]>([])
  const [stockMap, setStockMap] = useState<Record<string, number>>({})
  const [productsWithEntry, setProductsWithEntry] = useState<Record<string, boolean>>({})
  const [search, setSearch] = useState('')
  const [selectedGroup, setSelectedGroup] = useState<string>('all')
  const [selectedType, setSelectedType] = useState<string>('all')
  const [fiscalFilter, setFiscalFilter] = useState<'all' | 'incomplete' | 'internal' | 'ok'>('all')
  const [loading, setLoading] = useState(true)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [importDialogOpen, setImportDialogOpen] = useState(false)

  // Edição rápida inline de campos fiscais de serviços (LC 116, CNAE, Cód Municipal)
  const [quickEditId, setQuickEditId] = useState<string | null>(null)
  const [quickEditFields, setQuickEditFields] = useState<{
    codigo_emissao: string
    lc116: string
    cnae: string
    codigo_municipal: string
    nao_faturavel: boolean
  }>({
    codigo_emissao: '',
    lc116: '',
    cnae: '',
    codigo_municipal: '',
    nao_faturavel: false,
  })
  const [savingQuickEdit, setSavingQuickEdit] = useState(false)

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

      // Calcular saldo de estoque e controle de entrada por produto
      // Regra de estoque: só contabilizar como em estoque itens que de fato tiveram entrada
      const map: Record<string, number> = {}
      const hasEntryMap: Record<string, boolean> = {}
      movsRes.forEach((m) => {
        if (m.tipo === 'entrada') {
          hasEntryMap[m.produto] = true
        }
        if (!map[m.produto]) map[m.produto] = 0
        if (m.tipo === 'entrada') map[m.produto] += m.quantidade
        else map[m.produto] -= m.quantidade
      })

      setProducts(sortByNome(prodsRes, (p) => p.nome))
      setGroups(sortByNome(groupsRes, (g) => g.nome))
      setStockMap(map)
      setProductsWithEntry(hasEntryMap)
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

  const startQuickEdit = (p: ProductModel) => {
    setQuickEditId(p.id)
    setQuickEditFields({
      codigo_emissao: p.codigo_emissao || '',
      lc116: p.lc116 || '',
      cnae: p.cnae || '',
      codigo_municipal: p.codigo_municipal || '',
      nao_faturavel: Boolean(p.nao_faturavel),
    })
  }

  const cancelQuickEdit = () => {
    setQuickEditId(null)
  }

  const saveQuickEdit = async (id: string) => {
    setSavingQuickEdit(true)
    try {
      await pb.collection('products').update(id, {
        codigo_emissao: quickEditFields.codigo_emissao,
        lc116: quickEditFields.lc116,
        cnae: quickEditFields.cnae,
        codigo_municipal: quickEditFields.codigo_municipal,
        nao_faturavel: quickEditFields.nao_faturavel,
      })
      toast({ title: 'Dados fiscais atualizados com sucesso!' })
      setProducts((prev) =>
        prev.map((item) => (item.id === id ? { ...item, ...quickEditFields } : item)),
      )
      setQuickEditId(null)
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar dados fiscais',
        description: err?.message,
        variant: 'destructive',
      })
    } finally {
      setSavingQuickEdit(false)
    }
  }

  const incompleteServices = products.filter(
    (p) => p.tipo === 'Serviço' && isServiceFiscalIncomplete(p),
  )

  const handleExportIncomplete = () => {
    if (incompleteServices.length === 0) {
      toast({
        title: 'Nenhum serviço pendente',
        description:
          'Todos os serviços já possuem códigos fiscais preenchidos ou estão como uso interno!',
      })
      return
    }
    exportIncompleteServicesCsv(products)
    toast({
      title: 'Planilha gerada com sucesso!',
      description: `${incompleteServices.length} serviços exportados para preenchimento fiscal.`,
    })
  }

  const filteredProducts = products.filter((p) => {
    const matchesSearch =
      p.nome.toLowerCase().includes(search.toLowerCase()) ||
      p.codigo.toLowerCase().includes(search.toLowerCase())
    const matchesGroup = selectedGroup === 'all' || p.grupo === selectedGroup
    const matchesType = selectedType === 'all' || p.tipo === selectedType

    let matchesFiscal = true
    if (fiscalFilter === 'incomplete') {
      matchesFiscal = p.tipo === 'Serviço' && isServiceFiscalIncomplete(p)
    } else if (fiscalFilter === 'internal') {
      matchesFiscal = p.tipo === 'Serviço' && Boolean(p.nao_faturavel)
    } else if (fiscalFilter === 'ok') {
      matchesFiscal = p.tipo === 'Serviço' && !p.nao_faturavel && !isServiceFiscalIncomplete(p)
    }

    return matchesSearch && matchesGroup && matchesType && matchesFiscal
  })

  const sortedFilteredProducts = sortByNome(filteredProducts, (p) => p.nome)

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
          <Button
            size="sm"
            variant="outline"
            onClick={handleExportIncomplete}
            title="Exportar planilha de serviços sem classificação fiscal (XLSX/CSV)"
            className="text-xs border-amber-300 text-amber-900 bg-amber-50/50 hover:bg-amber-100/70"
          >
            <Download className="mr-1.5 h-3.5 w-3.5 text-amber-700" />
            Exportar Serviços sem Classificação
            {incompleteServices.length > 0 && (
              <Badge className="ml-1.5 bg-amber-600 hover:bg-amber-700 text-white text-[10px] px-1.5 py-0 h-4">
                {incompleteServices.length}
              </Badge>
            )}
          </Button>
          {hasPermission('produtos', 'update') && (
            <Button
              size="sm"
              variant="outline"
              onClick={() => setImportDialogOpen(true)}
              title="Importar classificação fiscal via planilha (XLSX/CSV)"
              className="text-xs border-teal-300 text-teal-800 bg-teal-50/50 hover:bg-teal-100/70"
            >
              <Upload className="mr-1.5 h-3.5 w-3.5 text-teal-700" /> Importar Classificação Fiscal
            </Button>
          )}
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

      {/* Banner de pendências fiscais quando houver serviços sem classificação */}
      {incompleteServices.length > 0 && (
        <div className="bg-amber-50/80 border border-amber-200 rounded-lg p-3 text-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 text-amber-600 shrink-0" />
            <div>
              <span className="font-semibold text-amber-900">
                Atenção Fiscal: Existem {incompleteServices.length} serviço(s) com classificação
                fiscal pendente
              </span>
              <p className="text-[11px] text-amber-700 mt-0.5">
                Serviços sem código municipal ou LC 116 não podem ser emitidos em NFS-e. Itens
                internos como Salário, Férias e VT podem ser marcados como{' '}
                <em>Não faturável (uso interno)</em>.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setFiscalFilter('incomplete')}
              className="h-7 text-xs border-amber-300 bg-white text-amber-900 hover:bg-amber-100"
            >
              Filtrar Pendentes ({incompleteServices.length})
            </Button>
            <Button
              size="sm"
              onClick={handleExportIncomplete}
              className="h-7 text-xs bg-amber-600 hover:bg-amber-700 text-white"
            >
              <Download className="mr-1 h-3 w-3" /> Baixar Planilha
            </Button>
          </div>
        </div>
      )}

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

          {/* Filtros Rápidos de Classificação Fiscal para Serviços */}
          <div className="flex flex-wrap items-center gap-2 pt-3 mt-3 border-t border-slate-100 text-xs">
            <span className="text-slate-500 text-[11px] font-medium mr-1">Filtro Fiscal:</span>
            <Button
              type="button"
              variant={fiscalFilter === 'all' ? 'default' : 'ghost'}
              size="sm"
              onClick={() => setFiscalFilter('all')}
              className={`h-6 text-[11px] px-2.5 rounded-full ${
                fiscalFilter === 'all'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              Todos
            </Button>
            <Button
              type="button"
              variant={fiscalFilter === 'incomplete' ? 'default' : 'ghost'}
              size="sm"
              onClick={() => setFiscalFilter('incomplete')}
              className={`h-6 text-[11px] px-2.5 rounded-full ${
                fiscalFilter === 'incomplete'
                  ? 'bg-amber-600 text-white'
                  : 'text-amber-800 hover:bg-amber-50'
              }`}
            >
              <AlertCircle className="h-3 w-3 mr-1 text-amber-500" />
              Pendentes ({incompleteServices.length})
            </Button>
            <Button
              type="button"
              variant={fiscalFilter === 'internal' ? 'default' : 'ghost'}
              size="sm"
              onClick={() => setFiscalFilter('internal')}
              className={`h-6 text-[11px] px-2.5 rounded-full ${
                fiscalFilter === 'internal'
                  ? 'bg-purple-700 text-white'
                  : 'text-purple-800 hover:bg-purple-50'
              }`}
            >
              <Building2 className="h-3 w-3 mr-1 text-purple-600" />
              Uso interno ({products.filter((p) => p.tipo === 'Serviço' && p.nao_faturavel).length})
            </Button>
            <Button
              type="button"
              variant={fiscalFilter === 'ok' ? 'default' : 'ghost'}
              size="sm"
              onClick={() => setFiscalFilter('ok')}
              className={`h-6 text-[11px] px-2.5 rounded-full ${
                fiscalFilter === 'ok' ? 'bg-teal-700 text-white' : 'text-teal-800 hover:bg-teal-50'
              }`}
            >
              <ShieldCheck className="h-3 w-3 mr-1 text-teal-600" />
              Classificados (
              {
                products.filter(
                  (p) => p.tipo === 'Serviço' && !p.nao_faturavel && !isServiceFiscalIncomplete(p),
                ).length
              }
              )
            </Button>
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
                {sortedFilteredProducts.map((p) => {
                  const hasEntry = Boolean(productsWithEntry[p.id])
                  const currentStock = stockMap[p.id] ?? 0
                  const isLow =
                    p.tipo === 'Produto' &&
                    hasEntry &&
                    (p.estoque_minimo || 0) > 0 &&
                    currentStock < (p.estoque_minimo || 0)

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
                        {p.tipo === 'Serviço' && (
                          <div className="mt-1">
                            {quickEditId === p.id ? (
                              <div
                                onClick={(e) => e.stopPropagation()}
                                className="p-2.5 bg-amber-50/90 rounded border border-amber-300 space-y-2 mt-1 shadow-sm"
                              >
                                <div className="text-[10px] font-bold text-amber-900 flex items-center justify-between">
                                  <span>Edição Rápida Fiscal (NFS-e / Prefeitura / LC 116)</span>
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                                  <div>
                                    <label className="text-[9px] font-semibold text-slate-600 uppercase block mb-0.5">
                                      Cód. LC 116 (GOV)
                                    </label>
                                    <Input
                                      value={quickEditFields.codigo_emissao}
                                      onChange={(e) =>
                                        setQuickEditFields({
                                          ...quickEditFields,
                                          codigo_emissao: e.target.value,
                                        })
                                      }
                                      placeholder="07498 / 14.06"
                                      className="h-7 text-[11px] font-mono bg-white"
                                    />
                                  </div>
                                  <div>
                                    <label className="text-[9px] font-semibold text-slate-600 uppercase block mb-0.5">
                                      Item LC 116
                                    </label>
                                    <Input
                                      value={quickEditFields.lc116}
                                      onChange={(e) =>
                                        setQuickEditFields({
                                          ...quickEditFields,
                                          lc116: e.target.value,
                                        })
                                      }
                                      placeholder="14.06"
                                      className="h-7 text-[11px] font-mono bg-white"
                                    />
                                  </div>
                                  <div>
                                    <label className="text-[9px] font-semibold text-slate-600 uppercase block mb-0.5">
                                      CNAE
                                    </label>
                                    <Input
                                      value={quickEditFields.cnae}
                                      onChange={(e) =>
                                        setQuickEditFields({
                                          ...quickEditFields,
                                          cnae: e.target.value,
                                        })
                                      }
                                      placeholder="43.21-5-00"
                                      className="h-7 text-[11px] font-mono bg-white"
                                    />
                                  </div>
                                  <div>
                                    <label className="text-[9px] font-semibold text-amber-900 uppercase block mb-0.5">
                                      Cód. Municipal (Pref)
                                    </label>
                                    <Input
                                      value={quickEditFields.codigo_municipal}
                                      onChange={(e) =>
                                        setQuickEditFields({
                                          ...quickEditFields,
                                          codigo_municipal: e.target.value.replace(
                                            /[^a-zA-Z0-9.\-_/]/g,
                                            '',
                                          ),
                                        })
                                      }
                                      placeholder="Cód. Prefeitura"
                                      className="h-7 text-[11px] font-mono bg-white border-amber-300"
                                    />
                                  </div>
                                </div>
                                <div className="flex items-center justify-between pt-1">
                                  <label className="flex items-center gap-1.5 text-[11px] cursor-pointer text-purple-900 font-medium">
                                    <input
                                      type="checkbox"
                                      checked={quickEditFields.nao_faturavel}
                                      onChange={(e) =>
                                        setQuickEditFields({
                                          ...quickEditFields,
                                          nao_faturavel: e.target.checked,
                                        })
                                      }
                                      className="h-3.5 w-3.5 rounded text-purple-600 focus:ring-purple-500"
                                    />
                                    <span>Não faturável (uso interno / custo da empresa)</span>
                                  </label>
                                  <div className="flex items-center gap-1.5">
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="ghost"
                                      onClick={cancelQuickEdit}
                                      className="h-6 text-[10px] px-2 text-slate-600"
                                    >
                                      <X className="h-3 w-3 mr-1" /> Cancelar
                                    </Button>
                                    <Button
                                      type="button"
                                      size="sm"
                                      disabled={savingQuickEdit}
                                      onClick={() => saveQuickEdit(p.id)}
                                      className="h-6 text-[10px] px-2.5 bg-teal-700 hover:bg-teal-800 text-white"
                                    >
                                      <Check className="h-3 w-3 mr-1" /> Salvar Códigos
                                    </Button>
                                  </div>
                                </div>
                              </div>
                            ) : (
                              <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
                                {p.nao_faturavel ? (
                                  <Badge className="bg-purple-100 text-purple-800 border-purple-200 font-sans text-[10px] font-medium">
                                    <Building2 className="h-3 w-3 mr-1" /> Uso interno
                                  </Badge>
                                ) : (
                                  <>
                                    <span className="text-slate-500">
                                      {p.codigo_emissao ? `LC: ${p.codigo_emissao}` : 'LC: -'}
                                      {p.lc116 ? ` (${p.lc116})` : ''}
                                      {p.cnae ? ` | CNAE: ${p.cnae}` : ''}
                                      {p.codigo_municipal ? ` | Mun: ${p.codigo_municipal}` : ''}
                                    </span>
                                    {isServiceFiscalIncomplete(p) && (
                                      <Badge
                                        variant="outline"
                                        className="border-amber-400 text-amber-700 bg-amber-50 text-[9px] font-sans px-1 py-0 h-4"
                                      >
                                        Incompleto
                                      </Badge>
                                    )}
                                  </>
                                )}
                                {hasPermission('produtos', 'update') && (
                                  <button
                                    type="button"
                                    onClick={() => startQuickEdit(p)}
                                    className="text-teal-700 hover:text-teal-900 hover:underline font-sans text-[10px] ml-1 flex items-center gap-0.5"
                                    title="Editar códigos fiscais (LC 116, CNAE, Municipal)"
                                  >
                                    <FileText className="h-2.5 w-2.5" /> Editar fiscal
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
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
                          hasEntry ? (
                            <span
                              className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold font-mono ${
                                isLow
                                  ? 'bg-rose-100 text-rose-700 border border-rose-200'
                                  : 'bg-emerald-100 text-emerald-800'
                              }`}
                              title={`Saldo real apurado via movimentações: ${currentStock}`}
                            >
                              {currentStock} {p.unidade_medida || 'UN'}
                            </span>
                          ) : (
                            <span
                              className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 text-slate-500 border border-slate-200"
                              title="Produto sem movimento de entrada registrado no estoque"
                            >
                              —{' '}
                              <span className="ml-1 text-[9px] text-slate-400">(sem entrada)</span>
                            </span>
                          )
                        ) : (
                          <span className="text-slate-400 text-[11px]">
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
                        {hasPermission('produtos', 'update') && (
                          <Link to={`/produtos-servicos/${p.id}/editar`}>
                            <Button
                              variant="ghost"
                              size="icon"
                              title="Editar Produto/Serviço"
                              className="h-8 w-8 text-slate-600 hover:text-teal-700"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </Button>
                          </Link>
                        )}
                        {hasPermission('produtos', 'delete') && (
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setDeleteId(p.id)}
                            title="Excluir Produto/Serviço"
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

      {/* Import Fiscal Dialog */}
      <ImportFiscalDialog
        open={importDialogOpen}
        onOpenChange={setImportDialogOpen}
        onSuccess={loadData}
      />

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
