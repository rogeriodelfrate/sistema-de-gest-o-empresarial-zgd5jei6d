import React, { useState, useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Search, ExternalLink, ChevronRight, X } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface DrilldownColumn<T = any> {
  header: string
  accessor?: keyof T | string
  render?: (row: T) => React.ReactNode
  className?: string
  align?: 'left' | 'center' | 'right'
}

export interface DrilldownAction<T = any> {
  label?: string | ((row: T) => string)
  href?: (row: T) => string
  onClick?: (row: T) => void
  icon?: React.ElementType
}

export interface DrilldownModalProps<T = any> {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  subtitle?: string
  badgeText?: string
  badgeVariant?: 'default' | 'outline' | 'secondary' | 'destructive'
  data: T[]
  columns: DrilldownColumn<T>[]
  primaryAction?: DrilldownAction<T>
  searchPlaceholder?: string
  searchFilter?: (item: T, search: string) => boolean
  emptyMessage?: string
  footerNote?: React.ReactNode
  viewAllLink?: {
    label: string
    href: string
  }
}

export function DashboardDrilldownModal<T = any>({
  open,
  onOpenChange,
  title,
  subtitle,
  badgeText,
  badgeVariant = 'outline',
  data,
  columns,
  primaryAction,
  searchPlaceholder = 'Buscar registros...',
  searchFilter,
  emptyMessage = 'Nenhum registro encontrado.',
  footerNote,
  viewAllLink,
}: DrilldownModalProps<T>) {
  const [searchTerm, setSearchTerm] = useState('')

  const filteredData = useMemo(() => {
    if (!searchTerm.trim()) return data
    const term = searchTerm.toLowerCase()

    if (searchFilter) {
      return data.filter((item) => searchFilter(item, term))
    }

    // Default search through string values in item
    return data.filter((item: any) => {
      try {
        return JSON.stringify(item).toLowerCase().includes(term)
      } catch {
        return false
      }
    })
  }, [data, searchTerm, searchFilter])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl w-[95vw] max-h-[90vh] p-0 flex flex-col gap-0 overflow-hidden sm:rounded-xl">
        {/* Header */}
        <DialogHeader className="p-4 sm:p-5 border-b border-slate-200 bg-slate-50/70 shrink-0 pr-12">
          <div className="flex flex-wrap items-center gap-2">
            <DialogTitle className="text-base sm:text-lg font-bold text-slate-900 leading-tight">
              {title}
            </DialogTitle>
            {badgeText && (
              <Badge variant={badgeVariant} className="text-xs font-mono">
                {badgeText}
              </Badge>
            )}
            <Badge variant="secondary" className="text-xs font-mono ml-auto">
              {filteredData.length} de {data.length}
            </Badge>
          </div>
          {subtitle && (
            <DialogDescription className="text-xs text-slate-500 mt-1">
              {subtitle}
            </DialogDescription>
          )}

          {/* Busca rápida */}
          {data.length > 3 && (
            <div className="relative mt-3">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <Input
                type="text"
                placeholder={searchPlaceholder}
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-8 h-8 text-xs bg-white border-slate-200"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="absolute right-2 top-2 text-slate-400 hover:text-slate-600"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          )}
        </DialogHeader>

        {/* Corpo com scroll */}
        <div className="overflow-y-auto overflow-x-auto flex-1 divide-y divide-slate-100 p-0 max-h-[60vh]">
          {filteredData.length === 0 ? (
            <div className="p-8 text-center text-slate-400 text-xs">{emptyMessage}</div>
          ) : (
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50/80 text-slate-500 font-semibold border-b border-slate-200 sticky top-0 z-10 backdrop-blur-xs">
                <tr>
                  {columns.map((col, idx) => (
                    <th
                      key={idx}
                      className={cn(
                        'px-3.5 py-2.5 whitespace-nowrap',
                        col.align === 'center' && 'text-center',
                        col.align === 'right' && 'text-right',
                        col.className,
                      )}
                    >
                      {col.header}
                    </th>
                  ))}
                  {primaryAction && (
                    <th className="px-3.5 py-2.5 text-right whitespace-nowrap">Ação</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredData.map((row: any, rIdx) => (
                  <tr key={row.id || rIdx} className="hover:bg-slate-50/80 transition-colors">
                    {columns.map((col, cIdx) => {
                      const cellValue = col.render
                        ? col.render(row)
                        : col.accessor
                          ? (row as any)[col.accessor]
                          : null

                      return (
                        <td
                          key={cIdx}
                          className={cn(
                            'px-3.5 py-2.5 text-slate-700 align-middle',
                            col.align === 'center' && 'text-center',
                            col.align === 'right' && 'text-right font-mono',
                            col.className,
                          )}
                        >
                          {cellValue ?? '—'}
                        </td>
                      )
                    })}

                    {primaryAction && (
                      <td className="px-3.5 py-2.5 text-right align-middle whitespace-nowrap">
                        {primaryAction.href ? (
                          <Link to={primaryAction.href(row)} onClick={() => onOpenChange(false)}>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-6 px-2 text-[11px] gap-1 hover:bg-slate-100"
                            >
                              <span>
                                {typeof primaryAction.label === 'function'
                                  ? primaryAction.label(row)
                                  : primaryAction.label || 'Ver'}
                              </span>
                              {primaryAction.icon ? (
                                <primaryAction.icon className="h-3 w-3" />
                              ) : (
                                <ExternalLink className="h-3 w-3" />
                              )}
                            </Button>
                          </Link>
                        ) : primaryAction.onClick ? (
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-6 px-2 text-[11px] gap-1 hover:bg-slate-100"
                            onClick={() => {
                              primaryAction.onClick!(row)
                            }}
                          >
                            <span>
                              {typeof primaryAction.label === 'function'
                                ? primaryAction.label(row)
                                : primaryAction.label || 'Ver'}
                            </span>
                            {primaryAction.icon ? (
                              <primaryAction.icon className="h-3 w-3" />
                            ) : (
                              <ExternalLink className="h-3 w-3" />
                            )}
                          </Button>
                        ) : null}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Footer com link opcional para tela completa */}
        <div className="p-3 sm:p-4 border-t border-slate-200 bg-slate-50/80 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="text-[11px] text-slate-500">
            {footerNote || `${filteredData.length} registro(s) exibido(s)`}
          </div>
          <div className="flex items-center gap-2">
            {viewAllLink && (
              <Link to={viewAllLink.href} onClick={() => onOpenChange(false)}>
                <Button size="sm" variant="outline" className="h-7 text-xs gap-1 font-semibold">
                  <span>{viewAllLink.label}</span>
                  <ExternalLink className="h-3 w-3" />
                </Button>
              </Link>
            )}
            <Button
              size="sm"
              variant="default"
              className="h-7 text-xs bg-slate-900 hover:bg-slate-800 text-white"
              onClick={() => onOpenChange(false)}
            >
              Fechar
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/**
 * Wrapper de KPI interativo para os Dashboards:
 * Garante aparência clicável clara, cursor-pointer, ícone de drill-down discreto
 * e feedback táctil em mobile.
 */
export interface DashboardKpiCardProps {
  title: string
  subtitle?: string
  value: React.ReactNode
  icon?: React.ReactNode
  trend?: React.ReactNode
  onClick?: () => void
  className?: string
  badge?: React.ReactNode
  tooltip?: string
  colorVariant?: 'default' | 'emerald' | 'amber' | 'rose' | 'sky' | 'purple' | 'blue' | 'teal'
}

export function DashboardKpiCard({
  title,
  subtitle,
  value,
  icon,
  trend,
  onClick,
  className,
  badge,
  tooltip,
  colorVariant = 'default',
}: DashboardKpiCardProps) {
  const isClickable = !!onClick

  const colorStyles = {
    default: 'hover:border-slate-300 hover:bg-slate-50/40',
    emerald: 'hover:border-emerald-300 hover:bg-emerald-50/40',
    amber: 'hover:border-amber-300 hover:bg-amber-50/40',
    rose: 'hover:border-rose-300 hover:bg-rose-50/40',
    sky: 'hover:border-sky-300 hover:bg-sky-50/40',
    purple: 'hover:border-purple-300 hover:bg-purple-50/40',
    blue: 'hover:border-blue-300 hover:bg-blue-50/40',
    teal: 'hover:border-teal-300 hover:bg-teal-50/40',
  }[colorVariant]

  return (
    <div
      role={isClickable ? 'button' : undefined}
      tabIndex={isClickable ? 0 : undefined}
      onClick={onClick}
      onKeyDown={(e) => {
        if (isClickable && (e.key === 'Enter' || e.key === ' ')) {
          e.preventDefault()
          onClick()
        }
      }}
      title={tooltip || (isClickable ? 'Clique para ver detalhes' : undefined)}
      className={cn(
        'group relative rounded-xl border border-slate-200 bg-white p-3 sm:p-4 shadow-xs transition-all text-left flex flex-col justify-between',
        isClickable && [
          'cursor-pointer active:scale-[0.99] select-none',
          'focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-slate-900',
          colorStyles,
        ],
        className,
      )}
    >
      <div>
        <div className="flex items-center justify-between gap-1.5 pb-1">
          <span className="text-[10px] sm:text-[11px] font-bold text-slate-500 uppercase tracking-wider truncate">
            {title}
          </span>
          <div className="flex items-center gap-1">
            {badge}
            {icon}
            {isClickable && (
              <ChevronRight className="h-3.5 w-3.5 text-slate-400 group-hover:text-slate-700 group-hover:translate-x-0.5 transition-all" />
            )}
          </div>
        </div>

        <div className="text-xl sm:text-2xl font-bold text-slate-900 mt-1">{value}</div>
      </div>

      {(subtitle || trend) && (
        <div className="mt-2 text-xs flex items-center justify-between gap-2 text-slate-500">
          {subtitle && <span className="truncate text-[11px]">{subtitle}</span>}
          {trend}
        </div>
      )}

      {isClickable && (
        <span className="text-[9px] text-slate-400 mt-1.5 block opacity-0 group-hover:opacity-100 transition-opacity font-medium">
          Toque para detalhar &rarr;
        </span>
      )}
    </div>
  )
}
