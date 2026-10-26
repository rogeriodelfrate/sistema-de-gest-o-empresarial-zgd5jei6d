import pb from '@/lib/pocketbase/client'
import {
  VehicleSinistroProcedureModel,
  SinistroChecklistAcao,
  SinistroIndenizacaoItem,
  SinistroReparoVeiculoItem,
  SinistroAuditTrailEntry,
  SinistroSituacaoGeral,
  SinistroResponsabilidade,
  VehicleUsageLogModel,
  SinistroNaturezaTipo,
  VehicleAvariaVeiculoEnvolvido,
} from '@/types/erp'
import { createVehicleUsageLog, getLatestVehicleKm } from '@/services/vehicleFleetService'
import { uploadMultipleFleetAvariaAnexos } from '@/services/fleetDamageAttachmentService'

/**
 * Checklist padrão predefinido conforme solicitado pelo usuário:
 * 1. Acionar o seguro
 * 2. Registrar BO (com nº do BO e data)
 * 3. Comunicar a seguradora dentro do prazo
 * 4. Avaliação de danos pelo perito
 * 5. Orçamento de reparos
 * 6. Avisar os envolvidos / terceiros
 * 7. Providências administrativas internas
 */
export function getDefaultSinistroChecklist(prazoPadraoDias = 5): SinistroChecklistAcao[] {
  const formatPrazo = (offsetDias: number) => {
    const d = new Date()
    d.setDate(d.getDate() + offsetDias)
    return d.toISOString().split('T')[0]
  }

  return [
    {
      id: 'chk_seguro',
      descricao: 'Acionar o seguro do veículo da frota',
      responsavel: 'Gestão de Frota',
      prazo: formatPrazo(1),
      status: 'Pendente',
      obrigatoria: true,
      observacoes: 'Verificar franquia e cobertura contratada.',
    },
    {
      id: 'chk_bo',
      descricao: 'Registrar Boletim de Ocorrência (BO) com dados e envolvidos',
      responsavel: 'Motorista / Gestão',
      prazo: formatPrazo(2),
      status: 'Pendente',
      obrigatoria: true,
      observacoes: 'Indicar número do BO e data de lavratura.',
    },
    {
      id: 'chk_comunicar_seguradora',
      descricao: 'Comunicar a seguradora dentro do prazo legal',
      responsavel: 'Gestão de Frota',
      prazo: formatPrazo(2),
      status: 'Pendente',
      obrigatoria: true,
      observacoes: 'Enviar relato, fotos das avarias e BO digitalizado.',
    },
    {
      id: 'chk_pericia',
      descricao: 'Agendamento e realização de avaliação de danos pelo perito',
      responsavel: 'Perito / Seguradora',
      prazo: formatPrazo(prazoPadraoDias),
      status: 'Pendente',
      obrigatoria: false,
      observacoes: 'Acompanhar vistoria física ou digital.',
    },
    {
      id: 'chk_orcamento',
      descricao: 'Levantamento de orçamento de reparos (peças e funilaria)',
      responsavel: 'Oficina Credenciada',
      prazo: formatPrazo(prazoPadraoDias + 2),
      status: 'Pendente',
      obrigatoria: false,
      observacoes: 'Cotar pelo menos 2 a 3 oficinas ou rede referenciada.',
    },
    {
      id: 'chk_avisar_terceiros',
      descricao: 'Avisar os envolvidos / terceiros e alinhar encaminhamentos',
      responsavel: 'Gestão de Frota',
      prazo: formatPrazo(3),
      status: 'Pendente',
      obrigatoria: false,
      observacoes: 'Manter registro de contato telefônico e documentos colhidos.',
    },
    {
      id: 'chk_providencias_adm',
      descricao:
        'Providências administrativas internas (alocação de reserva / advertência / apuração)',
      responsavel: 'Coordenação / RH',
      prazo: formatPrazo(prazoPadraoDias + 5),
      status: 'Pendente',
      obrigatoria: false,
      observacoes: 'Verificar necessidade de carro reserva ou apuração de conduta.',
    },
  ]
}

/**
 * Cria ou busca a ficha de procedimentos do sinistro para um log de uso
 */
export async function getOrCreateSinistroProcedure(
  log: VehicleUsageLogModel,
  currentUser?: { id: string; name?: string },
): Promise<VehicleSinistroProcedureModel> {
  try {
    const existing = await pb
      .collection('vehicle_sinistro_procedures')
      .getFirstListItem<VehicleSinistroProcedureModel>(`usage_log = "${log.id}"`, {
        expand: 'veiculo,usage_log,finalizado_por',
      })
    return existing
  } catch (err: any) {
    // Se não existir (status 404), inicializa ficha padrão
    const veiculoId = typeof log.veiculo === 'string' ? log.veiculo : (log.veiculo as any)?.id || ''
    const initialReparos: SinistroReparoVeiculoItem[] = []

    // Inicializa reparo do veículo da empresa
    const placaVeic = log.expand?.veiculo?.placa || ''
    const modeloVeic =
      log.expand?.veiculo?.marca_modelo ||
      (log.expand?.veiculo as any)?.modelo ||
      'Veículo da Empresa'
    initialReparos.push({
      id: `rep_empresa_${Date.now()}`,
      tipo_veiculo: 'empresa',
      identificacao: placaVeic ? `${placaVeic} - ${modeloVeic}` : modeloVeic,
      descricao_reparo: log.observacoes_avarias || 'Reparo de avarias decorrentes do sinistro',
      status: log.conserto_realizado ? 'concluido' : 'aguardando_orcamento',
      valor_final: log.conserto_custo || undefined,
      oficina: log.conserto_responsavel || undefined,
    })

    // Adiciona reparos para veículos de terceiros envolvidos se informados
    if (Array.isArray(log.avaria_veiculos_envolvidos)) {
      log.avaria_veiculos_envolvidos.forEach((v, idx) => {
        initialReparos.push({
          id: `rep_terceiro_${Date.now()}_${idx}`,
          tipo_veiculo: 'terceiro',
          identificacao: v.placa
            ? `${v.placa} - ${v.modelo || 'Veículo Terceiro'}`
            : v.modelo || `Terceiro #${idx + 1}`,
          descricao_reparo: 'Reparo em veículo de terceiro envolvido',
          status: 'aguardando_orcamento',
        })
      })
    }

    const agora = new Date().toISOString()
    const trilhaInicial: SinistroAuditTrailEntry[] = [
      {
        id: `aud_${Date.now()}`,
        data_hora: agora,
        usuario_id: currentUser?.id || 'sistema',
        usuario_nome: currentUser?.name || 'Sistema / Gestão',
        acao: 'Abertura da Ficha de Procedimentos',
        detalhes:
          'Ficha de procedimentos inicializada a partir do registro de sinistro do veículo.',
      },
    ]

    const payload = {
      usage_log: log.id,
      veiculo: veiculoId || undefined,
      situacao_geral: 'Aberta' as SinistroSituacaoGeral,
      responsabilidade: 'Sem culpado determinado' as SinistroResponsabilidade,
      responsabilidade_detalhe: '',
      numero_bo: '',
      data_bo: null,
      seguradora_acionada: false,
      seguradora_nome: log.expand?.veiculo?.seguradora || '',
      numero_sinistro_seguradora: '',
      data_acionamento_seguro: null,
      acoes_checklist_json: getDefaultSinistroChecklist(),
      indenizacoes_json: [] as SinistroIndenizacaoItem[],
      reparos_veiculos_json: initialReparos,
      observacoes_gestao: '',
      finalizado_por: null,
      finalizado_por_nome: '',
      data_finalizacao: null,
      trilha_auditoria_json: trilhaInicial,
    }

    const created = await pb
      .collection('vehicle_sinistro_procedures')
      .create<VehicleSinistroProcedureModel>(payload, {
        expand: 'veiculo,usage_log,finalizado_por',
      })
    return created
  }
}

/**
 * Atualizar ficha de procedimentos com registro auditável na trilha
 */
export async function updateSinistroProcedure(
  procedureId: string,
  data: Partial<VehicleSinistroProcedureModel>,
  auditInfo: {
    usuarioId: string
    usuarioNome: string
    acao: string
    detalhes?: string
  },
): Promise<VehicleSinistroProcedureModel> {
  // 1. Obter registro atual para compor trilha
  const current = await pb
    .collection('vehicle_sinistro_procedures')
    .getOne<VehicleSinistroProcedureModel>(procedureId)

  const trilhaAtual: SinistroAuditTrailEntry[] = Array.isArray(current.trilha_auditoria_json)
    ? [...current.trilha_auditoria_json]
    : []

  const novaEntradaTrilha: SinistroAuditTrailEntry = {
    id: `aud_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    data_hora: new Date().toISOString(),
    usuario_id: auditInfo.usuarioId,
    usuario_nome: auditInfo.usuarioNome,
    acao: auditInfo.acao,
    detalhes: auditInfo.detalhes || '',
  }

  trilhaAtual.unshift(novaEntradaTrilha)

  // 2. Monta payload limpo
  const payload: any = {
    ...data,
    trilha_auditoria_json: trilhaAtual,
  }

  // Se a situação mudou para Finalizada e ainda não tinha data/finalizador:
  if (data.situacao_geral === 'Finalizada') {
    if (!data.data_finalizacao && !current.data_finalizacao) {
      payload.data_finalizacao = new Date().toISOString().split('T')[0]
    }
    if (!data.finalizado_por) {
      payload.finalizado_por = auditInfo.usuarioId
      payload.finalizado_por_nome = auditInfo.usuarioNome
    }
  } else if (data.situacao_geral) {
    // Reabertura ou alteração para outro status que não Finalizada
    payload.data_finalizacao = null
    payload.finalizado_por = null
    payload.finalizado_por_nome = ''
  }

  const updated = await pb
    .collection('vehicle_sinistro_procedures')
    .update<VehicleSinistroProcedureModel>(procedureId, payload, {
      expand: 'veiculo,usage_log,finalizado_por',
    })

  return updated
}

/**
 * Lista todas as fichas de procedimentos registradas
 */
export async function listSinistroProcedures(): Promise<VehicleSinistroProcedureModel[]> {
  try {
    return await pb
      .collection('vehicle_sinistro_procedures')
      .getFullList<VehicleSinistroProcedureModel>({
        sort: '-created',
        expand: 'veiculo,usage_log,finalizado_por',
      })
  } catch (err) {
    console.warn('Erro ao listar vehicle_sinistro_procedures:', err)
    return []
  }
}

/**
 * Exclui uma ficha de procedimentos de sinistro e opcionalmente o log de sinistro
 */
export async function deleteSinistroProcedure(procedureId: string): Promise<boolean> {
  try {
    await pb.collection('vehicle_sinistro_procedures').delete(procedureId)
    return true
  } catch (err) {
    console.error('Erro ao excluir sinistro procedure:', err)
    throw err
  }
}

export interface RegisterSinistroInput {
  veiculoId: string
  usuarioId: string
  usuarioNome?: string
  dataHora: string
  tipoSinistro: SinistroNaturezaTipo | string
  descricao: string
  km?: number
  localTexto?: string
  latitude?: number
  longitude?: number
  localizacaoPrecisao?: number
  envolveTerceiros: boolean
  terceiroNome?: string
  terceiroVeiculo?: string
  terceiroPlaca?: string
  terceiroContato?: string
  boRegistrado: boolean
  boNumero?: string
  anexos?: Array<{
    file: File
    titulo?: string
    categoria?: any
  }>
}

/**
 * Registra um sinistro diretamente (via aba Avarias & Sinistros ou Mobile Hub),
 * criando o vehicle_usage_log correspondente marcado com is_sinistro=true,
 * criando a ficha de procedimentos inicial em vehicle_sinistro_procedures
 * e persistindo todos os anexos vinculados em fleet_avaria_anexos.
 */
export async function registerSinistroDirect(
  input: RegisterSinistroInput,
): Promise<{ usageLog: VehicleUsageLogModel; procedure: VehicleSinistroProcedureModel }> {
  if (!input.veiculoId) {
    throw new Error('Veículo é obrigatório.')
  }
  if (!input.usuarioId) {
    throw new Error('Condutor/usuário é obrigatório.')
  }
  if (!input.descricao || input.descricao.trim().length === 0) {
    throw new Error('Descrição do ocorrido é obrigatória.')
  }

  // Se o km não foi informado ou for menor que o atual, usa o último km registrado
  let kmFinal = Number(input.km)
  const currentKm = await getLatestVehicleKm(input.veiculoId)
  if (isNaN(kmFinal) || kmFinal < currentKm) {
    kmFinal = currentKm
  }

  // Terceiros envolvidos estruturado
  const veiculosEnvolvidos: VehicleAvariaVeiculoEnvolvido[] = []
  if (
    input.envolveTerceiros &&
    (input.terceiroNome || input.terceiroPlaca || input.terceiroVeiculo)
  ) {
    veiculosEnvolvidos.push({
      id: `terc_${Date.now()}`,
      proprietario_nome: input.terceiroNome || 'Terceiro não identificado',
      proprietario_contato: input.terceiroContato || '',
      placa: input.terceiroPlaca || '',
      marca_modelo: input.terceiroVeiculo || '',
      seguradora: '',
      numero_apolice: '',
    })
  }

  // 1. Cria vehicle_usage_log
  const usageLog = await createVehicleUsageLog({
    veiculoId: input.veiculoId,
    usuarioId: input.usuarioId,
    tipoRegistro: 'Chegada a Destino',
    km: kmFinal,
    destino: input.localTexto || 'Local do sinistro',
    houveAvaria: true,
    tipoAvaria: 'sinistro',
    tipoSinistro: input.tipoSinistro,
    isSinistro: true,
    observacoesAvarias: input.descricao,
    avariaVeiculosEnvolvidos: veiculosEnvolvidos,
    dataHora: input.dataHora,
    latitude: input.latitude,
    longitude: input.longitude,
    localizacaoPrecisao: input.localizacaoPrecisao,
    localizacaoTexto: input.localTexto,
  })

  // 2. Obtém/cria a ficha de procedimentos em vehicle_sinistro_procedures
  const procedure = await getOrCreateSinistroProcedure(usageLog.id, {
    veiculoId: input.veiculoId,
    usuarioId: input.usuarioId,
    usuarioNome: input.usuarioNome || 'Usuário',
  })

  // 3. Atualiza a ficha de procedimentos com dados do BO e tipo de sinistro
  const updateData: Partial<VehicleSinistroProcedureModel> = {
    tipo_sinistro: input.tipoSinistro as SinistroNaturezaTipo,
    situacao_geral: 'Aberta',
  }
  if (input.boRegistrado && input.boNumero) {
    updateData.bo_registrado = true
    updateData.numero_bo = input.boNumero.trim()
  }

  const updatedProcedure = await updateSinistroProcedure(procedure.id, updateData, {
    usuarioId: input.usuarioId,
    usuarioNome: input.usuarioNome || 'Usuário',
    acao: 'Registro de Sinistro',
    detalhes: `Sinistro registrado (${input.tipoSinistro}). BO: ${input.boNumero || 'Não informado'}`,
  })

  // 4. Salva anexos se houver
  if (input.anexos && input.anexos.length > 0) {
    try {
      await uploadMultipleFleetAvariaAnexos(input.anexos, {
        veiculo: input.veiculoId,
        usage_log: usageLog.id,
        vinculo_tipo: 'sinistro_geral',
        usuario: input.usuarioId,
      })
    } catch (anexoErr) {
      console.warn('Erro ao salvar anexos do sinistro direto:', anexoErr)
    }
  }

  return { usageLog, procedure: updatedProcedure }
}
