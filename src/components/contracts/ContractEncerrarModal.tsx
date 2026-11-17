import React, { useEffect, useMemo, useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { CalendarCheck, CalendarClock, Loader2, Receipt, TriangleAlert } from 'lucide-react'
import { ContractModel } from '@/types/erp'
import { formatCurrency, formatDate } from '@/lib/formatters'
import { useToast } from '@/hooks/use-toast'
import {
  contractTerminationService,
  ContractTerminateSimulateResponse,
} from '@/services/contractTerminationService'

interface ContractEncerrarModalProps {
  contract: ContractModel | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onSuccess?: () => void
}

// ============================================================
// Encerramento de Contrato com Rateio Proporcional (v0.0.651)
// Rateio entre o dia 1 e o dia do término do contrato (data real de término).
// Valor proporcional = (valor mensal / dias do mês) × dia da data final.
// A última nota é emitida pelo MESMO caminho já validado (rotina run-routine /
// cron de contratos — tomador canônico, reserva atômica de RPS, guardas).
// Nada é apagado: faturas futuras existentes ficam intocadas, só sinalizadas.
// ============================================================

export const ContractEncerrarModal: React.FC<ContractEncerrarModalProps> = ({
  contract,
  open,
  onOpenChange,
  onSuccess,
}) => {
  const { toast } = useToast()
  const [dataFinal, setDataFinal] = useState('')
  const [sim, setSim] = useState<ContractTerminateSimulateResponse | null>(null)
  const [simLoading, setSimLoading] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [erroEncerramento, setErroEncerramento] = useState<string | null>(null)

  const hoje = useMemo(() => new Date().toISOString().slice(0, 10), [])

  useEffect(() => {
    if (open && contract) {
      setDataFinal('')
      setSim(null)
      setErroEncerramento(null)
    }
  }, [open, contract])

  // Simulação server-side (fonte única da regra de rateio) — leitura, nada grava
  useEffect(() => {
    if (!open || !contract || !dataFinal) {
      setSim(null)
      return
    }
    let alive = true
    setSimLoading(true)
    contractTerminationService
      .simulate(contract.id, dataFinal)
      .then((res) => {
        if (alive) setSim(res)
      })
      .finally(() => {
        if (alive) setSimLoading(false)
      })
    return () => {
      alive = false
    }
  }, [open, contract, dataFinal])

  // Cálculo local espelha a regra para o resumo imediato (a conferência final é server-side)
  const localCalc = useMemo(() => {
    if (!dataFinal) return null
    const d = new Date(dataFinal + 'T12:00:00')
    const diasNoMes = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
    const diasConsiderados = d.getDate()
    const valorMensal = Number(contract?.valor_mensal) || 0
    const valorRateio = Math.round((valorMensal / diasNoMes) * diasConsiderados * 100) / 100
    const [ano, mes] = dataFinal.split('-')
    const ddAaaa = dataFinal.split('-').reverse().join('/')
    return {
      diasNoMes,
      diasConsiderados,
      valorMensal,
      valorRateio,
      observacao: `Rateio referente ao período de 01/${mes}/${ano} a ${ddAaaa} (encerramento do contrato)`,
    }
  }, [dataFinal, contract])

  const erroData = useMemo(() => {
    if (!dataFinal) return null
    if (dataFinal < hoje) return 'A data final não pode ser anterior a hoje.'
    return null
  }, [dataFinal, hoje])

  const podeConfirmar = Boolean(
    contract && dataFinal && !erroData && !simLoading && sim?.ok !== false && !sim?.ja_tem_rateio,
  )

  const handleConfirmar = async () => {
    if (!contract || !dataFinal) return
    setSubmitting(true)
    setErroEncerramento(null)
    try {
      const res = await contractTerminationService.terminate({
        contrato_id: contract.id,
        data_final: dataFinal,
      })
      if (!res.ok) {
        // v0.0.662: erro VISÍVEL dentro do modal, em pt-BR, com a mensagem
        // exata do backend — o clique nunca fica sem reação.
        const msg = res.error || 'Falha no encerramento do contrato.'
        setErroEncerramento(msg)
        toast({
          title: 'Não foi possível encerrar',
          description: msg,
          variant: 'destructive',
        })
        return
      }

      // v0.0.657: o terminate NUNCA gera/emite fatura na hora — o backend só
      // grava o encerramento. A fatura final de rateio sai pela rotina quando a
      // data atual chega à data_fim (nunca antes); antes disso, manual.
      const fatura = res.fatura_rateio
      if (fatura) {
        toast({
          title: 'Contrato encerrado',
          description: `Última nota agendada para ${formatDate(res.data_final)} — fatura ${fatura.fatura_numero} de ${formatCurrency(fatura.valor_rateio)} será gerada pela rotina em ${formatDate(res.data_final)} (nunca antes).`,
        })
      } else {
        toast({
          title: 'Contrato encerrado',
          description: `Encerramento registrado. Última nota (rateio até ${formatDate(res.data_final)}) será gerada pela rotina em ${formatDate(res.data_final)} — nunca antes.`,
        })
      }

      if ((res.faturas_futuras_pendentes || 0) > 0) {
        toast({
          title: `${res.faturas_futuras_pendentes} fatura(s) futura(s) intocada(s)`,
          description:
            'Nada foi apagado ou cancelado. Decida cada fatura futura manualmente no Financeiro.',
        })
      }

      if ((res.faturas_futuras_pendentes || 0) > 0) {
        toast({
          title: `${res.faturas_futuras_pendentes} fatura(s) futura(s) intocada(s)`,
          description:
            'Nada foi apagado ou cancelado. Decida cada fatura futura manualmente no Financeiro.',
        })
      }

      onSuccess?.()
      onOpenChange(false)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl w-[94vw] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-2 text-teal-700">
            <CalendarCheck className="h-6 w-6" />
            <DialogTitle className="text-xl text-slate-900">
              Encerrar Contrato · {contract?.numero}
            </DialogTitle>
          </div>
          <DialogDescription className="text-xs text-slate-500">
            Rateio entre o dia 1 e o dia do término do contrato — a data real de término. A última
            nota sai pelo mesmo fluxo validado de emissão, no último dia de serviço.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-1">
          {/* Data final do contrato */}
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
              <CalendarClock className="h-4 w-4 text-slate-500" />
              Data final do contrato
            </Label>
            <Input
              type="date"
              value={dataFinal}
              min={hoje}
              onChange={(e) => setDataFinal(e.target.value)}
              className="max-w-xs"
            />
            {erroData && <p className="text-[11px] text-rose-600">{erroData}</p>}
            <p className="text-[11px] text-slate-500">
              Rateio entre dia 1 e o dia do término do contrato (escrevendo o dia em que o contrato
              termina, ou seja, a data real de término).
            </p>
          </div>

          {/* Resumo do cálculo (simulação server-side + cálculo local) */}
          {dataFinal && localCalc && (
            <div className="rounded-xl border border-teal-200 bg-teal-50/60 p-4 space-y-3">
              <div className="flex items-center gap-2 border-b border-teal-200/60 pb-2">
                <Receipt className="h-4 w-4 text-teal-700" />
                <span className="text-xs font-bold uppercase tracking-wider text-teal-900">
                  Resumo do cálculo da última nota
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="bg-white/80 p-2.5 rounded border border-teal-100">
                  <span className="text-slate-500 block">Valor mensal:</span>
                  <span className="text-sm font-bold text-slate-800">
                    {formatCurrency(localCalc.valorMensal)}
                  </span>
                </div>
                <div className="bg-white/80 p-2.5 rounded border border-teal-100">
                  <span className="text-slate-500 block">Dias do mês:</span>
                  <span className="text-sm font-bold text-slate-800">{localCalc.diasNoMes}</span>
                </div>
                <div className="bg-white/80 p-2.5 rounded border border-teal-100">
                  <span className="text-slate-500 block">
                    Dias considerados (01 a {localCalc.diasConsiderados}):
                  </span>
                  <span className="text-sm font-bold text-slate-800">
                    {localCalc.diasConsiderados}
                  </span>
                </div>
                <div className="bg-teal-100/90 p-2.5 rounded border border-teal-300">
                  <span className="text-teal-900 font-medium block">Valor proporcional:</span>
                  <span className="text-base font-black text-teal-950">
                    {formatCurrency(localCalc.valorRateio)}
                  </span>
                </div>
              </div>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                <strong>Observação da fatura:</strong> {localCalc.observacao}
              </p>
              {sim?.ok && typeof sim.valor_rateio === 'number' && (
                <p className="text-[11px] text-emerald-700">
                  ✓ Conferido no servidor: {formatCurrency(sim.valor_rateio)}
                </p>
              )}
              {sim?.ok === false && (
                <p className="text-[11px] text-rose-600">
                  ⚠ {sim.error || 'Falha na conferência do cálculo no servidor.'}
                </p>
              )}
            </div>
          )}

          {/* v0.0.662: erro do encerramento exibido DENTRO do modal — o clique
              nunca fica sem reação quando o backend recusa. */}
          {erroEncerramento && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-300 bg-rose-50 p-3 text-xs text-rose-900">
              <TriangleAlert className="mt-0.5 h-4 w-4 flex-shrink-0 text-rose-600" />
              <div>
                <p className="font-semibold">Não foi possível encerrar o contrato</p>
                <p className="mt-0.5">{erroEncerramento}</p>
              </div>
            </div>
          )}

          {/* Faturas futuras intocadas */}
          {sim?.ok && (sim.faturas_futuras_pendentes || 0) > 0 && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-900">
              <TriangleAlert className="h-4 w-4 mt-0.5 flex-shrink-0" />
              <span>
                Existem <strong>{sim.faturas_futuras_pendentes}</strong> fatura(s) futura(s) além da
                data final ({(sim.faturas_futuras_numeros || []).join(', ')}).{' '}
                <strong>Nada será apagado ou cancelado</strong> — elas ficam pendentes de decisão
                manual.
              </span>
            </div>
          )}
          {sim?.ok && sim.ja_tem_rateio && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50/70 p-3 text-xs text-rose-900">
              <TriangleAlert className="h-4 w-4 mt-0.5 flex-shrink-0" />
              <span>Já existe fatura de rateio de encerramento para {dataFinal}.</span>
            </div>
          )}
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={submitting}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleConfirmar}
            disabled={!podeConfirmar || submitting}
            className="bg-teal-700 hover:bg-teal-800 text-white gap-1.5"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Encerrando...
              </>
            ) : (
              <>
                <CalendarCheck className="h-4 w-4" /> Confirmar Encerramento
                {localCalc && ` (${formatCurrency(localCalc.valorRateio)})`}
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
