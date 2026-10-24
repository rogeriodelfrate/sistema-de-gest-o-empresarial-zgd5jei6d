/* Input Component - A component that displays an input - from shadcn/ui (exposes Input) */
import * as React from 'react'

import { cn } from '@/lib/utils'

const Input = React.forwardRef<HTMLInputElement, React.ComponentProps<'input'>>(
  ({ className, type, onKeyDown, ...props }, ref) => {
    const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
      // Regra Ergonomia Mobile: Enter nunca submete formulário silenciosamente (apenas botões de enviar/salvar)
      if (e.key === 'Enter') {
        // Se o chamador tiver onKeyDown personalizado, repassa
        if (onKeyDown) {
          onKeyDown(e)
        }
        // Se não foi cancelado pelo evento específico, previne a submissão nativa do form com Enter
        if (!e.defaultPrevented) {
          e.preventDefault()
        }
        return
      }
      onKeyDown?.(e)
    }

    return (
      <input
        type={type}
        onKeyDown={handleKeyDown}
        className={cn(
          'flex h-12 lg:h-10 w-full rounded-lg lg:rounded-md border border-input bg-background px-3.5 py-2.5 text-base lg:text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 transition-colors',
          className,
        )}
        ref={ref}
        {...props}
      />
    )
  },
)
Input.displayName = 'Input'

export { Input }
