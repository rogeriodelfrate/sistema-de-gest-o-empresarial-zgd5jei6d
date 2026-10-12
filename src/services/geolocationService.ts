/**
 * Serviço de Geolocalização, Geocodificação (Nominatim / OpenStreetMap)
 * e Cruzamento de Proximidade (Fórmula de Haversine).
 */

export interface GeocodeAddressParams {
  logradouro?: string
  numero?: string
  bairro?: string
  cidade?: string
  uf?: string
  cep?: string
}

export interface GeocodeCoordinatesResult {
  latitude: number
  longitude: number
  displayName?: string
}

export interface KnownLocation {
  id: string
  tipo: 'cliente' | 'fornecedor' | 'residencia_funcionario' | 'empresa' | 'residencia' // 'residencia' aceito para flexibilidade
  nome?: string
  label?: string // label amigável de exibição (ex: Cliente Acme, Sede, Residência)
  type?: 'empresa' | 'cliente' | 'fornecedor' | 'residencia'
  descricaoDetalhada?: string
  latitude: number
  longitude: number
  enderecoTexto?: string
  address?: string
  funcionarioUserId?: string // Se for residência de funcionário vinculado
}

export interface ProximityMatch {
  location: KnownLocation
  distanceMeters: number
  distanceFormatted: string
  isUnknownOrFar: boolean // Acima do raio aceitável (ex: > 500m)
}

/**
 * Raio da Terra em metros para a fórmula de Haversine
 */
const EARTH_RADIUS_METERS = 6371000

/**
 * Calcula a distância em metros entre duas coordenadas geográficas
 * utilizando a fórmula de Haversine.
 */
export function calculateHaversineDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  if (
    typeof lat1 !== 'number' ||
    typeof lon1 !== 'number' ||
    typeof lat2 !== 'number' ||
    typeof lon2 !== 'number' ||
    isNaN(lat1) ||
    isNaN(lon1) ||
    isNaN(lat2) ||
    isNaN(lon2)
  ) {
    return Infinity
  }

  const toRad = (deg: number) => (deg * Math.PI) / 180

  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2)

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
  return Math.round(EARTH_RADIUS_METERS * c)
}

/**
 * Formata distância em metros de forma amigável (ex: "120 m" ou "2.4 km")
 */
export function formatDistance(distanceMeters: number): string {
  if (distanceMeters === Infinity || isNaN(distanceMeters)) {
    return '—'
  }
  if (distanceMeters < 1000) {
    return `${distanceMeters} m`
  }
  const km = (distanceMeters / 1000).toFixed(1)
  return `${km} km`
}

/**
 * Geocodificação gratuita via Nominatim / OpenStreetMap
 * Tenta buscar o endereço estruturado ou por string composta.
 * Não requer chave de API; usa headers corretos com fallback gracioso.
 */
export async function geocodeAddress(
  params: GeocodeAddressParams,
): Promise<GeocodeCoordinatesResult | null> {
  const { logradouro, numero, bairro, cidade, uf, cep } = params

  // Montar consultas em cascata da mais específica para a mais tolerante
  const queries: string[] = []

  const cleanCep = (cep || '').replace(/\D/g, '')

  // 1. Rua + Número + Bairro + Cidade + UF + Brasil
  const partsFull: string[] = []
  if (logradouro) {
    partsFull.push(numero ? `${logradouro}, ${numero}` : logradouro)
  }
  if (bairro) partsFull.push(bairro)
  if (cidade) partsFull.push(cidade)
  if (uf) partsFull.push(uf)
  partsFull.push('Brasil')
  if (partsFull.length > 2) {
    queries.push(partsFull.join(', '))
  }

  // 2. Rua + Cidade + UF + Brasil (sem número e bairro caso o número seja muito específico)
  if (numero && logradouro && (cidade || uf)) {
    const partsNoNumber = [logradouro]
    if (cidade) partsNoNumber.push(cidade)
    if (uf) partsNoNumber.push(uf)
    partsNoNumber.push('Brasil')
    queries.push(partsNoNumber.join(', '))
  }

  // 3. CEP + Brasil
  if (cleanCep.length === 8) {
    queries.push(`${cleanCep}, Brasil`)
  }

  // 4. Bairro + Cidade + UF + Brasil
  if (bairro && cidade) {
    queries.push(`${bairro}, ${cidade}, ${uf || ''}, Brasil`)
  }

  if (queries.length === 0) {
    return null
  }

  for (const q of queries) {
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(
        q,
      )}&limit=1&addressdetails=1`

      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 6000)

      const response = await fetch(url, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'SistemaGestaoEmpresarial-Skip/1.0',
        },
        signal: controller.signal,
      })

      clearTimeout(timeoutId)

      if (!response.ok) {
        continue
      }

      const data = await response.json()
      if (Array.isArray(data) && data.length > 0) {
        const item = data[0]
        const lat = parseFloat(item.lat)
        const lon = parseFloat(item.lon)
        if (!isNaN(lat) && !isNaN(lon)) {
          return {
            latitude: lat,
            longitude: lon,
            displayName: item.display_name,
          }
        }
      }
    } catch (err) {
      // Falha graciosa por timeout ou conectividade
      console.warn('Tentativa de geocodificação falhou para query:', q, err)
    }
  }

  return null
}

/**
 * Encontra o endereço conhecido mais próximo para uma coordenada geográfica.
 * Se o ponto tiver um funcionário associado, prioriza a residência daquele colaborador
 * ou busca em todas as referências cadastradas (clientes, fornecedores, residência de funcionários, sede da empresa).
 */
export function findClosestKnownLocation(params: {
  latitude: number
  longitude: number
  knownLocations: KnownLocation[]
  thresholdMeters?: number // Limite padrão para considerar "próximo" (default: 500m)
}): ProximityMatch | null {
  const { latitude, longitude, knownLocations, thresholdMeters = 500 } = params

  if (
    typeof latitude !== 'number' ||
    typeof longitude !== 'number' ||
    isNaN(latitude) ||
    isNaN(longitude) ||
    knownLocations.length === 0
  ) {
    return null
  }

  let bestLocation: KnownLocation | null = null
  let bestDistance = Infinity

  for (const loc of knownLocations) {
    if (
      typeof loc.latitude !== 'number' ||
      typeof loc.longitude !== 'number' ||
      isNaN(loc.latitude) ||
      isNaN(loc.longitude)
    ) {
      continue
    }

    const dist = calculateHaversineDistance(latitude, longitude, loc.latitude, loc.longitude)
    if (dist < bestDistance) {
      bestDistance = dist
      bestLocation = loc
    }
  }

  if (!bestLocation || bestDistance === Infinity) {
    return null
  }

  return {
    location: bestLocation,
    distanceMeters: bestDistance,
    distanceFormatted: formatDistance(bestDistance),
    isUnknownOrFar: bestDistance > thresholdMeters,
  }
}
