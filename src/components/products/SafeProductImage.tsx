import React, { useState } from 'react'
import { Package } from 'lucide-react'

interface SafeProductImageProps {
  src?: string | null
  alt?: string
  className?: string
  fallbackClassName?: string
  iconSize?: 'sm' | 'md' | 'lg'
}

/**
 * Exibe imagens de produtos a partir de URLs http/https ou imagens locais,
 * com tratamento elegante de erro e placeholder discreto para nunca quebrar layout.
 */
export function SafeProductImage({
  src,
  alt = 'Produto',
  className = 'h-10 w-10 rounded object-cover',
  fallbackClassName = 'h-10 w-10 rounded bg-slate-100 flex items-center justify-center text-slate-400 border border-slate-200 shrink-0',
  iconSize = 'sm',
}: SafeProductImageProps) {
  const [hasError, setHasError] = useState(false)

  const cleanSrc = (src || '').trim()

  if (!cleanSrc || hasError) {
    const iconClass = iconSize === 'lg' ? 'h-6 w-6' : iconSize === 'md' ? 'h-4 w-4' : 'h-3.5 w-3.5'
    return (
      <div className={fallbackClassName} title={alt} aria-label={alt}>
        <Package className={`${iconClass} text-slate-400`} />
      </div>
    )
  }

  return (
    <img
      src={cleanSrc}
      alt={alt}
      loading="lazy"
      onError={() => setHasError(true)}
      className={className}
    />
  )
}
