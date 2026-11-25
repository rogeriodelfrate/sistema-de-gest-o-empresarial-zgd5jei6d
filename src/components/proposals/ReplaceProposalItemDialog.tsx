import React, { useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ProductModel } from '@/types/erp'
import { ProductCombobox } from '@/components/products/ProductCombobox'
import { Repeat, ArrowRightLeft, Package, Wrench, AlertCircle } from 'lucide-react'

interface ReplaceProposalItemDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  currentItemName: string
  currentItemTipo?: 'produto' | 'servico'
  positionIndex: number
  environmentName: string
  products: ProductModel[]
  allProducts?: ProductModel[]
  onConfirmReplace: (newProduct: ProductModel) => void
}

export function ReplaceProposalItemDialog({
  open,
  onOpenChange,
  currentItemName,
  currentItemTipo = 'produto',
  positionIndex,
  environmentName,
  products,
  allProducts,
  onConfirmReplace,
}: ReplaceProposalItemDialogProps) {
  const [selectedProductId, setSelectedProductId] = useState<string>('')
  const [activeTab, setActiveTab] = useState<'produtos' | 'servicos'>(
    currentItemTipo === 'servico' ? 'servicos' : 'produtos',
  )

  const pool = allProducts && allProducts.length > 0 ? allProducts : products
  const selectedProduct = pool.find((p) => p.id === selectedProductId) || null

  const physicalProducts = pool.filter((p) => p.tipo !== 'Serviço')
  const serviceProducts = pool.filter((p) => p.tipo === 'Serviço')

  const activeCatalog = activeTab === 'servicos' ? serviceProducts : physicalProducts

  const handleClose = () => {
    setSelectedProductId('')
    onOpenChange(false)
  }

  const handleConfirm = () => {
    if (!selectedProduct) return
    onConfirmReplace(selectedProduct)
    handleClose()
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange} modal={false}>
      <DialogContent
        className="max-w-lg w-[95vw] p-5 sm:p-6 bg-white border-slate-200 shadow-xl rounded-xl"
        onPointerDownOutside={(e) => e.preventDefault()}
      >
        <DialogHeader className="pb-3 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <div className="h-9 w-9 rounded-lg bg-teal-50 border border-teal-200 flex items-center justify-center text-teal-700 shrink-0">
              <ArrowRightLeft className="h-4 w-4" />
            </div>
            <div>
              <DialogTitle className="text-base font-bold text-slate-900">
                Trocar Item da Posição #{positionIndex + 1}
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500">
                Substitua este equipamento ou serviço mantendo exatamente sua posição na proposta em{' '}
                <strong className="text-slate-700 font-semibold">{environmentName}</strong>.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {/* Correção: o ProductCombobox portaliza a lista para o document.body, FORA do DialogContent
            do Radix. Em modo modal o Radix trava o body (pointer-events:none) e trata o clique na
            lista como "fora do diálogo" — o item nunca ficava selecionado e o botão Confirmar
            nunca habilitava ("o botão de trocar item não funciona"). Dialog não-modal + prevenção
            do fechamento por clique externo mantém a escolha funcionando; Escape continua fechando. */}
        <div className="space-y-4 py-2">
          {/* Card do item atual */}
          <div className="p-3 bg-slate-50 rounded-lg border border-slate-200 space-y-1">
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
              <span>Item Atual a ser Substituído</span>
              <Badge
                variant="outline"
                className={`text-[9px] px-1.5 py-0.2 uppercase border ${
                  currentItemTipo === 'servico'
                    ? 'border-purple-300 text-purple-800 bg-purple-50'
                    : 'border-teal-300 text-teal-800 bg-teal-50'
                }`}
              >
                {currentItemTipo === 'servico' ? 'Serviço' : 'Produto'}
              </Badge>
            </div>
            <p className="text-xs font-bold text-slate-900 leading-snug line-clamp-2">
              {currentItemName || 'Item sem nome'}
            </p>
          </div>

          {/* Abas de tipo de catálogo: Produtos Físicos vs Serviços */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-700">Escolha o Novo Item:</span>
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('produtos')
                    setSelectedProductId('')
                  }}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-all ${
                    activeTab === 'produtos'
                      ? 'bg-teal-700 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Package className="h-3 w-3" />
                  <span>Produto Físico</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('servicos')
                    setSelectedProductId('')
                  }}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-all ${
                    activeTab === 'servicos'
                      ? 'bg-purple-700 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Wrench className="h-3 w-3" />
                  <span>Serviço</span>
                </button>
              </div>
            </div>

            {/* Combobox de seleção do novo item */}
            <div className="pt-1">
              <ProductCombobox
                products={activeCatalog}
                allProducts={activeCatalog}
                onSelectProduct={(pId) => setSelectedProductId(pId)}
                placeholder={
                  activeTab === 'servicos'
                    ? 'Buscar novo serviço para esta posição...'
                    : 'Buscar novo produto/equipamento para esta posição...'
                }
                className="w-full max-w-none"
                autoClearOnSelect={false}
                selectedId={selectedProductId}
              />
            </div>
          </div>

          {/* Feedback do novo item selecionado */}
          {selectedProduct ? (
            <div className="p-3 bg-teal-50/70 border border-teal-200 rounded-lg space-y-1.5 animate-in fade-in-50">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-teal-900 uppercase">
                  Novo item selecionado:
                </span>
                <span className="font-mono text-xs font-bold text-teal-800">
                  {selectedProduct.preco_venda
                    ? `R$ ${selectedProduct.preco_venda.toFixed(2)}`
                    : 'R$ 0,00'}
                </span>
              </div>
              <p className="text-xs font-semibold text-slate-900 leading-snug">
                {selectedProduct.nome}
              </p>
              <div className="flex items-center gap-2 pt-1 text-[11px] text-slate-500">
                <span>
                  Unidade: <strong>{selectedProduct.unidade_medida || 'UN'}</strong>
                </span>
                {selectedProduct.codigo && (
                  <span>
                    • Cód: <strong className="font-mono">{selectedProduct.codigo}</strong>
                  </span>
                )}
              </div>
            </div>
          ) : (
            <div className="p-3 bg-amber-50/70 border border-amber-200/80 rounded-lg text-xs text-amber-900 flex items-start gap-2">
              <AlertCircle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
              <span>
                A posição <strong>#{positionIndex + 1}</strong> será mantida. A quantidade e os
                valores poderão ser ajustados diretamente no card após a substituição.
              </span>
            </div>
          )}
        </div>

        <DialogFooter className="pt-3 border-t border-slate-100 flex-row justify-end gap-2">
          <Button type="button" variant="outline" size="sm" onClick={handleClose}>
            Cancelar
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={!selectedProduct}
            onClick={handleConfirm}
            className="bg-teal-700 hover:bg-teal-800 text-white font-semibold"
          >
            Confirmar Troca de Item
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
