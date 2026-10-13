import React, { useState, useEffect } from 'react'
import pb from '@/lib/pocketbase/client'
import { ProductGroupModel, ProductSubgroupModel } from '@/types/erp'
import { Card, CardContent } from '@/components/ui/card'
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
import { useToast } from '@/hooks/use-toast'
import { Plus, Tags, Edit2, Trash2 } from 'lucide-react'
import { sortByNome } from '@/lib/sortUtils'

export default function ProductSubgroups() {
  const [subgroups, setSubgroups] = useState<ProductSubgroupModel[]>([])
  const [groups, setGroups] = useState<ProductGroupModel[]>([])
  const [loading, setLoading] = useState(true)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingSubgroup, setEditingSubgroup] = useState<ProductSubgroupModel | null>(null)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const { toast } = useToast()

  const [formData, setFormData] = useState({
    nome: '',
    grupo: '',
    descricao: '',
    cor: '#0284c7',
  })

  const loadData = async () => {
    try {
      setLoading(true)
      const [sgRes, gRes] = await Promise.all([
        pb.collection('product_subgroups').getFullList<ProductSubgroupModel>({
          sort: 'nome',
          expand: 'grupo',
        }),
        pb.collection('product_groups').getFullList<ProductGroupModel>({ sort: 'nome' }),
      ])
      setSubgroups(sortByNome(sgRes, (s) => s.nome))
      setGroups(sortByNome(gRes, (g) => g.nome))
    } catch (err) {
      console.error(err)
      toast({
        title: 'Erro',
        description: 'Não foi possível carregar subgrupos.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const handleOpenDialog = (sg?: ProductSubgroupModel) => {
    if (sg) {
      setEditingSubgroup(sg)
      setFormData({
        nome: sg.nome,
        grupo: sg.grupo || '',
        descricao: sg.descricao || '',
        cor: sg.cor || '#0284c7',
      })
    } else {
      setEditingSubgroup(null)
      setFormData({
        nome: '',
        grupo: groups[0]?.id || '',
        descricao: '',
        cor: '#0284c7',
      })
    }
    setDialogOpen(true)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formData.nome.trim()) {
      toast({
        title: 'Atenção',
        description: 'Nome do subgrupo é obrigatório.',
        variant: 'destructive',
      })
      return
    }

    try {
      const payload = {
        ...formData,
        grupo: formData.grupo || null,
      }
      if (editingSubgroup) {
        await pb.collection('product_subgroups').update(editingSubgroup.id, payload)
        toast({ title: 'Subgrupo atualizado!' })
      } else {
        await pb.collection('product_subgroups').create(payload)
        toast({ title: 'Subgrupo criado com sucesso!' })
      }
      setDialogOpen(false)
      loadData()
    } catch (err: any) {
      toast({ title: 'Erro ao salvar', description: err?.message, variant: 'destructive' })
    }
  }

  const handleDelete = async () => {
    if (!deleteId) return
    try {
      await pb.collection('product_subgroups').delete(deleteId)
      toast({ title: 'Subgrupo excluído com sucesso.' })
      setDeleteId(null)
      loadData()
    } catch (err: any) {
      toast({ title: 'Erro ao excluir', description: err?.message, variant: 'destructive' })
    }
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <Tags className="h-5 w-5 text-blue-900" /> Subgrupos de Produtos (Item 13)
          </h2>
          <p className="text-xs text-slate-500">
            Categorização detalhada de produtos e serviços para orçamentos e relatórios refinados.
          </p>
        </div>

        <Button
          size="sm"
          onClick={() => handleOpenDialog()}
          className="bg-blue-900 hover:bg-blue-950 text-white font-medium text-xs"
        >
          <Plus className="mr-1.5 h-3.5 w-3.5" /> Novo Subgrupo
        </Button>
      </div>

      <Card className="border-slate-200 shadow-sm">
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Cor</th>
                  <th className="px-4 py-3">Nome do Subgrupo</th>
                  <th className="px-4 py-3">Grupo Pai</th>
                  <th className="px-4 py-3">Descrição</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {subgroups.map((sg) => (
                  <tr key={sg.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3 w-12">
                      <div
                        className="h-4 w-4 rounded-full border shadow-xs"
                        style={{ backgroundColor: sg.cor || '#0284c7' }}
                      />
                    </td>
                    <td className="px-4 py-3 font-semibold text-slate-900">{sg.nome}</td>
                    <td className="px-4 py-3">
                      {sg.expand?.grupo?.nome ? (
                        <Badge variant="outline" className="text-blue-900 border-blue-200">
                          {sg.expand.grupo.nome}
                        </Badge>
                      ) : (
                        <span className="text-slate-400">Geral</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{sg.descricao || '-'}</td>
                    <td className="px-4 py-3 text-right space-x-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleOpenDialog(sg)}
                        className="h-8 w-8 text-slate-600 hover:text-blue-900"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setDeleteId(sg.id)}
                        className="h-8 w-8 text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </td>
                  </tr>
                ))}
                {!loading && subgroups.length === 0 && (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-400">
                      Nenhum subgrupo cadastrado.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              {editingSubgroup ? 'Editar Subgrupo' : 'Novo Subgrupo'}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-4 pt-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Nome do Subgrupo *</Label>
              <Input
                value={formData.nome}
                onChange={(e) => setFormData({ ...formData, nome: e.target.value })}
                placeholder="Ex: Câmeras Dome IP"
                required
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Grupo Pai Vinculado</Label>
              <Select
                value={formData.grupo || 'none'}
                onValueChange={(val) =>
                  setFormData({ ...formData, grupo: val === 'none' ? '' : val })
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
                <Label className="text-xs font-semibold text-slate-700">Cor de Identificação</Label>
                <div className="flex items-center gap-2">
                  <Input
                    type="color"
                    value={formData.cor}
                    onChange={(e) => setFormData({ ...formData, cor: e.target.value })}
                    className="h-9 w-14 p-1 cursor-pointer"
                  />
                  <span className="text-xs font-mono text-slate-600">{formData.cor}</span>
                </div>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Descrição Breve</Label>
                <Input
                  value={formData.descricao}
                  onChange={(e) => setFormData({ ...formData, descricao: e.target.value })}
                  placeholder="Ex: Para uso interno/guarita"
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
                className="text-xs"
              >
                Cancelar
              </Button>
              <Button type="submit" className="bg-blue-900 hover:bg-blue-950 text-white text-xs">
                Salvar Subgrupo
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleteId} onOpenChange={(open) => !open && setDeleteId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmar Exclusão</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-slate-600">Deseja excluir este subgrupo?</p>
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
