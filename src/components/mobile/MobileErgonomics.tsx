import React from 'react'
import { Plus, Minus } from 'lucide-react'
import { cn } from '@/lib/utils'

/**
 * ============================================================================
 * GUIA DE PADRÕES DE ERGONOMIA MOBILE-FIRST (Mini-ERP RD Engenharia)
 * ============================================================================
 *
 * Este conjunto de utilitários e componentes implementa as regras aprovadas
 * de usabilidade móvel (PWA em celulares) para visualização e edição confortável:
 *
 * 1. Alvos de Toque (Touch Targets):
 *    - Mínimo de 44px a 48px de altura/largura em qualquer botão clicável com o polegar.
 *    - Classe utilitária: `MOBILE_TOUCH_TARGET = 'min-h-[44px] min-w-[44px]'`
 *
 * 2. Inputs e Selects Móveis:
 *    - Altura confortável mínima de 48px no mobile (`h-12 text-sm sm:h-9 sm:text-xs`).
 *    - Evita zoom automático em iOS (Safari exige font-size >= 16px ou layout fluido).
 *    - Classe utilitária: `MOBILE_INPUT_CLASS`
 *
 * 3. Stepper de Quantidade (- / +):
 *    - Componente `<MobileQuantityStepper />` com botões grandes de menos e mais.
 *    - Permite digitar o valor e também incrementar/decrementar com 1 toque.
 *
 * 4. Botão de Ação Principal Fixo no Rodapé:
 *    - Componente `<MobileStickyBottomBar />` e `<MobileStickyActionButton />`.
 *    - Fixado em `fixed bottom-0 left-0 right-0 z-30 lg:hidden` com safe-area padding.
 *    - Adiciona espaço compensatório inferior na página (`pb-24 lg:pb-0`) para
 *      que nenhum conteúdo fique encoberto pelo botão fixo.
 *
 * 5. Card de Listagem Vertical Mobile:
 *    - Usado em telas <1024px substituindo a tabela horizontal sem gerar scroll lateral.
 *    - Preserva rigorosamente 100% dos dados, badges, status e ações do desktop.
 *
 * ============================================================================
 */

export const MOBILE_TOUCH_TARGET = 'min-h-[48px] min-w-[48px] text-base lg:text-sm'

export const MOBILE_INPUT_CLASS =
  'h-12 lg:h-9 text-base lg:text-xs font-medium rounded-xl lg:rounded-md transition-colors'

export const MOBILE_SELECT_TRIGGER_CLASS =
  'h-12 lg:h-9 text-base lg:text-xs font-medium rounded-xl lg:rounded-md'

export const MOBILE_CARD_CLASS =
  'rounded-2xl lg:rounded-xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs hover:border-slate-300 transition-all space-y-4'

export const MOBILE_PAGE_CONTAINER_CLASS = 'space-y-4 sm:space-y-6 pb-28 lg:pb-6'

/**
 * Barra fixa inferior no celular para ações principais (ex: "Nova Proposta", "Salvar")
 * Ocultada automaticamente em telas desktop (≥1024px).
 */
export interface MobileStickyBottomBarProps {
  children: React.ReactNode
  className?: string
}

export function MobileStickyBottomBar({ children, className }: MobileStickyBottomBarProps) {
  return (
    <div
      className={cn(
        'fixed bottom-0 left-0 right-0 z-30 lg:hidden',
        'bg-white/95 backdrop-blur-md border-t border-slate-200 shadow-lg',
        'p-3 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))]',
        className,
      )}
    >
      <div className="max-w-md mx-auto w-full">{children}</div>
    </div>
  )
}

/**
 * Stepper ergonômico de quantidade (- / +) com alvos de toque grandes.
 * No desktop se comporta de forma compacta e no mobile fornece botões táteis generosos.
 */
export interface MobileQuantityStepperProps {
  value: number
  onChange: (val: number) => void
  min?: number
  max?: number
  step?: number
  disabled?: boolean
  className?: string
  unitLabel?: string
}

export function MobileQuantityStepper({
  value,
  onChange,
  min = 0,
  max = 99999,
  step = 1,
  disabled = false,
  className,
  unitLabel,
}: MobileQuantityStepperProps) {
  const handleDecrement = () => {
    if (disabled) return
    const next = Math.max(min, Number((value - step).toFixed(2)))
    onChange(next)
  }

  const handleIncrement = () => {
    if (disabled) return
    const next = Math.min(max, Number((value + step).toFixed(2)))
    onChange(next)
  }

  return (
    <div
      className={cn(
        'inline-flex items-center rounded-lg border border-slate-300 bg-white p-0.5 shadow-2xs',
        disabled && 'opacity-60 cursor-not-allowed',
        className,
      )}
    >
      <button
        type="button"
        disabled={disabled || value <= min}
        onClick={handleDecrement}
        aria-label="Diminuir quantidade"
        className="h-10 w-9 sm:h-7 sm:w-7 rounded-md bg-slate-50 hover:bg-slate-100 disabled:opacity-40 disabled:hover:bg-slate-50 text-slate-700 flex items-center justify-center border border-slate-200 active:scale-95 transition-all shrink-0"
      >
        <Minus className="h-4 w-4 sm:h-3 sm:w-3" />
      </button>

      <div className="flex items-center justify-center px-1.5 min-w-[52px] sm:min-w-[42px]">
        <input
          type="number"
          inputMode="decimal"
          min={min}
          max={max}
          step="any"
          disabled={disabled}
          value={isNaN(value) || value === 0 ? '' : value}
          placeholder="0"
          onChange={(e) => {
            const raw = e.target.value
            if (raw === '') {
              onChange(0)
              return
            }
            const parsed = parseFloat(raw)
            onChange(isNaN(parsed) ? 0 : parsed)
          }}
          className="w-12 sm:w-10 text-center font-mono font-bold text-sm sm:text-xs bg-transparent border-none focus:outline-hidden text-slate-900 p-0"
        />
        {unitLabel && (
          <span className="text-[10px] text-slate-500 font-medium ml-0.5 select-none">
            {unitLabel}
          </span>
        )}
      </div>

      <button
        type="button"
        disabled={disabled || value >= max}
        onClick={handleIncrement}
        aria-label="Aumentar quantidade"
        className="h-10 w-9 sm:h-7 sm:w-7 rounded-md bg-slate-50 hover:bg-slate-100 disabled:opacity-40 disabled:hover:bg-slate-50 text-slate-700 flex items-center justify-center border border-slate-200 active:scale-95 transition-all shrink-0"
      >
        <Plus className="h-4 w-4 sm:h-3 sm:w-3" />
      </button>
    </div>
  )
}
