import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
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
import { rotuloCentroCusto } from '@/services/pagamentoDetalheService'

/**
 * Seletor de Centro de Custo (v0.0.985) — componente ÚNICO compartilhado por
 * todos os consumidores do detalhamento do pagamento (PagamentoDetalheSection
 * e o bloco inline da baixa de fatura em InvoicesList). Mobile-safe: botão que
 * abre dialog com busca e toque grande — sem dropdown aninhado dentro de modal
 * (corta em viewport estreito). Lista vem do cadastro cost_centers
 * (Financeiro → Centros de Custo).
 */

interface CentroCustoPickerProps {
  idPrefix: string
  centros: CostCenterModel[]
  /** Id do centro selecionado ('' = nenhum). */
  value: string
  onSelect: (centro: CostCenterModel | null) => void
  disabled?: boolean
}

export function CentroCustoPicker({
  idPrefix,
  centros,
  value,
  onSelect,
  disabled,
}: CentroCustoPickerProps) {
  const [pickerOpen, setPickerOpen] = useState(false)
  const [busca, setBusca] = useState('')

  const selecionado = centros.find((c) => c.id === value) || null

  const filtrados = (() => {
    const q = busca.trim().toLowerCase()
    if (!q) return centros
    return centros.filter(
      (c) => (c.nome || '').toLowerCase().includes(q) || (c.codigo || '').toLowerCase().includes(q),
    )
  })()

  const selecionar = (centro: CostCenterModel | null) => {
    onSelect(centro)
    setPickerOpen(false)
    setBusca('')
  }

  return (
    <>
      <div className="space-y-1.5">
        <Label htmlFor={`${idPrefix}-centro-custo`}>Centro de custo (opcional)</Label>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={pickerOpen}
          aria-controls={`${idPrefix}-centro-custo-lista`}
          id={`${idPrefix}-centro-custo`}
          disabled={disabled}
          className={cn(
            'w-full justify-between font-normal',
            !selecionado && 'text-muted-foreground',
          )}
          onClick={() => setPickerOpen(true)}
        >
          <span className="truncate">
            {selecionado ? rotuloCentroCusto(selecionado) : 'Nenhum centro de custo'}
          </span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </div>

      <Dialog open={pickerOpen} onOpenChange={setPickerOpen}>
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
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
          <div
            id={`${idPrefix}-centro-custo-lista`}
            className="max-h-64 overflow-y-auto rounded-md border"
          >
            {filtrados.length === 0 ? (
              <p className="p-4 text-sm text-muted-foreground text-center">
                Nenhum centro de custo encontrado.
              </p>
            ) : (
              filtrados.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={cn(
                    'w-full text-left px-3 py-2.5 text-sm hover:bg-accent hover:text-accent-foreground border-b last:border-b-0 flex items-center justify-between gap-2',
                    c.id === value && 'bg-accent',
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
                  {c.id === value && <Check className="h-4 w-4 shrink-0" />}
                </button>
              ))
            )}
          </div>
          {selecionado && (
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => selecionar(null)}>
                Remover centro de custo
              </Button>
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
