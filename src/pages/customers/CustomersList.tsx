import React, { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { CustomerModel } from '@/types/erp'
import { formatCPFCNPJ, formatPhone } from '@/lib/formatters'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'
import { UserPlus, Search, Edit2, Trash2, Building, User, Mail, Phone } from 'lucide-react'
import { sortByNome } from '@/lib/sortUtils'

export default function CustomersList() {
  const [customers, setCustomers] = useState<CustomerModel[]>([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [pageSize, setPageSize] = useState(10)
  const [page, setPage] = useState(1)
  const [totalItems, setTotalItems] = useState(0)

  const { hasPermission } = useAuth()
  const { toast } = useToast()

  const loadCustomers = async () => {
    setLoading(true)
    try {
      const filter = search
        ? `nome_razao ~ "${search}" || documento ~ "${search}" || email ~ "${search}"`
        : ''

      const res = await pb.collection('customers').getList<CustomerModel>(page, pageSize, {
        filter,
        sort: 'nome_razao',
      })
      // Garante ordenação alfabética com regras pt-BR sensíveis a acentos
      setCustomers(sortByNome(res.items, (c) => c.nome_razao))
      setTotalItems(res.totalItems)
    } catch (err) {
      console.error('Erro ao carregar clientes:', err)
      toast({
        title: 'Erro',
        description: 'Não foi possível carregar os clientes.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadCustomers()
  }, [search, page, pageSize])

  const handleDelete = async () => {
    if (!deleteId) return
    try {
      await pb.collection('customers').delete(deleteId)
      toast({
        title: 'Cliente excluído',
        description: 'Registro removido com sucesso.',
      })
      setDeleteId(null)
      loadCustomers()
    } catch (err: any) {
      toast({
        title: 'Erro na exclusão',
        description: err?.message || 'Não foi possível excluir o cliente.',
        variant: 'destructive',
      })
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-slate-900">Clientes</h2>
          <p className="text-xs text-slate-500">
            Gerencie o cadastro de pessoas físicas e jurídicas, contatos e endereços fiscais.
          </p>
        </div>
        {hasPermission('clientes', 'create') && (
          <Link to="/clientes/novo">
            <Button
              size="sm"
              className="bg-teal-700 hover:bg-teal-800 text-white font-medium text-xs"
            >
              <UserPlus className="mr-1.5 h-3.5 w-3.5" /> Novo Cliente
            </Button>
          </Link>
        )}
      </div>

      {/* Filter bar */}
      <Card className="border-slate-200 shadow-sm">
        <CardContent className="p-4">
          <div className="flex flex-col sm:flex-row gap-3 items-center justify-between">
            <div className="relative w-full sm:w-80">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                placeholder="Buscar por nome, CPF/CNPJ ou e-mail..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value)
                  setPage(1)
                }}
                className="pl-9 text-xs h-9"
              />
            </div>
            <div className="flex items-center gap-2 self-end sm:self-auto text-xs text-slate-500">
              <span>Exibir por página:</span>
              <select
                className="h-8 rounded border border-slate-200 bg-white px-2 text-xs"
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value))
                  setPage(1)
                }}
              >
                <option value={10}>10</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
              </select>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Customers Data Table */}
      <Card className="border-slate-200 shadow-sm">
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 text-slate-500 font-semibold border-b border-slate-200">
                <tr>
                  <th className="px-4 py-3">Nome / Razão Social</th>
                  <th className="px-4 py-3">CPF / CNPJ</th>
                  <th className="px-4 py-3">Contato</th>
                  <th className="px-4 py-3 text-center">Tipo</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {customers.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2">
                        {c.tipo === 'PJ' ? (
                          <Building className="h-4 w-4 text-teal-600 shrink-0" />
                        ) : (
                          <User className="h-4 w-4 text-blue-600 shrink-0" />
                        )}
                        <div>
                          <span className="font-semibold text-slate-900 block">{c.nome_razao}</span>
                          {c.nome_fantasia && (
                            <span className="text-[11px] text-slate-400 block">
                              {c.nome_fantasia}
                            </span>
                          )}
                          {c.contato_nome && (
                            <span className="text-[11px] text-blue-700 font-semibold block">
                              A/C: {c.contato_nome}
                            </span>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-slate-700">
                      {formatCPFCNPJ(c.documento)}
                    </td>
                    <td className="px-4 py-3.5 space-y-0.5">
                      {c.email && (
                        <div className="flex items-center gap-1.5 text-slate-600">
                          <Mail className="h-3 w-3 text-slate-400" />
                          <span>{c.email}</span>
                        </div>
                      )}
                      {c.telefone && (
                        <div className="flex items-center gap-1.5 text-slate-600">
                          <Phone className="h-3 w-3 text-slate-400" />
                          <span>{formatPhone(c.telefone)}</span>
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      <Badge
                        variant="outline"
                        className={
                          c.tipo === 'PJ'
                            ? 'border-teal-200 text-teal-700'
                            : 'border-blue-200 text-blue-700'
                        }
                      >
                        {c.tipo === 'PJ' ? 'Pessoa Jurídica' : 'Pessoa Física'}
                      </Badge>
                    </td>
                    <td className="px-4 py-3.5 text-center">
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
                    <td className="px-4 py-3.5 text-right space-x-1">
                      {hasPermission('clientes', 'update') && (
                        <Link to={`/clientes/${c.id}/editar`}>
                          <Button
                            variant="ghost"
                            size="icon"
                            title="Editar Cliente"
                            className="h-8 w-8 text-slate-600 hover:text-teal-700"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </Button>
                        </Link>
                      )}
                      {hasPermission('clientes', 'delete') && (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setDeleteId(c.id)}
                          title="Excluir Cliente"
                          className="h-8 w-8 text-slate-400 hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
                {!loading && customers.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-slate-400">
                      Nenhum cliente encontrado.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Delete Confirmation Dialog */}
      <Dialog open={!!deleteId} onOpenChange={(open) => !open && setDeleteId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmar Exclusão</DialogTitle>
            <DialogDescription>
              Tem certeza que deseja excluir este cliente? Esta ação não pode ser desfeita e pode
              afetar históricos vinculados.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setDeleteId(null)}>
              Cancelar
            </Button>
            <Button variant="destructive" onClick={handleDelete}>
              Excluir Definitivamente
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
