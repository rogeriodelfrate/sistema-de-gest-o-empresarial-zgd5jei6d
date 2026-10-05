import React, { useState, useEffect } from 'react'
import pb from '@/lib/pocketbase/client'
import { CostCenterModel } from '@/types/erp'
import { formatCurrency } from '@/lib/formatters'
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
import { Plus, PieChart, Edit2, Trash2 } from 'lucide-react'

export default function CostCenters() {
  const [centers, setCenters] = useState<CostCenterModel[]>([])
  const [loading, setLoading] = useState(true)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingCenter, setEditingCenter] = useState<CostCenterModel | null>(null)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const { toast } = useToast()

  const [formData, setFormData] = useState({
    codigo: '',
    nome: '',
    tipo: 'Despesa' as 'Receita' | 'Despesa' | 'Misto',
    descricao: '',
    orcamento_mensal: 0,
    status: 'Ativo' as 'Ativo' | 'Inativo',
  })

  const loadCenters = async () => {
    try {
      setLoading(true)
      const res = await pb.collection('cost_centers').getFullList<CostCenterModel>({
        sort: 'codigo',
      })
      setCenters(res)
    } catch (err) {
      console.error(err)
      toast({
        title: 'Erro',
        description: 'Não foi possível carregar centros de custo.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadCenters()
  }, [])

  const handleOpenDialog = (c?: CostCenterModel) => {
    if (c) {
      setEditingCenter(c)
      setFormData({
        codigo: c.codigo,
        nome: c.nome,
        tipo: c.tipo || 'Despesa',
        descricao: c.descricao || '',
        orcamento_mensal: c.orcamento_mensal || 0,
        status: c.status || 'Ativo',
      })
    } else {
      setEditingCenter(null)
      setFormData({
        codigo: `CC-0${centers.length + 1}`,
        nome: '',
        tipo: 'Despesa',
        descricao: '',
        orcamento_mensal: 0,
        status: 'Ativo',
      })
    }
    setDialogOpen(true)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formData.codigo.trim() || !formData.nome.trim()) {
      toast({
        title: 'Atenção',
        description: 'Código e Nome são obrigatórios.',
        variant: 'destructive',
      })
      return
    }

    try {
      if (editingCenter) {
        await pb.collection('cost_centers').update(editingCenter.id, formData)
        toast({ title: 'Centro de custo atualizado!' })
      } else {
        await pb.collection('cost_centers').create(formData)
        toast({ title: 'Centro de custo cadastrado com sucesso!' })
      }
      setDialogOpen(false)
      loadCenters()
    } catch (err: any) {
      toast({ title: 'Erro ao salvar', description: err?.message, variant: 'destructive' })
    }
  }

  const handleDelete = async () => {
    if (!deleteId) return
    try {
      await pb.collection('cost_centers').delete(deleteId)
      toast({ title: 'Centro de custo excluído com sucesso.' })
      setDeleteId(null)
      loadCenters()
    } catch (err: any) {
      toast({ title: 'Erro ao excluir', description: err?.message, variant: 'destructive' })
    }
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <PieChart className="h-5 w-5 text-blue-900" /> Centros de Custo (Item 11)
          </h2>
          <p className="text-xs text-slate-500">
            Controle gerencial de receitas e despesas por projeto, obra, frota ou setor operacional.
          </p>
        </div>

        <Button
          size="sm"
          onClick={() => handleOpenDialog()}
          className="bg-blue-900 hover:bg-blue-950 text-white font-medium text-xs"
        >
          <Plus className="mr-1.5 h-3.5 w-3.5" /> Novo Centro de Custo
        </Button>
      </div>

      <Card className="border-slate-200 shadow-sm">
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Código</th>
                  <th className="px-4 py-3">Nome do Centro de Custo</th>
                  <th className="px-4 py-3">Tipo</th>
                  <th className="px-4 py-3 text-right">Orçamento Mensal</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {centers.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3 font-mono font-bold text-blue-900">{c.codigo}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{c.nome}</div>
                      {c.descricao && (
                        <div className="text-[11px] text-slate-400">{c.descricao}</div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant="outline"
                        className={
                          c.tipo === 'Receita'
                            ? 'border-emerald-300 text-emerald-800 bg-emerald-50'
                            : c.tipo === 'Despesa'
                              ? 'border-amber-300 text-amber-800 bg-amber-50'
                              : 'border-blue-300 text-blue-800 bg-blue-50'
                        }
                      >
                        {c.tipo || 'Despesa'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-medium text-slate-800">
                      {c.orcamento_mensal ? formatCurrency(c.orcamento_mensal) : '-'}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <Badge
                        className={
                          c.status === 'Ativo'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-100 text-slate-600'
                        }
                      >
                        {c.status || 'Ativo'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right space-x-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleOpenDialog(c)}
                        className="h-8 w-8 text-slate-600 hover:text-blue-900"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setDeleteId(c.id)}
                        className="h-8 w-8 text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </td>
                  </tr>
                ))}
                {!loading && centers.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400">
                      Nenhum centro de custo cadastrado.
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
              {editingCenter ? 'Editar Centro de Custo' : 'Novo Centro de Custo'}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-4 pt-2">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Código *</Label>
                <Input
                  value={formData.codigo}
                  onChange={(e) => setFormData({ ...formData, codigo: e.target.value })}
                  placeholder="CC-01"
                  required
                  className="h-9 text-xs font-mono"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Finalidade / Tipo</Label>
                <Select
                  value={formData.tipo}
                  onValueChange={(val: 'Receita' | 'Despesa' | 'Misto') =>
                    setFormData({ ...formData, tipo: val })
                  }
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Receita">Receita (Obras / Contratos)</SelectItem>
                    <SelectItem value="Despesa">Despesa (Operacional / Frota)</SelectItem>
                    <SelectItem value="Misto">Misto</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Nome do Centro de Custo *
              </Label>
              <Input
                value={formData.nome}
                onChange={(e) => setFormData({ ...formData, nome: e.target.value })}
                placeholder="Ex: Obras de CFTV e Segurança"
                required
                className="h-9 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">
                  Orçamento Previsto (R$/mês)
                </Label>
                <Input
                  type="number"
                  step="100"
                  min="0"
                  value={formData.orcamento_mensal || ''}
                  onChange={(e) =>
                    setFormData({ ...formData, orcamento_mensal: parseFloat(e.target.value) || 0 })
                  }
                  placeholder="0,00"
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Status</Label>
                <Select
                  value={formData.status}
                  onValueChange={(val: 'Ativo' | 'Inativo') =>
                    setFormData({ ...formData, status: val })
                  }
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Ativo">Ativo</SelectItem>
                    <SelectItem value="Inativo">Inativo</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Descrição / Finalidade</Label>
              <Input
                value={formData.descricao}
                onChange={(e) => setFormData({ ...formData, descricao: e.target.value })}
                placeholder="Ex: Apuração de custos de combustível e manutenção de veículos"
                className="h-9 text-xs"
              />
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
                Salvar Centro de Custo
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
          <p className="text-xs text-slate-600">Deseja excluir este centro de custo?</p>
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
