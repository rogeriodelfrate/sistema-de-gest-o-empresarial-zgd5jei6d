import React, { useState, useRef, useEffect, useId } from 'react'
import { COMMON_NCMS, NCMOption } from '@/lib/fiscalData'
import { formatNCM } from '@/lib/formatters'
import { Input } from '@/components/ui/input'
import { ChevronDown, Check, X, Search } from 'lucide-react'
import { cn } from '@/lib/utils'

interface NcmComboboxProps {
  value: string
  onChange: (value: string) => void
  disabled?: boolean
  className?: string
  placeholder?: string
}

export function NcmCombobox({
  value,
  onChange,
  disabled = false,
  className,
  placeholder = '0000.00.00',
}: NcmComboboxProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [searchFilter, setSearchFilter] = useState('')
  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listboxId = useId()

  // Sincroniza o texto do filtro com a digitação quando o menu é aberto
  useEffect(() => {
    if (isOpen) {
      setSearchFilter(value || '')
    }
  }, [isOpen, value])

  // Fecha dropdown ao clicar fora
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [])

  // Fecha dropdown ao pressionar Escape
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsOpen(false)
      }
    }
    if (isOpen) {
      document.addEventListener('keydown', handleKeyDown)
      return () => {
        document.removeEventListener('keydown', handleKeyDown)
      }
    }
  }, [isOpen])

  // Filtragem das sugestões com base na digitação
  const cleanFilter = searchFilter.trim().toLowerCase().replace(/\D/g, '')
  const textFilter = searchFilter.trim().toLowerCase()

  const filteredOptions = COMMON_NCMS.filter((item) => {
    if (!textFilter) return true
    const itemCodeClean = item.code.replace(/\D/g, '')
    const itemCode = item.code.toLowerCase()
    const itemDesc = item.description.toLowerCase()

    // Busca tanto pelo código numérico quanto pelo texto da descrição
    return (
      (cleanFilter && itemCodeClean.includes(cleanFilter)) ||
      itemCode.includes(textFilter) ||
      itemDesc.includes(textFilter)
    )
  })

  // Manipula digitação livre no input
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawValue = e.target.value
    // Aplica a máscara e formatação do NCM
    const formatted = formatNCM(rawValue)
    onChange(formatted)
    setSearchFilter(formatted)
    if (!isOpen) {
      setIsOpen(true)
    }
  }

  // Manipula seleção de um item da lista
  const handleSelectOption = (option: NCMOption) => {
    onChange(option.code)
    setIsOpen(false)
    inputRef.current?.focus()
  }

  // Limpar campo
  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation()
    onChange('')
    setSearchFilter('')
    inputRef.current?.focus()
  }

  // Descrição do NCM atual, se estiver cadastrado na lista
  const currentOption = COMMON_NCMS.find(
    (n) => n.code.replace(/\D/g, '') === value.replace(/\D/g, '') && value.trim() !== '',
  )

  return (
    <div ref={containerRef} className={cn('relative w-full', className)}>
      <div className="relative flex items-center">
        <Input
          ref={inputRef}
          type="text"
          value={value}
          onChange={handleInputChange}
          onFocus={() => setIsOpen(true)}
          placeholder={placeholder}
          maxLength={10}
          disabled={disabled}
          className="h-9 pr-14 text-xs font-mono bg-white"
          aria-expanded={isOpen}
          aria-controls={listboxId}
          aria-autocomplete="list"
        />

        <div className="absolute right-1 flex items-center gap-0.5">
          {value && !disabled && (
            <button
              type="button"
              onClick={handleClear}
              className="p-1 text-slate-400 hover:text-slate-600 rounded transition-colors"
              title="Limpar NCM"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => !disabled && setIsOpen((prev) => !prev)}
            disabled={disabled}
            className="p-1 text-slate-400 hover:text-slate-600 rounded transition-colors"
            title="Alternar lista de sugestões NCM"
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

      {/* Descrição contextual caso o NCM digitado seja reconhecido */}
      {currentOption && !isOpen && (
        <p className="mt-1 text-[11px] text-slate-500 truncate" title={currentOption.description}>
          <span className="font-medium text-teal-700">Sugestão vinculada:</span>{' '}
          {currentOption.description}
        </p>
      )}

      {/* Dropdown de sugestões */}
      {isOpen && !disabled && (
        <div
          id={listboxId}
          role="listbox"
          className="absolute z-50 left-0 right-0 mt-1 max-h-60 overflow-y-auto rounded-md border border-slate-200 bg-white p-1 text-xs shadow-lg"
        >
          <div className="px-2 py-1 text-[10px] font-semibold text-slate-400 uppercase tracking-wider border-b border-slate-100 flex items-center justify-between">
            <span className="flex items-center gap-1">
              <Search className="h-3 w-3" /> NCMs Sugeridos ({filteredOptions.length})
            </span>
            <span className="text-slate-400 font-normal">Aceita digitação livre</span>
          </div>

          {filteredOptions.length === 0 ? (
            <div className="p-3 text-center text-slate-500">
              <p className="text-xs">Nenhum NCM sugerido com esse filtro.</p>
              <p className="text-[11px] text-teal-700 font-medium mt-1">
                O código digitado ({value || 'vazio'}) será salvo normalmente.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-50 py-1">
              {filteredOptions.map((opt) => {
                const isSelected = value && opt.code.replace(/\D/g, '') === value.replace(/\D/g, '')

                return (
                  <button
                    key={opt.code}
                    type="button"
                    role="option"
                    aria-selected={Boolean(isSelected)}
                    onClick={() => handleSelectOption(opt)}
                    className={cn(
                      'w-full text-left px-2.5 py-1.5 rounded flex items-start justify-between gap-2 hover:bg-teal-50 transition-colors',
                      isSelected ? 'bg-teal-50 text-teal-900 font-medium' : 'text-slate-700',
                    )}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-bold text-slate-900 text-xs">
                          {opt.code}
                        </span>
                        {isSelected && (
                          <span className="text-[10px] bg-teal-100 text-teal-800 px-1.5 py-0.2 rounded font-sans">
                            Selecionado
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate mt-0.5">
                        {opt.description}
                      </div>
                    </div>
                    {isSelected && <Check className="h-4 w-4 text-teal-700 shrink-0 mt-0.5" />}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
