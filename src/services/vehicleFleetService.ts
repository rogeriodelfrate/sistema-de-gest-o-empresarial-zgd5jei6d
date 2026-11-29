import pb from '@/lib/pocketbase/client'
import {
  VehicleModel,
  VehicleUsageLogModel,
  VehicleRefuelingModel,
  VehicleUsageLogType,
  VehicleFuelType,
  VehicleAvariaTipo,
  VehicleAvariaPonto,
  VehicleAvariaPessoaEnvolvida,
  VehicleAvariaVeiculoEnvolvido,
  SinistroNaturezaTipo,
  CompanySettingsModel,
  VehicleOilChangeModel,
} from '@/types/erp'
import { sanitizeText } from '@/lib/pocketbase/payload'
import { compressImageToJpegFile, dataURLtoFile } from '@/services/serviceOrderFiles'
import { criarDespesaOperacionalAbastecimento } from '@/services/despesaOperacionalAbastecimento'
import type { RefuelingPaymentType } from '@/services/despesaOperacionalAbastecimento'
import { nivelTemPendencia } from '@/components/fleet/VehicleFluidLevelsDialog'

export interface CreateUsageLogInput {
  veiculoId: string
  usuarioId: string
  tipoRegistro: VehicleUsageLogType
  km: number
  destino?: string
  houveAvaria?: boolean
  tipoAvaria?: VehicleAvariaTipo
  tipoSinistro?: SinistroNaturezaTipo | string
  isSinistro?: boolean
  avariaPessoasEnvolvidas?: VehicleAvariaPessoaEnvolvida[]
  avariaVeiculosEnvolvidos?: VehicleAvariaVeiculoEnvolvido[]
  avariasPontos?: VehicleAvariaPonto[]
  observacoesAvarias?: string
  fotosAvariasFiles?: File[]
  fotosAvariasDataUrls?: string[]
  anexosAvarias?: Array<{
    file: File
    titulo?: string
    categoria?: any
  }>
  dataHora?: string
  latitude?: number
  longitude?: number
  localizacaoPrecisao?: number
  semGeolocalizacao?: boolean
  localizacaoTexto?: string
  destinoConhecidoTipo?: string
  destinoConhecidoId?: string
  destinoTexto?: string
  osVinculadaId?: string
  osNumero?: string
  dentroRodizio?: boolean
  destinoDentroRodizio?: boolean
  cienciaRodizio?: boolean
  rodizioPopupCiencia?: boolean
  rodizioPopupData?: string
  rodizioOrigemCiencia?: string
  rodizioCienciaData?: string
  kmManualMotivo?: string
  destinoLatitude?: number
  destinoLongitude?: number
  distanciaDestinoMetros?: number
  justificativaChegada?: string
  justificativaTexto?: string
  divergenciaDetectada?: boolean
  divergenciaTipo?: 'local' | 'km' | 'local_e_km' | string
  divergenciaKmAnterior?: number
  divergenciaKmInformado?: number
  divergenciaLocalAnterior?: string
  divergenciaLocalInformado?: string
  divergenciaDistanciaMetros?: number
  divergenciaMotivoCodigo?: string
  divergenciaMotivoOutro?: string
  divergenciaRespondidaEm?: string
}

export interface CreateRefuelingInput {
  veiculoId: string
  usuarioId: string
  km: number
  tipoCombustivel: VehicleFuelType
  valorTotal: number
  litros: number
  postoCombustivel?: string
  observacoes?: string
  fotoReciboFile?: File | null
  fotoReciboDataUrl?: string | null
  dataHora?: string
  /** Tipo de pagamento do abastecimento (v0.0.860) */
  tipoPagamento?: RefuelingPaymentType
  /** Indica se o valor é reembolsável (usado só no pagamento direto) */
  reembolsavel?: boolean
  /** v0.0.865 — níveis de fluidos verificados no abastecimento */
  nivelOleo?: 'ok' | 'necessita_completar' | 'critico'
  nivelRadiador?: 'ok' | 'necessita_completar' | 'critico'
  /** v0.0.865 — "Concluído" no pop vermelho do nível crítico */
  fluidosResolvido?: boolean
  /** v0.0.868 — Peça 2: valores dos fluidos */
  valorFluidoRadiador?: number
  valorOleoMotor?: number
  tipoPagamentoFluidos?: RefuelingPaymentType
}

export interface CreateRefuelingResult {
  refueling: VehicleRefuelingModel
  /** Id da despesa operacional criada (apenas pagamento direto) */
  despesaId?: string
  /** Id da despesa operacional dos fluidos (radiador/óleo) */
  despesaFluidosId?: string
}

export interface CreateOilChangeInput {
  veiculoId: string
  usuarioId: string
  kmTroca: number
  intervaloKm: number
  marcaOleo: string
  tipoOleo: string
  valorTotal?: number
  tipoPagamento?: RefuelingPaymentType
  reembolsavel?: boolean
  comprovanteFile?: File | null
  comprovanteDataUrl?: string | null
  dataHora?: string
  observacoes?: string
}

export interface CreateOilChangeResult {
  oilChange: VehicleOilChangeModel
  despesaId?: string
}

export interface CombinedTimelineItem {
  id: string
  source: 'usage' | 'refueling'
  data_hora: string
  veiculoId: string
  veiculoPlaca: string
  veiculoModelo: string
  veiculoTipo?: string
  usuarioId: string
  usuarioNome: string
  km: number
  // usage specific
  tipo_registro?: VehicleUsageLogType
  destino?: string
  houve_avaria?: boolean
  tipo_avaria?: VehicleAvariaTipo
  is_sinistro?: boolean
  avaria_pessoas_envolvidas?: VehicleAvariaPessoaEnvolvida[]
  avaria_veiculos_envolvidos?: VehicleAvariaVeiculoEnvolvido[]
  avarias_pontos_json?: VehicleAvariaPonto[]
  observacoes_avarias?: string
  fotos_avarias?: string[]
  conserto_realizado?: boolean
  conserto_data?: string
  conserto_descricao?: string
  conserto_custo?: number
  conserto_responsavel?: string
  latitude?: number
  longitude?: number
  localizacao_precisao?: number
  sem_geolocalizacao?: boolean
  localizacao_texto?: string
  // refueling specific
  tipo_combustivel?: VehicleFuelType
  valor_total?: number
  litros?: number
  posto_combustivel?: string
  foto_recibo?: string
  observacoes?: string
  destino_conhecido_tipo?: string
  destino_conhecido_id?: string
  destino_texto?: string
  os_vinculada?: string
  os_numero?: string
  km_rodado_segmento?: number
  custo_deslocamento?: number
  tipo_custo_deslocamento?: 'projeto' | 'operacional'
  divergencia_detectada?: boolean
  divergencia_tipo?: string
  divergencia_km_anterior?: number
  divergencia_km_informado?: number
  divergencia_local_anterior?: string
  divergencia_local_informado?: string
  divergencia_distancia_metros?: number
  divergencia_motivo_codigo?: string
  divergencia_motivo_outro?: string
  divergencia_respondida_em?: string
  distancia_destino_metros?: number
  justificativa_chegada?: string
  justificativa_texto?: string
  destino_latitude?: number
  destino_longitude?: number
  rawRecord: VehicleUsageLogModel | VehicleRefuelingModel
}

export interface VehicleConsumptionStats {
  veiculoId: string
  mediaKmL: number | null // null se não houver dados suficientes
  totalLitros: number
  totalKmRodados: number
  abastecimentosCount: number
  custoTotalCombustivel: number
  custoMedioPorLitro: number | null
  custoEstimadoPorKm: number | null // R$/km baseado em (litros * precoMedio / km) ou custoTotal / totalKm
}

export type VehicleInsuranceAlertLevel = 'sem_seguro' | 'valido' | 'vencendo_em_breve' | 'vencido'

export interface VehicleInsuranceStatus {
  hasInsurance: boolean
  seguradora?: string
  contatoSinistro?: string
  numeroApolice?: string
  validadeStr?: string
  validadeDate: Date | null
  daysRemaining: number | null
  alertLevel: VehicleInsuranceAlertLevel
  statusLabel: string
  statusMessage: string
  isAlerta30Dias: boolean
  isVencido: boolean
}

/**
 * Calcula o status de seguro do veículo com base na data local de hoje
 * (evitando discrepâncias de timezone UTC)
 */
export function getVehicleInsuranceStatus(
  vehicle: Partial<VehicleModel>,
  referenceDate: Date = new Date(),
): VehicleInsuranceStatus {
  if (!vehicle.tem_seguro) {
    return {
      hasInsurance: false,
      seguradora: vehicle.seguradora || '',
      contatoSinistro: vehicle.contato_sinistro || '',
      numeroApolice: vehicle.numero_apolice || '',
      validadeStr: vehicle.validade_apolice || '',
      validadeDate: null,
      daysRemaining: null,
      alertLevel: 'sem_seguro',
      statusLabel: 'Sem Seguro',
      statusMessage: 'Veículo não possui apólice cadastrada',
      isAlerta30Dias: false,
      isVencido: false,
    }
  }

  const rawValidade = vehicle.validade_apolice
  if (!rawValidade) {
    return {
      hasInsurance: true,
      seguradora: vehicle.seguradora || '',
      contatoSinistro: vehicle.contato_sinistro || '',
      numeroApolice: vehicle.numero_apolice || '',
      validadeStr: '',
      validadeDate: null,
      daysRemaining: null,
      alertLevel: 'valido',
      statusLabel: 'Seguro Ativo',
      statusMessage: 'Sem data de validade definida',
      isAlerta30Dias: false,
      isVencido: false,
    }
  }

  // Parse no fuso local: se vier "YYYY-MM-DD" ou "YYYY-MM-DDTHH:mm:ss..."
  const dateOnlyStr = rawValidade.split('T')[0]
  const parts = dateOnlyStr.split('-')
  let validadeDate: Date | null = null

  if (parts.length === 3) {
    const y = parseInt(parts[0], 10)
    const m = parseInt(parts[1], 10) - 1
    const d = parseInt(parts[2], 10)
    validadeDate = new Date(y, m, d, 23, 59, 59, 999) // Fim do dia da validade
  } else {
    const parsed = new Date(rawValidade)
    if (!isNaN(parsed.getTime())) {
      validadeDate = parsed
    }
  }

  if (!validadeDate || isNaN(validadeDate.getTime())) {
    return {
      hasInsurance: true,
      seguradora: vehicle.seguradora || '',
      contatoSinistro: vehicle.contato_sinistro || '',
      numeroApolice: vehicle.numero_apolice || '',
      validadeStr: rawValidade,
      validadeDate: null,
      daysRemaining: null,
      alertLevel: 'valido',
      statusLabel: 'Seguro Ativo',
      statusMessage: 'Validade não informada ou inválida',
      isAlerta30Dias: false,
      isVencido: false,
    }
  }

  // Criar cópia de referenceDate no início do dia local
  const refStartOfDay = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
    0,
    0,
    0,
    0,
  )

  const valStartOfDay = new Date(
    validadeDate.getFullYear(),
    validadeDate.getMonth(),
    validadeDate.getDate(),
    0,
    0,
    0,
    0,
  )

  const diffMs = valStartOfDay.getTime() - refStartOfDay.getTime()
  const daysRemaining = Math.round(diffMs / (1000 * 60 * 60 * 24))

  if (daysRemaining < 0) {
    const diasVencida = Math.abs(daysRemaining)
    return {
      hasInsurance: true,
      seguradora: vehicle.seguradora || '',
      contatoSinistro: vehicle.contato_sinistro || '',
      numeroApolice: vehicle.numero_apolice || '',
      validadeStr: dateOnlyStr,
      validadeDate,
      daysRemaining,
      alertLevel: 'vencido',
      statusLabel: 'Vencida',
      statusMessage: diasVencida === 1 ? 'Vencida há 1 dia' : `Vencida há ${diasVencida} dias`,
      isAlerta30Dias: false,
      isVencido: true,
    }
  }

  if (daysRemaining <= 30) {
    return {
      hasInsurance: true,
      seguradora: vehicle.seguradora || '',
      contatoSinistro: vehicle.contato_sinistro || '',
      numeroApolice: vehicle.numero_apolice || '',
      validadeStr: dateOnlyStr,
      validadeDate,
      daysRemaining,
      alertLevel: 'vencendo_em_breve',
      statusLabel: 'Vence em breve',
      statusMessage:
        daysRemaining === 0
          ? 'Vence hoje'
          : daysRemaining === 1
            ? 'Vence amanhã'
            : `Vence em ${daysRemaining} dias`,
      isAlerta30Dias: true,
      isVencido: false,
    }
  }

  return {
    hasInsurance: true,
    seguradora: vehicle.seguradora || '',
    contatoSinistro: vehicle.contato_sinistro || '',
    numeroApolice: vehicle.numero_apolice || '',
    validadeStr: dateOnlyStr,
    validadeDate,
    daysRemaining,
    alertLevel: 'valido',
    statusLabel: 'Seguro Ativo',
    statusMessage: `Válido por mais ${daysRemaining} dias`,
    isAlerta30Dias: false,
    isVencido: false,
  }
}

/**
 * Retorna os veículos cadastrados (com expansão de usuário_em_uso)
 */
import { sortByNome } from '@/lib/sortUtils'

export async function listVehicles(): Promise<VehicleModel[]> {
  const list = await pb.collection('vehicles').getFullList<VehicleModel>({
    sort: 'marca_modelo,placa',
    expand: 'usuario_em_uso',
  })
  return sortByNome(
    list,
    (v) =>
      `${(v as any)?.marca_modelo || (v as any)?.modelo || ''} ${v?.placa || ''}`.trim() || v.placa,
  )
}

/**
 * Retorna os dados de um veículo
 */
export async function getVehicleById(vehicleId: string): Promise<VehicleModel> {
  return pb.collection('vehicles').getOne<VehicleModel>(vehicleId, {
    expand: 'usuario_em_uso',
  })
}

export interface ActiveVehicleSession {
  vehicle: VehicleModel
  startedAt?: string
  initialKm?: number
  currentKm: number
  originLogId?: string
  lastLogType?: VehicleUsageLogType
  lastLogDestino?: string
  lastLogDestinoLatitude?: number
  lastLogDestinoLongitude?: number
  lastLogDestinoConhecidoId?: string
  lastLogDestinoConhecidoTipo?: string
  lastLogDestinoTexto?: string
  user: {
    id: string
    name: string
    email: string
  }
}

/**
 * Busca a sessão de trajeto ativa de um usuário específico (se houver veículo em uso por ele)
 */
export async function getUserActiveVehicleSession(
  userId: string,
): Promise<ActiveVehicleSession | null> {
  if (!userId) return null

  try {
    // 1. Tenta buscar diretamente veículo com usuario_em_uso = userId
    const vehiclesWithUser = await pb.collection('vehicles').getList<VehicleModel>(1, 1, {
      filter: `usuario_em_uso = "${userId}" && status = "Em Uso"`,
      expand: 'usuario_em_uso',
    })

    if (vehiclesWithUser.items.length > 0) {
      const v = vehiclesWithUser.items[0]
      const userName =
        v.expand?.usuario_em_uso?.name || v.expand?.usuario_em_uso?.email || 'Usuário Atual'
      const userEmail = v.expand?.usuario_em_uso?.email || ''

      // Busca o último log de uso desse veículo para identificar o estado atual da perna
      let lastLogType: VehicleUsageLogType | undefined
      let lastLogDestino: string | undefined
      let lastLogDestinoLatitude: number | undefined
      let lastLogDestinoLongitude: number | undefined
      let lastLogDestinoConhecidoId: string | undefined
      let lastLogDestinoConhecidoTipo: string | undefined
      let lastLogDestinoTexto: string | undefined
      try {
        const lastU = await pb
          .collection('vehicle_usage_logs')
          .getList<VehicleUsageLogModel>(1, 1, {
            filter: `veiculo = "${v.id}"`,
            sort: '-data_hora,-created',
          })
        if (lastU.items.length > 0) {
          const item = lastU.items[0]
          lastLogType = item.tipo_registro
          lastLogDestino = item.destino || item.destino_texto
          lastLogDestinoLatitude =
            typeof item.destino_latitude === 'number' &&
            !isNaN(item.destino_latitude) &&
            item.destino_latitude !== 0
              ? item.destino_latitude
              : undefined
          lastLogDestinoLongitude =
            typeof item.destino_longitude === 'number' &&
            !isNaN(item.destino_longitude) &&
            item.destino_longitude !== 0
              ? item.destino_longitude
              : undefined
          lastLogDestinoConhecidoId = item.destino_conhecido_id
          lastLogDestinoConhecidoTipo = item.destino_conhecido_tipo
          lastLogDestinoTexto = item.destino_texto
        }
      } catch {
        /* ignore */
      }

      return {
        vehicle: v,
        startedAt: v.uso_iniciado_em,
        initialKm: v.uso_km_inicial || v.km_atual || 0,
        currentKm: v.km_atual || 0,
        originLogId: v.uso_origem_log_id,
        lastLogType,
        lastLogDestino,
        lastLogDestinoLatitude,
        lastLogDestinoLongitude,
        lastLogDestinoConhecidoId,
        lastLogDestinoConhecidoTipo,
        lastLogDestinoTexto,
        user: {
          id: userId,
          name: userName,
          email: userEmail,
        },
      }
    }

    // 2. Fallback resiliente: verifica se há um "Início de Trajeto" desse usuário sem "Fim de Trajeto" posterior
    const recentLogs = await pb
      .collection('vehicle_usage_logs')
      .getList<VehicleUsageLogModel>(1, 1, {
        filter: `usuario = "${userId}"`,
        sort: '-data_hora,-created',
        expand: 'veiculo,usuario',
      })

    if (recentLogs.items.length > 0) {
      const lastLog = recentLogs.items[0]
      if (
        lastLog.tipo_registro === 'Início de Trajeto' ||
        lastLog.tipo_registro === 'Chegada a Destino'
      ) {
        // Encontra o veículo e verifica se ainda está 'Em Uso'
        try {
          const v = await getVehicleById(lastLog.veiculo)
          if (v && v.status === 'Em Uso' && (!v.usuario_em_uso || v.usuario_em_uso === userId)) {
            // Sincroniza o campo usuario_em_uso se estava vazio
            if (!v.usuario_em_uso) {
              pb.collection('vehicles')
                .update(v.id, {
                  usuario_em_uso: userId,
                  uso_iniciado_em: lastLog.data_hora || lastLog.created,
                  uso_km_inicial: lastLog.km,
                  uso_origem_log_id: lastLog.id,
                })
                .catch(() => {})
            }

            const userName =
              lastLog.expand?.usuario?.name || lastLog.expand?.usuario?.email || 'Usuário Atual'
            const userEmail = lastLog.expand?.usuario?.email || ''
            return {
              vehicle: v,
              startedAt: v.uso_iniciado_em || lastLog.data_hora || lastLog.created,
              initialKm: v.uso_km_inicial || lastLog.km,
              currentKm: v.km_atual || lastLog.km,
              originLogId: v.uso_origem_log_id || lastLog.id,
              lastLogType: lastLog.tipo_registro,
              lastLogDestino: lastLog.destino || lastLog.destino_texto,
              lastLogDestinoLatitude:
                typeof lastLog.destino_latitude === 'number' &&
                !isNaN(lastLog.destino_latitude) &&
                lastLog.destino_latitude !== 0
                  ? lastLog.destino_latitude
                  : undefined,
              lastLogDestinoLongitude:
                typeof lastLog.destino_longitude === 'number' &&
                !isNaN(lastLog.destino_longitude) &&
                lastLog.destino_longitude !== 0
                  ? lastLog.destino_longitude
                  : undefined,
              lastLogDestinoConhecidoId: lastLog.destino_conhecido_id,
              lastLogDestinoConhecidoTipo: lastLog.destino_conhecido_tipo,
              lastLogDestinoTexto: lastLog.destino_texto,
              user: {
                id: userId,
                name: userName,
                email: userEmail,
              },
            }
          }
        } catch {
          /* ignore */
        }
      }
    }

    return null
  } catch (err) {
    console.warn('Erro ao consultar sessão ativa de veículo do usuário:', err)
    return null
  }
}

/**
 * Verifica se um veículo específico está em uso por outro usuário
 */
export async function checkVehicleInUseByOther(
  vehicleId: string,
  currentUserId: string,
): Promise<{
  inUse: boolean
  user?: { id: string; name: string; email: string }
  startedAt?: string
} | null> {
  try {
    const v = await getVehicleById(vehicleId)
    if (!v) return null

    if (v.status === 'Em Uso' && v.usuario_em_uso && v.usuario_em_uso !== currentUserId) {
      const userName =
        v.expand?.usuario_em_uso?.name || v.expand?.usuario_em_uso?.email || 'Outro Funcionário'
      const userEmail = v.expand?.usuario_em_uso?.email || ''
      return {
        inUse: true,
        user: {
          id: v.usuario_em_uso,
          name: userName,
          email: userEmail,
        },
        startedAt: v.uso_iniciado_em,
      }
    }

    // Fallback: se o status é 'Em Uso' mas usuario_em_uso não foi gravado diretamente,
    // verifica o último log de uso desse veículo
    if (v.status === 'Em Uso' && !v.usuario_em_uso) {
      const lastUsage = await pb
        .collection('vehicle_usage_logs')
        .getList<VehicleUsageLogModel>(1, 1, {
          filter: `veiculo = "${vehicleId}"`,
          sort: '-data_hora,-created',
          expand: 'usuario',
        })
      if (lastUsage.items.length > 0) {
        const u = lastUsage.items[0]
        if (
          (u.tipo_registro === 'Início de Trajeto' || u.tipo_registro === 'Chegada a Destino') &&
          u.usuario !== currentUserId
        ) {
          const userName =
            u.expand?.usuario?.name || u.expand?.usuario?.email || 'Outro Funcionário'
          const userEmail = u.expand?.usuario?.email || ''
          return {
            inUse: true,
            user: {
              id: u.usuario,
              name: userName,
              email: userEmail,
            },
            startedAt: u.data_hora || u.created,
          }
        }
      }
    }

    return { inUse: false }
  } catch (err) {
    console.warn('Erro ao verificar se veículo está em uso por outro:', err)
    return { inUse: false }
  }
}

/**
 * Retorna o último km registrado de um veículo (seja no cadastro, nos trajetos ou nos abastecimentos).
 * REGRA ESTRITA DE ZERAGEM:
 * Se o veículo possui odometer_reset_date gravada, registros (trajetos ou abastecimentos)
 * anteriores ou iguais a essa data NÃO pertencem ao ciclo novo e NUNCA devem ser considerados.
 * Se não houver trajetos posteriores à data de zeragem, o último km é o km_atual zerado (0).
 */
export async function getLatestVehicleKm(vehicleId: string): Promise<number> {
  let vehicleRecord: VehicleModel | null = null

  try {
    vehicleRecord = await getVehicleById(vehicleId)
  } catch {
    /* ignore */
  }

  const resetDate = vehicleRecord?.odometer_reset_date
  let highestKm = vehicleRecord?.km_atual || 0

  // Se o odômetro foi zerado com data definida, filtra APENAS registros posteriores à data de zeragem.
  // Filtramos por data_hora > resetDate OU created > resetDate.
  const usageFilter = resetDate
    ? `veiculo = "${vehicleId}" && (data_hora > "${resetDate}" || created > "${resetDate}")`
    : `veiculo = "${vehicleId}"`

  try {
    const latestUsage = await pb
      .collection('vehicle_usage_logs')
      .getList<VehicleUsageLogModel>(1, 1, {
        filter: usageFilter,
        sort: '-data_hora,-created',
      })
    if (latestUsage.items.length > 0) {
      const logItem = latestUsage.items[0]
      // Verificação em memória caso o filtro do backend aceite por tolerância de fuso
      const logDate = logItem.data_hora || logItem.created
      const isAfterReset = !resetDate || new Date(logDate).getTime() > new Date(resetDate).getTime()

      if (isAfterReset) {
        const uKm = logItem.km
        if (uKm > highestKm) {
          highestKm = uKm
        }
      }
    }
  } catch {
    /* ignore */
  }

  const refuelFilter = resetDate
    ? `veiculo = "${vehicleId}" && (data_hora > "${resetDate}" || created > "${resetDate}")`
    : `veiculo = "${vehicleId}"`

  try {
    const latestRefuel = await pb
      .collection('vehicle_refuelings')
      .getList<VehicleRefuelingModel>(1, 1, {
        filter: refuelFilter,
        sort: '-data_hora,-created',
      })
    if (latestRefuel.items.length > 0) {
      const refuelItem = latestRefuel.items[0]
      const refuelDate = refuelItem.data_hora || refuelItem.created
      const isAfterReset =
        !resetDate || new Date(refuelDate).getTime() > new Date(resetDate).getTime()

      if (isAfterReset) {
        const rKm = refuelItem.km
        if (rKm > highestKm) {
          highestKm = rKm
        }
      }
    }
  } catch {
    /* ignore */
  }

  return highestKm
}

/**
 * Retorna o odômetro oficial acumulado total (km_base_odometro + km_atual / km do odômetro)
 */
export async function getVehicleOfficialOdometer(vehicleId: string): Promise<{
  kmOdometroPainel: number
  kmBaseCorte: number
  kmOficialTotal: number
}> {
  const v = await getVehicleById(vehicleId)
  const kmBase = v.km_base_odometro || 0
  const kmPainel = v.km_atual || 0
  return {
    kmOdometroPainel: kmPainel,
    kmBaseCorte: kmBase,
    kmOficialTotal: kmBase + kmPainel,
  }
}

/**
 * Cria um registro no diário de bordo (início, destino ou fim de trajeto)
 * Valida se km >= km atual do veículo e atualiza o km_atual do veículo
 */
export async function createVehicleUsageLog(
  input: CreateUsageLogInput,
): Promise<VehicleUsageLogModel> {
  if (!input.veiculoId) {
    throw new Error('Veículo é obrigatório.')
  }
  if (!input.usuarioId) {
    throw new Error('Usuário/funcionário responsável não identificado.')
  }
  if (input.km === undefined || input.km === null || isNaN(input.km)) {
    throw new Error('Quilometragem (km) é obrigatória.')
  }

  // Validação: km informado deve ser >= km anterior registrado do veículo
  const latestKm = await getLatestVehicleKm(input.veiculoId)
  // Se o veículo foi zerado (latestKm === 0), input.km >= 0 é aceito e passa como primeiro apontamento
  if (input.km < latestKm) {
    throw new Error(
      `O Km informado (${input.km} km) não pode ser menor que o último Km registrado do veículo (${latestKm} km).`,
    )
  }

  // Prepara fotos como Files (se veio dataUrl, converte com compressão JPEG)
  const filesToUpload: File[] = []
  if (input.fotosAvariasFiles && input.fotosAvariasFiles.length > 0) {
    for (const f of input.fotosAvariasFiles) {
      try {
        const compressed = await compressImageToJpegFile(f, f.name || `avaria_${Date.now()}.jpg`)
        filesToUpload.push(compressed)
      } catch {
        filesToUpload.push(f)
      }
    }
  }

  if (input.fotosAvariasDataUrls && input.fotosAvariasDataUrls.length > 0) {
    for (let i = 0; i < input.fotosAvariasDataUrls.length; i++) {
      const du = input.fotosAvariasDataUrls[i]
      if (du.startsWith('data:')) {
        try {
          const compressed = await compressImageToJpegFile(du, `avaria_${Date.now()}_${i + 1}.jpg`)
          filesToUpload.push(compressed)
        } catch {
          const directFile = dataURLtoFile(du, `avaria_${Date.now()}_${i + 1}.jpg`)
          if (directFile) filesToUpload.push(directFile)
        }
      }
    }
  }

  const dataHoraISO = input.dataHora
    ? new Date(input.dataHora).toISOString()
    : new Date().toISOString()

  // Constrói FormData para envio com arquivos reais
  const fd = new FormData()
  fd.append('veiculo', input.veiculoId)
  fd.append('usuario', input.usuarioId)
  fd.append('tipo_registro', input.tipoRegistro)
  fd.append('km', String(input.km))
  if (input.destino) {
    fd.append('destino', sanitizeText(input.destino) || '')
  }
  fd.append('houve_avaria', input.houveAvaria ? 'true' : 'false')
  if (input.tipoAvaria) {
    fd.append('tipo_avaria', input.tipoAvaria)
  }
  if (input.tipoSinistro) {
    fd.append('tipo_sinistro', input.tipoSinistro)
  }
  if (input.isSinistro !== undefined) {
    fd.append('is_sinistro', input.isSinistro ? 'true' : 'false')
  }
  if (input.avariasPontos && input.avariasPontos.length > 0) {
    fd.append('avarias_pontos_json', JSON.stringify(input.avariasPontos))
  } else if (input.houveAvaria === false) {
    fd.append('avarias_pontos_json', '[]')
  }
  if (input.avariaPessoasEnvolvidas && input.avariaPessoasEnvolvidas.length > 0) {
    fd.append('avaria_pessoas_envolvidas', JSON.stringify(input.avariaPessoasEnvolvidas))
  } else if (input.houveAvaria === false) {
    fd.append('avaria_pessoas_envolvidas', '[]')
  }
  if (input.avariaVeiculosEnvolvidos && input.avariaVeiculosEnvolvidos.length > 0) {
    fd.append('avaria_veiculos_envolvidos', JSON.stringify(input.avariaVeiculosEnvolvidos))
  } else if (input.houveAvaria === false) {
    fd.append('avaria_veiculos_envolvidos', '[]')
  }
  if (input.observacoesAvarias) {
    fd.append('observacoes_avarias', sanitizeText(input.observacoesAvarias) || '')
  }
  fd.append('data_hora', dataHoraISO)

  if (input.latitude != null && !isNaN(input.latitude)) {
    fd.append('latitude', String(input.latitude))
  }
  if (input.longitude != null && !isNaN(input.longitude)) {
    fd.append('longitude', String(input.longitude))
  }
  if (input.localizacaoPrecisao != null && !isNaN(input.localizacaoPrecisao)) {
    fd.append('localizacao_precisao', String(input.localizacaoPrecisao))
  }
  if (input.semGeolocalizacao !== undefined) {
    fd.append('sem_geolocalizacao', input.semGeolocalizacao ? 'true' : 'false')
  }
  if (input.localizacaoTexto) {
    fd.append('localizacao_texto', sanitizeText(input.localizacaoTexto) || '')
  }
  if (input.destinoConhecidoTipo) {
    fd.append('destino_conhecido_tipo', sanitizeText(input.destinoConhecidoTipo) || '')
  }
  if (input.destinoConhecidoId) {
    fd.append('destino_conhecido_id', sanitizeText(input.destinoConhecidoId) || '')
  }
  if (input.destinoTexto) {
    fd.append('destino_texto', sanitizeText(input.destinoTexto) || '')
  }
  if (input.destinoLatitude != null && !isNaN(input.destinoLatitude)) {
    fd.append('destino_latitude', String(input.destinoLatitude))
  }
  if (input.destinoLongitude != null && !isNaN(input.destinoLongitude)) {
    fd.append('destino_longitude', String(input.destinoLongitude))
  }
  if (input.distanciaDestinoMetros != null && !isNaN(input.distanciaDestinoMetros)) {
    fd.append('distancia_destino_metros', String(input.distanciaDestinoMetros))
  }
  if (input.justificativaChegada) {
    fd.append('justificativa_chegada', sanitizeText(input.justificativaChegada) || '')
  }
  if (input.justificativaTexto) {
    fd.append('justificativa_texto', sanitizeText(input.justificativaTexto) || '')
  }
  if (input.rodizioPopupCiencia !== undefined) {
    fd.append('rodizio_popup_ciencia', input.rodizioPopupCiencia ? 'true' : 'false')
  }
  if (input.rodizioPopupData) {
    fd.append('rodizio_popup_data', new Date(input.rodizioPopupData).toISOString())
  }
  if (input.osVinculadaId) {
    fd.append('os_vinculada', sanitizeText(input.osVinculadaId) || '')
  }
  if (input.osNumero) {
    fd.append('os_numero', sanitizeText(input.osNumero) || '')
  }
  if (input.dentroRodizio !== undefined) {
    fd.append('dentro_rodizio', input.dentroRodizio ? 'true' : 'false')
  }
  if (input.destinoDentroRodizio !== undefined) {
    fd.append('destino_dentro_rodizio', input.destinoDentroRodizio ? 'true' : 'false')
  }
  if (input.cienciaRodizio !== undefined) {
    fd.append('ciencia_rodizio', input.cienciaRodizio ? 'true' : 'false')
  }
  if (input.rodizioOrigemCiencia) {
    fd.append('rodizio_origem_ciencia', sanitizeText(input.rodizioOrigemCiencia) || '')
  }
  if (input.rodizioCienciaData) {
    fd.append('rodizio_ciencia_data', new Date(input.rodizioCienciaData).toISOString())
  }
  if (input.kmManualMotivo) {
    fd.append('km_manual_motivo', sanitizeText(input.kmManualMotivo) || '')
  }
  if (input.destinoLatitude !== undefined && input.destinoLatitude !== null) {
    fd.append('destino_latitude', String(input.destinoLatitude))
  }
  if (input.destinoLongitude !== undefined && input.destinoLongitude !== null) {
    fd.append('destino_longitude', String(input.destinoLongitude))
  }
  if (input.distanciaDestinoMetros !== undefined && input.distanciaDestinoMetros !== null) {
    fd.append('distancia_destino_metros', String(input.distanciaDestinoMetros))
  }
  if (input.divergenciaDetectada !== undefined) {
    fd.append('divergencia_detectada', input.divergenciaDetectada ? 'true' : 'false')
  }
  if (input.divergenciaTipo) {
    fd.append('divergencia_tipo', sanitizeText(input.divergenciaTipo) || '')
  }
  if (input.divergenciaKmAnterior !== undefined && input.divergenciaKmAnterior !== null) {
    fd.append('divergencia_km_anterior', String(input.divergenciaKmAnterior))
  }
  if (input.divergenciaKmInformado !== undefined && input.divergenciaKmInformado !== null) {
    fd.append('divergencia_km_informado', String(input.divergenciaKmInformado))
  }
  if (input.divergenciaLocalAnterior) {
    fd.append('divergencia_local_anterior', sanitizeText(input.divergenciaLocalAnterior) || '')
  }
  if (input.divergenciaLocalInformado) {
    fd.append('divergencia_local_informado', sanitizeText(input.divergenciaLocalInformado) || '')
  }
  if (input.divergenciaDistanciaMetros !== undefined && input.divergenciaDistanciaMetros !== null) {
    fd.append('divergencia_distancia_metros', String(input.divergenciaDistanciaMetros))
  }
  if (input.divergenciaMotivoCodigo) {
    fd.append('divergencia_motivo_codigo', sanitizeText(input.divergenciaMotivoCodigo) || '')
  }
  if (input.divergenciaMotivoOutro) {
    fd.append('divergencia_motivo_outro', sanitizeText(input.divergenciaMotivoOutro) || '')
  }
  if (input.divergenciaRespondidaEm) {
    fd.append('divergencia_respondida_em', new Date(input.divergenciaRespondidaEm).toISOString())
  }

  // Segmento de deslocamento:
  // REGRA DE SEGURANÇA E PROTEÇÃO CONTRA ANOMALIAS:
  // 1. Um "Início de Trajeto" é a largada/ponto inicial: NUNCA possui segmento rodado (kmSegmento = 0).
  // 2. Não calcular contra latestKm <= 0.
  // 3. Se input.km <= latestKm, kmSegmento = 0.
  // 4. Limite de plausibilidade: se a diferença for implausível (> 1000 km em uma única perna urbana),
  //    kmSegmento é zerado (0) para não multiplicar valores astronômicos nem distorcer custos.
  let kmSegmento = 0
  if (input.tipoRegistro !== 'Início de Trajeto' && latestKm > 0 && input.km > latestKm) {
    const diff = input.km - latestKm
    if (diff > 0 && diff <= 1000) {
      kmSegmento = diff
    } else {
      console.warn(
        `Segmento implausível detectado (${diff} km entre ${latestKm} e ${input.km}). km_rodado_segmento foi zerado por segurança.`,
      )
    }
  }

  // Sempre persiste km_rodado_segmento explicitamente (0 ou o valor calculado)
  fd.append('km_rodado_segmento', String(kmSegmento))

  for (const file of filesToUpload) {
    fd.append('fotos_avarias', file)
  }

  const created = await pb.collection('vehicle_usage_logs').create<VehicleUsageLogModel>(fd, {
    expand: 'veiculo,usuario,os_vinculada',
  })

  // Se foram enviados arquivos anexos adicionais (BO, orçamentos, vistorias, laudos)
  if (input.anexosAvarias && input.anexosAvarias.length > 0) {
    try {
      const { uploadMultipleFleetAvariaAnexos } =
        await import('@/services/fleetDamageAttachmentService')
      await uploadMultipleFleetAvariaAnexos(input.anexosAvarias, {
        veiculo: input.veiculoId,
        usage_log: created.id,
        vinculo_tipo: input.isSinistro ? 'sinistro_geral' : 'avaria_geral',
        usuario: input.usuarioId,
      })
    } catch (anexoErr) {
      console.warn('Erro ao salvar anexos da avaria (não-bloqueante):', anexoErr)
    }
  }

  // Se houve avaria reportada, cria notificação in-app para a gerência/painel de frota
  if (input.houveAvaria) {
    try {
      const v = await getVehicleById(input.veiculoId).catch(() => null)
      const placa = v?.placa || 'Veículo'
      await pb.collection('in_app_notifications').create({
        para_gestores: true,
        titulo: `Avaria reportada na Frota: ${placa}`,
        mensagem: `Foi registrada avaria no veículo ${placa} (${input.tipoAvaria || 'Dano identificado'}) pelo condutor. Verifique no Dashboard Operacional/Frota.`,
        tipo: 'frota_avaria',
        link_acao: '/dashboard/operacional',
        referencia_id: created.id,
        lida: false,
      })
    } catch (notifErr) {
      console.warn('Falha informativa ao criar notificação de avaria de frota:', notifErr)
    }
  }

  // Computação e lançamento de custos de deslocamento (projeto vs operacional)
  // Não bloqueia o salvamento em hipótese alguma
  try {
    await processMileageCostAllocation({
      logRecord: created,
      veiculoId: input.veiculoId,
      usuarioId: input.usuarioId,
      kmSegmento,
      osVinculadaId: input.osVinculadaId,
      osNumero: input.osNumero,
      destinoNome: input.destino || input.destinoTexto || 'Destino',
      dataHoraISO,
    })
  } catch (costErr) {
    console.warn('Falha informativa ao processar alocação de custo de deslocamento:', costErr)
  }

  // Atualiza km_atual do veículo e vincula/libera a sessão do usuário
  try {
    const updatePayload: Record<string, any> = {
      km_atual: input.km,
    }
    if (input.tipoRegistro === 'Início de Trajeto') {
      updatePayload.status = 'Em Uso'
      updatePayload.usuario_em_uso = input.usuarioId
      updatePayload.uso_iniciado_em = dataHoraISO
      updatePayload.uso_km_inicial = input.km
      updatePayload.uso_origem_log_id = created.id
    } else if (input.tipoRegistro === 'Fim de Trajeto') {
      // Liberação definitiva da sessão: veículo volta a ficar disponível
      updatePayload.status = 'Disponível'
      updatePayload.usuario_em_uso = null
      updatePayload.uso_iniciado_em = null
      updatePayload.uso_km_inicial = 0
      updatePayload.uso_origem_log_id = ''
    }
    await pb.collection('vehicles').update(input.veiculoId, updatePayload)
  } catch (updErr) {
    console.warn('Falha ao atualizar km/status/sessão do veículo (não-bloqueante):', updErr)
  }

  // v0.0.868 — Peça 2: verifica alerta de troca de óleo (faltando <= 300 km)
  try {
    await verificarAlertaTrocaOleo(input.veiculoId, input.km)
  } catch (alertErr) {
    console.warn('Falha informativa ao verificar alerta de troca de óleo:', alertErr)
  }

  return created
}

/**
 * Cria um registro de abastecimento
 * Valida km >= km anterior do veículo, faz upload da foto do recibo comprimida e atualiza km do veículo
 */
export async function createVehicleRefueling(
  input: CreateRefuelingInput,
): Promise<CreateRefuelingResult> {
  if (!input.veiculoId) {
    throw new Error('Veículo é obrigatório.')
  }
  if (!input.usuarioId) {
    throw new Error('Usuário/funcionário responsável não identificado.')
  }
  if (input.km === undefined || input.km === null || isNaN(input.km)) {
    throw new Error('Km no abastecimento é obrigatório.')
  }
  if (!input.tipoCombustivel) {
    throw new Error('Tipo de combustível é obrigatório.')
  }
  if (!input.valorTotal || input.valorTotal <= 0) {
    throw new Error('Valor total do abastecimento (R$) é obrigatório e deve ser maior que zero.')
  }
  if (!input.litros || input.litros <= 0) {
    throw new Error('Quantidade de litros abastecidos é obrigatória e deve ser maior que zero.')
  }

  // Validação: km informado deve ser >= km anterior registrado do veículo
  const latestKm = await getLatestVehicleKm(input.veiculoId)
  if (input.km < latestKm) {
    throw new Error(
      `O Km informado (${input.km} km) não pode ser menor que o último Km registrado do veículo (${latestKm} km).`,
    )
  }

  // Prepara foto do recibo
  let reciboFile: File | null = null
  if (input.fotoReciboFile) {
    try {
      reciboFile = await compressImageToJpegFile(
        input.fotoReciboFile,
        input.fotoReciboFile.name || `recibo_${Date.now()}.jpg`,
      )
    } catch {
      reciboFile = input.fotoReciboFile
    }
  } else if (input.fotoReciboDataUrl && input.fotoReciboDataUrl.startsWith('data:')) {
    try {
      reciboFile = await compressImageToJpegFile(
        input.fotoReciboDataUrl,
        `recibo_${Date.now()}.jpg`,
      )
    } catch {
      reciboFile = dataURLtoFile(input.fotoReciboDataUrl, `recibo_${Date.now()}.jpg`)
    }
  }

  const dataHoraISO = input.dataHora
    ? new Date(input.dataHora).toISOString()
    : new Date().toISOString()

  const fd = new FormData()
  fd.append('veiculo', input.veiculoId)
  fd.append('usuario', input.usuarioId)
  fd.append('km', String(input.km))
  fd.append('tipo_combustivel', input.tipoCombustivel)
  fd.append('valor_total', String(input.valorTotal))
  fd.append('litros', String(input.litros))
  fd.append('data_hora', dataHoraISO)
  // v0.0.860 — tipo de pagamento (default: cartão de abastecimento = comportamento antigo)
  fd.append('tipo_pagamento', input.tipoPagamento || 'cartao')
  // v0.0.865 — níveis de fluidos verificados (óleo do motor e líquido do radiador)
  fd.append('nivel_oleo', input.nivelOleo || 'ok')
  fd.append('nivel_radiador', input.nivelRadiador || 'ok')
  fd.append('fluidos_resolvido', String(Boolean(input.fluidosResolvido)))
  // v0.0.868 — Peça 2: valores de fluidos
  if (input.valorFluidoRadiador !== undefined && input.valorFluidoRadiador !== null) {
    fd.append('valor_fluido_radiador', String(input.valorFluidoRadiador))
  }
  if (input.valorOleoMotor !== undefined && input.valorOleoMotor !== null) {
    fd.append('valor_oleo_motor', String(input.valorOleoMotor))
  }
  if (input.tipoPagamentoFluidos) {
    fd.append('tipo_pagamento_fluidos', input.tipoPagamentoFluidos)
  }
  if (input.postoCombustivel) {
    fd.append('posto_combustivel', sanitizeText(input.postoCombustivel) || '')
  }
  if (input.observacoes) {
    fd.append('observacoes', sanitizeText(input.observacoes) || '')
  }
  if (reciboFile) {
    fd.append('foto_recibo', reciboFile)
  }

  // Regra: só 'direto' cria despesa operacional. 'cartao' e 'particular' são
  // apenas custo de deslocamento (comportamento atual mantido).
  const tipoPagamento: RefuelingPaymentType = input.tipoPagamento || 'cartao'
  const criaDespesa = tipoPagamento === 'direto'
  // despesaOrigemId: id de despesa já criada para ESTE abastecimento (re-save)
  let despesaOrigemId = ''
  if (criaDespesa && !despesaOrigemId) {
    // dedupe: busca por abastecimento já salvo anteriormente com despesa criada
    try {
      const existing = await pb
        .collection('vehicle_refuelings')
        .getList<VehicleRefuelingModel>(1, 1, {
          filter: `veiculo = "${input.veiculoId}" && km = ${input.km} && data_hora = "${dataHoraISO}" && despesa_origem != ""`,
        })
      if (existing.items.length > 0) {
        // Registro anterior já teve a despesa criada (re-save/edit): não duplicar
        despesaOrigemId = existing.items[0].despesa_origem || ''
      }
    } catch {
      // dedupe best-effort
    }
  }

  const created = await pb.collection('vehicle_refuelings').create<VehicleRefuelingModel>(fd, {
    expand: 'veiculo,usuario',
  })

  // v0.0.865 — Níveis de fluidos pendentes ("necessita completar" ou "crítico"):
  // alerta operacional no MESMO mecanismo das avarias de frota (in_app_notifications
  // tipo 'frota_avaria', para_gestores), avisando o gestor para organizar a troca
  // ou completar os fluidos. Vinculado ao veículo e ao abastecimento.
  // Não-bloqueante: falha de notificação nunca impede o abastecimento.
  if (nivelTemPendencia(input.nivelOleo) || nivelTemPendencia(input.nivelRadiador)) {
    try {
      const v = await getVehicleById(input.veiculoId).catch(() => null)
      const placa = v?.placa || 'Veículo'
      const itens: string[] = []
      if (input.nivelOleo === 'critico') itens.push('óleo do motor em nível CRÍTICO')
      else if (input.nivelOleo === 'necessita_completar')
        itens.push('óleo do motor necessitando completar')
      if (input.nivelRadiador === 'critico') itens.push('líquido do radiador em nível CRÍTICO')
      else if (input.nivelRadiador === 'necessita_completar')
        itens.push('líquido do radiador necessitando completar')
      await pb.collection('in_app_notifications').create({
        para_gestores: true,
        titulo: `Fluidos pendentes na Frota: ${placa}`,
        mensagem:
          `Abastecimento registrado pelo condutor com ${itens.join(' e ')}. ` +
          `Organize a troca ou completar dos fluidos. Verifique no Dashboard Operacional/Frota.`,
        tipo: 'frota_avaria',
        link_acao: '/dashboard/operacional',
        referencia_id: created.id,
        lida: false,
      })
    } catch (notifErr) {
      console.warn('Falha informativa ao criar notificação de fluidos pendentes:', notifErr)
    }
  }

  // Atualiza km_atual do veículo
  try {
    await pb.collection('vehicles').update(input.veiculoId, {
      km_atual: input.km,
    })
  } catch (updErr) {
    console.warn('Falha ao atualizar km do veículo após abastecimento:', updErr)
  }

  // v0.0.860 — PAGAMENTO DIRETO: cria automaticamente a DESPESA OPERACIONAL
  // (expense_entries, status 'lancada' = pendente de aprovação do gestor,
  // flag 'reembolso' indicando reembolsável). A despesa referencia o
  // abastecimento de origem (campo relation despesa_origem) e NÃO é criada em
  // duplicidade se o abastecimento for re-salvo (flag já gravada). Falha na
  // criação da despesa NUNCA bloqueia o abastecimento (comportamento não-
  // bloqueante igual ao espelho de vehicle_expenses abaixo).
  let despesaId: string | undefined
  if (criaDespesa) {
    if (despesaOrigemId) {
      // Já existe despesa para este abastecimento (re-salvamento) — não duplicar
      despesaId = despesaOrigemId
      try {
        await pb.collection('vehicle_refuelings').update(created.id, {
          despesa_origem: despesaOrigemId,
        })
      } catch (linkErr) {
        console.warn('Falha ao vincular despesa_origem no abastecimento:', linkErr)
      }
    } else {
      try {
        const v = await getVehicleById(input.veiculoId)
        despesaId = await criarDespesaOperacionalAbastecimento({
          usuarioId: input.usuarioId,
          valor: input.valorTotal,
          dataHoraISO: dataHoraISO,
          veiculoPlaca: v.placa || '-',
          postoCombustivel: input.postoCombustivel,
          observacoes: input.observacoes,
          reembolsavel: input.reembolsavel !== false,
          litros: input.litros,
          km: input.km,
          tipoCombustivel: input.tipoCombustivel,
        })
        // Vincula a despesa de origem no abastecimento (rastreabilidade/dedupe)
        try {
          await pb.collection('vehicle_refuelings').update(created.id, {
            despesa_origem: despesaId,
          })
        } catch (linkErr) {
          console.warn('Falha ao vincular despesa_origem no abastecimento:', linkErr)
        }
      } catch (despErr) {
        console.warn(
          'Não foi possível criar a despesa operacional do pagamento direto (não-bloqueante):',
          despErr,
        )
      }
    }
  }

  // v0.0.868 — Peça 2: Valores de fluidos (radiador + óleo) computados como despesa operacional
  // Mesma regra do "pagamento direto": cria despesa pendente de aprovação do gestor (status 'lancada').
  // Idempotente (não duplica ao re-salvar).
  let despesaFluidosId: string | undefined
  const totalFluidos =
    (Number(input.valorFluidoRadiador) || 0) + (Number(input.valorOleoMotor) || 0)
  if (totalFluidos > 0) {
    try {
      // Dedupe: verifica se já existe despesa_fluidos_origem gravada ou se já foi criada
      let jaCriouFluidos = false
      try {
        const existingFluidos = await pb
          .collection('vehicle_refuelings')
          .getList<VehicleRefuelingModel>(1, 1, {
            filter: `veiculo = "${input.veiculoId}" && km = ${input.km} && data_hora = "${dataHoraISO}" && despesa_fluidos_origem != ""`,
          })
        if (existingFluidos.items.length > 0) {
          despesaFluidosId = existingFluidos.items[0].despesa_fluidos_origem || ''
          jaCriouFluidos = true
        }
      } catch {
        /* best-effort */
      }

      if (!jaCriouFluidos) {
        const v = await getVehicleById(input.veiculoId)
        const partesDesc: string[] = []
        if (Number(input.valorFluidoRadiador) > 0) {
          partesDesc.push(
            `Líquido de radiador (R$ ${Number(input.valorFluidoRadiador).toFixed(2)})`,
          )
        }
        if (Number(input.valorOleoMotor) > 0) {
          partesDesc.push(`Óleo de motor (R$ ${Number(input.valorOleoMotor).toFixed(2)})`)
        }

        const dataDesp = dataHoraISO.split('T')[0]
        const dataBR = dataDesp.split('-').reverse().join('/')
        const descFluidos = `Fluidos no abastecimento — ${v.placa || '-'} — ${dataBR} — ${partesDesc.join(', ')}`

        const despFluidosRecord = await pb.collection('expense_entries').create<{ id: string }>({
          usuario: input.usuarioId,
          categoria: 'Outros',
          descricao: descFluidos,
          valor: totalFluidos,
          data_despesa: dataDesp,
          vinculo_tipo: 'operacional',
          status: 'lancada',
          reembolso: input.reembolsavel !== false,
          vinculo_outro_texto: `Abastecimento Ref ID: ${created.id} @ ${input.km} km`,
        })
        despesaFluidosId = despFluidosRecord.id

        // Vincula a despesa_fluidos_origem no registro de abastecimento
        await pb.collection('vehicle_refuelings').update(created.id, {
          despesa_fluidos_origem: despesaFluidosId,
        })
      }
    } catch (fluidErr) {
      console.warn(
        'Não foi possível criar despesa operacional dos fluidos (não-bloqueante):',
        fluidErr,
      )
    }
  }

  // Opcional integrado: também registra uma entrada em vehicle_expenses para manter relatórios financeiros alinhados
  try {
    const v = await getVehicleById(input.veiculoId)
    await pb.collection('vehicle_expenses').create({
      veiculo: input.veiculoId,
      tipo: 'Combustível',
      data: dataHoraISO.split('T')[0],
      valor: input.valorTotal,
      km_registro: input.km,
      litros: input.litros,
      descricao: `Abastecimento ${input.tipoCombustivel} (${input.litros}L) - ${v.placa}`,
      fornecedor: input.postoCombustivel || 'Posto de Combustível',
      motorista_responsavel: '',
      observacoes: input.observacoes || '',
    })

    if (totalFluidos > 0) {
      await pb.collection('vehicle_expenses').create({
        veiculo: input.veiculoId,
        tipo: 'Manutenção Preventiva',
        data: dataHoraISO.split('T')[0],
        valor: totalFluidos,
        km_registro: input.km,
        descricao: `Fluidos (radiador/óleo) - ${v.placa}`,
        fornecedor: input.postoCombustivel || 'Posto de Combustível',
        motorista_responsavel: '',
        observacoes: input.observacoes || '',
      })
    }
  } catch (expErr) {
    console.warn(
      'Não foi possível espelhar abastecimento em vehicle_expenses (não-bloqueante):',
      expErr,
    )
  }

  // v0.0.868 — Peça 2: atualiza o custo por km do veículo após nova despesa
  try {
    await recalcularCustoPorKmVeiculo(input.veiculoId)
  } catch (recalcErr) {
    console.warn(
      'Falha informativa ao recalcular custo/km do veículo após abastecimento:',
      recalcErr,
    )
  }

  return { refueling: created, despesaId, despesaFluidosId }
}

/**
 * Busca histórico combinado de uso e abastecimento ordenado por data decrescente
 */
export async function listVehicleTimeline(options?: {
  veiculoId?: string
  usuarioId?: string
}): Promise<CombinedTimelineItem[]> {
  const usageFilters: string[] = []
  const refuelFilters: string[] = []

  if (options?.veiculoId) {
    usageFilters.push(`veiculo = "${options.veiculoId}"`)
    refuelFilters.push(`veiculo = "${options.veiculoId}"`)
  }
  if (options?.usuarioId) {
    usageFilters.push(`usuario = "${options.usuarioId}"`)
    refuelFilters.push(`usuario = "${options.usuarioId}"`)
  }

  const [usageList, refuelList] = await Promise.all([
    pb.collection('vehicle_usage_logs').getFullList<VehicleUsageLogModel>({
      filter: usageFilters.length > 0 ? usageFilters.join(' && ') : undefined,
      sort: '-data_hora,-created',
      expand: 'veiculo,usuario',
    }),
    pb.collection('vehicle_refuelings').getFullList<VehicleRefuelingModel>({
      filter: refuelFilters.length > 0 ? refuelFilters.join(' && ') : undefined,
      sort: '-data_hora,-created',
      expand: 'veiculo,usuario',
    }),
  ])

  const combined: CombinedTimelineItem[] = []

  usageList.forEach((u) => {
    combined.push({
      id: u.id,
      source: 'usage',
      data_hora: u.data_hora || u.created,
      veiculoId: u.veiculo,
      veiculoPlaca: u.expand?.veiculo?.placa || '-',
      veiculoModelo: u.expand?.veiculo?.marca_modelo || '',
      veiculoTipo: u.expand?.veiculo?.tipo,
      usuarioId: u.usuario,
      usuarioNome: u.expand?.usuario?.name || u.expand?.usuario?.email || 'Funcionário',
      km: u.km,
      tipo_registro: u.tipo_registro,
      destino: u.destino,
      houve_avaria: u.houve_avaria,
      tipo_avaria: u.tipo_avaria,
      is_sinistro: u.is_sinistro,
      avaria_pessoas_envolvidas: u.avaria_pessoas_envolvidas,
      avaria_veiculos_envolvidos: u.avaria_veiculos_envolvidos,
      avarias_pontos_json: u.avarias_pontos_json,
      observacoes_avarias: u.observacoes_avarias,
      fotos_avarias: u.fotos_avarias,
      conserto_realizado: u.conserto_realizado,
      conserto_data: u.conserto_data,
      conserto_descricao: u.conserto_descricao,
      conserto_custo: u.conserto_custo,
      conserto_responsavel: u.conserto_responsavel,
      latitude: u.latitude,
      longitude: u.longitude,
      localizacao_precisao: u.localizacao_precisao,
      sem_geolocalizacao: u.sem_geolocalizacao,
      localizacao_texto: u.localizacao_texto,
      destino_conhecido_tipo: u.destino_conhecido_tipo,
      destino_conhecido_id: u.destino_conhecido_id,
      destino_texto: u.destino_texto,
      distancia_destino_metros: u.distancia_destino_metros,
      justificativa_chegada: u.justificativa_chegada,
      justificativa_texto: u.justificativa_texto,
      destino_latitude: u.destino_latitude,
      destino_longitude: u.destino_longitude,
      os_vinculada: u.os_vinculada,
      os_numero: u.os_numero,
      km_rodado_segmento: u.km_rodado_segmento,
      custo_deslocamento: u.custo_deslocamento,
      tipo_custo_deslocamento: u.tipo_custo_deslocamento,
      divergencia_detectada: u.divergencia_detectada,
      divergencia_tipo: u.divergencia_tipo,
      divergencia_km_anterior: u.divergencia_km_anterior,
      divergencia_km_informado: u.divergencia_km_informado,
      divergencia_local_anterior: u.divergencia_local_anterior,
      divergencia_local_informado: u.divergencia_local_informado,
      divergencia_distancia_metros: u.divergencia_distancia_metros,
      divergencia_motivo_codigo: u.divergencia_motivo_codigo,
      divergencia_motivo_outro: u.divergencia_motivo_outro,
      divergencia_respondida_em: u.divergencia_respondida_em,
      rawRecord: u,
    })
  })

  refuelList.forEach((r) => {
    combined.push({
      id: r.id,
      source: 'refueling',
      data_hora: r.data_hora || r.created,
      veiculoId: r.veiculo,
      veiculoPlaca: r.expand?.veiculo?.placa || '-',
      veiculoModelo: r.expand?.veiculo?.marca_modelo || '',
      veiculoTipo: r.expand?.veiculo?.tipo,
      usuarioId: r.usuario,
      usuarioNome: r.expand?.usuario?.name || r.expand?.usuario?.email || 'Funcionário',
      km: r.km,
      tipo_combustivel: r.tipo_combustivel,
      valor_total: r.valor_total,
      litros: r.litros,
      posto_combustivel: r.posto_combustivel,
      foto_recibo: r.foto_recibo,
      observacoes: r.observacoes,
      rawRecord: r,
    })
  })

  // Ordena por data_hora decrescente
  combined.sort((a, b) => new Date(b.data_hora).getTime() - new Date(a.data_hora).getTime())

  return combined
}

/**
 * Exclui registro de uso do veículo (permitido apenas para Admin/Gestor)
 */
export async function deleteVehicleUsageLog(id: string): Promise<void> {
  await pb.collection('vehicle_usage_logs').delete(id)
}

/**
 * Exclui registro de abastecimento (permitido apenas para Admin/Gestor)
 */
export async function deleteVehicleRefueling(id: string): Promise<void> {
  await pb.collection('vehicle_refuelings').delete(id)
}

/**
 * Atualiza anotações de avarias ou km em caso de correção por Gestor/Admin
 */
export async function updateVehicleUsageLog(
  id: string,
  payload: Partial<VehicleUsageLogModel>,
): Promise<VehicleUsageLogModel> {
  return pb.collection('vehicle_usage_logs').update<VehicleUsageLogModel>(id, payload)
}

/**
 * Marca uma avaria como consertada
 */
export async function markVehicleDamageRepaired(params: {
  logId: string
  data: string
  descricao: string
  custo?: number
  responsavel?: string
}): Promise<VehicleUsageLogModel> {
  return pb.collection('vehicle_usage_logs').update<VehicleUsageLogModel>(params.logId, {
    conserto_realizado: true,
    conserto_data: params.data ? new Date(params.data).toISOString() : new Date().toISOString(),
    conserto_descricao: sanitizeText(params.descricao) || '',
    conserto_custo: params.custo != null ? Number(params.custo) : 0,
    conserto_responsavel: sanitizeText(params.responsavel) || '',
  })
}

/**
 * Reabre uma avaria desmarcando o status de conserto
 */
export async function unmarkVehicleDamageRepaired(logId: string): Promise<VehicleUsageLogModel> {
  return pb.collection('vehicle_usage_logs').update<VehicleUsageLogModel>(logId, {
    conserto_realizado: false,
    conserto_data: null,
    conserto_descricao: '',
    conserto_custo: 0,
    conserto_responsavel: '',
  })
}

/**
 * Zera o odômetro de um veículo preservando o histórico de quilometragem.
 * Atualiza km_atual = 0 e km_base_odometro = corte (km atual anterior + base anterior).
 * Registra o evento de manutenção/reset na coleção vehicle_expenses ou observações.
 */
export async function resetVehicleOdometer(params: {
  veiculoId: string
  motivo: string
  usuarioNome?: string
}): Promise<VehicleModel> {
  const v = await getVehicleById(params.veiculoId)
  const kmAtualAnterior = v.km_atual || 0
  const kmBaseAnterior = v.km_base_odometro || 0
  const novoKmBase = kmBaseAnterior + kmAtualAnterior

  const dataISO = new Date().toISOString()
  const dataFormatada = new Date().toLocaleDateString('pt-BR')
  const notaReset = `[${dataFormatada}] Odômetro zerado por ${params.usuarioNome || 'Gestor'}. Km anterior: ${kmAtualAnterior.toLocaleString('pt-BR')} km (Km Base Acumulado: ${novoKmBase.toLocaleString('pt-BR')} km). Motivo: ${params.motivo}`

  const observacoesAtualizadas = v.observacoes ? `${v.observacoes}\n${notaReset}` : notaReset

  const updatedVehicle = await pb.collection('vehicles').update<VehicleModel>(params.veiculoId, {
    km_atual: 0,
    km_base_odometro: novoKmBase,
    odometer_reset_date: dataISO,
    observacoes: observacoesAtualizadas,
  })

  // Registra despesa de auditoria/histórico do reset
  try {
    await pb.collection('vehicle_expenses').create({
      veiculo: params.veiculoId,
      tipo: 'Manutenção Corretiva',
      data: dataISO.split('T')[0],
      valor: 0,
      km_registro: 0,
      descricao: `Zerar Odômetro (Corte em ${kmAtualAnterior.toLocaleString('pt-BR')} km) - Motivo: ${params.motivo}`,
      motorista_responsavel: params.usuarioNome || '',
      observacoes: notaReset,
    })
  } catch (err) {
    console.warn('Falha informativa ao registrar histórico de zeragem em vehicle_expenses:', err)
  }

  return updatedVehicle
}

/**
 * Resolve a URL exibível para fotos salvas nas coleções de frota
 */
export function resolveFleetFileUrl(
  collectionName: 'vehicle_usage_logs' | 'vehicle_refuelings',
  recordId: string,
  filename: string,
): string {
  if (!filename) return ''
  if (
    filename.startsWith('http://') ||
    filename.startsWith('https://') ||
    filename.startsWith('data:')
  ) {
    return filename
  }
  const pbBase = (import.meta.env.VITE_POCKETBASE_URL || '').replace(/\/$/, '')
  return `${pbBase}/api/files/${collectionName}/${recordId}/${filename}`
}

/**
 * Calcula a média de consumo km/l e estatísticas de abastecimento para cada veículo.
 * Critério:
 * - Para cada abastecimento consecutivo (ordenado por km crescente):
 *   deltaKm = km_atual - km_anterior
 *   consumo = deltaKm / litros_do_abastecimento_atual
 * - Veículos com menos de 2 abastecimentos válidos ou deltaKm <= 0 não têm histórico suficiente (retorna mediaKmL: null).
 */
export const DEFAULT_CUSTO_DESLOCAMENTO_KM = 1.2

/**
 * Obtém o parâmetro configurado de custo de deslocamento por km (R$/km) da frota.
 * Padrão singleton na company_settings com fallback padrão de R$ 1,20/km.
 */
export async function getCustoDeslocamentoKm(): Promise<number> {
  try {
    const list = await pb
      .collection('company_settings')
      .getList<CompanySettingsModel>(1, 1, { filter: 'singleton_key = "default"' })
    if (
      list.items.length > 0 &&
      typeof list.items[0].custo_deslocamento_km === 'number' &&
      list.items[0].custo_deslocamento_km > 0
    ) {
      return list.items[0].custo_deslocamento_km
    }
    // Fallback se não filtrar por singleton_key
    const anySettings = await pb.collection('company_settings').getList<CompanySettingsModel>(1, 1)
    if (
      anySettings.items.length > 0 &&
      typeof anySettings.items[0].custo_deslocamento_km === 'number' &&
      anySettings.items[0].custo_deslocamento_km > 0
    ) {
      return anySettings.items[0].custo_deslocamento_km
    }
  } catch (err) {
    console.warn('Erro ao carregar custo_deslocamento_km de company_settings:', err)
  }
  return DEFAULT_CUSTO_DESLOCAMENTO_KM
}

/**
 * Atualiza o parâmetro global de custo de deslocamento por km (R$/km) da frota.
 */
export async function updateCustoDeslocamentoKm(novoCusto: number): Promise<number> {
  const custoNormalizado = Math.max(0.01, Math.round(novoCusto * 100) / 100)
  try {
    const list = await pb
      .collection('company_settings')
      .getList<CompanySettingsModel>(1, 1, { filter: 'singleton_key = "default"' })
    if (list.items.length > 0) {
      await pb.collection('company_settings').update(list.items[0].id, {
        custo_deslocamento_km: custoNormalizado,
      })
    } else {
      const anySettings = await pb
        .collection('company_settings')
        .getList<CompanySettingsModel>(1, 1)
      if (anySettings.items.length > 0) {
        await pb.collection('company_settings').update(anySettings.items[0].id, {
          custo_deslocamento_km: custoNormalizado,
        })
      } else {
        await pb.collection('company_settings').create({
          singleton_key: 'default',
          nome: 'RD Engenharia',
          custo_deslocamento_km: custoNormalizado,
        })
      }
    }
  } catch (err) {
    console.error('Erro ao salvar custo_deslocamento_km:', err)
    throw err
  }
  return custoNormalizado
}

export async function calculateVehiclesConsumption(
  vehicleIds?: string[],
): Promise<Map<string, VehicleConsumptionStats>> {
  const statsMap = new Map<string, VehicleConsumptionStats>()
  const parametroCustoKm = await getCustoDeslocamentoKm()

  try {
    const filter =
      vehicleIds && vehicleIds.length > 0
        ? vehicleIds.map((id) => `veiculo = "${id}"`).join(' || ')
        : undefined

    const refuelings = await pb
      .collection('vehicle_refuelings')
      .getFullList<VehicleRefuelingModel>({
        filter,
        sort: 'veiculo,km,data_hora',
      })

    // Agrupa por veículo
    const byVehicle: Record<string, VehicleRefuelingModel[]> = {}
    refuelings.forEach((r) => {
      if (!byVehicle[r.veiculo]) byVehicle[r.veiculo] = []
      byVehicle[r.veiculo].push(r)
    })

    // Para veículos especificados ou agrupados
    const allIds = vehicleIds && vehicleIds.length > 0 ? vehicleIds : Object.keys(byVehicle)

    for (const vId of allIds) {
      const list = (byVehicle[vId] || []).filter((r) => r.litros > 0 && r.km > 0)
      // Ordena por km ascendente
      list.sort((a, b) => a.km - b.km)

      let totalLitros = 0
      let totalValor = 0
      let totalKmRodados = 0
      let kmLSum = 0
      let pairsCount = 0

      list.forEach((r) => {
        totalLitros += r.litros || 0
        totalValor += r.valor_total || 0
      })

      for (let i = 1; i < list.length; i++) {
        const prev = list[i - 1]
        const curr = list[i]
        const deltaKm = curr.km - prev.km
        if (deltaKm > 0 && curr.litros > 0) {
          totalKmRodados += deltaKm
          const kmL = deltaKm / curr.litros
          // Proteção contra outliers/erros de digitação absurdos (ex: > 45 km/l ou < 1 km/l)
          if (kmL >= 2 && kmL <= 40) {
            kmLSum += kmL
            pairsCount++
          }
        }
      }

      const mediaKmL = pairsCount > 0 ? Math.round((kmLSum / pairsCount) * 10) / 10 : null
      const custoMedioPorLitro =
        totalLitros > 0 ? Math.round((totalValor / totalLitros) * 100) / 100 : null

      // O parâmetro único configurado custo_deslocamento_km (default R$ 1,20/km) substitui
      // o cálculo derivado de abastecimentos para precificação de deslocamento
      const custoEstimadoPorKm = parametroCustoKm

      statsMap.set(vId, {
        veiculoId: vId,
        mediaKmL,
        totalLitros: Math.round(totalLitros * 10) / 10,
        totalKmRodados,
        abastecimentosCount: list.length,
        custoTotalCombustivel: totalValor,
        custoMedioPorLitro,
        custoEstimadoPorKm,
      })
    }
  } catch (err) {
    console.warn('Erro ao calcular média de consumo dos veículos:', err)
  }

  return statsMap
}

/**
 * Computa o custo de deslocamento de um segmento de trajeto e lança no projeto ou como despesa operacional:
 * - Se vinculado à OS:
 *   Procura projeto vinculado à OS (ou à sua proposta).
 *   Se encontrar projeto, lança em `project_cost_entries` com tipo 'outro_direto', categoria 'Deslocamento / Combustível'.
 *   Grava no log de uso a referência para idempotência.
 * - Se NÃO vinculado à OS:
 *   Classificado como custo operacional (registrado no log com tipo_custo_deslocamento = 'operacional' e pode espelhar em despesas operacionais).
 */
export async function processMileageCostAllocation(params: {
  logRecord: VehicleUsageLogModel
  veiculoId: string
  usuarioId: string
  kmSegmento: number
  osVinculadaId?: string
  osNumero?: string
  destinoNome: string
  dataHoraISO: string
}): Promise<{
  custoCalculado: number
  tipo: 'projeto' | 'operacional'
  entryCreatedId?: string
}> {
  const {
    logRecord,
    veiculoId,
    usuarioId,
    kmSegmento,
    osVinculadaId,
    osNumero,
    destinoNome,
    dataHoraISO,
  } = params

  // Se já tiver lançamento registrado, evita duplicidade
  if (logRecord.custo_lancamento_id) {
    return {
      custoCalculado: logRecord.custo_deslocamento || 0,
      tipo: logRecord.tipo_custo_deslocamento || 'operacional',
      entryCreatedId: logRecord.custo_lancamento_id,
    }
  }

  // 1. v0.0.868 — Peça 2: Obter custo por km real do histórico do veículo; fallback para parâmetro da empresa
  let custoPorKm = await getCustoDeslocamentoKm()
  try {
    const v = await pb.collection('vehicles').getOne<VehicleModel>(veiculoId)
    if (v.custo_por_km && Number(v.custo_por_km) > 0) {
      custoPorKm = Number(v.custo_por_km)
    }
  } catch {
    /* fallback mantido */
  }

  // Se kmSegmento for 0 (ex.: Início de Trajeto, ausência de log anterior ou anomalia), custo é sempre 0
  const valorCusto =
    kmSegmento > 0 && kmSegmento <= 1000 ? Math.round(kmSegmento * custoPorKm * 100) / 100 : 0
  const tipoCusto: 'projeto' | 'operacional' = osVinculadaId ? 'projeto' : 'operacional'

  let createdEntryId = ''

  // 2. Se for vinculado a OS, localiza o projeto correspondente
  if (osVinculadaId) {
    try {
      let targetProjectId = ''
      // (a) Busca projeto diretamente com ordem_servico = osVinculadaId
      const directProjects = await pb.collection('projects').getList(1, 1, {
        filter: `ordem_servico = "${osVinculadaId}"`,
      })
      if (directProjects.items.length > 0) {
        targetProjectId = directProjects.items[0].id
      } else {
        // (b) Busca pela proposta da OS
        const so = await pb.collection('service_orders').getOne(osVinculadaId)
        if (so.proposta_origem) {
          const propProjects = await pb.collection('projects').getList(1, 1, {
            filter: `proposta = "${so.proposta_origem}"`,
          })
          if (propProjects.items.length > 0) {
            targetProjectId = propProjects.items[0].id
          }
        }
      }

      // Se encontrou projeto, cria lançamento de custo do projeto
      if (targetProjectId) {
        // Idempotência: verifica se já existe lançamento idêntico
        const existing = await pb.collection('project_cost_entries').getList(1, 1, {
          filter: `projeto = "${targetProjectId}" && tipo = "outro_direto" && observacoes ~ "${logRecord.id}"`,
        })

        if (existing.items.length === 0) {
          const soLabel = osNumero ? `OS ${osNumero}` : `OS`
          const v = await pb
            .collection('vehicles')
            .getOne(veiculoId)
            .catch(() => null)
          const placaVeic = v?.placa || 'Veículo'

          const entry = await pb.collection('project_cost_entries').create({
            projeto: targetProjectId,
            tipo: 'outro_direto',
            descricao: `Deslocamento ${soLabel} — ${destinoNome} (${kmSegmento} km • ${placaVeic})`,
            data: dataHoraISO.split('T')[0],
            valor: valorCusto,
            categoria: 'Deslocamento / Combustível',
            registrado_por: usuarioId,
            observacoes: `Origem: Diário de Bordo Frota (Log ID: ${logRecord.id}). Trajeto até ${destinoNome}. Quilometragem do segmento: ${kmSegmento} km. Custo estimado: R$ ${custoPorKm.toFixed(2)}/km.`,
          })
          createdEntryId = entry.id
        } else {
          createdEntryId = existing.items[0].id
        }
      }
    } catch (projErr) {
      console.warn(
        'Não foi possível lançar custo de deslocamento no projeto (não-bloqueante):',
        projErr,
      )
    }
  }

  // 3. Atualiza o log com o custo calculado e id do lançamento
  try {
    await pb.collection('vehicle_usage_logs').update(logRecord.id, {
      km_rodado_segmento: kmSegmento,
      custo_deslocamento: valorCusto,
      tipo_custo_deslocamento: tipoCusto,
      custo_lancamento_id: createdEntryId || '',
      custo_km_utilizado: custoPorKm,
    })
  } catch (updErr) {
    console.warn('Erro ao atualizar custo no vehicle_usage_logs:', updErr)
  }

  return {
    custoCalculado: valorCusto,
    tipo: tipoCusto,
    entryCreatedId: createdEntryId,
  }
}

export interface FleetCostSummary {
  /** Soma de todos os gastos diretos + deslocamento operacional + deslocamento alocado em projetos */
  totalGeral: number
  /** Total de despesas diretas registradas em vehicle_expenses */
  totalGastosDiretos: number
  /** Despesas diretas do tipo Combustível */
  gastosCombustivel: number
  /** Despesas diretas de manutenção preventiva/corretiva */
  gastosManutencao: number
  /** Custo de deslocamento calculado do diário de bordo não alocado a projeto/OS */
  custoDeslocamentoOperacional: number
  /** Custo de deslocamento calculado do diário de bordo alocado a projeto ou OS */
  custoDeslocamentoProjetos: number
  /** Total de km rodados apontados nos segmentos de trajeto */
  totalKmSegmentos: number
}

export interface ExpenseLikeItem {
  veiculo?: string
  tipo?: string
  valor?: number
}

export interface TimelineLikeItem {
  source?: 'usage' | 'refueling' | string
  veiculoId?: string
  km_rodado_segmento?: number
  custo_deslocamento?: number
  tipo_custo_deslocamento?: 'projeto' | 'operacional' | string
  os_vinculada?: string
}

/**
 * Calcula métricas consolidadas de custos da frota (despesas diretas + diário de bordo).
 * Única fonte de verdade compartilhada entre a aba Frota e o Dashboard Operacional.
 * Permite filtrar por veículo opcionalmente.
 */
export function calculateFleetCostMetrics(
  expenses: ExpenseLikeItem[] = [],
  timelineLogs: TimelineLikeItem[] = [],
  filterVehicleId?: string,
): FleetCostSummary {
  const filteredExpenses = filterVehicleId
    ? expenses.filter((e) => e.veiculo === filterVehicleId)
    : expenses

  const filteredTimeline = filterVehicleId
    ? timelineLogs.filter((t) => t.veiculoId === filterVehicleId)
    : timelineLogs

  const totalGastosDiretos = filteredExpenses.reduce((acc, it) => acc + (Number(it.valor) || 0), 0)

  const gastosCombustivel = filteredExpenses
    .filter((e) => e.tipo === 'Combustível')
    .reduce((acc, it) => acc + (Number(it.valor) || 0), 0)

  const gastosManutencao = filteredExpenses
    .filter((e) => Boolean(e.tipo?.includes('Manutenção')))
    .reduce((acc, it) => acc + (Number(it.valor) || 0), 0)

  // Segmentos de uso com custo ou km apontados (filtramos qualquer valor anômalo > 1000 km por proteção defensiva)
  const logsComCusto = filteredTimeline.filter(
    (i) => i.source === 'usage' && Boolean(i.km_rodado_segmento || i.custo_deslocamento),
  )

  const custoDeslocamentoProjetos = logsComCusto
    .filter((i) => i.tipo_custo_deslocamento === 'projeto' || Boolean(i.os_vinculada))
    .reduce((acc, it) => {
      const c = Number(it.custo_deslocamento) || 0
      const km = Number(it.km_rodado_segmento) || 0
      // Ignora segmento anômalo
      if (km > 1000 || c > 5000) return acc
      return acc + c
    }, 0)

  const custoDeslocamentoOperacional = logsComCusto
    .filter((i) => i.tipo_custo_deslocamento !== 'projeto' && !i.os_vinculada)
    .reduce((acc, it) => {
      const c = Number(it.custo_deslocamento) || 0
      const km = Number(it.km_rodado_segmento) || 0
      // Ignora segmento anômalo
      if (km > 1000 || c > 5000) return acc
      return acc + c
    }, 0)

  const totalKmSegmentos = logsComCusto.reduce((acc, it) => {
    const km = Number(it.km_rodado_segmento) || 0
    if (km > 1000) return acc
    return acc + km
  }, 0)

  const round2 = (num: number) => Math.round(num * 100) / 100

  const totalGeral = round2(
    totalGastosDiretos + custoDeslocamentoOperacional + custoDeslocamentoProjetos,
  )

  return {
    totalGeral,
    totalGastosDiretos: round2(totalGastosDiretos),
    gastosCombustivel: round2(gastosCombustivel),
    gastosManutencao: round2(gastosManutencao),
    custoDeslocamentoOperacional: round2(custoDeslocamentoOperacional),
    custoDeslocamentoProjetos: round2(custoDeslocamentoProjetos),
    totalKmSegmentos,
  }
}

// -------------------------------------------------------------
// PEÇA 2: TROCA DE ÓLEO, ALERTAS E CUSTO POR KM
// -------------------------------------------------------------

/**
 * Cria um registro de troca de óleo
 * Idempotente com despesa operacional, atualiza os dados do veículo, verifica alertas e recalcula custo/km
 */
export async function createVehicleOilChange(
  input: CreateOilChangeInput,
): Promise<CreateOilChangeResult> {
  if (!input.veiculoId) {
    throw new Error('Veículo é obrigatório.')
  }
  if (!input.usuarioId) {
    throw new Error('Usuário/funcionário responsável não identificado.')
  }
  if (input.kmTroca === undefined || input.kmTroca === null || isNaN(input.kmTroca)) {
    throw new Error('Km no momento da troca é obrigatório.')
  }
  if (!input.intervaloKm || input.intervaloKm <= 0) {
    throw new Error('Intervalo em km para a próxima troca é obrigatório e deve ser maior que zero.')
  }
  if (!input.marcaOleo || !input.marcaOleo.trim()) {
    throw new Error('Marca do óleo é obrigatória.')
  }
  if (!input.tipoOleo || !input.tipoOleo.trim()) {
    throw new Error('Tipo do óleo é obrigatório.')
  }

  const proximaTrocaKm = input.kmTroca + input.intervaloKm
  const dataHoraISO = input.dataHora
    ? new Date(input.dataHora).toISOString()
    : new Date().toISOString()

  let comprovanteFile: File | null = null
  if (input.comprovanteFile) {
    try {
      comprovanteFile = await compressImageToJpegFile(
        input.comprovanteFile,
        input.comprovanteFile.name || `comprovante_oleo_${Date.now()}.jpg`,
      )
    } catch {
      comprovanteFile = input.comprovanteFile
    }
  } else if (input.comprovanteDataUrl && input.comprovanteDataUrl.startsWith('data:')) {
    try {
      comprovanteFile = await compressImageToJpegFile(
        input.comprovanteDataUrl,
        `comprovante_oleo_${Date.now()}.jpg`,
      )
    } catch {
      comprovanteFile = dataURLtoFile(
        input.comprovanteDataUrl,
        `comprovante_oleo_${Date.now()}.jpg`,
      )
    }
  }

  const fd = new FormData()
  fd.append('veiculo', input.veiculoId)
  fd.append('usuario', input.usuarioId)
  fd.append('data_hora', dataHoraISO)
  fd.append('km_troca', String(input.kmTroca))
  fd.append('intervalo_km', String(input.intervaloKm))
  fd.append('proxima_troca_km', String(proximaTrocaKm))
  fd.append('marca_oleo', sanitizeText(input.marcaOleo) || '')
  fd.append('tipo_oleo', sanitizeText(input.tipoOleo) || '')
  if (input.valorTotal !== undefined && input.valorTotal !== null) {
    fd.append('valor_total', String(input.valorTotal))
  }
  if (input.tipoPagamento) {
    fd.append('tipo_pagamento', input.tipoPagamento)
  }
  if (input.observacoes) {
    fd.append('observacoes', sanitizeText(input.observacoes) || '')
  }
  if (comprovanteFile) {
    fd.append('comprovante', comprovanteFile)
  }

  const created = await pb.collection('vehicle_oil_changes').create<VehicleOilChangeModel>(fd, {
    expand: 'veiculo,usuario',
  })

  // Despesa operacional (se houver valor > 0 e for pagamento direto ou informado)
  let despesaId: string | undefined
  const valorTotal = Number(input.valorTotal) || 0
  const tipoPag = input.tipoPagamento || 'direto'
  if (valorTotal > 0 && tipoPag === 'direto') {
    try {
      const v = await getVehicleById(input.veiculoId).catch(() => null)
      const dataDesp = dataHoraISO.split('T')[0]
      const dataBR = dataDesp.split('-').reverse().join('/')
      const descDesp = `Troca de óleo — ${v?.placa || '-'} — ${input.marcaOleo} (${input.tipoOleo}) — ${input.kmTroca} km — ${dataBR}`

      const despRecord = await pb.collection('expense_entries').create<{ id: string }>({
        usuario: input.usuarioId,
        categoria: 'Outros',
        descricao: descDesp,
        valor: valorTotal,
        data_despesa: dataDesp,
        vinculo_tipo: 'operacional',
        status: 'lancada',
        reembolso: input.reembolsavel !== false,
        vinculo_outro_texto: `Troca Óleo Ref ID: ${created.id} @ ${input.kmTroca} km`,
      })
      despesaId = despRecord.id

      await pb.collection('vehicle_oil_changes').update(created.id, {
        despesa_origem: despesaId,
      })
    } catch (dErr) {
      console.warn('Erro ao criar despesa operacional da troca de óleo (não-bloqueante):', dErr)
    }
  }

  // Registra em vehicle_expenses para relatório de manutenção
  if (valorTotal > 0) {
    try {
      const v = await getVehicleById(input.veiculoId).catch(() => null)
      await pb.collection('vehicle_expenses').create({
        veiculo: input.veiculoId,
        tipo: 'Manutenção Preventiva',
        data: dataHoraISO.split('T')[0],
        valor: valorTotal,
        km_registro: input.kmTroca,
        descricao: `Troca de óleo (${input.marcaOleo} ${input.tipoOleo}) - ${v?.placa || ''}`,
        fornecedor: 'Troca de Óleo',
        motorista_responsavel: '',
        observacoes: input.observacoes || '',
      })
    } catch (eErr) {
      console.warn('Falha ao espelhar em vehicle_expenses (não-bloqueante):', eErr)
    }
  }

  // Atualiza veículo com próxima troca de óleo e km atual se maior
  try {
    const v = await getVehicleById(input.veiculoId).catch(() => null)
    const updatePayload: Record<string, any> = {
      proxima_troca_oleo_km: proximaTrocaKm,
      ultima_troca_oleo_km: input.kmTroca,
      ultima_troca_oleo_data: dataHoraISO,
    }
    if (v && (!v.km_atual || input.kmTroca > v.km_atual)) {
      updatePayload.km_atual = input.kmTroca
    }
    await pb.collection('vehicles').update(input.veiculoId, updatePayload)
  } catch (updErr) {
    console.warn('Falha ao atualizar dados de troca de óleo no veículo:', updErr)
  }

  // Se havia notificações ativas de troca de óleo para este veículo, marca como resolvidas
  try {
    await resolverAlertasTrocaOleoVeiculo(input.veiculoId)
  } catch (rErr) {
    console.warn('Falha ao limpar alertas antigos de troca de óleo:', rErr)
  }

  // Recalcula custo por km do veículo
  try {
    await recalcularCustoPorKmVeiculo(input.veiculoId)
  } catch (recalcErr) {
    console.warn('Falha ao recalcular custo/km após troca de óleo:', recalcErr)
  }

  return { oilChange: created, despesaId }
}

/**
 * Lista trocas de óleo de um veículo ou de todos
 */
export async function listVehicleOilChanges(veiculoId?: string): Promise<VehicleOilChangeModel[]> {
  try {
    const filter = veiculoId ? `veiculo = "${veiculoId}"` : undefined
    return await pb.collection('vehicle_oil_changes').getFullList<VehicleOilChangeModel>({
      filter,
      sort: '-data_hora,-created',
      expand: 'veiculo,usuario,despesa_origem',
    })
  } catch (err) {
    console.warn('Erro ao listar trocas de óleo:', err)
    return []
  }
}

/**
 * Verifica se o veículo está a <= 300 km da próxima troca de óleo.
 * Se sim, cria notificação in_app_notifications (tipo frota_avaria/oleo) persistente.
 */
export async function verificarAlertaTrocaOleo(
  veiculoId: string,
  kmAtualReferencia?: number,
): Promise<{ alertaGerado: boolean; kmRestante?: number }> {
  try {
    const v = await pb.collection('vehicles').getOne<VehicleModel>(veiculoId)
    if (!v.proxima_troca_oleo_km || v.proxima_troca_oleo_km <= 0) {
      return { alertaGerado: false }
    }

    const kmAtual = kmAtualReferencia !== undefined ? kmAtualReferencia : v.km_atual || 0
    const kmRestante = v.proxima_troca_oleo_km - kmAtual

    // Regra: quando faltarem <= 300 km para o limite da próxima troca (ou se já ultrapassou)
    if (kmRestante <= 300) {
      const placa = v.placa || 'Veículo'
      const statusKm =
        kmRestante <= 0
          ? `Limite de troca de óleo VENCIDO há ${Math.abs(kmRestante)} km (limite: ${v.proxima_troca_oleo_km} km / atual: ${kmAtual} km)`
          : `Faltam apenas ${kmRestante} km para a próxima troca de óleo (limite: ${v.proxima_troca_oleo_km} km / atual: ${kmAtual} km)`

      // Idempotência: verifica se já existe alerta não lido/aberto para esse veículo recente
      const existing = await pb.collection('in_app_notifications').getList(1, 1, {
        filter: `tipo = "frota_avaria" && referencia_id = "${veiculoId}" && lida = false`,
      })

      if (existing.items.length === 0) {
        await pb.collection('in_app_notifications').create({
          para_gestores: true,
          titulo: `Troca de óleo necessária: ${placa}`,
          mensagem: `${placa} — ${statusKm}. Providencie a troca de óleo na oficina autorizada.`,
          tipo: 'frota_avaria',
          link_acao: '/frota',
          referencia_id: veiculoId,
          lida: false,
        })
      }
      return { alertaGerado: true, kmRestante }
    }

    return { alertaGerado: false, kmRestante }
  } catch (err) {
    console.warn('Erro ao verificar alerta de troca de óleo:', err)
    return { alertaGerado: false }
  }
}

/**
 * Marca como lidas/resolvidas as notificações de troca de óleo vinculadas ao veículo
 */
export async function resolverAlertasTrocaOleoVeiculo(veiculoId: string): Promise<void> {
  try {
    const notifs = await pb.collection('in_app_notifications').getFullList({
      filter: `tipo = "frota_avaria" && referencia_id = "${veiculoId}" && lida = false`,
    })
    for (const n of notifs) {
      await pb
        .collection('in_app_notifications')
        .update(n.id, { lida: true })
        .catch(() => {})
    }
  } catch (err) {
    console.warn('Erro ao resolver notificações de troca de óleo:', err)
  }
}

/**
 * Recalcula o custo por km do veículo com base no histórico real:
 * custo_por_km = (soma de todas as despesas do veículo: combustíveis + manutenções/fluidos/óleo) / (km total rodado)
 * Persiste custo_total_acumulado, km_total_rodado e custo_por_km na coleção vehicles.
 */
export async function recalcularCustoPorKmVeiculo(veiculoId: string): Promise<{
  custoTotal: number
  kmTotal: number
  custoPorKm: number
}> {
  try {
    const v = await pb.collection('vehicles').getOne<VehicleModel>(veiculoId)

    // 1. Soma de todas as despesas em vehicle_expenses
    const expenses = await pb.collection('vehicle_expenses').getFullList({
      filter: `veiculo = "${veiculoId}"`,
    })
    const totalDespesas = expenses.reduce((acc, it) => acc + (Number((it as any).valor) || 0), 0)

    // 2. Calcula km total rodado:
    // A partir dos logs de uso (soma dos segmentos) OU (km_atual - km_base_odometro)
    const logs = await pb.collection('vehicle_usage_logs').getFullList({
      filter: `veiculo = "${veiculoId}" && km_rodado_segmento > 0`,
    })
    const kmDosSegmentos = logs.reduce((acc, it) => {
      const seg = Number((it as any).km_rodado_segmento) || 0
      return seg <= 1000 ? acc + seg : acc
    }, 0)

    const kmOdometro =
      v.km_atual && v.km_base_odometro && v.km_atual > v.km_base_odometro
        ? v.km_atual - v.km_base_odometro
        : v.km_atual || 0

    const kmTotal = Math.max(kmDosSegmentos, kmOdometro)

    let custoPorKm = 0
    if (kmTotal > 0 && totalDespesas > 0) {
      custoPorKm = Math.round((totalDespesas / kmTotal) * 100) / 100
    }

    // Persiste no veículo
    await pb.collection('vehicles').update(veiculoId, {
      custo_total_acumulado: Math.round(totalDespesas * 100) / 100,
      km_total_rodado: kmTotal,
      custo_por_km: custoPorKm,
    })

    return {
      custoTotal: Math.round(totalDespesas * 100) / 100,
      kmTotal,
      custoPorKm,
    }
  } catch (err) {
    console.warn(`Erro ao recalcular custo por km do veículo ${veiculoId}:`, err)
    return { custoTotal: 0, kmTotal: 0, custoPorKm: 0 }
  }
}
