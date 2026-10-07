import React, { useState, useEffect } from 'react'
import pb from '@/lib/pocketbase/client'
import { SystemModel, EnvironmentModel, ProductSubgroupModel, ProductGroupModel } from '@/types/erp'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useToast } from '@/hooks/use-toast'
import {
  Layers,
  Cpu,
  MapPin,
  Tags,
  Plus,
  Edit2,
  Trash2,
  CheckCircle2,
  XCircle,
  HelpCircle,
} from 'lucide-react'

export default function EnvironmentsSystems() {
  const [activeTab, setActiveTab] = useState<'environments' | 'systems' | 'subgroups'>(
    'environments',
  )
  const { toast } = useToast()

  // Dados
  const [environments, setEnvironments] = useState<EnvironmentModel[]>([])
  const [systems, setSystems] = useState<SystemModel[]>([])
  const [subgroups, setSubgroups] = useState<ProductSubgroupModel[]>([])
  const [groups, setGroups] = useState<ProductGroupModel[]>([])
  const [loading, setLoading] = useState(true)

  // Modais de exclusão
  const [deleteTarget, setDeleteTarget] = useState<{
    type: 'env' | 'sys' | 'sub'
    id: string
    nome: string
  } | null>(null)

  // Dialog de Ambiente
  const [envDialogOpen, setEnvDialogOpen] = useState(false)
  const [editingEnv, setEditingEnv] = useState<EnvironmentModel | null>(null)
  const [envForm, setEnvForm] = useState({
    nome: '',
    descricao: '',
    tipo: 'Interno',
    ordem: 1,
  })

  // Dialog de Sistema
  const [sysDialogOpen, setSysDialogOpen] = useState(false)
  const [editingSys, setEditingSys] = useState<SystemModel | null>(null)
  const [sysForm, setSysForm] = useState({
    nome: '',
    descricao: '',
    cor: '#0284c7',
    ativo: true,
    ordem: 1,
  })

  // Dialog de Subgrupo
  const [subDialogOpen, setSubDialogOpen] = useState(false)
  const [editingSub, setEditingSub] = useState<ProductSubgroupModel | null>(null)
  const [subForm, setSubForm] = useState({
    nome: '',
    grupo: '',
    system_id: '',
    descricao: '',
    cor: '#0284c7',
  })

  const loadAll = async () => {
    try {
      setLoading(true)
      const [envRes, sysRes, subRes, grpRes] = await Promise.all([
        pb.collection('environments').getFullList<EnvironmentModel>({ sort: 'ordem,nome' }),
        pb.collection('systems').getFullList<SystemModel>({ sort: 'ordem,nome' }),
        pb.collection('product_subgroups').getFullList<ProductSubgroupModel>({
          sort: 'nome',
          expand: 'grupo,system_id',
        }),
        pb.collection('product_groups').getFullList<ProductGroupModel>({ sort: 'nome' }),
      ])
      setEnvironments(envRes)
      setSystems(sysRes)
      setSubgroups(subRes)
      setGroups(grpRes)
    } catch (err: any) {
      console.error(err)
      toast({
        title: 'Erro ao carregar dados',
        description: err?.message || 'Falha ao sincronizar com o banco.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
  }, [])

  // ===================== CRUD AMBIENTES =====================
  const handleOpenEnvDialog = (env?: EnvironmentModel) => {
    if (env) {
      setEditingEnv(env)
      setEnvForm({
        nome: env.nome,
        descricao: env.descricao || '',
        tipo: env.tipo || 'Interno',
        ordem: env.ordem || 1,
      })
    } else {
      setEditingEnv(null)
      setEnvForm({
        nome: '',
        descricao: '',
        tipo: 'Interno',
        ordem: (environments.length || 0) + 1,
      })
    }
    setEnvDialogOpen(true)
  }

  const handleSaveEnv = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!envForm.nome.trim()) {
      toast({
        title: 'Atenção',
        description: 'Nome do ambiente é obrigatório.',
        variant: 'destructive',
      })
      return
    }

    try {
      const payload = {
        nome: envForm.nome.trim(),
        descricao: envForm.descricao.trim(),
        tipo: envForm.tipo,
        ordem: Number(envForm.ordem) || 1,
      }
      if (editingEnv) {
        await pb.collection('environments').update(editingEnv.id, payload)
        toast({ title: 'Ambiente atualizado!' })
      } else {
        await pb.collection('environments').create(payload)
        toast({ title: 'Ambiente cadastrado com sucesso!' })
      }
      setEnvDialogOpen(false)
      loadAll()
    } catch (err: any) {
      toast({ title: 'Erro ao salvar ambiente', description: err?.message, variant: 'destructive' })
    }
  }

  // ===================== CRUD SISTEMAS =====================
  const handleOpenSysDialog = (sys?: SystemModel) => {
    if (sys) {
      setEditingSys(sys)
      setSysForm({
        nome: sys.nome,
        descricao: sys.descricao || '',
        cor: sys.cor || '#0284c7',
        ativo: sys.ativo !== false,
        ordem: sys.ordem || 1,
      })
    } else {
      setEditingSys(null)
      setSysForm({
        nome: '',
        descricao: '',
        cor: '#0284c7',
        ativo: true,
        ordem: (systems.length || 0) + 1,
      })
    }
    setSysDialogOpen(true)
  }

  const handleSaveSys = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!sysForm.nome.trim()) {
      toast({
        title: 'Atenção',
        description: 'Nome do sistema é obrigatório.',
        variant: 'destructive',
      })
      return
    }

    try {
      const payload = {
        nome: sysForm.nome.trim(),
        descricao: sysForm.descricao.trim(),
        cor: sysForm.cor || '#0284c7',
        ativo: Boolean(sysForm.ativo),
        ordem: Number(sysForm.ordem) || 1,
      }
      if (editingSys) {
        await pb.collection('systems').update(editingSys.id, payload)
        toast({ title: 'Sistema atualizado!' })
      } else {
        await pb.collection('systems').create(payload)
        toast({ title: 'Sistema cadastrado com sucesso!' })
      }
      setSysDialogOpen(false)
      loadAll()
    } catch (err: any) {
      toast({ title: 'Erro ao salvar sistema', description: err?.message, variant: 'destructive' })
    }
  }

  // ===================== CRUD SUBGRUPOS (VINCULADOS A SISTEMAS) =====================
  const handleOpenSubDialog = (sub?: ProductSubgroupModel) => {
    if (sub) {
      setEditingSub(sub)
      setSubForm({
        nome: sub.nome,
        grupo: sub.grupo || '',
        system_id: sub.system_id || '',
        descricao: sub.descricao || '',
        cor: sub.cor || '#0284c7',
      })
    } else {
      setEditingSub(null)
      setSubForm({
        nome: '',
        grupo: groups[0]?.id || '',
        system_id: systems[0]?.id || '',
        descricao: '',
        cor: '#0284c7',
      })
    }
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

    try {
      const payload = {
        nome: subForm.nome.trim(),
        grupo: subForm.grupo || null,
        system_id: subForm.system_id || null,
        descricao: subForm.descricao.trim(),
        cor: subForm.cor || '#0284c7',
      }
      if (editingSub) {
        await pb.collection('product_subgroups').update(editingSub.id, payload)
        toast({ title: 'Subgrupo atualizado!' })
      } else {
        await pb.collection('product_subgroups').create(payload)
        toast({ title: 'Subgrupo criado com sucesso!' })
      }
      setSubDialogOpen(false)
      loadAll()
    } catch (err: any) {
      toast({ title: 'Erro ao salvar subgrupo', description: err?.message, variant: 'destructive' })
    }
  }

  // ===================== EXCLUSÃO =====================
  const handleConfirmDelete = async () => {
    if (!deleteTarget) return
    try {
      if (deleteTarget.type === 'env') {
        await pb.collection('environments').delete(deleteTarget.id)
        toast({ title: 'Ambiente excluído com sucesso.' })
      } else if (deleteTarget.type === 'sys') {
        await pb.collection('systems').delete(deleteTarget.id)
        toast({ title: 'Sistema excluído com sucesso.' })
      } else if (deleteTarget.type === 'sub') {
        await pb.collection('product_subgroups').delete(deleteTarget.id)
        toast({ title: 'Subgrupo excluído com sucesso.' })
      }
      setDeleteTarget(null)
      loadAll()
    } catch (err: any) {
      toast({ title: 'Erro ao excluir', description: err?.message, variant: 'destructive' })
    }
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      {/* Cabeçalho */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <Layers className="h-5 w-5 text-blue-900" /> Ambientes / Sistemas
          </h2>
          <p className="text-xs text-slate-500">
            Estruture os locais de instalação, os sistemas de segurança e os subgrupos de
            detalhamento dos itens.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {activeTab === 'environments' && (
            <Button
              size="sm"
              onClick={() => handleOpenEnvDialog()}
              className="bg-blue-900 hover:bg-blue-950 text-white font-medium text-xs shadow-xs"
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" /> Novo Ambiente
            </Button>
          )}
          {activeTab === 'systems' && (
            <Button
              size="sm"
              onClick={() => handleOpenSysDialog()}
              className="bg-blue-900 hover:bg-blue-950 text-white font-medium text-xs shadow-xs"
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" /> Novo Sistema
            </Button>
          )}
          {activeTab === 'subgroups' && (
            <Button
              size="sm"
              onClick={() => handleOpenSubDialog()}
              className="bg-blue-900 hover:bg-blue-950 text-white font-medium text-xs shadow-xs"
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" /> Novo Subgrupo
            </Button>
          )}
        </div>
      </div>

      {/* Card explicativo da hierarquia solicitada pelo usuário */}
      <Card className="border-blue-200 bg-blue-50/40">
        <CardContent className="p-3 text-xs text-blue-950 flex items-start gap-2.5">
          <HelpCircle className="h-4 w-4 text-blue-800 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold text-blue-900">Hierarquia das Propostas Comerciais:</p>
            <p className="text-blue-800 text-[11px] leading-relaxed">
              <strong>1. Ambientes:</strong> locais onde serão instalados os equipamentos (Portaria,
              Garagem, Perímetro etc). &bull; <strong>2. Sistemas:</strong> selecionados dentro de
              cada ambiente (CFTV, Alarme, Controle de Acesso etc). &bull;{' '}
              <strong>3. Subgrupos:</strong> detalhes e categorias de itens vinculados aos sistemas
              (Câmeras IP, Gravadores, Infraestrutura).
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Abas */}
      <Tabs
        value={activeTab}
        onValueChange={(val) => setActiveTab(val as any)}
        className="w-full space-y-4"
      >
        <TabsList className="bg-slate-100 p-1 rounded-lg grid grid-cols-3 max-w-md">
          <TabsTrigger
            value="environments"
            className="text-xs font-semibold data-[state=active]:bg-white data-[state=active]:text-blue-950 data-[state=active]:shadow-xs flex items-center gap-1.5"
          >
            <MapPin className="h-3.5 w-3.5" /> Ambientes ({environments.length})
          </TabsTrigger>
          <TabsTrigger
            value="systems"
            className="text-xs font-semibold data-[state=active]:bg-white data-[state=active]:text-blue-950 data-[state=active]:shadow-xs flex items-center gap-1.5"
          >
            <Cpu className="h-3.5 w-3.5" /> Sistemas ({systems.length})
          </TabsTrigger>
          <TabsTrigger
            value="subgroups"
            className="text-xs font-semibold data-[state=active]:bg-white data-[state=active]:text-blue-950 data-[state=active]:shadow-xs flex items-center gap-1.5"
          >
            <Tags className="h-3.5 w-3.5" /> Subgrupos ({subgroups.length})
          </TabsTrigger>
        </TabsList>

        {/* ===================== ABA 1: AMBIENTES ===================== */}
        <TabsContent value="environments" className="space-y-4 m-0">
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="py-3 px-4 border-b border-slate-100 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-blue-900" /> Locais & Ambientes de Instalação
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Ambientes sugeridos para organização de orçamentos e propostas comerciais.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3 w-16 text-center">Ordem</th>
                      <th className="px-4 py-3">Nome do Ambiente</th>
                      <th className="px-4 py-3">Tipo / Categoria</th>
                      <th className="px-4 py-3">Descrição / Observação</th>
                      <th className="px-4 py-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {environments.map((env) => (
                      <tr key={env.id} className="hover:bg-slate-50/80">
                        <td className="px-4 py-3 text-center font-mono font-semibold text-slate-500">
                          {env.ordem || '-'}
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-900">{env.nome}</td>
                        <td className="px-4 py-3">
                          {env.tipo ? (
                            <Badge
                              variant="outline"
                              className="text-slate-700 bg-slate-50 border-slate-200"
                            >
                              {env.tipo}
                            </Badge>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-600">{env.descricao || '-'}</td>
                        <td className="px-4 py-3 text-right space-x-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleOpenEnvDialog(env)}
                            className="h-8 w-8 text-slate-600 hover:text-blue-900"
                            title="Editar Ambiente"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() =>
                              setDeleteTarget({ type: 'env', id: env.id, nome: env.nome })
                            }
                            className="h-8 w-8 text-slate-400 hover:text-rose-600"
                            title="Excluir Ambiente"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                    {!loading && environments.length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-slate-400">
                          Nenhum ambiente cadastrado. Clique em &quot;Novo Ambiente&quot; acima.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ===================== ABA 2: SISTEMAS ===================== */}
        <TabsContent value="systems" className="space-y-4 m-0">
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="py-3 px-4 border-b border-slate-100 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Cpu className="h-4 w-4 text-teal-800" /> Sistemas de Segurança Eletrônica
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Sistemas (CFTV, Alarme, Controle de Acesso etc) disponíveis para inclusão dentro
                  dos ambientes.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                    <tr>
                      <th className="px-4 py-3 w-12 text-center">Cor</th>
                      <th className="px-4 py-3 w-16 text-center">Ordem</th>
                      <th className="px-4 py-3">Nome do Sistema</th>
                      <th className="px-4 py-3">Descrição Técnica</th>
                      <th className="px-4 py-3 text-center">Status</th>
                      <th className="px-4 py-3 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {systems.map((sys) => (
                      <tr key={sys.id} className="hover:bg-slate-50/80">
                        <td className="px-4 py-3 text-center">
                          <div
                            className="h-4 w-4 rounded-full border shadow-2xs mx-auto"
                            style={{ backgroundColor: sys.cor || '#0284c7' }}
                          />
                        </td>
                        <td className="px-4 py-3 text-center font-mono font-semibold text-slate-500">
                          {sys.ordem || '-'}
                        </td>
                        <td className="px-4 py-3 font-bold text-slate-900">{sys.nome}</td>
                        <td className="px-4 py-3 text-slate-600 max-w-md">
                          {sys.descricao || '-'}
                        </td>
                        <td className="px-4 py-3 text-center">
                          {sys.ativo !== false ? (
                            <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200 text-[10px] font-semibold gap-1">
                              <CheckCircle2 className="h-3 w-3" /> Ativo
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-slate-500 text-[10px] gap-1">
                              <XCircle className="h-3 w-3" /> Inativo
                            </Badge>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right space-x-1">
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => handleOpenSysDialog(sys)}
                            className="h-8 w-8 text-slate-600 hover:text-blue-900"
                            title="Editar Sistema"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() =>
                              setDeleteTarget({ type: 'sys', id: sys.id, nome: sys.nome })
                            }
                            className="h-8 w-8 text-slate-400 hover:text-rose-600"
                            title="Excluir Sistema"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                    {!loading && systems.length === 0 && (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-400">
                          Nenhum sistema cadastrado. Clique em &quot;Novo Sistema&quot; acima.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ===================== ABA 3: SUBGRUPOS (ATRELADOS AOS SISTEMAS) ===================== */}
        <TabsContent value="subgroups" className="space-y-4 m-0">
          <Card className="border-slate-200 shadow-sm">
            <CardHeader className="py-3 px-4 border-b border-slate-100 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Tags className="h-4 w-4 text-indigo-800" /> Subgrupos Vinculados a Sistemas
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  Detalham e refinam os equipamentos e serviços pertencentes a cada sistema de
                  segurança.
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
                              onClick={() => handleOpenSubDialog(sg)}
                              className="h-8 w-8 text-slate-600 hover:text-blue-900"
                              title="Editar Subgrupo"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon"
                              onClick={() =>
                                setDeleteTarget({ type: 'sub', id: sg.id, nome: sg.nome })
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
      </Tabs>

      {/* ===================== MODAL DE AMBIENTE ===================== */}
      <Dialog open={envDialogOpen} onOpenChange={setEnvDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <MapPin className="h-4 w-4 text-blue-900" />
              {editingEnv ? 'Editar Ambiente' : 'Novo Ambiente'}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveEnv} className="space-y-4 pt-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Nome do Local / Ambiente *
              </Label>
              <Input
                value={envForm.nome}
                onChange={(e) => setEnvForm({ ...envForm, nome: e.target.value })}
                placeholder="Ex: Portaria / Guarita, Garagem, Perímetro..."
                required
                className="h-9 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Tipo / Categoria</Label>
                <Input
                  value={envForm.tipo}
                  onChange={(e) => setEnvForm({ ...envForm, tipo: e.target.value })}
                  placeholder="Ex: Interno, Externo, Operação"
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Ordem de Exibição</Label>
                <Input
                  type="number"
                  min="1"
                  value={envForm.ordem}
                  onChange={(e) =>
                    setEnvForm({ ...envForm, ordem: parseInt(e.target.value, 10) || 1 })
                  }
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Descrição / Observações
              </Label>
              <Input
                value={envForm.descricao}
                onChange={(e) => setEnvForm({ ...envForm, descricao: e.target.value })}
                placeholder="Ex: Acesso principal de pedestres e veículos"
                className="h-9 text-xs"
              />
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setEnvDialogOpen(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button type="submit" className="bg-blue-900 hover:bg-blue-950 text-white text-xs">
                {editingEnv ? 'Atualizar Ambiente' : 'Salvar Ambiente'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ===================== MODAL DE SISTEMA ===================== */}
      <Dialog open={sysDialogOpen} onOpenChange={setSysDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Cpu className="h-4 w-4 text-teal-800" />
              {editingSys ? 'Editar Sistema' : 'Novo Sistema'}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveSys} className="space-y-4 pt-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Nome do Sistema *</Label>
              <Input
                value={sysForm.nome}
                onChange={(e) => setSysForm({ ...sysForm, nome: e.target.value })}
                placeholder="Ex: CFTV, Alarme, Controle de Acesso..."
                required
                className="h-9 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Cor de Identificação</Label>
                <div className="flex items-center gap-2">
                  <Input
                    type="color"
                    value={sysForm.cor}
                    onChange={(e) => setSysForm({ ...sysForm, cor: e.target.value })}
                    className="h-9 w-14 p-1 cursor-pointer"
                  />
                  <span className="text-xs font-mono text-slate-600">{sysForm.cor}</span>
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Ordem de Exibição</Label>
                <Input
                  type="number"
                  min="1"
                  value={sysForm.ordem}
                  onChange={(e) =>
                    setSysForm({ ...sysForm, ordem: parseInt(e.target.value, 10) || 1 })
                  }
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Descrição Técnica</Label>
              <Input
                value={sysForm.descricao}
                onChange={(e) => setSysForm({ ...sysForm, descricao: e.target.value })}
                placeholder="Ex: Câmeras, gravadores e monitoramento de imagem"
                className="h-9 text-xs"
              />
            </div>

            <div className="flex items-center gap-2 pt-1">
              <input
                type="checkbox"
                id="sys-ativo"
                checked={sysForm.ativo}
                onChange={(e) => setSysForm({ ...sysForm, ativo: e.target.checked })}
                className="h-4 w-4 rounded border-slate-300 text-blue-900"
              />
              <Label
                htmlFor="sys-ativo"
                className="text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Sistema Ativo para novas propostas
              </Label>
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setSysDialogOpen(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button type="submit" className="bg-blue-900 hover:bg-blue-950 text-white text-xs">
                {editingSys ? 'Atualizar Sistema' : 'Salvar Sistema'}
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
              <Tags className="h-4 w-4 text-indigo-800" />
              {editingSub ? 'Editar Subgrupo' : 'Novo Subgrupo'}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveSub} className="space-y-4 pt-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Nome do Subgrupo *</Label>
              <Input
                value={subForm.nome}
                onChange={(e) => setSubForm({ ...subForm, nome: e.target.value })}
                placeholder="Ex: Câmeras IP e Analógicas"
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
                  placeholder="Ex: Para gravação e vigilância"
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
              <Button type="submit" className="bg-blue-900 hover:bg-blue-950 text-white text-xs">
                {editingSub ? 'Atualizar Subgrupo' : 'Salvar Subgrupo'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ===================== MODAL DE CONFIRMAÇÃO DE EXCLUSÃO ===================== */}
      <Dialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold text-slate-900">
              Confirmar Exclusão
            </DialogTitle>
          </DialogHeader>
          <p className="text-xs text-slate-600">
            Deseja realmente excluir{' '}
            <strong className="text-slate-900">{deleteTarget?.nome}</strong>?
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
