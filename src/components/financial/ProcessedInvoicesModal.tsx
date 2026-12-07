import { useState, useEffect } from 'react'
import { Trash2 } from 'lucide-react'
import { useToast } from '@/hooks/use-toast'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import {
  FileCheck2,
  FileText,
  Package,
  Wrench,
  ExternalLink,
  PlusCircle,
  Calendar,
  AlertCircle,
  Loader2,
  Search,
  Building2,
  CheckCircle2,
  XCircle,
  Clock,
} from 'lucide-react'
import { accountingService, type ProcessedInvoiceItem } from '@/services/accountingService'
import type { AccountingInvoiceModel } from '@/types/erp'

interface ProcessedInvoicesModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  competencia: string // YYYY-MM
  labelMes: string // Ex: Outubro/2026
  existingManualEntries?: AccountingInvoiceModel[]
  onLancamentoCriado?: () => void
  onRequestCreateManualFromProcessed?: (item: {
    tipo: 'produto' | 'servico'
    numeroNota: string
    cliente: string
    valor: number
    dataEmissao: string
    observacao: string
  }) => void
  canDelete?: boolean
  onManualDeleted?: () => void
}

export function ProcessedInvoicesModal({
  open,
  onOpenChange,
  competencia,
  labelMes,
  existingManualEntries = [],
  onRequestCreateManualFromProcessed,
  canDelete = true,
  onManualDeleted,
}: ProcessedInvoicesModalProps) {
  const [loading, setLoading] = useState(false)
  const { toast } = useToast()
  const [deletingInvoice, setDeletingInvoice] = useState<ProcessedInvoiceItem | null>(null)
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [invoices, setInvoices] = useState<ProcessedInvoiceItem[]>([])
  const [filtroTipo, setFiltroTipo] = useState<'todos' | 'produto' | 'servico'>('todos')
  const [buscaTexto, setBuscaTexto] = useState('')

  useEffect(() => {
    if (!open || !competencia) return

    let isMounted = true
    setLoading(true)

    accountingService
      .listProcessedInvoicesForMonth(competencia)
      .then((data) => {
        if (isMounted) {
          setInvoices(data)
        }
      })
      .catch((err) => {
        console.error('Erro ao listar notas processadas do mês:', err)
        if (isMounted) setInvoices([])
      })
      .finally(() => {
        if (isMounted) setLoading(false)
      })

    return () => {
      isMounted = false
    }
  }, [open, competencia])

  // Identifica se uma nota processada já tem lançamento manual equivalente
  // (mesmo número ou mesma fatura mencionada nas observações/número)
  const hasManualMatch = (inv: ProcessedInvoiceItem): boolean => {
    // Se a nota já é de origem manual, ela já é o próprio lançamento manual
    if (inv.origem === 'manual') return true

    const numLimpo = inv.numero.trim().toLowerCase()
    const numProvLimpo = (inv.numeroProvedor || '').trim().toLowerCase()
    const numOficialLimpo = (inv.numeroOficial || '').trim().toLowerCase()
    const numRpsLimpo = (inv.numeroRps || '').trim().toLowerCase()

    return existingManualEntries.some((manual) => {
      const mNum = (manual.numero_nota || '').trim().toLowerCase()
      const mObs = (manual.observacao || '').trim().toLowerCase()
      if (!mNum && !mObs) return false

      if (numLimpo && (mNum.includes(numLimpo) || mObs.includes(numLimpo))) return true
      if (numProvLimpo && (mNum.includes(numProvLimpo) || mObs.includes(numProvLimpo))) return true
      if (numOficialLimpo && (mNum.includes(numOficialLimpo) || mObs.includes(numOficialLimpo)))
        return true
      if (numRpsLimpo && (mNum.includes(numRpsLimpo) || mObs.includes(numRpsLimpo))) return true
      return false
    })
  }

  const filteredInvoices = invoices.filter((inv) => {
    if (filtroTipo !== 'todos' && inv.tipo !== filtroTipo) return false
    if (!buscaTexto.trim()) return true
    const term = buscaTexto.toLowerCase().trim()
    const matchCliente = inv.clienteNome.toLowerCase().includes(term)
    const matchNumero = inv.numero.toLowerCase().includes(term)
    const matchOficial = (inv.numeroOficial || '').toLowerCase().includes(term)
    const matchProvedor = (inv.numeroProvedor || '').toLowerCase().includes(term)
    const matchRps = (inv.numeroRps || '').toLowerCase().includes(term)
    const matchObs = (inv.observacoes || '').toLowerCase().includes(term)
    return matchCliente || matchNumero || matchOficial || matchProvedor || matchRps || matchObs
  })

  const totalGeral = filteredInvoices.reduce((acc, i) => acc + i.valor, 0)
  const totalProdutos = filteredInvoices
    .filter((i) => i.tipo === 'produto')
    .reduce((acc, i) => acc + i.valor, 0)
  const totalServicos = filteredInvoices
    .filter((i) => i.tipo === 'servico')
    .reduce((acc, i) => acc + i.valor, 0)

  const handleLancarNoResumo = (inv: ProcessedInvoiceItem) => {
    if (!onRequestCreateManualFromProcessed) return

    // Monta número representativo (oficial/RPS ou o número REC)
    const numRef = inv.numeroOficial || inv.numeroRps || inv.numeroProvedor || inv.numero
    const obsRef = `Importado da consulta do sistema (${inv.numero}${
      inv.numeroProvedor ? ` - ref: ${inv.numeroProvedor}` : ''
    }${inv.provedor ? ` - ${inv.provedor}` : ''})`

    onRequestCreateManualFromProcessed({
      tipo: inv.tipo,
      numeroNota: numRef,
      cliente: inv.clienteNome,
      valor: inv.valor,
      dataEmissao: inv.dataEmissao || `${competencia}-01`,
      observacao: obsRef,
    })
  }

  // Exclui um lançamento manual da Contabilidade (nunca notas do sistema)
  const handleDeleteManual = async () => {
    if (!deletingInvoice || deletingInvoice.origem !== 'manual') return
    setDeleting(true)
    try {
      await accountingService.delete(deletingInvoice.id)
      toast({
        title: 'Lançamento excluído',
        description: `Nota nº ${deletingInvoice.numero.replace('NF ', '')} foi removida da base contábil.`,
      })
      setIsDeleteConfirmOpen(false)
      setDeletingInvoice(null)
      // Reconsulta a competência para atualizar a lista do modal
      const data = await accountingService.listProcessedInvoicesForMonth(competencia)
      setInvoices(data)
      // Notifica a página para recalcular resumo mês a mês e RBT12 sem recarregar
      onManualDeleted?.()
    } catch (err: any) {
      console.error('Erro ao excluir lançamento manual:', err)
      toast({
        title: 'Erro ao excluir',
        description: err?.message || 'Não foi possível excluir o lançamento contábil.',
        variant: 'destructive',
      })
    } finally {
      setDeleting(false)
    }
  }

  const renderOrigemBadge = (origem: 'sistema' | 'manual') => {
    if (origem === 'sistema') {
      return (
        <Badge className="bg-purple-100 text-purple-800 border-purple-200 text-[10px] sm:text-[11px] gap-1 font-semibold">
          <FileCheck2 className="h-3 w-3 text-purple-600" />
          Emitida pelo sistema
        </Badge>
      )
    }
    return (
      <Badge className="bg-amber-100 text-amber-800 border-amber-300 text-[10px] sm:text-[11px] gap-1 font-semibold">
        <FileText className="h-3 w-3 text-amber-700" />
        Lançamento manual
      </Badge>
    )
  }

  const renderStatusBadge = (status: string, origem: 'sistema' | 'manual') => {
    if (origem === 'manual') {
      return (
        <Badge
          variant="outline"
          className="bg-slate-50 text-slate-700 border-slate-300 text-[11px] gap-1 font-medium"
        >
          <CheckCircle2 className="h-3 w-3 text-slate-500" />
          Lançamento manual
        </Badge>
      )
    }

    const s = (status || '').toLowerCase()
    if (s === 'emitida' || s === 'autorizada' || s === 'autorizado') {
      return (
        <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200 text-[11px] gap-1 font-semibold">
          <CheckCircle2 className="h-3 w-3 text-emerald-600" />
          Emitida
        </Badge>
      )
    }
    if (s === 'cancelada' || s === 'cancelado') {
      return (
        <Badge
          variant="outline"
          className="bg-red-50 text-red-700 border-red-200 text-[11px] gap-1 font-semibold"
        >
          <XCircle className="h-3 w-3 text-red-500" />
          Cancelada
        </Badge>
      )
    }
    if (s === 'paga' || s === 'pago') {
      return (
        <Badge className="bg-blue-100 text-blue-800 border-blue-200 text-[11px] gap-1 font-semibold">
          <CheckCircle2 className="h-3 w-3 text-blue-600" />
          Paga
        </Badge>
      )
    }
    return (
      <Badge variant="outline" className="text-slate-600 text-[11px] gap-1">
        <Clock className="h-3 w-3 text-slate-400" />
        {status || 'Pendente'}
      </Badge>
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto p-4 sm:p-6 bg-white rounded-2xl">
        <DialogHeader className="pb-3 border-b border-slate-100">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <div className="p-2 bg-emerald-50 text-emerald-700 rounded-xl">
                  <FileCheck2 className="h-5 w-5" />
                </div>
                <div>
                  <DialogTitle className="text-lg sm:text-xl font-bold text-slate-900">
                    Notas Processadas e Lançamentos
                  </DialogTitle>
                  <DialogDescription className="text-xs text-slate-500 mt-0.5">
                    Competência:{' '}
                    <strong className="text-slate-800 font-semibold">{labelMes}</strong> (
                    {competencia}) — Notas emitidas pelo sistema e lançamentos manuais do mês
                  </DialogDescription>
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2 self-start sm:self-auto">
              <span className="text-[11px] px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 font-medium">
                Somente Leitura
              </span>
            </div>
          </div>
        </DialogHeader>

        {/* RESUMO RÁPIDO DO MÊS */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 my-2">
          <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3">
            <span className="text-[11px] uppercase font-semibold text-slate-500">
              Total Emitido
            </span>
            <div className="text-lg sm:text-xl font-bold text-slate-900 mt-0.5">
              {accountingService.formatBRL(totalGeral)}
            </div>
            <span className="text-[10px] text-slate-500">
              {filteredInvoices.length} nota(s) encontrada(s)
            </span>
          </div>

          <div className="bg-blue-50/60 border border-blue-200/70 rounded-xl p-3">
            <span className="text-[11px] uppercase font-semibold text-blue-700 flex items-center gap-1">
              <Wrench className="h-3 w-3" /> Serviços (NFS-e)
            </span>
            <div className="text-lg sm:text-xl font-bold text-blue-900 mt-0.5">
              {accountingService.formatBRL(totalServicos)}
            </div>
            <span className="text-[10px] text-blue-600/80">
              {filteredInvoices.filter((i) => i.tipo === 'servico').length} nota(s)
            </span>
          </div>

          <div className="bg-emerald-50/60 border border-emerald-200/70 rounded-xl p-3">
            <span className="text-[11px] uppercase font-semibold text-emerald-700 flex items-center gap-1">
              <Package className="h-3 w-3" /> Materiais (NF-e)
            </span>
            <div className="text-lg sm:text-xl font-bold text-emerald-900 mt-0.5">
              {accountingService.formatBRL(totalProdutos)}
            </div>
            <span className="text-[10px] text-emerald-600/80">
              {filteredInvoices.filter((i) => i.tipo === 'produto').length} nota(s)
            </span>
          </div>
        </div>

        {/* FILTROS E BUSCA */}
        <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center justify-between pt-1">
          <div className="relative flex-1">
            <Search className="h-4 w-4 absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              placeholder="Buscar por cliente, número ou ref..."
              value={buscaTexto}
              onChange={(e) => setBuscaTexto(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
            />
          </div>
          <div className="flex items-center gap-1 border border-slate-200 p-0.5 rounded-lg bg-slate-50 shrink-0">
            <button
              type="button"
              onClick={() => setFiltroTipo('todos')}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                filtroTipo === 'todos'
                  ? 'bg-white shadow-xs text-slate-900 font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Todas ({invoices.length})
            </button>
            <button
              type="button"
              onClick={() => setFiltroTipo('servico')}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                filtroTipo === 'servico'
                  ? 'bg-white shadow-xs text-blue-700 font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Serviços ({invoices.filter((i) => i.tipo === 'servico').length})
            </button>
            <button
              type="button"
              onClick={() => setFiltroTipo('produto')}
              className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                filtroTipo === 'produto'
                  ? 'bg-white shadow-xs text-emerald-700 font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Produtos ({invoices.filter((i) => i.tipo === 'produto').length})
            </button>
          </div>
        </div>

        {/* LISTAGEM OU ESTADO VAZIO */}
        <div className="mt-3">
          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center text-slate-500 gap-2">
              <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
              <span className="text-xs">Consultando notas processadas no faturamento...</span>
            </div>
          ) : invoices.length === 0 ? (
            <div className="py-12 px-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/50 flex flex-col items-center justify-center text-center">
              <div className="p-3 bg-slate-100 rounded-full text-slate-400 mb-2">
                <FileText className="h-6 w-6" />
              </div>
              <h4 className="font-semibold text-slate-800 text-sm">
                Nenhuma nota fiscal ou lançamento manual neste mês
              </h4>
              <p className="text-xs text-slate-500 mt-1 max-w-md">
                Não constam notas fiscais emitidas no sistema nem lançamentos manuais registrados
                para a competência <strong className="text-slate-700">{labelMes}</strong>.
              </p>
            </div>
          ) : filteredInvoices.length === 0 ? (
            <div className="py-8 px-4 rounded-xl border border-dashed border-slate-200 text-center text-xs text-slate-500">
              Nenhuma nota corresponde aos filtros selecionados.
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredInvoices.map((inv) => {
                const isManual = inv.origem === 'manual'
                const lancadaNoResumo = hasManualMatch(inv)
                const isServico = inv.tipo === 'servico'

                return (
                  <div
                    key={`${inv.origem}-${inv.id}`}
                    className="p-3.5 bg-white border border-slate-200/90 hover:border-slate-300 rounded-xl transition-all shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-3"
                  >
                    {/* ESQUERDA: IDENTIFICAÇÃO E CLIENTE */}
                    <div className="space-y-1.5 flex-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold text-sm text-slate-900 tracking-tight">
                          {inv.numero}
                        </span>

                        {inv.semNumeroNfse && (
                          <Badge
                            variant="outline"
                            className="border-amber-300 bg-amber-50 text-amber-800 text-[10px] font-semibold"
                          >
                            Sem número oficial da NFS-e
                          </Badge>
                        )}

                        {renderOrigemBadge(inv.origem)}

                        <Badge
                          variant="outline"
                          className={
                            isServico
                              ? 'border-blue-300 bg-blue-50 text-blue-700 text-[11px] font-semibold'
                              : 'border-emerald-300 bg-emerald-50 text-emerald-700 text-[11px] font-semibold'
                          }
                        >
                          {isServico ? (
                            <Wrench className="h-3 w-3 mr-1" />
                          ) : (
                            <Package className="h-3 w-3 mr-1" />
                          )}
                          {inv.tipoLabel}
                        </Badge>

                        {renderStatusBadge(inv.status, inv.origem)}

                        {!isManual && lancadaNoResumo && (
                          <Badge className="bg-amber-100 text-amber-900 border-amber-300 text-[10px] gap-1 font-medium">
                            <CheckCircle2 className="h-3 w-3 text-amber-700" />
                            Já consta no resumo manual
                          </Badge>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 text-xs text-slate-700 font-medium truncate">
                        <Building2 className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                        <span className="truncate">{inv.clienteNome}</span>
                        {inv.clienteCnpjCpf && (
                          <span className="text-slate-400 font-normal text-[11px]">
                            ({inv.clienteCnpjCpf})
                          </span>
                        )}
                      </div>

                      {/* DETALHES DE NÚMERO / PROVEDOR / DATA / OBS */}
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                        {inv.dataEmissao && (
                          <span className="flex items-center gap-1">
                            <Calendar className="h-3 w-3 text-slate-400" />
                            Emissão: {inv.dataEmissao.split('-').reverse().join('/')}
                          </span>
                        )}
                        {inv.numeroOficial && (
                          <span>
                            NF Oficial:{' '}
                            <strong className="text-slate-700 font-semibold">
                              {inv.numeroOficial}
                            </strong>
                          </span>
                        )}
                        {inv.numeroRps && (
                          <span>
                            RPS:{' '}
                            <strong className="text-slate-700 font-semibold">
                              {inv.numeroRps}
                            </strong>
                          </span>
                        )}
                        {inv.numeroProvedor && (
                          <span className="truncate max-w-[220px]" title={inv.numeroProvedor}>
                            Ref Provedor: {inv.numeroProvedor}
                          </span>
                        )}
                        {inv.provedor && inv.provedor !== 'manual' && (
                          <span className="uppercase text-[10px] font-semibold text-slate-400">
                            [{inv.provedor.replace('_', ' ')}]
                          </span>
                        )}
                        {inv.observacoes && (
                          <span
                            className="text-slate-500 truncate max-w-md italic"
                            title={inv.observacoes}
                          >
                            Obs: {inv.observacoes}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* DIREITA: VALOR E AÇÕES */}
                    <div className="flex flex-row md:flex-col items-center md:items-end justify-between md:justify-center gap-2 pt-2 md:pt-0 border-t md:border-t-0 border-slate-100 shrink-0">
                      <div className="text-left md:text-right">
                        <span className="text-[10px] text-slate-400 block uppercase font-medium">
                          Valor da Nota
                        </span>
                        <span className="text-base sm:text-lg font-bold text-slate-900">
                          {accountingService.formatBRL(inv.valor)}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {inv.urlProvedor && (
                          <a
                            href={inv.urlProvedor}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[11px] px-2 py-1 rounded-md text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-slate-200 transition-colors"
                            title="Abrir DANFE / Espelho da nota"
                          >
                            <ExternalLink className="h-3 w-3" />
                            <span className="hidden sm:inline">Ver DANFE</span>
                          </a>
                        )}

                        {/* Atalho 'Lançar no Resumo' é exibido apenas para notas originadas do sistema */}
                        {!isManual && onRequestCreateManualFromProcessed && (
                          <Button
                            type="button"
                            size="sm"
                            variant={lancadaNoResumo ? 'outline' : 'default'}
                            onClick={() => handleLancarNoResumo(inv)}
                            className={
                              lancadaNoResumo
                                ? 'h-8 text-xs border-slate-300 text-slate-700 hover:bg-slate-50'
                                : 'h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-medium shadow-2xs'
                            }
                            title={
                              lancadaNoResumo
                                ? 'Esta nota já parece ter sido lançada, mas você pode lançar novamente se desejar'
                                : 'Pré-preenche um lançamento no resumo da contabilidade a partir desta nota emitida'
                            }
                          >
                            <PlusCircle className="h-3.5 w-3.5 mr-1" />
                            {lancadaNoResumo ? 'Lançar Novamente' : 'Lançar no Resumo'}
                          </Button>
                        )}

                        {isManual && canDelete && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setDeletingInvoice(inv)
                              setIsDeleteConfirmOpen(true)
                            }}
                            disabled={deleting}
                            className="h-8 text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50 px-2"
                            title="Excluir este lançamento manual da Contabilidade"
                          >
                            <Trash2 className="h-3.5 w-3.5 mr-1" />
                            Excluir
                          </Button>
                        )}

                        {isManual && !canDelete && (
                          <span className="text-[11px] font-medium text-slate-400 italic px-2 py-1">
                            Já no resumo
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* RODAPÉ INFORMATIVO */}
        <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
          <div className="flex items-center gap-1.5">
            <AlertCircle className="h-3.5 w-3.5 text-slate-400 shrink-0" />
            <span>
              Notas emitidas pelo sistema são somente leitura — nada é alterado nelas. Itens{' '}
              <em>Lançamento manual</em> podem ser excluídos individualmente pelo botão "Excluir".
            </span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="text-xs h-8 text-slate-600"
          >
            Fechar
          </Button>
        </div>
      </DialogContent>

      {/* MODAL: CONFIRMAÇÃO DE EXCLUSÃO DE LANÇAMENTO MANUAL (mesmo padrão da listagem da Contabilidade) */}
      <Dialog
        open={isDeleteConfirmOpen}
        onOpenChange={(next) => {
          if (!deleting) setIsDeleteConfirmOpen(next)
        }}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="text-rose-600 flex items-center gap-2">
              <Trash2 className="h-5 w-5" />
              Excluir Lançamento Contábil
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-600 pt-2">
              Tem certeza que deseja remover o lançamento manual da nota fiscal nº{' '}
              <strong>{deletingInvoice?.numero.replace('NF ', '')}</strong> (
              {deletingInvoice?.tipoLabel}) no valor de{' '}
              <strong>
                {deletingInvoice ? accountingService.formatBRL(deletingInvoice.valor) : ''}
              </strong>
              ?
              <br />
              <span className="text-rose-600 font-semibold mt-1 block">
                Esta ação atualizará imediatamente a somatória do período e a RBT12.
              </span>
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="pt-3 gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsDeleteConfirmOpen(false)}
              disabled={deleting}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={handleDeleteManual}
              disabled={deleting}
            >
              {deleting ? 'Excluindo...' : 'Confirmar Exclusão'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Dialog>
  )
}
