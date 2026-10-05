import React, { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { ServiceOrderModel, CustomerModel } from '@/types/erp'
import { formatDate } from '@/lib/formatters'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'
import { Plus, Search, Edit2, Trash2, Wrench, Eye } from 'lucide-react'
import ServiceOrderPreviewDialog from '@/components/documents/ServiceOrderPreviewDialog'

export default function ServiceOrdersList() {
  const [orders, setOrders] = useState<ServiceOrderModel[]>([])
  const [customers, setCustomers] = useState<CustomerModel[]>([])
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [priorityFilter, setPriorityFilter] = useState('all')
  const [loading, setLoading] = useState(true)
  const [deleteId, setDeleteId] = useState<string | null>(null)

  // Estados para prévia rápida de documento na lista
  const [previewOpen, setPreviewOpen] = useState(false)
  const [selectedOrderForPreview, setSelectedOrderForPreview] = useState<ServiceOrderModel | null>(
    null,
  )
  const [previewItems, setPreviewItems] = useState<any[]>([])

  const { hasPermission } = useAuth()
  const { toast } = useToast()

  const loadData = async () => {
    setLoading(true)
    try {
      const [soRes, custRes] = await Promise.all([
        pb.collection('service_orders').getFullList<ServiceOrderModel>({
          sort: '-created',
          expand: 'cliente,responsavel',
        }),
        pb.collection('customers').getFullList<CustomerModel>({ sort: 'nome_razao' }),
      ])
      setOrders(soRes)
      setCustomers(custRes)
    } catch (err) {
      console.error(err)
      toast({ title: 'Erro ao carregar Ordens de Serviço', variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const handleDelete = async () => {
    if (!deleteId) return
    try {
      await pb.collection('service_orders').delete(deleteId)
      toast({ title: 'Ordem de serviço removida.' })
      setDeleteId(null)
      loadData()
    } catch (err: any) {
      toast({ title: 'Erro ao remover', description: err?.message, variant: 'destructive' })
    }
  }

  const filtered = orders.filter((o) => {
    const matchesSearch =
      o.numero.toLowerCase().includes(search.toLowerCase()) ||
      (o.descricao || '').toLowerCase().includes(search.toLowerCase()) ||
      (o.expand?.cliente?.nome_razao || '').toLowerCase().includes(search.toLowerCase())
    const matchesStatus = statusFilter === 'all' || o.status === statusFilter
    const matchesPriority = priorityFilter === 'all' || o.prioridade === priorityFilter
    return matchesSearch && matchesStatus && matchesPriority
  })

  const getPriorityBadge = (p?: string) => {
    switch (p) {
      case 'Urgente':
        return <Badge className="bg-rose-100 text-rose-800 border-rose-300">Urgente</Badge>
      case 'Alta':
        return <Badge className="bg-amber-100 text-amber-800 border-amber-300">Alta</Badge>
      case 'Media':
        return <Badge className="bg-blue-100 text-blue-800 border-blue-300">Média</Badge>
      default:
        return <Badge className="bg-slate-100 text-slate-700">Baixa</Badge>
    }
  }

  const getStatusBadge = (s?: string) => {
    switch (s) {
      case 'Concluida':
        return <Badge className="bg-emerald-100 text-emerald-800">Concluída</Badge>
      case 'Em Andamento':
        return <Badge className="bg-blue-100 text-blue-800">Em Andamento</Badge>
      case 'Aguardando Pecas':
        return <Badge className="bg-amber-100 text-amber-800">Aguardando Peças</Badge>
      case 'Cancelada':
        return <Badge className="bg-slate-100 text-slate-600">Cancelada</Badge>
      default:
        return <Badge className="bg-teal-100 text-teal-800">Aberta</Badge>
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900">
            Ordens de Serviço (OS)
          </h2>
          <p className="text-xs text-slate-500">
            Controle de serviços em campo, requisição e baixa de peças do estoque, apontamentos e
            faturamento.
          </p>
        </div>
        {hasPermission('ordens_servico', 'create') && (
          <Link to="/ordens-servico/novo">
            <Button
              size="sm"
              className="bg-teal-700 hover:bg-teal-800 text-white font-medium text-xs"
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" /> Nova Ordem de Serviço
            </Button>
          </Link>
        )}
      </div>

      {/* Filter Bar */}
      <Card className="border-slate-200 shadow-sm">
        <CardContent className="p-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                placeholder="Buscar por número, cliente ou serviço..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 text-xs h-9"
              />
            </div>
            <div>
              <select
                className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-xs"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="all">Todos os Status</option>
                <option value="Aberta">Aberta</option>
                <option value="Em Andamento">Em Andamento</option>
                <option value="Aguardando Pecas">Aguardando Peças</option>
                <option value="Concluida">Concluída</option>
                <option value="Cancelada">Cancelada</option>
              </select>
            </div>
            <div>
              <select
                className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-xs"
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
              >
                <option value="all">Todas as Prioridades</option>
                <option value="Urgente">Urgente</option>
                <option value="Alta">Alta</option>
                <option value="Media">Média</option>
                <option value="Baixa">Baixa</option>
              </select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Table */}
      <Card className="border-slate-200 shadow-sm">
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Número</th>
                  <th className="px-4 py-3">Cliente</th>
                  <th className="px-4 py-3">Descrição do Serviço</th>
                  <th className="px-4 py-3">Responsável</th>
                  <th className="px-4 py-3 text-center">Prioridade</th>
                  <th className="px-4 py-3">Data Abertura</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((o) => (
                  <tr key={o.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-4 py-3.5 font-mono font-semibold text-teal-900">
                      {o.numero}
                    </td>
                    <td className="px-4 py-3.5 font-medium text-slate-800">
                      {o.expand?.cliente?.nome_razao || '-'}
                    </td>
                    <td className="px-4 py-3.5 text-slate-600 truncate max-w-[200px]">
                      {o.descricao || 'Atendimento técnico'}
                    </td>
                    <td className="px-4 py-3.5 text-slate-500">
                      {o.expand?.responsavel?.name ||
                        o.expand?.responsavel?.email ||
                        'Não atribuído'}
                    </td>
                    <td className="px-4 py-3.5 text-center">{getPriorityBadge(o.prioridade)}</td>
                    <td className="px-4 py-3.5 text-slate-500">{formatDate(o.data_abertura)}</td>
                    <td className="px-4 py-3.5 text-center">{getStatusBadge(o.status)}</td>
                    <td className="px-4 py-3.5 text-right space-x-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        title="Ver Documento / PDF do Cliente"
                        className="h-8 w-8 text-blue-900 hover:text-blue-950 hover:bg-blue-50"
                        onClick={async () => {
                          setSelectedOrderForPreview(o)
                          try {
                            const itemsRes = await pb
                              .collection('service_order_items')
                              .getFullList({
                                filter: `os = "${o.id}"`,
                                expand: 'produto',
                              })
                            setPreviewItems(
                              itemsRes.map((i: any) => ({
                                id: i.id,
                                produtoId: i.produto || '',
                                tipo: i.tipo_item || 'produto',
                                nome: i.nome_item || '',
                                quantidade: i.quantidade || 1,
                                unidade:
                                  i.expand?.produto?.unidade_medida ||
                                  (i.tipo_item === 'produto' ? 'UN' : 'SV'),
                                preco: i.preco_unitario || 0,
                                subtotal: i.subtotal || 0,
                              })),
                            )
                          } catch (_) {
                            setPreviewItems([])
                          }
                          setPreviewOpen(true)
                        }}
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </Button>
                      <Link to={`/ordens-servico/${o.id}/editar`}>
                        <Button
                          variant="ghost"
                          size="icon"
                          title="Editar OS"
                          className="h-8 w-8 text-slate-600 hover:text-teal-700"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </Button>
                      </Link>
                      {hasPermission('ordens_servico', 'delete') && (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setDeleteId(o.id)}
                          className="h-8 w-8 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
                {!loading && filtered.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-8 text-center text-slate-400">
                      Nenhuma ordem de serviço encontrada.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Modal de Prévia de Documento da OS da Lista */}
      {selectedOrderForPreview && (
        <ServiceOrderPreviewDialog
          open={previewOpen}
          onOpenChange={setPreviewOpen}
          order={selectedOrderForPreview}
          client={selectedOrderForPreview.expand?.cliente || null}
          items={previewItems}
          responsavelNome={
            selectedOrderForPreview.expand?.responsavel?.name ||
            selectedOrderForPreview.expand?.responsavel?.email
          }
        />
      )}

      {/* Delete Dialog */}
      <Dialog open={!!deleteId} onOpenChange={(open) => !open && setDeleteId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmar Exclusão</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-slate-500">
            Deseja excluir esta Ordem de Serviço? Itens e notas vinculadas serão afetados.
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
