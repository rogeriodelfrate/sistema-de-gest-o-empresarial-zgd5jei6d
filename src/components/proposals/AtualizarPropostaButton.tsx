import { useState } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { useToast } from '@/hooks/use-toast'
import { formatCurrency } from '@/lib/formatters'
import { AlertTriangle, ArrowRight, CheckCircle2, RefreshCw, User } from 'lucide-react'
import {
  applyProposalPriceUpdate,
  computeProposalPriceDiff,
  PriceUpdateDiff,
} from '@/services/proposalPriceUpdateService'
import { ProposalModel } from '@/types/erp'

interface AtualizarPropostaButtonProps {
  proposal: ProposalModel
  /** Chamado após a aplicação bem-sucedida (com a nova versão e o novo total). */
  onApplied?: (result: { newVersion: string; newTotal: number; updatedItems: number }) => void
}

/**
 * Botão "Atualizar Proposta" (seção Gestão da Proposta da tela de detalhes).
 * Fluxo: prepara o diff pelo motor (sem gravar nada) → abre conferência →
 * Confirmar aplica pelo motor e sobe a versão; Cancelar não grava nada.
 */
export function AtualizarPropostaButton({ proposal, onApplied }: AtualizarPropostaButtonProps) {
  const { user } = useAuth()
  const { toast } = useToast()
  const [preparing, setPreparing] = useState(false)
  const [applying, setApplying] = useState(false)
  const [diff, setDiff] = useState<PriceUpdateDiff | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)

  const changedItems = (diff?.items || []).filter(
    (d) => !d.manual && Math.round(d.precoNovo * 100) !== Math.round(d.precoAntigo * 100),
  )

  const handlePrepare = async () => {
    if (preparing || applying) return
    setPreparing(true)
    try {
      const result = await computeProposalPriceDiff(proposal)
      if (result.changedCount === 0) {
        toast({
          title: 'Nenhuma alteração de valores',
          description:
            'A proposta já está atualizada com os preços atuais — nenhuma versão nova foi criada.',
        })
        return
      }
      setDiff(result)
      setDialogOpen(true)
    } catch (err: any) {
      console.error('Erro ao preparar atualização de preços:', err)
      toast({
        title: 'Erro ao verificar preços',
        description: err?.message || 'Não foi possível comparar os preços dos itens.',
        variant: 'destructive',
      })
    } finally {
      setPreparing(false)
    }
  }

  const handleCancel = () => {
    if (applying) return
    setDialogOpen(false)
    setDiff(null)
  }

  const handleConfirm = async () => {
    if (!diff || applying || preparing) return
    setApplying(true)
    try {
      const result = await applyProposalPriceUpdate({
        proposal,
        diff,
        userId: user?.id,
        userName: user?.name || user?.email,
      })
      toast({
        title: 'Proposta atualizada!',
        description: `${result.updatedItems} item(ns) com preço atualizado. Nova versão: v${result.newVersion} — a versão anterior foi arquivada.`,
      })
      setDialogOpen(false)
      setDiff(null)
      onApplied?.(result)
    } catch (err: any) {
      console.error('Erro ao aplicar atualização de preços:', err)
      toast({
        title: 'Erro ao atualizar a proposta',
        description: err?.message || 'Nada foi gravado. Tente novamente.',
        variant: 'destructive',
      })
    } finally {
      setApplying(false)
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        disabled={preparing || applying}
        onClick={handlePrepare}
        className="h-10 text-xs font-semibold gap-1.5 border-slate-300 text-slate-700 hover:bg-slate-50"
        title="Busca novamente os preços atuais dos itens vinculados a produtos e gera uma nova versão da proposta"
      >
        <RefreshCw className={`h-3.5 w-3.5 text-slate-500 ${preparing ? 'animate-spin' : ''}`} />
        <span>{preparing ? 'Verificando...' : 'Atualizar Proposta'}</span>
      </Button>

      {/* CONFERÊNCIA antes de gravar — conteúdo estático, Dialog Radix padrão do app */}
      <Dialog
        open={dialogOpen}
        onOpenChange={(op) => {
          if (!op) handleCancel()
        }}
      >
        <DialogContent className="max-w-lg w-full max-h-[92vh] overflow-y-auto p-4 sm:p-6">
          <DialogHeader className="space-y-1">
            <DialogTitle className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
              <RefreshCw className="h-5 w-5 text-teal-700 shrink-0" />
              <span>Conferência da Atualização</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Confira as diferenças antes de gravar. Nada é alterado até você confirmar.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 text-xs">
            {/* Aviso de itens manuais */}
            {diff && diff.manualCount > 0 && (
              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-amber-900">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
                <p className="leading-relaxed">
                  <strong>{diff.manualCount}</strong> item(ns) manual(is) sem produto vinculado
                  ficam de fora da atualização e mantêm o preço atual.
                </p>
              </div>
            )}

            {/* Diferenças item a item */}
            <div className="rounded-lg border border-slate-200 overflow-hidden">
              <div className="bg-slate-50 px-3 py-2 border-b border-slate-200 flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Itens com preço alterado
                </span>
                <span className="text-[11px] font-semibold text-slate-600">
                  {changedItems.length} item(ns)
                </span>
              </div>
              <ul className="divide-y divide-slate-100 max-h-56 overflow-y-auto">
                {changedItems.map((d) => (
                  <li key={d.itemId} className="px-3 py-2.5 space-y-1.5">
                    <div className="font-semibold text-slate-800 leading-snug break-words">
                      {d.nome_item || 'Item sem descrição'}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {[d.ambiente, d.sistema_nome].filter(Boolean).join(' · ')}
                      {' · '}
                      {d.quantidade} un.{' '}
                      {d.descontoPercentual > 0 ? `· desc. ${d.descontoPercentual}%` : ''}
                      {d.manual ? ' · manual (mantém preço)' : ''}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[11px]">
                      <span className="text-slate-500 line-through">
                        {formatCurrency(d.precoAntigo)}
                      </span>
                      <ArrowRight className="h-3 w-3 text-teal-600 shrink-0" aria-hidden="true" />
                      <span
                        className={`font-bold ${
                          d.precoNovo > d.precoAntigo ? 'text-rose-700' : 'text-emerald-700'
                        }`}
                      >
                        {formatCurrency(d.precoNovo)}
                      </span>
                      <span className="text-slate-300">|</span>
                      <span className="text-slate-500 line-through">
                        {formatCurrency(d.subtotalAntigo)}
                      </span>
                      <ArrowRight className="h-3 w-3 text-teal-600 shrink-0" aria-hidden="true" />
                      <span
                        className={`font-bold ${
                          d.subtotalNovo > d.subtotalAntigo ? 'text-rose-700' : 'text-emerald-700'
                        }`}
                      >
                        {formatCurrency(d.subtotalNovo)}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            {/* Totais antes → depois */}
            {diff && (
              <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3 flex items-center justify-between gap-2 flex-wrap">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Total da Proposta
                </span>
                <div className="flex items-center gap-2 font-mono">
                  <span
                    className={`text-sm font-bold ${
                      diff.totalNovo > diff.totalAntigo
                        ? 'text-rose-700 line-through'
                        : 'text-emerald-700 line-through'
                    }`}
                  >
                    {formatCurrency(diff.totalAntigo)}
                  </span>
                  <ArrowRight className="h-4 w-4 text-teal-600 shrink-0" aria-hidden="true" />
                  <span className="text-lg font-black tracking-tight text-slate-900">
                    {formatCurrency(diff.totalNovo)}
                  </span>
                </div>
              </div>
            )}

            {/* Nota de versionamento */}
            <div className="flex items-start gap-2 rounded-lg border border-teal-200 bg-teal-50/70 p-2.5 text-teal-900">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-teal-600" />
              <p className="leading-relaxed">
                Ao confirmar, uma nova versão da proposta é criada automaticamente e a versão atual
                é arquivada — nada se perde.
              </p>
            </div>
          </div>

          <DialogFooter className="pt-2 gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={handleCancel}
              disabled={applying}
              className="w-full sm:w-auto text-xs"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={handleConfirm}
              disabled={applying || preparing || changedItems.length === 0}
              className="w-full sm:w-auto text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white gap-2"
            >
              {applying ? (
                <>
                  <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  <span>Aplicando...</span>
                </>
              ) : (
                <>
                  <User className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Confirmar atualização</span>
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
