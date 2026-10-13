import React from 'react'
import { ExternalLink, Navigation2, Compass, Info } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { buildNavigationUrls, NavigationTarget } from '@/lib/fleetNavigation'

export interface FleetNavigationActionsProps {
  target: NavigationTarget
  /** Tema visual: 'card' (fundo escuro da sessão ativa) ou 'dialog' (fundo claro do modal) */
  variant?: 'card' | 'dialog'
  /** Título customizado para o bloco de navegação */
  customTitle?: string
  /** Se deve mostrar o aviso obrigatório de manter o app aberto para o monitoramento de rodízio */
  showAppOpenNotice?: boolean
  className?: string
}

// Ícones SVG fiéis do Google Maps e Waze para reconhecimento imediato pelo motorista
export function GoogleMapsIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
      <path
        d="M24 4C15.163 4 8 11.163 8 20c0 11.25 14.2 23.05 15.2 23.85a1.2 1.2 0 0 0 1.6 0C25.8 43.05 40 31.25 40 20c0-8.837-7.163-16-16-16z"
        fill="#EA4335"
      />
      <circle cx="24" cy="20" r="7" fill="#FFFFFF" />
      <circle cx="24" cy="20" r="5" fill="#4285F4" />
    </svg>
  )
}

export function WazeIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M19.34 9.43A7.54 7.54 0 0 0 12 2a7.55 7.55 0 0 0-7.34 7.43A6.29 6.29 0 0 0 2 15.28 6.3 6.3 0 0 0 7.8 21.5h.35c.74.8 1.8 1.3 3 1.3a3.9 3.9 0 0 0 3-1.3h2.3a3.8 3.8 0 0 0 3.2 1.3c1.2 0 2.26-.5 3-1.3h.15A5.85 5.85 0 0 0 22 15.65a6.04 6.04 0 0 0-2.66-6.22zM8.5 11a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm7 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm-6.85 4.5a.75.75 0 0 1 .75-.75h5.2a.75.75 0 0 1 0 1.5h-5.2a.75.75 0 0 1-.75-.75z" />
    </svg>
  )
}

export const FleetNavigationActions: React.FC<FleetNavigationActionsProps> = ({
  target,
  variant = 'dialog',
  customTitle,
  showAppOpenNotice = true,
  className = '',
}) => {
  const nav = buildNavigationUrls(target)

  if (!nav.hasValidTarget) {
    return null
  }

  const isDark = variant === 'card'

  return (
    <div
      className={`rounded-xl transition-all ${
        isDark
          ? 'bg-slate-900/70 border border-emerald-500/30 p-3 space-y-2.5 text-white'
          : 'bg-gradient-to-br from-sky-50/90 via-blue-50/50 to-indigo-50/70 border border-sky-200/90 p-3 space-y-2.5 text-slate-800'
      } ${className}`}
    >
      {/* Cabeçalho com destino e badge */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Navigation2
            className={`h-4 w-4 shrink-0 ${isDark ? 'text-emerald-400' : 'text-sky-700'}`}
          />
          <span className="text-xs font-bold truncate">
            {customTitle || 'Navegação GPS para o Destino'}
          </span>
        </div>
        <Badge
          variant="outline"
          className={`text-[10px] px-1.5 py-0.5 shrink-0 ${
            nav.isCoordinateBased
              ? isDark
                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                : 'bg-emerald-50 text-emerald-800 border-emerald-300 font-medium'
              : isDark
                ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                : 'bg-sky-50 text-sky-800 border-sky-300 font-medium'
          }`}
        >
          {nav.isCoordinateBased ? '📍 Coordenadas GPS' : '🏷️ Endereço'}
        </Badge>
      </div>

      {nav.destinationLabel && (
        <p
          className={`text-[11px] truncate leading-tight ${
            isDark ? 'text-slate-300 font-mono' : 'text-slate-600'
          }`}
          title={nav.destinationLabel}
        >
          Destino: <strong>{nav.destinationLabel}</strong>
        </p>
      )}

      {/* Botões de Ação para Google Maps e Waze */}
      <div className="grid grid-cols-2 gap-2 pt-0.5">
        <a
          href={nav.googleMapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-xs font-bold shadow-xs transition-all active:scale-95 ${
            isDark
              ? 'bg-white hover:bg-slate-100 text-slate-900 border border-slate-200'
              : 'bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 hover:border-slate-400'
          }`}
          title="Abrir rota no Google Maps (abre app no celular)"
        >
          <GoogleMapsIcon className="h-4 w-4 shrink-0" />
          <span>Google Maps</span>
          <ExternalLink className="h-3 w-3 opacity-60 ml-auto shrink-0" />
        </a>

        <a
          href={nav.wazeUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-xs font-bold shadow-xs bg-[#33CCFF] hover:bg-[#28b8e6] text-slate-950 transition-all active:scale-95 border border-[#1cb0df]"
          title="Abrir rota no Waze (abre app no celular)"
        >
          <WazeIcon className="h-4 w-4 shrink-0 text-slate-950" />
          <span>Waze</span>
          <ExternalLink className="h-3 w-3 opacity-70 ml-auto shrink-0" />
        </a>
      </div>

      {/* Aviso obrigatório: manter o aplicativo aberto durante o trajeto */}
      {showAppOpenNotice && (
        <div
          className={`flex items-start gap-2 p-2 rounded-lg text-[11px] leading-snug border ${
            isDark
              ? 'bg-emerald-950/50 border-emerald-500/30 text-emerald-200'
              : 'bg-amber-50/90 border-amber-300/80 text-amber-950'
          }`}
        >
          <Info
            className={`h-4 w-4 shrink-0 mt-0.5 ${isDark ? 'text-emerald-400' : 'text-amber-600'}`}
          />
          <div className="space-y-0.5">
            <span className="font-semibold block">
              Abra a navegação no Google Maps ou Waze e mantenha este aplicativo aberto:
            </span>
            <span className="text-[10px] opacity-90 block">
              O alerta de rodízio periódico continua ativo durante o trajeto apenas com o aplicativo
              em uso na tela.
            </span>
          </div>
        </div>
      )}
    </div>
  )
}

export default FleetNavigationActions
