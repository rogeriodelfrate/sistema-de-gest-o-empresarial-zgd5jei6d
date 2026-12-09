import React, { useState, useRef, useEffect, useId, useMemo } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { createPortal } from 'react-dom'
import { CustomerModel } from '@/types/erp'
import { formatCPFCNPJ } from '@/lib/formatters'
import { matchTolerantSearch, normalizeSearchText } from '@/lib/productSearch'
import { compareStringsPtBr } from '@/lib/sortUtils'
import { cn } from '@/lib/utils'
import { useIsMobile } from '@/hooks/use-mobile'
import { Search, ChevronDown, Check, X, Building2, User } from 'lucide-react'

export interface CustomerComboboxProps {
  customers: CustomerModel[]
  value?: string | null
  onChange: (customerId: string) => void
  placeholder?: string
  disabled?: boolean
  className?: string
  allowClear?: boolean
  clearLabel?: string
  required?: boolean
  autoFocus?: boolean
  id?: string
}

/**
 * Retorna o nome principal e secundário para exibição e busca.
 * Prioridade: Nome Fantasia em destaque. Quando não houver fantasia, Razão Social em destaque.
 */
export function getCustomerDisplayName(c: CustomerModel): {
  primary: string
  secondary?: string
  buttonText: string
} {
  const fantasia = (c.nome_fantasia || '').trim()
  const razao = (c.nome_razao || '').trim()
  const doc = c.documento ? formatCPFCNPJ(c.documento) : ''

  if (fantasia) {
    const secondaryParts: string[] = []
    if (razao && razao.toLowerCase() !== fantasia.toLowerCase()) {
      secondaryParts.push(razao)
    }
    if (doc) {
      secondaryParts.push(razao)
    }
    const buttonText =
      razao && razao.toLowerCase() !== fantasia.toLowerCase() ? `${fantasia} (${razao})` : fantasia

    return {
      primary: fantasia,
      secondary: secondaryParts.join(' · '),
      buttonText,
    }
  }

  // Sem fantasia: Razão Social em destaque
  return {
    primary: razao || 'Cliente sem nome',
    secondary: doc,
    buttonText: doc ? `${razao || 'Cliente'} (${doc})` : razao || 'Cliente',
  }
}

export function CustomerCombobox({
  customers,
  value,
  onChange,
  placeholder = 'Selecione o cliente (busque por nome fantasia, razão ou documento)...',
  disabled = false,
  className,
  allowClear = true,
  clearLabel,
  required = false,
  autoFocus = false,
  id,
}: CustomerComboboxProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [searchFilter, setSearchFilter] = useState('')
  const [coords, setCoords] = useState<{ top: number; left: number; width: number }>({
    top: 0,
    left: 0,
    width: 0,
  })

  const isMobile = useIsMobile()
  const containerRef = useRef<HTMLDivElement>(null)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const triggerButtonRef = useRef<HTMLButtonElement>(null)
  const listboxId = useId()

  // Touch scroll tolerance tracking (preserva regra de 8px contra rolagem acidental)
  const pointerStartPosRef = useRef<{ x: number; y: number; time: number } | null>(null)
  const isDraggingRef = useRef<boolean>(false)
  const lastSelectedAtRef = useRef<number>(0)

  const selectedCustomer = useMemo(() => {
    if (!value) return null
    return customers.find((c) => c.id === value) || null
  }, [customers, value])

  const selectedDisplay = useMemo(() => {
    if (!selectedCustomer) return null
    return getCustomerDisplayName(selectedCustomer)
  }, [selectedCustomer])

  // Atualiza coordenadas para portal flutuante livre de overflow:hidden
  const updatePosition = () => {
    if (containerRef.current) {
      const rect = containerRef.current.getBoundingClientRect()
      const newTop = rect.bottom + window.scrollY
      const newLeft = rect.left + window.scrollX
      const newWidth = rect.width

      setCoords((prev) => {
        if (
          Math.abs(prev.top - newTop) < 0.5 &&
          Math.abs(prev.left - newLeft) < 0.5 &&
          Math.abs(prev.width - newWidth) < 0.5
        ) {
          return prev
        }
        return {
          top: newTop,
          left: newLeft,
          width: newWidth,
        }
      })
    }
  }

  useEffect(() => {
    if (isOpen && !isMobile) {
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
    }
  }, [isOpen, isMobile])

  // Foco no input de busca ao abrir
  useEffect(() => {
    if (isOpen) {
      // pequeno delay para permitir render do portal/Dialog
      const t = setTimeout(() => {
        inputRef.current?.focus({ preventScroll: true })
      }, 30)
      return () => clearTimeout(t)
    } else {
      setSearchFilter('')
    }
  }, [isOpen])

  // Fechar ao clicar fora — SOMENTE no caminho desktop (portal).
  // No caminho mobile (Dialog dedicado) quem fecha é o onOpenChange do próprio
  // Dialog: o DialogContent é portalado pelo Radix para fora deste container,
  // e qualquer toque dentro dele seria lido como "fora" e fecharia na hora.
  useEffect(() => {
    function handleClickOutside(event: MouseEvent | TouchEvent) {
      if (isMobile || disabled) return
      const target = event.target as Node | null
      const inContainer = containerRef.current && target && containerRef.current.contains(target)
      const inDropdown = dropdownRef.current && target && dropdownRef.current.contains(target)
      const isPortalCombobox =
        target instanceof Element &&
        Boolean(target.closest('[data-customer-combobox-portal="true"]'))

      if (!inContainer && !inDropdown && !isPortalCombobox) {
        setIsOpen(false)
        setSearchFilter('')
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    document.addEventListener('touchstart', handleClickOutside)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
      document.removeEventListener('touchstart', handleClickOutside)
    }
  }, [isMobile, disabled])

  // Caminho MOBILE (Dialog dedicado): Escape é tratado pelo próprio Dialog.
  // Caminho desktop (portal): fechar com Escape via listener de documento.
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsOpen(false)
        setSearchFilter('')
        triggerButtonRef.current?.focus()
      }
    }
    if (isOpen && !isMobile) {
      document.addEventListener('keydown', handleKeyDown)
      return () => {
        document.removeEventListener('keydown', handleKeyDown)
      }
    }
  }, [isOpen, isMobile])

  // Ordenação base em pt-BR (priorizando nome fantasia ou razão quando não houver)
  const sortedCustomers = useMemo(() => {
    return [...customers].sort((a, b) => {
      const nameA = (a.nome_fantasia || a.nome_razao || '').trim()
      const nameB = (b.nome_fantasia || b.nome_razao || '').trim()
      return compareStringsPtBr(nameA, nameB)
    })
  }, [customers])

  // Filtragem tolerante multi-termo por Fantasia, Razão e Documento
  const filteredCustomers = useMemo(() => {
    const term = searchFilter.trim()
    if (!term) return sortedCustomers

    const matches = sortedCustomers.filter((c) => {
      const cleanDoc = (c.documento || '').replace(/\D/g, '')
      const formattedDoc = c.documento ? formatCPFCNPJ(c.documento) : ''
      const targets = [c.nome_fantasia, c.nome_razao, cleanDoc, formattedDoc, c.cidade, c.email]
      return matchTolerantSearch(targets, term)
    })

    // Relevância pt-BR em relação ao termo digitado
    const normalizedTerm = normalizeSearchText(term)
    return matches.sort((a, b) => {
      const aFantasiaNorm = normalizeSearchText(a.nome_fantasia)
      const bFantasiaNorm = normalizeSearchText(b.nome_fantasia)
      const aRazaoNorm = normalizeSearchText(a.nome_razao)
      const bRazaoNorm = normalizeSearchText(b.nome_razao)

      const aStarts =
        aFantasiaNorm.startsWith(normalizedTerm) || aRazaoNorm.startsWith(normalizedTerm)
      const bStarts =
        bFantasiaNorm.startsWith(normalizedTerm) || bRazaoNorm.startsWith(normalizedTerm)

      if (aStarts && !bStarts) return -1
      if (!aStarts && bStarts) return 1

      const aContains =
        aFantasiaNorm.includes(normalizedTerm) || aRazaoNorm.includes(normalizedTerm)
      const bContains =
        bFantasiaNorm.includes(normalizedTerm) || bRazaoNorm.includes(normalizedTerm)

      if (aContains && !bContains) return -1
      if (!aContains && bContains) return 1

      const nameA = (a.nome_fantasia || a.nome_razao || '').trim()
      const nameB = (b.nome_fantasia || b.nome_razao || '').trim()
      return compareStringsPtBr(nameA, nameB)
    })
  }, [sortedCustomers, searchFilter])

  // Devolve o foco ao botão-acionador do combobox. No caminho MOBILE o Dialog
  // dedicado desmonta e o FocusScope dele restaura o foco DEPOIS do unmount —
  // por isso o refoco com atraso (só no mobile; desktop segue como sempre).
  const refocusTrigger = () => {
    triggerButtonRef.current?.focus()
    if (isMobile) {
      setTimeout(() => triggerButtonRef.current?.focus({ preventScroll: true }), 80)
    }
  }

  const handleSelect = (customerId: string) => {
    onChange(customerId)
    setIsOpen(false)
    setSearchFilter('')
    refocusTrigger()
  }

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation()
    onChange('')
    setIsOpen(false)
    setSearchFilter('')
    refocusTrigger()
  }

  return (
    <div ref={containerRef} className={cn('relative w-full', className)}>
      {/* Botão Acionador estilizado como campo de seleção */}
      <button
        ref={triggerButtonRef}
        id={id}
        type="button"
        disabled={disabled}
        autoFocus={autoFocus}
        onClick={() => !disabled && setIsOpen((prev) => !prev)}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={listboxId}
        aria-required={required}
        className={cn(
          'w-full h-9 px-3 text-xs bg-white border border-slate-200 rounded-md shadow-2xs flex items-center justify-between gap-2 text-left transition-colors',
          'hover:bg-slate-50/70 focus:outline-hidden focus:ring-2 focus:ring-teal-600 focus:border-teal-600',
          disabled && 'opacity-60 cursor-not-allowed bg-slate-50',
          !selectedCustomer && 'text-slate-400 font-normal',
          selectedCustomer && 'text-slate-900 font-medium',
        )}
      >
        <span className="truncate flex-1">
          {selectedCustomer && selectedDisplay ? (
            <span className="inline-flex items-baseline gap-1.5 truncate">
              <span className="font-semibold text-slate-900">
                {selectedCustomer.nome_fantasia?.trim() || selectedCustomer.nome_razao}
              </span>
              {selectedCustomer.nome_fantasia?.trim() &&
                selectedCustomer.nome_razao &&
                selectedCustomer.nome_razao.toLowerCase() !==
                  selectedCustomer.nome_fantasia.trim().toLowerCase() && (
                  <span className="text-[11px] text-slate-500 truncate">
                    ({selectedCustomer.nome_razao})
                  </span>
                )}
              {selectedCustomer.documento && (
                <span className="text-[10px] text-slate-400 font-mono">
                  · {formatCPFCNPJ(selectedCustomer.documento)}
                </span>
              )}
            </span>
          ) : (
            placeholder
          )}
        </span>

        <div className="flex items-center gap-1 shrink-0">
          {allowClear && selectedCustomer && !disabled && (
            <span
              role="button"
              tabIndex={0}
              onClick={handleClear}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  handleClear(e as any)
                }
              }}
              className="p-0.5 text-slate-400 hover:text-slate-700 rounded transition-colors"
              title="Limpar seleção"
            >
              <X className="h-3.5 w-3.5" />
            </span>
          )}

          <ChevronDown
            className={cn(
              'h-3.5 w-3.5 text-slate-400 transition-transform duration-200',
              isOpen && 'transform rotate-180 text-teal-700',
            )}
          />
        </div>
      </button>

      {/* ===== Variante MOBILE: Dialog dedicado (padrão CommandDialog) ===== */}
      {/* Dentro do DialogContent o toque e o foco estão no território permitido do
          react-remove-scroll (shards: [contentRef]) e dentro do FocusScope do Radix —
          a lista rola, o input de busca aceita digitação e o teclado mobile abre/permance. */}
      {isOpen && !disabled && isMobile && (
        <Dialog
          open={isOpen}
          onOpenChange={(open) => {
            if (!open) {
              setIsOpen(false)
              setSearchFilter('')
            }
          }}
        >
          <DialogContent
            className="max-w-md p-0 gap-0 overflow-hidden"
            aria-describedby={undefined}
            onOpenAutoFocus={(e) => e.preventDefault()}
          >
            <DialogHeader className="px-3 pt-3 pb-1 pr-12">
              <DialogTitle className="text-sm font-bold text-slate-900">
                Selecionar cliente
              </DialogTitle>
              <DialogDescription className="text-[11px] text-slate-500">
                Busque por nome fantasia, razão social ou documento
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col p-1">
              <div className="p-1 border-b border-slate-100">
                <div className="relative flex items-center">
                  <Search className="absolute left-2.5 h-4 w-4 text-slate-400 pointer-events-none" />
                  <input
                    ref={inputRef}
                    type="text"
                    value={searchFilter}
                    onChange={(e) => setSearchFilter(e.target.value)}
                    placeholder="Digite nome fantasia, razão social ou CPF/CNPJ..."
                    className="w-full h-11 pl-9 pr-8 text-sm bg-slate-50 border border-slate-200 rounded font-medium focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-teal-600 focus:border-teal-600"
                  />
                  {searchFilter && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchFilter('')
                        inputRef.current?.focus({ preventScroll: true })
                      }}
                      className="absolute right-2 p-1 text-slate-400 hover:text-slate-600 rounded"
                      aria-label="Limpar busca"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>

              <div className="px-2.5 py-1.5 text-[10px] font-semibold text-slate-400 uppercase tracking-wider border-b border-slate-100 flex items-center justify-between">
                <span className="flex items-center gap-1.5">
                  <Building2 className="h-3 w-3 text-slate-400" /> Clientes encontrados (
                  {filteredCustomers.length})
                </span>
                <span className="text-slate-400 font-normal">Busca tolerante</span>
              </div>

              {clearLabel && (
                <div className="p-1 border-b border-slate-100">
                  <button
                    type="button"
                    onClick={() => handleSelect('')}
                    className="w-full text-left px-2.5 py-2 rounded text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors"
                  >
                    {clearLabel}
                  </button>
                </div>
              )}

              <div
                id={listboxId}
                role="listbox"
                className="flex-1 min-h-0 max-h-[60dvh] overflow-y-auto overscroll-contain divide-y divide-slate-50 py-1 touch-manipulation"
              >
                {filteredCustomers.length === 0 ? (
                  <div className="p-4 text-center text-slate-500 space-y-1">
                    <p className="text-xs font-medium">Nenhum cliente encontrado.</p>
                    <p className="text-[11px] text-slate-400">
                      Tente digitar outro termo, fantasia, razão social ou números do documento.
                    </p>
                  </div>
                ) : (
                  filteredCustomers.map((c) => {
                    const isSelected = value === c.id
                    const display = getCustomerDisplayName(c)
                    const isPJ = c.tipo === 'PJ'

                    return (
                      <button
                        key={c.id}
                        type="button"
                        role="option"
                        aria-selected={Boolean(isSelected)}
                        onPointerDown={(e) => {
                          pointerStartPosRef.current = {
                            x: e.clientX,
                            y: e.clientY,
                            time: Date.now(),
                          }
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
                          const now = Date.now()
                          if (now - lastSelectedAtRef.current > 150) {
                            lastSelectedAtRef.current = now
                            handleSelect(c.id)
                          }
                        }}
                        className={cn(
                          'w-full text-left px-2.5 py-2.5 min-h-[48px] rounded flex items-center justify-between gap-2.5 hover:bg-teal-50/80 active:bg-teal-100 transition-colors group cursor-pointer touch-manipulation select-none',
                          isSelected ? 'bg-teal-50 text-teal-950 font-medium' : 'text-slate-700',
                        )}
                      >
                        <div className="flex items-center gap-2.5 min-w-0 flex-1">
                          <div
                            className={cn(
                              'h-7 w-7 rounded flex items-center justify-center shrink-0 border text-[10px]',
                              isPJ
                                ? 'bg-blue-50 border-blue-200 text-blue-700'
                                : 'bg-emerald-50 border-emerald-200 text-emerald-700',
                            )}
                            title={isPJ ? 'Pessoa Jurídica' : 'Pessoa Física'}
                          >
                            {isPJ ? (
                              <Building2 className="h-3.5 w-3.5" />
                            ) : (
                              <User className="h-3.5 w-3.5" />
                            )}
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-xs font-bold text-slate-900 group-hover:text-teal-950 truncate">
                                {display.primary}
                              </span>
                              {c.nome_fantasia && (
                                <span className="text-[9px] px-1 py-0 rounded font-sans uppercase font-bold text-teal-800 bg-teal-100/70 shrink-0">
                                  Fantasia
                                </span>
                              )}
                              {c.cidade && (
                                <span className="text-[10px] text-slate-400 truncate">
                                  · {c.cidade}
                                  {c.uf ? `/${c.uf}` : ''}
                                </span>
                              )}
                            </div>

                            {display.secondary && (
                              <div className="text-[11px] text-slate-500 truncate mt-0.5 font-normal">
                                {display.secondary}
                              </div>
                            )}
                          </div>
                        </div>

                        {isSelected && <Check className="h-4 w-4 text-teal-700 shrink-0 ml-1" />}
                      </button>
                    )
                  })
                )}
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* ===== Caminho DESKTOP / fora de Dialog: portal flutuante, como sempre foi ===== */}
      {isOpen &&
        !disabled &&
        !isMobile &&
        createPortal(
          <div
            ref={dropdownRef}
            id={listboxId}
            role="listbox"
            data-customer-combobox-portal="true"
            onPointerDown={(e) => e.stopPropagation()}
            onTouchStart={(e) => e.stopPropagation()}
            onMouseDown={(e) => e.stopPropagation()}
            style={{
              position: 'absolute',
              top: `${coords.top + 4}px`,
              left: `${coords.left}px`,
              width: `${Math.max(coords.width, 340)}px`,
              zIndex: 9999,
              pointerEvents: 'auto',
            }}
            className="max-h-80 overflow-hidden flex flex-col rounded-md border border-slate-200 bg-white p-1 text-xs shadow-2xl animate-in fade-in-0 zoom-in-95 duration-100"
          >
            {/* Campo de Busca Rápida no Topo do Dropdown */}
            <div className="p-1 border-b border-slate-100">
              <div className="relative flex items-center">
                <Search className="absolute left-2.5 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
                <input
                  ref={inputRef}
                  type="text"
                  value={searchFilter}
                  onChange={(e) => setSearchFilter(e.target.value)}
                  placeholder="Digite nome fantasia, razão social ou CPF/CNPJ..."
                  className="w-full h-8 pl-8 pr-7 text-xs bg-slate-50 border border-slate-200 rounded font-medium focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-teal-600 focus:border-teal-600"
                />
                {searchFilter && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchFilter('')
                      inputRef.current?.focus()
                    }}
                    className="absolute right-2 p-0.5 text-slate-400 hover:text-slate-600 rounded"
                    title="Limpar busca"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Cabeçalho informativo */}
            <div className="px-2.5 py-1.5 text-[10px] font-semibold text-slate-400 uppercase tracking-wider border-b border-slate-100 flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <Building2 className="h-3 w-3 text-slate-400" /> Clientes encontrados (
                {filteredCustomers.length})
              </span>
              <span className="text-slate-400 font-normal">Busca tolerante</span>
            </div>

            {/* Opção de desmarcar / limpar se clearLabel fornecido */}
            {clearLabel && (
              <div className="p-1 border-b border-slate-100">
                <button
                  type="button"
                  onClick={() => handleSelect('')}
                  className="w-full text-left px-2.5 py-1.5 rounded text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors"
                >
                  {clearLabel}
                </button>
              </div>
            )}

            {/* Lista com scroll e prevenção de tap em drag */}
            {/* min-h-0 é obrigatório: dentro de um flex-col com max-h, sem ele o filho
                não encolhe abaixo do conteúdo e o overflow nunca rola (clipped). */}
            <div className="flex-1 min-h-0 overflow-y-auto max-h-64 overscroll-contain divide-y divide-slate-50 py-1">
              {filteredCustomers.length === 0 ? (
                <div className="p-4 text-center text-slate-500 space-y-1">
                  <p className="text-xs font-medium">Nenhum cliente encontrado.</p>
                  <p className="text-[11px] text-slate-400">
                    Tente digitar outro termo, fantasia, razão social ou números do documento.
                  </p>
                </div>
              ) : (
                filteredCustomers.map((c) => {
                  const isSelected = value === c.id
                  const display = getCustomerDisplayName(c)
                  const isPJ = c.tipo === 'PJ'

                  return (
                    <button
                      key={c.id}
                      type="button"
                      role="option"
                      aria-selected={Boolean(isSelected)}
                      onPointerDown={(e) => {
                        pointerStartPosRef.current = {
                          x: e.clientX,
                          y: e.clientY,
                          time: Date.now(),
                        }
                        isDraggingRef.current = false
                      }}
                      onPointerMove={(e) => {
                        if (pointerStartPosRef.current) {
                          const dx = Math.abs(e.clientX - pointerStartPosRef.current.x)
                          const dy = Math.abs(e.clientY - pointerStartPosRef.current.y)
                          // Se moveu mais que 8 pixels, é um scroll/drag e NÃO um tap!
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
                        const now = Date.now()
                        if (now - lastSelectedAtRef.current > 150) {
                          lastSelectedAtRef.current = now
                          handleSelect(c.id)
                        }
                      }}
                      className={cn(
                        'w-full text-left px-2.5 py-2 min-h-[46px] rounded flex items-center justify-between gap-2.5 hover:bg-teal-50/80 active:bg-teal-100 transition-colors group cursor-pointer touch-manipulation select-none',
                        isSelected ? 'bg-teal-50 text-teal-950 font-medium' : 'text-slate-700',
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <div
                          className={cn(
                            'h-7 w-7 rounded flex items-center justify-center shrink-0 border text-[10px]',
                            isPJ
                              ? 'bg-blue-50 border-blue-200 text-blue-700'
                              : 'bg-emerald-50 border-emerald-200 text-emerald-700',
                          )}
                          title={isPJ ? 'Pessoa Jurídica' : 'Pessoa Física'}
                        >
                          {isPJ ? (
                            <Building2 className="h-3.5 w-3.5" />
                          ) : (
                            <User className="h-3.5 w-3.5" />
                          )}
                        </div>

                        <div className="min-w-0 flex-1">
                          {/* Linha 1 em destaque: Nome Fantasia (ou Razão Social se vazia) */}
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-bold text-slate-900 group-hover:text-teal-950 truncate">
                              {display.primary}
                            </span>
                            {c.nome_fantasia && (
                              <span className="text-[9px] px-1 py-0 rounded font-sans uppercase font-bold text-teal-800 bg-teal-100/70 shrink-0">
                                Fantasia
                              </span>
                            )}
                            {c.cidade && (
                              <span className="text-[10px] text-slate-400 truncate">
                                · {c.cidade}
                                {c.uf ? `/${c.uf}` : ''}
                              </span>
                            )}
                          </div>

                          {/* Linha 2 secundária: Razão Social + Documento formatado */}
                          {display.secondary && (
                            <div className="text-[11px] text-slate-500 truncate mt-0.5 font-normal">
                              {display.secondary}
                            </div>
                          )}
                        </div>
                      </div>

                      {isSelected && <Check className="h-4 w-4 text-teal-700 shrink-0 ml-1" />}
                    </button>
                  )
                })
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}
