/* Textarea Component - A component that displays a textarea - from shadcn/ui (exposes Textarea) */
import * as React from 'react'

import { cn } from '@/lib/utils'

const Textarea = React.forwardRef<HTMLTextAreaElement, React.ComponentProps<'textarea'>>(
  ({ className, onKeyDown, ...props }, ref) => {
    const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
      // Regra Ergonomia Mobile: Enter em Textarea é estritamente quebra de linha normal.
      // Impede qualquer propagação que tente disparar submit acidental.
      if (e.key === 'Enter') {
        e.stopPropagation()
      }
      onKeyDown?.(e)
    }

    return (
      <textarea
        onKeyDown={handleKeyDown}
        className={cn(
          'flex min-h-[96px] lg:min-h-[80px] w-full rounded-lg lg:rounded-md border border-input bg-background px-3.5 py-2.5 text-base lg:text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 transition-colors',
          className,
        )}
        ref={ref}
        {...props}
      />
    )
  },
)
Textarea.displayName = 'Textarea'

export { Textarea }
