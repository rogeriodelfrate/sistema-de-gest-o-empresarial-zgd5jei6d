// src/components/products/NfseNacionalCombobox.tsx
import React, { useState, useRef, useEffect, useMemo } from 'react'
import { Check, ChevronsUpDown, Search, X } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import {
  NFSE_NACIONAL_SERVICES,
  NfseNacionalServiceOption,
  searchNfseNacionalServices,
} from '@/data/nfseNacionalServices'

interface NfseNacionalComboboxProps {
  value: string
  onChange: (value: string, option?: NfseNacionalServiceOption) => void
  placeholder?: string
  className?: string
  disabled?: boolean
}

export function NfseNacionalCombobox({
  value,
  onChange,
  placeholder = 'Ex: 07.03.01 ou busque por descrição/engenharia...',
  className = '',
  disabled = false,
}: NfseNacionalComboboxProps) {
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const containerRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  // Encontrar o item selecionado atual
  const selectedOption = useMemo(() => {
    if (!value) return undefined
    const clean = value.trim().replace(/\./g, '')
    return NFSE_NACIONAL_SERVICES.find(
      (it) => it.code === value || it.code.replace(/\./g, '') === clean,
    )
  }, [value])

  // Filtrar opções conforme a busca
  const filtered = useMemo(() => {
    return searchNfseNacionalServices(search)
  }, [search])

  // Fechar dropdown ao clicar fora
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const handleSelect = (option: NfseNacionalServiceOption) => {
    onChange(option.code, option)
    setOpen(false)
    setSearch('')
  }

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation()
    onChange('')
    setSearch('')
  }

  return (
    <div ref={containerRef} className={`relative ${className}`}>
      {/* Gatilho principal */}
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        onClick={() => {
          if (!disabled) {
            setOpen((prev) => !prev)
            setTimeout(() => inputRef.current?.focus(), 50)
          }
        }}
        onKeyDown={(e) => {
          if (!disabled && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault()
            setOpen((prev) => !prev)
          }
        }}
        className={`flex min-h-[38px] w-full items-center justify-between rounded-md border bg-white px-3 py-1.5 text-xs transition-colors shadow-sm cursor-pointer ${
          open
            ? 'border-purple-600 ring-2 ring-purple-500/20'
            : 'border-slate-200 hover:border-slate-300'
        } ${disabled ? 'opacity-50 cursor-not-allowed bg-slate-50' : ''}`}
      >
        <div className="flex items-center gap-2 flex-1 min-w-0 pr-2">
          {selectedOption ? (
            <div className="flex items-center gap-2 min-w-0">
              <Badge
                variant="outline"
                className="font-mono font-bold text-purple-700 bg-purple-50 border-purple-200 px-1.5 py-0 text-[11px] shrink-0"
              >
                {selectedOption.code}
              </Badge>
              <span className="text-slate-700 truncate text-xs" title={selectedOption.description}>
                {selectedOption.description}
              </span>
            </div>
          ) : value ? (
            <div className="flex items-center gap-2">
              <span className="font-mono font-bold text-purple-700 text-xs">{value}</span>
              <span className="text-slate-400 text-[11px]">(Código manual)</span>
            </div>
          ) : (
            <span className="text-slate-400 text-xs truncate">{placeholder}</span>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {value && !disabled && (
            <button
              type="button"
              onClick={handleClear}
              className="text-slate-400 hover:text-slate-600 p-0.5 rounded"
              title="Limpar seleção"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <ChevronsUpDown className="h-4 w-4 text-slate-400 shrink-0" />
        </div>
      </div>

      {/* Dropdown de pesquisa e lista */}
      {open && (
        <div className="absolute left-0 right-0 top-full mt-1.5 z-50 rounded-md border border-slate-200 bg-white shadow-lg animate-in fade-in-0 zoom-in-95">
          {/* Caixa de pesquisa */}
          <div className="p-2 border-b border-slate-100 flex items-center gap-2 bg-slate-50/70">
            <Search className="h-4 w-4 text-slate-400 shrink-0 ml-1" />
            <Input
              ref={inputRef}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Digite o código (ex: 07.03.01) ou termos..."
              className="h-8 text-xs border-0 bg-transparent focus-visible:ring-0 shadow-none px-1"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="text-slate-400 hover:text-slate-600 p-1"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Dica do padrão nacional */}
          <div className="px-3 py-1 bg-purple-50/50 border-b border-purple-100 text-[10px] text-purple-700 flex items-center justify-between">
            <span>Padrão NFS-e Nacional (Receita Federal) • 6 dígitos</span>
            <span className="font-semibold">{filtered.length} código(s) encontrado(s)</span>
          </div>

          {/* Lista com scroll */}
          <div className="max-h-60 overflow-y-auto p-1 divide-y divide-slate-50">
            {filtered.length === 0 ? (
              <div className="p-4 text-center">
                <p className="text-xs text-slate-500 mb-2">
                  Nenhum código encontrado para &quot;{search}&quot;
                </p>
                {search.trim().length >= 4 && (
                  <button
                    type="button"
                    onClick={() => {
                      onChange(search.trim())
                      setOpen(false)
                    }}
                    className="text-xs text-purple-700 hover:text-purple-800 font-semibold underline"
                  >
                    Usar &quot;{search.trim()}&quot; como código customizado
                  </button>
                )}
              </div>
            ) : (
              filtered.map((opt) => {
                const isSelected =
                  value === opt.code || value.replace(/\./g, '') === opt.code.replace(/\./g, '')
                return (
                  <button
                    key={opt.code}
                    type="button"
                    onClick={() => handleSelect(opt)}
                    className={`w-full text-left px-2.5 py-2 rounded flex items-start gap-2.5 transition-colors ${
                      isSelected
                        ? 'bg-purple-50 text-purple-900 font-medium'
                        : 'hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <Check
                      className={`h-4 w-4 mt-0.5 shrink-0 ${
                        isSelected ? 'text-purple-600 opacity-100' : 'opacity-0'
                      }`}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-0.5">
                        <span className="font-mono font-bold text-xs text-purple-700">
                          {opt.code}
                        </span>
                        <span className="text-[10px] text-slate-400 font-mono">
                          LC 116: {opt.lc116_4}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 leading-snug line-clamp-2">
                        {opt.description}
                      </p>
                    </div>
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
