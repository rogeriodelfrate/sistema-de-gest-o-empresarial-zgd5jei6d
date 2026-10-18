import React, { useState, useMemo, useRef } from 'react'
import { CustomerModel } from '@/types/erp'
import { formatCPFCNPJ } from '@/lib/formatters'
import { matchTolerantSearch, normalizeSearchText } from '@/lib/productSearch'
import { compareStringsPtBr } from '@/lib/sortUtils'
import { cn } from '@/lib/utils'
import { Search, Check, X, Building2, User, ChevronDown } from 'lucide-react'
import { getCustomerDisplayName } from '@/components/customers/CustomerCombobox'

export interface CustomerPickerInlineProps {
  customers: CustomerModel[]
  value?: string | null
  onChange: (customerId: string) => void
  placeholder?: string
  disabled?: boolean
  className?: string
  clearLabel?: string
  allowClear?: boolean
  maxHeight?: string
  autoFocus?: boolean
}

/**
 * CustomerPickerInline:
 * Seletor de clientes estritamente contido (INLINE) na árvore React (sem createPortal para body).
 *
 * Concebido especificamente para funcionamento à prova de falhas dentro de modais Radix Dialog e mobile:
 * 1. ZERO createPortal: a lista abre inline ou expansível diretamente dentro do fluxo DOM do modal.
 * 2. ZERO conflitos com focus-trap ou DismissableLayer (onInteractOutside/onPointerDownOutside do Radix não são disparados).
 * 3. Suporte robusto a toque móvel (tap instantâneo sem cancelamento por ponteiro).
 * 4. Busca tolerante por Nome Fantasia, Razão Social, CPF/CNPJ limpo/formatado e Cidade.
 */
export function CustomerPickerInline({
  customers,
  value,
  onChange,
  placeholder = 'Buscar cliente por fantasia, razão social ou CPF/CNPJ...',
  disabled = false,
  className,
  clearLabel = 'Em Estoque da Empresa (sem cliente)',
  allowClear = true,
  maxHeight = 'max-h-60',
  autoFocus = false,
}: CustomerPickerInlineProps) {
  const [searchTerm, setSearchTerm] = useState('')
  const [isExpanded, setIsExpanded] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const selectedCustomer = useMemo(() => {
    if (!value) return null
    return customers.find((c) => c.id === value) || null
  }, [customers, value])

  const selectedDisplay = useMemo(() => {
    if (!selectedCustomer) return null
    return getCustomerDisplayName(selectedCustomer)
  }, [selectedCustomer])

  // Ordenação base em pt-BR
  const sortedCustomers = useMemo(() => {
    return [...customers].sort((a, b) => {
      const nameA = (a.nome_fantasia || a.nome_razao || '').trim()
      const nameB = (b.nome_fantasia || b.nome_razao || '').trim()
      return compareStringsPtBr(nameA, nameB)
    })
  }, [customers])

  // Filtragem tolerante multi-termo
  const filteredCustomers = useMemo(() => {
    const term = searchTerm.trim()
    if (!term) return sortedCustomers

    const matches = sortedCustomers.filter((c) => {
      const cleanDoc = (c.documento || '').replace(/\D/g, '')
      const formattedDoc = c.documento ? formatCPFCNPJ(c.documento) : ''
      const targets = [c.nome_fantasia, c.nome_razao, cleanDoc, formattedDoc, c.cidade, c.email]
      return matchTolerantSearch(targets, term)
    })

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
  }, [sortedCustomers, searchTerm])

  const handleSelect = (customerId: string) => {
    onChange(customerId)
    setIsExpanded(false)
    setSearchTerm('')
  }

  const handleClear = (e?: React.MouseEvent) => {
    e?.stopPropagation()
    onChange('')
    setSearchTerm('')
    setIsExpanded(false)
  }

  return (
    <div className={cn('w-full flex flex-col gap-1.5', className)}>
      {/* Botão de exibição do cliente selecionado quando recolhido */}
      {!isExpanded && (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={disabled}
            autoFocus={autoFocus}
            onClick={() => {
              if (!disabled) {
                setIsExpanded(true)
                setTimeout(() => inputRef.current?.focus(), 50)
              }
            }}
            className={cn(
              'flex-1 h-9 px-3 text-xs bg-white border border-slate-300 rounded-md shadow-2xs flex items-center justify-between gap-2 text-left transition-colors',
              'hover:bg-slate-50 focus:outline-hidden focus:ring-2 focus:ring-blue-900 focus:border-blue-900',
              disabled && 'opacity-60 cursor-not-allowed bg-slate-50',
              !selectedCustomer && 'text-slate-500 font-normal',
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
                <span className="text-slate-400">{placeholder}</span>
              )}
            </span>

            <ChevronDown className="h-3.5 w-3.5 text-slate-400 shrink-0" />
          </button>

          {allowClear && selectedCustomer && !disabled && (
            <button
              type="button"
              onClick={handleClear}
              className="h-9 px-2 text-xs border border-slate-200 rounded-md bg-white hover:bg-slate-50 text-slate-500 hover:text-slate-800 transition-colors shrink-0"
              title="Limpar seleção de cliente"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Caixa de busca e lista INLINE aberta */}
      {isExpanded && !disabled && (
        <div className="border border-blue-300 rounded-lg bg-slate-50/70 p-2 space-y-2 shadow-xs animate-in fade-in-0 duration-100">
          <div className="flex items-center gap-1.5">
            <div className="relative flex-1 flex items-center">
              <Search className="absolute left-2.5 h-3.5 w-3.5 text-slate-400 pointer-events-none" />
              <input
                ref={inputRef}
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Digite fantasia, razão social, CNPJ ou cidade..."
                className="w-full h-8 pl-8 pr-7 text-xs bg-white border border-slate-300 rounded-md font-medium focus:outline-hidden focus:ring-1 focus:ring-blue-900 focus:border-blue-900"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchTerm('')
                    inputRef.current?.focus()
                  }}
                  className="absolute right-2 p-0.5 text-slate-400 hover:text-slate-600 rounded"
                  title="Limpar busca"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setIsExpanded(false)}
              className="h-8 px-2.5 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100 transition-colors shrink-0"
            >
              Fechar
            </button>
          </div>

          <div className="px-1 flex items-center justify-between text-[10px] font-semibold text-slate-500 uppercase tracking-wider">
            <span className="flex items-center gap-1">
              <Building2 className="h-3 w-3 text-slate-400" />
              Clientes ({filteredCustomers.length})
            </span>
            {selectedCustomer && (
              <span className="text-blue-900 font-bold truncate max-w-[180px]">
                Atual: {selectedCustomer.nome_fantasia || selectedCustomer.nome_razao}
              </span>
            )}
          </div>

          {/* Opção rápida de limpar/estoque */}
          {clearLabel && (
            <button
              type="button"
              onClick={() => handleSelect('')}
              className={cn(
                'w-full text-left px-2.5 py-1.5 rounded text-xs font-semibold border transition-colors flex items-center justify-between',
                !value
                  ? 'bg-blue-100 text-blue-900 border-blue-300'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-100',
              )}
            >
              <span>{clearLabel}</span>
              {!value && <Check className="h-3.5 w-3.5 text-blue-900" />}
            </button>
          )}

          {/* Lista com scroll contida estritamente dentro da div */}
          <div
            className={cn(
              'w-full bg-white border border-slate-200 rounded-md overflow-y-auto divide-y divide-slate-100',
              maxHeight,
            )}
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
                    onClick={() => handleSelect(c.id)}
                    className={cn(
                      'w-full text-left px-2.5 py-2 min-h-[44px] flex items-center justify-between gap-2.5 hover:bg-blue-50/80 active:bg-blue-100 transition-colors group cursor-pointer touch-manipulation select-none',
                      isSelected ? 'bg-blue-50/90 text-blue-950 font-medium' : 'text-slate-700',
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
                          <span className="text-xs font-bold text-slate-900 group-hover:text-blue-950 truncate">
                            {display.primary}
                          </span>
                          {c.nome_fantasia && (
                            <span className="text-[9px] px-1 py-0 rounded font-sans uppercase font-bold text-blue-800 bg-blue-100/70 shrink-0">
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

                    {isSelected && <Check className="h-4 w-4 text-blue-900 shrink-0 ml-1" />}
                  </button>
                )
              })
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default CustomerPickerInline
