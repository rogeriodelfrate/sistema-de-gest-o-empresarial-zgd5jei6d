import React, { useState, useEffect } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import {
  ProductModel,
  ProductGroupModel,
  StockMovementModel,
  CompanySettingsModel,
  CompanyTipoOperacao,
  getNextSequence,
} from '@/types/erp'
import { formatCurrency } from '@/lib/formatters'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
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
  Check,
  X,
  FileText,
  Download,
  Upload,
  AlertCircle,
  ShieldCheck,
  Building2,
  Layers,
  Combine,
  Copy,
} from 'lucide-react'
import { SafeProductImage } from '@/components/products/SafeProductImage'
import {
  exportIncompleteServicesCsv,
  isServiceFiscalIncomplete,
} from '@/services/fiscalImportExportService'
import { ImportFiscalDialog } from '@/components/products/ImportFiscalDialog'
import { ProductMergeDialog } from '@/components/products/ProductMergeDialog'
import { BrandsManufacturersModal } from '@/components/products/BrandsManufacturersModal'
import { sortByNome } from '@/lib/sortUtils'
import { Tag } from 'lucide-react'

export default function ProductsList() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [products, setProducts] = useState<ProductModel[]>([])
  const [groups, setGroups] = useState<ProductGroupModel[]>([])
  const [stockMap, setStockMap] = useState<Record<string, number>>({})
  const [productsWithEntry, setProductsWithEntry] = useState<Record<string, boolean>>({})
  const [tipoOperacao, setTipoOperacao] = useState<CompanyTipoOperacao>('Ambos')
  const [loading, setLoading] = useState(true)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [importDialogOpen, setImportDialogOpen] = useState(false)
  const [brandsModalOpen, setBrandsModalOpen] = useState(false)
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null)
  const navigate = useNavigate()

  // Aba ativa: 'produtos' | 'servicos'
  const tabFromUrl = searchParams.get('tab')
  const [activeTab, setActiveTab] = useState<'produtos' | 'servicos'>(
    tabFromUrl === 'servicos' ? 'servicos' : 'produtos',
  )

  // Filtros da aba de Produtos
  const [prodSearch, setProdSearch] = useState('')
  const [prodGroup, setProdGroup] = useState<string>('all')
  const [prodStockFilter, setProdStockFilter] = useState<'all' | 'low' | 'with_stock' | 'no_stock'>(
    'all',
  )

  // Filtros da aba de Serviços
  const [servSearch, setServSearch] = useState('')
  const [servGroup, setServGroup] = useState<string>('all')
  const [servFiscalFilter, setServFiscalFilter] = useState<
    'all' | 'incomplete' | 'internal' | 'ok'
  >('all')

  // FRENTE 3: Seleção e Mescla/Deduplicação de Itens Repetidos
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>([])
  const [mergeDialogOpen, setMergeDialogOpen] = useState(false)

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
      const [prodsRes, groupsRes, movsRes, compRes] = await Promise.all([
        pb.collection('products').getFullList<ProductModel>({
          sort: 'nome',
          expand: 'grupo',
        }),
        pb.collection('product_groups').getFullList<ProductGroupModel>({
          sort: 'nome',
        }),
        pb.collection('stock_movements').getFullList<StockMovementModel>(),
        pb
          .collection('company_settings')
          .getFullList<CompanySettingsModel>({ filter: 'singleton_key = "only"' })
          .catch(() => []),
      ])

      // Tipo de operação configurado na empresa (padrão 'Ambos')
      const currentTipoOp: CompanyTipoOperacao =
        compRes.length > 0 && compRes[0].tipo_operacao ? compRes[0].tipo_operacao : 'Ambos'
      setTipoOperacao(currentTipoOp)

      // Se a empresa opera apenas em Serviços e a aba for produtos, redirecionar
      if (currentTipoOp === 'Serviços' && activeTab !== 'servicos') {
        setActiveTab('servicos')
      } else if (currentTipoOp === 'Produtos' && activeTab !== 'produtos') {
        setActiveTab('produtos')
      }

      // Calcular saldo de estoque e controle de entrada por produto
      // Regra de estoque: contabilizar APENAS itens que entraram de fato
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

      // Ordenação alfabética pt-BR garantida via sortByNome
      setProducts(sortByNome(prodsRes, (p) => p.nome))
      setGroups(sortByNome(groupsRes, (g) => g.nome))
      setStockMap(map)
      setProductsWithEntry(hasEntryMap)
    } catch (err) {
      console.error(err)
      toast({
        title: 'Erro',
        description: 'Não foi possível carregar os produtos e serviços.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  // Sincronizar parâmetro de tab na URL
  const handleTabChange = (val: string) => {
    const newTab = val as 'produtos' | 'servicos'
    setActiveTab(newTab)
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev)
      next.set('tab', newTab)
      return next
    })
  }

  const handleDelete = async () => {
    if (!deleteId) return
    try {
      await pb.collection('products').delete(deleteId)
      toast({ title: 'Item excluído com sucesso.' })
      setDeleteId(null)
      setSelectedProductIds((prev) => prev.filter((id) => id !== deleteId))
      loadData()
    } catch (err: any) {
      toast({
        title: 'Erro',
        description: err?.message || 'Falha ao excluir.',
        variant: 'destructive',
      })
    }
  }

  // Duplicação de item cadastrado (produtos e serviços): copia APENAS os dados de
  // cadastro — nunca vínculos de histórico/transações (OS, notas, movimentações).
  const handleDuplicate = async (p: ProductModel) => {
    if (duplicatingId) return
    setDuplicatingId(p.id)
    try {
      // Nome único: remove sufixo de cópia anterior, se houver
      const stripCopy = (s: string) => s.replace(/\s*\(C[óo]pia( \d+)?\)\s*$/i, '').trim()
      const baseNome = stripCopy(p.nome || '')

      // Gera um novo código sequencial (PRO-xxx para produtos, SVC-xxx para serviços),
      // exatamente no mesmo padrão de criação do zero, nunca copiando o código original.
      const isServico = p.tipo === 'Serviço'
      const prefix = isServico ? 'SVC' : 'PRO'
      const codigo = await getNextSequence('products', prefix)

      // Remove metadados do registro original (id, datas, expand) — só dados de cadastro
      const {
        id: _id,
        created: _created,
        updated: _updated,
        expand: _expand,
        collectionId: _cid,
        collectionName: _cname,
        ...dadosCadastro
      } = p as unknown as Record<string, unknown>

      let novo: ProductModel
      let finalCodigo = codigo
      try {
        novo = await pb.collection('products').create<ProductModel>({
          ...dadosCadastro,
          codigo: finalCodigo,
          nome: `${baseNome} (Cópia)`,
        })
      } catch (createErr: any) {
        // Se houver colisão de código por concorrência/UNIQUE, gera a próxima sequência e tenta novamente
        if (
          createErr?.message?.includes('codigo') ||
          createErr?.message?.includes('UNIQUE') ||
          createErr?.data?.data?.codigo
        ) {
          finalCodigo = await getNextSequence('products', prefix)
          novo = await pb.collection('products').create<ProductModel>({
            ...dadosCadastro,
            codigo: finalCodigo,
            nome: `${baseNome} (Cópia)`,
          })
        } else {
          throw createErr
        }
      }

      toast({
        title: 'Item duplicado',
        description: `Criado "${finalCodigo}" a partir de "${p.nome}". Ajuste os dados e salve.`,
      })
      await loadData()
      // Abre direto para edição do novo item, para ajustar nome/preço antes de usar
      navigate(`/produtos-servicos/${novo.id}/editar`)
    } catch (err: any) {
      console.error(err)
      toast({
        title: 'Erro ao duplicar',
        description: err?.message || 'Não foi possível criar a cópia do item.',
        variant: 'destructive',
      })
    } finally {
      setDuplicatingId(null)
    }
  }

  const toggleSelectProduct = (id: string) => {
    setSelectedProductIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    )
  }

  const clearSelection = () => {
    setSelectedProductIds([])
  }

  const selectedProductsList = products.filter((p) => selectedProductIds.includes(p.id))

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

  // Segmentação estrita em memória: Produtos vs Serviços
  const allProductsList = products.filter((p) => p.tipo !== 'Serviço')
  const allServicesList = products.filter((p) => p.tipo === 'Serviço')

  const incompleteServices = allServicesList.filter((p) => isServiceFiscalIncomplete(p))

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

  // Filtragem e ordenação pt-BR de Produtos
  const filteredProducts = allProductsList.filter((p) => {
    const matchesSearch =
      p.nome.toLowerCase().includes(prodSearch.toLowerCase()) ||
      p.codigo.toLowerCase().includes(prodSearch.toLowerCase()) ||
      (p.fabricante || '').toLowerCase().includes(prodSearch.toLowerCase()) ||
      (p.fornecedor_padrao || '').toLowerCase().includes(prodSearch.toLowerCase())
    const matchesGroup = prodGroup === 'all' || p.grupo === prodGroup

    let matchesStock = true
    const currentStock = stockMap[p.id] ?? 0
    const hasEntry = Boolean(productsWithEntry[p.id])
    if (prodStockFilter === 'low') {
      matchesStock =
        hasEntry && (p.estoque_minimo || 0) > 0 && currentStock < (p.estoque_minimo || 0)
    } else if (prodStockFilter === 'with_stock') {
      matchesStock = hasEntry && currentStock > 0
    } else if (prodStockFilter === 'no_stock') {
      matchesStock = !hasEntry || currentStock <= 0
    }

    return matchesSearch && matchesGroup && matchesStock
  })
  const sortedProducts = sortByNome(filteredProducts, (p) => p.nome)

  // Filtragem e ordenação pt-BR de Serviços
  const filteredServices = allServicesList.filter((p) => {
    const matchesSearch =
      p.nome.toLowerCase().includes(servSearch.toLowerCase()) ||
      p.codigo.toLowerCase().includes(servSearch.toLowerCase()) ||
      (p.lc116 || '').toLowerCase().includes(servSearch.toLowerCase()) ||
      (p.codigo_municipal || '').toLowerCase().includes(servSearch.toLowerCase())
    const matchesGroup = servGroup === 'all' || p.grupo === servGroup

    let matchesFiscal = true
    if (servFiscalFilter === 'incomplete') {
      matchesFiscal = isServiceFiscalIncomplete(p)
    } else if (servFiscalFilter === 'internal') {
      matchesFiscal = Boolean(p.nao_faturavel)
    } else if (servFiscalFilter === 'ok') {
      matchesFiscal = !p.nao_faturavel && !isServiceFiscalIncomplete(p)
    }

    return matchesSearch && matchesGroup && matchesFiscal
  })
  const sortedServices = sortByNome(filteredServices, (p) => p.nome)

  const canSeeCost = role === 'Admin' || role === 'Financeiro'

  // Controles de visibilidade de abas conforme tipo_operacao da empresa
  const showTabProducts = tipoOperacao === 'Ambos' || tipoOperacao === 'Produtos'
  const showTabServices = tipoOperacao === 'Ambos' || tipoOperacao === 'Serviços'

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold tracking-tight text-slate-900">
              {tipoOperacao === 'Serviços'
                ? 'Catálogo de Serviços'
                : tipoOperacao === 'Produtos'
                  ? 'Catálogo de Produtos'
                  : 'Produtos & Serviços'}
            </h2>
            {tipoOperacao !== 'Ambos' && (
              <Badge
                variant="outline"
                className="text-[10px] text-teal-800 border-teal-300 bg-teal-50"
              >
                Operação: {tipoOperacao}
              </Badge>
            )}
          </div>
          <p className="text-xs text-slate-500">
            {tipoOperacao === 'Serviços'
              ? 'Gestão de serviços prestados, valores de hora/etapa e tributação municipal (LC 116 / NFS-e).'
              : tipoOperacao === 'Produtos'
                ? 'Gestão de materiais e equipamentos, fornecedores, estoque mínimo e campos fiscais de NF-e.'
                : 'Cadastre e gerencie itens físicos e serviços prestados em áreas e formulários dedicados.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link to="/produtos-servicos/grupos">
            <Button size="sm" variant="outline" className="text-xs border-slate-300">
              <FolderPlus className="mr-1.5 h-3.5 w-3.5" /> Grupos & Categorias
            </Button>
          </Link>

          <Button
            size="sm"
            variant="outline"
            onClick={() => setBrandsModalOpen(true)}
            title="Cadastrar e gerenciar marcas e fabricantes de produtos"
            className="text-xs border-amber-300 text-amber-900 bg-amber-50/50 hover:bg-amber-100/70"
          >
            <Tag className="mr-1.5 h-3.5 w-3.5 text-amber-700" /> Marcas & Fabricantes
          </Button>

          {showTabServices && (
            <>
              <Button
                size="sm"
                variant="outline"
                onClick={handleExportIncomplete}
                title="Exportar planilha de serviços sem classificação fiscal (XLSX/CSV)"
                className="text-xs border-amber-300 text-amber-900 bg-amber-50/50 hover:bg-amber-100/70"
              >
                <Download className="mr-1.5 h-3.5 w-3.5 text-amber-700" />
                Exportar Fiscal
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
                  <Upload className="mr-1.5 h-3.5 w-3.5 text-teal-700" /> Importar Fiscal
                </Button>
              )}
            </>
          )}

          {/* Botão de Juntar Itens Repetidos quando houver 2+ selecionados */}
          {selectedProductIds.length >= 2 && (
            <Button
              size="sm"
              onClick={() => setMergeDialogOpen(true)}
              className="bg-teal-800 hover:bg-teal-900 text-white font-semibold text-xs shadow-xs animate-in fade-in"
            >
              <Combine className="mr-1.5 h-3.5 w-3.5" /> Juntar Itens ({selectedProductIds.length})
            </Button>
          )}

          {hasPermission('produtos', 'create') && (
            <div className="flex items-center gap-1.5">
              {/* Botão contextual ou duplo se Ambos */}
              {tipoOperacao === 'Ambos' ? (
                <>
                  <Link to="/produtos-servicos/novo?tipo=produto">
                    <Button
                      size="sm"
                      className="bg-teal-700 hover:bg-teal-800 text-white font-medium text-xs shadow-xs"
                    >
                      <Plus className="mr-1.5 h-3.5 w-3.5" /> Novo Produto
                    </Button>
                  </Link>
                  <Link to="/produtos-servicos/novo?tipo=servico">
                    <Button
                      size="sm"
                      className="bg-purple-700 hover:bg-purple-800 text-white font-medium text-xs shadow-xs"
                    >
                      <Plus className="mr-1.5 h-3.5 w-3.5" /> Novo Serviço
                    </Button>
                  </Link>
                </>
              ) : tipoOperacao === 'Serviços' ? (
                <Link to="/produtos-servicos/novo?tipo=servico">
                  <Button
                    size="sm"
                    className="bg-purple-700 hover:bg-purple-800 text-white font-medium text-xs shadow-xs"
                  >
                    <Plus className="mr-1.5 h-3.5 w-3.5" /> Novo Serviço
                  </Button>
                </Link>
              ) : (
                <Link to="/produtos-servicos/novo?tipo=produto">
                  <Button
                    size="sm"
                    className="bg-teal-700 hover:bg-teal-800 text-white font-medium text-xs shadow-xs"
                  >
                    <Plus className="mr-1.5 h-3.5 w-3.5" /> Novo Produto
                  </Button>
                </Link>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Banner de pendências fiscais quando houver serviços sem classificação (se Serviços ativo) */}
      {showTabServices && incompleteServices.length > 0 && (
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
              onClick={() => {
                setActiveTab('servicos')
                setServFiscalFilter('incomplete')
              }}
              className="h-7 text-xs border-amber-300 bg-white text-amber-900 hover:bg-amber-100"
            >
              Ver Pendentes ({incompleteServices.length})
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

      {/* Banner de Itens Selecionados para Mescla */}
      {selectedProductIds.length > 0 && (
        <div className="bg-teal-50 border border-teal-200 rounded-lg p-3 text-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
          <div className="flex items-center gap-2">
            <Combine className="h-4 w-4 text-teal-700 shrink-0" />
            <div>
              <span className="font-bold text-teal-950">
                {selectedProductIds.length} item(ns) selecionado(s) para mescla/deduplicação
              </span>
              <p className="text-[11px] text-teal-800 mt-0.5">
                {selectedProductIds.length < 2
                  ? 'Selecione pelo menos mais um item repetido para habilitar a junção.'
                  : 'Clique no botão "Juntar Itens" para escolher qual registro permanecerá e reatribuir todos os vínculos.'}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {selectedProductIds.length >= 2 && (
              <Button
                size="sm"
                onClick={() => setMergeDialogOpen(true)}
                className="h-7 text-xs bg-teal-800 hover:bg-teal-900 text-white font-semibold"
              >
                <Combine className="mr-1 h-3 w-3" /> Juntar Itens Selecionados
              </Button>
            )}
            <Button
              size="sm"
              variant="outline"
              onClick={clearSelection}
              className="h-7 text-xs border-teal-300 text-teal-900 hover:bg-teal-100"
            >
              Limpar Seleção
            </Button>
          </div>
        </div>
      )}

      {/* Navegação em Abas Separadas para Produtos e Serviços */}
      <Tabs value={activeTab} onValueChange={handleTabChange} className="space-y-4">
        {tipoOperacao === 'Ambos' && (
          <TabsList className="bg-slate-100 p-1 border border-slate-200">
            {showTabProducts && (
              <TabsTrigger
                value="produtos"
                className="text-xs font-semibold data-[state=active]:bg-white data-[state=active]:text-teal-800 data-[state=active]:shadow-xs gap-2 px-4"
              >
                <Package className="h-3.5 w-3.5 text-teal-700" />
                Produtos Físicos
                <Badge
                  variant="secondary"
                  className="ml-1 text-[10px] px-1.5 py-0 h-4 bg-teal-100 text-teal-800"
                >
                  {allProductsList.length}
                </Badge>
              </TabsTrigger>
            )}
            {showTabServices && (
              <TabsTrigger
                value="servicos"
                className="text-xs font-semibold data-[state=active]:bg-white data-[state=active]:text-purple-800 data-[state=active]:shadow-xs gap-2 px-4"
              >
                <Wrench className="h-3.5 w-3.5 text-purple-700" />
                Serviços Prestados
                <Badge
                  variant="secondary"
                  className="ml-1 text-[10px] px-1.5 py-0 h-4 bg-purple-100 text-purple-800"
                >
                  {allServicesList.length}
                </Badge>
                {incompleteServices.length > 0 && (
                  <span
                    className="h-2 w-2 rounded-full bg-amber-500 animate-pulse"
                    title="Pendências fiscais"
                  />
                )}
              </TabsTrigger>
            )}
          </TabsList>
        )}

        {/* ============================================================ */}
        {/* ABA 1: PRODUTOS FÍSICOS                                      */}
        {/* ============================================================ */}
        {showTabProducts && (
          <TabsContent value="produtos" className="space-y-4 m-0">
            {/* Barra de Filtro de Produtos */}
            <Card className="border-slate-200 shadow-sm">
              <CardContent className="p-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="relative">
                    <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <Input
                      placeholder="Buscar por código, produto, marca ou fornecedor..."
                      value={prodSearch}
                      onChange={(e) => setProdSearch(e.target.value)}
                      className="pl-9 text-xs h-9"
                    />
                  </div>
                  <div>
                    <select
                      className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-xs"
                      value={prodGroup}
                      onChange={(e) => setProdGroup(e.target.value)}
                    >
                      <option value="all">Todos os Grupos de Produtos</option>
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
                      value={prodStockFilter}
                      onChange={(e) => setProdStockFilter(e.target.value as any)}
                    >
                      <option value="all">Todo o Estoque</option>
                      <option value="low">Abaixo do Mínimo / Alerta</option>
                      <option value="with_stock">Com Saldo Positivo (&gt; 0)</option>
                      <option value="no_stock">Sem Entrada / Zerado</option>
                    </select>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
                  <span>
                    Exibindo <strong>{sortedProducts.length}</strong> de {allProductsList.length}{' '}
                    produto(s) cadastrados
                  </span>
                  <span className="text-[11px] text-slate-400">
                    Ordenação alfabética pt-BR • Apenas produtos movimentam estoque
                  </span>
                </div>
              </CardContent>
            </Card>

            {/* Tabela de Produtos */}
            <Card className="border-slate-200 shadow-sm">
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-3 w-10 text-center">
                          <span className="sr-only">Selecionar</span>
                        </th>
                        <th className="px-3 py-3 w-12 text-center">Foto</th>
                        <th className="px-4 py-3">Código</th>
                        <th className="px-4 py-3">Produto / Descrição</th>
                        <th className="px-4 py-3">Grupo / Subgrupo</th>
                        <th className="px-4 py-3">Marca / Fornecedor</th>
                        <th className="px-4 py-3 text-right">Preço Venda</th>
                        {canSeeCost && <th className="px-4 py-3 text-right">Custo Unit.</th>}
                        <th className="px-4 py-3 text-center">Estoque Real</th>
                        <th className="px-4 py-3 text-center">Status</th>
                        <th className="px-4 py-3 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {sortedProducts.map((p) => {
                        const hasEntry = Boolean(productsWithEntry[p.id])
                        const currentStock = stockMap[p.id] ?? 0
                        const isLow =
                          hasEntry &&
                          (p.estoque_minimo || 0) > 0 &&
                          currentStock < (p.estoque_minimo || 0)
                        const isSelected = selectedProductIds.includes(p.id)

                        return (
                          <tr
                            key={p.id}
                            className={`transition-colors ${
                              isSelected ? 'bg-teal-50/60' : 'hover:bg-slate-50/80'
                            }`}
                          >
                            <td className="px-3 py-3.5 text-center">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => toggleSelectProduct(p.id)}
                                title="Selecionar para mesclar"
                                className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-500 cursor-pointer"
                              />
                            </td>
                            <td className="px-3 py-3.5 text-center">
                              <SafeProductImage
                                src={p.foto_url}
                                alt={p.nome}
                                className="h-10 w-10 rounded border border-slate-200 object-cover mx-auto"
                                fallbackClassName="h-10 w-10 rounded bg-slate-100 flex items-center justify-center text-slate-400 border border-slate-200 mx-auto"
                              />
                            </td>
                            <td className="px-4 py-3.5 font-mono font-semibold text-slate-900 whitespace-nowrap">
                              {p.codigo}
                            </td>
                            <td className="px-4 py-3.5">
                              <Link
                                to={`/produtos-servicos/${p.id}/editar`}
                                className="font-medium text-slate-900 hover:text-teal-700 hover:underline block"
                              >
                                {p.nome}
                              </Link>
                              {p.ncm && (
                                <span className="text-[10px] text-slate-400 block font-mono">
                                  NCM: {p.ncm} {p.cfop ? `| CFOP: ${p.cfop}` : ''}
                                </span>
                              )}
                              {p.cest && (
                                <span
                                  className="inline-flex items-center gap-1 mt-0.5 px-1.5 py-0 h-4 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-semibold font-mono"
                                  title="CEST — Convênio ICMS 142/2018 (passível de ST)"
                                >
                                  CEST {p.cest}
                                  {p.sujeito_a_st ? ' · ST' : ''}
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
                              {p.subgrupo && (
                                <span className="text-[10px] text-slate-500 block mt-0.5">
                                  {p.subgrupo}
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3.5 text-slate-600">
                              <span className="font-medium text-slate-800 block">
                                {p.fabricante || '—'}
                              </span>
                              {p.fornecedor_padrao && (
                                <span
                                  className="text-[10px] text-slate-400 block truncate max-w-[140px]"
                                  title={p.fornecedor_padrao}
                                >
                                  Forn: {p.fornecedor_padrao}
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3.5 text-right font-semibold text-slate-900 whitespace-nowrap">
                              {formatCurrency(p.preco_venda)}
                            </td>
                            {canSeeCost && (
                              <td className="px-4 py-3.5 text-right text-slate-500 whitespace-nowrap">
                                {formatCurrency(p.custo_unitario)}
                              </td>
                            )}
                            <td className="px-4 py-3.5 text-center">
                              {hasEntry ? (
                                <div className="inline-flex flex-col items-center">
                                  <span
                                    className={`inline-flex px-2 py-0.5 rounded-full text-[11px] font-bold font-mono ${
                                      isLow
                                        ? 'bg-rose-100 text-rose-700 border border-rose-200'
                                        : 'bg-emerald-100 text-emerald-800'
                                    }`}
                                    title={`Saldo real: ${currentStock} | Mínimo: ${p.estoque_minimo || 0}`}
                                  >
                                    {currentStock} {p.unidade_medida || 'UN'}
                                  </span>
                                  {isLow && (
                                    <span className="text-[9px] text-rose-600 font-medium">
                                      Abaixo mín ({p.estoque_minimo})
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <span
                                  className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-slate-100 text-slate-500 border border-slate-200"
                                  title="Produto sem movimento de entrada registrado no estoque"
                                >
                                  —{' '}
                                  <span className="ml-1 text-[9px] text-slate-400">
                                    (sem entrada)
                                  </span>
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
                            <td className="px-4 py-3.5 text-right space-x-1 whitespace-nowrap">
                              {hasPermission('produtos', 'update') && (
                                <Link to={`/produtos-servicos/${p.id}/editar`}>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    title="Editar Produto"
                                    className="h-8 w-8 text-slate-600 hover:text-teal-700"
                                  >
                                    <Edit2 className="h-3.5 w-3.5" />
                                  </Button>
                                </Link>
                              )}
                              {hasPermission('produtos', 'create') && (
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => handleDuplicate(p)}
                                  disabled={duplicatingId !== null}
                                  title="Duplicar Produto"
                                  className="h-8 w-8 text-slate-600 hover:text-teal-700"
                                >
                                  <Copy className="h-3.5 w-3.5" />
                                </Button>
                              )}
                              {hasPermission('produtos', 'delete') && (
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => setDeleteId(p.id)}
                                  title="Excluir Produto"
                                  className="h-8 w-8 text-slate-400 hover:text-rose-600"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                      {!loading && sortedProducts.length === 0 && (
                        <tr>
                          <td
                            colSpan={canSeeCost ? 10 : 9}
                            className="py-8 text-center text-slate-400"
                          >
                            Nenhum produto físico encontrado com os filtros aplicados.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        )}

        {/* ============================================================ */}
        {/* ABA 2: SERVIÇOS PRESTADOS                                    */}
        {/* ============================================================ */}
        {showTabServices && (
          <TabsContent value="servicos" className="space-y-4 m-0">
            {/* Barra de Filtro de Serviços */}
            <Card className="border-slate-200 shadow-sm">
              <CardContent className="p-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="relative">
                    <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <Input
                      placeholder="Buscar por código, descrição do serviço, item LC 116 ou código municipal..."
                      value={servSearch}
                      onChange={(e) => setServSearch(e.target.value)}
                      className="pl-9 text-xs h-9"
                    />
                  </div>
                  <div>
                    <select
                      className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-xs"
                      value={servGroup}
                      onChange={(e) => setServGroup(e.target.value)}
                    >
                      <option value="all">Todos os Grupos de Serviços</option>
                      {groups.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.nome}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Filtros Rápidos de Classificação Fiscal para Serviços */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-slate-500 text-[11px] font-medium mr-1">
                      Filtro Fiscal:
                    </span>
                    <Button
                      type="button"
                      variant={servFiscalFilter === 'all' ? 'default' : 'ghost'}
                      size="sm"
                      onClick={() => setServFiscalFilter('all')}
                      className={`h-6 text-[11px] px-2.5 rounded-full ${
                        servFiscalFilter === 'all'
                          ? 'bg-slate-800 text-white'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      Todos ({allServicesList.length})
                    </Button>
                    <Button
                      type="button"
                      variant={servFiscalFilter === 'incomplete' ? 'default' : 'ghost'}
                      size="sm"
                      onClick={() => setServFiscalFilter('incomplete')}
                      className={`h-6 text-[11px] px-2.5 rounded-full ${
                        servFiscalFilter === 'incomplete'
                          ? 'bg-amber-600 text-white'
                          : 'text-amber-800 hover:bg-amber-50'
                      }`}
                    >
                      <AlertCircle className="h-3 w-3 mr-1 text-amber-500" />
                      Pendentes ({incompleteServices.length})
                    </Button>
                    <Button
                      type="button"
                      variant={servFiscalFilter === 'internal' ? 'default' : 'ghost'}
                      size="sm"
                      onClick={() => setServFiscalFilter('internal')}
                      className={`h-6 text-[11px] px-2.5 rounded-full ${
                        servFiscalFilter === 'internal'
                          ? 'bg-purple-700 text-white'
                          : 'text-purple-800 hover:bg-purple-50'
                      }`}
                    >
                      <Building2 className="h-3 w-3 mr-1 text-purple-600" />
                      Uso interno ({allServicesList.filter((p) => p.nao_faturavel).length})
                    </Button>
                    <Button
                      type="button"
                      variant={servFiscalFilter === 'ok' ? 'default' : 'ghost'}
                      size="sm"
                      onClick={() => setServFiscalFilter('ok')}
                      className={`h-6 text-[11px] px-2.5 rounded-full ${
                        servFiscalFilter === 'ok'
                          ? 'bg-teal-700 text-white'
                          : 'text-teal-800 hover:bg-teal-50'
                      }`}
                    >
                      <ShieldCheck className="h-3 w-3 mr-1 text-teal-600" />
                      Classificados (
                      {
                        allServicesList.filter(
                          (p) => !p.nao_faturavel && !isServiceFiscalIncomplete(p),
                        ).length
                      }
                      )
                    </Button>
                  </div>

                  <span className="text-[11px] text-slate-400">
                    Serviços não possuem estoque físico • Suporte a NFS-e e LC 116
                  </span>
                </div>
              </CardContent>
            </Card>

            {/* Tabela de Serviços */}
            <Card className="border-slate-200 shadow-sm">
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200">
                      <tr>
                        <th className="px-3 py-3 w-10 text-center">
                          <span className="sr-only">Selecionar</span>
                        </th>
                        <th className="px-4 py-3">Código</th>
                        <th className="px-4 py-3">
                          Descrição do Serviço / Tributação Fiscal (NFS-e)
                        </th>
                        <th className="px-4 py-3">Grupo / Subgrupo</th>
                        <th className="px-4 py-3 text-center">Unidade</th>
                        <th className="px-4 py-3 text-right">Preço de Venda</th>
                        {canSeeCost && <th className="px-4 py-3 text-right">Custo Base</th>}
                        <th className="px-4 py-3 text-center">Status</th>
                        <th className="px-4 py-3 text-right">Ações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {sortedServices.map((p) => {
                        const isSelected = selectedProductIds.includes(p.id)
                        return (
                          <tr
                            key={p.id}
                            className={`transition-colors ${
                              isSelected ? 'bg-purple-50/60' : 'hover:bg-slate-50/80'
                            }`}
                          >
                            <td className="px-3 py-3.5 text-center">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => toggleSelectProduct(p.id)}
                                title="Selecionar para mesclar"
                                className="h-4 w-4 rounded border-slate-300 text-purple-700 focus:ring-purple-500 cursor-pointer"
                              />
                            </td>
                            <td className="px-4 py-3.5 font-mono font-semibold text-slate-900 whitespace-nowrap">
                              {p.codigo}
                            </td>
                            <td className="px-4 py-3.5">
                              <Link
                                to={`/produtos-servicos/${p.id}/editar`}
                                className="font-medium text-slate-900 hover:text-purple-700 hover:underline block"
                              >
                                {p.nome}
                              </Link>

                              {/* Painel fiscal de serviços com suporte a quick-edit inline */}
                              <div className="mt-1">
                                {quickEditId === p.id ? (
                                  <div
                                    onClick={(e) => e.stopPropagation()}
                                    className="p-2.5 bg-amber-50/90 rounded border border-amber-300 space-y-2 mt-1 shadow-sm"
                                  >
                                    <div className="text-[10px] font-bold text-amber-900 flex items-center justify-between">
                                      <span>
                                        Edição Rápida Fiscal (NFS-e / Prefeitura / LC 116)
                                      </span>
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
                                        {p.lc116_codigo6 && (
                                          <Badge
                                            variant="outline"
                                            className="font-mono text-[9px] font-semibold text-purple-700 bg-purple-50 border-purple-200 px-1 py-0 h-4"
                                            title="Código NFS-e Nacional (6 dígitos)"
                                          >
                                            Nac: {p.lc116_codigo6}
                                          </Badge>
                                        )}
                                        <span className="text-slate-500">
                                          {p.codigo_emissao ? `LC: ${p.codigo_emissao}` : 'LC: -'}
                                          {p.lc116 ? ` (${p.lc116})` : ''}
                                          {p.cnae ? ` | CNAE: ${p.cnae}` : ''}
                                          {p.codigo_municipal
                                            ? ` | Mun: ${p.codigo_municipal}`
                                            : ''}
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
                                        className="text-purple-700 hover:text-purple-900 hover:underline font-sans text-[10px] ml-1 flex items-center gap-0.5"
                                        title="Editar códigos fiscais do serviço"
                                      >
                                        <FileText className="h-2.5 w-2.5" /> Editar fiscal
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3.5">
                              {p.expand?.grupo ? (
                                <span
                                  className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium text-white shadow-xs"
                                  style={{ backgroundColor: p.expand.grupo.cor || '#7C3AED' }}
                                >
                                  {p.expand.grupo.nome}
                                </span>
                              ) : (
                                <span className="text-slate-400">-</span>
                              )}
                              {p.subgrupo && (
                                <span className="text-[10px] text-slate-500 block mt-0.5">
                                  {p.subgrupo}
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3.5 text-center font-medium text-slate-600">
                              <Badge
                                variant="outline"
                                className="border-purple-200 text-purple-800 bg-purple-50/50 text-[10px]"
                              >
                                {p.unidade_medida || 'H'}
                              </Badge>
                            </td>
                            <td className="px-4 py-3.5 text-right font-semibold text-slate-900 whitespace-nowrap">
                              {formatCurrency(p.preco_venda)}
                            </td>
                            {canSeeCost && (
                              <td className="px-4 py-3.5 text-right text-slate-500 whitespace-nowrap">
                                {formatCurrency(p.custo_unitario)}
                              </td>
                            )}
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
                            <td className="px-4 py-3.5 text-right space-x-1 whitespace-nowrap">
                              {hasPermission('produtos', 'update') && (
                                <Link to={`/produtos-servicos/${p.id}/editar`}>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    title="Editar Serviço"
                                    className="h-8 w-8 text-slate-600 hover:text-purple-700"
                                  >
                                    <Edit2 className="h-3.5 w-3.5" />
                                  </Button>
                                </Link>
                              )}
                              {hasPermission('produtos', 'create') && (
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => handleDuplicate(p)}
                                  disabled={duplicatingId !== null}
                                  title="Duplicar Serviço"
                                  className="h-8 w-8 text-slate-600 hover:text-purple-700"
                                >
                                  <Copy className="h-3.5 w-3.5" />
                                </Button>
                              )}
                              {hasPermission('produtos', 'delete') && (
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => setDeleteId(p.id)}
                                  title="Excluir Serviço"
                                  className="h-8 w-8 text-slate-400 hover:text-rose-600"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                      {!loading && sortedServices.length === 0 && (
                        <tr>
                          <td
                            colSpan={canSeeCost ? 8 : 7}
                            className="py-8 text-center text-slate-400"
                          >
                            Nenhum serviço encontrado com os filtros aplicados.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        )}
      </Tabs>

      {/* FRENTE 3: Diálogo de Mescla / Deduplicação de Itens Repetidos */}
      <ProductMergeDialog
        open={mergeDialogOpen}
        onOpenChange={setMergeDialogOpen}
        selectedProducts={selectedProductsList}
        onSuccess={() => {
          setSelectedProductIds([])
          loadData()
          toast({
            title: 'Itens mesclados com sucesso',
            description: 'Os itens selecionados foram fundidos e as referências atualizadas.',
          })
        }}
      />

      {/* Import Fiscal Dialog */}
      <ImportFiscalDialog
        open={importDialogOpen}
        onOpenChange={setImportDialogOpen}
        onSuccess={loadData}
      />

      {/* Diálogo de Marcas e Fabricantes */}
      <BrandsManufacturersModal
        open={brandsModalOpen}
        onOpenChange={setBrandsModalOpen}
        onChanged={loadData}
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
