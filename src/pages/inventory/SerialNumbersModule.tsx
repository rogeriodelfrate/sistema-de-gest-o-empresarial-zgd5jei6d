import React, { useState, useEffect } from 'react'
import pb from '@/lib/pocketbase/client'
import { SerialNumberModel, ProductModel, CustomerModel, ServiceOrderModel } from '@/types/erp'
import { formatDate } from '@/lib/formatters'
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
import { Plus, QrCode, Search, ShieldCheck, MapPin, Edit2, Trash2 } from 'lucide-react'

export default function SerialNumbersModule() {
  const [serials, setSerials] = useState<SerialNumberModel[]>([])
  const [products, setProducts] = useState<ProductModel[]>([])
  const [customers, setCustomers] = useState<CustomerModel[]>([])
  const [orders, setOrders] = useState<ServiceOrderModel[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingSerial, setEditingSerial] = useState<SerialNumberModel | null>(null)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const { toast } = useToast()

  const [formData, setFormData] = useState({
    numero_serie: '',
    produto: '',
    cliente: '',
    ordem_servico: '',
    local_instalacao: '',
    data_instalacao: new Date().toISOString().split('T')[0],
    garantia_meses: 12,
    data_fim_garantia: '',
    status: 'Instalado' as any,
    observacoes: '',
  })

  const loadData = async () => {
    try {
      setLoading(true)
      const [sRes, pRes, cRes, oRes] = await Promise.all([
        pb.collection('serial_numbers').getFullList<SerialNumberModel>({
          sort: '-created',
          expand: 'produto,cliente',
        }),
        pb.collection('products').getFullList<ProductModel>({ sort: 'nome' }),
        pb.collection('customers').getFullList<CustomerModel>({ sort: 'nome_razao' }),
        pb.collection('service_orders').getFullList<ServiceOrderModel>({ sort: '-created' }),
      ])
      setSerials(sRes)
      setProducts(pRes)
      setCustomers(cRes)
      setOrders(oRes)
      if (pRes.length > 0 && !formData.produto) {
        setFormData((prev) => ({ ...prev, produto: pRes[0].id }))
      }
    } catch (err) {
      console.error(err)
      toast({
        title: 'Erro',
        description: 'Falha ao carregar números de série.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const handleOpenDialog = (s?: SerialNumberModel) => {
    if (s) {
      setEditingSerial(s)
      setFormData({
        numero_serie: s.numero_serie,
        produto: s.produto,
        cliente: s.cliente || '',
        ordem_servico: s.ordem_servico || '',
        local_instalacao: s.local_instalacao || '',
        data_instalacao: s.data_instalacao ? s.data_instalacao.split('T')[0] : '',
        garantia_meses: s.garantia_meses || 12,
        data_fim_garantia: s.data_fim_garantia ? s.data_fim_garantia.split('T')[0] : '',
        status: s.status || 'Instalado',
        observacoes: s.observacoes || '',
      })
    } else {
      setEditingSerial(null)
      const now = new Date()
      const endG = new Date()
      endG.setMonth(now.getMonth() + 12)
      setFormData({
        numero_serie: '',
        produto: products[0]?.id || '',
        cliente: '',
        ordem_servico: '',
        local_instalacao: '',
        data_instalacao: now.toISOString().split('T')[0],
        garantia_meses: 12,
        data_fim_garantia: endG.toISOString().split('T')[0],
        status: 'Instalado',
        observacoes: '',
      })
    }
    setDialogOpen(true)
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!formData.numero_serie.trim() || !formData.produto) {
      toast({
        title: 'Atenção',
        description: 'Número de série e produto são obrigatórios.',
        variant: 'destructive',
      })
      return
    }

    try {
      const payload = {
        ...formData,
        cliente: formData.cliente || null,
        ordem_servico: formData.ordem_servico || null,
      }
      if (editingSerial) {
        await pb.collection('serial_numbers').update(editingSerial.id, payload)
        toast({ title: 'Número de série atualizado!' })
      } else {
        await pb.collection('serial_numbers').create(payload)
        toast({ title: 'Número de série registrado!' })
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
      await pb.collection('serial_numbers').delete(deleteId)
      toast({ title: 'Número de série excluído.' })
      setDeleteId(null)
      loadData()
    } catch (err: any) {
      toast({ title: 'Erro ao excluir', description: err?.message, variant: 'destructive' })
    }
  }

  const filtered = serials.filter(
    (s) =>
      s.numero_serie?.toLowerCase().includes(search.toLowerCase()) ||
      s.local_instalacao?.toLowerCase().includes(search.toLowerCase()) ||
      s.expand?.produto?.nome?.toLowerCase().includes(search.toLowerCase()) ||
      s.expand?.cliente?.nome_razao?.toLowerCase().includes(search.toLowerCase()),
  )

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <QrCode className="h-5 w-5 text-blue-900" /> Números de Série, Instalação & Garantia
            (Item 17)
          </h2>
          <p className="text-xs text-slate-500">
            Rastreabilidade de equipamentos instalados em clientes, vinculação a Ordem de Serviço e
            validade de garantia.
          </p>
        </div>

        <Button
          size="sm"
          onClick={() => handleOpenDialog()}
          className="bg-blue-900 hover:bg-blue-950 text-white font-medium text-xs"
        >
          <Plus className="mr-1.5 h-3.5 w-3.5" /> Registrar Número de Série
        </Button>
      </div>

      <Card className="border-slate-200 shadow-sm">
        <CardContent className="p-4">
          <div className="relative w-full sm:w-80">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <Input
              placeholder="Buscar por serial, produto, cliente ou local..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 text-xs h-9"
            />
          </div>
        </CardContent>
      </Card>

      <Card className="border-slate-200 shadow-sm">
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Nº de Série</th>
                  <th className="px-4 py-3">Produto / Equipamento</th>
                  <th className="px-4 py-3">Cliente Destino</th>
                  <th className="px-4 py-3">Local de Instalação (OS)</th>
                  <th className="px-4 py-3">Fim da Garantia</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((s) => {
                  const isExpired =
                    s.data_fim_garantia && new Date(s.data_fim_garantia) < new Date()
                  return (
                    <tr key={s.id} className="hover:bg-slate-50/80">
                      <td className="px-4 py-3 font-mono font-bold text-blue-900">
                        {s.numero_serie}
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900">
                        {s.expand?.produto?.nome || 'Produto'}
                      </td>
                      <td className="px-4 py-3 text-slate-800">
                        {s.expand?.cliente?.nome_razao || (
                          <span className="text-slate-400">Em estoque da empresa</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        <div className="flex items-center gap-1">
                          <MapPin className="h-3 w-3 text-slate-400 shrink-0" />
                          <span>{s.local_instalacao || 'Local não informado'}</span>
                        </div>
                      </td>
                      <td className="px-4 py-3 font-mono">
                        {s.data_fim_garantia ? (
                          <span
                            className={isExpired ? 'text-rose-600 font-bold' : 'text-slate-800'}
                          >
                            {formatDate(s.data_fim_garantia)}
                          </span>
                        ) : (
                          '-'
                        )}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <Badge
                          className={
                            isExpired
                              ? 'bg-rose-100 text-rose-800'
                              : s.status === 'Instalado'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-blue-100 text-blue-800'
                          }
                        >
                          {isExpired ? 'Garantia Expirada' : s.status || 'Instalado'}
                        </Badge>
                      </td>
                      <td className="px-4 py-3 text-right space-x-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => handleOpenDialog(s)}
                          className="h-8 w-8 text-slate-600 hover:text-blue-900"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setDeleteId(s.id)}
                          className="h-8 w-8 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </td>
                    </tr>
                  )
                })}
                {!loading && filtered.length === 0 && (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-400">
                      Nenhum número de série cadastrado.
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
              {editingSerial ? 'Editar Número de Série' : 'Registrar Número de Série'}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-4 pt-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Número de Série / MAC / Tag *
              </Label>
              <Input
                value={formData.numero_serie}
                onChange={(e) =>
                  setFormData({ ...formData, numero_serie: e.target.value.toUpperCase() })
                }
                placeholder="Ex: SN-CAM-2024-998822"
                required
                className="h-9 text-xs font-mono font-bold"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Equipamento / Produto *
              </Label>
              <Select
                value={formData.produto}
                onValueChange={(val) => setFormData({ ...formData, produto: val })}
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Selecione o produto..." />
                </SelectTrigger>
                <SelectContent>
                  {products.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.codigo} - {p.nome}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Cliente Instalado</Label>
              <Select
                value={formData.cliente || 'none'}
                onValueChange={(val) =>
                  setFormData({ ...formData, cliente: val === 'none' ? '' : val })
                }
              >
                <SelectTrigger className="h-9 text-xs">
                  <SelectValue placeholder="Selecione o cliente (ou estoque)..." />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Em Estoque da Empresa</SelectItem>
                  {customers.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.nome_razao}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">
                Local da Instalação no Cliente
              </Label>
              <Input
                value={formData.local_instalacao}
                onChange={(e) => setFormData({ ...formData, local_instalacao: e.target.value })}
                placeholder="Ex: Guarita Principal / Rack 2º Subsolo / Portão Social"
                className="h-9 text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Data Instalação</Label>
                <Input
                  type="date"
                  value={formData.data_instalacao}
                  onChange={(e) => setFormData({ ...formData, data_instalacao: e.target.value })}
                  className="h-9 text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">Garantia (Meses)</Label>
                <Input
                  type="number"
                  value={formData.garantia_meses}
                  onChange={(e) => {
                    const m = parseInt(e.target.value) || 12
                    const end = new Date(formData.data_instalacao || new Date())
                    end.setMonth(end.getMonth() + m)
                    setFormData({
                      ...formData,
                      garantia_meses: m,
                      data_fim_garantia: end.toISOString().split('T')[0],
                    })
                  }}
                  className="h-9 text-xs font-mono"
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Data Fim da Garantia</Label>
              <Input
                type="date"
                value={formData.data_fim_garantia}
                onChange={(e) => setFormData({ ...formData, data_fim_garantia: e.target.value })}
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
                Salvar Serial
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
          <p className="text-xs text-slate-600">Deseja excluir este registro de número de série?</p>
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
