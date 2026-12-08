import React, { useCallback, useEffect, useState } from 'react'
import { CheckCircle2, Loader2, RefreshCw, XCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { formatCurrency } from '@/lib/formatters'
import { useAuth } from '@/contexts/AuthContext'
import {
  comprovanteFotoUrl,
  decidirDespesa,
  listarPendentes,
  type ExpenseEntry,
} from '@/services/despesasCampoService'

// ————————————————————————————————————————————————————————————————
// Painel do gestor (peça 2): despesas de campo aguardando decisão.
// Visível somente para gestor/admin (isGestor || isAdmin). A decisão
// SEMPRE passa pela rota /backend/v1/despesas/aprovar (hook) — aprovada_
// por/aprovada_em/reembolso são gravados no servidor. Erros de endpoint
// aparecem em MODAL (regra do projeto), nunca só toast.
// ————————————————————————————————————————————————————————————————

function formatarDataBr(iso: string): string {
  if (!iso) return '—'
  const soData = iso.slice(0, 10)
  return soData.split('-').reverse().join('/')
}

function formatarDataHoraBr(iso: string): string {
  if (!iso) return '—'
  const d = new Date(iso)
  if (isNaN(d.getTime())) return formatarDataBr(iso)
  return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
}

/** Painel de aprovação do gestor — Lançamento de Despesas. */
export const PainelAprovacaoDespesas: React.FC<{ onDecisao: () => void }> = ({ onDecisao }) => {
  const auth = useAuth()
  const visivel = Boolean(auth.isGestor || auth.isAdmin)

  const [pendentes, setPendentes] = useState<ExpenseEntry[]>([])
  const [carregando, setCarregando] = useState(false)
  const [decidindoId, setDecidindoId] = useState<string>('')
  // Decisão em andamento: despesa + flag de reembolso obrigatória no ato
  const [alvo, setAlvo] = useState<ExpenseEntry | null>(null)
  const [reembolsoAlvo, setReembolsoAlvo] = useState<boolean | null>(null)
  // v0.0.966 — justificativa do reembolso (obrigatória quando reembolso=sim)
  const [justificativa, setJustificativa] = useState('')
  const [erroJustificativa, setErroJustificativa] = useState('')
  // Erro de endpoint em MODAL (regra do projeto)
  const [erroModal, setErroModal] = useState<string>('')

  const carregar = useCallback(async () => {
    setCarregando(true)
    try {
      setPendentes(await listarPendentes())
    } catch (err) {
      setErroModal(
        'Falha ao carregar as despesas pendentes: ' +
          (err instanceof Error ? err.message : String(err)),
      )
      setPendentes([])
    } finally {
      setCarregando(false)
    }
  }, [])

  useEffect(() => {
    if (visivel) void carregar()
  }, [visivel, carregar])

  if (!visivel) return null

  const abrirDecisao = (d: ExpenseEntry, decisao: 'aprovada' | 'rejeitada') => {
    if (decisao === 'aprovada') {
      // Aprovar exige toggle de reembolso (sim/não) no ato — fica no modal
      setAlvo(d)
      setReembolsoAlvo(null)
      setJustificativa('')
      setErroJustificativa('')
    } else {
      void decidir(d, 'rejeitada', false, '')
    }
  }

  const decidir = async (
    d: ExpenseEntry,
    decisao: 'aprovada' | 'rejeitada',
    reemb: boolean,
    justificativaReembolso: string,
  ) => {
    setDecidindoId(d.id)
    try {
      await decidirDespesa(d.id, decisao, reemb, undefined, justificativaReembolso)
      setAlvo(null)
      setReembolsoAlvo(null)
      await carregar()
      onDecisao()
    } catch (err) {
      setErroModal(
        'Falha ao registrar a decisão: ' + (err instanceof Error ? err.message : String(err)),
      )
    } finally {
      setDecidindoId('')
    }
  }

  return (
    <section className="rounded-2xl bg-white border border-indigo-200 p-4 shadow-sm space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            Aprovação do gestor
            {pendentes.length > 0 && (
              <Badge className="bg-indigo-100 text-indigo-900 border-indigo-300 hover:bg-indigo-100">
                {pendentes.length} pendente{pendentes.length > 1 ? 's' : ''}
              </Badge>
            )}
          </h2>
          <p className="text-[11px] text-slate-500">
            Despesas aguardando sua decisão — aprovar registra quem aprovou, quando e se há
            reembolso.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="min-h-[44px] shrink-0"
          aria-label="Recarregar despesas pendentes"
          disabled={carregando}
          onClick={() => void carregar()}
        >
          {carregando ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <RefreshCw className="h-4 w-4" />
          )}
        </Button>
      </div>

      {carregando && pendentes.length === 0 ? (
        <div className="flex items-center justify-center py-5 text-slate-400">
          <Loader2 className="h-5 w-5 animate-spin" />
        </div>
      ) : pendentes.length === 0 ? (
        <p className="text-[12px] text-slate-400">
          Nenhuma despesa aguardando aprovação neste momento.
        </p>
      ) : (
        <ul className="space-y-2">
          {pendentes.map((d) => (
            <li
              key={d.id}
              className="rounded-xl border border-slate-200 px-3 py-2.5 space-y-2 bg-slate-50/60"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[13px] font-bold text-slate-900">{d.categoria}</span>
                    {d.usuario_nome && (
                      <span className="text-[11px] text-slate-500">
                        lançada por <strong className="text-slate-700">{d.usuario_nome}</strong>
                      </span>
                    )}
                  </div>
                  {d.descricao && (
                    <p className="text-[11px] text-slate-500 truncate">{d.descricao}</p>
                  )}
                  <p className="text-[10.5px] text-slate-400">
                    Data da despesa: {formatarDataBr(d.data_despesa)}
                  </p>
                </div>
                <span className="text-[13px] font-bold text-slate-900 font-mono shrink-0">
                  {formatCurrency(d.valor)}
                </span>
              </div>
              {d.comprovante_foto && (
                <img
                  src={comprovanteFotoUrl(d)}
                  alt={`Comprovante da despesa de ${d.categoria}`}
                  width={64}
                  height={64}
                  className="h-16 w-16 rounded border border-slate-200 object-cover"
                />
              )}
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  className="flex-1 min-h-[44px] text-xs font-bold bg-emerald-700 hover:bg-emerald-800"
                  disabled={decidindoId === d.id}
                  onClick={() => abrirDecisao(d, 'aprovada')}
                >
                  {decidindoId === d.id ? (
                    <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                  )}
                  Aprovar
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="flex-1 min-h-[44px] text-xs font-bold text-red-700 border-red-300 hover:bg-red-50"
                  disabled={decidindoId === d.id}
                  onClick={() => abrirDecisao(d, 'rejeitada')}
                >
                  <XCircle className="h-3.5 w-3.5 mr-1" />
                  Rejeitar
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {/* Modal: reembolso obrigatório no ato da aprovação */}
      <Dialog
        open={alvo !== null}
        onOpenChange={(open) => {
          if (!open) {
            setAlvo(null)
            setReembolsoAlvo(null)
          }
        }}
      >
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-slate-900">
              Aprovar despesa
            </DialogTitle>
            <DialogDescription className="text-xs">
              {alvo
                ? `${alvo.categoria} · ${formatCurrency(alvo.valor)} · ${formatarDataBr(alvo.data_despesa)}`
                : ''}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-1">
            <Label className="text-sm font-semibold">Haverá reembolso ao colaborador?</Label>
            <div className="grid grid-cols-2 gap-2">
              {([true, false] as const).map((v) => (
                <button
                  key={String(v)}
                  type="button"
                  aria-pressed={reembolsoAlvo === v}
                  className={
                    'min-h-[44px] rounded-md border text-sm font-semibold transition-colors ' +
                    (reembolsoAlvo === v
                      ? 'bg-indigo-700 text-white border-indigo-700'
                      : 'bg-white text-slate-700 border-slate-300 active:bg-slate-100')
                  }
                  onClick={() => {
                    setReembolsoAlvo(v)
                    if (!v) setErroJustificativa('')
                  }}
                >
                  {v ? 'Sim' : 'Não'}
                </button>
              ))}
            </div>
            {reembolsoAlvo === true && (
              <div className="space-y-1.5 pt-1">
                <Label htmlFor="reembolso-justificativa" className="text-sm font-semibold">
                  Justificativa do reembolso *
                </Label>
                <Textarea
                  id="reembolso-justificativa"
                  value={justificativa}
                  onChange={(e) => {
                    setJustificativa(e.target.value)
                    if (erroJustificativa) setErroJustificativa('')
                  }}
                  placeholder="Ex.: deslocamento a serviço do cliente — reembolso integral ao colaborador"
                  className="min-h-[44px] text-sm"
                  aria-invalid={erroJustificativa !== ''}
                  aria-describedby={erroJustificativa ? 'reembolso-justificativa-erro' : undefined}
                />
                {erroJustificativa && (
                  <p
                    id="reembolso-justificativa-erro"
                    role="alert"
                    className="text-[11px] font-semibold text-red-700"
                  >
                    {erroJustificativa}
                  </p>
                )}
              </div>
            )}
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              className="text-xs"
              disabled={decidindoId !== ''}
              onClick={() => {
                setAlvo(null)
                setReembolsoAlvo(null)
                setJustificativa('')
                setErroJustificativa('')
              }}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              className="text-xs font-bold bg-emerald-700 hover:bg-emerald-800"
              disabled={reembolsoAlvo === null || decidindoId !== ''}
              onClick={() => {
                if (!alvo || reembolsoAlvo === null) return
                // v0.0.966 — reembolso=sim EXIGE justificativa (validação
                // inline; sem ela a aprovação não salva). O hook valida de
                // novo no servidor (autoridade na raiz).
                const j = justificativa.trim()
                if (reembolsoAlvo && !j) {
                  setErroJustificativa(
                    'Informe a justificativa do reembolso para aprovar a despesa.',
                  )
                  return
                }
                void decidir(alvo, 'aprovada', reembolsoAlvo, j)
              }}
            >
              {decidindoId ? <Loader2 className="h-3.5 w-3.5 mr-1 animate-spin" /> : null}
              Confirmar aprovação
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal de erro de endpoint (regra do projeto: erro em MODAL) */}
      <Dialog open={erroModal !== ''} onOpenChange={(open) => !open && setErroModal('')}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-base font-bold text-red-800">
              Não foi possível concluir
            </DialogTitle>
            <DialogDescription className="text-xs break-words">{erroModal}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" className="text-xs" onClick={() => setErroModal('')}>
              Fechar
            </Button>
            <Button
              type="button"
              variant="outline"
              className="text-xs"
              onClick={() => {
                setErroModal('')
                void carregar()
              }}
            >
              Tentar novamente
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  )
}

export default PainelAprovacaoDespesas
