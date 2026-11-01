import React, { useState, useEffect } from 'react'
import { pb } from '@/lib/pocketbase/client'
import { ProductBrandModel, ProductManufacturerModel } from '@/types/erp'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { useToast } from '@/hooks/use-toast'
import { Plus, Pencil, Trash2, Tag, Factory, Search, Check, X, Loader2 } from 'lucide-react'

interface BrandsManufacturersModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  initialTab?: 'marcas' | 'fabricantes'
  onChanged?: () => void
}

export const BrandsManufacturersModal: React.FC<BrandsManufacturersModalProps> = ({
  open,
  onOpenChange,
  initialTab = 'marcas',
  onChanged,
}) => {
  const { toast } = useToast()
  const [activeTab, setActiveTab] = useState<'marcas' | 'fabricantes'>(initialTab)

  // Estados de Marcas
  const [brands, setBrands] = useState<ProductBrandModel[]>([])
  const [loadingBrands, setLoadingBrands] = useState(false)
  const [searchBrand, setSearchBrand] = useState('')
  const [editingBrandId, setEditingBrandId] = useState<string | null>(null)
  const [brandFormNome, setBrandFormNome] = useState('')
  const [brandFormDesc, setBrandFormDesc] = useState('')
  const [isSavingBrand, setIsSavingBrand] = useState(false)
  const [showAddBrand, setShowAddBrand] = useState(false)

  // Estados de Fabricantes
  const [manufacturers, setManufacturers] = useState<ProductManufacturerModel[]>([])
  const [loadingMfs, setLoadingMfs] = useState(false)
  const [searchMf, setSearchMf] = useState('')
  const [editingMfId, setEditingMfId] = useState<string | null>(null)
  const [mfFormNome, setMfFormNome] = useState('')
  const [mfFormDesc, setMfFormDesc] = useState('')
  const [isSavingMf, setIsSavingMf] = useState(false)
  const [showAddMf, setShowAddMf] = useState(false)

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab)
      loadBrands()
      loadManufacturers()
    }
  }, [open, initialTab])

  const loadBrands = async () => {
    try {
      setLoadingBrands(true)
      const list = await pb.collection('product_brands').getFullList<ProductBrandModel>({
        sort: 'nome',
      })
      setBrands(list)
    } catch (err) {
      console.error('Erro ao carregar marcas:', err)
    } finally {
      setLoadingBrands(false)
    }
  }

  const loadManufacturers = async () => {
    try {
      setLoadingMfs(true)
      const list = await pb
        .collection('product_manufacturers')
        .getFullList<ProductManufacturerModel>({
          sort: 'nome',
        })
      setManufacturers(list)
    } catch (err) {
      console.error('Erro ao carregar fabricantes:', err)
    } finally {
      setLoadingMfs(false)
    }
  }

  // Ações de Marcas
  const handleSaveBrand = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!brandFormNome.trim()) {
      toast({
        title: 'Nome obrigatório',
        description: 'Informe o nome da marca.',
        variant: 'destructive',
      })
      return
    }

    try {
      setIsSavingBrand(true)
      const data = {
        nome: brandFormNome.trim(),
        descricao: brandFormDesc.trim(),
        ativo: true,
      }

      if (editingBrandId) {
        await pb.collection('product_brands').update(editingBrandId, data)
        toast({
          title: 'Marca atualizada',
          description: `Marca "${data.nome}" atualizada com sucesso.`,
        })
      } else {
        await pb.collection('product_brands').create(data)
        toast({
          title: 'Marca cadastrada',
          description: `Marca "${data.nome}" adicionada com sucesso.`,
        })
      }

      setEditingBrandId(null)
      setBrandFormNome('')
      setBrandFormDesc('')
      setShowAddBrand(false)
      await loadBrands()
      onChanged?.()
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar marca',
        description: err.message || 'Verifique os dados e tente novamente.',
        variant: 'destructive',
      })
    } finally {
      setIsSavingBrand(false)
    }
  }

  const handleEditBrand = (b: ProductBrandModel) => {
    setEditingBrandId(b.id)
    setBrandFormNome(b.nome)
    setBrandFormDesc(b.descricao || '')
    setShowAddBrand(true)
  }

  const handleDeleteBrand = async (b: ProductBrandModel) => {
    if (!confirm(`Deseja realmente excluir a marca "${b.nome}"?`)) return
    try {
      await pb.collection('product_brands').delete(b.id)
      toast({ title: 'Marca removida', description: `Marca "${b.nome}" excluída.` })
      await loadBrands()
      onChanged?.()
    } catch (err: any) {
      toast({
        title: 'Erro ao excluir marca',
        description: err.message || 'Não foi possível excluir.',
        variant: 'destructive',
      })
    }
  }

  // Ações de Fabricantes
  const handleSaveMf = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!mfFormNome.trim()) {
      toast({
        title: 'Nome obrigatório',
        description: 'Informe o nome do fabricante.',
        variant: 'destructive',
      })
      return
    }

    try {
      setIsSavingMf(true)
      const data = {
        nome: mfFormNome.trim(),
        descricao: mfFormDesc.trim(),
        ativo: true,
      }

      if (editingMfId) {
        await pb.collection('product_manufacturers').update(editingMfId, data)
        toast({
          title: 'Fabricante atualizado',
          description: `Fabricante "${data.nome}" atualizado com sucesso.`,
        })
      } else {
        await pb.collection('product_manufacturers').create(data)
        toast({
          title: 'Fabricante cadastrado',
          description: `Fabricante "${data.nome}" adicionado com sucesso.`,
        })
      }

      setEditingMfId(null)
      setMfFormNome('')
      setMfFormDesc('')
      setShowAddMf(false)
      await loadManufacturers()
      onChanged?.()
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar fabricante',
        description: err.message || 'Verifique os dados e tente novamente.',
        variant: 'destructive',
      })
    } finally {
      setIsSavingMf(false)
    }
  }

  const handleEditMf = (m: ProductManufacturerModel) => {
    setEditingMfId(m.id)
    setMfFormNome(m.nome)
    setMfFormDesc(m.descricao || '')
    setShowAddMf(true)
  }

  const handleDeleteMf = async (m: ProductManufacturerModel) => {
    if (!confirm(`Deseja realmente excluir o fabricante "${m.nome}"?`)) return
    try {
      await pb.collection('product_manufacturers').delete(m.id)
      toast({ title: 'Fabricante removido', description: `Fabricante "${m.nome}" excluído.` })
      await loadManufacturers()
      onChanged?.()
    } catch (err: any) {
      toast({
        title: 'Erro ao excluir fabricante',
        description: err.message || 'Não foi possível excluir.',
        variant: 'destructive',
      })
    }
  }

  const filteredBrands = brands.filter(
    (b) =>
      b.nome.toLowerCase().includes(searchBrand.toLowerCase()) ||
      (b.descricao && b.descricao.toLowerCase().includes(searchBrand.toLowerCase())),
  )

  const filteredMfs = manufacturers.filter(
    (m) =>
      m.nome.toLowerCase().includes(searchMf.toLowerCase()) ||
      (m.descricao && m.descricao.toLowerCase().includes(searchMf.toLowerCase())),
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[88vh] flex flex-col p-6 overflow-hidden">
        <DialogHeader className="pb-3 border-b border-slate-100">
          <DialogTitle className="text-xl font-bold flex items-center gap-2 text-slate-900">
            <Tag className="w-5 h-5 text-amber-600" />
            Marcas & Fabricantes
          </DialogTitle>
          <DialogDescription className="text-sm text-slate-500">
            Cadastre e gerencie as marcas comerciais e fabricantes dos produtos e equipamentos.
          </DialogDescription>
        </DialogHeader>

        <Tabs
          value={activeTab}
          onValueChange={(val) => setActiveTab(val as 'marcas' | 'fabricantes')}
          className="flex-1 flex flex-col min-h-0 pt-3"
        >
          <TabsList className="grid grid-cols-2 w-full max-w-sm mb-4">
            <TabsTrigger value="marcas" className="flex items-center gap-2">
              <Tag className="w-4 h-4" />
              Marcas ({brands.length})
            </TabsTrigger>
            <TabsTrigger value="fabricantes" className="flex items-center gap-2">
              <Factory className="w-4 h-4" />
              Fabricantes ({manufacturers.length})
            </TabsTrigger>
          </TabsList>

          {/* ABA MARCAS */}
          <TabsContent value="marcas" className="flex-1 flex flex-col min-h-0 m-0">
            <div className="flex items-center justify-between gap-3 mb-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
                <Input
                  placeholder="Buscar marca por nome..."
                  value={searchBrand}
                  onChange={(e) => setSearchBrand(e.target.value)}
                  className="pl-9 h-9 text-sm"
                />
              </div>
              {!showAddBrand && (
                <Button
                  onClick={() => {
                    setEditingBrandId(null)
                    setBrandFormNome('')
                    setBrandFormDesc('')
                    setShowAddBrand(true)
                  }}
                  size="sm"
                  className="bg-amber-600 hover:bg-amber-700 text-white shrink-0"
                >
                  <Plus className="w-4 h-4 mr-1.5" />
                  Nova Marca
                </Button>
              )}
            </div>

            {/* Formulário de adicionar/editar Marca */}
            {showAddBrand && (
              <form
                onSubmit={handleSaveBrand}
                className="bg-amber-50/60 border border-amber-200/80 rounded-lg p-3.5 mb-3 text-sm animate-in fade-in"
              >
                <div className="font-semibold text-amber-900 mb-2 flex items-center justify-between">
                  <span>{editingBrandId ? 'Editar Marca' : 'Nova Marca'}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 w-6 p-0 text-slate-400 hover:text-slate-700"
                    onClick={() => setShowAddBrand(false)}
                  >
                    <X className="w-4 h-4" />
                  </Button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
                  <div>
                    <Label className="text-xs font-medium text-slate-700">Nome da Marca *</Label>
                    <Input
                      placeholder="Ex: Intelbras, Hikvision, PPA"
                      value={brandFormNome}
                      onChange={(e) => setBrandFormNome(e.target.value)}
                      className="h-8 text-sm mt-1 bg-white"
                      autoFocus
                    />
                  </div>
                  <div>
                    <Label className="text-xs font-medium text-slate-700">Descrição / Linha</Label>
                    <Input
                      placeholder="Ex: CFTV e Alarmes, Automação"
                      value={brandFormDesc}
                      onChange={(e) => setBrandFormDesc(e.target.value)}
                      className="h-8 text-sm mt-1 bg-white"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setShowAddBrand(false)}
                    disabled={isSavingBrand}
                  >
                    Cancelar
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    className="bg-amber-600 hover:bg-amber-700 text-white"
                    disabled={isSavingBrand}
                  >
                    {isSavingBrand ? (
                      <Loader2 className="w-4 h-4 animate-spin mr-1.5" />
                    ) : (
                      <Check className="w-4 h-4 mr-1.5" />
                    )}
                    {editingBrandId ? 'Salvar Alteração' : 'Cadastrar Marca'}
                  </Button>
                </div>
              </form>
            )}

            {/* Lista de Marcas */}
            <div className="flex-1 overflow-y-auto pr-1 divide-y divide-slate-100 border rounded-lg bg-slate-50/50">
              {loadingBrands ? (
                <div className="flex items-center justify-center py-12 text-slate-400 gap-2">
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>Carregando marcas...</span>
                </div>
              ) : filteredBrands.length === 0 ? (
                <div className="text-center py-12 text-slate-500 text-sm">
                  {searchBrand
                    ? 'Nenhuma marca encontrada para a busca.'
                    : 'Nenhuma marca cadastrada.'}
                </div>
              ) : (
                filteredBrands.map((b) => (
                  <div
                    key={b.id}
                    className="p-3 flex items-center justify-between hover:bg-white transition-colors gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm text-slate-800">{b.nome}</span>
                        {b.ativo === false && (
                          <Badge variant="outline" className="text-xs text-rose-600 bg-rose-50">
                            Inativa
                          </Badge>
                        )}
                      </div>
                      {b.descricao && (
                        <p className="text-xs text-slate-500 truncate mt-0.5">{b.descricao}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 w-8 p-0 text-slate-600 hover:text-slate-900"
                        onClick={() => handleEditBrand(b)}
                        title="Editar marca"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 w-8 p-0 text-rose-600 hover:text-rose-800 hover:bg-rose-50"
                        onClick={() => handleDeleteBrand(b)}
                        title="Excluir marca"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </TabsContent>

          {/* ABA FABRICANTES */}
          <TabsContent value="fabricantes" className="flex-1 flex flex-col min-h-0 m-0">
            <div className="flex items-center justify-between gap-3 mb-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
                <Input
                  placeholder="Buscar fabricante por nome..."
                  value={searchMf}
                  onChange={(e) => setSearchMf(e.target.value)}
                  className="pl-9 h-9 text-sm"
                />
              </div>
              {!showAddMf && (
                <Button
                  onClick={() => {
                    setEditingMfId(null)
                    setMfFormNome('')
                    setMfFormDesc('')
                    setShowAddMf(true)
                  }}
                  size="sm"
                  className="bg-amber-600 hover:bg-amber-700 text-white shrink-0"
                >
                  <Plus className="w-4 h-4 mr-1.5" />
                  Novo Fabricante
                </Button>
              )}
            </div>

            {/* Formulário de adicionar/editar Fabricante */}
            {showAddMf && (
              <form
                onSubmit={handleSaveMf}
                className="bg-amber-50/60 border border-amber-200/80 rounded-lg p-3.5 mb-3 text-sm animate-in fade-in"
              >
                <div className="font-semibold text-amber-900 mb-2 flex items-center justify-between">
                  <span>{editingMfId ? 'Editar Fabricante' : 'Novo Fabricante'}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 w-6 p-0 text-slate-400 hover:text-slate-700"
                    onClick={() => setShowAddMf(false)}
                  >
                    <X className="w-4 h-4" />
                  </Button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
                  <div>
                    <Label className="text-xs font-medium text-slate-700">
                      Razão Social / Nome do Fabricante *
                    </Label>
                    <Input
                      placeholder="Ex: Intelbras S.A., Furukawa Electric"
                      value={mfFormNome}
                      onChange={(e) => setMfFormNome(e.target.value)}
                      className="h-8 text-sm mt-1 bg-white"
                      autoFocus
                    />
                  </div>
                  <div>
                    <Label className="text-xs font-medium text-slate-700">
                      Observações / País de Origem
                    </Label>
                    <Input
                      placeholder="Ex: Fabricação Nacional, Indústria Brasileira"
                      value={mfFormDesc}
                      onChange={(e) => setMfFormDesc(e.target.value)}
                      className="h-8 text-sm mt-1 bg-white"
                    />
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setShowAddMf(false)}
                    disabled={isSavingMf}
                  >
                    Cancelar
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    className="bg-amber-600 hover:bg-amber-700 text-white"
                    disabled={isSavingMf}
                  >
                    {isSavingMf ? (
                      <Loader2 className="w-4 h-4 animate-spin mr-1.5" />
                    ) : (
                      <Check className="w-4 h-4 mr-1.5" />
                    )}
                    {editingMfId ? 'Salvar Alteração' : 'Cadastrar Fabricante'}
                  </Button>
                </div>
              </form>
            )}

            {/* Lista de Fabricantes */}
            <div className="flex-1 overflow-y-auto pr-1 divide-y divide-slate-100 border rounded-lg bg-slate-50/50">
              {loadingMfs ? (
                <div className="flex items-center justify-center py-12 text-slate-400 gap-2">
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>Carregando fabricantes...</span>
                </div>
              ) : filteredMfs.length === 0 ? (
                <div className="text-center py-12 text-slate-500 text-sm">
                  {searchMf
                    ? 'Nenhum fabricante encontrado para a busca.'
                    : 'Nenhum fabricante cadastrado.'}
                </div>
              ) : (
                filteredMfs.map((m) => (
                  <div
                    key={m.id}
                    className="p-3 flex items-center justify-between hover:bg-white transition-colors gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-sm text-slate-800">{m.nome}</span>
                        {m.ativo === false && (
                          <Badge variant="outline" className="text-xs text-rose-600 bg-rose-50">
                            Inativo
                          </Badge>
                        )}
                      </div>
                      {m.descricao && (
                        <p className="text-xs text-slate-500 truncate mt-0.5">{m.descricao}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 w-8 p-0 text-slate-600 hover:text-slate-900"
                        onClick={() => handleEditMf(m)}
                        title="Editar fabricante"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 w-8 p-0 text-rose-600 hover:text-rose-800 hover:bg-rose-50"
                        onClick={() => handleDeleteMf(m)}
                        title="Excluir fabricante"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}
