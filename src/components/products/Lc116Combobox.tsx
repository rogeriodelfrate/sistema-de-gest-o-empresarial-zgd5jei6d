import React, { useState, useRef, useEffect, useId } from 'react'
import { COMMON_LC116, LC116Option } from '@/lib/fiscalData'
import { Input } from '@/components/ui/input'
import { ChevronDown, Check, X, Search } from 'lucide-react'
import { cn } from '@/lib/utils'

interface Lc116ComboboxProps {
  value: string
  onChange: (value: string, option?: LC116Option) => void
  onSelectOption?: (option: LC116Option) => void
  disabled?: boolean
  className?: string
  placeholder?: string
}

export function Lc116Combobox({
  value,
  onChange,
  onSelectOption,
  disabled = false,
  className,
  placeholder = 'Ex: 14.06 ou 07498',
}: Lc116ComboboxProps) {
  const [isOpen, setIsOpen] = useState(false)
  const [searchFilter, setSearchFilter] = useState('')
  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listboxId = useId()

  useEffect(() => {
    if (isOpen) {
      setSearchFilter(value || '')
    }
  }, [isOpen, value])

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

  const textFilter = searchFilter.trim().toLowerCase()
  const cleanFilter = searchFilter.trim().toLowerCase().replace(/[^\w]/g, '')

  const filteredOptions = COMMON_LC116.filter((item) => {
    if (!textFilter) return true
    const itemCodeClean = item.code.replace(/[^\w]/g, '').toLowerCase()
    const itemLcClean = item.itemLc.replace(/[^\w]/g, '').toLowerCase()
    const itemNacClean = (item.codigoNacional || '').replace(/[^\w]/g, '').toLowerCase()
    const itemCode = item.code.toLowerCase()
    const itemDesc = item.description.toLowerCase()

    return (
      (cleanFilter &&
        (itemCodeClean.includes(cleanFilter) ||
          itemLcClean.includes(cleanFilter) ||
          itemNacClean.includes(cleanFilter))) ||
      itemCode.includes(textFilter) ||
      item.itemLc.toLowerCase().includes(textFilter) ||
      itemDesc.includes(textFilter)
    )
  })

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawValue = e.target.value
    onChange(rawValue)
    setSearchFilter(rawValue)
    if (!isOpen) {
      setIsOpen(true)
    }
  }

  const handleSelectOption = (option: LC116Option) => {
    onChange(option.code, option)
    if (onSelectOption) {
      onSelectOption(option)
    }
    setIsOpen(false)
    inputRef.current?.focus()
  }

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation()
    onChange('')
    setSearchFilter('')
    inputRef.current?.focus()
  }

  // Descrição do código atual, se estiver na lista
  const currentOption = COMMON_LC116.find(
    (n) =>
      (n.code === value ||
        n.itemLc === value ||
        n.codigoNacional === value ||
        n.code.replace(/[^\w]/g, '') === value.replace(/[^\w]/g, '')) &&
      value.trim() !== '',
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
              title="Limpar código"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => !disabled && setIsOpen((prev) => !prev)}
            disabled={disabled}
            className="p-1 text-slate-400 hover:text-slate-600 rounded transition-colors"
            title="Alternar lista de códigos LC 116"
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

      {currentOption && !isOpen && (
        <p className="mt-1 text-[11px] text-slate-500 truncate" title={currentOption.description}>
          <span className="font-medium text-teal-700">Item LC 116 ({currentOption.itemLc}):</span>{' '}
          {currentOption.description}
        </p>
      )}

      {isOpen && !disabled && (
        <div
          id={listboxId}
          role="listbox"
          className="absolute z-50 left-0 right-0 mt-1 max-h-64 overflow-y-auto rounded-md border border-slate-200 bg-white p-1 text-xs shadow-lg"
        >
          <div className="px-2 py-1 text-[10px] font-semibold text-slate-400 uppercase tracking-wider border-b border-slate-100 flex items-center justify-between">
            <span className="flex items-center gap-1">
              <Search className="h-3 w-3" /> Tabela LC 116 / GOV ({filteredOptions.length})
            </span>
            <span className="text-slate-400 font-normal">Aceita digitação livre</span>
          </div>

          {filteredOptions.length === 0 ? (
            <div className="p-3 text-center text-slate-500">
              <p className="text-xs">Nenhum código sugerido encontrado com esse filtro.</p>
              <p className="text-[11px] text-teal-700 font-medium mt-1">
                O valor digitado ({value || 'vazio'}) será salvo normalmente (digitação livre
                permitida).
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-50 py-1">
              {filteredOptions.map((opt) => {
                const isSelected =
                  value &&
                  (opt.code === value ||
                    opt.itemLc === value ||
                    opt.codigoNacional === value ||
                    opt.code.replace(/[^\w]/g, '') === value.replace(/[^\w]/g, ''))

                return (
                  <button
                    key={opt.code + opt.itemLc}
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
                          {opt.itemLc}
                        </span>
                        {opt.codigoNacional && (
                          <span className="font-mono text-[10px] text-slate-500 bg-slate-100 px-1 py-0.2 rounded">
                            GOV: {opt.codigoNacional}
                          </span>
                        )}
                        {isSelected && (
                          <span className="text-[10px] bg-teal-100 text-teal-800 px-1.5 py-0.2 rounded font-sans">
                            Selecionado
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-500 line-clamp-2 mt-0.5">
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
