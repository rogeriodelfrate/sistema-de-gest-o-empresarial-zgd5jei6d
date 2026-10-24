import pb from '@/lib/pocketbase/client'
import { sortByNome } from '@/lib/sortUtils'
import { TIMEZONE_SP, getSaoPauloDateYMD } from '@/lib/formatters'
import {
  TimeClockEntryModel,
  TimeClockType,
  TimeAdjustmentModel,
  TimeAdjustmentType,
  TimeAdjustmentStatus,
  TimeBankMovementModel,
  TimeBankMovementType,
  TimeBankStatusLiquidacao,
  TipoAcordoBancoHoras,
  EmployeeModel,
  UserModel,
  EscalaSemanal,
  DiaEscalaSemanal,
  TipoRegimeEscala,
} from '@/types/erp'

export type DiaSemanaChave =
  | 'domingo'
  | 'segunda'
  | 'terca'
  | 'quarta'
  | 'quinta'
  | 'sexta'
  | 'sabado'

export const DIAS_SEMANA_CHAVES: DiaSemanaChave[] = [
  'domingo',
  'segunda',
  'terca',
  'quarta',
  'quinta',
  'sexta',
  'sabado',
]

export const DIAS_SEMANA_NOMES: Record<
  DiaSemanaChave,
  { nomeCurto: string; nomeCompleto: string }
> = {
  domingo: { nomeCurto: 'Dom', nomeCompleto: 'Domingo' },
  segunda: { nomeCurto: 'Seg', nomeCompleto: 'Segunda-feira' },
  terca: { nomeCurto: 'Ter', nomeCompleto: 'Terça-feira' },
  quarta: { nomeCurto: 'Qua', nomeCompleto: 'Quarta-feira' },
  quinta: { nomeCurto: 'Qui', nomeCompleto: 'Quinta-feira' },
  sexta: { nomeCurto: 'Sex', nomeCompleto: 'Sexta-feira' },
  sabado: { nomeCurto: 'Sáb', nomeCompleto: 'Sábado' },
}

export function parseHHMMToMinutes(str: string): number {
  if (!str) return 0
  const [h, m] = str.split(':').map(Number)
  return (h || 0) * 60 + (m || 0)
}

export function calculateDiaTrabalhadoMinutos(dia: DiaEscalaSemanal): number {
  if (!dia.trabalha) return 0
  const ent = parseHHMMToMinutes(dia.entrada)
  const sai = parseHHMMToMinutes(dia.saida)
  const diff = Math.max(0, sai - ent)
  return Math.max(0, diff - (dia.intervaloMinutos || 0))
}

export function calculateEscalaTotalHoras(escala?: EscalaSemanal | null): {
  minutosSemanais: number
  horasSemanaisFormatada: string
  diasTrabalhados: number
} {
  if (!escala) {
    return { minutosSemanais: 2640, horasSemanaisFormatada: '44:00', diasTrabalhados: 5 }
  }

  if (escala.tipo_regime === 'livre') {
    return {
      minutosSemanais: 0,
      horasSemanaisFormatada: '00:00 (Livre)',
      diasTrabalhados: 0,
    }
  }

  if (escala.tipo_regime === '12x36_dia' || escala.tipo_regime === '12x36_noite') {
    const intPlantao =
      escala.intervalo_minutos_plantao != null ? escala.intervalo_minutos_plantao : 60
    const plantaoLiquidoMinutos = Math.max(0, 12 * 60 - intPlantao)
    const minutosSemanais = Math.round(plantaoLiquidoMinutos * 3.5)
    return {
      minutosSemanais,
      horasSemanaisFormatada: formatMinutesToHHMM(minutosSemanais),
      diasTrabalhados: 4,
    }
  }

  if (escala.tipo_regime === '4x3_plantao') {
    const intPlantao =
      escala.intervalo_minutos_plantao != null ? escala.intervalo_minutos_plantao : 60
    const plantaoLiquidoMinutos = Math.max(0, 12 * 60 - intPlantao)
    const minutosCiclo = plantaoLiquidoMinutos * 4
    return {
      minutosSemanais: minutosCiclo,
      horasSemanaisFormatada: formatMinutesToHHMM(minutosCiclo),
      diasTrabalhados: 4,
    }
  }

  let totalMin = 0
  let dias = 0
  DIAS_SEMANA_CHAVES.forEach((chave) => {
    const dia = escala[chave] as DiaEscalaSemanal | undefined
    if (dia && dia.trabalha) {
      dias++
      totalMin += calculateDiaTrabalhadoMinutos(dia)
    }
  })
  const h = Math.floor(totalMin / 60)
  const m = totalMin % 60
  return {
    minutosSemanais: totalMin,
    horasSemanaisFormatada: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`,
    diasTrabalhados: dias,
  }
}

/**
 * Presets pré-configurados de jornadas padrão CLT
 */
export interface EscalaPreset {
  id: string
  nome: string
  descricao: string
  cargaSemanal: string
  escala: EscalaSemanal
}

export const PRESETS_ESCALA_SEMANAL: EscalaPreset[] = [
  {
    id: '12x36_dia',
    nome: '12x36 – Plantão Dia (7h às 19h)',
    descricao:
      'Plantão 12h diurno (07:00 às 19:00 com 1h de intervalo) seguido de 36h de folga intercalada (ciclo alternado 1x1).',
    cargaSemanal: '12x36 (Média 42h)',
    escala: {
      tipo_regime: '12x36_dia',
      intervalo_minutos_plantao: 60,
      domingo: { trabalha: false, entrada: '07:00', saida: '19:00', intervaloMinutos: 60 },
      segunda: { trabalha: true, entrada: '07:00', saida: '19:00', intervaloMinutos: 60 },
      terca: { trabalha: false, entrada: '07:00', saida: '19:00', intervaloMinutos: 60 },
      quarta: { trabalha: true, entrada: '07:00', saida: '19:00', intervaloMinutos: 60 },
      quinta: { trabalha: false, entrada: '07:00', saida: '19:00', intervaloMinutos: 60 },
      sexta: { trabalha: true, entrada: '07:00', saida: '19:00', intervaloMinutos: 60 },
      sabado: { trabalha: false, entrada: '07:00', saida: '19:00', intervaloMinutos: 60 },
    },
  },
  {
    id: '12x36_noite',
    nome: '12x36 – Plantão Noite (19h às 7h)',
    descricao:
      'Plantão 12h noturno (19:00 às 07:00 do dia seguinte com 1h de intervalo), folga de 36h intercalada e cômputo da hora noturna CLT.',
    cargaSemanal: '12x36 (Média 42h Noturna)',
    escala: {
      tipo_regime: '12x36_noite',
      intervalo_minutos_plantao: 60,
      domingo: { trabalha: false, entrada: '19:00', saida: '07:00', intervaloMinutos: 60 },
      segunda: { trabalha: true, entrada: '19:00', saida: '07:00', intervaloMinutos: 60 },
      terca: { trabalha: false, entrada: '19:00', saida: '07:00', intervaloMinutos: 60 },
      quarta: { trabalha: true, entrada: '19:00', saida: '07:00', intervaloMinutos: 60 },
      quinta: { trabalha: false, entrada: '19:00', saida: '07:00', intervaloMinutos: 60 },
      sexta: { trabalha: true, entrada: '19:00', saida: '07:00', intervaloMinutos: 60 },
      sabado: { trabalha: false, entrada: '19:00', saida: '07:00', intervaloMinutos: 60 },
    },
  },
  {
    id: '5x2_7_17_compensada',
    nome: '5x2 – Seg a Qui 7h–17h + Sex 7h–16h (44h Compensada)',
    descricao:
      'Segunda a Quinta das 7h às 17h (9h úteis, 1h intervalo) e Sexta das 7h às 16h (8h úteis). Sáb/Dom folga.',
    cargaSemanal: '44h semanais',
    escala: {
      tipo_regime: 'semanal_padrao',
      domingo: { trabalha: false, entrada: '07:00', saida: '17:00', intervaloMinutos: 60 },
      segunda: { trabalha: true, entrada: '07:00', saida: '17:00', intervaloMinutos: 60 },
      terca: { trabalha: true, entrada: '07:00', saida: '17:00', intervaloMinutos: 60 },
      quarta: { trabalha: true, entrada: '07:00', saida: '17:00', intervaloMinutos: 60 },
      quinta: { trabalha: true, entrada: '07:00', saida: '17:00', intervaloMinutos: 60 },
      sexta: { trabalha: true, entrada: '07:00', saida: '16:00', intervaloMinutos: 60 },
      sabado: { trabalha: false, entrada: '07:00', saida: '12:00', intervaloMinutos: 0 },
    },
  },
  {
    id: '4x3_plantao',
    nome: '4x3 – Plantão 12h Dia/Noite (7h às 19h)',
    descricao:
      'Ciclo de 4 plantões de 12h de trabalho + 3 dias de folga consecutiva, com rodízio dia (07:00–19:00) e noite (19:00–07:00).',
    cargaSemanal: 'Ciclo 4x3 12h (48h ciclo)',
    escala: {
      tipo_regime: '4x3_plantao',
      intervalo_minutos_plantao: 60,
      domingo: { trabalha: false, entrada: '07:00', saida: '19:00', intervaloMinutos: 60 },
      segunda: { trabalha: true, entrada: '07:00', saida: '19:00', intervaloMinutos: 60 },
      terca: { trabalha: true, entrada: '07:00', saida: '19:00', intervaloMinutos: 60 },
      quarta: { trabalha: true, entrada: '07:00', saida: '19:00', intervaloMinutos: 60 },
      quinta: { trabalha: true, entrada: '07:00', saida: '19:00', intervaloMinutos: 60 },
      sexta: { trabalha: false, entrada: '07:00', saida: '19:00', intervaloMinutos: 60 },
      sabado: { trabalha: false, entrada: '07:00', saida: '19:00', intervaloMinutos: 60 },
    },
  },
  {
    id: 'livre_terceirizados',
    nome: 'Livre (Terceirizados)',
    descricao:
      'Sem jornada fixa prevista. Batidas são computadas como trabalhadas normais, sem faltas e sem débitos no espelho.',
    cargaSemanal: 'Sob Demanda (Livre)',
    escala: {
      tipo_regime: 'livre',
      domingo: { trabalha: false, entrada: '08:00', saida: '17:00', intervaloMinutos: 0 },
      segunda: { trabalha: false, entrada: '08:00', saida: '17:00', intervaloMinutos: 0 },
      terca: { trabalha: false, entrada: '08:00', saida: '17:00', intervaloMinutos: 0 },
      quarta: { trabalha: false, entrada: '08:00', saida: '17:00', intervaloMinutos: 0 },
      quinta: { trabalha: false, entrada: '08:00', saida: '17:00', intervaloMinutos: 0 },
      sexta: { trabalha: false, entrada: '08:00', saida: '17:00', intervaloMinutos: 0 },
      sabado: { trabalha: false, entrada: '08:00', saida: '17:00', intervaloMinutos: 0 },
    },
  },
  {
    id: '44h_compensada',
    nome: 'Seg a Qui 8h-18h + Sex 8h-17h (44h Compensada)',
    descricao:
      'Segunda a Quinta das 8h às 18h (9h/dia) e Sexta das 8h às 17h (8h) com 1h de intervalo. Sáb/Dom folga.',
    cargaSemanal: '44h semanais',
    escala: {
      tipo_regime: 'semanal_padrao',
      domingo: { trabalha: false, entrada: '08:00', saida: '18:00', intervaloMinutos: 60 },
      segunda: { trabalha: true, entrada: '08:00', saida: '18:00', intervaloMinutos: 60 },
      terca: { trabalha: true, entrada: '08:00', saida: '18:00', intervaloMinutos: 60 },
      quarta: { trabalha: true, entrada: '08:00', saida: '18:00', intervaloMinutos: 60 },
      quinta: { trabalha: true, entrada: '08:00', saida: '18:00', intervaloMinutos: 60 },
      sexta: { trabalha: true, entrada: '08:00', saida: '17:00', intervaloMinutos: 60 },
      sabado: { trabalha: false, entrada: '08:00', saida: '12:00', intervaloMinutos: 0 },
    },
  },
  {
    id: '44h_uniforme',
    nome: 'Seg a Sex 8h-17h48 (44h Uniforme)',
    descricao: 'Segunda a Sexta das 8h às 17h48 (8h48/dia) com 1h de intervalo. Sáb/Dom folga.',
    cargaSemanal: '44h semanais',
    escala: {
      tipo_regime: 'semanal_padrao',
      domingo: { trabalha: false, entrada: '08:00', saida: '17:48', intervaloMinutos: 60 },
      segunda: { trabalha: true, entrada: '08:00', saida: '17:48', intervaloMinutos: 60 },
      terca: { trabalha: true, entrada: '08:00', saida: '17:48', intervaloMinutos: 60 },
      quarta: { trabalha: true, entrada: '08:00', saida: '17:48', intervaloMinutos: 60 },
      quinta: { trabalha: true, entrada: '08:00', saida: '17:48', intervaloMinutos: 60 },
      sexta: { trabalha: true, entrada: '08:00', saida: '17:48', intervaloMinutos: 60 },
      sabado: { trabalha: false, entrada: '08:00', saida: '12:00', intervaloMinutos: 0 },
    },
  },
  {
    id: '44h_comercial',
    nome: 'Seg a Sex 8h-17h + Sáb 8h-12h (44h Comercial)',
    descricao:
      'Segunda a Sexta 8h às 17h (8h/dia) com 1h de intervalo + Sábado 8h às 12h (4h sem intervalo). Dom folga.',
    cargaSemanal: '44h semanais',
    escala: {
      tipo_regime: 'semanal_padrao',
      domingo: { trabalha: false, entrada: '08:00', saida: '17:00', intervaloMinutos: 60 },
      segunda: { trabalha: true, entrada: '08:00', saida: '17:00', intervaloMinutos: 60 },
      terca: { trabalha: true, entrada: '08:00', saida: '17:00', intervaloMinutos: 60 },
      quarta: { trabalha: true, entrada: '08:00', saida: '17:00', intervaloMinutos: 60 },
      quinta: { trabalha: true, entrada: '08:00', saida: '17:00', intervaloMinutos: 60 },
      sexta: { trabalha: true, entrada: '08:00', saida: '17:00', intervaloMinutos: 60 },
      sabado: { trabalha: true, entrada: '08:00', saida: '12:00', intervaloMinutos: 0 },
    },
  },
  {
    id: '40h_semanal',
    nome: 'Seg a Sex 8h-17h (40h Semanal)',
    descricao: 'Segunda a Sexta das 8h às 17h (8h/dia) com 1h de intervalo. Sáb/Dom folga.',
    cargaSemanal: '40h semanais',
    escala: {
      tipo_regime: 'semanal_padrao',
      domingo: { trabalha: false, entrada: '08:00', saida: '17:00', intervaloMinutos: 60 },
      segunda: { trabalha: true, entrada: '08:00', saida: '17:00', intervaloMinutos: 60 },
      terca: { trabalha: true, entrada: '08:00', saida: '17:00', intervaloMinutos: 60 },
      quarta: { trabalha: true, entrada: '08:00', saida: '17:00', intervaloMinutos: 60 },
      quinta: { trabalha: true, entrada: '08:00', saida: '17:00', intervaloMinutos: 60 },
      sexta: { trabalha: true, entrada: '08:00', saida: '17:00', intervaloMinutos: 60 },
      sabado: { trabalha: false, entrada: '08:00', saida: '12:00', intervaloMinutos: 0 },
    },
  },
]

/**
 * Cria uma escala inicial a partir dos campos legados do funcionário (fallback seguro)
 */
export function buildDefaultEscalaFromLegacy(
  entrada = '08:00',
  saida = '17:48',
  intervaloMinutos = 60,
): EscalaSemanal {
  return {
    domingo: { trabalha: false, entrada, saida, intervaloMinutos },
    segunda: { trabalha: true, entrada, saida, intervaloMinutos },
    terca: { trabalha: true, entrada, saida, intervaloMinutos },
    quarta: { trabalha: true, entrada, saida, intervaloMinutos },
    quinta: { trabalha: true, entrada, saida, intervaloMinutos },
    sexta: { trabalha: true, entrada, saida, intervaloMinutos },
    sabado: { trabalha: false, entrada, saida, intervaloMinutos },
  }
}

/**
 * Função de hash SHA-256 no browser (Web Crypto API) para encadeamento imutável de blocos/marcações
 */
export async function calculateSha256(text: string): Promise<string> {
  if (typeof window !== 'undefined' && window.crypto && window.crypto.subtle) {
    try {
      const msgBuffer = new TextEncoder().encode(text)
      const hashBuffer = await window.crypto.subtle.digest('SHA-256', msgBuffer)
      const hashArray = Array.from(new Uint8Array(hashBuffer))
      return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('')
    } catch (_) {
      // Fallback simples se crypto.subtle falhar
    }
  }
  // Algoritmo FNV-1a / DJB2 fallback determinístico
  let h1 = 0xdeadbeef
  let h2 = 0x41c64e6d
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ ch, 2654435761)
    h2 = Math.imul(h2 ^ ch, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return 4294967296 * (2097151 & h2) + (h1 >>> 0) + 'sha256fallback'
}

export interface GeoLocationResult {
  latitude?: number
  longitude?: number
  accuracy?: number
  addressText?: string
  withoutGeo: boolean
  error?: string
  isImprecise?: boolean
}

export interface FreshPositionOptions {
  /**
   * Limite máximo de precisão em metros para aceitar como boa leitura (padrão: 50m).
   */
  maxAccuracy?: number
  /**
   * Tempo total de coleta em ms (padrão: 12000ms = 12s).
   */
  timeoutMs?: number
  /**
   * Número máximo de tentativas de leitura (padrão: 5).
   */
  maxAttempts?: number
}

export interface FreshPositionResult extends GeoLocationResult {
  attemptsCount: number
  elapsedMs: number
}

/**
 * Obtém posição GPS FRESCA e PRECISA:
 * - NUNCA retorna posição em cache da sessão (maximumAge: 0);
 * - Aceita imediatamente leitura com accuracy <= maxAccuracy (padrão 50m);
 * - Se vier imprecisa (> maxAccuracy), continua coletando novas leituras por até ~10-15s (timeoutMs);
 * - Retorna a leitura de melhor accuracy obtida;
 * - Se expirar sem leitura com accuracy <= maxAccuracy, retorna explicitamente com erro/isImprecise=true
 *   e a melhor leitura com a accuracy real dela (nunca inventa coordenada confiável).
 */
export async function getFreshPosition(
  options: FreshPositionOptions = {},
): Promise<FreshPositionResult> {
  const { maxAccuracy = 50, timeoutMs = 12000, maxAttempts = 5 } = options

  const startTime = Date.now()

  if (typeof window === 'undefined' || !navigator.geolocation) {
    return {
      withoutGeo: true,
      error: 'Geolocalização não suportada no navegador',
      attemptsCount: 0,
      elapsedMs: 0,
    }
  }

  let bestReading: {
    latitude: number
    longitude: number
    accuracy: number
  } | null = null

  let attempts = 0
  let lastErrorMsg = ''

  // Tentativa individual via navigator.geolocation.getCurrentPosition com maximumAge: 0 estrito
  const requestSinglePosition = (perAttemptTimeout: number): Promise<GeolocationPosition> => {
    return new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: true,
        timeout: perAttemptTimeout,
        maximumAge: 0, // NUNCA usar cache
      })
    })
  }

  while (Date.now() - startTime < timeoutMs && attempts < maxAttempts) {
    attempts++
    const remainingTime = Math.max(1000, timeoutMs - (Date.now() - startTime))
    const attemptTimeout = Math.min(4000, remainingTime)

    try {
      const pos = await requestSinglePosition(attemptTimeout)
      const lat = pos.coords.latitude
      const lon = pos.coords.longitude
      const acc = pos.coords.accuracy

      if (bestReading === null || acc < bestReading.accuracy) {
        bestReading = { latitude: lat, longitude: lon, accuracy: acc }
      }

      // Leitura boa obtida (<= maxAccuracy) -> retorna imediatamente
      if (acc <= maxAccuracy) {
        return {
          latitude: lat,
          longitude: lon,
          accuracy: acc,
          withoutGeo: false,
          isImprecise: false,
          addressText: `Lat: ${lat.toFixed(6)}, Lon: ${lon.toFixed(6)} (Precisão: ±${Math.round(acc)}m)`,
          attemptsCount: attempts,
          elapsedMs: Date.now() - startTime,
        }
      }

      // Se accuracy > maxAccuracy, aguarda breve intervalo antes da próxima tentativa
      // para dar tempo do hardware GPS do celular sintonizar satélites adicionais
      if (Date.now() - startTime < timeoutMs && attempts < maxAttempts) {
        await new Promise((res) => setTimeout(res, 800))
      }
    } catch (err: any) {
      if (err?.code === err?.PERMISSION_DENIED) {
        lastErrorMsg = 'Permissão de localização negada pelo usuário'
        break // Sem permissão, não adianta tentar novamente
      } else if (err?.code === err?.TIMEOUT) {
        lastErrorMsg = 'Tempo limite esgotado ao buscar sinal GPS'
      } else if (err?.code === err?.POSITION_UNAVAILABLE) {
        lastErrorMsg = 'Sinal de GPS indisponível no momento'
      } else {
        lastErrorMsg = err?.message || 'Falha ao obter sinal de GPS'
      }
    }
  }

  const elapsed = Date.now() - startTime

  // Se coletou alguma leitura, mas nenhuma atingiu accuracy <= maxAccuracy:
  if (bestReading) {
    const isGood = bestReading.accuracy <= maxAccuracy
    const accRounded = Math.round(bestReading.accuracy)
    return {
      latitude: bestReading.latitude,
      longitude: bestReading.longitude,
      accuracy: bestReading.accuracy,
      withoutGeo: false,
      isImprecise: !isGood,
      error: !isGood
        ? `Localização imprecisa — precisão ±${accRounded}m (exigido ≤ ${maxAccuracy}m)`
        : undefined,
      addressText: `Lat: ${bestReading.latitude.toFixed(6)}, Lon: ${bestReading.longitude.toFixed(6)} (Precisão: ±${accRounded}m)`,
      attemptsCount: attempts,
      elapsedMs: elapsed,
    }
  }

  // Nenhuma leitura coletada
  return {
    withoutGeo: true,
    error: lastErrorMsg || 'Tempo limite esgotado sem leitura de GPS válida',
    attemptsCount: attempts,
    elapsedMs: elapsed,
  }
}

/**
 * Captura a geolocalização do aparelho usando leitura fresca (getFreshPosition)
 * mantendo compatibilidade total com o retorno GeoLocationResult.
 */
export async function captureCurrentCoordinates(): Promise<GeoLocationResult> {
  return await getFreshPosition()
}

export interface CreateTimeClockParams {
  userId: string
  tipo: TimeClockType
  photoFile?: File | Blob
  geo: GeoLocationResult
  origem?: 'app' | 'web' | 'ajuste_manual'
}

/**
 * Registra a marcação de ponto:
 * 1. Obtém o último registro do usuário para capturar hash_anterior (encadeamento antifraude)
 * 2. Gera timestamp com data/hora
 * 3. Calcula hash do registro atual = sha256(hash_anterior + userId + tipo + timestamp + lat + lon)
 * 4. Grava no PocketBase
 */
export async function registerTimeClockEntry(
  params: CreateTimeClockParams,
): Promise<TimeClockEntryModel> {
  const { userId, tipo, photoFile, geo, origem = 'app' } = params

  // 1. Busca último registro para obter hash anterior
  let lastHash = 'GENESIS_PORTARIA_671'
  try {
    const lastEntries = await pb
      .collection('time_clock_entries')
      .getList<TimeClockEntryModel>(1, 1, {
        filter: `funcionario = "${userId}"`,
        sort: '-timestamp_servidor',
      })
    if (lastEntries.items.length > 0 && lastEntries.items[0].hash_registro) {
      lastHash = lastEntries.items[0].hash_registro
    }
  } catch (_) {
    // se falhar lista, prossegue com genesis
  }

  // 2. Data/hora ISO
  const serverTimestamp = new Date().toISOString()
  const latStr = geo.latitude != null ? String(geo.latitude) : '0'
  const lonStr = geo.longitude != null ? String(geo.longitude) : '0'
  const rawToHash = `${lastHash}|${userId}|${tipo}|${serverTimestamp}|${latStr}|${lonStr}|RD_ENGENHARIA_MTE_671`
  const hashRegistro = await calculateSha256(rawToHash)

  // 3. Monta FormData para upload de foto se presente
  const formData = new FormData()
  formData.append('funcionario', userId)
  formData.append('tipo', tipo)
  formData.append('timestamp_servidor', serverTimestamp)
  formData.append('origem', origem)
  formData.append('hash_anterior', lastHash)
  formData.append('hash_registro', hashRegistro)
  formData.append('sem_geolocalizacao', geo.withoutGeo ? 'true' : 'false')

  if (geo.latitude != null) formData.append('latitude', String(geo.latitude))
  if (geo.longitude != null) formData.append('longitude', String(geo.longitude))
  if (geo.accuracy != null) formData.append('localizacao_precisao', String(geo.accuracy))
  if (geo.addressText) formData.append('localizacao_texto', geo.addressText)
  if (geo.error)
    formData.append(
      'localizacao_texto',
      geo.addressText ? `${geo.addressText} - (${geo.error})` : geo.error,
    )

  if (typeof window !== 'undefined' && window.navigator) {
    formData.append('user_agent', window.navigator.userAgent.slice(0, 200))
  }

  if (photoFile) {
    const fileName = `ponto_${userId}_${tipo}_${Date.now()}.jpg`
    formData.append('foto', photoFile, fileName)
  }

  const created = await pb.collection('time_clock_entries').create<TimeClockEntryModel>(formData)
  return created
}

/**
 * Determina o próximo tipo sugerido de marcação com base nos registros do dia
 */
export function suggestNextTimeClockType(dayEntries: TimeClockEntryModel[]): {
  nextType: TimeClockType
  label: string
  sequenceSummary: string
} {
  // Ordena cronologicamente
  const sorted = [...dayEntries].sort(
    (a, b) => new Date(a.timestamp_servidor).getTime() - new Date(b.timestamp_servidor).getTime(),
  )

  if (sorted.length === 0) {
    return {
      nextType: 'entrada',
      label: 'Registrar Entrada',
      sequenceSummary: 'Nenhum registro hoje. Próximo: Entrada',
    }
  }

  const last = sorted[sorted.length - 1]
  switch (last.tipo) {
    case 'entrada':
      return {
        nextType: 'intervalo_saida',
        label: 'Saída para Intervalo',
        sequenceSummary: 'Entrada registrada. Próximo: Intervalo',
      }
    case 'intervalo_saida':
      return {
        nextType: 'intervalo_retorno',
        label: 'Retorno do Intervalo',
        sequenceSummary: 'Em intervalo. Próximo: Retorno',
      }
    case 'intervalo_retorno':
      return {
        nextType: 'saida',
        label: 'Saída Final',
        sequenceSummary: 'Trabalho em andamento. Próximo: Saída Final',
      }
    case 'saida':
      return {
        nextType: 'entrada',
        label: 'Nova Entrada (Turno Adicional)',
        sequenceSummary: 'Dia finalizado. Se necessário: Nova Entrada',
      }
    default:
      return {
        nextType: 'entrada',
        label: 'Registrar Entrada',
        sequenceSummary: 'Próximo: Entrada',
      }
  }
}

/**
 * Estrutura de cálculo de horas por dia para o Espelho de Ponto
 */
export interface DayMirrorRecord {
  dateYMD: string // YYYY-MM-DD
  dayOfWeek: string // Seg, Ter, Qua, etc.
  dayOfMonth: number
  dayOfWeekIndex: number // 0 = Domingo, 1 = Segunda, ..., 6 = Sábado
  isWeekend: boolean
  isFolga: boolean // se a escala prevê folga/repouso neste dia
  previstoEntrada?: string // HH:mm previsto na escala do dia
  previstoSaida?: string // HH:mm previsto na escala do dia
  previstoIntervaloMinutos?: number
  entries: TimeClockEntryModel[]
  adjustments: TimeAdjustmentModel[]
  entrada?: string // HH:mm
  intervaloSaida?: string // HH:mm
  intervaloRetorno?: string // HH:mm
  saida?: string // HH:mm
  totalWorkedMinutes: number
  expectedMinutes: number
  extraMinutes: number
  missingMinutes: number
  isIncomplete: boolean
  hasAdjustments: boolean
  observacoes: string[]
  // Detalhes de regime especial (12x36, 4x3, Livre, Horas Noturnas)
  regimeTipo?: TipoRegimeEscala
  regimeRotulo?: string // "Plantão Dia", "Plantão Noite", "Folga de Plantão", "Livre (Terceirizado)"
  minutosNoturnosClt?: number // Minutos em horário noturno (22h–05h CLT / plantão 19h–07h) computados
  horasNoturnasFormatada?: string // Ex: "07:00" ou "08:00"
}

/**
 * Converte minutos em formato legível HH:mm
 */
export function formatMinutesToHHMM(totalMinutes: number): string {
  if (isNaN(totalMinutes) || totalMinutes === 0) return '00:00'
  const isNegative = totalMinutes < 0
  const absMin = Math.abs(totalMinutes)
  const hours = Math.floor(absMin / 60)
  const mins = Math.floor(absMin % 60)
  const sign = isNegative ? '-' : ''
  return `${sign}${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}`
}

/**
 * Calcula o espelho de ponto para um funcionário em um mês/ano especificado
 */
/**
 * Diferença em dias civis (UTC) entre duas datas YMD para cálculo determinístico de ciclo
 */
export function diffCalendarDays(dateStrA: string, dateStrB: string): number {
  const [yA, mA, dA] = dateStrA.slice(0, 10).split('-').map(Number)
  const [yB, mB, dB] = dateStrB.slice(0, 10).split('-').map(Number)
  const utcA = Date.UTC(yA, mA - 1, dA)
  const utcB = Date.UTC(yB, mB - 1, dB)
  return Math.round((utcA - utcB) / (1000 * 60 * 60 * 24))
}

/**
 * Determina o status previsto para um dia específico considerando o regime e ciclos (12x36, 4x3, Livre)
 */
export function resolveDayScheduleForRegime(params: {
  dateYMD: string
  dayOfWeekIndex: number // 0=Dom..6=Sáb
  escalaSemanal?: EscalaSemanal | null
  standardWorkMinutes?: number
}): {
  isFolga: boolean
  previstoEntrada?: string
  previstoSaida?: string
  previstoIntervaloMinutos?: number
  expectedMinutes: number
  regimeTipo: TipoRegimeEscala
  regimeRotulo: string
} {
  const { dateYMD, dayOfWeekIndex, escalaSemanal, standardWorkMinutes = 528 } = params
  const isWeekend = dayOfWeekIndex === 0 || dayOfWeekIndex === 6
  const weekDaysChaves: (keyof EscalaSemanal)[] = [
    'domingo',
    'segunda',
    'terca',
    'quarta',
    'quinta',
    'sexta',
    'sabado',
  ]

  // Detecta o regime efetivo
  const regime: TipoRegimeEscala = escalaSemanal?.tipo_regime || 'semanal_padrao'
  const refDateStr = escalaSemanal?.data_referencia_ciclo || `${dateYMD.slice(0, 7)}-01`
  const intervaloPlantao =
    escalaSemanal?.intervalo_minutos_plantao != null ? escalaSemanal.intervalo_minutos_plantao : 60

  // 1. REGIME LIVRE (Terceirizados)
  if (regime === 'livre') {
    return {
      isFolga: false,
      previstoEntrada: undefined,
      previstoSaida: undefined,
      previstoIntervaloMinutos: 0,
      expectedMinutes: 0,
      regimeTipo: 'livre',
      regimeRotulo: 'Livre (Terceirizado)',
    }
  }

  // 2. REGIME 12x36 (Plantão Dia ou Noite)
  // Ciclo alternado de 2 dias a partir da data de referência: dia 0 = plantão trabalhado, dia 1 = folga
  if (regime === '12x36_dia' || regime === '12x36_noite') {
    const diffDays = diffCalendarDays(dateYMD, refDateStr)
    // Módulo positivo de 2
    const cycleDay = ((diffDays % 2) + 2) % 2
    const isWorkDay = cycleDay === 0
    const isNight = regime === '12x36_noite'
    // 12h de duração bruta menos intervalo configurado (ex: 12h - 1h = 11h = 660 min)
    const duracaoUtilMinutos = Math.max(0, 12 * 60 - intervaloPlantao)

    if (isWorkDay) {
      return {
        isFolga: false,
        previstoEntrada: isNight ? '19:00' : '07:00',
        previstoSaida: isNight ? '07:00' : '19:00',
        previstoIntervaloMinutos: intervaloPlantao,
        expectedMinutes: duracaoUtilMinutos,
        regimeTipo: regime,
        regimeRotulo: isNight ? 'Plantão Noite 12x36' : 'Plantão Dia 12x36',
      }
    } else {
      return {
        isFolga: true,
        previstoEntrada: isNight ? '19:00' : '07:00',
        previstoSaida: isNight ? '07:00' : '19:00',
        previstoIntervaloMinutos: intervaloPlantao,
        expectedMinutes: 0,
        regimeTipo: regime,
        regimeRotulo: 'Folga 12x36',
      }
    }
  }

  // 3. REGIME 4x3 (Plantão 12h: 4 dias de plantão + 3 dias de folga)
  // Ciclo quinzenal/14 dias:
  // Dias 0..3: 4 plantões Dia (07:00–19:00)
  // Dias 4..6: 3 folgas
  // Dias 7..10: 4 plantões Noite (19:00–07:00)
  // Dias 11..13: 3 folgas
  if (regime === '4x3_plantao') {
    const diffDays = diffCalendarDays(dateYMD, refDateStr)
    const cycleIndex = ((diffDays % 14) + 14) % 14
    const duracaoUtilMinutos = Math.max(0, 12 * 60 - intervaloPlantao)

    if (cycleIndex >= 0 && cycleIndex <= 3) {
      // 4 plantões dia
      return {
        isFolga: false,
        previstoEntrada: '07:00',
        previstoSaida: '19:00',
        previstoIntervaloMinutos: intervaloPlantao,
        expectedMinutes: duracaoUtilMinutos,
        regimeTipo: '4x3_plantao',
        regimeRotulo: 'Plantão Dia 4x3',
      }
    } else if (cycleIndex >= 4 && cycleIndex <= 6) {
      // 3 folgas
      return {
        isFolga: true,
        previstoEntrada: '07:00',
        previstoSaida: '19:00',
        previstoIntervaloMinutos: intervaloPlantao,
        expectedMinutes: 0,
        regimeTipo: '4x3_plantao',
        regimeRotulo: 'Folga 4x3',
      }
    } else if (cycleIndex >= 7 && cycleIndex <= 10) {
      // 4 plantões noite
      return {
        isFolga: false,
        previstoEntrada: '19:00',
        previstoSaida: '07:00',
        previstoIntervaloMinutos: intervaloPlantao,
        expectedMinutes: duracaoUtilMinutos,
        regimeTipo: '4x3_plantao',
        regimeRotulo: 'Plantão Noite 4x3',
      }
    } else {
      // 3 folgas
      return {
        isFolga: true,
        previstoEntrada: '19:00',
        previstoSaida: '07:00',
        previstoIntervaloMinutos: intervaloPlantao,
        expectedMinutes: 0,
        regimeTipo: '4x3_plantao',
        regimeRotulo: 'Folga 4x3',
      }
    }
  }

  // 4. REGIME SEMANAL PADRÃO (Seg-Qui 7h-17h Sex 7h-16h / 44h compensada / etc.)
  const diaChave = weekDaysChaves[dayOfWeekIndex]
  const diaEscalaConfig = escalaSemanal
    ? (escalaSemanal[diaChave] as DiaEscalaSemanal | undefined)
    : null

  if (diaEscalaConfig) {
    if (!diaEscalaConfig.trabalha) {
      return {
        isFolga: true,
        previstoEntrada: diaEscalaConfig.entrada,
        previstoSaida: diaEscalaConfig.saida,
        previstoIntervaloMinutos: diaEscalaConfig.intervaloMinutos,
        expectedMinutes: 0,
        regimeTipo: 'semanal_padrao',
        regimeRotulo: isWeekend ? 'DSR / Fim de Semana' : 'Folga Compensada',
      }
    } else {
      return {
        isFolga: false,
        previstoEntrada: diaEscalaConfig.entrada,
        previstoSaida: diaEscalaConfig.saida,
        previstoIntervaloMinutos: diaEscalaConfig.intervaloMinutos,
        expectedMinutes: calculateDiaTrabalhadoMinutos(diaEscalaConfig),
        regimeTipo: 'semanal_padrao',
        regimeRotulo: 'Jornada Prevista',
      }
    }
  }

  // Fallback padrão sem escala
  if (isWeekend) {
    return {
      isFolga: true,
      previstoEntrada: undefined,
      previstoSaida: undefined,
      previstoIntervaloMinutos: 0,
      expectedMinutes: 0,
      regimeTipo: 'semanal_padrao',
      regimeRotulo: 'DSR / Fim de Semana',
    }
  } else {
    return {
      isFolga: false,
      previstoEntrada: '08:00',
      previstoSaida: '17:48',
      previstoIntervaloMinutos: 60,
      expectedMinutes: standardWorkMinutes,
      regimeTipo: 'semanal_padrao',
      regimeRotulo: 'Jornada Prevista',
    }
  }
}

/**
 * Calcula os minutos trabalhados entre dois horários HH:mm com suporte a jornadas que
 * atravessam a meia-noite (ex: 19:00 às 07:00 = 12 horas).
 */
export function calculateTurnoDurationMinutes(entradaHHMM: string, saidaHHMM: string): number {
  if (!entradaHHMM || !saidaHHMM) return 0
  const [eh, em] = entradaHHMM.split(':').map(Number)
  const [sh, sm] = saidaHHMM.split(':').map(Number)
  const entMin = (eh || 0) * 60 + (em || 0)
  const saiMin = (sh || 0) * 60 + (sm || 0)

  if (saiMin >= entMin) {
    return saiMin - entMin
  } else {
    // Atravessa a meia-noite (ex: 19:00 = 1140 min até 07:00 = 420 min -> (1440 - 1140) + 420 = 720 min = 12h)
    return 1440 - entMin + saiMin
  }
}

/**
 * Calcula os minutos trabalhados em horário noturno conforme CLT (22:00 às 05:00 ou extensão do plantão noturno)
 * e calcula a hora noturna reduzida da CLT (1 hora ficta = 52min30s = fator ~1.142857)
 */
export function calculateHorasNoturnasClt(
  entradaHHMM?: string,
  saidaHHMM?: string,
): { minutosNoturnosReais: number; minutosNoturnosComputadosClt: number; horasFormatada: string } {
  if (!entradaHHMM || !saidaHHMM) {
    return { minutosNoturnosReais: 0, minutosNoturnosComputadosClt: 0, horasFormatada: '00:00' }
  }

  const [eh, em] = entradaHHMM.split(':').map(Number)
  const [sh, sm] = saidaHHMM.split(':').map(Number)
  const entTotal = (eh || 0) * 60 + (em || 0)
  let saiTotal = (sh || 0) * 60 + (sm || 0)
  if (saiTotal < entTotal) {
    saiTotal += 1440 // adiciona 24h para cruzar a meia-noite
  }

  // Intervalo noturno CLT: das 22h (1320 min) às 05h do dia seguinte (1740 min = 24*60 + 5*60)
  // Súmula 60 II do TST: cumprida integralmente a jornada no período noturno e prorrogada, é devido também sobre as horas prorrogadas.
  // Para plantão 19:00 às 07:00: das 22h às 07h são 9 horas de trabalho noturno (540 min).
  let noturnoReal = 0
  for (let m = entTotal; m < saiTotal; m++) {
    const horaDoDia = (m % 1440) / 60
    // Janela das 22:00 às 07:00 (cobre Art. 73 CLT 22h-05h e extensão de plantão 12h)
    if (horaDoDia >= 22 || horaDoDia < 7) {
      noturnoReal++
    }
  }

  // Hora reduzida: 60 / 52.5 = 8 / 7 = 1.14285714
  const computadosClt = Math.round(noturnoReal * (60 / 52.5))
  const h = Math.floor(computadosClt / 60)
  const min = computadosClt % 60

  return {
    minutosNoturnosReais: noturnoReal,
    minutosNoturnosComputadosClt: computadosClt,
    horasFormatada: `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`,
  }
}

/**
 * Calcula o espelho de ponto para um funcionário em um mês/ano especificado
 */
export function calculateMonthMirror(params: {
  year: number
  month: number // 1-12
  entries: TimeClockEntryModel[]
  adjustments: TimeAdjustmentModel[]
  standardWorkMinutes?: number // ex: 8h48 = 528 min (legado de seg a sex)
  dailyIntervalMinutes?: number // ex: 60 min
  escalaSemanal?: EscalaSemanal | null
  tipoContrato?: string | null
}): {
  days: DayMirrorRecord[]
  totalWorkedMinutes: number
  totalExpectedMinutes: number
  totalExtraMinutes: number
  totalMissingMinutes: number
  incompleteDaysCount: number
  totalMinutosNoturnosClt: number
  horasNoturnasTotalFormatada: string
} {
  const {
    year,
    month,
    entries,
    adjustments,
    standardWorkMinutes = 528, // 8h48min padrão legado
    escalaSemanal,
    tipoContrato,
  } = params

  const isContratado = tipoContrato === 'Contratado'

  const daysInMonth = new Date(year, month, 0).getDate()
  const days: DayMirrorRecord[] = []
  const weekDaysShort = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']

  let totalWorkedMinutes = 0
  let totalExpectedMinutes = 0
  let totalExtraMinutes = 0
  let totalMissingMinutes = 0
  let incompleteDaysCount = 0
  let totalMinutosNoturnosClt = 0

  for (let d = 1; d <= daysInMonth; d++) {
    const curDate = new Date(year, month - 1, d)
    const dayOfWeekIdx = curDate.getDay()
    const isWeekend = dayOfWeekIdx === 0 || dayOfWeekIdx === 6
    const dateYMD = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`

    // Resolução da jornada prevista considerando regimes de ciclo (12x36, 4x3, Livre) ou semanal comum
    const schedule = resolveDayScheduleForRegime({
      dateYMD,
      dayOfWeekIndex: dayOfWeekIdx,
      escalaSemanal,
      standardWorkMinutes,
    })

    const isFolga = schedule.isFolga
    const previstoEntrada = schedule.previstoEntrada
    const previstoSaida = schedule.previstoSaida
    const previstoIntervalo = schedule.previstoIntervaloMinutos
    const expectedForThisDay = schedule.expectedMinutes

    // Filtra marcações do dia (pela data local)
    // Para plantão noturno (19h às 07h do dia seguinte), os registros que iniciam às 19h
    // pertencem ao dia de início do plantão conforme solicitado
    const dayEntries = entries
      .filter((e) => {
        const eDate = new Date(e.timestamp_servidor)
        const spYMD = getSaoPauloDateYMD(eDate)
        return spYMD === dateYMD
      })
      .sort(
        (a, b) =>
          new Date(a.timestamp_servidor).getTime() - new Date(b.timestamp_servidor).getTime(),
      )

    // Filtra ajustes aprovados do dia
    const dayAdjustments = adjustments.filter((a) => {
      const aDateStr = a.data_referencia ? a.data_referencia.slice(0, 10) : ''
      return aDateStr === dateYMD
    })

    // Localiza batidas padrão
    let entradaStr: string | undefined
    let intSaidaStr: string | undefined
    let intRetornoStr: string | undefined
    let saidaStr: string | undefined

    dayEntries.forEach((e) => {
      const t = new Date(e.timestamp_servidor)
      const hhmm = t.toLocaleTimeString('pt-BR', {
        timeZone: TIMEZONE_SP,
        hour: '2-digit',
        minute: '2-digit',
      })
      if (e.tipo === 'entrada' && !entradaStr) entradaStr = hhmm
      else if (e.tipo === 'intervalo_saida' && !intSaidaStr) intSaidaStr = hhmm
      else if (e.tipo === 'intervalo_retorno' && !intRetornoStr) intRetornoStr = hhmm
      else if (e.tipo === 'saida') saidaStr = hhmm
    })

    // Incorpora ajustes manuais aprovados se preenchidos
    dayAdjustments.forEach((adj) => {
      if (adj.status === 'aprovado' && adj.horario_ajustado) {
        if (adj.tipo_marcacao === 'entrada') entradaStr = adj.horario_ajustado
        else if (adj.tipo_marcacao === 'intervalo_saida') intSaidaStr = adj.horario_ajustado
        else if (adj.tipo_marcacao === 'intervalo_retorno') intRetornoStr = adj.horario_ajustado
        else if (adj.tipo_marcacao === 'saida') saidaStr = adj.horario_ajustado
      }
    })

    // Cálculo dos minutos trabalhados com suporte a travessia de meia-noite (19h–07h)
    let workedMinutes = 0
    if (entradaStr && saidaStr) {
      if (intSaidaStr && intRetornoStr) {
        const p1 = Math.max(0, calculateTurnoDurationMinutes(entradaStr, intSaidaStr))
        const p2 = Math.max(0, calculateTurnoDurationMinutes(intRetornoStr, saidaStr))
        workedMinutes = p1 + p2
      } else {
        const durTotal = calculateTurnoDurationMinutes(entradaStr, saidaStr)
        // Se for plantão e não bateu intervalo, desconta o intervalo previsto configurado
        const intervaloDeduzir = previstoIntervalo || 0
        workedMinutes = Math.max(0, durTotal - intervaloDeduzir)
      }
    } else if (entradaStr && intSaidaStr && !saidaStr) {
      workedMinutes = Math.max(0, calculateTurnoDurationMinutes(entradaStr, intSaidaStr))
    }

    // Se houve entrada mas não houve saída final em dia passado
    const today = new Date()
    const isPastOrToday = curDate <= today
    const isIncomplete = !!entradaStr && !saidaStr && isPastOrToday

    if (isIncomplete) {
      incompleteDaysCount++
    }

    // Jornada esperada conforme a escala do dia:
    // No regime livre ou colaborador "Contratado" (empreitada/terceirizado):
    // expected = 0 sempre (a apuração não gera previsão, extras nem débito/faltas).
    // As batidas continuam valendo para presença e auditoria.
    let expected = 0
    if (!isFolga && schedule.regimeTipo !== 'livre' && !isContratado) {
      if (isPastOrToday && curDate.toDateString() !== today.toDateString()) {
        expected = expectedForThisDay
      } else if (curDate.toDateString() === today.toDateString() && workedMinutes > 0) {
        expected = expectedForThisDay
      }
    }

    // Cálculo de extras e faltas:
    let extra = 0
    let missing = 0

    if (isContratado || schedule.regimeTipo === 'livre') {
      // Regime Livre ou Contratado: todas as batidas são horas trabalhadas normais, sem extras artificiais e sem débitos/faltas
      extra = 0
      missing = 0
    } else if (workedMinutes > expected) {
      const diff = workedMinutes - expected
      // Para plantões 12x36 e 4x3 por acordo, ou folga trabalhada:
      // Se era dia de folga/DSR, todo o tempo trabalhado vira crédito integral.
      // Se era plantão programado de 12h e excedeu a jornada do plantão, credita o excedente.
      const isPlantaoRegime =
        schedule.regimeTipo === '12x36_dia' ||
        schedule.regimeTipo === '12x36_noite' ||
        schedule.regimeTipo === '4x3_plantao'

      if (isPlantaoRegime || isFolga) {
        // Nos regimes de plantão por acordo coletivo/individual, o crédito integral de horas excede sem corte artificial de 2h
        extra = diff
      } else {
        // Limite legal CLT Art. 59 de 2 horas extras/dia para jornada semanal tradicional de 8h
        extra = Math.min(diff, 120)
      }
    } else if (expected > workedMinutes && isPastOrToday && !isFolga) {
      missing = expected - workedMinutes
    }

    // Cálculo de Adicional / Horas Noturnas CLT se o plantão atravessar período noturno ou registro noturno
    const noturnoInfo = calculateHorasNoturnasClt(
      entradaStr || (schedule.regimeTipo === '12x36_noite' && !isFolga ? '19:00' : undefined),
      saidaStr || (schedule.regimeTipo === '12x36_noite' && !isFolga ? '07:00' : undefined),
    )

    if (workedMinutes > 0 && noturnoInfo.minutosNoturnosComputadosClt > 0) {
      totalMinutosNoturnosClt += noturnoInfo.minutosNoturnosComputadosClt
    }

    totalWorkedMinutes += workedMinutes
    totalExpectedMinutes += expected
    totalExtraMinutes += extra
    totalMissingMinutes += missing

    const obs: string[] = []
    if (isIncomplete) obs.push('Marcação incompleta (sem saída)')
    if (dayAdjustments.length > 0) obs.push(`Ajustes: ${dayAdjustments.length}`)
    if (dayEntries.some((e) => e.sem_geolocalizacao)) obs.push('Sem GPS')
    if (isFolga && workedMinutes > 0) obs.push('Trabalho em dia de folga/DSR')
    if (schedule.regimeTipo === '12x36_noite' && !isFolga)
      obs.push('Adicional Noturno (Art. 73 CLT)')
    if (isContratado) obs.push('Contratado — sem escala/extras/férias (empreitada)')
    else if (schedule.regimeTipo === 'livre') obs.push('Regime Livre (Terceirizado)')

    days.push({
      dateYMD,
      dayOfWeek: weekDaysShort[dayOfWeekIdx],
      dayOfMonth: d,
      dayOfWeekIndex: dayOfWeekIdx,
      isWeekend,
      isFolga,
      previstoEntrada,
      previstoSaida,
      previstoIntervaloMinutos: previstoIntervalo,
      entries: dayEntries,
      adjustments: dayAdjustments,
      entrada: entradaStr,
      intervaloSaida: intSaidaStr,
      intervaloRetorno: intRetornoStr,
      saida: saidaStr,
      totalWorkedMinutes: workedMinutes,
      expectedMinutes: expected,
      extraMinutes: extra,
      missingMinutes: missing,
      isIncomplete,
      hasAdjustments: dayAdjustments.length > 0,
      observacoes: obs,
      regimeTipo: schedule.regimeTipo,
      regimeRotulo: schedule.regimeRotulo,
      minutosNoturnosClt: noturnoInfo.minutosNoturnosComputadosClt,
      horasNoturnasFormatada: noturnoInfo.horasFormatada,
    })
  }

  const noturnoH = Math.floor(totalMinutosNoturnosClt / 60)
  const noturnoM = totalMinutosNoturnosClt % 60

  return {
    days,
    totalWorkedMinutes,
    totalExpectedMinutes,
    totalExtraMinutes,
    totalMissingMinutes,
    incompleteDaysCount,
    totalMinutosNoturnosClt,
    horasNoturnasTotalFormatada: `${String(noturnoH).padStart(2, '0')}:${String(noturnoM).padStart(2, '0')}`,
  }
}

/**
 * Cria uma solicitação de ajuste de ponto
 */
export async function createTimeAdjustment(params: {
  funcionarioId: string
  tipoAjuste: TimeAdjustmentType
  tipoMarcacao: TimeClockType
  dataReferencia: string // YYYY-MM-DD
  horarioAjustado: string // HH:mm
  justificativa: string
  registroOriginalId?: string
  solicitadoPorId?: string
}): Promise<TimeAdjustmentModel> {
  const created = await pb.collection('time_adjustments').create<TimeAdjustmentModel>({
    funcionario: params.funcionarioId,
    tipo_ajuste: params.tipoAjuste,
    tipo_marcacao: params.tipoMarcacao,
    data_referencia: params.dataReferencia,
    horario_ajustado: params.horarioAjustado,
    justificativa: params.justificativa,
    registro_original: params.registroOriginalId || null,
    status: 'pendente',
    solicitado_por: params.solicitadoPorId || null,
  })
  return created
}

/**
 * Aprova ou rejeita uma solicitação de ajuste (Apenas Gestor/Admin)
 */
export async function reviewTimeAdjustment(params: {
  adjustmentId: string
  status: 'aprovado' | 'rejeitado'
  aprovadorId: string
  parecerGestor?: string
}): Promise<TimeAdjustmentModel> {
  const updated = await pb
    .collection('time_adjustments')
    .update<TimeAdjustmentModel>(params.adjustmentId, {
      status: params.status,
      aprovado_por: params.aprovadorId,
      data_aprovacao: new Date().toISOString(),
      parecer_gestor: params.parecerGestor || '',
    })
  return updated
}

/**
 * Realiza ajuste manual direto por gestor (já aprovado com justificativa e histórico)
 */
export async function createDirectManagerAdjustment(params: {
  funcionarioId: string
  tipoAjuste: TimeAdjustmentType
  tipoMarcacao: TimeClockType
  dataReferencia: string
  horarioAjustado: string
  justificativa: string
  gestorId: string
  registroOriginalId?: string
}): Promise<TimeAdjustmentModel> {
  const record = await pb.collection('time_adjustments').create<TimeAdjustmentModel>({
    funcionario: params.funcionarioId,
    tipo_ajuste: params.tipoAjuste,
    tipo_marcacao: params.tipoMarcacao,
    data_referencia: params.dataReferencia,
    horario_ajustado: params.horarioAjustado,
    justificativa: params.justificativa,
    registro_original: params.registroOriginalId || null,
    status: 'aprovado',
    solicitado_por: params.gestorId,
    aprovado_por: params.gestorId,
    data_aprovacao: new Date().toISOString(),
    parecer_gestor: `Ajuste manual lançado diretamente pela gestão: ${params.justificativa}`,
  })
  return record
}

/**
 * Busca a lista de usuários elegíveis para espelho de ponto (funcionários cadastrados)
 */
export async function getEligibleEmployeesList(): Promise<UserModel[]> {
  try {
    const list = await pb.collection('users').getFullList<UserModel>({
      sort: 'name,email',
    })
    return sortByNome(list, (u) => u.name || u.email)
  } catch (err) {
    console.error('Erro ao listar usuários para espelho de ponto:', err)
    return []
  }
}

/**
 * Retorna dados complementares de colaborador (employees) pelo ID do usuário
 */
export async function getEmployeeRecordByUserId(userId: string): Promise<EmployeeModel | null> {
  try {
    const res = await pb.collection('employees').getList<EmployeeModel>(1, 1, {
      filter: `user = "${userId}"`,
    })
    return res.items[0] || null
  } catch (_) {
    return null
  }
}

/**
 * Salva as configurações de acordo de banco de horas de um colaborador
 */
export async function updateEmployeeBankAgreement(params: {
  employeeId: string
  tipoAcordo: TipoAcordoBancoHoras
  dataAssinatura?: string
  toleranciaMinutos?: number
  limiteMesesCompensacao?: number
  escalaSemanal?: EscalaSemanal
}): Promise<EmployeeModel> {
  const data: Record<string, any> = {
    tipo_acordo_banco_horas: params.tipoAcordo,
    data_assinatura_acordo: params.dataAssinatura || null,
    tolerancia_minutos: params.toleranciaMinutos != null ? params.toleranciaMinutos : 10,
    limite_banco_horas_meses: params.limiteMesesCompensacao || 6,
  }
  if (params.escalaSemanal) {
    data.escala_semanal = params.escalaSemanal
  }
  const updated = await pb.collection('employees').update<EmployeeModel>(params.employeeId, data)
  return updated
}

/**
 * Atualiza especificamente a escala semanal de um colaborador
 */
export async function updateEmployeeEscalaSemanal(params: {
  employeeId: string
  escalaSemanal: EscalaSemanal
}): Promise<EmployeeModel> {
  const updated = await pb.collection('employees').update<EmployeeModel>(params.employeeId, {
    escala_semanal: params.escalaSemanal,
  })
  return updated
}

/**
 * Sincroniza a apuração do mês: lê as horas extras e faltas do espelho mensal
 * e grava/atualiza os movimentos consolidados de crédito/débito no banco de horas
 */
export async function syncMonthMirrorToTimeBank(params: {
  userId: string
  year: number
  month: number
  mirrorDays: DayMirrorRecord[]
  employeeConfig?: TimeBankConfig
  gestorId?: string
}): Promise<{ addedCount: number; updatedCount: number }> {
  const { userId, year, month, mirrorDays, employeeConfig, gestorId } = params
  const config = employeeConfig || getEmployeeTimeBankConfig()
  const startYMD = `${year}-${String(month).padStart(2, '0')}-01`
  const endYMD = `${year}-${String(month).padStart(2, '0')}-31`

  // 1. Busca movimentos automáticos já gravados deste mês para este usuário
  const existingMovs = await pb
    .collection('time_bank_movements')
    .getFullList<TimeBankMovementModel>({
      filter: `funcionario = "${userId}" && origem_lancamento = "apuracao_automatica" && data_referencia >= "${startYMD}" && data_referencia <= "${endYMD}"`,
    })

  const existingByDateAndType = new Map<string, TimeBankMovementModel>()
  existingMovs.forEach((m) => {
    existingByDateAndType.set(`${m.data_referencia}_${m.tipo}`, m)
  })

  let addedCount = 0
  let updatedCount = 0

  for (const day of mirrorDays) {
    if (day.totalWorkedMinutes === 0 && day.expectedMinutes === 0) continue

    const isPlantao =
      day.regimeTipo === '12x36_dia' ||
      day.regimeTipo === '12x36_noite' ||
      day.regimeTipo === '4x3_plantao' ||
      day.isFolga
    const isLivre = day.regimeTipo === 'livre' || employeeConfig?.tipoAcordo === 'nenhum'

    const delta = calculateDayBankDelta({
      workedMinutes: day.totalWorkedMinutes,
      expectedMinutes: day.expectedMinutes,
      toleranciaMinutos: config.toleranciaMinutos,
      dateYMD: day.dateYMD,
      isPlantaoOuFolga: isPlantao,
      isRegimeLivre: isLivre,
    })

    const deadlineYMD = calculateCompensacaoDeadline(day.dateYMD, config.limiteMesesCompensacao)

    // Se houve crédito (> 0)
    if (delta.creditMinutes > 0) {
      const key = `${day.dateYMD}_credito`
      const existing = existingByDateAndType.get(key)
      if (existing) {
        if (existing.minutos !== delta.creditMinutes) {
          await pb.collection('time_bank_movements').update(existing.id, {
            minutos: delta.creditMinutes,
            data_limite_compensacao: deadlineYMD,
            observacao: `Crédito apurado via espelho diário (${delta.creditMinutes} min extras)`,
          })
          updatedCount++
        }
      } else {
        await pb.collection('time_bank_movements').create({
          funcionario: userId,
          tipo: 'credito',
          minutos: delta.creditMinutes,
          data_referencia: day.dateYMD,
          data_limite_compensacao: deadlineYMD,
          status_liquidacao: 'pendente',
          origem_lancamento: 'apuracao_automatica',
          observacao: `Crédito apurado via espelho diário (${delta.creditMinutes} min extras)`,
          registrado_por: gestorId || null,
        })
        addedCount++
      }
    }

    // Se houve débito (> 0)
    if (delta.debitMinutes > 0) {
      const key = `${day.dateYMD}_debito`
      const existing = existingByDateAndType.get(key)
      if (existing) {
        if (existing.minutos !== delta.debitMinutes) {
          await pb.collection('time_bank_movements').update(existing.id, {
            minutos: delta.debitMinutes,
            observacao: `Débito apurado via espelho diário (${delta.debitMinutes} min a compensar)`,
          })
          updatedCount++
        }
      } else {
        await pb.collection('time_bank_movements').create({
          funcionario: userId,
          tipo: 'debito',
          minutos: delta.debitMinutes,
          data_referencia: day.dateYMD,
          status_liquidacao: 'pendente',
          origem_lancamento: 'apuracao_automatica',
          observacao: `Débito apurado via espelho diário (${delta.debitMinutes} min a compensar)`,
          registrado_por: gestorId || null,
        })
        addedCount++
      }
    }
  }

  // Recalcula e sincroniza saldo no cadastro do funcionário
  const allMovs = await getEmployeeTimeBankMovements(userId)
  const summary = summarizeEmployeeTimeBank(allMovs, config)
  await syncEmployeeBankBalance(userId, summary.saldoAtualMinutos)

  return { addedCount, updatedCount }
}

/**
 * =========================================================================
 * BANCO DE HORAS — CLT (Art. 59, § 5º e 6º) e Portaria MTE 671/2021
 * =========================================================================
 */

export interface TimeBankConfig {
  tipoAcordo: TipoAcordoBancoHoras
  dataAssinaturaAcordo?: string
  toleranciaMinutos: number // Art. 58 § 1º CLT: 5 a 10 min
  limiteMesesCompensacao: number // 1 mês (tácito), 6 meses (individual escrito), 12 meses (coletivo)
  maxHorasExtrasDiaMinutos: number // 120 min (2h)
}

/**
 * Determina a configuração do banco de horas para um funcionário
 */
export function getEmployeeTimeBankConfig(employee?: Partial<EmployeeModel>): TimeBankConfig {
  const tipoAcordo = employee?.tipo_acordo_banco_horas || 'individual_escrito'
  const toleranciaMinutos =
    employee?.tolerancia_minutos != null ? Number(employee.tolerancia_minutos) : 10

  let limiteMeses = 6
  if (employee?.limite_banco_horas_meses) {
    limiteMeses = Number(employee.limite_banco_horas_meses)
  } else if (tipoAcordo === 'tacito') {
    limiteMeses = 1
  } else if (tipoAcordo === 'individual_escrito') {
    limiteMeses = 6
  } else if (tipoAcordo === 'acordo_coletivo') {
    limiteMeses = 12
  }

  return {
    tipoAcordo,
    dataAssinaturaAcordo: employee?.data_assinatura_acordo,
    toleranciaMinutos,
    limiteMesesCompensacao: limiteMeses,
    maxHorasExtrasDiaMinutos: 120, // 2h CLT Art. 59
  }
}

/**
 * Calcula a data limite de compensação do saldo com base na data do movimento e meses de acordo
 */
export function calculateCompensacaoDeadline(
  dataReferenciaYMD: string,
  mesesLimite: number,
): string {
  try {
    const parts = dataReferenciaYMD.split('-').map(Number)
    const dt = new Date(parts[0], parts[1] - 1 + mesesLimite, parts[2] || 1)
    return dt.toISOString().slice(0, 10)
  } catch (_) {
    const fallback = new Date()
    fallback.setMonth(fallback.getMonth() + mesesLimite)
    return fallback.toISOString().slice(0, 10)
  }
}

export interface DayBankDelta {
  dateYMD: string
  workedMinutes: number
  expectedMinutes: number
  rawDiffMinutes: number
  creditMinutes: number
  debitMinutes: number
  withinTolerance: boolean
  motivoTolerancia?: string
}

/**
 * Calcula a apuração diária de crédito/débito aplicando tolerância CLT e regras de acordo/plantão
 */
export function calculateDayBankDelta(params: {
  workedMinutes: number
  expectedMinutes: number
  toleranciaMinutos?: number
  dateYMD: string
  isPlantaoOuFolga?: boolean // Em plantões (12x36, 4x3) ou folgas trabalhadas, horas excedentes são por acordo
  isRegimeLivre?: boolean // Regime Livre (Terceirizados) não gera débito e nem crédito artificial
}): DayBankDelta {
  const {
    workedMinutes,
    expectedMinutes,
    toleranciaMinutos = 10,
    dateYMD,
    isPlantaoOuFolga = false,
    isRegimeLivre = false,
  } = params

  if (isRegimeLivre) {
    return {
      dateYMD,
      workedMinutes,
      expectedMinutes: 0,
      rawDiffMinutes: 0,
      creditMinutes: 0,
      debitMinutes: 0,
      withinTolerance: false,
      motivoTolerancia: 'Regime Livre / Terceirizado: sem apuração de débitos no banco de horas',
    }
  }

  const rawDiff = workedMinutes - expectedMinutes

  // Art. 58 § 1º CLT: Não serão descontadas nem computadas como jornada extraordinária
  // as variações de horário no registro de ponto não excedentes de 5 minutos,
  // observado o limite máximo de 10 minutos diários.
  if (Math.abs(rawDiff) <= toleranciaMinutos || (expectedMinutes === 0 && workedMinutes === 0)) {
    return {
      dateYMD,
      workedMinutes,
      expectedMinutes,
      rawDiffMinutes: rawDiff,
      creditMinutes: 0,
      debitMinutes: 0,
      withinTolerance: Math.abs(rawDiff) > 0,
      motivoTolerancia:
        Math.abs(rawDiff) > 0
          ? `Variação de ${rawDiff} min dentro da tolerância legal (±${toleranciaMinutos} min)`
          : undefined,
    }
  }

  if (rawDiff > 0) {
    // Nas escalas de plantão 12h (12x36, 4x3) ou trabalho em folga/DSR regulados por acordo coletivo/individual,
    // a hora excedente é compensada integralmente sem o corte artificial de 2h/dia.
    // Na jornada comum de 8h diárias, aplica-se o teto legal de 120min (2h) de HE para banco por dia.
    const credit = isPlantaoOuFolga ? rawDiff : Math.min(rawDiff, 120)
    return {
      dateYMD,
      workedMinutes,
      expectedMinutes,
      rawDiffMinutes: rawDiff,
      creditMinutes: credit,
      debitMinutes: 0,
      withinTolerance: false,
    }
  } else {
    return {
      dateYMD,
      workedMinutes,
      expectedMinutes,
      rawDiffMinutes: rawDiff,
      creditMinutes: 0,
      debitMinutes: Math.abs(rawDiff),
      withinTolerance: false,
    }
  }
}

export interface BankSummaryResult {
  totalCreditoMinutos: number
  totalDebitoMinutos: number
  totalCompensadoMinutos: number
  totalPagoMinutos: number
  saldoAtualMinutos: number // positivo = crédito, negativo = débito
  saldoPositivoVencidoMinutos: number // saldo além do prazo que deve ser pago como HE
  saldoPositivoAVencerMinutos: number
  dataLimiteCompensacaoMaisAntiga?: string
  diasParaVencerMaisAntigo?: number
  statusVencimento: 'em_dia' | 'alerta_30_dias' | 'vencido' | 'sem_saldo'
  movements: TimeBankMovementModel[]
}

/**
 * Consolida o resumo completo do banco de horas do funcionário
 */
export function summarizeEmployeeTimeBank(
  movements: TimeBankMovementModel[],
  _config?: TimeBankConfig,
): BankSummaryResult {
  let totalCredito = 0
  let totalDebito = 0
  let totalCompensado = 0
  let totalPago = 0
  let saldoPositivoVencido = 0
  let saldoPositivoAVencer = 0

  const todayStr = new Date().toISOString().slice(0, 10)
  let oldestDeadline: string | undefined
  let minDaysDiff: number | undefined

  // Ordena por data
  const sorted = [...movements].sort(
    (a, b) => new Date(a.data_referencia).getTime() - new Date(b.data_referencia).getTime(),
  )

  sorted.forEach((m) => {
    const mins = Math.abs(m.minutos)
    if (m.tipo === 'credito') {
      totalCredito += mins
      const isExpired = m.data_limite_compensacao && m.data_limite_compensacao < todayStr
      if (m.status_liquidacao === 'pago') {
        totalPago += mins
      } else if (m.status_liquidacao === 'compensado') {
        totalCompensado += mins
      } else if (isExpired || m.status_liquidacao === 'a_pagar') {
        saldoPositivoVencido += mins
      } else {
        saldoPositivoAVencer += mins
        if (m.data_limite_compensacao) {
          if (!oldestDeadline || m.data_limite_compensacao < oldestDeadline) {
            oldestDeadline = m.data_limite_compensacao
          }
        }
      }
    } else if (m.tipo === 'debito') {
      totalDebito += mins
    } else if (m.tipo === 'compensacao_folga') {
      totalCompensado += mins
    } else if (m.tipo === 'pagamento_rescisao' || m.tipo === 'pagamento_expirado') {
      totalPago += mins
    } else if (m.tipo === 'ajuste_gestor') {
      if (m.minutos >= 0) totalCredito += m.minutos
      else totalDebito += Math.abs(m.minutos)
    }
  })

  // Saldo geral atual = (Créditos + Ajustes positivos) - (Débitos + Compensações de folga + Pagamentos)
  const saldoAtual = totalCredito - totalDebito - totalCompensado - totalPago

  if (oldestDeadline) {
    const msDiff = new Date(oldestDeadline).getTime() - new Date(todayStr).getTime()
    minDaysDiff = Math.ceil(msDiff / (1000 * 60 * 60 * 24))
  }

  let statusVencimento: 'em_dia' | 'alerta_30_dias' | 'vencido' | 'sem_saldo' = 'em_dia'
  if (saldoPositivoVencido > 0) {
    statusVencimento = 'vencido'
  } else if (minDaysDiff != null && minDaysDiff <= 30 && minDaysDiff >= 0 && saldoAtual > 0) {
    statusVencimento = 'alerta_30_dias'
  } else if (saldoAtual <= 0) {
    statusVencimento = 'sem_saldo'
  }

  return {
    totalCreditoMinutos: totalCredito,
    totalDebitoMinutos: totalDebito,
    totalCompensadoMinutos: totalCompensado,
    totalPagoMinutos: totalPago,
    saldoAtualMinutos: saldoAtual,
    saldoPositivoVencidoMinutos: saldoPositivoVencido,
    saldoPositivoAVencerMinutos: saldoPositivoAVencer,
    dataLimiteCompensacaoMaisAntiga: oldestDeadline,
    diasParaVencerMaisAntigo: minDaysDiff,
    statusVencimento,
    movements: sorted,
  }
}

/**
 * Busca movimentações de banco de horas de um funcionário
 */
export async function getEmployeeTimeBankMovements(
  userId: string,
): Promise<TimeBankMovementModel[]> {
  try {
    const records = await pb.collection('time_bank_movements').getFullList<TimeBankMovementModel>({
      filter: `funcionario = "${userId}"`,
      sort: '-data_referencia,-created',
      expand: 'funcionario,registrado_por',
    })
    return records
  } catch (err) {
    console.error('Erro ao buscar movimentos do banco de horas:', err)
    return []
  }
}

/**
 * Registra uma compensação de horas (folga usada contra o saldo do banco de horas)
 */
export async function registerTimeBankCompensacao(params: {
  funcionarioId: string
  dataReferencia: string
  minutos: number
  observacao: string
  gestorId: string
}): Promise<TimeBankMovementModel> {
  const { funcionarioId, dataReferencia, minutos, observacao, gestorId } = params

  // 1. Busca saldo atual do funcionário para calcular saldo_apos_minutos
  const currentMovements = await getEmployeeTimeBankMovements(funcionarioId)
  const summary = summarizeEmployeeTimeBank(currentMovements)
  const novoSaldo = summary.saldoAtualMinutos - Math.abs(minutos)

  const created = await pb.collection('time_bank_movements').create<TimeBankMovementModel>({
    funcionario: funcionarioId,
    tipo: 'compensacao_folga',
    minutos: -Math.abs(minutos),
    data_referencia: dataReferencia,
    saldo_apos_minutos: novoSaldo,
    status_liquidacao: 'compensado',
    origem_lancamento: 'manual_gestor',
    observacao: observacao.trim() || 'Compensação de jornada com folga / saída antecipada',
    registrado_por: gestorId,
  })

  // Sincroniza saldo em employees se existir registro
  await syncEmployeeBankBalance(funcionarioId, novoSaldo)

  return created
}

/**
 * Registra um ajuste manual pelo gestor no banco de horas
 */
export async function registerTimeBankAjusteGestor(params: {
  funcionarioId: string
  dataReferencia: string
  minutos: number // positivo para adicionar crédito, negativo para debitar
  observacao: string
  gestorId: string
  dataLimiteCompensacao?: string
}): Promise<TimeBankMovementModel> {
  const { funcionarioId, dataReferencia, minutos, observacao, gestorId, dataLimiteCompensacao } =
    params

  const currentMovements = await getEmployeeTimeBankMovements(funcionarioId)
  const summary = summarizeEmployeeTimeBank(currentMovements)
  const novoSaldo = summary.saldoAtualMinutos + minutos

  const created = await pb.collection('time_bank_movements').create<TimeBankMovementModel>({
    funcionario: funcionarioId,
    tipo: 'ajuste_gestor',
    minutos: minutos,
    data_referencia: dataReferencia,
    data_limite_compensacao: dataLimiteCompensacao || null,
    saldo_apos_minutos: novoSaldo,
    status_liquidacao: minutos > 0 ? 'pendente' : 'compensado',
    origem_lancamento: 'manual_gestor',
    observacao: observacao.trim(),
    registrado_por: gestorId,
  })

  await syncEmployeeBankBalance(funcionarioId, novoSaldo)

  return created
}

/**
 * Registra a liquidação/pagamento do saldo na rescisão ou saldo vencido (apenas registro no sistema)
 */
export async function registerTimeBankLiquidacao(params: {
  funcionarioId: string
  dataReferencia: string
  minutos: number
  tipo: 'pagamento_rescisao' | 'pagamento_expirado'
  observacao: string
  gestorId: string
}): Promise<TimeBankMovementModel> {
  const { funcionarioId, dataReferencia, minutos, tipo, observacao, gestorId } = params

  const currentMovements = await getEmployeeTimeBankMovements(funcionarioId)
  const summary = summarizeEmployeeTimeBank(currentMovements)
  const minsToLiquidate = Math.abs(minutos)
  const novoSaldo = summary.saldoAtualMinutos - minsToLiquidate

  const created = await pb.collection('time_bank_movements').create<TimeBankMovementModel>({
    funcionario: funcionarioId,
    tipo: tipo,
    minutos: -minsToLiquidate,
    data_referencia: dataReferencia,
    saldo_apos_minutos: novoSaldo,
    status_liquidacao: 'pago',
    origem_lancamento: tipo === 'pagamento_rescisao' ? 'rescisao' : 'manual_gestor',
    observacao:
      observacao.trim() ||
      (tipo === 'pagamento_rescisao'
        ? 'Liquidação de saldo positivo em rescisão contratual (Art. 59 § 3º CLT)'
        : 'Liquidação de saldo positivo vencido a pagar como horas extras'),
    registrado_por: gestorId,
  })

  await syncEmployeeBankBalance(funcionarioId, novoSaldo)

  return created
}

/**
 * Atualiza o campo banco_horas_saldo na tabela employees para manter consulta rápida
 */
async function syncEmployeeBankBalance(userId: string, novoSaldoMinutos: number) {
  try {
    const emps = await pb
      .collection('employees')
      .getList<EmployeeModel>(1, 1, { filter: `user = "${userId}"` })
    if (emps.items.length > 0) {
      await pb.collection('employees').update(emps.items[0].id, {
        banco_horas_saldo: Math.round((novoSaldoMinutos / 60) * 100) / 100, // em horas decimais
      })
    }
  } catch (err) {
    console.warn('Não foi possível sincronizar saldo na tabela employees:', err)
  }
}
