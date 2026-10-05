import React, { useState, useEffect } from 'react'
import pb from '@/lib/pocketbase/client'
import { PriceTableModel, ProductModel } from '@/types/erp'
import { formatCurrency, formatPercent } from '@/lib/formatters'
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
import { Plus, TableProperties, Edit2, Trash2 } from 'lucide-react'

export default function PriceTables() {
  const [tables, setTables] = useState<PriceTableModel[]>([])
  const [products, setProducts] = useState<ProductModel[]>([])
  const [loading, setLoading] = useState(true)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingTable, setEditingTable] = useState<PriceTableModel | null>(null)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const { toast } = useToast()

  const [formData, setFormData] = useState({
    nome: '',
    descricao: '',
    tipo_ajuste: 'Desconto' as 'Acrescimo' | 'Desconto' | 'Fixo',
    percentual_ajuste: 5,
    padrao: false,
    status: 'Ativa' as 'Ativa' | 'Inativa',
  })

  const loadData = async () => {
    try {
      setLoading(true)
      const [tRes, pRes] = await Promise.all([
        pb.collection('price_tables').getFullList<PriceTableModel>({ sort: 'nome' }),
        pb
          .collection('products')
          .getFullList<ProductModel>({ filter: 'status="Ativo"', sort: 'nome' }),
      ])
      setTables(tRes)
      setProducts(pRes)
    } catch (err) {
      console.error(err)
      toast({
        title: 'Erro',
        description: 'Não foi possível carregar tabelas de preço.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const handleOpenDialog = (t?: PriceTableModel) => {
    if (t) {
      setEditingTable(t)
      setFormData({
        nome: t.nome,
        descricao: t.descricao || '',
        tipo_ajuste: t.tipo_ajuste || 'Desconto',
        percentual_ajuste: t.percentual_ajuste || 0,
        padrao: Boolean(t.padrao),
        status: t.status || 'Ativa',
      })
    } else {
      setEditingTable(null)
      setFormData({
        nome: '',
        descricao: '',
        tipo_ajuste: 'Desconto',
        percentual_ajuste: 5,
        padrao: false,
        status: 'Ativa',
      })
    }
    setDialogOpen(true)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formData.nome.trim()) {
      toast({
        title: 'Atenção',
        description: 'Nome da tabela é obrigatório.',
        variant: 'destructive',
      })
      return
    }

    try {
      if (editingTable) {
        await pb.collection('price_tables').update(editingTable.id, formData)
        toast({ title: 'Tabela de preço atualizada!' })
      } else {
        await pb.collection('price_tables').create(formData)
        toast({ title: 'Tabela de preço criada com sucesso!' })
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
      await pb.collection('price_tables').delete(deleteId)
      toast({ title: 'Tabela excluída com sucesso.' })
      setDeleteId(null)
      loadData()
    } catch (err: any) {
      toast({ title: 'Erro ao excluir', description: err?.message, variant: 'destructive' })
    }
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <TableProperties className="h-5 w-5 text-blue-900" /> Tabelas de Preço (Item 22)
          </h2>
          <p className="text-xs text-slate-500">
            Crie tabelas com preços diferenciados de venda para condomínios parceiros, compras
            corporativas ou serviços emergenciais.
          </p>
        </div>

        <Button
          size="sm"
          onClick={() => handleOpenDialog()}
          className="bg-blue-900 hover:bg-blue-950 text-white font-medium text-xs"
        >
          <Plus className="mr-1.5 h-3.5 w-3.5" /> Nova Tabela de Preço
        </Button>
      </div>

      <Card className="border-slate-200 shadow-sm">
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Nome da Tabela</th>
                  <th className="px-4 py-3">Regra de Ajuste</th>
                  <th className="px-4 py-3">Percentual</th>
                  <th className="px-4 py-3 text-center">Padrão</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tables.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/80">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{t.nome}</div>
                      {t.descricao && (
                        <div className="text-[11px] text-slate-400">{t.descricao}</div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        variant="outline"
                        className={
                          t.tipo_ajuste === 'Desconto'
                            ? 'border-emerald-300 text-emerald-800 bg-emerald-50'
                            : t.tipo_ajuste === 'Acrescimo'
                              ? 'border-amber-300 text-amber-800 bg-amber-50'
                              : 'border-slate-300 text-slate-800'
                        }
                      >
                        {t.tipo_ajuste || 'Fixo'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 font-mono font-bold text-slate-800">
                      {t.tipo_ajuste === 'Desconto' && `- ${t.percentual_ajuste}%`}
                      {t.tipo_ajuste === 'Acrescimo' && `+ ${t.percentual_ajuste}%`}
                      {t.tipo_ajuste === 'Fixo' && 'Preço Base (0%)'}
                    </td>
                    <td className="px-4 py-3 text-center">
                      {t.padrao ? (
                        <Badge className="bg-blue-900 text-white">Sim</Badge>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <Badge
                        className={
                          t.status === 'Ativa'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-100 text-slate-600'
                        }
                      >
                        {t.status || 'Ativa'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right space-x-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => handleOpenDialog(t)}
                        className="h-8 w-8 text-slate-600 hover:text-blue-900"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setDeleteId(t.id)}
                        className="h-8 w-8 text-slate-400 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </td>
                  </tr>
                ))}
                {!loading && tables.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400">
                      Nenhuma tabela de preço cadastrada.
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
              {editingTable ? 'Editar Tabela de Preço' : 'Nova Tabela de Preço'}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-4 pt-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Nome da Tabela *</Label>
              <Input
                value={formData.nome}
                onChange={(e) => setFormData({ ...formData, nome: e.target.value })}
                placeholder="Ex: Tabela Condomínios Parceiros (5% desc)"
                required
                className="h-9 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Tipo de Ajuste</Label>
                <Select
                  value={formData.tipo_ajuste}
                  onValueChange={(val: any) => setFormData({ ...formData, tipo_ajuste: val })}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Desconto">Desconto Geral (%)</SelectItem>
                    <SelectItem value="Acrescimo">Acréscimo Geral (%)</SelectItem>
                    <SelectItem value="Fixo">Preço Fixo de Cadastro</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Percentual (%)</Label>
                <Input
                  type="number"
                  step="0.5"
                  value={formData.percentual_ajuste}
                  onChange={(e) =>
                    setFormData({ ...formData, percentual_ajuste: parseFloat(e.target.value) || 0 })
                  }
                  className="h-9 text-xs font-mono"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Descrição / Destinatários
              </Label>
              <Input
                value={formData.descricao}
                onChange={(e) => setFormData({ ...formData, descricao: e.target.value })}
                placeholder="Ex: Aplicada para clientes com contrato ativo de manutenção"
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
                Salvar Tabela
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
          <p className="text-xs text-slate-600">Deseja remover esta tabela de preço?</p>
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
