import React, { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { ProductGroupModel } from '@/types/erp'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'
import { ArrowLeft, Plus, Edit2, Trash2, FolderPlus, Loader2 } from 'lucide-react'

export default function ProductGroups() {
  const [groups, setGroups] = useState<ProductGroupModel[]>([])
  const [loading, setLoading] = useState(true)
  const [modalOpen, setModalOpen] = useState(false)
  const [editingGroup, setEditingGroup] = useState<ProductGroupModel | null>(null)
  const [nome, setNome] = useState('')
  const [cor, setCor] = useState('#0F766E')
  const [submitting, setSubmitting] = useState(false)
  const [deleteId, setDeleteId] = useState<string | null>(null)

  const { toast } = useToast()

  const loadGroups = async () => {
    setLoading(true)
    try {
      const res = await pb.collection('product_groups').getFullList<ProductGroupModel>({
        sort: 'nome',
      })
      setGroups(res)
    } catch (err) {
      console.error(err)
      toast({
        title: 'Erro',
        description: 'Não foi possível carregar os grupos.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadGroups()
  }, [])

  const handleOpenCreate = () => {
    setEditingGroup(null)
    setNome('')
    setCor('#0F766E')
    setModalOpen(true)
  }

  const handleOpenEdit = (g: ProductGroupModel) => {
    setEditingGroup(g)
    setNome(g.nome)
    setCor(g.cor || '#0F766E')
    setModalOpen(true)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!nome.trim()) return

    setSubmitting(true)
    try {
      if (editingGroup) {
        await pb.collection('product_groups').update(editingGroup.id, { nome, cor })
        toast({ title: 'Grupo atualizado!' })
      } else {
        await pb.collection('product_groups').create({ nome, cor })
        toast({ title: 'Grupo cadastrado com sucesso!' })
      }
      setModalOpen(false)
      loadGroups()
    } catch (err: any) {
      toast({
        title: 'Erro',
        description: err?.message || 'Falha ao salvar.',
        variant: 'destructive',
      })
    } finally {
      setSubmitting(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteId) return
    try {
      await pb.collection('product_groups').delete(deleteId)
      toast({ title: 'Grupo removido com sucesso.' })
      setDeleteId(null)
      loadGroups()
    } catch (err: any) {
      toast({
        title: 'Erro',
        description: err?.message || 'Falha ao remover.',
        variant: 'destructive',
      })
    }
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link to="/produtos-servicos">
            <Button variant="ghost" size="icon" className="h-9 w-9 text-slate-600">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div>
            <h2 className="text-xl font-bold tracking-tight text-slate-900">
              Grupos de Produtos & Sistemas
            </h2>
            <p className="text-xs text-slate-500">
              Crie categorias com cores visuais para organizar orçamentos por ambientes e
              relatórios.
            </p>
          </div>
        </div>
        <Button
          size="sm"
          onClick={handleOpenCreate}
          className="bg-teal-700 hover:bg-teal-800 text-white font-medium text-xs"
        >
          <Plus className="mr-1.5 h-3.5 w-3.5" /> Novo Grupo
        </Button>
      </div>

      {/* Grid of Groups */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
        {groups.map((g) => (
          <Card key={g.id} className="border-slate-200 shadow-sm hover:shadow-md transition-all">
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
                    onClick={() => handleOpenEdit(g)}
                    className="h-7 w-7 text-slate-600 hover:text-teal-700"
                  >
                    <Edit2 className="h-3 w-3" />
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => setDeleteId(g.id)}
                    className="h-7 w-7 text-slate-400 hover:text-rose-600"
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
            Nenhum grupo cadastrado ainda.
          </div>
        )}
      </div>

      {/* Create/Edit Modal */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-md">
          <form onSubmit={handleSave}>
            <DialogHeader>
              <DialogTitle>{editingGroup ? 'Editar Grupo' : 'Novo Grupo de Produtos'}</DialogTitle>
            </DialogHeader>

            <div className="space-y-4 py-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-slate-700">Nome do Grupo *</Label>
                <Input
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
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
                    value={cor}
                    onChange={(e) => setCor(e.target.value)}
                    className="h-9 w-12 rounded cursor-pointer border border-slate-200 p-0.5 bg-white"
                  />
                  <Input
                    value={cor}
                    onChange={(e) => setCor(e.target.value)}
                    placeholder="#0F766E"
                    className="h-9 text-xs font-mono w-32"
                  />
                  <div
                    className="px-3 py-1 rounded text-xs font-semibold text-white shadow-xs"
                    style={{ backgroundColor: cor }}
                  >
                    Prévia do Chip
                  </div>
                </div>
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
                {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Salvar Grupo'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <Dialog open={!!deleteId} onOpenChange={(open) => !open && setDeleteId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Excluir Grupo</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-slate-500">
            Deseja realmente remover este grupo de produtos? Itens associados a ele continuarão
            existindo.
          </p>
          <DialogFooter>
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
