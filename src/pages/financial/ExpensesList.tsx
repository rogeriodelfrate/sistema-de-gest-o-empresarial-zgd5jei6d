import React, { useState, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { ExpenseModel } from '@/types/erp'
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
import { Plus, Search, Edit2, Trash2, ArrowLeft, TrendingDown, CheckCircle } from 'lucide-react'

export default function ExpensesList() {
  const [expenses, setExpenses] = useState<ExpenseModel[]>([])
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [loading, setLoading] = useState(true)
  const [deleteId, setDeleteId] = useState<string | null>(null)

  const { hasPermission } = useAuth()
  const { toast } = useToast()

  const loadExpenses = async () => {
    setLoading(true)
    try {
      const res = await pb.collection('expenses').getFullList<ExpenseModel>({
        sort: '-data',
      })
      setExpenses(res)
    } catch (err) {
      console.error(err)
      toast({ title: 'Erro ao carregar despesas', variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadExpenses()
  }, [])

  const handleDelete = async () => {
    if (!deleteId) return
    try {
      await pb.collection('expenses').delete(deleteId)
      toast({ title: 'Despesa excluída com sucesso.' })
      setDeleteId(null)
      loadExpenses()
    } catch (err: any) {
      toast({ title: 'Erro ao excluir', description: err?.message, variant: 'destructive' })
    }
  }

  const handleToggleStatus = async (exp: ExpenseModel) => {
    const nextStatus = exp.status === 'Paga' ? 'Pendente' : 'Paga'
    try {
      await pb.collection('expenses').update(exp.id, { status: nextStatus })
      toast({ title: `Despesa marcada como ${nextStatus}` })
      loadExpenses()
    } catch (err: any) {
      toast({ title: 'Erro', description: err?.message, variant: 'destructive' })
    }
  }

  const currentMonth = new Date().toISOString().slice(0, 7)

  const kpis = useMemo(() => {
    let pagasNoMes = 0
    let previstasNoMes = 0
    let totalMes = 0

    expenses.forEach((e) => {
      const isMonth = e.data?.startsWith(currentMonth) || e.created?.startsWith(currentMonth)
      if (isMonth) {
        totalMes += e.valor || 0
        if (e.status === 'Paga') pagasNoMes += e.valor || 0
        else previstasNoMes += e.valor || 0
      }
    })

    return { pagasNoMes, previstasNoMes, totalMes }
  }, [expenses, currentMonth])

  const filtered = expenses.filter((e) => {
    const matchesSearch =
      e.descricao.toLowerCase().includes(search.toLowerCase()) ||
      (e.observacoes || '').toLowerCase().includes(search.toLowerCase())
    const matchesCat = categoryFilter === 'all' || e.categoria === categoryFilter
    const matchesStatus = statusFilter === 'all' || e.status === statusFilter
    return matchesSearch && matchesCat && matchesStatus
  })

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link to="/financeiro">
            <Button variant="ghost" size="icon" className="h-9 w-9 text-slate-600">
              <ArrowLeft className="h-4 w-4" />
            </Button>
          </Link>
          <div>
            <h2 className="text-xl font-bold tracking-tight text-slate-900">
              Controle de Despesas & Gastos
            </h2>
            <p className="text-xs text-slate-500">
              Acompanhe custos operacionais, salários, impostos e despesas fixas da empresa.
            </p>
          </div>
        </div>
        {hasPermission('financeiro', 'create') && (
          <Link to="/financeiro/despesas/novo">
            <Button
              size="sm"
              className="bg-teal-700 hover:bg-teal-800 text-white font-medium text-xs"
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" /> Nova Despesa
            </Button>
          </Link>
        )}
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-3 bg-white rounded-lg border border-slate-200 shadow-xs">
          <span className="text-[11px] font-semibold text-slate-400 uppercase">Pagas no Mês</span>
          <div className="text-xl font-bold text-slate-800 mt-1">
            {formatCurrency(kpis.pagasNoMes)}
          </div>
        </div>
        <div className="p-3 bg-white rounded-lg border border-slate-200 shadow-xs">
          <span className="text-[11px] font-semibold text-slate-400 uppercase">
            Previstas / Pendentes
          </span>
          <div className="text-xl font-bold text-amber-700 mt-1">
            {formatCurrency(kpis.previstasNoMes)}
          </div>
        </div>
        <div className="p-3 bg-white rounded-lg border border-slate-200 shadow-xs">
          <span className="text-[11px] font-semibold text-slate-400 uppercase">
            Total de Despesas do Mês
          </span>
          <div className="text-xl font-bold text-rose-700 mt-1">
            {formatCurrency(kpis.totalMes)}
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <Card className="border-slate-200 shadow-sm">
        <CardContent className="p-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                placeholder="Buscar por descrição ou observação..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9 text-xs h-9"
              />
            </div>
            <div>
              <select
                className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-xs"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
              >
                <option value="all">Todas as Categorias</option>
                <option value="Compras">Compras</option>
                <option value="Salários">Salários</option>
                <option value="Marketing">Marketing</option>
                <option value="Aluguel">Aluguel</option>
                <option value="Utilidades">Utilidades</option>
                <option value="Impostos">Impostos</option>
                <option value="Transporte">Transporte</option>
                <option value="Software">Software</option>
                <option value="Outros">Outros</option>
              </select>
            </div>
            <div>
              <select
                className="h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-xs"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
              >
                <option value="all">Todos os Status</option>
                <option value="Paga">Paga</option>
                <option value="Pendente">Pendente</option>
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
                  <th className="px-4 py-3">Descrição</th>
                  <th className="px-4 py-3">Categoria</th>
                  <th className="px-4 py-3">Data</th>
                  <th className="px-4 py-3 text-right">Valor</th>
                  <th className="px-4 py-3 text-center">Pagamento</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((e) => (
                  <tr key={e.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-4 py-3.5 font-medium text-slate-900">
                      <div>{e.descricao}</div>
                      {e.observacoes && (
                        <div className="text-[11px] text-slate-400">{e.observacoes}</div>
                      )}
                    </td>
                    <td className="px-4 py-3.5">
                      <Badge variant="outline" className="border-slate-200 text-slate-700">
                        {e.categoria}
                      </Badge>
                    </td>
                    <td className="px-4 py-3.5 text-slate-500">{formatDate(e.data)}</td>
                    <td className="px-4 py-3.5 text-right font-bold text-slate-900 font-mono">
                      {formatCurrency(e.valor)}
                    </td>
                    <td className="px-4 py-3.5 text-center text-slate-600">
                      {e.forma_pagamento || '-'}
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(e)}
                        className="cursor-pointer"
                        title="Clique para alternar status"
                      >
                        {e.status === 'Paga' ? (
                          <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-200">
                            Paga
                          </Badge>
                        ) : (
                          <Badge className="bg-amber-100 text-amber-800 hover:bg-amber-200">
                            Pendente
                          </Badge>
                        )}
                      </button>
                    </td>
                    <td className="px-4 py-3.5 text-right space-x-1">
                      <Link to={`/financeiro/despesas/${e.id}/editar`}>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-slate-600 hover:text-teal-700"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </Button>
                      </Link>
                      {hasPermission('financeiro', 'delete') && (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setDeleteId(e.id)}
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
                      Nenhuma despesa cadastrada.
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
          <p className="text-xs text-slate-500">Deseja excluir este registro de despesa?</p>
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
