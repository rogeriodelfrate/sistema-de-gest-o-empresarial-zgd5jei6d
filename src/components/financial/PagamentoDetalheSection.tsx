import { useMemo, useState } from 'react'
import { Label } from '@/components/ui/label'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Check, ChevronsUpDown } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { CostCenterModel } from '@/types/erp'
import {
  type PagamentoDetalheInputs,
  parseValorDetalhe,
  rotuloCentroCusto,
} from '@/services/pagamentoDetalheService'

/**
 * Bloco "Detalhamento do pagamento" (v0.0.981) — compartilhado pela baixa de
 * CONTAS A RECEBER (faturas, InvoicesList) e de CONTAS A PAGAR (expenses,
 * ExpensesList). Recebe os valores e devolve mudanças via callbacks — nada de
 * payload aqui: isso é do serviço.
 *
 * v0.0.985 — Centro de Custo: select opcional dos centros do cadastro
 * (Financeiro → Centros de Custo). Mobile-safe: em viewport estreito abre um
 * dialog de lista (toque grande, sem dropdown aninhado que corta em modal).
 */

interface PagamentoDetalheSectionProps {
  idPrefix: string
  inputs: PagamentoDetalheInputs
  onChange: (inputs: PagamentoDetalheInputs) => void
  centros: CostCenterModel[]
  centroInicialHeradado?: string
}

const moneyPlaceholder = '0,00'

export function PagamentoDetalheSection({
  idPrefix,
  inputs,
  onChange,
  centros,
  centroInicialHeradado,
}: PagamentoDetalheSectionProps) {
  const [centroPickerOpen, setCentroPickerOpen] = useState(false)
  const [centroBusca, setCentroBusca] = useState('')

  const set = (patch: Partial<PagamentoDetalheInputs>) => onChange({ ...inputs, ...patch })

  const centroSelecionado = useMemo(
    () => centros.find((c) => c.id === (inputs.centroCusto || '')) || null,
    [centros, inputs.centroCusto],
  )

  // Herança: se o documento de origem traz vínculo (id ou nome/código, como os
  // contratos gravam) e o usuário ainda não tocou no campo, nasce preenchido.
  const centroHeradado = useMemo(() => {
    const alvo = String(centroInicialHeradado || '').trim()
    if (!alvo) return null
    return centros.find((c) => c.id === alvo || c.nome === alvo || c.codigo === alvo) || null
  }, [centros, centroInicialHeradado])

  const centroEfetivoId = inputs.centroCusto || centroHeradado?.id || ''

  const centrosFiltrados = useMemo(() => {
    const q = centroBusca.trim().toLowerCase()
    if (!q) return centros
    return centros.filter(
      (c) => (c.nome || '').toLowerCase().includes(q) || (c.codigo || '').toLowerCase().includes(q),
    )
  }, [centros, centroBusca])

  const selecionar = (centro: CostCenterModel | null) => {
    set(
      centro
        ? { centroCusto: centro.id, centroCustoNome: centro.nome || '' }
        : { centroCusto: '', centroCustoNome: '' },
    )
    setCentroPickerOpen(false)
    setCentroBusca('')
  }

  const rotuloSelecionado = centroSelecionado
    ? rotuloCentroCusto(centroSelecionado)
    : centroHeradado && !inputs.centroCusto
      ? rotuloCentroCusto(centroHeradado)
      : ''

  return (
    <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-3 sm:p-4 space-y-3">
      <p className="text-sm font-semibold text-emerald-800">Detalhamento do pagamento</p>
      <div className="flex items-center justify-between text-sm">
        <span className="text-muted-foreground">Valor da emissão</span>
        <span className="font-medium text-foreground">
          R$ {(inputs.valorEmissao || 0).toFixed(2).replace('.', ',')}
          {(inputs.quantidadeParcelas || 1) > 1 && (
            <span className="text-muted-foreground">
              {' '}
              ({inputs.quantidadeParcelas}x de R${' '}
              {(inputs.valorParcela || 0).toFixed(2).replace('.', ',')})
            </span>
          )}
        </span>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {(
          inputs.camposAtivos?.acrescimos ?? [
            { key: 'multa', label: '(+) Multa' },
            { key: 'jurosMora', label: '(+) Juros / mora' },
            { key: 'outrasTaxas', label: '(+) Outras taxas' },
          ]
        ).map((c) => (
          <div key={c.key} className="space-y-1.5">
            <Label htmlFor={`${idPrefix}-${c.key}`}>{c.label}</Label>
            <Input
              id={`${idPrefix}-${c.key}`}
              inputMode="decimal"
              placeholder={moneyPlaceholder}
              value={inputs[c.key as 'multa' | 'jurosMora' | 'outrasTaxas'] ?? 0}
              onChange={(e) => set({ [c.key]: parseValorDetalhe(e.target.value) })}
            />
          </div>
        ))}
        {(
          inputs.camposAtivos?.retencoes ?? [
            { key: 'retencaoImposto', label: '(−) Retenção de imposto (ISS/INSS/IR)' },
            { key: 'descontos', label: '(−) Descontos concedidos' },
          ]
        ).map((c) => (
          <div key={c.key} className="space-y-1.5">
            <Label htmlFor={`${idPrefix}-${c.key}`}>{c.label}</Label>
            <Input
              id={`${idPrefix}-${c.key}`}
              inputMode="decimal"
              placeholder={moneyPlaceholder}
              value={inputs[c.key as 'retencaoImposto' | 'descontos'] ?? 0}
              onChange={(e) => set({ [c.key]: parseValorDetalhe(e.target.value) })}
            />
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between rounded-md bg-emerald-100 px-3 py-2">
        <span className="text-sm font-semibold text-emerald-900">Valor efetivamente pago</span>
        <span className="text-sm font-bold text-emerald-900">
          R$ {(inputs.valorEfetivo || 0).toFixed(2).replace('.', ',')}
        </span>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-observacoes`}>Observações do pagamento</Label>
        <Textarea
          id={`${idPrefix}-observacoes`}
          value={inputs.observacoes ?? ''}
          onChange={(e) => set({ observacoes: e.target.value })}
          rows={2}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-centro-custo`}>Centro de custo (opcional)</Label>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={centroPickerOpen}
          aria-controls={`${idPrefix}-centro-custo-lista`}
          id={`${idPrefix}-centro-custo`}
          className={cn(
            'w-full justify-between font-normal',
            !rotuloSelecionado && 'text-muted-foreground',
          )}
          onClick={() => setCentroPickerOpen(true)}
        >
          <span className="truncate">
            {rotuloSelecionado || 'Nenhum centro de custo'}
            {centroHeradado && !inputs.centroCusto && (
              <span className="ml-1 text-xs text-muted-foreground">(herdado)</span>
            )}
          </span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </div>

      {/* Picker mobile-safe: dialog com busca e toque grande (padrão inline do
          app para selects dentro de modal, cf. CustomerPickerInline). */}
      <Dialog open={centroPickerOpen} onOpenChange={setCentroPickerOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Selecionar centro de custo</DialogTitle>
            <DialogDescription>
              Cadastro: Financeiro → Centros de Custo. Campo opcional.
            </DialogDescription>
          </DialogHeader>
          <Input
            aria-label="Buscar centro de custo"
            placeholder="Buscar por código ou nome..."
            value={centroBusca}
            onChange={(e) => setCentroBusca(e.target.value)}
          />
          <div
            id={`${idPrefix}-centro-custo-lista`}
            className="max-h-64 overflow-y-auto rounded-md border"
          >
            {centrosFiltrados.length === 0 ? (
              <p className="p-4 text-sm text-muted-foreground text-center">
                Nenhum centro de custo encontrado.
              </p>
            ) : (
              centrosFiltrados.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={cn(
                    'w-full text-left px-3 py-2.5 text-sm hover:bg-accent hover:text-accent-foreground border-b last:border-b-0 flex items-center justify-between gap-2',
                    c.id === centroEfetivoId && 'bg-accent',
                  )}
                  onClick={() => selecionar(c)}
                >
                  <span className="truncate">
                    {rotuloCentroCusto(c)}
                    {c.tipo ? <span className="text-muted-foreground"> · {c.tipo}</span> : null}
                    {c.status === 'Inativo' ? (
                      <span className="text-muted-foreground"> (inativo)</span>
                    ) : null}
                  </span>
                  {c.id === centroEfetivoId && <Check className="h-4 w-4 shrink-0" />}
                </button>
              ))
            )}
          </div>
          {centroSelecionado && (
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => selecionar(null)}>
                Remover centro de custo
              </Button>
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
