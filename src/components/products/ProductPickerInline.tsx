import React, { useState, useMemo, useRef } from 'react'
import { ProductModel } from '@/types/erp'
import { formatCurrency } from '@/lib/formatters'
import { Input } from '@/components/ui/input'
import { Check, X, Search, Package, Wrench } from 'lucide-react'
import { cn } from '@/lib/utils'
import { SafeProductImage } from '@/components/products/SafeProductImage'
import { matchProductSearch } from '@/lib/productSearch'
import { compareStringsPtBr } from '@/lib/sortUtils'

export interface ProductPickerInlineProps {
  products: ProductModel[]
  selectedId?: string
  onSelectProduct: (productId: string) => void
  placeholder?: string
  disabled?: boolean
  className?: string
  maxHeight?: string
}

/**
 * ProductPickerInline:
 * Componente de seleção de produtos estritamente contido (INLINE) na árvore React,
 * desenhado especificamente para uso dentro de Radix Dialogs, sheets ou modais.
 *
 * Características estruturais:
 * 1. ZERO portais (não usa createPortal para document.body).
 * 2. ZERO document listeners (sem listeners globais de mousedown/pointerdown fora).
 * 3. A lista de resultados é renderizada como um <ul> normal logo abaixo do input de busca.
 * 4. A seleção ocorre diretamente no onClick (com suporte a toque).
 *
 * Isso torna ESTRUTURALMENTE IMPOSSÍVEL que o Radix Dialog ou o FocusScope
 * interpretem o clique em um item de produto como "clique fora do modal" ou perda de foco.
 */
export function ProductPickerInline({
  products,
  selectedId,
  onSelectProduct,
  placeholder = 'Pesquise por nome, código, fabricante, NCM ou referência...',
  disabled = false,
  className,
  maxHeight = 'max-h-64',
}: ProductPickerInlineProps) {
  const [searchTerm, setSearchTerm] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  // Filtragem com normalização avançada multi-termo
  const filteredProducts = useMemo(() => {
    const term = searchTerm.trim()
    if (!term) return products

    const matches = products.filter((p) => matchProductSearch(p, term))

    // Relevância: termo exato no início vem primeiro
    const normalizedTerm = term
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')

    return [...matches].sort((a, b) => {
      const aName = (a.nome || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
      const bName = (b.nome || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
      const aStarts = aName.startsWith(normalizedTerm)
      const bStarts = bName.startsWith(normalizedTerm)
      if (aStarts && !bStarts) return -1
      if (!aStarts && bStarts) return 1
      return compareStringsPtBr(a.nome || '', b.nome || '')
    })
  }, [products, searchTerm])

  const handleClear = () => {
    setSearchTerm('')
    inputRef.current?.focus()
  }

  const handleSelect = (productId: string) => {
    onSelectProduct(productId)
  }

  return (
    <div className={cn('w-full flex flex-col gap-2', className)}>
      {/* Campo de Busca Inline */}
      <div className="relative flex items-center">
        <Search className="absolute left-2.5 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
        <Input
          ref={inputRef}
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder={placeholder}
          disabled={disabled}
          className="h-9 pl-8 pr-8 text-xs bg-white font-medium border-slate-300 focus-visible:ring-blue-900"
          autoComplete="off"
        />
        {searchTerm && !disabled && (
          <button
            type="button"
            onClick={handleClear}
            className="absolute right-2 p-1 text-slate-400 hover:text-slate-600 rounded transition-colors"
            title="Limpar busca"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Barra de status de resultados */}
      <div className="px-1 flex items-center justify-between text-[11px] text-slate-500">
        <span>
          {searchTerm.trim() ? (
            <>
              Resultados para &ldquo;<strong>{searchTerm.trim()}</strong>&rdquo;:{' '}
              {filteredProducts.length} item(ns)
            </>
          ) : (
            <>Total no catálogo: {products.length} item(ns) (role para ver mais)</>
          )}
        </span>
        {searchTerm && (
          <button
            type="button"
            onClick={handleClear}
            className="text-blue-700 hover:underline text-[10px]"
          >
            Limpar filtro
          </button>
        )}
      </div>

      {/* Lista Inline de Resultados (estritamente dentro do fluxo da página, sem portal) */}
      <div
        className={cn(
          'w-full border border-slate-200 rounded-md bg-white overflow-y-auto divide-y divide-slate-100 shadow-inner',
          maxHeight,
        )}
      >
        {filteredProducts.length === 0 ? (
          <div className="p-6 text-center text-slate-500 space-y-1">
            <Package className="h-8 w-8 mx-auto text-slate-300 stroke-1" />
            <p className="text-xs font-semibold text-slate-700">Nenhum produto encontrado</p>
            <p className="text-[11px] text-slate-400">
              Tente buscar por outro termo, código interno, NCM ou descrição.
            </p>
          </div>
        ) : (
          <ul className="p-1 space-y-0.5 list-none m-0">
            {filteredProducts.map((p) => {
              const isSelected = selectedId === p.id
              const isServico = p.tipo === 'Serviço'

              return (
                <li key={p.id}>
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => handleSelect(p.id)}
                    className={cn(
                      'w-full text-left px-2.5 py-2 rounded-md flex items-center justify-between gap-3 transition-colors cursor-pointer group',
                      isSelected
                        ? 'bg-blue-100/80 border border-blue-400 text-blue-950 font-medium'
                        : 'hover:bg-blue-50/70 border border-transparent text-slate-700',
                      disabled && 'opacity-50 cursor-not-allowed',
                    )}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 flex-1">
                      {p.foto_url ? (
                        <SafeProductImage
                          src={p.foto_url}
                          alt={p.nome}
                          className="h-8 w-8 rounded border border-slate-200 object-cover shrink-0"
                          fallbackClassName="h-8 w-8 rounded bg-slate-100 border border-slate-200 flex items-center justify-center shrink-0"
                          iconSize="sm"
                        />
                      ) : (
                        <div
                          className={cn(
                            'h-8 w-8 rounded flex items-center justify-center shrink-0 border text-[10px] font-bold',
                            isServico
                              ? 'bg-amber-50 border-amber-200 text-amber-800'
                              : 'bg-blue-50 border-blue-200 text-blue-800',
                          )}
                        >
                          {isServico ? (
                            <Wrench className="h-3.5 w-3.5" />
                          ) : (
                            <Package className="h-3.5 w-3.5" />
                          )}
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono text-[11px] font-bold text-slate-900 group-hover:text-blue-900">
                            #{p.codigo || 'S/C'}
                          </span>
                          <span className="text-[9px] px-1.5 py-0.2 rounded font-sans uppercase font-semibold text-slate-500 bg-slate-100">
                            {isServico ? 'Serviço' : 'Produto'}
                          </span>
                          {p.ncm && (
                            <span className="font-mono text-[10px] text-slate-500">
                              NCM: {p.ncm}
                            </span>
                          )}
                          {p.fabricante && (
                            <span className="text-[10px] text-slate-500 italic">
                              · {p.fabricante}
                            </span>
                          )}
                        </div>
                        <div
                          className="text-xs text-slate-800 font-medium truncate mt-0.5"
                          title={p.nome}
                        >
                          {p.nome}
                        </div>
                        {p.descricao && p.descricao !== p.nome && (
                          <div className="text-[10px] text-slate-400 truncate mt-0.5">
                            {p.descricao}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right">
                        <div className="font-mono font-bold text-blue-900 text-xs">
                          {formatCurrency(p.preco_venda || 0)}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {p.unidade_medida || (isServico ? 'SV' : 'UN')}
                        </div>
                      </div>

                      {isSelected ? (
                        <div className="h-5 w-5 rounded-full bg-blue-900 text-white flex items-center justify-center shrink-0">
                          <Check className="h-3.5 w-3.5" />
                        </div>
                      ) : (
                        <div className="h-5 w-5 rounded-full border border-slate-300 group-hover:border-blue-500 shrink-0" />
                      )}
                    </div>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}
