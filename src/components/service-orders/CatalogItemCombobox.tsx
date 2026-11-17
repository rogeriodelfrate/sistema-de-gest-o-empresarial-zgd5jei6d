import React, { useState, useRef, useEffect, useId, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { ProductModel } from '@/types/erp'
import { formatCurrency } from '@/lib/formatters'
import { Input } from '@/components/ui/input'
import { ChevronDown, X, Search, Package, Wrench, PenLine } from 'lucide-react'
import { cn } from '@/lib/utils'
import { matchProductSearch, normalizeSearchText } from '@/lib/productSearch'
import { compareStringsPtBr } from '@/lib/sortUtils'

/**
 * Combobox de busca de itens (produtos e serviços) para as linhas de
 * Materiais e Serviços da Ordem de Serviço.
 * - Lista os itens cadastrados (coleção `products`) com digitação livre.
 * - Ao escolher, devolve o item completo (nome, preço, tipo, id).
 * - Opção de inserção manual (item digitado à mão, sem vínculo de cadastro).
 */
export interface CatalogItemComboboxProps {
  /** Itens a listar. Para serviços, passe apenas os com tipo === 'Serviço'. */
  options: ProductModel[]
  /** Rótulo exibido quando a busca não encontra nada. */
  emptyLabel?: string
  /** Rótulo do cabeçalho da lista ("Materiais cadastrados" / "Serviços cadastrados"). */
  listLabel?: string
  /** Seleção de um item cadastrado. */
  onSelectItem: (item: ProductModel) => void
  /** Ação opcional de inserção manual (item livre, sem cadastro). */
  manualActionLabel?: string
  onManualAction?: () => void
  placeholder?: string
  disabled?: boolean
  className?: string
}

export function CatalogItemCombobox({
  options,
  emptyLabel = 'Nenhum item cadastrado encontrado.',
  listLabel = 'Itens cadastrados',
  onSelectItem,
  manualActionLabel,
  onManualAction,
  placeholder = 'Buscar item cadastrado...',
  disabled = false,
  className,
}: CatalogItemComboboxProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [searchFilter, setSearchFilter] = useState('')
  const [coords, setCoords] = useState<{ top: number; left: number; width: number }>({
    top: 0,
    left: 0,
    width: 0,
  })
  const containerRef = useRef<HTMLDivElement>(null)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listboxId = useId()

  const updatePosition = () => {
    if (containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect()
      const next = {
        top: rect.bottom + window.scrollY,
        left: rect.left + window.scrollX,
        width: rect.width,
      }
      setCoords((prev) => {
        if (
          Math.abs(prev.top - next.top) < 0.5 &&
          Math.abs(prev.left - next.left) < 0.5 &&
          Math.abs(prev.width - next.width) < 0.5
        ) {
          return prev
        }
        return next
      })
    }
  }

  useEffect(() => {
    if (!isOpen) return
    updatePosition()
    let animFrameId: number | null = null
    const handleResizeOrScroll = () => {
      if (animFrameId !== null) return
      animFrameId = window.requestAnimationFrame(() => {
        updatePosition()
        animFrameId = null
      })
    }
    window.addEventListener('resize', handleResizeOrScroll)
    window.addEventListener('scroll', handleResizeOrScroll, true)
    return () => {
      if (animFrameId !== null) {
        window.cancelAnimationFrame(animFrameId)
      }
      window.removeEventListener('resize', handleResizeOrScroll)
      window.removeEventListener('scroll', handleResizeOrScroll, true)
    }
  }, [isOpen])

  // Refs de toque: evita selecionar um item quando o usuário está rolando a lista
  const pointerStartPosRef = useRef<{ x: number; y: number } | null>(null)
  const isDraggingRef = useRef<boolean>(false)
  const lastSelectedAtRef = useRef<number>(0)

  // Fecha ao clicar fora (considera o portal)
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Node | null
      const inContainer = containerRef.current && target && containerRef.current.contains(target)
      const inDropdown = dropdownRef.current && target && dropdownRef.current.contains(target)
      if (!inContainer && !inDropdown) {
        setIsOpen(false)
        setSearchFilter('')
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [])

  // Fecha com Escape
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsOpen(false)
        setSearchFilter('')
      }
    }
    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown)
      return () => {
        document.removeEventListener('keydown', handleKeyDown)
      }
    }
  }, [isOpen])

  const filteredOptions = useMemo(() => {
    const term = searchFilter.trim()
    if (!term) return options
    return options.filter((p) => matchProductSearch(p, term))
  }, [options, searchFilter])

  // Ordenação por relevância: começa com o termo > contém o termo > alfabética pt-BR
  const rankedOptions = useMemo(() => {
    const term = searchFilter.trim()
    if (!term) return filteredOptions
    const normalizedTerm = normalizeSearchText(term)
    return [...filteredOptions].sort((a, b) => {
      const aName = normalizeSearchText(a.nome)
      const bName = normalizeSearchText(b.nome)
      const aCod = normalizeSearchText(a.codigo)
      const bCod = normalizeSearchText(b.codigo)
      const aStarts = aName.startsWith(normalizedTerm) || aCod.startsWith(normalizedTerm)
      const bStarts = bName.startsWith(normalizedTerm) || bCod.startsWith(normalizedTerm)
      if (aStarts && !bStarts) return -1
      if (!aStarts && bStarts) return 1
      const aContains = aName.includes(normalizedTerm)
      const bContains = bName.includes(normalizedTerm)
      if (aContains && !bContains) return -1
      if (!aContains && bContains) return 1
      return compareStringsPtBr(a.nome || '', b.nome || '')
    })
  }, [filteredOptions, searchFilter])

  const resetAndClose = () => {
    setIsOpen(false)
    setSearchFilter('')
  }

  const handleSelect = (item: ProductModel) => {
    const now = Date.now()
    if (now - lastSelectedAtRef.current <= 150) return
    lastSelectedAtRef.current = now
    onSelectItem(item)
    resetAndClose()
    inputRef.current?.blur()
  }

  const handleManual = () => {
    if (!onManualAction) return
    onManualAction()
    resetAndClose()
  }

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearchFilter(e.target.value)
    if (!isOpen) {
      setIsOpen(true)
    }
  }

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation()
    setSearchFilter('')
    inputRef.current?.focus()
  }

  return (
    <div ref={containerRef} className={cn('relative w-full', className)}>
      <div className="relative flex items-center">
        <Search className="absolute left-2.5 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
        <Input
          ref={inputRef}
          type="text"
          inputMode="search"
          value={searchFilter}
          onChange={handleInputChange}
          onFocus={() => setIsOpen(true)}
          onClick={() => {
            if (!disabled && !isOpen) {
              setIsOpen(true)
            }
          }}
          placeholder={placeholder}
          disabled={disabled}
          className="h-11 sm:h-8 pl-8 pr-10 text-xs bg-white font-medium shadow-2xs border-slate-200 focus-visible:ring-teal-600"
          aria-expanded={isOpen}
          aria-controls={listboxId}
          aria-autocomplete="list"
          role="combobox"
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
            title="Alternar lista de itens"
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
            data-portal-combobox="true"
            onPointerDown={(e) => {
              e.stopPropagation()
            }}
            onMouseDown={(e) => {
              e.stopPropagation()
            }}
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
                <Search className="h-3 w-3 text-slate-400" /> {listLabel} ({rankedOptions.length})
              </span>
              <span className="text-slate-400 font-normal">Filtro em tempo real</span>
            </div>

            {manualActionLabel && onManualAction && (
              <div className="p-1 border-b border-slate-100">
                <button
                  type="button"
                  onPointerDown={(e) => {
                    pointerStartPosRef.current = { x: e.clientX, y: e.clientY }
                    isDraggingRef.current = false
                  }}
                  onPointerMove={(e) => {
                    if (pointerStartPosRef.current) {
                      const dx = Math.abs(e.clientX - pointerStartPosRef.current.x)
                      const dy = Math.abs(e.clientY - pointerStartPosRef.current.y)
                      if (dx > 8 || dy > 8) {
                        isDraggingRef.current = true
                      }
                    }
                  }}
                  onPointerCancel={() => {
                    pointerStartPosRef.current = null
                    isDraggingRef.current = false
                  }}
                  onClick={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    if (isDraggingRef.current) {
                      isDraggingRef.current = false
                      return
                    }
                    handleManual()
                  }}
                  className="w-full text-left px-2.5 py-2.5 min-h-[44px] rounded flex items-center gap-2 text-xs font-semibold text-blue-900 bg-blue-50/70 hover:bg-blue-100 active:bg-blue-200 transition-colors touch-manipulation select-none"
                >
                  <PenLine className="h-3.5 w-3.5" />
                  <span>{manualActionLabel}</span>
                </button>
              </div>
            )}

            {rankedOptions.length === 0 ? (
              <div className="p-4 text-center text-slate-500 space-y-1">
                <p className="text-xs font-medium">{emptyLabel}</p>
                <p className="text-[11px] text-slate-400">
                  Tente digitar outro nome ou trecho do item.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-50 py-1">
                {rankedOptions.map((p) => {
                  const isServico = p.tipo === 'Serviço'
                  return (
                    <button
                      key={p.id}
                      type="button"
                      role="option"
                      aria-selected={false}
                      onPointerDown={(e) => {
                        pointerStartPosRef.current = { x: e.clientX, y: e.clientY }
                        isDraggingRef.current = false
                      }}
                      onPointerMove={(e) => {
                        if (pointerStartPosRef.current) {
                          const dx = Math.abs(e.clientX - pointerStartPosRef.current.x)
                          const dy = Math.abs(e.clientY - pointerStartPosRef.current.y)
                          // Se moveu mais que 8 pixels é scroll/drag e NÃO é um tap
                          if (dx > 8 || dy > 8) {
                            isDraggingRef.current = true
                          }
                        }
                      }}
                      onPointerCancel={() => {
                        pointerStartPosRef.current = null
                        isDraggingRef.current = false
                      }}
                      onClick={(e) => {
                        e.preventDefault()
                        e.stopPropagation()
                        if (isDraggingRef.current) {
                          isDraggingRef.current = false
                          return
                        }
                        handleSelect(p)
                      }}
                      className="w-full text-left px-2.5 py-2.5 min-h-[44px] rounded flex items-center justify-between gap-3 hover:bg-teal-50/80 active:bg-teal-100 transition-colors group cursor-pointer touch-manipulation select-none"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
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

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono text-[11px] font-bold text-slate-900 group-hover:text-teal-900">
                              {p.codigo}
                            </span>
                            <span className="text-[10px] px-1.5 rounded font-sans uppercase font-semibold text-slate-500 bg-slate-100">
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
