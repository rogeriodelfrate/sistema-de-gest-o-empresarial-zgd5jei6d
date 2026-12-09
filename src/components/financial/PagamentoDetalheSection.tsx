import React from 'react'
import { formatCurrency } from '@/lib/formatters'
import {
  calcularValorEfetivo,
  parseValorDetalhe,
  temDetalhamento,
  ZERO_INPUTS,
} from '@/services/pagamentoDetalheService'
import type { PagamentoDetalheInputs } from '@/services/pagamentoDetalheService'

interface PagamentoDetalheSectionProps {
  valorEmissao: number
  inputs: PagamentoDetalheInputs
  onChange: (inputs: PagamentoDetalheInputs) => void
  /** Prefixo único para ids dos inputs (evita colisão de htmlFor na mesma página). */
  idPrefix?: string
  /** Rótulo da linha de valor efetivo (padrão: pagamento de contas a pagar). */
  rotuloEfetivo?: string
  disabled?: boolean
}

/**
 * Seção "Detalhamento do pagamento" (padrão v0.0.981, estendido à peça 2 para
 * CONTAS A PAGAR). Valor da emissão só leitura; acréscimos e retenções
 * digitáveis; valor efetivo SEMPRE calculado ao vivo — nunca digitado.
 * Zero em tudo = fluxo de baixa idêntico ao anterior.
 */
export const PagamentoDetalheSection: React.FC<PagamentoDetalheSectionProps> = ({
  valorEmissao,
  inputs,
  onChange,
  idPrefix = 'det',
  rotuloEfetivo = 'Valor efetivamente pago',
  disabled = false,
}) => {
  const valorEfetivo = calcularValorEfetivo(valorEmissao, inputs)
  const houveDiferenca = temDetalhamento(inputs)

  const setCampo = (campo: keyof PagamentoDetalheInputs, valor: number) =>
    onChange({ ...inputs, [campo]: valor })

  const camposAcrescimo: Array<[keyof PagamentoDetalheInputs, string]> = [
    ['multa', 'Multa'],
    ['jurosMora', 'Juros / mora'],
    ['outrasTaxas', 'Outras taxas'],
  ]
  const camposRetencao: Array<[keyof PagamentoDetalheInputs, string]> = [
    ['retencaoImposto', 'Retenção de imposto (ISS/INSS/IR)'],
    ['descontos', 'Descontos concedidos'],
  ]

  return (
    <div className="rounded border border-teal-200 bg-teal-50/50 p-2.5 space-y-2">
      <div className="font-bold text-teal-900 uppercase tracking-wide text-[10px]">
        Detalhamento do pagamento
      </div>

      <div className="flex justify-between items-center">
        <span className="text-slate-600">Valor da emissão</span>
        <span className="font-mono font-semibold text-slate-900">
          {formatCurrency(valorEmissao || 0)}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-1.5">
        {camposAcrescimo.map(([campo, rotulo]) => (
          <div key={campo} className="space-y-0.5">
            <label
              htmlFor={`${idPrefix}-${campo}`}
              className="block text-[10px] font-semibold text-emerald-800"
            >
              (+) {rotulo}
            </label>
            <input
              id={`${idPrefix}-${campo}`}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              disabled={disabled}
              className="h-8 w-full rounded border border-slate-300 bg-white px-2 font-mono text-xs text-right disabled:opacity-60"
              value={String(inputs[campo] ?? '')}
              onChange={(e) => setCampo(campo, parseValorDetalhe(e.target.value))}
            />
          </div>
        ))}
      </div>

      <div className="grid grid-cols-2 gap-1.5">
        {camposRetencao.map(([campo, rotulo]) => (
          <div key={campo} className="space-y-0.5">
            <label
              htmlFor={`${idPrefix}-${campo}`}
              className="block text-[10px] font-semibold text-rose-800"
            >
              (−) {rotulo}
            </label>
            <input
              id={`${idPrefix}-${campo}`}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              disabled={disabled}
              className="h-8 w-full rounded border border-slate-300 bg-white px-2 font-mono text-xs text-right disabled:opacity-60"
              value={String(inputs[campo] ?? '')}
              onChange={(e) => setCampo(campo, parseValorDetalhe(e.target.value))}
            />
          </div>
        ))}
      </div>

      <div className="flex justify-between items-center rounded bg-teal-100/80 border border-teal-300 px-2 py-1.5">
        <span className="font-bold text-teal-900 text-[11px]">{rotuloEfetivo}</span>
        <span className="font-mono font-black text-teal-950 text-sm">
          {formatCurrency(valorEfetivo)}
        </span>
      </div>

      {houveDiferenca && (
        <p className="text-[10px] text-teal-800 leading-snug">
          Diferença da emissão: o documento/lançamento continua com{' '}
          {formatCurrency(valorEmissao || 0)} — a composição fica registrada no histórico da baixa.
        </p>
      )}

      <div className="space-y-0.5">
        <label
          htmlFor={`${idPrefix}-observacoes`}
          className="block text-[10px] font-semibold text-slate-700"
        >
          Observações do pagamento
        </label>
        <textarea
          id={`${idPrefix}-observacoes`}
          rows={2}
          disabled={disabled}
          className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-xs disabled:opacity-60"
          value={inputs.observacoes}
          onChange={(e) => setCampo('observacoes', e.target.value as unknown as number)}
        />
      </div>
    </div>
  )
}

export { ZERO_INPUTS }
export default PagamentoDetalheSection
