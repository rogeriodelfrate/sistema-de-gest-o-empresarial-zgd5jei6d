import React from 'react'
import { Building2, Home, Truck, Building, MapPin, HelpCircle, Loader2 } from 'lucide-react'
import {
  KnownLocation,
  ProximityMatch,
  findClosestKnownLocation,
} from '@/services/geolocationService'

interface LocationChipProps {
  latitude?: number | null
  longitude?: number | null
  semGeolocalizacao?: boolean
  accuracy?: number | null
  knownLocations: KnownLocation[]
  isLoading?: boolean
  className?: string
  showAccuracy?: boolean
}

export const LocationChip: React.FC<LocationChipProps> = ({
  latitude,
  longitude,
  semGeolocalizacao,
  accuracy,
  knownLocations,
  isLoading = false,
  className = '',
  showAccuracy = false,
}) => {
  if (isLoading) {
    return (
      <span
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-600 border border-slate-200 animate-pulse ${className}`}
      >
        <Loader2 className="w-3 h-3 animate-spin text-slate-500 shrink-0" />
        <span>Capturando GPS...</span>
      </span>
    )
  }

  if (
    semGeolocalizacao ||
    latitude == null ||
    longitude == null ||
    isNaN(latitude) ||
    isNaN(longitude)
  ) {
    return (
      <span
        title="Registro sem coordenadas de GPS ou GPS não disponível"
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400 border border-amber-200 dark:border-amber-800 ${className}`}
      >
        <HelpCircle className="w-3 h-3 text-amber-600 shrink-0" />
        <span>Local desconhecido</span>
      </span>
    )
  }

  const match: ProximityMatch | null = findClosestKnownLocation({
    latitude,
    longitude,
    knownLocations,
    thresholdMeters: 500,
  })

  if (!match || match.isUnknownOrFar || !match.location) {
    const titleText = match
      ? `Local desconhecido (+ de 500m do ponto mais próximo: ${match.distanceFormatted})`
      : 'Local desconhecido (fora do raio de tolerância de 500m)'

    return (
      <span
        title={titleText}
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400 border border-amber-200 dark:border-amber-800 ${className}`}
      >
        <HelpCircle className="w-3 h-3 text-amber-600 shrink-0" />
        <span>Local desconhecido</span>
        {match && (
          <span className="text-[9px] text-amber-600/80 font-mono shrink-0">
            • {match.distanceFormatted}
          </span>
        )}
      </span>
    )
  }

  const loc = match.location
  const locType = loc.tipo || loc.type
  const icon =
    locType === 'empresa' ? (
      <Building2 className="w-3 h-3 text-teal-600 shrink-0" />
    ) : locType === 'residencia' || locType === 'residencia_funcionario' ? (
      <Home className="w-3 h-3 text-indigo-600 shrink-0" />
    ) : locType === 'fornecedor' ? (
      <Truck className="w-3 h-3 text-blue-600 shrink-0" />
    ) : loc.id?.startsWith('cliente_unidade_') ? (
      <MapPin className="w-3 h-3 text-emerald-600 shrink-0" />
    ) : (
      <Building className="w-3 h-3 text-emerald-600 shrink-0" />
    )

  const labelText = loc.label || loc.nome || 'Local Conhecido'
  const fullTooltip = `${labelText} — ${match.distanceFormatted} (${loc.enderecoTexto || loc.address || 'Endereço cadastrado'})${
    accuracy ? ` • Precisão GPS: ±${Math.round(accuracy)}m` : ''
  }`

  return (
    <span
      title={fullTooltip}
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 max-w-full truncate ${className}`}
    >
      {icon}
      <span className="truncate font-semibold">{labelText}</span>
      <span className="text-[9px] text-slate-500 font-mono shrink-0">
        • {match.distanceFormatted}
      </span>
    </span>
  )
}

export default LocationChip
