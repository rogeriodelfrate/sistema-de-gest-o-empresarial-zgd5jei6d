import { Building2, Network } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { nomeExibicaoCliente } from '@/services/clienteMatrizFilialService'

/**
 * Badges de MATRIZ / FILIAL para a listagem de clientes.
 * A relação fica visível: badge "Matriz" com tooltip das filiais e,
 * na linha da filial, badge "Filial de <matriz>".
 */

export function MatrizBadge({ filiaisCount }: { filiaisCount: number }) {
  return (
    <TooltipProvider delayDuration={200}>
      <Tooltip>
        <TooltipTrigger asChild>
          <span
            className="inline-flex items-center gap-1 rounded-full bg-indigo-100 border border-indigo-300 px-2 py-0.5 text-[10px] font-bold text-indigo-800 whitespace-nowrap cursor-help"
            aria-label={
              filiaisCount > 0
                ? `Matriz com ${filiaisCount} ${filiaisCount === 1 ? 'filial' : 'filiais'}`
                : 'Matriz'
            }
          >
            <Building2 className="h-3 w-3" />
            Matriz
            {filiaisCount > 0 && (
              <span className="font-semibold text-indigo-600">· {filiaisCount}</span>
            )}
          </span>
        </TooltipTrigger>
        {filiaisCount > 0 && (
          <TooltipContent side="top" className="text-xs max-w-xs">
            Possui {filiaisCount} {filiaisCount === 1 ? 'filial vinculada' : 'filiais vinculadas'}
          </TooltipContent>
        )}
      </Tooltip>
    </TooltipProvider>
  )
}

export function FilialBadge({ matrizNome, className }: { matrizNome: string; className?: string }) {
  return (
    <TooltipProvider delayDuration={200}>
      <Tooltip>
        <TooltipTrigger asChild>
          <span
            className={cn(
              'inline-flex items-center gap-1 rounded-full bg-slate-100 border border-slate-300 px-2 py-0.5 text-[10px] font-semibold text-slate-700 whitespace-nowrap cursor-help',
              className,
            )}
            aria-label={`Filial de ${matrizNome}`}
          >
            <Network className="h-3 w-3 text-slate-500" />
            <span className="max-w-[180px] truncate">Filial de {matrizNome}</span>
          </span>
        </TooltipTrigger>
        <TooltipContent side="top" className="text-xs max-w-xs">
          Vinculada como filial de <span className="font-semibold">{matrizNome}</span>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}

export { nomeExibicaoCliente }
