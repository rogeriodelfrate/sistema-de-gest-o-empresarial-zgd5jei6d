/**
 * Validação de coordenadas e resultados de geocodificação (Falha A).
 *
 * Objetivo: impedir que coordenada inválida/imprecisa entre no cadastro
 * (nulo, (0,0) "Null Island", fora do Brasil, NaN) sem bloquear endereços
 * legítimos. Usada pelo geolocationService (validação do geocoder) e
 * disponível para qualquer tela que salve latitude/longitude.
 */

/** Bounding box estrita do território nacional (inclusive ilhas oceânicas). */
export const BRAZIL_BOUNDS = {
  latMin: -33.75,
  latMax: 5.27,
  lngMin: -74.05,
  lngMax: -32.4,
} as const

export function isCoordInBrazil(lat: number, lng: number): boolean {
  return (
    lat >= BRAZIL_BOUNDS.latMin &&
    lat <= BRAZIL_BOUNDS.latMax &&
    lng >= BRAZIL_BOUNDS.lngMin &&
    lng <= BRAZIL_BOUNDS.lngMax
  )
}

export function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}

/**
 * Coordenada plausível para cadastro: numérica finita, não (0,0),
 * dentro do bounding box do Brasil.
 */
export function isPlausibleCoordinate(
  lat: number | null | undefined,
  lng: number | null | undefined,
): boolean {
  if (!isFiniteNumber(lat) || !isFiniteNumber(lng)) return false
  if (lat === 0 && lng === 0) return false
  return isCoordInBrazil(lat, lng)
}

export type GeoValidationReason =
  | 'ausente'
  | 'nao_numerico'
  | 'zero_zero'
  | 'fora_do_brasil'
  | 'imprecisa'

export interface GeoValidationResult {
  valid: boolean
  reason?: GeoValidationReason
}

export interface GeoCodeValidationOptions {
  /**
   * Mínimo de partes informativas no displayName retornado pelo geocoder
   * para considerar o resultado de rua (precisão). Default: 3
   * (ex.: "Rua X, 123, Bairro, Cidade, UF, Brasil"). Endereços válidos
   * nunca são rejeitados por isso — apenas resultados vagos demais.
   */
  minPrecisionTokens?: number
}

/**
 * Valida o resultado de um geocoder (ex.: Nominatim) antes de salvar.
 * Retorna valid=false com o motivo quando a coordenada não serve para cadastro.
 */
export function validateGeocodeResult(
  result: { latitude?: unknown; longitude?: unknown; displayName?: string } | null | undefined,
  options: GeoCodeValidationOptions = {},
): GeoValidationResult {
  if (!result) {
    return { valid: false, reason: 'ausente' }
  }

  const { latitude, longitude, displayName } = result

  if (!isFiniteNumber(latitude) || !isFiniteNumber(longitude)) {
    return { valid: false, reason: 'nao_numerico' }
  }

  if (latitude === 0 && longitude === 0) {
    return { valid: false, reason: 'zero_zero' }
  }

  if (!isCoordInBrazil(latitude, longitude)) {
    return { valid: false, reason: 'fora_do_brasil' }
  }

  const minTokens = options.minPrecisionTokens ?? 3
  const tokens = (displayName || '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean)
  if (tokens.length < minTokens) {
    return { valid: false, reason: 'imprecisa' }
  }

  return { valid: true }
}
