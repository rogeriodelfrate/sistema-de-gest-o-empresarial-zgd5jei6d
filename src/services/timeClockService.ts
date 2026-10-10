import pb from '@/lib/pocketbase/client'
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
} from '@/types/erp'

export const DIAS_SEMANA_CHAVES: (keyof EscalaSemanal)[] = [
  'domingo',
  'segunda',
  'terca',
  'quarta',
  'quinta',
  'sexta',
  'sabado',
]

export const DIAS_SEMANA_NOMES: Record<
  keyof EscalaSemanal,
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
  let totalMin = 0
  let dias = 0
  DIAS_SEMANA_CHAVES.forEach((chave) => {
    const dia = escala[chave]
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
    id: '44h_compensada',
    nome: 'Seg a Qui 8h-18h + Sex 8h-17h (44h Compensada)',
    descricao:
      'Segunda a Quinta das 8h às 18h (9h/dia) e Sexta das 8h às 17h (8h) com 1h de intervalo. Sáb/Dom folga.',
    cargaSemanal: '44h semanais',
    escala: {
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
}

/**
 * Captura a geolocalização do aparelho com timeout seguro
 */
export async function captureCurrentCoordinates(): Promise<GeoLocationResult> {
  if (typeof window === 'undefined' || !navigator.geolocation) {
    return { withoutGeo: true, error: 'Geolocalização não suportada no navegador' }
  }

  return new Promise<GeoLocationResult>((resolve) => {
    const timer = setTimeout(() => {
      resolve({ withoutGeo: true, error: 'Tempo limite esgotado ao buscar GPS' })
    }, 8000)

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        clearTimeout(timer)
        const lat = pos.coords.latitude
        const lon = pos.coords.longitude
        resolve({
          latitude: lat,
          longitude: lon,
          accuracy: pos.coords.accuracy,
          withoutGeo: false,
          addressText: `Lat: ${lat.toFixed(6)}, Lon: ${lon.toFixed(6)} (Precisão: ±${Math.round(pos.coords.accuracy)}m)`,
        })
      },
      (err) => {
        clearTimeout(timer)
        let msg = 'Permissão negada ou indisponível'
        if (err.code === err.TIMEOUT) msg = 'Tempo limite de GPS esgotado'
        if (err.code === err.POSITION_UNAVAILABLE) msg = 'Sinal de GPS indisponível'
        resolve({ withoutGeo: true, error: msg })
      },
      {
        enableHighAccuracy: true,
        timeout: 7000,
        maximumAge: 10000,
      },
    )
  })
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
export function calculateMonthMirror(params: {
  year: number
  month: number // 1-12
  entries: TimeClockEntryModel[]
  adjustments: TimeAdjustmentModel[]
  standardWorkMinutes?: number // ex: 8h48 = 528 min (legado de seg a sex)
  dailyIntervalMinutes?: number // ex: 60 min
  escalaSemanal?: EscalaSemanal | null
}): {
  days: DayMirrorRecord[]
  totalWorkedMinutes: number
  totalExpectedMinutes: number
  totalExtraMinutes: number
  totalMissingMinutes: number
  incompleteDaysCount: number
} {
  const {
    year,
    month,
    entries,
    adjustments,
    standardWorkMinutes = 528, // 8h48min padrão legado
    escalaSemanal,
  } = params

  const daysInMonth = new Date(year, month, 0).getDate()
  const days: DayMirrorRecord[] = []
  const weekDaysShort = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
  const weekDaysChaves: (keyof EscalaSemanal)[] = [
    'domingo',
    'segunda',
    'terca',
    'quarta',
    'quinta',
    'sexta',
    'sabado',
  ]

  let totalWorkedMinutes = 0
  let totalExpectedMinutes = 0
  let totalExtraMinutes = 0
  let totalMissingMinutes = 0
  let incompleteDaysCount = 0

  for (let d = 1; d <= daysInMonth; d++) {
    const curDate = new Date(year, month - 1, d)
    const dayOfWeekIdx = curDate.getDay()
    const isWeekend = dayOfWeekIdx === 0 || dayOfWeekIdx === 6
    const dateYMD = `${year}-${String(month).padStart(2, '0')}-${String(d).padStart(2, '0')}`

    // Determina a regra da escala semanal para este dia da semana (0=Dom .. 6=Sab)
    const diaChave = weekDaysChaves[dayOfWeekIdx]
    const diaEscalaConfig = escalaSemanal ? escalaSemanal[diaChave] : null

    // Folga e horários previstos
    let isFolga = false
    let previstoEntrada: string | undefined
    let previstoSaida: string | undefined
    let previstoIntervalo: number | undefined
    let expectedForThisDay = 0

    if (diaEscalaConfig) {
      if (!diaEscalaConfig.trabalha) {
        isFolga = true
        expectedForThisDay = 0
      } else {
        isFolga = false
        previstoEntrada = diaEscalaConfig.entrada
        previstoSaida = diaEscalaConfig.saida
        previstoIntervalo = diaEscalaConfig.intervaloMinutos
        expectedForThisDay = calculateDiaTrabalhadoMinutos(diaEscalaConfig)
      }
    } else {
      // Sem escala personalizada: fallback para o comportamento legado
      if (isWeekend) {
        isFolga = true
        expectedForThisDay = 0
      } else {
        isFolga = false
        expectedForThisDay = standardWorkMinutes
        previstoEntrada = '08:00'
        previstoSaida = '17:48'
        previstoIntervalo = 60
      }
    }

    // Filtra marcações do dia (pela data local)
    const dayEntries = entries
      .filter((e) => {
        const eDate = new Date(e.timestamp_servidor)
        const eYear = eDate.getFullYear()
        const eMonth = eDate.getMonth() + 1
        const eDay = eDate.getDate()
        return eYear === year && eMonth === month && eDay === d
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
      const hhmm = `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`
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

    // Cálculo dos minutos trabalhados:
    // Bloco 1: entrada até intervalo_saida (ou até saida se sem intervalo)
    // Bloco 2: intervalo_retorno até saida
    let workedMinutes = 0
    const parseHHMMToMinutes = (str: string) => {
      const [h, m] = str.split(':').map(Number)
      return (h || 0) * 60 + (m || 0)
    }

    if (entradaStr && saidaStr) {
      if (intSaidaStr && intRetornoStr) {
        const p1 = Math.max(0, parseHHMMToMinutes(intSaidaStr) - parseHHMMToMinutes(entradaStr))
        const p2 = Math.max(0, parseHHMMToMinutes(saidaStr) - parseHHMMToMinutes(intRetornoStr))
        workedMinutes = p1 + p2
      } else {
        workedMinutes = Math.max(0, parseHHMMToMinutes(saidaStr) - parseHHMMToMinutes(entradaStr))
      }
    } else if (entradaStr && intSaidaStr && !saidaStr) {
      workedMinutes = Math.max(0, parseHHMMToMinutes(intSaidaStr) - parseHHMMToMinutes(entradaStr))
    }

    // Se houve entrada mas não houve saída final em dia útil passado
    const today = new Date()
    const isPastOrToday = curDate <= today
    const isIncomplete = !!entradaStr && !saidaStr && isPastOrToday

    if (isIncomplete) {
      incompleteDaysCount++
    }

    // Jornada esperada conforme a escala do dia:
    // Se o dia não é dia de trabalho (trabalha: false ou fim de semana no legado), expected = 0.
    // Não gera falta/débito. Qualquer batida feita nesse dia vira crédito integral no banco (até 2h/120min de HE ou integral conforme Art. 59).
    let expected = 0
    if (!isFolga) {
      if (isPastOrToday && curDate.toDateString() !== today.toDateString()) {
        expected = expectedForThisDay
      } else if (curDate.toDateString() === today.toDateString() && workedMinutes > 0) {
        expected = expectedForThisDay
      }
    }

    let extra = 0
    let missing = 0
    if (workedMinutes > expected) {
      // Se era dia de folga/DSR, todo o tempo trabalhado é hora extra / crédito integral no banco
      const diff = workedMinutes - expected
      // Limite legal CLT Art. 59: máximo de 2 horas extras por dia creditadas no banco (120 minutos)
      extra = Math.min(diff, 120)
    } else if (expected > workedMinutes && isPastOrToday && !isFolga) {
      missing = expected - workedMinutes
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
    })
  }

  return {
    days,
    totalWorkedMinutes,
    totalExpectedMinutes,
    totalExtraMinutes,
    totalMissingMinutes,
    incompleteDaysCount,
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
    return list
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

    const delta = calculateDayBankDelta({
      workedMinutes: day.totalWorkedMinutes,
      expectedMinutes: day.expectedMinutes,
      toleranciaMinutos: config.toleranciaMinutos,
      dateYMD: day.dateYMD,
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
 * Calcula a apuração diária de crédito/débito aplicando tolerância CLT e limite legal de 2h/dia
 */
export function calculateDayBankDelta(params: {
  workedMinutes: number
  expectedMinutes: number
  toleranciaMinutos?: number
  dateYMD: string
}): DayBankDelta {
  const { workedMinutes, expectedMinutes, toleranciaMinutos = 10, dateYMD } = params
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
    // Limite legal de 2h extras por dia creditadas no banco (120 minutos)
    const credit = Math.min(rawDiff, 120)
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
