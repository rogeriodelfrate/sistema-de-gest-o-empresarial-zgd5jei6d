/**
 * Regras e utilitários de Rodízio Municipal de Veículos de São Paulo (Mini Anel Viário / Centro Expandido)
 *
 * Horários: Dias úteis (segunda a sexta), exceto feriados:
 * - Manhã: 07h00 às 10h00
 * - Tarde/Noite: 17h00 às 20h00
 *
 * Final da Placa:
 * - Segunda-feira: 1 e 2
 * - Terça-feira: 3 e 4
 * - Quarta-feira: 5 e 6
 * - Quinta-feira: 7 e 8
 * - Sexta-feira: 9 e 0
 * - Sábado, Domingo: Liberado
 */

export interface RodizioCheckResult {
  hasCoordinates: boolean
  isInsideArea: boolean
  isRestrictedTime: boolean
  isRestrictedPlateDay: boolean
  isRodizioActiveForVehicle: boolean
  plateEndDigit: string | null
  dayOfWeekName: string
  ruleExplanation: string
  requiresCiencia: boolean
}

/**
 * Polígono representativo do Centro Expandido de São Paulo (Mini Anel Viário)
 * Delimitado por:
 * - Marginal Tietê
 * - Marginal Pinheiros
 * - Av. dos Bandeirantes
 * - Av. Afonso D'Escragnolle Taunay
 * - Complexo Viário Maria Maluf
 * - Av. Presidente Tancredo Neves
 * - Av. das Juntas Provisórias
 * - Viaduto Grande São Paulo
 * - Av. Prof. Luís Inácio de Anhaia Melo
 * - Av. Salim Farah Maluf
 */
export const SP_CENTRO_EXPANDIDO_POLYGON: Array<[number, number]> = [
  // [lat, lon]
  [-23.518, -46.702], // Início Marginal Pinheiros / Tietê (Cebolinha)
  [-23.5115, -46.6698], // Marg Tietê próx Barra Funda
  [-23.5118, -46.6341], // Marg Tietê próx Ponte das Bandeiras
  [-23.5165, -46.5985], // Marg Tietê próx Ponte Vila Guilherme
  [-23.5255, -46.568], // Marg Tietê / Tatuapé
  [-23.5415, -46.5632], // Av. Salim Farah Maluf com Celso Garcia
  [-23.565, -46.5755], // Salim Farah Maluf / Vila Prudente
  [-23.587, -46.589], // Av. Prof. Luís Inácio de Anhaia Melo
  [-23.6015, -46.6025], // Av. Juntas Provisórias / Ipiranga
  [-23.6145, -46.621], // Av. Pres. Tancredo Neves
  [-23.619, -46.643], // Complexo Maria Maluf
  [-23.614, -46.666], // Av. dos Bandeirantes próx Aeroporto
  [-23.6015, -46.691], // Av. dos Bandeirantes próx Berrini
  [-23.5935, -46.699], // Marg Pinheiros próx Ponte Ary Barroso
  [-23.571, -46.708], // Marg Pinheiros próx Hebraica / Pinheiros
  [-23.551, -46.704], // Marg Pinheiros próx Ponte Cidade Universitária
  [-23.532, -46.711], // Marg Pinheiros próx Ceasa / Jaguaré
  [-23.518, -46.702], // Fechamento
]

/**
 * Algoritmo Ray-Casting (Ponto em Polígono)
 * @param lat Latitude do ponto
 * @param lon Longitude do ponto
 * @param polygon Array de pares [lat, lon]
 */
export function isPointInPolygon(
  lat: number,
  lon: number,
  polygon: Array<[number, number]>,
): boolean {
  if (typeof lat !== 'number' || typeof lon !== 'number' || isNaN(lat) || isNaN(lon)) {
    return false
  }

  let inside = false
  const n = polygon.length

  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = polygon[i][0]
    const yi = polygon[i][1]
    const xj = polygon[j][0]
    const yj = polygon[j][1]

    // Ray-casting padrão: x = latitude (eixo "vertical" do polígono [lat, lon]), y = longitude.
    // A aresta cruza a varredura horizontal do ponto quando yi e yj estão em lados opostos de lon,
    // e a interseção da aresta com essa horizontal fica à direita (maior) da latitude do ponto.
    // Divisor com epsilon apenas para evitar divisão por zero em arestas horizontais (yi === yj).
    const intersect =
      yi > lon !== yj > lon && lat < ((xj - xi) * (lon - yi)) / (yj - yi + 0.0000000001) + xi

    if (intersect) {
      inside = !inside
    }
  }

  return inside
}

/**
 * Extrai o último dígito numérico da placa (funciona tanto no padrão antigo AAA-1234 quanto Mercosul AAA1A23)
 */
export function getPlateLastDigit(plate: string): string | null {
  if (!plate) return null
  const clean = plate.trim().toUpperCase()
  // No Mercosul e antigo, o último caractere sempre é um dígito de 0 a 9
  const lastChar = clean.slice(-1)
  if (/[0-9]/.test(lastChar)) {
    return lastChar
  }
  // Fallback: busca o último dígito em qualquer posição da string
  const digits = clean.match(/\d/g)
  return digits && digits.length > 0 ? digits[digits.length - 1] : null
}

const DIAS_RODIZIO: Record<number, { nome: string; digitos: string[] }> = {
  1: { nome: 'Segunda-feira', digitos: ['1', '2'] },
  2: { nome: 'Terça-feira', digitos: ['3', '4'] },
  3: { nome: 'Quarta-feira', digitos: ['5', '6'] },
  4: { nome: 'Quinta-feira', digitos: ['7', '8'] },
  5: { nome: 'Sexta-feira', digitos: ['9', '0'] },
}

/**
 * Verifica se um horário local (Date) está na janela restrita de rodízio SP:
 * Manhã: 07:00:00 até 09:59:59
 * Tarde: 17:00:00 até 19:59:59
 */
export function isRodizioTimeWindow(date: Date = new Date()): boolean {
  const day = date.getDay()
  if (day === 0 || day === 6) return false // Domingo (0) ou Sábado (6) liberados

  const hours = date.getHours()
  const minutes = date.getMinutes()
  const totalMinutes = hours * 60 + minutes

  // 07:00 (420 min) a 10:00 (600 min)
  const isMorning = totalMinutes >= 420 && totalMinutes < 600
  // 17:00 (1020 min) a 20:00 (1200 min)
  const isEvening = totalMinutes >= 1020 && totalMinutes < 1200

  return isMorning || isEvening
}

/**
 * Avalia se o veículo com determinada placa está sob regra de rodízio SP
 * na coordenada informada e data atual.
 */
export function checkRodizioSp(params: {
  placa?: string
  latitude?: number | null
  longitude?: number | null
  date?: Date
}): RodizioCheckResult {
  const date = params.date || new Date()
  const dayOfWeek = date.getDay()
  const lastDigit = params.placa ? getPlateLastDigit(params.placa) : null

  const dayInfo = DIAS_RODIZIO[dayOfWeek]
  const dayOfWeekName = dayInfo ? dayInfo.nome : dayOfWeek === 0 ? 'Domingo' : 'Sábado'

  const isRestrictedTime = isRodizioTimeWindow(date)
  const isRestrictedPlateDay = Boolean(dayInfo && lastDigit && dayInfo.digitos.includes(lastDigit))

  const hasCoordinates =
    typeof params.latitude === 'number' &&
    typeof params.longitude === 'number' &&
    !isNaN(params.latitude) &&
    !isNaN(params.longitude)

  const isInsideArea = hasCoordinates
    ? isPointInPolygon(params.latitude!, params.longitude!, SP_CENTRO_EXPANDIDO_POLYGON)
    : false

  // Se o ponto estiver DENTRO da área DURANTE a janela de restrição daquela placa:
  const isRodizioActiveForVehicle = isInsideArea && isRestrictedTime && isRestrictedPlateDay

  let ruleExplanation = ''
  if (!hasCoordinates) {
    ruleExplanation =
      'Localização GPS não disponível no momento. Rodízio não pode ser calculado geograficamente.'
  } else if (!isInsideArea) {
    ruleExplanation =
      'Veículo localizado FORA do Centro Expandido de São Paulo (fora da área de rodízio municipal).'
  } else if (!isRestrictedPlateDay) {
    ruleExplanation = `Veículo DENTRO do Centro Expandido, mas a placa final ${lastDigit ?? '—'} está LIBERADA neste dia (${dayOfWeekName}).`
  } else if (!isRestrictedTime) {
    ruleExplanation = `Veículo DENTRO do Centro Expandido e com placa restrita hoje (${dayOfWeekName}), mas o HORÁRIO ATUAL está FORA da restrição (restrito apenas das 7h-10h e 17h-20h).`
  } else {
    ruleExplanation = `ATENÇÃO: Veículo DENTRO da área de Rodízio de SP (Centro Expandido) durante o horário de restrição (7h–10h ou 17h–20h) para placa final ${lastDigit}! Risco de autuação CTB.`
  }

  return {
    hasCoordinates,
    isInsideArea,
    isRestrictedTime,
    isRestrictedPlateDay,
    isRodizioActiveForVehicle,
    plateEndDigit: lastDigit,
    dayOfWeekName,
    ruleExplanation,
    requiresCiencia: isRodizioActiveForVehicle,
  }
}
