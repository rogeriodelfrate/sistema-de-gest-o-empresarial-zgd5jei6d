import pb from '@/lib/pocketbase/client'
import {
  TimeClockEntryModel,
  TimeClockType,
  TimeAdjustmentModel,
  TimeAdjustmentType,
  TimeAdjustmentStatus,
  UserModel,
} from '@/types/erp'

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
  isWeekend: boolean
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
  standardWorkMinutes?: number // ex: 8h48 = 528 min de seg a sex
  dailyIntervalMinutes?: number // ex: 60 min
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
    standardWorkMinutes = 528, // 8h48min padrão (44h semanais em 5 dias)
  } = params

  const daysInMonth = new Date(year, month, 0).getDate()
  const days: DayMirrorRecord[] = []
  const weekDaysShort = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']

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

    // Jornada esperada: de Seg a Sex considera padrão, fins de semana 0
    let expected = 0
    if (!isWeekend && isPastOrToday && curDate.toDateString() !== today.toDateString()) {
      expected = standardWorkMinutes
    } else if (!isWeekend && curDate.toDateString() === today.toDateString() && workedMinutes > 0) {
      expected = standardWorkMinutes
    }

    let extra = 0
    let missing = 0
    if (workedMinutes > expected) {
      extra = workedMinutes - expected
    } else if (expected > workedMinutes && isPastOrToday) {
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

    days.push({
      dateYMD,
      dayOfWeek: weekDaysShort[dayOfWeekIdx],
      dayOfMonth: d,
      isWeekend,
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
