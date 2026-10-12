import pb from '@/lib/pocketbase/client'
import {
  VehicleModel,
  VehicleUsageLogModel,
  VehicleRefuelingModel,
  VehicleUsageLogType,
  VehicleFuelType,
} from '@/types/erp'
import { sanitizeText } from '@/lib/pocketbase/payload'
import { compressImageToJpegFile, dataURLtoFile } from '@/services/serviceOrderFiles'

export interface CreateUsageLogInput {
  veiculoId: string
  usuarioId: string
  tipoRegistro: VehicleUsageLogType
  km: number
  destino?: string
  houveAvaria?: boolean
  observacoesAvarias?: string
  fotosAvariasFiles?: File[]
  fotosAvariasDataUrls?: string[]
  dataHora?: string
  latitude?: number
  longitude?: number
  localizacaoPrecisao?: number
  semGeolocalizacao?: boolean
  localizacaoTexto?: string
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
}

export interface CombinedTimelineItem {
  id: string
  source: 'usage' | 'refueling'
  data_hora: string
  veiculoId: string
  veiculoPlaca: string
  veiculoModelo: string
  usuarioId: string
  usuarioNome: string
  km: number
  // usage specific
  tipo_registro?: VehicleUsageLogType
  destino?: string
  houve_avaria?: boolean
  observacoes_avarias?: string
  fotos_avarias?: string[]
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
  rawRecord: VehicleUsageLogModel | VehicleRefuelingModel
}

/**
 * Retorna os veículos cadastrados (com expansão de usuário_em_uso)
 */
export async function listVehicles(): Promise<VehicleModel[]> {
  return pb.collection('vehicles').getFullList<VehicleModel>({
    sort: 'placa',
    expand: 'usuario_em_uso',
  })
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
      return {
        vehicle: v,
        startedAt: v.uso_iniciado_em,
        initialKm: v.uso_km_inicial || v.km_atual || 0,
        currentKm: v.km_atual || 0,
        originLogId: v.uso_origem_log_id,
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
 * Retorna o último km registrado de um veículo (seja no cadastro, nos trajetos ou nos abastecimentos)
 */
export async function getLatestVehicleKm(vehicleId: string): Promise<number> {
  let highestKm = 0

  try {
    const v = await getVehicleById(vehicleId)
    if (v.km_atual && v.km_atual > highestKm) {
      highestKm = v.km_atual
    }
  } catch {
    /* ignore */
  }

  try {
    const latestUsage = await pb
      .collection('vehicle_usage_logs')
      .getList<VehicleUsageLogModel>(1, 1, {
        filter: `veiculo = "${vehicleId}"`,
        sort: '-km',
      })
    if (latestUsage.items.length > 0 && latestUsage.items[0].km > highestKm) {
      highestKm = latestUsage.items[0].km
    }
  } catch {
    /* ignore */
  }

  try {
    const latestRefuel = await pb
      .collection('vehicle_refuelings')
      .getList<VehicleRefuelingModel>(1, 1, {
        filter: `veiculo = "${vehicleId}"`,
        sort: '-km',
      })
    if (latestRefuel.items.length > 0 && latestRefuel.items[0].km > highestKm) {
      highestKm = latestRefuel.items[0].km
    }
  } catch {
    /* ignore */
  }

  return highestKm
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

  for (const file of filesToUpload) {
    fd.append('fotos_avarias', file)
  }

  const created = await pb.collection('vehicle_usage_logs').create<VehicleUsageLogModel>(fd, {
    expand: 'veiculo,usuario',
  })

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

  return created
}

/**
 * Cria um registro de abastecimento
 * Valida km >= km anterior do veículo, faz upload da foto do recibo comprimida e atualiza km do veículo
 */
export async function createVehicleRefueling(
  input: CreateRefuelingInput,
): Promise<VehicleRefuelingModel> {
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
  if (input.postoCombustivel) {
    fd.append('posto_combustivel', sanitizeText(input.postoCombustivel) || '')
  }
  if (input.observacoes) {
    fd.append('observacoes', sanitizeText(input.observacoes) || '')
  }
  if (reciboFile) {
    fd.append('foto_recibo', reciboFile)
  }

  const created = await pb.collection('vehicle_refuelings').create<VehicleRefuelingModel>(fd, {
    expand: 'veiculo,usuario',
  })

  // Atualiza km_atual do veículo
  try {
    await pb.collection('vehicles').update(input.veiculoId, {
      km_atual: input.km,
    })
  } catch (updErr) {
    console.warn('Falha ao atualizar km do veículo após abastecimento:', updErr)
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
  } catch (expErr) {
    console.warn(
      'Não foi possível espelhar abastecimento em vehicle_expenses (não-bloqueante):',
      expErr,
    )
  }

  return created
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
      usuarioId: u.usuario,
      usuarioNome: u.expand?.usuario?.name || u.expand?.usuario?.email || 'Funcionário',
      km: u.km,
      tipo_registro: u.tipo_registro,
      destino: u.destino,
      houve_avaria: u.houve_avaria,
      observacoes_avarias: u.observacoes_avarias,
      fotos_avarias: u.fotos_avarias,
      latitude: u.latitude,
      longitude: u.longitude,
      localizacao_precisao: u.localizacao_precisao,
      sem_geolocalizacao: u.sem_geolocalizacao,
      localizacao_texto: u.localizacao_texto,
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
