import React, { useState, useEffect } from 'react'
import {
  HeartHandshake,
  Plus,
  Trash2,
  DollarSign,
  Percent,
  Search,
  CheckCircle2,
  Edit2,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'
import pb from '@/lib/pocketbase/client'
import { RhBenefitCatalogModel } from '@/types/erp'
import { formatCurrency } from '@/lib/formatters'

const CATEGORIAS_BENEFICIO = [
  'Alimentação / Refeição',
  'Transporte',
  'Saúde & Odonto',
  'Educação',
  'Auxílio / Custo',
  'Seguro / Previdência',
  'Outros',
]

interface RhBeneficiosTabProps {
  canManage: boolean
  onCatalogChanged?: () => void
}

export function RhBeneficiosTab({ canManage, onCatalogChanged }: RhBeneficiosTabProps) {
  const { toast } = useToast()
  const [catalog, setCatalog] = useState<RhBenefitCatalogModel[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [categoriaFilter, setCategoriaFilter] = useState<string>('todos')
  const [showDialog, setShowDialog] = useState(false)
  const [editingItem, setEditingItem] = useState<RhBenefitCatalogModel | null>(null)
  const [saving, setSaving] = useState(false)

  // Form states
  const [nome, setNome] = useState('')
  const [codigo, setCodigo] = useState('')
  const [categoria, setCategoria] = useState(CATEGORIAS_BENEFICIO[0])
  const [fornecedorOperadora, setFornecedorOperadora] = useState('')
  const [valorPadrao, setValorPadrao] = useState('')
  const [percentualDescontoClt, setPercentualDescontoClt] = useState('')
  const [descricao, setDescricao] = useState('')

  const loadCatalog = async () => {
    setLoading(true)
    try {
      const records = await pb.collection('rh_benefit_catalog').getFullList<RhBenefitCatalogModel>({
        sort: 'categoria,nome',
      })
      setCatalog(records)
    } catch (err) {
      console.error('Erro ao carregar catálogo central de benefícios:', err)
      toast({
        title: 'Erro ao carregar benefícios',
        description: 'Não foi possível carregar a tabela corporativa de benefícios.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadCatalog()
  }, [])

  const handleOpenCreate = () => {
    setEditingItem(null)
    setNome('')
    setCodigo('')
    setCategoria(CATEGORIAS_BENEFICIO[0])
    setFornecedorOperadora('')
    setValorPadrao('')
    setPercentualDescontoClt('')
    setDescricao('')
    setShowDialog(true)
  }

  const handleOpenEdit = (item: RhBenefitCatalogModel) => {
    setEditingItem(item)
    setNome(item.nome)
    setCodigo(item.codigo || '')
    setCategoria(item.categoria || CATEGORIAS_BENEFICIO[0])
    setFornecedorOperadora(item.fornecedor_operadora || '')
    setValorPadrao(item.valor_padrao ? String(item.valor_padrao) : '')
    setPercentualDescontoClt(
      item.percentual_desconto_clt ? String(item.percentual_desconto_clt) : '',
    )
    setDescricao(item.descricao || '')
    setShowDialog(true)
  }

  const handleSaveBenefit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!nome.trim()) {
      toast({
        title: 'Nome obrigatório',
        description: 'Informe a denominação do benefício.',
        variant: 'destructive',
      })
      return
    }

    setSaving(true)
    try {
      const payload: Partial<RhBenefitCatalogModel> = {
        nome: nome.trim(),
        codigo: codigo.trim() || undefined,
        categoria: categoria as any,
        fornecedor_operadora: fornecedorOperadora.trim() || undefined,
        valor_padrao: valorPadrao ? Number(valorPadrao) : undefined,
        percentual_desconto_clt: percentualDescontoClt ? Number(percentualDescontoClt) : undefined,
        descricao: descricao.trim() || undefined,
        ativo: true,
      }

      if (editingItem) {
        await pb.collection('rh_benefit_catalog').update(editingItem.id, payload)
        toast({
          title: 'Benefício atualizado',
          description: 'Registro do catálogo do RH salvo com sucesso.',
        })
      } else {
        await pb.collection('rh_benefit_catalog').create(payload)
        toast({
          title: 'Benefício cadastrado',
          description: 'Novo benefício corporativo adicionado ao catálogo.',
        })
      }

      setShowDialog(false)
      loadCatalog()
      if (onCatalogChanged) onCatalogChanged()
    } catch (err) {
      console.error('Erro ao salvar benefício no catálogo:', err)
      toast({
        title: 'Erro ao salvar',
        description: 'Não foi possível gravar o benefício corporativo.',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteBenefit = async (id: string) => {
    if (!confirm('Deseja excluir este benefício do catálogo central corporativo?')) return
    try {
      await pb.collection('rh_benefit_catalog').delete(id)
      toast({
        title: 'Benefício excluído',
        description: 'Registro removido da tabela central de benefícios.',
      })
      loadCatalog()
      if (onCatalogChanged) onCatalogChanged()
    } catch (err) {
      console.error('Erro ao excluir do catálogo:', err)
      toast({
        title: 'Erro ao excluir',
        description: 'Não foi possível remover o registro.',
        variant: 'destructive',
      })
    }
  }

  const filteredCatalog = catalog.filter((item) => {
    const matchesSearch =
      !search.trim() ||
      item.nome.toLowerCase().includes(search.toLowerCase()) ||
      (item.codigo && item.codigo.toLowerCase().includes(search.toLowerCase())) ||
      (item.fornecedor_operadora &&
        item.fornecedor_operadora.toLowerCase().includes(search.toLowerCase()))

    const matchesCat = categoriaFilter === 'todos' || item.categoria === categoriaFilter

    return matchesSearch && matchesCat
  })

  return (
    <div className="space-y-4">
      {/* Topo com filtros e ações */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative min-w-[220px] flex-1">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              type="text"
              placeholder="Buscar por benefício, código ou operadora..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 h-9 text-xs"
            />
          </div>

          <div className="w-52">
            <Select value={categoriaFilter} onValueChange={setCategoriaFilter}>
              <SelectTrigger className="h-9 text-xs">
                <SelectValue placeholder="Categoria" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todos">Todas as Categorias</SelectItem>
                {CATEGORIAS_BENEFICIO.map((cat) => (
                  <SelectItem key={cat} value={cat}>
                    {cat}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {canManage && (
          <Button
            type="button"
            onClick={handleOpenCreate}
            size="sm"
            className="h-9 bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold shrink-0"
          >
            <Plus className="h-4 w-4 mr-1.5" />
            Novo Benefício Corporativo
          </Button>
        )}
      </div>

      {/* Grid de Benefícios do Catálogo Central */}
      {loading ? (
        <div className="p-8 text-center text-xs text-slate-500 bg-white rounded-xl border border-slate-200">
          Carregando catálogo corporativo de benefícios...
        </div>
      ) : filteredCatalog.length === 0 ? (
        <div className="p-12 text-center bg-white rounded-xl border border-slate-200 space-y-2">
          <HeartHandshake className="h-10 w-10 text-slate-300 mx-auto" />
          <h4 className="text-sm font-semibold text-slate-700">Nenhum benefício cadastrado</h4>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            {canManage
              ? 'Cadastre itens como Vale Refeição (VR), Vale Transporte (VT), Plano de Saúde e Odonto para atribuir aos colaboradores na aba DP.'
              : 'Nenhum benefício configurado na tabela central de RH.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredCatalog.map((item) => (
            <div
              key={item.id}
              className="p-4 rounded-xl border border-slate-200 bg-white shadow-2xs hover:shadow-xs transition-all flex flex-col justify-between space-y-3"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-teal-800">
                      {item.categoria || 'Geral'}
                    </span>
                    <h4 className="font-bold text-slate-900 text-sm mt-0.5">{item.nome}</h4>
                    {item.fornecedor_operadora && (
                      <p className="text-xs text-slate-500 font-medium">
                        Operadora: {item.fornecedor_operadora}
                      </p>
                    )}
                  </div>

                  {canManage && (
                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleOpenEdit(item)}
                        className="h-7 w-7 p-0 text-slate-400 hover:text-teal-700"
                        title="Editar benefício"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDeleteBenefit(item.id)}
                        className="h-7 w-7 p-0 text-slate-400 hover:text-rose-600"
                        title="Excluir benefício"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs bg-teal-50/50 p-2.5 rounded-lg border border-teal-100/70">
                  <div>
                    <span className="text-teal-900/70 text-[10px] block">Valor Padrão</span>
                    <strong className="font-mono text-teal-950 font-bold">
                      {item.valor_padrao ? formatCurrency(item.valor_padrao) : 'A combinar'}
                    </strong>
                  </div>
                  <div>
                    <span className="text-teal-900/70 text-[10px] block">Desconto CLT</span>
                    <strong className="font-mono text-rose-700 font-bold">
                      {item.percentual_desconto_clt
                        ? `${item.percentual_desconto_clt}% em folha`
                        : 'Sem desconto'}
                    </strong>
                  </div>
                </div>

                {item.descricao && (
                  <p className="text-xs text-slate-600 bg-slate-50 p-2 rounded-lg border border-slate-100">
                    {item.descricao}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Modal de Cadastro / Edição */}
      <Dialog open={showDialog} onOpenChange={setShowDialog}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <HeartHandshake className="h-5 w-5 text-teal-600" />
              {editingItem ? 'Editar Benefício Corporativo' : 'Novo Benefício Corporativo'}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Defina as regras e valores padrão do benefício corporativo no RH.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveBenefit} className="space-y-3 pt-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Nome do Benefício *</Label>
              <Input
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                placeholder="Ex: Vale Alimentação / Refeição (VR)"
                required
                className="h-9 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Categoria</Label>
                <Select value={categoria} onValueChange={setCategoria}>
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {CATEGORIAS_BENEFICIO.map((cat) => (
                      <SelectItem key={cat} value={cat}>
                        {cat}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Código / Sigla</Label>
                <Input
                  value={codigo}
                  onChange={(e) => setCodigo(e.target.value)}
                  placeholder="Ex: VR-01"
                  className="h-9 text-xs font-mono uppercase"
                />
              </div>

              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs font-semibold text-slate-700">
                  Fornecedor / Operadora
                </Label>
                <Input
                  value={fornecedorOperadora}
                  onChange={(e) => setFornecedorOperadora(e.target.value)}
                  placeholder="Ex: Alelo, Sodexo, Ticket, Unimed..."
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Valor Padrão (R$)</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={valorPadrao}
                  onChange={(e) => setValorPadrao(e.target.value)}
                  placeholder="Ex: 650.00"
                  className="h-9 text-xs font-mono"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  Desconto em Folha (%)
                </Label>
                <Input
                  type="number"
                  step="0.1"
                  value={percentualDescontoClt}
                  onChange={(e) => setPercentualDescontoClt(e.target.value)}
                  placeholder="Ex: 6 para VT ou 20 para VR"
                  className="h-9 text-xs font-mono"
                />
              </div>

              <div className="space-y-1 sm:col-span-2">
                <Label className="text-xs font-semibold text-slate-700">Descrição / Regras</Label>
                <Textarea
                  rows={2}
                  value={descricao}
                  onChange={(e) => setDescricao(e.target.value)}
                  placeholder="Regras de concessão, elegibilidade e informações operacionais..."
                  className="text-xs"
                />
              </div>
            </div>

            <DialogFooter className="pt-3 border-t border-slate-100">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowDialog(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={saving}
                size="sm"
                className="text-xs bg-teal-700 hover:bg-teal-800 text-white font-semibold"
              >
                {saving ? 'Gravando...' : 'Salvar Benefício'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
