import React, { useState, useEffect } from 'react'
import { ProductModel } from '@/types/erp'
import { formatCurrency } from '@/lib/formatters'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { AlertCircle, CheckCircle2, Combine, Loader2, ShieldAlert } from 'lucide-react'
import {
  analyzeProductsMerge,
  executeProductsMerge,
  MergeProductsAnalysis,
} from '@/services/productMergeService'

interface ProductMergeDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  selectedProducts: ProductModel[]
  onSuccess: () => void
}

export function ProductMergeDialog({
  open,
  onOpenChange,
  selectedProducts,
  onSuccess,
}: ProductMergeDialogProps) {
  const [targetId, setTargetId] = useState<string>('')
  const [analyzing, setAnalyzing] = useState(false)
  const [analysis, setAnalysis] = useState<MergeProductsAnalysis | null>(null)
  const [merging, setMerging] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  // Quando abre ou muda a seleção, inicializa o target com o primeiro produto
  useEffect(() => {
    if (open && selectedProducts.length >= 2) {
      const initialTarget = selectedProducts[0].id
      setTargetId(initialTarget)
      runAnalysis(initialTarget)
    } else {
      setAnalysis(null)
      setErrorMsg(null)
    }
  }, [open, selectedProducts])

  const runAnalysis = async (tId: string) => {
    setAnalyzing(true)
    setErrorMsg(null)
    try {
      const dupIds = selectedProducts.map((p) => p.id).filter((id) => id !== tId)
      const res = await analyzeProductsMerge(tId, dupIds)
      setAnalysis(res)
    } catch (err: any) {
      console.error(err)
      setErrorMsg(err?.message || 'Erro ao analisar dependências dos itens.')
    } finally {
      setAnalyzing(false)
    }
  }

  const handleSelectTarget = (id: string) => {
    setTargetId(id)
    runAnalysis(id)
  }

  const handleConfirmMerge = async () => {
    if (!targetId) return
    const dupIds = selectedProducts.map((p) => p.id).filter((id) => id !== targetId)
    if (dupIds.length === 0) return

    setMerging(true)
    setErrorMsg(null)
    try {
      await executeProductsMerge(targetId, dupIds)
      onSuccess()
      onOpenChange(false)
    } catch (err: any) {
      console.error(err)
      setErrorMsg(err?.message || 'Falha ao executar a mescla. Nada foi alterado.')
    } finally {
      setMerging(false)
    }
  }

  const targetProduct = selectedProducts.find((p) => p.id === targetId)
  const otherProducts = selectedProducts.filter((p) => p.id !== targetId)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <Combine className="h-5 w-5 text-teal-700" />
            <DialogTitle className="text-base font-bold text-slate-900">
              Juntar Itens Repetidos (Deduplicação)
            </DialogTitle>
          </div>
          <DialogDescription className="text-xs text-slate-500">
            Funda os itens selecionados em um único registro definitivo. Todas as referências em
            orçamentos, propostas, ordens de serviço, notas e movimentações de estoque serão
            reatribuídas com segurança ao item escolhido, e os duplicados serão removidos.
          </DialogDescription>
        </DialogHeader>

        {errorMsg && (
          <div className="p-3 bg-red-50 border border-red-200 rounded-md text-xs text-red-800 flex items-start gap-2">
            <AlertCircle className="h-4 w-4 text-red-600 mt-0.5 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="space-y-4 pt-1">
          {/* Passo 1: Escolha do registro sobrevivente */}
          <div className="space-y-2">
            <Label className="text-xs font-bold text-slate-800">
              1. Selecione qual registro irá SOBREVIVER (dados principais que prevalecem):
            </Label>
            <RadioGroup value={targetId} onValueChange={handleSelectTarget} className="space-y-2">
              {selectedProducts.map((p) => {
                const isSelected = p.id === targetId
                return (
                  <label
                    key={p.id}
                    htmlFor={`target-${p.id}`}
                    className={`flex items-start gap-3 p-3 rounded-lg border cursor-pointer transition-colors ${
                      isSelected
                        ? 'border-teal-600 bg-teal-50/50 shadow-xs'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <RadioGroupItem value={p.id} id={`target-${p.id}`} className="mt-1" />
                    <div className="flex-1 min-w-0 text-xs space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-900 truncate">{p.nome}</span>
                        {isSelected && (
                          <Badge className="bg-teal-700 text-white text-[10px] shrink-0">
                            Sobrevivente
                          </Badge>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-500 text-[11px]">
                        <span>
                          Código: <strong className="font-mono text-slate-700">{p.codigo}</strong>
                        </span>
                        <span>
                          Tipo: <strong>{p.tipo}</strong>
                        </span>
                        <span>
                          Preço Venda:{' '}
                          <strong className="text-teal-800">
                            {formatCurrency(p.preco_venda || 0)}
                          </strong>
                        </span>
                        {p.unidade && (
                          <span>
                            Unidade: <strong>{p.unidade}</strong>
                          </span>
                        )}
                        {p.ncm && (
                          <span>
                            NCM: <strong className="font-mono">{p.ncm}</strong>
                          </span>
                        )}
                      </div>
                    </div>
                  </label>
                )
              })}
            </RadioGroup>
          </div>

          {/* Passo 2: O que será mesclado e reatribuído */}
          <div className="space-y-2 pt-2 border-t border-slate-100">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-bold text-slate-800">
                2. Vínculos que serão transferidos para o sobrevivente:
              </Label>
              {analyzing && (
                <span className="text-[11px] text-slate-500 flex items-center gap-1">
                  <Loader2 className="h-3 w-3 animate-spin text-teal-600" /> Analisando...
                </span>
              )}
            </div>

            {analysis ? (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs space-y-2">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div className="bg-white p-2 rounded border border-slate-100">
                    <span className="text-[10px] text-slate-500 block">Itens em Orçamentos</span>
                    <strong className="text-slate-900 font-mono text-sm">
                      {analysis.quoteItemsCount}
                    </strong>
                  </div>
                  <div className="bg-white p-2 rounded border border-slate-100">
                    <span className="text-[10px] text-slate-500 block">
                      Itens em Ordens de Serviço
                    </span>
                    <strong className="text-slate-900 font-mono text-sm">
                      {analysis.serviceOrderItemsCount}
                    </strong>
                  </div>
                  <div className="bg-white p-2 rounded border border-slate-100">
                    <span className="text-[10px] text-slate-500 block">Movimentos de Estoque</span>
                    <strong className="text-slate-900 font-mono text-sm">
                      {analysis.stockMovementsCount}
                    </strong>
                  </div>
                  <div className="bg-white p-2 rounded border border-slate-100">
                    <span className="text-[10px] text-slate-500 block">Itens em Faturas/Notas</span>
                    <strong className="text-slate-900 font-mono text-sm">
                      {analysis.invoiceItemsCount}
                    </strong>
                  </div>
                </div>

                <div className="text-[11px] text-slate-600 pt-1 border-t border-slate-200/60 flex items-center justify-between">
                  <span>
                    Total de referências encontradas:{' '}
                    <strong>{analysis.totalReferencesCount}</strong>
                  </span>
                  <span>
                    Itens que serão apagados: <strong>{otherProducts.length}</strong>
                  </span>
                </div>
              </div>
            ) : (
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-500 text-center">
                Aguardando análise dos vínculos...
              </div>
            )}
          </div>

          {/* Regras de Prevalência e Proteção Atômica */}
          <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-lg text-xs space-y-1.5 text-amber-900">
            <div className="font-semibold flex items-center gap-1.5">
              <ShieldAlert className="h-4 w-4 text-amber-700 shrink-0" />
              Regras Importantes de Integridade:
            </div>
            <ul className="list-disc pl-5 space-y-0.5 text-[11px] text-amber-800">
              <li>
                <strong>Divergência de preço e unidade:</strong> Prevalecem os valores e dados do
                item sobrevivente (<strong>{targetProduct?.nome}</strong>).
              </li>
              <li>
                <strong>Proteção contra falha no meio:</strong> Se houver erro durante a atualização
                das referências, a operação é interrompida imediatamente e{' '}
                <strong>nada será apagado</strong>.
              </li>
            </ul>
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-0 pt-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={merging}
            className="text-xs"
          >
            Cancelar
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleConfirmMerge}
            disabled={merging || !targetId || analyzing || selectedProducts.length < 2}
            className="bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold"
          >
            {merging ? (
              <>
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> Fundindo itens...
              </>
            ) : (
              <>
                <Combine className="mr-1.5 h-3.5 w-3.5" /> Juntar Itens Repetidos
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
