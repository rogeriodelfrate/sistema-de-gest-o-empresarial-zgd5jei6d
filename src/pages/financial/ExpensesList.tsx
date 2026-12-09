import React, { useState, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { ExpenseModel, FinancialWalletModel } from '@/types/erp'
import { formatCurrency, formatDate } from '@/lib/formatters'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent } from '@/components/ui/card'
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
import {
  Plus,
  Search,
  Edit2,
  Trash2,
  ArrowLeft,
  TrendingDown,
  CheckCircle,
  RotateCcw,
  History,
  Loader2,
  Building2,
} from 'lucide-react'
import { BotaoAcao } from '@/components/common/BotaoAcao'
import PagamentoDetalheSection from '@/components/financial/PagamentoDetalheSection'
import { ZERO_INPUTS } from '@/services/pagamentoDetalheService'
import {
  construirCamposDetalhe,
  montarDetalhe,
  motivoBaixaPagarComDetalhe,
  temDetalhamento,
} from '@/services/pagamentoDetalheService'
import { CostCenterModel } from '@/types/erp'
import type { PagamentoDetalhe, PagamentoDetalheInputs } from '@/services/pagamentoDetalheService'

export default function ExpensesList() {
  const [expenses, setExpenses] = useState<ExpenseModel[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('all')
  const [statusFilter, setStatusFilter] = useState('all')
  const [deleteId, setDeleteId] = useState<string | null>(null)

  // Reversão e histórico (FRENTE 1)
  const [revertModalOpen, setRevertModalOpen] = useState(false)
  const [selectedExpenseForRevert, setSelectedExpenseForRevert] = useState<ExpenseModel | null>(
    null,
  )
  const [targetStatus, setTargetStatus] = useState<string>('Pendente')
  const [revertReason, setRevertReason] = useState<string>('')
  const [savingRevert, setSavingRevert] = useState(false)

  const [historyModalOpen, setHistoryModalOpen] = useState(false)
  const [selectedExpenseForHistory, setSelectedExpenseForHistory] = useState<ExpenseModel | null>(
    null,
  )
  const [wallets, setWallets] = useState<FinancialWalletModel[]>([])
  const [centros, setCentros] = useState<CostCenterModel[]>([])

  const { user, hasPermission } = useAuth()
  const { toast } = useToast()
  const loadExpenses = async () => {
    setLoading(true)
    try {
      const [res, walRes, ccRes] = await Promise.all([
        pb.collection('expenses').getFullList<ExpenseModel>({
          sort: '-data',
          expand: 'carteira',
        }),
        pb.collection('financial_wallets').getFullList<FinancialWalletModel>({
          sort: 'nome',
        }),
        pb.collection('cost_centers').getFullList<CostCenterModel>({
          sort: 'codigo',
          fields: 'id,codigo,nome,tipo,status',
        }),
      ])
      setExpenses(res)
      setWallets(walRes)
      setCentros(ccRes)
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

  const [payWalletModalOpen, setPayWalletModalOpen] = useState(false)
  const [expenseToPay, setExpenseToPay] = useState<ExpenseModel | null>(null)
  const [selectedPayWalletId, setSelectedPayWalletId] = useState<string>('')
  const [savingPayment, setSavingPayment] = useState(false)
  // Detalhamento do pagamento (peça 2, v0.0.982) — acréscimos/retenções da baixa
  const [detalheInputs, setDetalheInputs] = useState<PagamentoDetalheInputs>(ZERO_INPUTS)

  const handleToggleStatus = async (exp: ExpenseModel) => {
    const prevStatus = exp.status || 'Pendente'
    if (prevStatus === 'Pendente') {
      // Abrir modal de seleção de carteira para baixa da despesa
      setExpenseToPay(exp)
      setSelectedPayWalletId(exp.carteira || '')
      setDetalheInputs(ZERO_INPUTS)
      setPayWalletModalOpen(true)
      return
    }

    try {
      const newStatus = 'Pendente'
      const existingHistory = Array.isArray(exp.historico_status) ? [...exp.historico_status] : []
      existingHistory.unshift({
        data: new Date().toISOString(),
        usuario: user?.id,
        usuario_nome: user?.name || user?.email || 'Usuário',
        status_anterior: prevStatus,
        novo_status: newStatus,
        motivo: 'Status revertido para Pendente',
      })

      await pb.collection('expenses').update(exp.id, {
        status: newStatus,
        historico_status: existingHistory,
      })
      toast({ title: `Status alterado para ${newStatus}!` })
      loadExpenses()
    } catch (err: any) {
      toast({ title: 'Erro', description: err?.message, variant: 'destructive' })
    }
  }

  const handleConfirmExpensePayment = async () => {
    if (!expenseToPay) return
    setSavingPayment(true)
    try {
      const prevStatus = expenseToPay.status || 'Pendente'
      const newStatus = 'Paga'
      const existingHistory = Array.isArray(expenseToPay.historico_status)
        ? [...expenseToPay.historico_status]
        : []

      // Detalhamento do pagamento (peça 2, v0.0.982): quando preenchido, entra
      // na MESMA gravação da baixa (payload único). Zero em tudo = payload e
      // motivo de histórico idênticos aos de antes.
      const temDetalhe = temDetalhamento(detalheInputs)
      let detalhe: PagamentoDetalhe | null = null
      if (temDetalhe) {
        detalhe = montarDetalhe(expenseToPay, detalheInputs, {
          id: user?.id,
          nome: user?.name || user?.email,
        })
      }

      const motivoBaixa = detalhe
        ? motivoBaixaPagarComDetalhe('Pagamento efetuado com baixa em carteira', detalhe)
        : 'Pagamento efetuado com baixa em carteira'
      existingHistory.unshift({
        data: new Date().toISOString(),
        usuario: user?.id,
        usuario_nome: user?.name || user?.email || 'Usuário',
        status_anterior: prevStatus,
        novo_status: newStatus,
        motivo: motivoBaixa,
      })

      const payload: any = {
        status: newStatus,
        carteira: selectedPayWalletId || undefined,
        historico_status: existingHistory,
      }
      if (detalhe) Object.assign(payload, construirCamposDetalhe(detalhe))

      await pb.collection('expenses').update(expenseToPay.id, payload)

      toast({ title: 'Despesa baixada como Paga!' })
      setPayWalletModalOpen(false)
      setExpenseToPay(null)
      loadExpenses()
    } catch (err: any) {
      toast({ title: 'Erro', description: err?.message, variant: 'destructive' })
    } finally {
      setSavingPayment(false)
    }
  }

  const handleOpenRevert = (exp: ExpenseModel) => {
    setSelectedExpenseForRevert(exp)
    setTargetStatus(exp.status === 'Paga' ? 'Pendente' : 'Paga')
    setRevertReason('')
    setRevertModalOpen(true)
  }

  const handleExecuteRevert = async () => {
    if (!selectedExpenseForRevert) return
    setSavingRevert(true)
    try {
      const prevStatus = selectedExpenseForRevert.status || 'Pendente'
      const existingHistory = Array.isArray(selectedExpenseForRevert.historico_status)
        ? [...selectedExpenseForRevert.historico_status]
        : []

      existingHistory.unshift({
        data: new Date().toISOString(),
        usuario: user?.id,
        usuario_nome: user?.name || user?.email || 'Usuário',
        status_anterior: prevStatus,
        novo_status: targetStatus,
        motivo: revertReason.trim() || 'Reversão de status da despesa solicitada pelo usuário',
      })

      await pb.collection('expenses').update(selectedExpenseForRevert.id, {
        status: targetStatus,
        historico_status: existingHistory,
      })

      toast({
        title: 'Status revertido com sucesso!',
        description: `Status alterado de "${prevStatus}" para "${targetStatus}".`,
      })
      setRevertModalOpen(false)
      loadExpenses()
    } catch (err: any) {
      toast({ title: 'Erro ao reverter status', description: err?.message, variant: 'destructive' })
    } finally {
      setSavingRevert(false)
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
        <div className="flex items-center gap-2">
          <Link to="/financeiro/projetos">
            <Button
              size="sm"
              variant="outline"
              className="text-xs border-teal-300 text-teal-800 bg-teal-50/50 hover:bg-teal-50"
            >
              <Building2 className="mr-1.5 h-3.5 w-3.5 text-teal-700" /> Custos de Projetos / Obras
            </Button>
          </Link>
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
                  <th className="px-4 py-3">Carteira</th>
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
                    <td className="px-4 py-3.5">
                      <span className="text-slate-600 font-medium">
                        {wallets.find((w) => w.id === e.carteira)?.nome ||
                          (e as any).expand?.carteira?.nome ||
                          '-'}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-slate-500">{formatDate(e.data)}</td>
                    <td className="px-4 py-3.5 text-right font-bold text-slate-900 font-mono">
                      {formatCurrency(e.valor)}
                    </td>
                    <td className="px-4 py-3.5 text-center text-slate-600">
                      {e.forma_pagamento || '-'}
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        {e.status === 'Paga' ? (
                          <Badge className="bg-emerald-100 text-emerald-800 border-emerald-300">
                            Paga ✓
                          </Badge>
                        ) : (
                          <Badge className="bg-amber-100 text-amber-800 border-amber-300">
                            Pendente
                          </Badge>
                        )}
                        {Array.isArray(e.historico_status) && e.historico_status.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedExpenseForHistory(e)
                              setHistoryModalOpen(true)
                            }}
                            title="Ver histórico de status"
                            className="text-slate-400 hover:text-teal-700 p-0.5 rounded"
                          >
                            <History className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-right space-x-1">
                      {hasPermission('financeiro', 'alterar_status') && (
                        <BotaoAcao
                          estado={e.status === 'Paga' ? 'executada' : 'disponivel'}
                          labelDisponivel="Pagar"
                          labelExecutada="Paga ✓"
                          labelReversao="Estornar"
                          permitirReversao={true}
                          size="sm"
                          className="h-7 text-xs"
                          variantDisponivel="outline"
                          iconDisponivel={
                            <CheckCircle className="h-3.5 w-3.5 mr-1 text-emerald-600" />
                          }
                          onClick={() => handleToggleStatus(e)}
                          onRevert={() => handleOpenRevert(e)}
                          title="Pagar ou Estornar despesa"
                        />
                      )}
                      {hasPermission('financeiro', 'editar') && (
                        <Link to={`/financeiro/despesas/${e.id}/editar`}>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-slate-600 hover:text-teal-700"
                            title="Editar Despesa"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </Button>
                        </Link>
                      )}
                      {hasPermission('financeiro', 'excluir') && (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setDeleteId(e.id)}
                          className="h-8 w-8 text-slate-400 hover:text-rose-600"
                          title="Excluir Despesa"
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
                      Nenhuma despesa cadastrada.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Modal de Confirmação de Baixa da Despesa com Seletor de Carteira */}
      <Dialog open={payWalletModalOpen} onOpenChange={setPayWalletModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-slate-900">
              <CheckCircle className="h-5 w-5 text-emerald-600" />
              Baixar Despesa (Liquidação)
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Selecione a carteira / conta de onde saiu o valor para registro do fluxo financeiro.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            <div className="p-3 bg-slate-50 rounded border border-slate-200 space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-500">Descrição:</span>
                <span className="font-semibold text-slate-800">{expenseToPay?.descricao}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Valor a liquidar:</span>
                <span className="font-bold text-rose-700 font-mono text-sm">
                  {formatCurrency(expenseToPay?.valor)}
                </span>
              </div>
            </div>

            {/* Detalhamento do pagamento (peça 2, v0.0.982) — emissão + acréscimos
                − retenções; valor efetivo SEMPRE calculado, nunca digitado. Zero
                em tudo = fluxo de baixa idêntico ao anterior. */}
            {expenseToPay && (
              <PagamentoDetalheSection
                valorEmissao={expenseToPay.valor || 0}
                inputs={detalheInputs}
                onChange={setDetalheInputs}
                idPrefix="pagar"
                rotuloEfetivo="Valor efetivamente pago"
                disabled={savingPayment}
                centros={centros}
                centroInicialHeradado={expenseToPay.centro_custo || ''}
              />
            )}

            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700">Carteira Financeira / Conta</label>
              <select
                className="w-full h-9 rounded-md border border-slate-300 bg-white px-3 text-xs"
                value={selectedPayWalletId}
                onChange={(e) => setSelectedPayWalletId(e.target.value)}
              >
                <option value="">Nenhuma carteira vinculada</option>
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.nome} ({w.tipo})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setPayWalletModalOpen(false)}>
              Cancelar
            </Button>
            <Button
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
              disabled={savingPayment}
              onClick={handleConfirmExpensePayment}
            >
              {savingPayment ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
              Confirmar Pagamento
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Reversão de Status da Despesa */}
      <Dialog open={revertModalOpen} onOpenChange={setRevertModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-slate-900">
              <RotateCcw className="h-5 w-5 text-amber-600" />
              Reverter Status da Despesa
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Permite reverter ou alterar o status da despesa (ex.: de Paga para Pendente),
              registrando a justificativa no histórico.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            <div className="p-2.5 bg-slate-50 rounded border border-slate-200 space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-500">Descrição:</span>
                <span className="font-semibold text-slate-800">
                  {selectedExpenseForRevert?.descricao || '-'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Valor:</span>
                <span className="font-bold text-slate-900 font-mono">
                  {formatCurrency(selectedExpenseForRevert?.valor)}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500">Status Atual:</span>
                <Badge
                  className={
                    selectedExpenseForRevert?.status === 'Paga'
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-amber-100 text-amber-800'
                  }
                >
                  {selectedExpenseForRevert?.status || 'Pendente'}
                </Badge>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700">Novo Status *</label>
              <select
                className="w-full h-9 rounded-md border border-slate-300 bg-white px-3 text-xs"
                value={targetStatus}
                onChange={(e) => setTargetStatus(e.target.value)}
              >
                <option value="Pendente">Pendente (Em aberto / A pagar)</option>
                <option value="Paga">Paga (Liquidada)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700">
                Motivo da Reversão / Justificativa
              </label>
              <Input
                placeholder="Ex: Pagamento cancelado pelo banco, erro de digitação etc."
                value={revertReason}
                onChange={(e) => setRevertReason(e.target.value)}
                className="h-9 text-xs"
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setRevertModalOpen(false)}>
              Cancelar
            </Button>
            <Button
              className="bg-amber-600 hover:bg-amber-700 text-white font-semibold"
              disabled={savingRevert}
              onClick={handleExecuteRevert}
            >
              {savingRevert ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
              Confirmar Reversão
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Histórico de Alterações de Status */}
      <Dialog open={historyModalOpen} onOpenChange={setHistoryModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-slate-900">
              <History className="h-5 w-5 text-teal-700" />
              Histórico de Status da Despesa
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-2 py-2 max-h-80 overflow-y-auto">
            {Array.isArray(selectedExpenseForHistory?.historico_status) &&
            selectedExpenseForHistory.historico_status.length > 0 ? (
              <div className="divide-y divide-slate-100 text-xs">
                {selectedExpenseForHistory.historico_status.map((log, idx) => (
                  <div key={idx} className="py-2.5 space-y-1">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 font-medium text-slate-800">
                        <span className="text-slate-500">{log.status_anterior}</span>
                        <span>&rarr;</span>
                        <span className="font-bold text-teal-900">{log.novo_status}</span>
                      </div>
                      <span className="text-[10px] text-slate-400">
                        {new Date(log.data).toLocaleString('pt-BR')}
                      </span>
                    </div>
                    {log.motivo && <div className="text-slate-600 text-[11px]">{log.motivo}</div>}
                    {log.usuario_nome && (
                      <div className="text-[10px] text-slate-400">Por: {log.usuario_nome}</div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-400 text-center py-4">
                Nenhum histórico de alterações registrado para esta despesa.
              </p>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setHistoryModalOpen(false)}>
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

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
