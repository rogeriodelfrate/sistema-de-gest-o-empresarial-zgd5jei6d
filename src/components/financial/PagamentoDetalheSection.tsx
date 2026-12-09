import { useEffect, useState } from 'react'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import type { CostCenterModel } from '@/types/erp'
import {
  type PagamentoDetalheInputs,
  calcularValorEfetivo,
  parseValorDetalhe,
  resolverCentroInicial,
  rotuloCentroCusto,
} from '@/services/pagamentoDetalheService'
import { CentroCustoPicker } from '@/components/financial/CentroCustoPicker'

/**
 * Bloco "Detalhamento do pagamento" (v0.0.981) — compartilhado pela baixa de
 * CONTAS A RECEBER (faturas, InvoicesList) e de CONTAS A PAGAR (expenses,
 * ExpensesList). Recebe os valores e devolve mudanças via callbacks — nada de
 * payload aqui: isso é do serviço.
 *
 * Assinatura PROVADA (v0.0.981/982, as duas telas que o usam): valorEmissao +
 * inputs + onChange + idPrefix + rotuloEfetivo + disabled. A peça "Centro de
 * Custo" (v0.0.985) entra como props OPCIONAIS — sem elas o bloco renderiza
 * byte a byte igual ao de antes e nenhum consumidor quebra.
 */

interface PagamentoDetalheSectionProps {
  idPrefix: string
  valorEmissao: number
  inputs: PagamentoDetalheInputs
  onChange: (inputs: PagamentoDetalheInputs) => void
  /** Rótulo do valor final ("Valor efetivamente pago"/"recebido"). */
  rotuloEfetivo?: string
  disabled?: boolean
  /** Peça Centro de Custo (opcional): centros do cadastro cost_centers. */
  centros?: CostCenterModel[]
  /** Peça Centro de Custo (opcional): herança pré-preenchida (id/nome/código). */
  centroInicialHeradado?: string
}

const moneyPlaceholder = '0,00'

const CAMPOS_ACRESCIMOS = [
  { key: 'multa', label: '(+) Multa' },
  { key: 'jurosMora', label: '(+) Juros / mora' },
  { key: 'outrasTaxas', label: '(+) Outras taxas' },
] as const

const CAMPOS_RETENCOES = [
  { key: 'retencaoImposto', label: '(−) Retenção de imposto (ISS/INSS/IR)' },
  { key: 'descontos', label: '(−) Descontos concedidos' },
] as const

export function PagamentoDetalheSection({
  idPrefix,
  valorEmissao,
  inputs,
  onChange,
  rotuloEfetivo = 'Valor efetivamente pago',
  disabled = false,
  centros,
  centroInicialHeradado,
}: PagamentoDetalheSectionProps) {
  const comCentros = !!centros && centros.length > 0
  const set = (patch: Partial<PagamentoDetalheInputs>) => onChange({ ...inputs, ...patch })

  // ── Peça Centro de Custo (v0.0.985) — opcional, isolada do fluxo provado ──
  // Fonte ÚNICA do valor: inputs.centroCusto (id do cadastro cost_centers) — é
  // exatamente o que o serviço grava no pagamento_detalhe_json. A herança chega
  // crua (texto de contracts.centro_custo / expenses.centro_custo);
  // resolverCentroInicial aceita id OU nome/código e resolve para o id, UMA vez,
  // na montagem. Campo vazio = inputs permanece ZERO_INPUTS (regressão zero).
  const [herancaAplicada, setHerancaAplicada] = useState(false)
  const [veioHeranca, setVeioHeranca] = useState(false)
  const centroId = inputs.centroCusto || ''

  useEffect(() => {
    if (!comCentros || herancaAplicada) return
    setHerancaAplicada(true)
    const res = resolverCentroInicial(centroInicialHeradado || '', centros || [])
    if (res) {
      const centro = (centros || []).find((c) => c.id === res)
      setVeioHeranca(true)
      onChange({
        ...inputs,
        centroCusto: res,
        centroCustoNome: centro ? centro.nome || centro.codigo || '' : '',
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [comCentros, centroInicialHeradado, herancaAplicada, centros])

  const handleCentroSelecionado = (centro: CostCenterModel | null) => {
    setVeioHeranca(false)
    onChange({
      ...inputs,
      centroCusto: centro ? centro.id : '',
      centroCustoNome: centro ? centro.nome || centro.codigo || '' : '',
    })
  }

  return (
    <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 sm:p-4 space-y-3">
      <p className="text-sm font-semibold text-emerald-800">Detalhamento do pagamento</p>
      <div className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">Valor da emissão</span>
        <span className="font-medium text-foreground">
          R$ {(valorEmissao || 0).toFixed(2).replace('.', ',')}
        </span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {CAMPOS_ACRESCIMOS.map((c) => (
          <div key={c.key} className="space-y-1.5">
            <Label htmlFor={`${idPrefix}-${c.key}`}>{c.label}</Label>
            <Input
              id={`${idPrefix}-${c.key}`}
              inputMode="decimal"
              placeholder={moneyPlaceholder}
              value={String(inputs[c.key] ?? '')}
              onChange={(e) => set({ [c.key]: parseValorDetalhe(e.target.value) })}
              disabled={disabled}
            />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {CAMPOS_RETENCOES.map((c) => (
          <div key={c.key} className="space-y-1.5">
            <Label htmlFor={`${idPrefix}-${c.key}`}>{c.label}</Label>
            <Input
              id={`${idPrefix}-${c.key}`}
              inputMode="decimal"
              placeholder={moneyPlaceholder}
              value={String(inputs[c.key] ?? '')}
              onChange={(e) => set({ [c.key]: parseValorDetalhe(e.target.value) })}
              disabled={disabled}
            />
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between rounded-md bg-emerald-100 px-3 py-2">
        <span className="text-sm font-semibold text-emerald-900">{rotuloEfetivo}</span>
        <span className="text-sm font-bold text-emerald-900">
          R$ {(calcularValorEfetivo(valorEmissao, inputs) || 0).toFixed(2).replace('.', ',')}
        </span>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-observacoes`}>Observações do pagamento</Label>
        <Textarea
          id={`${idPrefix}-observacoes`}
          value={inputs.observacoes ?? ''}
          onChange={(e) => set({ observacoes: e.target.value })}
          rows={2}
          disabled={disabled}
        />
      </div>
      {comCentros && (
        <div className="space-y-1.5">
          <CentroCustoPicker
            idPrefix={idPrefix}
            centros={centros!}
            value={centroId}
            onSelect={handleCentroSelecionado}
            disabled={disabled}
          />
          {veioHeranca && centroId && (
            <p className="text-xs text-muted-foreground">
              Centro herdado do cadastro vinculado — pode alterar.
            </p>
          )}
        </div>
      )}
    </div>
  )
}

export { rotuloCentroCusto }
export default PagamentoDetalheSection
