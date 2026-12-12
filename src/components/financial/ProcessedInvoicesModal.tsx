import { useState, useEffect, useCallback } from 'react'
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
  PlusCircle,
  Calendar,
  AlertCircle,
  Loader2,
  Search,
  Building2,
  CheckCircle2,
  XCircle,
  Ban,
  PencilLine,
} from 'lucide-react'
import { accountingService } from '@/services/accountingService'
import {
  carregarNotasDaCompetencia,
  situacaoDaNota,
  type NotaContabilRow,
} from '@/services/notasFiscaisContabilidadeService'
import type { AccountingInvoiceModel } from '@/types/erp'

interface ProcessedInvoicesModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  competencia: string // YYYY-MM
  labelMes: string // Ex: Outubro/2026
  existingManualEntries?: AccountingInvoiceModel[]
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

/**
 * Modal "Notas do Mês" da pasta mensal da Contabilidade.
 *
 * FONTE DIRETA (decisão do usuário): as notas fiscais vêm ao vivo da coleção
 * `invoices` (notasFiscaisContabilidadeService) — sem camada derivada e sem
 * cache: a leitura é refeita A CADA ABERTURA do modal, então emissões e
 * cancelamentos novos aparecem sem passos extras.
 *
 * LISTA ÚNICA (v0.0.1016): notas "Autorizadas" + lançamentos "Manuais" juntas
 * em UMA sequência numérica crescente pelo nº da nota (parseInt) — todas somam
 * ao Total do Mês; manuais destacados em ÂMBAR (badge "Manual"). Canceladas
 * ficam na seção própria riscada, NÃO somam; ONR idem; rejeitadas não aparecem
 * (o serviço v0.0.1014/1015 já as corta).
 */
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
  const [deletingInvoice, setDeletingInvoice] = useState<
    ((NotaContabilRow | AccountingInvoiceModel) & { origem: 'sistema' | 'manual' }) | null
  >(null)
  const [isDeleteConfirmOpen, setIsDeleteConfirmOpen] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [notas, setNotas] = useState<
    ReturnType<typeof carregarNotasDaCompetencia> extends Promise<infer R> ? R : never
  >({
    competencia: '',
    servicosVivas: [],
    produtosVivas: [],
    canceladas: [],
    operacaoNaoRealizada: [],
    manuais: [],
    totalServicos: 0,
    totalProdutos: 0,
    totalGeral: 0,
  })
  const [manuais, setManuais] = useState<AccountingInvoiceModel[]>([])
  const [filtroTipo, setFiltroTipo] = useState<'todos' | 'produto' | 'servico'>('todos')
  const [buscaTexto, setBuscaTexto] = useState('')

  const carregar = useCallback(async () => {
    if (!competencia) return
    setLoading(true)
    try {
      const [pasta, manuaisDoMes] = await Promise.all([
        carregarNotasDaCompetencia(competencia),
        // Lançamentos manuais continuam na fonte que sempre estiveram — MESMO
        // critério do serviço da pasta (não-sistema: manual, drive_import e os
        // antigos com origem vazia; cancelado não entra).
        accountingService
          .listAll({ competencia, tipo: undefined })
          .then((lista) => lista.filter((l) => !isLancamentoSistemaLocal(l))),
      ])
      setNotas(pasta)
      setManuais(manuaisDoMes)
    } catch (err) {
      console.error('Erro ao listar notas processadas do mês:', err)
      setNotas({
        competencia,
        servicosVivas: [],
        produtosVivas: [],
        canceladas: [],
        operacaoNaoRealizada: [],
        manuais: [],
        totalServicos: 0,
        totalProdutos: 0,
        totalGeral: 0,
      })
      setManuais([])
    } finally {
      setLoading(false)
    }
  }, [competencia])

  // Leitura VIVA a cada abertura (e a cada troca de competência).
  useEffect(() => {
    if (!open || !competencia) return
    carregar()
  }, [open, competencia, carregar])

  // Lançamento manual de verdade = TUDO que NÃO é lançamento automático de
  // emissão (mesmo critério de isLancamentoSistema do serviço da pasta).
  const isLancamentoSistemaLocal = (l: { origem_lancamento?: string }): boolean =>
    (l.origem_lancamento || 'manual') === 'sistema'

  // Exclui um lançamento manual da Contabilidade (nunca notas do sistema).
  const handleDeleteManual = async () => {
    if (!deletingInvoice || deletingInvoice.origem !== 'manual') return
    setDeleting(true)
    try {
      await accountingService.delete(deletingInvoice.id)
      toast({
        title: 'Lançamento excluído',
        description: `Nota nº ${String(deletingInvoice.numero_nota || '').replace('NF ', '')} foi removida da base contábil.`,
      })
      setIsDeleteConfirmOpen(false)
      setDeletingInvoice(null)
      // Reconsulta AO VIVO a competência para atualizar a lista do modal.
      await carregar()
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

  const combinaBusca = (texto: string): boolean => {
    if (!buscaTexto.trim()) return true
    const term = buscaTexto.toLowerCase().trim()
    return texto.toLowerCase().includes(term)
  }

  const combinaFiltroTipo = (tipo: 'produto' | 'servico'): boolean =>
    filtroTipo === 'todos' || filtroTipo === tipo

  // LISTA ÚNICA que compõe o faturamento: autorizadas + manuais numa só
  // sequência numérica (a fonte já vem ordenada; o filtro reordena ao juntar).
  const listaUnica = [
    ...notas.servicosVivas,
    ...notas.produtosVivas,
    ...manuais.map<NotaContabilRow>((m) => ({
      id: `man-${m.id}`,
      numero_nota: String(m.numero_nota || 'S/N'),
      valor_total: Number(m.valor_total || 0),
      cliente: m.cliente || 'Cliente não informado',
      data_emissao: String(m.data_emissao || '').slice(0, 10),
      tipo: m.tipo === 'produto' ? 'produto' : 'servico',
      cancelada: false,
      motivo: '',
      numero_fatura: '',
      substitutiva: false,
      origem: 'manual',
    })),
  ]
    .filter(
      (n) =>
        combinaFiltroTipo(n.tipo) &&
        combinaBusca(`${n.cliente} ${n.numero_nota} ${n.numero_fatura}`),
    )
    .sort((a, b) => {
      const na = parseInt(a.numero_nota, 10)
      const nb = parseInt(b.numero_nota, 10)
      if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb
      return a.numero_nota.localeCompare(b.numero_nota, 'pt-BR', { numeric: true })
    })

  const canceladas = notas.canceladas.filter(
    (n) =>
      (filtroTipo === 'todos' || filtroTipo === n.tipo) &&
      combinaBusca(`${n.cliente} ${n.numero_nota} ${n.numero_fatura} ${n.motivo}`),
  )
  const operacaoNaoRealizada = (notas.operacaoNaoRealizada ?? []).filter(
    (n) =>
      (filtroTipo === 'todos' || filtroTipo === n.tipo) &&
      combinaBusca(`${n.cliente} ${n.numero_nota} ${n.numero_fatura} ${n.motivo}`),
  )

  // TOTAIS DO MÊS: a fonte já devolve totalServicos/totalProdutos/totalGeral
  // = autorizadas + manuais (lista única v0.0.1014/1015). Aqui só somamos a
  // contagem da lista única para os rótulos.
  const totalManuais = manuais.reduce((acc, m) => acc + (Number(m.valor_total) || 0), 0)
  const manuaisNaLista = listaUnica.filter((n) => situacaoDaNota(n) === 'manual').length
  const totalGeral = notas.totalGeral
  const totalServicos = notas.totalServicos
  const totalProdutos = notas.totalProdutos

  const handleLancarNoResumo = (n: NotaContabilRow) => {
    if (!onRequestCreateManualFromProcessed) return
    const obsRef = `Importado da consulta do sistema (${n.numero_nota}${
      n.numero_fatura ? ` - ref: ${n.numero_fatura}` : ''
    })`
    onRequestCreateManualFromProcessed({
      tipo: n.tipo,
      numeroNota: n.numero_nota,
      cliente: n.cliente,
      valor: n.valor_total,
      dataEmissao: n.data_emissao || `${competencia}-01`,
      observacao: obsRef,
    })
  }

  const renderStatusBadgeOnr = (n: NotaContabilRow) => (
    <Badge
      variant="outline"
      className="bg-orange-50 text-orange-700 border-orange-200 text-[11px] gap-1 font-semibold"
    >
      <Ban className="h-3 w-3 text-orange-500" />
      Operação Não Realizada
    </Badge>
  )

  const renderStatusBadge = (n: NotaContabilRow) => {
    // Indicação ÂMBAR nas manuais da lista única
    if (situacaoDaNota(n) === 'manual') {
      return (
        <Badge
          variant="outline"
          className="bg-amber-100 text-amber-800 border-amber-300 text-[11px] gap-1 font-semibold"
        >
          <PencilLine className="h-3 w-3 text-amber-600" />
          Manual
        </Badge>
      )
    }
    if (n.cancelada) {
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
    return (
      <Badge className="bg-emerald-100 text-emerald-800 border-emerald-200 text-[11px] gap-1 font-semibold">
        <CheckCircle2 className="h-3 w-3 text-emerald-600" />
        Emitida
      </Badge>
    )
  }

  const totalFiltrado = listaUnica.length + canceladas.length + operacaoNaoRealizada.length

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
                    Notas do Mês
                  </DialogTitle>
                  <DialogDescription className="text-xs text-slate-500 mt-0.5">
                    Competência:{' '}
                    <strong className="text-slate-800 font-semibold">{labelMes}</strong> (
                    {competencia}) — leitura direta das notas fiscais emitidas, atualizada ao vivo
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

        {/* RESUMO RÁPIDO DO MÊS — lista única (autorizadas + manuais somam);
            canceladas NÃO somam */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 my-2">
          <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3">
            <span className="text-[11px] uppercase font-semibold text-slate-500">Total do Mês</span>
            <div className="text-lg sm:text-xl font-bold text-slate-900 mt-0.5">
              {accountingService.formatBRL(totalGeral)}
            </div>
            <span className="text-[10px] text-slate-500">
              {listaUnica.length} nota(s) que somam
              {manuaisNaLista > 0 && ` · ${manuaisNaLista} manual(is) inclusa(s)`}
              {canceladas.length > 0 && ` · ${canceladas.length} cancelada(s) fora do total`}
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
              {listaUnica.filter((n) => n.tipo === 'servico').length} nota(s)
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
              {listaUnica.filter((n) => n.tipo === 'produto').length} nota(s)
            </span>
          </div>
        </div>

        {manuais.length > 0 && (
          <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            {manuais.length} lançamento(s) manual(is) deste mês somam{' '}
            <strong>{accountingService.formatBRL(totalManuais)}</strong> no faturamento (já incluído
            no Total do Mês acima e no Card 2 da pasta) — destacados em âmbar na lista única abaixo.
          </div>
        )}

        {/* FILTROS E BUSCA */}
        <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center justify-between pt-1">
          <div className="relative flex-1">
            <Search className="h-4 w-4 absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              placeholder="Buscar por cliente, número ou motivo..."
              value={buscaTexto}
              onChange={(e) => setBuscaTexto(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
              aria-label="Buscar notas por cliente, número ou motivo"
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
              Todas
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
              Serviços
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
              Produtos
            </button>
          </div>
        </div>

        {/* LISTAGEM OU ESTADO VAZIO */}
        <div className="mt-3">
          {loading ? (
            <div className="py-12 flex flex-col items-center justify-center text-slate-500 gap-2">
              <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
              <span className="text-xs">Consultando notas fiscais do mês...</span>
            </div>
          ) : totalFiltrado === 0 ? (
            <div className="py-12 px-4 rounded-xl border border-dashed border-slate-200 bg-slate-50/50 flex flex-col items-center justify-center text-center">
              <div className="p-3 bg-slate-100 rounded-full text-slate-400 mb-2">
                <FileText className="h-6 w-6" />
              </div>
              <h4 className="font-semibold text-slate-800 text-sm">
                Nenhuma nota fiscal neste mês
              </h4>
              <p className="text-xs text-slate-500 mt-1 max-w-md">
                Não constam notas fiscais emitidas nem lançamentos manuais registrados para a
                competência <strong className="text-slate-700">{labelMes}</strong>.
              </p>
            </div>
          ) : (
            <div className="space-y-5">
              {/* LISTA ÚNICA: AUTORIZADAS + MANUAIS (todas SOMAM ao total) */}
              {listaUnica.length > 0 && (
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wide text-slate-700 mb-2 flex items-center gap-1.5">
                    <FileText className="h-3.5 w-3.5" /> Notas do Faturamento — {listaUnica.length}{' '}
                    (autorizadas + manuais, todas somam)
                  </h4>
                  <div className="space-y-2">
                    {listaUnica.map((n) =>
                      situacaoDaNota(n) === 'manual' ? (
                        <LinhaManual
                          key={n.id}
                          nota={n}
                          podeExcluir={canDelete}
                          excluindo={deleting}
                          onExcluir={() => {
                            const original = manuais.find((m) => `man-${m.id}` === n.id)
                            if (original) {
                              setDeletingInvoice({ ...original, origem: 'manual' })
                              setIsDeleteConfirmOpen(true)
                            }
                          }}
                        />
                      ) : (
                        <LinhaNota
                          key={n.id}
                          nota={n}
                          onLancarNoResumo={handleLancarNoResumo}
                          statusBadge={renderStatusBadge(n)}
                        />
                      ),
                    )}
                  </div>
                </div>
              )}

              {/* SEÇÃO PRÓPRIA: OPERAÇÃO NÃO REALIZADA (MEDCOF ONR) — riscadas, NÃO somam */}
              {operacaoNaoRealizada.length > 0 && (
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wide text-orange-700 mb-2 flex items-center gap-1.5">
                    <Ban className="h-3.5 w-3.5" /> Operação Não Realizada (
                    {operacaoNaoRealizada.length}) — fora dos totais
                  </h4>
                  <div className="space-y-2">
                    {operacaoNaoRealizada.map((n) => (
                      <LinhaNota
                        key={n.id}
                        nota={n}
                        onLancarNoResumo={undefined}
                        statusBadge={renderStatusBadgeOnr(n)}
                        riscada
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* SEÇÃO PRÓPRIA: CANCELADAS — riscadas, NÃO somam ao total */}
              {canceladas.length > 0 && (
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-wide text-red-700 mb-2 flex items-center gap-1.5">
                    <Ban className="h-3.5 w-3.5" /> Notas Canceladas ({canceladas.length}) — fora
                    dos totais
                  </h4>
                  <div className="space-y-2">
                    {canceladas.map((n) => (
                      <LinhaNota
                        key={n.id}
                        nota={n}
                        onLancarNoResumo={undefined}
                        statusBadge={renderStatusBadge(n)}
                        riscada
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* RODAPÉ INFORMATIVO */}
        <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500">
          <div className="flex items-center gap-1.5">
            <AlertCircle className="h-3.5 w-3.5 text-slate-400 shrink-0" />
            <span>
              Leitura direta das notas fiscais (sempre atualizada ao vivo) — nada é alterado nelas.
              Itens <em>Manual</em> (âmbar) podem ser excluídos pelo botão "Excluir".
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

      {/* MODAL: CONFIRMAÇÃO DE EXCLUSÃO DE LANÇAMENTO MANUAL */}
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
              <strong>{String(deletingInvoice?.numero_nota || '').replace('NF ', '')}</strong> no
              valor de{' '}
              <strong>
                {deletingInvoice
                  ? accountingService.formatBRL(Number(deletingInvoice.valor_total) || 0)
                  : ''}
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

function LinhaNota({
  nota,
  onLancarNoResumo,
  statusBadge,
  riscada = false,
}: {
  nota: NotaContabilRow
  onLancarNoResumo?: ((n: NotaContabilRow) => void) | undefined
  statusBadge: React.ReactNode
  riscada?: boolean
}) {
  return (
    <div
      className={`p-3.5 bg-white border rounded-xl transition-all shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-3 ${
        riscada ? 'border-red-200 bg-red-50/40' : 'border-slate-200/90 hover:border-slate-300'
      }`}
    >
      <div className="space-y-1.5 flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`font-bold text-sm tracking-tight ${
              riscada ? 'text-red-700 line-through decoration-red-400' : 'text-slate-900'
            }`}
          >
            {nota.numero_nota}
          </span>
          {statusBadge}
          {nota.substitutiva && (
            <Badge
              variant="outline"
              className="border-violet-300 bg-violet-50 text-violet-700 text-[10px] font-semibold"
            >
              Substitutiva
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-1.5 text-xs text-slate-700 font-medium truncate">
          <Building2 className="h-3.5 w-3.5 text-slate-400 shrink-0" />
          <span className="truncate">{nota.cliente}</span>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
          {nota.data_emissao && (
            <span className="flex items-center gap-1">
              <Calendar className="h-3 w-3 text-slate-400" />
              Emissão: {nota.data_emissao.split('-').reverse().join('/')}
            </span>
          )}
          {nota.numero_fatura && (
            <span title={`Fatura comercial: ${nota.numero_fatura}`}>Ref: {nota.numero_fatura}</span>
          )}
          {riscada && nota.motivo && (
            <span className="text-red-600 italic" title={nota.motivo}>
              Motivo: {nota.motivo}
            </span>
          )}
        </div>
      </div>
      <div className="flex flex-row md:flex-col items-center md:items-end justify-between md:justify-center gap-2 pt-2 md:pt-0 border-t md:border-t-0 border-slate-100 shrink-0">
        <div className="text-left md:text-right">
          <span className="text-[10px] text-slate-400 block uppercase font-medium">
            Valor da Nota
          </span>
          <span
            className={`text-base sm:text-lg font-bold ${
              riscada ? 'text-red-700 line-through decoration-red-400' : 'text-slate-900'
            }`}
          >
            {accountingService.formatBRL(nota.valor_total)}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          {!riscada && onLancarNoResumo && (
            <Button
              type="button"
              size="sm"
              variant="default"
              onClick={() => onLancarNoResumo(nota)}
              className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-medium shadow-2xs"
              title="Pré-preenche um lançamento no resumo da contabilidade a partir desta nota emitida"
            >
              <PlusCircle className="h-3.5 w-3.5 mr-1" />
              Lançar no Resumo
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}

/** Linha de lançamento MANUAL na lista única — destaque âmbar (v0.0.1016). */
function LinhaManual({
  nota,
  podeExcluir,
  excluindo,
  onExcluir,
}: {
  nota: NotaContabilRow
  podeExcluir: boolean
  excluindo: boolean
  onExcluir: () => void
}) {
  const numeroExib = nota.numero_nota !== 'S/N' ? `NF ${nota.numero_nota}` : 'S/N'
  return (
    <div className="p-3.5 bg-amber-50/40 border border-amber-200/70 hover:border-amber-300 rounded-xl transition-all shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-3">
      <div className="space-y-1.5 flex-1 min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-bold text-sm text-slate-900 tracking-tight">{numeroExib}</span>
          <Badge
            variant="outline"
            className="bg-amber-100 text-amber-800 border-amber-300 text-[11px] gap-1 font-semibold"
          >
            <PencilLine className="h-3 w-3 text-amber-600" />
            Manual
          </Badge>
          <Badge
            variant="outline"
            className={
              nota.tipo === 'servico'
                ? 'border-blue-300 bg-blue-50 text-blue-700 text-[11px] font-semibold'
                : 'border-emerald-300 bg-emerald-50 text-emerald-700 text-[11px] font-semibold'
            }
          >
            {nota.tipo === 'servico' ? (
              <Wrench className="h-3 w-3 mr-1" />
            ) : (
              <Package className="h-3 w-3 mr-1" />
            )}
            {nota.tipo === 'servico' ? 'NFS-e Serviços' : 'NF-e Materiais'}
          </Badge>
        </div>
        <div className="flex items-center gap-1.5 text-xs text-slate-700 font-medium truncate">
          <Building2 className="h-3.5 w-3.5 text-slate-400 shrink-0" />
          <span className="truncate">{nota.cliente}</span>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
          {nota.data_emissao && (
            <span className="flex items-center gap-1">
              <Calendar className="h-3 w-3 text-slate-400" />
              Emissão: {nota.data_emissao.split('-').reverse().join('/')}
            </span>
          )}
        </div>
      </div>
      <div className="flex flex-row md:flex-col items-center md:items-end justify-between md:justify-center gap-2 pt-2 md:pt-0 border-t md:border-t-0 border-slate-100 shrink-0">
        <div className="text-left md:text-right">
          <span className="text-[10px] text-slate-400 block uppercase font-medium">
            Valor da Nota
          </span>
          <span className="text-base sm:text-lg font-bold text-slate-900">
            {accountingService.formatBRL(nota.valor_total)}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          {podeExcluir && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={onExcluir}
              disabled={excluindo}
              className="h-8 text-xs text-rose-600 hover:text-rose-700 hover:bg-rose-50 px-2"
              title="Excluir este lançamento manual da Contabilidade"
            >
              <Trash2 className="h-3.5 w-3.5 mr-1" />
              Excluir
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
