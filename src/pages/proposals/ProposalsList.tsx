import React, { useState, useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import {
  ProposalModel,
  ContractModel,
  CustomerModel,
  QuoteModel,
  getNextSequence,
} from '@/types/erp'
import { formatCurrency, formatDate } from '@/lib/formatters'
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
import { Plus, Search, Edit2, Trash2, FileText, CheckCircle2, RefreshCw, Eye } from 'lucide-react'

export default function ProposalsList() {
  const [proposals, setProposals] = useState<ProposalModel[]>([])
  const [contracts, setContracts] = useState<ContractModel[]>([])
  const [customers, setCustomers] = useState<CustomerModel[]>([])
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [loading, setLoading] = useState(true)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [generatingContractId, setGeneratingContractId] = useState<string | null>(null)

  const { hasPermission } = useAuth()
  const { toast } = useToast()

  const loadData = async () => {
    setLoading(true)
    try {
      const [propsRes, custsRes, contsRes] = await Promise.all([
        pb.collection('proposals').getFullList<ProposalModel>({
          sort: '-created',
          expand: 'cliente,orcamento_origem',
        }),
        pb.collection('customers').getFullList<CustomerModel>({ sort: 'nome_razao' }),
        pb.collection('contracts').getFullList<ContractModel>(),
      ])
      setProposals(propsRes)
      setCustomers(custsRes)
      setContracts(contsRes)
    } catch (err) {
      console.error(err)
      toast({ title: 'Erro ao carregar propostas', variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const handleGenerateContract = async (prop: ProposalModel) => {
    try {
      setGeneratingContractId(prop.id)
      const count = contracts.length + 1
      const numContract = `CON-${String(count).padStart(4, '0')}`

      await pb.collection('contracts').create({
        numero: numContract,
        nome: `Contrato decorrente da proposta ${prop.numero}`,
        cliente: prop.cliente,
        valor_mensal: prop.valor || 0,
        data_inicio: new Date().toISOString().slice(0, 10),
        recorrente: true,
        automatico: false,
        intervalo: 'Mensal',
        dia_referencia: 5,
        status: 'Ativo',
        proposta_id: prop.id,
        descricao: prop.descricao || '',
      })

      // Atualizar status da proposta para "Contrato Gerado"
      await pb.collection('proposals').update(prop.id, {
        status: 'Contrato Gerado',
      })

      toast({
        title: 'Contrato gerado com sucesso!',
        description: `Contrato ${numContract} criado com status Ativo.`,
      })
      loadData()
    } catch (err: any) {
      toast({ title: 'Erro ao gerar contrato', description: err?.message, variant: 'destructive' })
    } finally {
      setGeneratingContractId(null)
    }
  }

  const handleDelete = async () => {
    if (!deleteId) return
    try {
      await pb.collection('proposals').delete(deleteId)
      toast({ title: 'Proposta excluída.' })
      setDeleteId(null)
      loadData()
    } catch (err: any) {
      toast({ title: 'Erro ao excluir', description: err?.message, variant: 'destructive' })
    }
  }

  const filtered = proposals.filter((p) => {
    const matchesSearch =
      p.numero.toLowerCase().includes(search.toLowerCase()) ||
      (p.expand?.cliente?.nome_razao || '').toLowerCase().includes(search.toLowerCase()) ||
      (p.descricao || '').toLowerCase().includes(search.toLowerCase())
    const matchesStatus = statusFilter === 'all' || p.status === statusFilter
    return matchesSearch && matchesStatus
  })

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900">Propostas Comerciais</h2>
          <p className="text-xs text-slate-500">
            Módulo unificado de Propostas e Orçamentos com ambientes, itens, serviços e condições
            comerciais.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/propostas-contratos/contratos">
            <Button size="sm" variant="outline" className="text-xs border-slate-300">
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" /> Ver Contratos Ativos
            </Button>
          </Link>
          {hasPermission('propostas', 'create') && (
            <Link to="/propostas-contratos/novo">
              <Button
                size="sm"
                className="bg-slate-900 hover:bg-slate-800 text-white font-medium text-xs shadow-xs"
              >
                <Plus className="mr-1.5 h-3.5 w-3.5" /> Nova Proposta
              </Button>
            </Link>
          )}
        </div>
      </div>

      {/* Filter Bar */}
      <Card className="border-slate-200 shadow-sm">
        <CardContent className="p-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                placeholder="Buscar por número, cliente ou descrição..."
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
                <option value="Rascunho">Rascunho</option>
                <option value="Enviada">Enviada</option>
                <option value="Aceita">Aceita</option>
                <option value="Rejeitada">Rejeitada</option>
                <option value="Contrato Gerado">Contrato Gerado</option>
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
                  <th className="px-4 py-3">Descrição da Proposta</th>
                  <th className="px-4 py-3">Data</th>
                  <th className="px-4 py-3 text-right">Valor</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-4 py-3.5 font-mono font-semibold text-teal-900">
                      {p.numero}
                    </td>
                    <td className="px-4 py-3.5 font-medium text-slate-800">
                      {p.expand?.cliente?.nome_razao || '-'}
                    </td>
                    <td className="px-4 py-3.5 text-slate-600 truncate max-w-[200px]">
                      {p.descricao || 'Proposta padrão'}
                    </td>
                    <td className="px-4 py-3.5 text-slate-500">{formatDate(p.data)}</td>
                    <td className="px-4 py-3.5 text-right font-bold text-slate-900">
                      {formatCurrency(p.valor)}
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      <Badge
                        className={
                          p.status === 'Contrato Gerado'
                            ? 'bg-blue-100 text-blue-800'
                            : p.status === 'Aceita'
                              ? 'bg-emerald-100 text-emerald-800'
                              : p.status === 'Enviada'
                                ? 'bg-amber-100 text-amber-800'
                                : p.status === 'Rejeitada'
                                  ? 'bg-rose-100 text-rose-800'
                                  : 'bg-slate-100 text-slate-700'
                        }
                      >
                        {p.status || 'Rascunho'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3.5 text-right space-x-1">
                      {p.status !== 'Contrato Gerado' && (
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => handleGenerateContract(p)}
                          disabled={generatingContractId === p.id}
                          className="h-7 text-xs border-teal-200 text-teal-800 hover:bg-teal-50"
                        >
                          <CheckCircle2 className="mr-1 h-3 w-3" /> Gerar Contrato
                        </Button>
                      )}
                      <Link to={`/propostas-contratos/${p.id}/editar`} title="Editar Proposta">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-slate-600 hover:text-teal-700"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </Button>
                      </Link>
                      {hasPermission('propostas', 'delete') && (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setDeleteId(p.id)}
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
                    <td colSpan={7} className="py-8 text-center text-slate-400">
                      Nenhuma proposta cadastrada.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Delete Dialog */}
      <Dialog open={!!deleteId} onOpenChange={(open) => !open && setDeleteId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmar Exclusão</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-slate-500">
            Deseja realmente excluir esta proposta comercial?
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
