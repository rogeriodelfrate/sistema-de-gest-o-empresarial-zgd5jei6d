/**
 * Serviço de Geolocalização, Geocodificação (Nominatim / OpenStreetMap)
 * e Cruzamento de Proximidade (Fórmula de Haversine).
 */
import { validateGeocodeResult } from '@/lib/geoValidation'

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
  isUnidade?: boolean
  nomeUnidade?: string
  nomeCliente?: string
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
 * Re-exporta a captura de coordenadas GPS padronizada do timeClockService
 * para conveniência e compatibilidade dos módulos de frota e geolocalização.
 */
export {
  captureCurrentCoordinates,
  getFreshPosition,
  type GeoLocationResult,
  type FreshPositionOptions,
  type FreshPositionResult,
} from './timeClockService'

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
        // Falha A: valida o resultado do geocoder antes de aceitar
        // (nulo/NaN, (0,0), fora do Brasil ou displayName vago demais)
        const validation = validateGeocodeResult({
          latitude: lat,
          longitude: lon,
          displayName: item.display_name,
        })
        if (validation.valid) {
          return {
            latitude: lat,
            longitude: lon,
            displayName: item.display_name,
          }
        }
        console.warn('Geocodificação rejeitada pela validação:', q, validation.reason)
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

// PEÇA 2d — Dedupe estrutural de unidades duplicadas de clientes no listar
// locais conhecidos: quando a mesma unidade (mesmo cliente + nome + endereço)
// existe em duplicidade (geocodificada x ajustada manualmente), vence o
// registro com COORDENADA (pin ajustado) sobre o só-geocodificado/sem
// coordenada. Vale para todos os clientes, não só o FM Anhanguera.
const dedupeUnidadesPorIdentidade = (rows: any[]): any[] => {
  const porChave = new Map<string, any>()
  for (const row of rows) {
    const clienteNome = row.expand?.cliente?.nome_fantasia || row.expand?.cliente?.nome_razao || ''
    const chave = [
      row.cliente || clienteNome,
      (row.nome_unidade || '').trim().toLowerCase(),
      (row.cep || '').replace(/\D/g, ''),
      (row.numero || '').trim(),
    ].join('|')
    const atual = porChave.get(chave)
    if (!atual) {
      porChave.set(chave, row)
      continue
    }
    // Prioridade: tem coordenada válida (pin ajustado) > e_principal > mais recente
    const temCoord = (r: any) =>
      typeof r.latitude === 'number' &&
      !isNaN(r.latitude) &&
      typeof r.longitude === 'number' &&
      !isNaN(r.longitude) &&
      (r.latitude !== 0 || r.longitude !== 0)
    const vencedor =
      temCoord(row) && !temCoord(atual)
        ? row
        : !temCoord(row) && temCoord(atual)
          ? atual
          : row.e_principal && !atual.e_principal
            ? row
            : !row.e_principal && atual.e_principal
              ? atual
              : (row.updated || '') > (atual.updated || '')
                ? row
                : atual
    porChave.set(chave, vencedor)
  }
  return Array.from(porChave.values())
}

/**
 * Busca de forma consolidada todos os locais conhecidos geocodificados:
 * 1. Sede da Empresa (company_settings)
 * 2. Clientes com latitude/longitude (customers)
 * 3. Unidades/Obras de Clientes (client_addresses) formatadas como "Cliente Acme — Obra Jd. Paulista"
 * 4. Fornecedores (suppliers)
 * 5. Residências dos funcionários (employees)
 */
export async function fetchAllKnownLocations(): Promise<KnownLocation[]> {
  try {
    const { default: pb } = await import('@/lib/pocketbase/client')
    const [compList, customersRes, suppliersRes, allEmployeesRes, clientAddressesRes] =
      await Promise.all([
        pb
          .collection('company_settings')
          .getList(1, 1, { filter: 'singleton_key = "only"' })
          .catch(() => ({ items: [] as any[] })),
        pb
          .collection('customers')
          .getFullList<any>({
            // Falha B: pega também registros com endereço sem coordenada —
            // a navegação cai para endereço textual em vez de sumir da lista.
            filter: 'latitude != null && longitude != null || logradouro != ""',
          })
          .catch(() => [] as any[]),
        pb
          .collection('suppliers')
          .getFullList<any>({
            filter: 'latitude != null && longitude != null || logradouro != ""',
          })
          .catch(() => [] as any[]),
        pb
          .collection('employees')
          .getFullList<any>({
            filter: 'latitude != null && longitude != null || endereco_rua != ""',
          })
          .catch(() => [] as any[]),
        pb
          .collection('client_addresses')
          .getFullList<any>({
            filter: 'latitude != null && longitude != null || logradouro != ""',
            expand: 'cliente',
          })
          .catch(() => [] as any[]),
      ])

    const comp = compList.items.length > 0 ? compList.items[0] : null
    const locMap = new Map<string, KnownLocation>()

    // 1. Sede da Empresa
    if (
      comp &&
      typeof comp.latitude === 'number' &&
      typeof comp.longitude === 'number' &&
      !isNaN(comp.latitude) &&
      !isNaN(comp.longitude)
    ) {
      const sedeKey = `empresa_${comp.id || 'sede'}`
      locMap.set(sedeKey, {
        id: sedeKey,
        tipo: 'empresa',
        type: 'empresa',
        nome: comp.nome || 'Sede da Empresa',
        label: comp.nome ? `Sede (${comp.nome})` : 'Sede da Empresa',
        latitude: comp.latitude,
        longitude: comp.longitude,
        enderecoTexto: comp.endereco || '',
        address: comp.endereco || '',
        descricaoDetalhada: 'Sede / Escritório Central da Empresa',
      })
    }

    // 2. Clientes com coordenadas (ou apenas endereço — navegação cai para texto)
    customersRes.forEach((c) => {
      const labelNome = c.nome_fantasia || c.nome_razao || 'Cliente'
      const fullAddrSemCoord = [c.logradouro, c.numero, c.bairro, c.cidade, c.uf]
        .filter(Boolean)
        .join(', ')
      if (
        typeof c.latitude === 'number' &&
        typeof c.longitude === 'number' &&
        !isNaN(c.latitude) &&
        !isNaN(c.longitude)
      ) {
        const key = `cliente_${c.id}`
        const fullAddr = [c.logradouro, c.numero, c.bairro, c.cidade, c.uf]
          .filter(Boolean)
          .join(', ')
        locMap.set(key, {
          id: key,
          tipo: 'cliente',
          type: 'cliente',
          nome: labelNome,
          label: `Cliente ${labelNome}`,
          latitude: c.latitude,
          longitude: c.longitude,
          enderecoTexto: fullAddr,
          address: fullAddr,
          descricaoDetalhada: `Cliente: ${labelNome}`,
        })
      } else if (fullAddrSemCoord) {
        // Sem coordenada salva: entra com endereço textual; navegação re-geocodifica pelo app de mapa
        locMap.set(`cliente_${c.id}`, {
          id: `cliente_${c.id}`,
          tipo: 'cliente',
          type: 'cliente',
          nome: labelNome,
          label: `Cliente ${labelNome}`,
          latitude: NaN as unknown as number,
          longitude: NaN as unknown as number,
          enderecoTexto: fullAddrSemCoord,
          address: fullAddrSemCoord,
          descricaoDetalhada: `Cliente (sem coordenada salva): ${labelNome}`,
        })
      }
    })

    // 2.1 Unidades / Obras de Clientes (client_addresses)
    // PEÇA 2d — dedupe estrutural: a mesma unidade pode existir em duplicidade
    // (linha geocodificada antiga + linha com pin ajustado). No seletor de
    // locais ela aparece UMA vez, e vence o registro com coordenada (ajustado
    // > geocodificado > só-endereço).
    const unidadesDedup = dedupeUnidadesPorIdentidade(clientAddressesRes)
    unidadesDedup.forEach((ca) => {
      const clienteRel0 = ca.expand?.cliente || customersRes.find((c) => c.id === ca.cliente)
      const clienteNome0 = clienteRel0?.nome_fantasia || clienteRel0?.nome_razao || 'Cliente'
      const nomeUnidade0 = (ca.nome_unidade || 'Unidade').trim()
      const labelTexto0 = `${nomeUnidade0} — ${clienteNome0}`
      const fullAddrSemCoordU = [ca.logradouro, ca.numero, ca.bairro, ca.cidade, ca.uf]
        .filter(Boolean)
        .join(', ')
      if (
        typeof ca.latitude === 'number' &&
        typeof ca.longitude === 'number' &&
        !isNaN(ca.latitude) &&
        !isNaN(ca.longitude)
      ) {
        const clienteRel = ca.expand?.cliente || customersRes.find((c) => c.id === ca.cliente)
        const clienteNome = clienteRel?.nome_fantasia || clienteRel?.nome_razao || 'Cliente'
        const nomeUnidade = (ca.nome_unidade || 'Unidade').trim()
        const key = `cliente_unidade_${ca.id}`
        const fullAddr = [ca.logradouro, ca.numero, ca.bairro, ca.cidade, ca.uf]
          .filter(Boolean)
          .join(', ')

        const labelTexto = `${nomeUnidade} — ${clienteNome}`

        locMap.set(key, {
          id: key,
          tipo: 'cliente',
          type: 'cliente',
          isUnidade: true,
          nomeUnidade,
          nomeCliente: clienteNome,
          nome: labelTexto,
          label: labelTexto,
          latitude: ca.latitude,
          longitude: ca.longitude,
          enderecoTexto: fullAddr,
          address: fullAddr,
          descricaoDetalhada: `Unidade de Cliente: ${clienteNome} (${nomeUnidade})`,
        })
      } else if (fullAddrSemCoordU) {
        // Sem coordenada salva: entra com endereço textual (navegação cai para texto)
        locMap.set(`cliente_unidade_${ca.id}`, {
          id: `cliente_unidade_${ca.id}`,
          tipo: 'cliente',
          type: 'cliente',
          isUnidade: true,
          nomeUnidade: nomeUnidade0,
          nomeCliente: clienteNome0,
          nome: labelTexto0,
          label: labelTexto0,
          latitude: NaN as unknown as number,
          longitude: NaN as unknown as number,
          enderecoTexto: fullAddrSemCoordU,
          address: fullAddrSemCoordU,
          descricaoDetalhada: `Unidade de Cliente (sem coordenada salva): ${clienteNome0} (${nomeUnidade0})`,
        })
      }
    })

    // 3. Fornecedores com coordenadas
    suppliersRes.forEach((s) => {
      const fullAddrSemCoordF = [s.logradouro, s.numero, s.bairro, s.cidade, s.uf]
        .filter(Boolean)
        .join(', ')
      if (
        typeof s.latitude === 'number' &&
        typeof s.longitude === 'number' &&
        !isNaN(s.latitude) &&
        !isNaN(s.longitude)
      ) {
        const labelNome = s.nome_fantasia || s.nome_razao || 'Fornecedor'
        const key = `fornecedor_${s.id}`
        const fullAddr = [s.logradouro, s.numero, s.bairro, s.cidade, s.uf]
          .filter(Boolean)
          .join(', ')
        locMap.set(key, {
          id: key,
          tipo: 'fornecedor',
          type: 'fornecedor',
          nome: labelNome,
          label: `Fornecedor ${labelNome}`,
          latitude: s.latitude,
          longitude: s.longitude,
          enderecoTexto: fullAddr,
          address: fullAddr,
          descricaoDetalhada: `Fornecedor: ${labelNome}`,
        })
      } else if (fullAddrSemCoordF) {
        const labelNome2 = s.nome_fantasia || s.nome_razao || 'Fornecedor'
        locMap.set(`fornecedor_${s.id}`, {
          id: `fornecedor_${s.id}`,
          tipo: 'fornecedor',
          type: 'fornecedor',
          nome: labelNome2,
          label: `Fornecedor ${labelNome2}`,
          latitude: NaN as unknown as number,
          longitude: NaN as unknown as number,
          enderecoTexto: fullAddrSemCoordF,
          address: fullAddrSemCoordF,
          descricaoDetalhada: `Fornecedor (sem coordenada salva): ${labelNome2}`,
        })
      }
    })

    // 4. Residências dos Funcionários
    allEmployeesRes.forEach((e) => {
      const fullAddrSemCoordE = [
        e.endereco_rua,
        e.endereco_numero,
        e.endereco_bairro,
        e.endereco_cidade,
        e.endereco_uf,
      ]
        .filter(Boolean)
        .join(', ')
      if (
        typeof e.latitude === 'number' &&
        typeof e.longitude === 'number' &&
        !isNaN(e.latitude) &&
        !isNaN(e.longitude)
      ) {
        const key = `residencia_${e.id}`
        const fullAddr = [
          e.endereco_rua,
          e.endereco_numero,
          e.endereco_bairro,
          e.endereco_cidade,
          e.endereco_uf,
        ]
          .filter(Boolean)
          .join(', ')
        locMap.set(key, {
          id: key,
          tipo: 'residencia_funcionario',
          type: 'residencia',
          nome: `Residência de ${e.nome}`,
          label: `Residência (${e.nome})`,
          latitude: e.latitude,
          longitude: e.longitude,
          enderecoTexto: fullAddr,
          address: fullAddr,
          funcionarioUserId: e.user || undefined,
          descricaoDetalhada: `Residência do Colaborador: ${e.nome}`,
        })
      } else if (fullAddrSemCoordE) {
        locMap.set(`residencia_${e.id}`, {
          id: `residencia_${e.id}`,
          tipo: 'residencia_funcionario',
          type: 'residencia',
          nome: `Residência de ${e.nome}`,
          label: `Residência (${e.nome})`,
          latitude: NaN as unknown as number,
          longitude: NaN as unknown as number,
          enderecoTexto: fullAddrSemCoordE,
          address: fullAddrSemCoordE,
          funcionarioUserId: e.user || undefined,
          descricaoDetalhada: `Residência do Colaborador (sem coordenada salva): ${e.nome}`,
        })
      }
    })

    const list = Array.from(locMap.values())
    const { compareStringsPtBr } = await import('@/lib/sortUtils')
    return list.sort((a, b) => compareStringsPtBr(a.nome || '', b.nome || ''))
  } catch (err) {
    console.error('Erro ao buscar locais conhecidos:', err)
    return []
  }
}
