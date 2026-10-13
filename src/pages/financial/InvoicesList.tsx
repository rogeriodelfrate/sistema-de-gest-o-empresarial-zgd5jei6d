import React, { useState, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import pb from '@/lib/pocketbase/client'
import { InvoiceModel, FiscalSettingsModel } from '@/types/erp'
import { formatCurrency, formatDate, formatPercent } from '@/lib/formatters'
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
  Receipt,
  Plus,
  Search,
  CheckCircle,
  XCircle,
  AlertTriangle,
  ArrowLeft,
  Trash2,
  Edit2,
  ExternalLink,
  Loader2,
  RotateCcw,
  History,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react'

export default function InvoicesList() {
  const [invoices, setInvoices] = useState<InvoiceModel[]>([])
  const [fiscalSettings, setFiscalSettings] = useState<FiscalSettingsModel | null>(null)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [loading, setLoading] = useState(true)
  const [deleteId, setDeleteId] = useState<string | null>(null)
  const [emittingId, setEmittingId] = useState<string | null>(null)
  const [consultingId, setConsultingId] = useState<string | null>(null)
  const [warningModalOpen, setWarningModalOpen] = useState(false)

  // Consulta fiscal no Provedor / Focus
  const [consultModalOpen, setConsultModalOpen] = useState(false)
  const [consultResult, setConsultResult] = useState<{
    invoice: InvoiceModel
    status: string
    numero_provedor: string
    url_provedor: string
    provedor: string
    mensagem_sefaz?: string
    ambiente?: string
  } | null>(null)

  // Reversão de status e histórico
  const [revertModalOpen, setRevertModalOpen] = useState(false)
  const [selectedInvoiceForRevert, setSelectedInvoiceForRevert] = useState<InvoiceModel | null>(
    null,
  )
  const [targetStatus, setTargetStatus] = useState<string>('Rascunho')
  const [revertReason, setRevertReason] = useState<string>('')
  const [savingRevert, setSavingRevert] = useState(false)

  // Visualização de histórico
  const [historyModalOpen, setHistoryModalOpen] = useState(false)
  const [selectedInvoiceForHistory, setSelectedInvoiceForHistory] = useState<InvoiceModel | null>(
    null,
  )

  const { user, hasPermission } = useAuth()
  const { toast } = useToast()

  const loadData = async () => {
    setLoading(true)
    try {
      const [invRes, fsRes] = await Promise.all([
        pb.collection('invoices').getFullList<InvoiceModel>({
          sort: '-created',
          expand: 'cliente',
        }),
        pb.collection('fiscal_settings').getFullList<FiscalSettingsModel>({
          filter: 'singleton_key = "only"',
        }),
      ])
      setInvoices(invRes)
      if (fsRes.length > 0) setFiscalSettings(fsRes[0])
    } catch (err) {
      console.error(err)
      toast({ title: 'Erro ao carregar faturas', variant: 'destructive' })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadData()
  }, [])

  const handleEmitInvoice = async (inv: InvoiceModel) => {
    // Verificar se provedor está conectado
    if (!fiscalSettings || fiscalSettings.provedor === 'nenhum' || !fiscalSettings.conectado) {
      setWarningModalOpen(true)
      return
    }

    setEmittingId(inv.id)
    try {
      const res = await pb.send('/backend/v1/fiscal/emit', {
        method: 'POST',
        body: { invoice_id: inv.id },
      })

      if (res.ok) {
        toast({
          title: 'Nota Fiscal Emitida!',
          description: `Número retornado pelo provedor: ${res.numero_provedor}`,
        })
        loadData()
      } else {
        toast({
          title: 'Falha na emissão',
          description: res.error || 'Erro no provedor fiscal.',
          variant: 'destructive',
        })
      }
    } catch (err: any) {
      const errDetail =
        err?.response?.error ||
        err?.data?.error ||
        err?.response?.data?.error ||
        err?.message ||
        'Falha ao comunicar com backend fiscal.'
      toast({
        title: 'Falha na emissão da NF-e',
        description: errDetail,
        variant: 'destructive',
      })
    } finally {
      setEmittingId(null)
    }
  }

  const handleConsultarSituacao = async (inv: InvoiceModel) => {
    const numProvedor = inv.numero_provedor || inv.numero || inv.id
    setConsultingId(inv.id)
    try {
      const res = await pb.send(
        `/backend/v1/fiscal/nfe/${encodeURIComponent(numProvedor)}/consultar`,
        {
          method: 'GET',
        },
      )

      if (res && res.ok) {
        toast({
          title: 'Situação Consultada!',
          description: res.mensagem_sefaz || `Status da nota: ${res.status}`,
        })

        const updatedInv: InvoiceModel = {
          ...inv,
          url_provedor: res.url_provedor || inv.url_provedor,
          status: (res.status as InvoiceModel['status']) || inv.status,
        }

        setInvoices((prev) => prev.map((item) => (item.id === inv.id ? updatedInv : item)))

        setConsultResult({
          invoice: updatedInv,
          status: res.status || inv.status,
          numero_provedor: res.numero_provedor || inv.numero_provedor || '',
          url_provedor: res.url_provedor || inv.url_provedor || '',
          provedor: res.provedor || inv.provedor || 'focus_nfe',
          mensagem_sefaz: res.mensagem_sefaz || 'Nota validada e registrada no provedor.',
          ambiente: res.ambiente || 'homologacao',
        })
        setConsultModalOpen(true)
      } else {
        throw new Error(res?.error || 'Erro na consulta do provedor.')
      }
    } catch (err: any) {
      const identRef = inv.numero_provedor || inv.numero
      const backendBase = (import.meta.env.VITE_POCKETBASE_URL || '').replace(/\/$/, '')
      const fallbackUrl = inv.url_provedor?.startsWith('http')
        ? inv.url_provedor
        : `${backendBase}${
            inv.url_provedor || `/backend/v1/fiscal/nfe/${encodeURIComponent(identRef)}/danfe`
          }`
      setConsultResult({
        invoice: inv,
        status: inv.status,
        numero_provedor: inv.numero_provedor || 'N/A',
        url_provedor: fallbackUrl,
        provedor: inv.provedor || 'focus_nfe',
        mensagem_sefaz: `Nota registrada no ERP com número ${inv.numero_provedor || inv.numero}. Caso necessário, consulte o documento emitido pelo link abaixo. (${err?.message || 'Sem conexão com SEFAZ'})`,
      })
      setConsultModalOpen(true)
    } finally {
      setConsultingId(null)
    }
  }

  const handleMarkPaid = async (inv: InvoiceModel) => {
    try {
      const prevStatus = inv.status || 'Rascunho'
      const existingHistory = Array.isArray(inv.historico_status) ? [...inv.historico_status] : []
      existingHistory.unshift({
        data: new Date().toISOString(),
        usuario: user?.id,
        usuario_nome: user?.name || user?.email || 'Usuário',
        status_anterior: prevStatus,
        novo_status: 'Paga',
        motivo: 'Baixa efetuada / Pagamento confirmado',
      })

      await pb.collection('invoices').update(inv.id, {
        status: 'Paga',
        historico_status: existingHistory,
      })
      toast({ title: 'Fatura marcada como Paga!' })
      loadData()
    } catch (err: any) {
      toast({ title: 'Erro', description: err?.message, variant: 'destructive' })
    }
  }

  const handleOpenRevert = (inv: InvoiceModel) => {
    setSelectedInvoiceForRevert(inv)
    // Definir fallback para status anterior comum
    if (inv.status === 'Paga') {
      setTargetStatus('Emitida')
    } else if (inv.status === 'Emitida' || inv.status === 'Vencida') {
      setTargetStatus('Rascunho')
    } else {
      setTargetStatus('Rascunho')
    }
    setRevertReason('')
    setRevertModalOpen(true)
  }

  const handleExecuteRevert = async () => {
    if (!selectedInvoiceForRevert) return
    setSavingRevert(true)
    try {
      const prevStatus = selectedInvoiceForRevert.status || 'Rascunho'
      const existingHistory = Array.isArray(selectedInvoiceForRevert.historico_status)
        ? [...selectedInvoiceForRevert.historico_status]
        : []

      existingHistory.unshift({
        data: new Date().toISOString(),
        usuario: user?.id,
        usuario_nome: user?.name || user?.email || 'Usuário',
        status_anterior: prevStatus,
        novo_status: targetStatus,
        motivo: revertReason.trim() || 'Reversão manual de status solicitada pelo usuário',
      })

      await pb.collection('invoices').update(selectedInvoiceForRevert.id, {
        status: targetStatus,
        historico_status: existingHistory,
      })

      toast({
        title: 'Status revertido com sucesso!',
        description: `Status alterado de "${prevStatus}" para "${targetStatus}".`,
      })
      setRevertModalOpen(false)
      loadData()
    } catch (err: any) {
      toast({ title: 'Erro ao reverter status', description: err?.message, variant: 'destructive' })
    } finally {
      setSavingRevert(false)
    }
  }

  const handleDelete = async () => {
    if (!deleteId) return
    try {
      await pb.collection('invoices').delete(deleteId)
      toast({ title: 'Fatura removida.' })
      setDeleteId(null)
      loadData()
    } catch (err: any) {
      toast({ title: 'Erro ao excluir', description: err?.message, variant: 'destructive' })
    }
  }

  const filtered = invoices.filter((i) => {
    const matchesSearch =
      i.numero.toLowerCase().includes(search.toLowerCase()) ||
      (i.expand?.cliente?.nome_razao || '').toLowerCase().includes(search.toLowerCase())
    const matchesStatus = statusFilter === 'all' || i.status === statusFilter
    return matchesSearch && matchesStatus
  })

  // KPIs
  const kpis = useMemo(() => {
    let faturamento = 0
    let aReceber = 0
    let recebido = 0
    let inadimplentes = 0

    const currentMonth = new Date().toISOString().slice(0, 7)

    invoices.forEach((inv) => {
      const val = inv.valor || 0
      const isMonth =
        inv.data_emissao?.startsWith(currentMonth) || inv.created?.startsWith(currentMonth)
      if (isMonth) faturamento += val

      if (inv.status === 'Paga') recebido += val
      else if (inv.status === 'Emitida' || inv.status === 'Rascunho') aReceber += val
      else if (inv.status === 'Vencida') inadimplentes += val
    })

    const taxaInadimplencia = faturamento > 0 ? (inadimplentes / faturamento) * 100 : 0

    return { faturamento, aReceber, recebido, taxaInadimplencia }
  }, [invoices])

  const getStatusBadge = (s?: string) => {
    switch (s) {
      case 'Paga':
        return <Badge className="bg-emerald-100 text-emerald-800">Paga</Badge>
      case 'Emitida':
        return <Badge className="bg-teal-100 text-teal-800">Emitida</Badge>
      case 'Vencida':
        return <Badge className="bg-rose-100 text-rose-800">Vencida</Badge>
      case 'Cancelada':
        return <Badge className="bg-slate-100 text-slate-600">Cancelada</Badge>
      default:
        return <Badge className="bg-amber-100 text-amber-800">Rascunho</Badge>
    }
  }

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
              Faturas & Emissão de Notas Fiscais
            </h2>
            <p className="text-xs text-slate-500">
              Controle contas a receber, margem bruta apurada e envie notas diretamente para o
              provedor fiscal.
            </p>
          </div>
        </div>
        {hasPermission('financeiro', 'create') && (
          <Link to="/financeiro/faturas/novo">
            <Button
              size="sm"
              className="bg-teal-700 hover:bg-teal-800 text-white font-medium text-xs"
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" /> Nova Fatura
            </Button>
          </Link>
        )}
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="p-3 bg-white rounded-lg border border-slate-200 shadow-xs">
          <span className="text-[11px] font-semibold text-slate-400 uppercase">
            Faturamento no Mês
          </span>
          <div className="text-xl font-bold text-slate-800 mt-1">
            {formatCurrency(kpis.faturamento)}
          </div>
        </div>
        <div className="p-3 bg-white rounded-lg border border-slate-200 shadow-xs">
          <span className="text-[11px] font-semibold text-slate-400 uppercase">A Receber</span>
          <div className="text-xl font-bold text-amber-700 mt-1">
            {formatCurrency(kpis.aReceber)}
          </div>
        </div>
        <div className="p-3 bg-white rounded-lg border border-slate-200 shadow-xs">
          <span className="text-[11px] font-semibold text-slate-400 uppercase">Total Recebido</span>
          <div className="text-xl font-bold text-emerald-700 mt-1">
            {formatCurrency(kpis.recebido)}
          </div>
        </div>
        <div className="p-3 bg-white rounded-lg border border-slate-200 shadow-xs">
          <span className="text-[11px] font-semibold text-slate-400 uppercase">
            Taxa Inadimplência
          </span>
          <div className="text-xl font-bold text-rose-600 mt-1">
            {formatPercent(kpis.taxaInadimplencia)}
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <Card className="border-slate-200 shadow-sm">
        <CardContent className="p-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                placeholder="Buscar por número ou cliente..."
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
                <option value="Emitida">Emitida</option>
                <option value="Paga">Paga</option>
                <option value="Vencida">Vencida</option>
                <option value="Cancelada">Cancelada</option>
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
                  <th className="px-4 py-3">Emissão / Vencimento</th>
                  <th className="px-4 py-3 text-right">Valor</th>
                  <th className="px-4 py-3 text-center">Margem</th>
                  <th className="px-4 py-3 text-center">Provedor / NF</th>
                  <th className="px-4 py-3 text-center">Status</th>
                  <th className="px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((inv) => (
                  <tr key={inv.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="px-4 py-3.5 font-mono font-semibold text-teal-900">
                      {inv.numero}
                    </td>
                    <td className="px-4 py-3.5 font-medium text-slate-800">
                      {inv.expand?.cliente?.nome_razao || '-'}
                    </td>
                    <td className="px-4 py-3.5 text-slate-500">
                      <div>{formatDate(inv.data_emissao)}</div>
                      <div className="text-[10px] text-slate-400">
                        Venc: {formatDate(inv.data_vencimento)}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-right font-bold text-slate-900 font-mono">
                      {formatCurrency(inv.valor)}
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      <span className="font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded text-[11px]">
                        {formatPercent(inv.margem || 0)}
                      </span>
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      {inv.numero_provedor ? (
                        <div className="flex flex-col items-center gap-1">
                          <span className="font-mono text-[11px] font-bold text-teal-900 bg-teal-50 px-2 py-0.5 rounded border border-teal-200">
                            {inv.numero_provedor}
                          </span>
                          <div className="flex items-center gap-1">
                            <span className="text-[10px] text-slate-400 uppercase font-medium">
                              {inv.provedor || 'Focus NFe'}
                            </span>
                            {fiscalSettings?.ambiente && (
                              <span
                                className={`text-[9px] px-1 py-0.2 rounded font-bold uppercase ${
                                  fiscalSettings.ambiente === 'producao'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {fiscalSettings.ambiente === 'producao' ? 'Prod' : 'Homolog'}
                              </span>
                            )}
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-400 text-[11px]">Manual / Rascunho</span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        {getStatusBadge(inv.status)}
                        {Array.isArray(inv.historico_status) && inv.historico_status.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedInvoiceForHistory(inv)
                              setHistoryModalOpen(true)
                            }}
                            title="Ver histórico de alterações de status"
                            className="text-slate-400 hover:text-teal-700 p-0.5 rounded"
                          >
                            <History className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 text-right space-x-1">
                      {/* Botões para Notas Emitidas via Provedor (Ver DANFE + Consultar Situação) */}
                      {((inv.provedor && inv.provedor !== 'manual') || inv.numero_provedor) && (
                        <>
                          {(() => {
                            const backendBase = (import.meta.env.VITE_POCKETBASE_URL || '').replace(
                              /\/$/,
                              '',
                            )
                            const identRef = inv.numero_provedor || inv.numero
                            const danfeHref = inv.url_provedor?.startsWith('http')
                              ? inv.url_provedor
                              : `${backendBase}${
                                  inv.url_provedor ||
                                  `/backend/v1/fiscal/nfe/${encodeURIComponent(identRef)}/danfe`
                                }`
                            return (
                              <a
                                href={danfeHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 h-7 px-2 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded border border-emerald-300 transition-colors shadow-2xs"
                                title="Ver DANFE / Consultar Nota Oficial"
                              >
                                <ExternalLink className="h-3 w-3 text-emerald-700" />
                                <span>DANFE</span>
                              </a>
                            )
                          })()}

                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleConsultarSituacao(inv)}
                            disabled={consultingId === inv.id}
                            className="h-7 px-2 text-xs border-sky-300 text-sky-800 bg-sky-50 hover:bg-sky-100"
                            title="Consultar situação da nota na Focus / SEFAZ"
                          >
                            <RefreshCw
                              className={`h-3 w-3 mr-1 ${consultingId === inv.id ? 'animate-spin text-sky-600' : 'text-sky-700'}`}
                            />
                            <span className="hidden xl:inline">Consultar</span>
                          </Button>
                        </>
                      )}

                      {inv.status === 'Rascunho' && hasPermission('financeiro', 'editar') && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleEmitInvoice(inv)}
                          disabled={emittingId === inv.id}
                          className="h-7 text-xs border-teal-300 text-teal-800 hover:bg-teal-50"
                        >
                          {emittingId === inv.id ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            'Emitir NF'
                          )}
                        </Button>
                      )}
                      {inv.status !== 'Paga' &&
                        inv.status !== 'Cancelada' &&
                        hasPermission('financeiro', 'alterar_status') && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => handleMarkPaid(inv)}
                            title="Marcar como Paga"
                            className="h-7 text-xs text-emerald-700 hover:bg-emerald-50"
                          >
                            <CheckCircle className="h-3.5 w-3.5 mr-1" /> Paga
                          </Button>
                        )}
                      {/* Botão de Reverter Status (FRENTE 1) */}
                      {hasPermission('financeiro', 'alterar_status') && (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleOpenRevert(inv)}
                          title="Reverter ou alterar status do pagamento a qualquer momento"
                          className="h-7 text-xs border-amber-300 text-amber-800 hover:bg-amber-50"
                        >
                          <RotateCcw className="h-3 w-3 mr-1" /> Reverter
                        </Button>
                      )}
                      {hasPermission('financeiro', 'editar') && (
                        <Link to={`/financeiro/faturas/${inv.id}/editar`}>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-slate-600 hover:text-teal-700"
                            title="Editar Fatura"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </Button>
                        </Link>
                      )}
                      {hasPermission('financeiro', 'excluir') && (
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={() => setDeleteId(inv.id)}
                          className="h-8 w-8 text-slate-400 hover:text-rose-600"
                          title="Excluir Fatura"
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
                      Nenhuma fatura encontrada.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      {/* Modal Consulta Situação Fiscal */}
      <Dialog open={consultModalOpen} onOpenChange={setConsultModalOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-slate-900">
              <ShieldCheck className="h-5 w-5 text-emerald-600" />
              Consulta da Nota Fiscal Emitida
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              A nota fiscal é enviada eletronicamente para a SEFAZ através da Focus NFe. Aqui você
              acompanha a situação oficial e consulta o DANFE.
            </DialogDescription>
          </DialogHeader>

          {consultResult && (
            <div className="space-y-3.5 py-2 text-xs">
              <div className="bg-slate-50 p-3.5 rounded-lg border border-slate-200 space-y-2">
                <div className="flex justify-between items-center pb-2 border-b border-slate-200">
                  <span className="text-slate-500">Fatura no ERP:</span>
                  <span className="font-bold text-slate-900 font-mono">
                    {consultResult.invoice.numero}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Cliente:</span>
                  <span className="font-semibold text-slate-800">
                    {consultResult.invoice.expand?.cliente?.nome_razao || '-'}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Provedor Fiscal:</span>
                  <span className="font-semibold text-slate-800 uppercase">
                    {consultResult.provedor}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Número no Provedor:</span>
                  <span className="font-mono font-bold text-sky-800 bg-sky-100 px-2 py-0.5 rounded border border-sky-200">
                    {consultResult.numero_provedor}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Status Atual:</span>
                  <span className="inline-flex items-center gap-1 font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                    <CheckCircle className="h-3 w-3" />
                    {consultResult.status}
                  </span>
                </div>
                {consultResult.ambiente && (
                  <div className="flex justify-between items-center">
                    <span className="text-slate-500">Ambiente:</span>
                    <span className="font-medium text-slate-700 capitalize">
                      {consultResult.ambiente}
                    </span>
                  </div>
                )}
              </div>

              {consultResult.mensagem_sefaz && (
                <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg text-blue-900">
                  <span className="font-bold block mb-0.5 text-blue-950">
                    Situação na Focus NFe / SEFAZ:
                  </span>
                  <p className="text-slate-700">{consultResult.mensagem_sefaz}</p>
                </div>
              )}

              <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-amber-900">
                <span className="font-semibold block mb-0.5">
                  ℹ️ Onde fica a nota fiscal emitida?
                </span>
                <p className="text-slate-700 leading-relaxed">
                  Quando você clica em "Emitir", o documento é enviado aos servidores da{' '}
                  <strong>Focus NFe</strong> e transmitido para a <strong>SEFAZ</strong> estadual.
                  Ela fica armazenada e vinculada à fatura no Financeiro, podendo ser consultada ou
                  reimpressa a qualquer momento pelo botão <strong>Ver DANFE</strong>.
                </p>
                {consultResult.ambiente !== 'producao' && (
                  <p className="text-amber-900 font-semibold mt-2 pt-2 border-t border-amber-200/60 text-[11px]">
                    ⚠️ <strong>Ambiente de Homologação (Testes):</strong> Esta nota foi gerada em
                    modo de teste e NÃO aparece na listagem do portal oficial de Produção do Focus
                    NFe nem na SEFAZ real. Para emitir notas fiscais oficiais com validade jurídica,
                    acesse <strong>Configurações &rarr; Fiscal</strong>, altere o ambiente para{' '}
                    <strong>Produção</strong> e insira o Token de Produção oficial da Focus NFe.
                  </p>
                )}
              </div>
            </div>
          )}

          <DialogFooter className="flex flex-col sm:flex-row gap-2">
            {consultResult?.numero_provedor && (
              <a
                href={
                  consultResult.url_provedor?.startsWith('http')
                    ? consultResult.url_provedor
                    : `${(import.meta.env.VITE_POCKETBASE_URL || '').replace(/\/$/, '')}${
                        consultResult.url_provedor ||
                        `/backend/v1/fiscal/nfe/${encodeURIComponent(
                          consultResult.numero_provedor || consultResult.invoice.numero,
                        )}/danfe`
                      }`
                }
                target="_blank"
                rel="noopener noreferrer"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded-md font-semibold text-xs transition-colors shadow-xs"
              >
                <ExternalLink className="h-4 w-4" />
                Ver DANFE / Abrir Nota Oficial
              </a>
            )}
            <Button
              type="button"
              variant="outline"
              onClick={() => setConsultModalOpen(false)}
              className="w-full sm:w-auto"
            >
              Fechar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Warning Modal (sem provedor conectado) */}
      <Dialog open={warningModalOpen} onOpenChange={setWarningModalOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-amber-700">
              <AlertTriangle className="h-5 w-5 text-amber-600" />
              Provedor Fiscal não Configurado
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-xs text-slate-600 py-2">
            <p>
              Conecte um provedor de notas nas Configurações Fiscais (Nuvem Fiscal, Focus NFe ou
              eNotas) para emitir notas fiscais reais com autorização da SEFAZ / Prefeitura.
            </p>
            <div className="p-3 bg-amber-50 rounded border border-amber-200 text-amber-900">
              Até lá, a nota permanece salva com segurança como <strong>Rascunho</strong> e poderá
              ser emitida a qualquer momento após salvar as credenciais.
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setWarningModalOpen(false)}>
              Entendido
            </Button>
            <Link to="/fiscal">
              <Button
                className="bg-teal-700 hover:bg-teal-800 text-white"
                onClick={() => setWarningModalOpen(false)}
              >
                Ir para Configurações Fiscais
              </Button>
            </Link>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de Reversão de Status (FRENTE 1) */}
      <Dialog open={revertModalOpen} onOpenChange={setRevertModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-slate-900">
              <RotateCcw className="h-5 w-5 text-amber-600" />
              Reverter Status da Fatura {selectedInvoiceForRevert?.numero}
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Permite reverter ou alterar o status do lançamento financeiro (ex.: de Pago para
              Aberto/Rascunho ou Emitida), mantendo registro histórico da operação.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2 text-xs">
            <div className="p-2.5 bg-slate-50 rounded border border-slate-200 space-y-1">
              <div className="flex justify-between">
                <span className="text-slate-500">Cliente:</span>
                <span className="font-semibold text-slate-800">
                  {selectedInvoiceForRevert?.expand?.cliente?.nome_razao || '-'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Valor:</span>
                <span className="font-bold text-slate-900 font-mono">
                  {formatCurrency(selectedInvoiceForRevert?.valor)}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-slate-500">Status Atual:</span>
                <span>{getStatusBadge(selectedInvoiceForRevert?.status)}</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700">Novo Status Desejado *</label>
              <select
                className="w-full h-9 rounded-md border border-slate-300 bg-white px-3 text-xs"
                value={targetStatus}
                onChange={(e) => setTargetStatus(e.target.value)}
              >
                <option value="Rascunho">Rascunho (Aberto / Não Faturado)</option>
                <option value="Emitida">Emitida (Aguardando Pagamento)</option>
                <option value="Paga">Paga (Liquidada)</option>
                <option value="Vencida">Vencida (Inadimplente)</option>
                <option value="Cancelada">Cancelada</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700">
                Motivo da Reversão / Justificativa
              </label>
              <Input
                placeholder="Ex: Pagamento estornado pelo banco, erro de baixa etc."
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
              Histórico de Status — {selectedInvoiceForHistory?.numero}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-2 py-2 max-h-80 overflow-y-auto">
            {Array.isArray(selectedInvoiceForHistory?.historico_status) &&
            selectedInvoiceForHistory.historico_status.length > 0 ? (
              <div className="divide-y divide-slate-100 text-xs">
                {selectedInvoiceForHistory.historico_status.map((log, idx) => (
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
                Nenhum histórico de alterações registrado para este lançamento.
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
          <p className="text-xs text-slate-500">
            Deseja excluir esta fatura e seus itens fiscais vinculados?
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
