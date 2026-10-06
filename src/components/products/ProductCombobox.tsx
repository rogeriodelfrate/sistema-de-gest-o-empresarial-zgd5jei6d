import React, { useState, useRef, useEffect, useId, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { ProductModel } from '@/types/erp'
import { formatCurrency } from '@/lib/formatters'
import { Input } from '@/components/ui/input'
import { ChevronDown, Check, X, Search, Package, Wrench } from 'lucide-react'
import { cn } from '@/lib/utils'
import { SafeProductImage } from '@/components/products/SafeProductImage'

export interface ProductComboboxProps {
  products: ProductModel[]
  allProducts?: ProductModel[]
  onSelectProduct: (productId: string) => void
  placeholder?: string
  disabled?: boolean
  className?: string
  autoClearOnSelect?: boolean
  selectedId?: string
  // Opcional: ação extra ao topo da lista, como inserção manual
  extraAction?: {
    label: string
    onSelect: () => void
  }
}

export function ProductCombobox({
  products,
  allProducts,
  onSelectProduct,
  placeholder = '+ Incluir item deste grupo...',
  disabled = false,
  className,
  autoClearOnSelect = true,
  selectedId,
  extraAction,
}: ProductComboboxProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [searchFilter, setSearchFilter] = useState('')
  const [showAllCatalog, setShowAllCatalog] = useState(false)
  const [coords, setCoords] = useState<{ top: number; left: number; width: number }>({
    top: 0,
    left: 0,
    width: 0,
  })
  const containerRef = useRef<HTMLDivElement>(null)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listboxId = useId()

  const selectedProduct = useMemo(() => {
    if (!selectedId) return null
    return products.find((p) => p.id === selectedId) || null
  }, [products, selectedId])

  // Se for controlado por selectedId e não estiver digitando, sincroniza o texto quando abre ou fecha
  useEffect(() => {
    if (!autoClearOnSelect && selectedProduct && !isOpen) {
      setSearchFilter(selectedProduct.nome)
    }
  }, [selectedProduct, autoClearOnSelect, isOpen])

  // Atualiza coordenadas para posicionamento flutuante via portal (livre de overflow-hidden)
  const updatePosition = () => {
    if (containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect()
      setCoords({
        top: rect.bottom + window.scrollY,
        left: rect.left + window.scrollX,
        width: rect.width,
      })
    }
  }

  useEffect(() => {
    if (isOpen) {
      updatePosition()
      const handleResizeOrScroll = () => updatePosition()
      window.addEventListener('resize', handleResizeOrScroll)
      window.addEventListener('scroll', handleResizeOrScroll, true)
      return () => {
        window.removeEventListener('resize', handleResizeOrScroll)
        window.removeEventListener('scroll', handleResizeOrScroll, true)
      }
    }
  }, [isOpen])

  // Fecha dropdown ao clicar fora (considera container e portal)
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Node
      const inContainer = containerRef.current && containerRef.current.contains(target)
      const inDropdown = dropdownRef.current && dropdownRef.current.contains(target)
      if (!inContainer && !inDropdown) {
        setIsOpen(false)
        if (autoClearOnSelect) {
          setSearchFilter('')
        } else if (selectedProduct) {
          setSearchFilter(selectedProduct.nome)
        }
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [autoClearOnSelect, selectedProduct])

  // Fecha dropdown ao pressionar Escape
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsOpen(false)
        if (autoClearOnSelect) {
          setSearchFilter('')
        } else if (selectedProduct) {
          setSearchFilter(selectedProduct.nome)
        }
      }
    }
    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown)
      return () => {
        document.removeEventListener('keydown', handleKeyDown)
      }
    }
  }, [isOpen, autoClearOnSelect, selectedProduct])

  // Base de produtos: produtos do grupo ou catálogo completo se solicitado
  const sourceProducts = useMemo(() => {
    if (showAllCatalog && allProducts && allProducts.length > 0) {
      return allProducts
    }
    return products
  }, [showAllCatalog, allProducts, products])

  // Filtragem multi-termos em tempo real (substring parcial em nome, código, fabricante, descrição)
  const filteredProducts = useMemo(() => {
    const term = searchFilter.trim().toLowerCase()
    if (!term) return sourceProducts

    // Permite que o usuário digite múltiplas palavras parciais (ex: "cftv intelbras", "cabo rede", "manut preventiva")
    const searchTokens = term.split(/\s+/).filter(Boolean)

    return sourceProducts.filter((p) => {
      const codeStr = (p.codigo || '').toLowerCase()
      const nameStr = (p.nome || '').toLowerCase()
      const brandStr = (p.fabricante || '').toLowerCase()
      const descStr = (p.descricao || '').toLowerCase()
      const typeStr = (p.tipo || '').toLowerCase()

      // Cada token deve casar com pelo menos um dos campos
      return searchTokens.every(
        (token) =>
          codeStr.includes(token) ||
          nameStr.includes(token) ||
          brandStr.includes(token) ||
          descStr.includes(token) ||
          typeStr.includes(token),
      )
    })
  }, [sourceProducts, searchFilter])

  // Identifica se há itens no catálogo global que atendem à busca atual
  const countInAllCatalog = useMemo(() => {
    if (!allProducts || allProducts.length === 0 || !searchFilter.trim()) return 0
    const term = searchFilter.trim().toLowerCase()
    const searchTokens = term.split(/\s+/).filter(Boolean)
    return allProducts.filter((p) => {
      const codeStr = (p.codigo || '').toLowerCase()
      const nameStr = (p.nome || '').toLowerCase()
      const brandStr = (p.fabricante || '').toLowerCase()
      const descStr = (p.descricao || '').toLowerCase()
      const typeStr = (p.tipo || '').toLowerCase()

      return searchTokens.every(
        (token) =>
          codeStr.includes(token) ||
          nameStr.includes(token) ||
          brandStr.includes(token) ||
          descStr.includes(token) ||
          typeStr.includes(token),
      )
    }).length
  }, [allProducts, searchFilter])

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearchFilter(e.target.value)
    if (!isOpen) {
      setIsOpen(true)
    }
  }

  const handleSelect = (productId: string) => {
    onSelectProduct(productId)
    if (autoClearOnSelect) {
      setSearchFilter('')
      setShowAllCatalog(false)
    } else {
      const pool = allProducts || products
      const prod = pool.find((p) => p.id === productId)
      if (prod) {
        setSearchFilter(prod.nome)
      }
    }
    setIsOpen(false)
  }

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation()
    setSearchFilter('')
    setShowAllCatalog(false)
    if (selectedId && !autoClearOnSelect) {
      onSelectProduct('')
    }
    inputRef.current?.focus()
  }

  return (
    <div ref={containerRef} className={cn('relative w-full max-w-md', className)}>
      <div className="relative flex items-center">
        <Search className="absolute left-2.5 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
        <Input
          ref={inputRef}
          type="text"
          value={searchFilter}
          onChange={handleInputChange}
          onFocus={() => setIsOpen(true)}
          onClick={() => {
            if (!disabled && !isOpen) {
              setIsOpen(true)
            }
          }}
          placeholder={selectedProduct && !autoClearOnSelect ? selectedProduct.nome : placeholder}
          disabled={disabled}
          className="h-8 pl-8 pr-14 text-xs bg-white font-medium shadow-2xs border-slate-200 focus-visible:ring-teal-600"
          aria-expanded={isOpen}
          aria-controls={listboxId}
          aria-autocomplete="list"
        />

        <div className="absolute right-1 flex items-center gap-0.5">
          {searchFilter && !disabled && (
            <button
              type="button"
              onClick={handleClear}
              className="p-1 text-slate-400 hover:text-slate-600 rounded transition-colors"
              title="Limpar busca"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => !disabled && setIsOpen((prev) => !prev)}
            disabled={disabled}
            className="p-1 text-slate-400 hover:text-slate-600 rounded transition-colors"
            title="Alternar lista de produtos"
            tabIndex={-1}
          >
            <ChevronDown
              className={cn(
                'h-3.5 w-3.5 transition-transform duration-200',
                isOpen && 'transform rotate-180 text-teal-700',
              )}
            />
          </button>
        </div>
      </div>

      {isOpen &&
        !disabled &&
        createPortal(
          <div
            ref={dropdownRef}
            id={listboxId}
            role="listbox"
            style={{
              position: 'absolute',
              top: `${coords.top + 4}px`,
              left: `${coords.left}px`,
              width: `${Math.max(coords.width, 320)}px`,
              zIndex: 9999,
            }}
            className="max-h-72 overflow-y-auto rounded-md border border-slate-200 bg-white p-1 text-xs shadow-2xl animate-in fade-in-0 zoom-in-95 duration-100"
          >
            <div className="px-2.5 py-1.5 text-[10px] font-semibold text-slate-400 uppercase tracking-wider border-b border-slate-100 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Search className="h-3 w-3 text-slate-400" /> Itens encontrados (
                {filteredProducts.length})
              </span>
              <span className="text-slate-400 font-normal">Filtro em tempo real</span>
            </div>

            {extraAction && (
              <div className="p-1 border-b border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    extraAction.onSelect()
                    setIsOpen(false)
                    if (autoClearOnSelect) setSearchFilter('')
                  }}
                  className="w-full text-left px-2.5 py-1.5 rounded flex items-center gap-2 text-xs font-semibold text-blue-900 bg-blue-50/70 hover:bg-blue-100 transition-colors"
                >
                  <span>{extraAction.label}</span>
                </button>
              </div>
            )}

            {allProducts &&
              allProducts.length > products.length &&
              !showAllCatalog &&
              searchFilter &&
              filteredProducts.length > 0 && (
                <div className="px-2.5 py-1 bg-slate-50 border-b border-slate-100 flex items-center justify-between text-[11px]">
                  <span className="text-slate-500">Recorte do grupo ativo</span>
                  <button
                    type="button"
                    onClick={() => setShowAllCatalog(true)}
                    className="text-teal-700 hover:text-teal-900 font-semibold underline"
                  >
                    Ver todo o catálogo ({countInAllCatalog})
                  </button>
                </div>
              )}

            {showAllCatalog && (
              <div className="px-2.5 py-1 bg-teal-50/70 border-b border-teal-100 flex items-center justify-between text-[11px] text-teal-900">
                <span className="font-semibold">Exibindo catálogo completo</span>
                <button
                  type="button"
                  onClick={() => setShowAllCatalog(false)}
                  className="text-teal-700 hover:text-teal-950 underline font-medium"
                >
                  Voltar ao recorte do grupo
                </button>
              </div>
            )}

            {filteredProducts.length === 0 ? (
              <div className="p-4 text-center text-slate-500 space-y-2">
                <p className="text-xs font-medium">Nenhum item encontrado.</p>
                <p className="text-[11px] text-slate-400">
                  Tente digitar outro nome, código ou trecho parcial.
                </p>
                {allProducts && allProducts.length > products.length && !showAllCatalog && (
                  <button
                    type="button"
                    onClick={() => setShowAllCatalog(true)}
                    className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-teal-50 hover:bg-teal-100 text-teal-800 text-xs font-semibold border border-teal-200 transition-colors"
                  >
                    <Search className="h-3 w-3" />
                    Buscar no catálogo completo (
                    {countInAllCatalog > 0
                      ? `${countInAllCatalog} encontrado(s)`
                      : `${allProducts.length} itens`}
                    )
                  </button>
                )}
              </div>
            ) : (
              <div className="divide-y divide-slate-50 py-1">
                {filteredProducts.map((p) => {
                  const isSelected = selectedId === p.id
                  const isServico = p.tipo === 'Serviço'

                  return (
                    <button
                      key={p.id}
                      type="button"
                      role="option"
                      aria-selected={Boolean(isSelected)}
                      onClick={() => handleSelect(p.id)}
                      className={cn(
                        'w-full text-left px-2.5 py-2 rounded flex items-center justify-between gap-3 hover:bg-teal-50/80 transition-colors group',
                        isSelected ? 'bg-teal-50 text-teal-950 font-medium' : 'text-slate-700',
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
                            <span className="font-mono text-[11px] font-bold text-slate-900 group-hover:text-teal-900">
                              {p.codigo}
                            </span>
                            <span className="text-[10px] px-1.5 py-0.2 rounded font-sans uppercase font-semibold text-slate-500 bg-slate-100">
                              {isServico ? 'Serviço' : 'Produto'}
                            </span>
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

                      <div className="text-right shrink-0">
                        <div className="font-mono font-bold text-teal-800 text-xs">
                          {formatCurrency(p.preco_venda || 0)}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {p.unidade_medida || (isServico ? 'SV' : 'UN')}
                        </div>
                      </div>

                      {isSelected && <Check className="h-4 w-4 text-teal-700 shrink-0 ml-1" />}
                    </button>
                  )
                })}
              </div>
            )}
          </div>,
          document.body,
        )}
    </div>
  )
}
