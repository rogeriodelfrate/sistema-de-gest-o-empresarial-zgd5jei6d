import React, { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { formatCurrency } from '@/lib/formatters'
import {
  decidirReembolso,
  type DespesaReembolsoDecisaoResultado,
  type ExpenseEntry,
} from '@/services/despesasCampoService'

// ————————————————————————————————————————————————————————————————
// Rodada 3 do ciclo de reembolso — painel de decisão do gestor
// ADMINISTRATIVO (vivos somente quando o ciclo está 'pendente_aprovacao').
//   • REJEITAR: parecer obrigatório; a DESPESA ORIGINAL vai a 'rejeitada'
//     (decisão do usuário na modelagem) e o ciclo vai a 'rejeitado'.
//   • APROVAR: integral (valor total) × parcial (valor + motivo digitados,
//     ambos obrigatórios; 0 < valor <= total).
// Idempotência: botões desabilitam ao acionar (estado ocupado) e a
// validação definitiva é NA RAIZ (rota do hook — regra 22 do usuário).
// Erros do servidor aparecem no rodapé do painel.
// ————————————————————————————————————————————————————————————————

export type ModoDecisao = 'rejeitar' | 'aprovar_integral' | 'aprovar_parcial'

interface ReembolsoDecisaoPanelProps {
  despesa: ExpenseEntry
  /** Chamado com o resultado quando a decisão grava (o card recarrega). */
  onDecidida: (resultado: DespesaReembolsoDecisaoResultado) => void
}

/** Painel de decisão do reembolso — exibido DENTRO do modal de histórico. */
export const ReembolsoDecisaoPanel: React.FC<ReembolsoDecisaoPanelProps> = ({
  despesa,
  onDecidida,
}) => {
  const [modo, setModo] = useState<ModoDecisao | null>(null)
  const [parecer, setParecer] = useState('')
  const [valorParcial, setValorParcial] = useState('')
  const [motivoParcial, setMotivoParcial] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')

  const ocupadoGlobal = ocupado // durante a chamada TODOS os botões travam

  /** Grava a decisão pela rota do hook — validação na raiz no servidor. */
  const gravar = async (
    decisaoFinal: 'rejeitar' | 'aprovar',
    modoServidor?: 'integral' | 'parcial',
  ) => {
    if (ocupadoGlobal) return
    setErro('')

    if (decisaoFinal === 'rejeitar' && !parecer.trim()) {
      setErro('Parecer é obrigatório para rejeitar o reembolso.')
      return
    }
    if (decisaoFinal === 'aprovar' && modoServidor === 'parcial') {
      const v = Number(valorParcial.replace(',', '.'))
      if (!valorParcial.trim() || isNaN(v)) {
        setErro('Informe o valor do reembolso parcial.')
        return
      }
      if (v <= 0) {
        setErro('O valor do reembolso parcial deve ser maior que zero.')
        return
      }
      if (v > despesa.valor) {
        setErro('O valor do reembolso parcial não pode exceder o valor total da despesa.')
        return
      }
      if (!motivoParcial.trim()) {
        setErro('Informe o motivo do valor parcial.')
        return
      }
    }

    setOcupado(true)
    try {
      const resultado = await decidirReembolso({
        despesa_id: despesa.id,
        decisao: decisaoFinal,
        parecer: parecer.trim(),
        modo: modoServidor,
        valor:
          decisaoFinal === 'aprovar' && modoServidor === 'parcial'
            ? Number(valorParcial.replace(',', '.'))
            : undefined,
        motivo_parcial: motivoParcial.trim(),
      })
      onDecidida(resultado)
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Falha ao registrar a decisão.')
    } finally {
      setOcupado(false)
    }
  }

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-3">
      <p className="text-[11px] font-bold text-slate-700 uppercase tracking-wide">
        Decisão do administrativo
      </p>

      {modo === null ? (
        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            size="sm"
            className="text-xs font-semibold bg-red-600 hover:bg-red-700 text-white"
            disabled={ocupadoGlobal}
            onClick={() => setModo('rejeitar')}
          >
            Rejeitar
          </Button>
          <Button
            type="button"
            size="sm"
            className="text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white"
            disabled={ocupadoGlobal}
            onClick={() => setModo('aprovar_integral')}
          >
            Aprovar
          </Button>
        </div>
      ) : modo === 'rejeitar' ? (
        <div className="space-y-2">
          <Label htmlFor="reembolso-parecer" className="text-[11px] font-semibold text-slate-700">
            Parecer (obrigatório)
          </Label>
          <Textarea
            id="reembolso-parecer"
            value={parecer}
            onChange={(ev) => setParecer(ev.target.value)}
            rows={3}
            placeholder="Motivo da rejeição do reembolso…"
            disabled={ocupadoGlobal}
            autoFocus
          />
          <div className="flex items-center justify-between gap-2 pt-1">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="text-xs"
              disabled={ocupadoGlobal}
              onClick={() => {
                setModo(null)
                setErro('')
              }}
            >
              Voltar
            </Button>
            <Button
              type="button"
              size="sm"
              className="text-xs font-semibold bg-red-600 hover:bg-red-700 text-white"
              disabled={ocupadoGlobal || !parecer.trim()}
              onClick={() => void gravar('rejeitar')}
            >
              {ocupadoGlobal ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : null}
              Confirmar rejeição
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Escolha integral × parcial — rádio com label clicável */}
          <div className="flex items-center gap-4" role="radiogroup" aria-label="Tipo de aprovação">
            <label className="flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="radio"
                name="tipo-aprovacao"
                checked={modo === 'aprovar_integral'}
                onChange={() => setModo('aprovar_integral')}
                disabled={ocupadoGlobal}
              />
              Integral ({formatCurrency(despesa.valor)})
            </label>
            <label className="flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="radio"
                name="tipo-aprovacao"
                checked={modo === 'aprovar_parcial'}
                onChange={() => setModo('aprovar_parcial')}
                disabled={ocupadoGlobal}
              />
              Parcial
            </label>
          </div>

          {modo === 'aprovar_parcial' && (
            <div className="space-y-2 rounded-md border border-slate-200 bg-slate-50/60 p-2.5">
              <div className="space-y-1">
                <Label
                  htmlFor="reembolso-valor-parcial"
                  className="text-[11px] font-semibold text-slate-700"
                >
                  Valor do reembolso (obrigatório)
                </Label>
                <Input
                  id="reembolso-valor-parcial"
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0.01"
                  max={despesa.valor}
                  value={valorParcial}
                  onChange={(ev) => setValorParcial(ev.target.value)}
                  placeholder="0,00"
                  disabled={ocupadoGlobal}
                />
                <p className="text-[10px] text-slate-500">
                  Não pode exceder {formatCurrency(despesa.valor)} nem ser zero.
                </p>
              </div>
              <div className="space-y-1">
                <Label
                  htmlFor="reembolso-motivo-parcial"
                  className="text-[11px] font-semibold text-slate-700"
                >
                  Motivo do valor parcial (obrigatório)
                </Label>
                <Textarea
                  id="reembolso-motivo-parcial"
                  value={motivoParcial}
                  onChange={(ev) => setMotivoParcial(ev.target.value)}
                  rows={2}
                  placeholder="Ex.: cupom inclui item pessoal do colaborador…"
                  disabled={ocupadoGlobal}
                />
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="text-xs"
              disabled={ocupadoGlobal}
              onClick={() => {
                setModo(null)
                setErro('')
              }}
            >
              Voltar
            </Button>
            <Button
              type="button"
              size="sm"
              className="text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white"
              disabled={
                ocupadoGlobal ||
                (modo === 'aprovar_parcial' &&
                  (!valorParcial.trim() || Number(valorParcial.replace(',', '.')) <= 0))
              }
              onClick={() =>
                void gravar('aprovar', modo === 'aprovar_parcial' ? 'parcial' : 'integral')
              }
            >
              {ocupadoGlobal ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : null}
              {modo === 'aprovar_parcial'
                ? 'Confirmar aprovação parcial'
                : 'Confirmar aprovação integral'}
            </Button>
          </div>
        </div>
      )}

      {erro && (
        <p className="text-[11px] font-semibold text-red-700" role="alert">
          {erro}
        </p>
      )}
    </div>
  )
}

export default ReembolsoDecisaoPanel
