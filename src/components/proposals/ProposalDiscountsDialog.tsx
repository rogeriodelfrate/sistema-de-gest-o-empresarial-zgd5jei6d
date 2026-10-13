import React, { useState, useEffect, useMemo } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { formatCurrency } from '@/lib/formatters'
import {
  Percent,
  DollarSign,
  Tag,
  Wrench,
  Package,
  AlertCircle,
  Check,
  RotateCcw,
  Sparkles,
} from 'lucide-react'
import {
  ProposalDiscountState,
  DiscountType,
  calculateProposalTotals,
} from '@/lib/proposalDiscounts'

export interface ProposalDiscountsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  subtotalServicos: number
  subtotalMateriais: number
  initialDiscounts: ProposalDiscountState
  onApply: (discounts: ProposalDiscountState, totalGeralCalculado: number) => void
}

export function ProposalDiscountsDialog({
  open,
  onOpenChange,
  subtotalServicos,
  subtotalMateriais,
  initialDiscounts,
  onApply,
}: ProposalDiscountsDialogProps) {
  // Estado local editável dentro do modal
  const [servicosValor, setServicosValor] = useState<string>('0')
  const [servicosTipo, setServicosTipo] = useState<DiscountType>('percentual')
  const [materiaisValor, setMateriaisValor] = useState<string>('0')
  const [materiaisTipo, setMateriaisTipo] = useState<DiscountType>('percentual')

  // Ao abrir o modal ou mudar valores iniciais, sincronizar estado local
  useEffect(() => {
    if (open) {
      setServicosValor(String(initialDiscounts.desconto_servicos_valor || 0))
      setServicosTipo(initialDiscounts.desconto_servicos_tipo || 'percentual')
      setMateriaisValor(String(initialDiscounts.desconto_materiais_valor || 0))
      setMateriaisTipo(initialDiscounts.desconto_materiais_tipo || 'percentual')
    }
  }, [open, initialDiscounts])

  // Normalização numérica
  const numServicosValor = useMemo(() => {
    const parsed = parseFloat(servicosValor.replace(',', '.'))
    return isNaN(parsed) ? 0 : Math.max(0, parsed)
  }, [servicosValor])

  const numMateriaisValor = useMemo(() => {
    const parsed = parseFloat(materiaisValor.replace(',', '.'))
    return isNaN(parsed) ? 0 : Math.max(0, parsed)
  }, [materiaisValor])

  // Cálculos em tempo real
  const calc = useMemo(() => {
    return calculateProposalTotals(subtotalServicos, subtotalMateriais, {
      desconto_servicos_valor: numServicosValor,
      desconto_servicos_tipo: servicosTipo,
      desconto_materiais_valor: numMateriaisValor,
      desconto_materiais_tipo: materiaisTipo,
    })
  }, [
    subtotalServicos,
    subtotalMateriais,
    numServicosValor,
    servicosTipo,
    numMateriaisValor,
    materiaisTipo,
  ])

  // Validações
  const erroServicos = useMemo(() => {
    if (servicosTipo === 'percentual') {
      if (numServicosValor > 100) return 'O desconto percentual não pode exceder 100%'
    } else {
      if (numServicosValor > subtotalServicos && subtotalServicos > 0) {
        return `O desconto em R$ não pode exceder o subtotal de ${formatCurrency(subtotalServicos)}`
      }
    }
    return null
  }, [servicosTipo, numServicosValor, subtotalServicos])

  const erroMateriais = useMemo(() => {
    if (materiaisTipo === 'percentual') {
      if (numMateriaisValor > 100) return 'O desconto percentual não pode exceder 100%'
    } else {
      if (numMateriaisValor > subtotalMateriais && subtotalMateriais > 0) {
        return `O desconto em R$ não pode exceder o subtotal de ${formatCurrency(subtotalMateriais)}`
      }
    }
    return null
  }, [materiaisTipo, numMateriaisValor, subtotalMateriais])

  const hasErrors = Boolean(erroServicos || erroMateriais)

  const handleApply = () => {
    if (hasErrors) return
    onApply(
      {
        desconto_servicos_valor: numServicosValor,
        desconto_servicos_tipo: servicosTipo,
        desconto_materiais_valor: numMateriaisValor,
        desconto_materiais_tipo: materiaisTipo,
      },
      calc.totalGeral,
    )
    onOpenChange(false)
  }

  const handleClear = () => {
    setServicosValor('0')
    setServicosTipo('percentual')
    setMateriaisValor('0')
    setMateriaisTipo('percentual')
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[95vw] max-w-lg max-h-[92vh] flex flex-col p-4 sm:p-6 overflow-hidden">
        <DialogHeader className="pb-3 border-b border-slate-200">
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg bg-teal-100 text-teal-800 flex items-center justify-center shrink-0">
              <Tag className="h-4 w-4" />
            </div>
            <div>
              <DialogTitle className="text-base font-bold text-slate-900">
                Descontos da Proposta
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Aplique descontos em % ou R$ separados para Serviços e Materiais/Produtos
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto py-3 space-y-4 pr-1">
          {/* BLOCO 1: SERVIÇOS */}
          <div className="rounded-lg border border-slate-200 bg-white p-3.5 sm:p-4 shadow-2xs space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <Wrench className="h-4 w-4 text-teal-700" />
                <span className="font-bold text-slate-900 text-sm">Serviços / Mão de Obra</span>
              </div>
              <Badge
                variant="outline"
                className="text-xs font-mono bg-teal-50 text-teal-900 border-teal-200 font-bold"
              >
                Subtotal: {formatCurrency(subtotalServicos)}
              </Badge>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="desconto-servicos" className="text-xs font-medium text-slate-700">
                  Desconto em Serviços
                </Label>
                {/* Toggle Tipo: % ou R$ */}
                <div className="inline-flex rounded-md border border-slate-300 p-0.5 bg-slate-100">
                  <button
                    type="button"
                    onClick={() => setServicosTipo('percentual')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded transition-colors ${
                      servicosTipo === 'percentual'
                        ? 'bg-white text-teal-900 shadow-2xs border border-slate-200'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Percent className="h-3 w-3" />
                    Percentual (%)
                  </button>
                  <button
                    type="button"
                    onClick={() => setServicosTipo('valor')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded transition-colors ${
                      servicosTipo === 'valor'
                        ? 'bg-white text-teal-900 shadow-2xs border border-slate-200'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <DollarSign className="h-3 w-3" />
                    Reais (R$)
                  </button>
                </div>
              </div>

              <div className="relative">
                <span className="absolute left-3 top-2.5 text-xs font-bold text-slate-400">
                  {servicosTipo === 'percentual' ? '%' : 'R$'}
                </span>
                <Input
                  id="desconto-servicos"
                  type="number"
                  step="any"
                  min="0"
                  max={servicosTipo === 'percentual' ? 100 : subtotalServicos || undefined}
                  value={servicosValor}
                  onChange={(e) => setServicosValor(e.target.value)}
                  placeholder="0"
                  className={`pl-9 font-mono text-sm h-9 ${
                    erroServicos ? 'border-rose-400 focus-visible:ring-rose-400' : ''
                  }`}
                />
              </div>

              {erroServicos && (
                <p className="text-[11px] text-rose-600 flex items-center gap-1 font-medium">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  {erroServicos}
                </p>
              )}

              {/* Resumo em tempo real do bloco */}
              <div className="bg-slate-50 border border-slate-200/80 rounded p-2.5 text-xs space-y-1">
                <div className="flex justify-between text-slate-600">
                  <span>Desconto calculado:</span>
                  <span className="font-mono font-bold text-rose-600">
                    - {formatCurrency(calc.descontoServicosCalculado)}
                    {servicosTipo === 'percentual' &&
                      numServicosValor > 0 &&
                      ` (${numServicosValor}%)`}
                  </span>
                </div>
                <div className="flex justify-between text-slate-900 font-medium pt-1 border-t border-slate-200">
                  <span>Subtotal Líquido de Serviços:</span>
                  <span className="font-mono font-bold text-teal-800">
                    {formatCurrency(calc.liquidoServicos)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* BLOCO 2: MATERIAIS / PRODUTOS */}
          <div className="rounded-lg border border-slate-200 bg-white p-3.5 sm:p-4 shadow-2xs space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-2">
                <Package className="h-4 w-4 text-blue-700" />
                <span className="font-bold text-slate-900 text-sm">Produtos & Materiais</span>
              </div>
              <Badge
                variant="outline"
                className="text-xs font-mono bg-blue-50 text-blue-900 border-blue-200 font-bold"
              >
                Subtotal: {formatCurrency(subtotalMateriais)}
              </Badge>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="desconto-materiais" className="text-xs font-medium text-slate-700">
                  Desconto em Materiais
                </Label>
                {/* Toggle Tipo: % ou R$ */}
                <div className="inline-flex rounded-md border border-slate-300 p-0.5 bg-slate-100">
                  <button
                    type="button"
                    onClick={() => setMateriaisTipo('percentual')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded transition-colors ${
                      materiaisTipo === 'percentual'
                        ? 'bg-white text-blue-900 shadow-2xs border border-slate-200'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Percent className="h-3 w-3" />
                    Percentual (%)
                  </button>
                  <button
                    type="button"
                    onClick={() => setMateriaisTipo('valor')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded transition-colors ${
                      materiaisTipo === 'valor'
                        ? 'bg-white text-blue-900 shadow-2xs border border-slate-200'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <DollarSign className="h-3 w-3" />
                    Reais (R$)
                  </button>
                </div>
              </div>

              <div className="relative">
                <span className="absolute left-3 top-2.5 text-xs font-bold text-slate-400">
                  {materiaisTipo === 'percentual' ? '%' : 'R$'}
                </span>
                <Input
                  id="desconto-materiais"
                  type="number"
                  step="any"
                  min="0"
                  max={materiaisTipo === 'percentual' ? 100 : subtotalMateriais || undefined}
                  value={materiaisValor}
                  onChange={(e) => setMateriaisValor(e.target.value)}
                  placeholder="0"
                  className={`pl-9 font-mono text-sm h-9 ${
                    erroMateriais ? 'border-rose-400 focus-visible:ring-rose-400' : ''
                  }`}
                />
              </div>

              {erroMateriais && (
                <p className="text-[11px] text-rose-600 flex items-center gap-1 font-medium">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                  {erroMateriais}
                </p>
              )}

              {/* Resumo em tempo real do bloco */}
              <div className="bg-slate-50 border border-slate-200/80 rounded p-2.5 text-xs space-y-1">
                <div className="flex justify-between text-slate-600">
                  <span>Desconto calculado:</span>
                  <span className="font-mono font-bold text-rose-600">
                    - {formatCurrency(calc.descontoMateriaisCalculado)}
                    {materiaisTipo === 'percentual' &&
                      numMateriaisValor > 0 &&
                      ` (${numMateriaisValor}%)`}
                  </span>
                </div>
                <div className="flex justify-between text-slate-900 font-medium pt-1 border-t border-slate-200">
                  <span>Subtotal Líquido de Materiais:</span>
                  <span className="font-mono font-bold text-blue-800">
                    {formatCurrency(calc.liquidoMateriais)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* QUADRO TOTALIZADOR FINAL */}
          <div className="rounded-lg bg-gradient-to-r from-slate-900 to-blue-950 text-white p-3.5 sm:p-4 shadow-sm border border-slate-800 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-300">
              <span className="flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-amber-400" />
                Subtotal Bruto Total:
              </span>
              <span className="font-mono font-semibold">
                {formatCurrency(subtotalServicos + subtotalMateriais)}
              </span>
            </div>

            {calc.totalDescontos > 0 && (
              <div className="flex items-center justify-between text-xs text-rose-300 font-medium">
                <span>Total de Descontos Concedidos:</span>
                <span className="font-mono font-bold">- {formatCurrency(calc.totalDescontos)}</span>
              </div>
            )}

            <div className="pt-2 border-t border-slate-700 flex items-center justify-between">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-amber-400 block">
                  Total Geral Recalculado
                </span>
                <span className="text-[10px] text-slate-400">
                  (Serviços Líquidos + Materiais Líquidos)
                </span>
              </div>
              <span className="text-lg sm:text-xl font-black font-mono text-white">
                {formatCurrency(calc.totalGeral)}
              </span>
            </div>
          </div>
        </div>

        <DialogFooter className="pt-3 border-t border-slate-200 gap-2 sm:gap-0 flex-col-reverse sm:flex-row">
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleClear}
              className="text-xs text-slate-500 hover:text-slate-800"
              title="Zerar descontos"
            >
              <RotateCcw className="h-3.5 w-3.5 mr-1" />
              Zerar Descontos
            </Button>
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto sm:ml-auto">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
              className="text-xs flex-1 sm:flex-initial"
            >
              Cancelar
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={hasErrors}
              onClick={handleApply}
              className="text-xs bg-slate-900 hover:bg-slate-800 text-white font-semibold flex-1 sm:flex-initial"
            >
              <Check className="h-3.5 w-3.5 mr-1 text-emerald-400" />
              Aplicar Descontos
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default ProposalDiscountsDialog
