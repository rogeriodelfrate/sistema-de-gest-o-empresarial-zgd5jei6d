import React, { useState, useEffect } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { ProductGroupModel, ProductSubgroupModel, SystemModel, UnitModel } from '@/types/erp'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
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
import { sortByNome } from '@/lib/sortUtils'
import {
  ArrowLeft,
  Plus,
  Edit2,
  Trash2,
  Loader2,
  FolderTree,
  Tags,
  Ruler,
  CheckCircle2,
  XCircle,
} from 'lucide-react'

export default function ProductGroups() {
  const [searchParams, setSearchParams] = useSearchParams()
  const initialTab = (searchParams.get('tab') as 'groups' | 'subgroups' | 'units') || 'groups'
  const [activeTab, setActiveTab] = useState<'groups' | 'subgroups' | 'units'>(
    ['groups', 'subgroups', 'units'].includes(initialTab) ? initialTab : 'groups',
  )

  const { toast } = useToast()

  // Estados dos dados
  const [groups, setGroups] = useState<ProductGroupModel[]>([])
  const [subgroups, setSubgroups] = useState<ProductSubgroupModel[]>([])
  const [systems, setSystems] = useState<SystemModel[]>([])
  const [units, setUnits] = useState<UnitModel[]>([])
  const [loading, setLoading] = useState(true)

  // Modais de exclusão
  const [deleteTarget, setDeleteTarget] = useState<{
    type: 'group' | 'subgroup' | 'unit'
    id: string
    nome: string
  } | null>(null)

  // Dialog Grupo
  const [groupDialogOpen, setGroupDialogOpen] = useState(false)
  const [editingGroup, setEditingGroup] = useState<ProductGroupModel | null>(null)
  const [groupForm, setGroupForm] = useState({ nome: '', cor: '#0F766E' })
  const [groupSubmitting, setGroupSubmitting] = useState(false)

  // Dialog Subgrupo
  const [subDialogOpen, setSubDialogOpen] = useState(false)
  const [editingSubgroup, setEditingSubgroup] = useState<ProductSubgroupModel | null>(null)
  const [subForm, setSubForm] = useState({
    nome: '',
    grupo: '',
    system_id: '',
    descricao: '',
    cor: '#0284c7',
  })
  const [subSubmitting, setSubSubmitting] = useState(false)

  // Dialog Unidade
  const [unitDialogOpen, setUnitDialogOpen] = useState(false)
  const [editingUnit, setEditingUnit] = useState<UnitModel | null>(null)
  const [unitForm, setUnitForm] = useState({
    nome: '',
    sigla: '',
    ativo: true,
    ordem: 1,
  })
  const [unitSubmitting, setUnitSubmitting] = useState(false)

  // Carregar todos os dados
  const loadAll = async () => {
    setLoading(true)
    try {
      const [grps, subs, syss, unts] = await Promise.all([
        pb.collection('product_groups').getFullList<ProductGroupModel>({ sort: 'nome' }),
        pb.collection('product_subgroups').getFullList<ProductSubgroupModel>({
          sort: 'nome',
          expand: 'grupo,system_id',
        }),
        pb.collection('systems').getFullList<SystemModel>({ sort: 'ordem,nome' }),
        pb.collection('units').getFullList<UnitModel>({ sort: 'ordem,nome' }),
      ])
      setGroups(sortByNome(grps, (g) => g.nome))
      setSubgroups(sortByNome(subs, (s) => s.nome))
      setSystems(syss)
      setUnits(unts)
    } catch (err: any) {
      console.error(err)
      toast({
        title: 'Erro ao carregar dados',
        description: err?.message || 'Falha ao sincronizar com o banco de dados.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
  }, [])

  const handleTabChange = (val: 'groups' | 'subgroups' | 'units') => {
    setActiveTab(val)
    setSearchParams({ tab: val })
  }

  // ===================== CRUD GRUPOS =====================
  const handleOpenCreateGroup = () => {
    setEditingGroup(null)
    setGroupForm({ nome: '', cor: '#0F766E' })
    setGroupDialogOpen(true)
  }

  const handleOpenEditGroup = (g: ProductGroupModel) => {
    setEditingGroup(g)
    setGroupForm({ nome: g.nome, cor: g.cor || '#0F766E' })
    setGroupDialogOpen(true)
  }

  const handleSaveGroup = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!groupForm.nome.trim()) return

    setGroupSubmitting(true)
    try {
      if (editingGroup) {
        await pb.collection('product_groups').update(editingGroup.id, {
          nome: groupForm.nome.trim(),
          cor: groupForm.cor,
        })
        toast({ title: 'Grupo atualizado!' })
      } else {
        await pb.collection('product_groups').create({
          nome: groupForm.nome.trim(),
          cor: groupForm.cor,
        })
        toast({ title: 'Grupo cadastrado com sucesso!' })
      }
      setGroupDialogOpen(false)
      loadAll()
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar grupo',
        description: err?.message || 'Falha ao gravar.',
        variant: 'destructive',
      })
    } finally {
      setGroupSubmitting(false)
    }
  }

  // ===================== CRUD SUBGRUPOS =====================
  const handleOpenCreateSub = () => {
    setEditingSubgroup(null)
    setSubForm({
      nome: '',
      grupo: groups[0]?.id || '',
      system_id: systems[0]?.id || '',
      descricao: '',
      cor: '#0284c7',
    })
    setSubDialogOpen(true)
  }

  const handleOpenEditSub = (sg: ProductSubgroupModel) => {
    setEditingSubgroup(sg)
    setSubForm({
      nome: sg.nome,
      grupo: sg.grupo || '',
      system_id: sg.system_id || '',
      descricao: sg.descricao || '',
      cor: sg.cor || '#0284c7',
    })
    setSubDialogOpen(true)
  }

  const handleSaveSub = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!subForm.nome.trim()) {
      toast({
        title: 'Atenção',
        description: 'Nome do subgrupo é obrigatório.',
        variant: 'destructive',
      })
      return
    }

    setSubSubmitting(true)
    try {
      const payload = {
        nome: subForm.nome.trim(),
        grupo: subForm.grupo || null,
        system_id: subForm.system_id || null,
        descricao: subForm.descricao.trim(),
        cor: subForm.cor || '#0284c7',
      }
      if (editingSubgroup) {
        await pb.collection('product_subgroups').update(editingSubgroup.id, payload)
        toast({ title: 'Subgrupo atualizado!' })
      } else {
        await pb.collection('product_subgroups').create(payload)
        toast({ title: 'Subgrupo criado com sucesso!' })
      }
      setSubDialogOpen(false)
      loadAll()
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar subgrupo',
        description: err?.message || 'Falha ao salvar.',
        variant: 'destructive',
      })
    } finally {
      setSubSubmitting(false)
    }
  }

  // ===================== CRUD UNIDADES =====================
  const handleOpenCreateUnit = () => {
    setEditingUnit(null)
    setUnitForm({
      nome: '',
      sigla: '',
      ativo: true,
      ordem: (units.length || 0) + 1,
    })
    setUnitDialogOpen(true)
  }

  const handleOpenEditUnit = (u: UnitModel) => {
    setEditingUnit(u)
    setUnitForm({
      nome: u.nome,
      sigla: u.sigla || '',
      ativo: u.ativo !== false,
      ordem: u.ordem || 1,
    })
    setUnitDialogOpen(true)
  }

  const handleSaveUnit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!unitForm.nome.trim()) {
      toast({
        title: 'Atenção',
        description: 'Nome da unidade de medida é obrigatório.',
        variant: 'destructive',
      })
      return
    }

    setUnitSubmitting(true)
    try {
      const payload = {
        nome: unitForm.nome.trim(),
        sigla: unitForm.sigla.trim().toLowerCase(),
        ativo: Boolean(unitForm.ativo),
        ordem: Number(unitForm.ordem) || 1,
      }

      if (editingUnit) {
        await pb.collection('units').update(editingUnit.id, payload)
        toast({ title: 'Unidade atualizada!' })
      } else {
        await pb.collection('units').create(payload)
        toast({ title: 'Unidade cadastrada com sucesso!' })
      }
      setUnitDialogOpen(false)
      loadAll()
    } catch (err: any) {
      toast({
        title: 'Erro ao salvar unidade',
        description: err?.message || 'Falha ao salvar unidade.',
        variant: 'destructive',
      })
    } finally {
      setUnitSubmitting(false)
    }
  }

  // ===================== EXCLUSÃO =====================
  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    try {
      if (deleteTarget.type === 'group') {
        await pb.collection('product_groups').delete(deleteTarget.id)
        toast({ title: 'Grupo removido com sucesso.' })
      } else if (deleteTarget.type === 'subgroup') {
        await pb.collection('product_subgroups').delete(deleteTarget.id)
        toast({ title: 'Subgrupo removido com sucesso.' })
      } else if (deleteTarget.type === 'unit') {
        await pb.collection('units').delete(deleteTarget.id)
        toast({ title: 'Unidade removida com sucesso.' })
      }
      setDeleteTarget(null)
      loadAll()
    } catch (err: any) {
      toast({
        title: 'Erro ao remover',
        description: err?.message || 'Não foi possível concluir a exclusão.',
        variant: 'destructive',
      })
    }
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link to="/produtos-servicos">
            <Button variant="ghost" size="icon" className="h-9 w-9 text-slate-600">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div>
            <h2 className="text-xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
              <FolderTree className="h-5 w-5 text-teal-800" /> Grupos, Subgrupos &amp; Unidades
            </h2>
            <p className="text-xs text-slate-500">
              Organização hierárquica dos itens de catálogo: categorias gerais, subcategorias
              vinculadas a sistemas e unidades de medida para estoque e conversão.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {activeTab === 'groups' && (
            <Button
              size="sm"
              onClick={handleOpenCreateGroup}
              className="bg-teal-700 hover:bg-teal-800 text-white font-medium text-xs shadow-xs"
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" /> Novo Grupo
            </Button>
          )}
          {activeTab === 'subgroups' && (
            <Button
              size="sm"
              onClick={handleOpenCreateSub}
              className="bg-teal-700 hover:bg-teal-800 text-white font-medium text-xs shadow-xs"
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" /> Novo Subgrupo
            </Button>
          )}
          {activeTab === 'units' && (
            <Button
              size="sm"
              onClick={handleOpenCreateUnit}
              className="bg-teal-700 hover:bg-teal-800 text-white font-medium text-xs shadow-xs"
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" /> Nova Unidade
            </Button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <Tabs
        value={activeTab}
        onValueChange={(val) => handleTabChange(val as any)}
        className="w-full space-y-4"
      >
        <TabsList className="bg-slate-100 p-1 rounded-lg grid grid-cols-3 max-w-md">
          <TabsTrigger
            value="groups"
            className="text-xs font-semibold data-[state=active]:bg-white data-[state=active]:text-teal-900 data-[state=active]:shadow-xs flex items-center gap-1.5"
          >
            <FolderTree className="h-3.5 w-3.5" /> Grupos ({groups.length})
          </TabsTrigger>
          <TabsTrigger
            value="subgroups"
            className="text-xs font-semibold data-[state=active]:bg-white data-[state=active]:text-teal-900 data-[state=active]:shadow-xs flex items-center gap-1.5"
          >
            <Tags className="h-3.5 w-3.5" /> Subgrupos ({subgroups.length})
          </TabsTrigger>
          <TabsTrigger
            value="units"
            className="text-xs font-semibold data-[state=active]:bg-white data-[state=active]:text-teal-900 data-[state=active]:shadow-xs flex items-center gap-1.5"
          >
            <Ruler className="h-3.5 w-3.5" /> UNIDADES ({units.length})
          </TabsTrigger>
        </TabsList>

        {/* ===================== ABA 1: GRUPOS ===================== */}
        <TabsContent value="groups" className="space-y-4 m-0">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            {groups.map((g) => (
              <Card
                key={g.id}
                className="border-slate-200 shadow-sm hover:shadow-md transition-all"
              >
                <CardHeader className="p-4 pb-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div
                        className="h-4 w-4 rounded-full border border-black/10 shrink-0"
                        style={{ backgroundColor: g.cor || '#0F766E' }}
                      />
                      <CardTitle className="text-sm font-bold text-slate-900 truncate">
                        {g.nome}
                      </CardTitle>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="p-4 pt-2">
                  <div className="flex items-center justify-between text-xs text-slate-400 pt-2 border-t border-slate-100">
                    <span className="font-mono text-[11px]">{g.cor || '#0F766E'}</span>
                    <div className="space-x-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleOpenEditGroup(g)}
                        className="h-7 w-7 text-slate-600 hover:text-teal-700"
                        title="Editar grupo"
                      >
                        <Edit2 className="h-3 w-3" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setDeleteTarget({ type: 'group', id: g.id, nome: g.nome })}
                        className="h-7 w-7 text-slate-400 hover:text-rose-600"
                        title="Excluir grupo"
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}

            {!loading && groups.length === 0 && (
              <div className="col-span-full py-12 text-center text-slate-400">
                Nenhum grupo cadastrado ainda. Clique em &quot;Novo Grupo&quot; acima.
              </div>
            )}
          </div>
        </TabsContent>

        {/* ===================== ABA 2: SUBGRUPOS ===================== */}
        <TabsContent value="subgroups" className="space-y-4 m-0">
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="py-3 px-4 border-b border-slate-100 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Tags className="h-4 w-4 text-teal-800" /> Subgrupos Vinculados a Sistemas
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Subcategorias refinadas vinculadas aos sistemas técnicos (CFTV, Alarme, Controle
                  de Acesso etc.) e grupos pais.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3 w-12 text-center">Cor</th>
                      <th className="px-4 py-3">Nome do Subgrupo</th>
                      <th className="px-4 py-3">Sistema Vinculado</th>
                      <th className="px-4 py-3">Grupo Pai</th>
                      <th className="px-4 py-3">Descrição</th>
                      <th className="px-4 py-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {subgroups.map((sg) => {
                      const linkedSys =
                        sg.expand?.system_id || systems.find((s) => s.id === sg.system_id)
                      const linkedGrp = sg.expand?.grupo || groups.find((g) => g.id === sg.grupo)

                      return (
                        <tr key={sg.id} className="hover:bg-slate-50/80">
                          <td className="px-4 py-3 text-center">
                            <div
                              className="h-4 w-4 rounded-full border shadow-2xs mx-auto"
                              style={{ backgroundColor: sg.cor || '#0284c7' }}
                            />
                          </td>
                          <td className="px-4 py-3 font-semibold text-slate-900">{sg.nome}</td>
                          <td className="px-4 py-3">
                            {linkedSys ? (
                              <Badge
                                variant="outline"
                                className="font-semibold"
                                style={{
                                  borderColor: linkedSys.cor || '#0284c7',
                                  color: linkedSys.cor || '#0284c7',
                                }}
                              >
                                {linkedSys.nome}
                              </Badge>
                            ) : (
                              <span className="text-slate-400">Nenhum</span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            {linkedGrp ? (
                              <span className="text-slate-700 font-medium">{linkedGrp.nome}</span>
                            ) : (
                              <span className="text-slate-400">Geral</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-slate-600">{sg.descricao || '-'}</td>
                          <td className="px-4 py-3 text-right space-x-1">
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() => handleOpenEditSub(sg)}
                              className="h-8 w-8 text-slate-600 hover:text-teal-800"
                              title="Editar Subgrupo"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() =>
                                setDeleteTarget({
                                  type: 'subgroup',
                                  id: sg.id,
                                  nome: sg.nome,
                                })
                              }
                              className="h-8 w-8 text-slate-400 hover:text-rose-600"
                              title="Excluir Subgrupo"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </td>
                        </tr>
                      )
                    })}
                    {!loading && subgroups.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-400">
                          Nenhum subgrupo cadastrado. Clique em &quot;Novo Subgrupo&quot; acima.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ===================== ABA 3: UNIDADES ===================== */}
        <TabsContent value="units" className="space-y-4 m-0">
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="py-3 px-4 border-b border-slate-100 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Ruler className="h-4 w-4 text-teal-800" /> Unidades de Medida de Estoque &amp;
                  Venda
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Unidades utilizadas nos cadastros de produtos, desmembramento em notas de compra e
                  orçamentos (ex.: Unidade, Metro, Bobina, Pacote, Caixa, Rolo).
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3 w-16 text-center">Ordem</th>
                      <th className="px-4 py-3">Nome da Unidade</th>
                      <th className="px-4 py-3">Sigla / Abreviatura</th>
                      <th className="px-4 py-3 text-center">Status</th>
                      <th className="px-4 py-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {units.map((u) => (
                      <tr key={u.id} className="hover:bg-slate-50/80">
                        <td className="px-4 py-3 text-center font-mono font-semibold text-slate-500">
                          {u.ordem || '-'}
                        </td>
                        <td className="px-4 py-3 font-bold text-slate-900">{u.nome}</td>
                        <td className="px-4 py-3 font-mono">
                          {u.sigla ? (
                            <Badge
                              variant="outline"
                              className="bg-slate-50 text-slate-700 border-slate-200 font-mono text-[11px]"
                            >
                              {u.sigla}
                            </Badge>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-center">
                          {u.ativo !== false ? (
                            <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200 text-[10px] font-semibold gap-1">
                              <CheckCircle2 className="h-3 w-3" /> Ativa
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-slate-500 text-[10px] gap-1">
                              <XCircle className="h-3 w-3" /> Inativa
                            </Badge>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right space-x-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleOpenEditUnit(u)}
                            className="h-8 w-8 text-slate-600 hover:text-teal-800"
                            title="Editar Unidade"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() =>
                              setDeleteTarget({
                                type: 'unit',
                                id: u.id,
                                nome: u.nome,
                              })
                            }
                            className="h-8 w-8 text-slate-400 hover:text-rose-600"
                            title="Excluir Unidade"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                    {!loading && units.length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-slate-400">
                          Nenhuma unidade cadastrada. Clique em &quot;Nova Unidade&quot; acima.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* ===================== MODAL DE GRUPO ===================== */}
      <Dialog open={groupDialogOpen} onOpenChange={setGroupDialogOpen}>
        <DialogContent className="max-w-md">
          <form onSubmit={handleSaveGroup}>
            <DialogHeader>
              <DialogTitle className="text-base font-bold text-slate-900">
                {editingGroup ? 'Editar Grupo' : 'Novo Grupo de Produtos'}
              </DialogTitle>
            </DialogHeader>

            <div className="space-y-4 py-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Nome do Grupo *</Label>
                <Input
                  value={groupForm.nome}
                  onChange={(e) => setGroupForm({ ...groupForm, nome: e.target.value })}
                  placeholder="Ex: Painéis Elétricos, Cabeamento, Automação..."
                  required
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Cor de Identificação</Label>
                <div className="flex items-center gap-3">
                  <input
                    type="color"
                    value={groupForm.cor}
                    onChange={(e) => setGroupForm({ ...groupForm, cor: e.target.value })}
                    className="h-9 w-12 rounded cursor-pointer border border-slate-200 p-0.5 bg-white"
                  />
                  <Input
                    value={groupForm.cor}
                    onChange={(e) => setGroupForm({ ...groupForm, cor: e.target.value })}
                    placeholder="#0F766E"
                    className="h-9 text-xs font-mono w-32"
                  />
                  <div
                    className="px-3 py-1 rounded text-xs font-semibold text-white shadow-xs"
                    style={{ backgroundColor: groupForm.cor }}
                  >
                    Prévia do Chip
                  </div>
                </div>
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setGroupDialogOpen(false)}>
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={groupSubmitting}
                className="bg-teal-700 hover:bg-teal-800 text-white text-xs"
              >
                {groupSubmitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : editingGroup ? (
                  'Atualizar Grupo'
                ) : (
                  'Salvar Grupo'
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ===================== MODAL DE SUBGRUPO ===================== */}
      <Dialog open={subDialogOpen} onOpenChange={setSubDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Tags className="h-4 w-4 text-teal-800" />
              {editingSubgroup ? 'Editar Subgrupo' : 'Novo Subgrupo'}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveSub} className="space-y-4 pt-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Nome do Subgrupo *</Label>
              <Input
                value={subForm.nome}
                onChange={(e) => setSubForm({ ...subForm, nome: e.target.value })}
                placeholder="Ex: Câmeras Dome IP"
                required
                className="h-9 text-xs"
              />
            </div>

            {/* Vínculo com Sistema */}
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Sistema Vinculado *</Label>
              <Select
                value={subForm.system_id || 'none'}
                onValueChange={(val) =>
                  setSubForm({ ...subForm, system_id: val === 'none' ? '' : val })
                }
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Selecione o sistema..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Nenhum / Não Atrelado</SelectItem>
                  {systems.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      <div className="flex items-center gap-2">
                        <span
                          className="h-2 w-2 rounded-full inline-block"
                          style={{ backgroundColor: s.cor || '#0284c7' }}
                        />
                        <span>{s.nome}</span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[10px] text-slate-500">
                Atrela os produtos deste subgrupo ao sistema selecionado no editor de propostas.
              </p>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Grupo Pai Vinculado (Opcional)
              </Label>
              <Select
                value={subForm.grupo || 'none'}
                onValueChange={(val) =>
                  setSubForm({ ...subForm, grupo: val === 'none' ? '' : val })
                }
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Selecione o grupo..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Nenhum / Geral</SelectItem>
                  {groups.map((g) => (
                    <SelectItem key={g.id} value={g.id}>
                      {g.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Cor</Label>
                <div className="flex items-center gap-2">
                  <Input
                    type="color"
                    value={subForm.cor}
                    onChange={(e) => setSubForm({ ...subForm, cor: e.target.value })}
                    className="h-9 w-14 p-1 cursor-pointer"
                  />
                  <span className="text-xs font-mono text-slate-600">{subForm.cor}</span>
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Descrição Breve</Label>
                <Input
                  value={subForm.descricao}
                  onChange={(e) => setSubForm({ ...subForm, descricao: e.target.value })}
                  placeholder="Ex: Para vigilância perimetral"
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setSubDialogOpen(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={subSubmitting}
                className="bg-teal-700 hover:bg-teal-800 text-white text-xs"
              >
                {subSubmitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : editingSubgroup ? (
                  'Atualizar Subgrupo'
                ) : (
                  'Salvar Subgrupo'
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ===================== MODAL DE UNIDADE ===================== */}
      <Dialog open={unitDialogOpen} onOpenChange={setUnitDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Ruler className="h-4 w-4 text-teal-800" />
              {editingUnit ? 'Editar Unidade de Medida' : 'Nova Unidade de Medida'}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveUnit} className="space-y-4 pt-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Nome da Unidade *</Label>
              <Input
                value={unitForm.nome}
                onChange={(e) => setUnitForm({ ...unitForm, nome: e.target.value })}
                placeholder="Ex: Bobina, Pacote, Metro, Rolo, Caixa..."
                required
                className="h-9 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Sigla / Abreviatura</Label>
                <Input
                  value={unitForm.sigla}
                  onChange={(e) => setUnitForm({ ...unitForm, sigla: e.target.value })}
                  placeholder="Ex: m, un, cx, rolo, pct"
                  className="h-9 text-xs font-mono"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Ordem de Exibição</Label>
                <Input
                  type="number"
                  min="1"
                  value={unitForm.ordem}
                  onChange={(e) =>
                    setUnitForm({ ...unitForm, ordem: parseInt(e.target.value, 10) || 1 })
                  }
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <input
                type="checkbox"
                id="unit-ativo"
                checked={unitForm.ativo}
                onChange={(e) => setUnitForm({ ...unitForm, ativo: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-teal-700"
              />
              <Label
                htmlFor="unit-ativo"
                className="text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Unidade Ativa para produtos e entradas
              </Label>
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setUnitDialogOpen(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={unitSubmitting}
                className="bg-teal-700 hover:bg-teal-800 text-white text-xs"
              >
                {unitSubmitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : editingUnit ? (
                  'Atualizar Unidade'
                ) : (
                  'Salvar Unidade'
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ===================== MODAL DE EXCLUSÃO ===================== */}
      <Dialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900">
              Confirmar Exclusão
            </DialogTitle>
          </DialogHeader>
          <p className="text-xs text-slate-600">
            Deseja realmente remover{' '}
            <strong className="text-slate-900">{deleteTarget?.nome}</strong>?
            {deleteTarget?.type === 'group' &&
              ' Os produtos associados continuarão existindo sem grupo vinculado.'}
          </p>
          <DialogFooter className="gap-2 pt-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setDeleteTarget(null)}
              className="text-xs"
            >
              Cancelar
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={handleConfirmDelete}
              className="text-xs"
            >
              Excluir
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
