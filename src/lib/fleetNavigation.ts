/**
 * Utilitários para deep links de navegação por GPS:
 * - Google Maps: https://www.google.com/maps/dir/?api=1&destination=LAT,LNG (ou endereço codificado)
 * - Waze: https://waze.com/ul?ll=LAT,LNG&navigate=yes (ou q=endereço codificado)
 *
 * Se houver coordenadas válidas, usa preferencialmente LAT,LNG.
 * Caso contrário, utiliza o endereço textual.
 */
import { isInBrazilBbox } from '@/lib/geoValidation'

export interface NavigationTarget {
  latitude?: number | null
  longitude?: number | null
  addressText?: string | null
  title?: string
}

export interface NavigationUrls {
  googleMapsUrl: string
  wazeUrl: string
  hasValidTarget: boolean
  isCoordinateBased: boolean
  destinationLabel: string
}

export function isValidCoordinate(coord: number | null | undefined): coord is number {
  return typeof coord === 'number' && !isNaN(coord) && isFinite(coord)
}

export function hasValidCoordinates(
  lat: number | null | undefined,
  lng: number | null | undefined,
): boolean {
  if (!isValidCoordinate(lat) || !isValidCoordinate(lng)) return false
  // Checagem de faixa plausível de coordenadas globais (não zero vazio acidental)
  if (lat === 0 && lng === 0) return false
  if (!(lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180)) return false
  // Falha B: coordenada fora do Brasil não pode guiar navegação — cai para endereço
  return isInBrazilBbox(lat as number, lng as number)
}

/**
 * Gera as URLs de navegação para Google Maps e Waze a partir de coordenadas ou endereço textual.
 */
export function buildNavigationUrls(target: NavigationTarget): NavigationUrls {
  const hasCoords = hasValidCoordinates(target.latitude, target.longitude)
  const cleanAddress = (target.addressText || '').trim()

  const destinationLabel =
    target.title?.trim() ||
    cleanAddress ||
    (hasCoords ? `${target.latitude?.toFixed(5)}, ${target.longitude?.toFixed(5)}` : '')

  if (hasCoords) {
    const lat = target.latitude as number
    const lng = target.longitude as number
    return {
      googleMapsUrl: `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`,
      wazeUrl: `https://waze.com/ul?ll=${lat},${lng}&navigate=yes`,
      hasValidTarget: true,
      isCoordinateBased: true,
      destinationLabel,
    }
  }

  if (cleanAddress) {
    const encoded = encodeURIComponent(cleanAddress)
    return {
      googleMapsUrl: `https://www.google.com/maps/dir/?api=1&destination=${encoded}`,
      wazeUrl: `https://waze.com/ul?q=${encoded}&navigate=yes`,
      hasValidTarget: true,
      isCoordinateBased: false,
      destinationLabel,
    }
  }

  return {
    googleMapsUrl: '',
    wazeUrl: '',
    hasValidTarget: false,
    isCoordinateBased: false,
    destinationLabel: '',
  }
}
