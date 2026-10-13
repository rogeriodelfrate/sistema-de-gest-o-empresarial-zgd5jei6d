import pb from '@/lib/pocketbase/client'
import {
  ServiceQuoteRequestModel,
  ServiceQuoteHistoricoItem,
  ServiceQuoteNegotiationStatus,
  getNextSequence,
  InAppNotificationModel,
  EmployeeModel,
} from '@/types/erp'

export type {
  ServiceQuoteRequestModel,
  ServiceQuoteHistoricoItem,
  ServiceQuoteNegotiationStatus,
  InAppNotificationModel,
}

export interface CreateServiceQuoteInput {
  descricao_escopo: string
  quantidade_equipamentos: number
  valor_proposto: number
  tecnico_contratado_id: string
  solicitado_por_user_id: string
  solicitado_por_nome: string
  observacoes?: string
}

export interface RespondServiceQuoteInput {
  quoteId: string
  acao: 'aceitar' | 'recusar' | 'negociar'
  autor_tipo: 'gestor' | 'tecnico'
  autor_id: string
  autor_nome: string
  novo_valor?: number
  mensagem?: string
}

/**
 * Cria uma nova solicitação de orçamento de serviço direcionada ao técnico contratado
 */
export async function createServiceQuoteRequest(
  input: CreateServiceQuoteInput,
): Promise<ServiceQuoteRequestModel> {
  const numero = await getNextSequence('service_quote_requests', 'ORC-TEC')

  // Buscar dados do funcionário contratado para mapear se ele já tem user vinculado
  let tecnicoUserId: string | undefined
  let funcionarioNome = 'Técnico Contratado'
  try {
    const emp = await pb.collection('employees').getOne<EmployeeModel>(input.tecnico_contratado_id)
    if (emp) {
      funcionarioNome = emp.nome || funcionarioNome
      if (emp.user) {
        tecnicoUserId = emp.user
      } else if (emp.email) {
        // Tentar resolver user pelo email
        const userMatch = await pb
          .collection('users')
          .getFirstListItem(`email = "${emp.email}"`)
          .catch(() => null)
        if (userMatch) tecnicoUserId = userMatch.id
      }
    }
  } catch (e) {
    console.warn('[serviceQuoteService] Não foi possível carregar employee para vincular user:', e)
  }

  const historicoInicial: ServiceQuoteHistoricoItem[] = [
    {
      rodada: 1,
      acao: 'criacao',
      autor_tipo: 'gestor',
      autor_nome: input.solicitado_por_nome || 'Gestão',
      autor_id: input.solicitado_por_user_id,
      valor: Number(input.valor_proposto) || 0,
      data_hora: new Date().toISOString(),
      mensagem: 'Solicitação inicial enviada pela gestão.',
    },
  ]

  const created = await pb.collection('service_quote_requests').create<ServiceQuoteRequestModel>({
    numero,
    descricao_escopo: input.descricao_escopo.trim(),
    quantidade_equipamentos: Number(input.quantidade_equipamentos) || 1,
    valor_proposto: Number(input.valor_proposto) || 0,
    valor_final: Number(input.valor_proposto) || 0,
    tecnico_contratado: input.tecnico_contratado_id,
    tecnico_user: tecnicoUserId || null,
    solicitado_por: input.solicitado_por_user_id,
    status: 'pendente_tecnico',
    ultima_acao_por: 'gestor',
    historico_negociacao: historicoInicial,
    observacoes: input.observacoes?.trim() || '',
  })

  // Criar notificação para o técnico contratado
  try {
    await pb.collection('in_app_notifications').create({
      destinatario_user: tecnicoUserId || null,
      destinatario_employee: input.tecnico_contratado_id,
      para_gestores: false,
      titulo: 'Nova Solicitação de Orçamento de Serviço',
      mensagem: `A gestão enviou a solicitação ${numero} (${input.quantidade_equipamentos} equip., R$ ${Number(input.valor_proposto).toFixed(2)}): "${input.descricao_escopo.slice(0, 80)}"`,
      tipo: 'orcamento_servico',
      link_acao: '/ordens-servico',
      referencia_id: created.id,
      lida: false,
      dados_extras: {
        quote_numero: numero,
        valor: input.valor_proposto,
      },
    })
  } catch (notifErr) {
    console.warn('[serviceQuoteService] Erro ao criar notificação do técnico:', notifErr)
  }

  return created
}

/**
 * Responde/negocia um orçamento de serviço (pelo técnico ou pelo gestor)
 */
export async function respondServiceQuoteRequest(
  input: RespondServiceQuoteInput,
): Promise<ServiceQuoteRequestModel> {
  const current = await pb
    .collection('service_quote_requests')
    .getOne<ServiceQuoteRequestModel>(input.quoteId, {
      expand: 'tecnico_contratado,solicitado_por,tecnico_user',
    })

  const historico: ServiceQuoteHistoricoItem[] = Array.isArray(current.historico_negociacao)
    ? [...current.historico_negociacao]
    : []

  const nextRodada = historico.length + 1
  let nextStatus: ServiceQuoteNegotiationStatus = current.status
  let novoValorFinal = current.valor_final ?? current.valor_proposto

  if (input.acao === 'aceitar') {
    nextStatus = 'aceito'
    historico.push({
      rodada: nextRodada,
      acao: 'aceite',
      autor_tipo: input.autor_tipo,
      autor_nome: input.autor_nome,
      autor_id: input.autor_id,
      valor: novoValorFinal,
      data_hora: new Date().toISOString(),
      mensagem: input.mensagem?.trim() || `Orçamento ACEITO por ${input.autor_nome}.`,
    })
  } else if (input.acao === 'recusar') {
    nextStatus = 'recusado'
    historico.push({
      rodada: nextRodada,
      acao: 'recusa',
      autor_tipo: input.autor_tipo,
      autor_nome: input.autor_nome,
      autor_id: input.autor_id,
      valor: novoValorFinal,
      data_hora: new Date().toISOString(),
      mensagem: input.mensagem?.trim() || `Orçamento RECUSADO por ${input.autor_nome}.`,
    })
  } else if (input.acao === 'negociar') {
    const valorNegociado = Number(input.novo_valor) || novoValorFinal
    novoValorFinal = valorNegociado

    if (input.autor_tipo === 'tecnico') {
      nextStatus = 'pendente_gestor'
    } else {
      nextStatus = 'pendente_tecnico'
    }

    historico.push({
      rodada: nextRodada,
      acao: 'contraproposta',
      autor_tipo: input.autor_tipo,
      autor_nome: input.autor_nome,
      autor_id: input.autor_id,
      valor: valorNegociado,
      data_hora: new Date().toISOString(),
      mensagem:
        input.mensagem?.trim() ||
        `Contraproposta de R$ ${valorNegociado.toFixed(2)} por ${input.autor_nome}.`,
    })
  }

  const updated = await pb
    .collection('service_quote_requests')
    .update<ServiceQuoteRequestModel>(input.quoteId, {
      status: nextStatus,
      ultima_acao_por: input.autor_tipo,
      valor_final: novoValorFinal,
      historico_negociacao: historico,
    })

  // Disparo de notificações conforme a regra:
  // "Qualquer uma das três escolhas do técnico gera notificação na área do administrador/gestor de que há um orçamento de serviço pendente de ser aprovado"
  // E quando o gestor negocia, gera notificação para o técnico
  try {
    if (input.autor_tipo === 'tecnico') {
      let msg = ''
      if (input.acao === 'aceitar') {
        msg = `O técnico aceitou o orçamento de serviço ${current.numero} no valor de R$ ${novoValorFinal.toFixed(2)}.`
      } else if (input.acao === 'recusar') {
        msg = `O técnico recusou o orçamento de serviço ${current.numero}.`
      } else {
        msg = `Há um orçamento de serviço pendente de ser aprovado (${current.numero}). O técnico propôs R$ ${novoValorFinal.toFixed(2)}.`
      }

      await pb.collection('in_app_notifications').create({
        para_gestores: true,
        destinatario_user: current.solicitado_por || null,
        titulo: 'Orçamento de Serviço — Resposta do Técnico',
        mensagem: msg,
        tipo: 'orcamento_servico',
        link_acao: '/ordens-servico',
        referencia_id: current.id,
        lida: false,
        dados_extras: {
          quote_numero: current.numero,
          acao: input.acao,
          valor: novoValorFinal,
        },
      })
    } else {
      // Gestor agiu (aceitou, recusou ou fez contraproposta de volta ao técnico)
      let msg = ''
      if (input.acao === 'aceitar') {
        msg = `A gestão aceitou o orçamento de serviço ${current.numero} no valor de R$ ${novoValorFinal.toFixed(2)}.`
      } else if (input.acao === 'recusar') {
        msg = `A gestão encerrou/recusou o orçamento de serviço ${current.numero}.`
      } else {
        msg = `A gestão enviou uma contraproposta para o orçamento ${current.numero}: novo valor de R$ ${novoValorFinal.toFixed(2)}.`
      }

      await pb.collection('in_app_notifications').create({
        para_gestores: false,
        destinatario_user: current.tecnico_user || null,
        destinatario_employee: current.tecnico_contratado,
        titulo: 'Atualização no Orçamento de Serviço',
        mensagem: msg,
        tipo: 'orcamento_servico',
        link_acao: '/ordens-servico',
        referencia_id: current.id,
        lida: false,
        dados_extras: {
          quote_numero: current.numero,
          acao: input.acao,
          valor: novoValorFinal,
        },
      })
    }
  } catch (err) {
    console.warn('[serviceQuoteService] Falha ao enviar notificação da negociação:', err)
  }

  return updated
}

/**
 * Lista as solicitações de orçamento
 */
export async function listServiceQuoteRequests(params?: {
  employeeId?: string
  userId?: string
  status?: ServiceQuoteNegotiationStatus
  limit?: number
}): Promise<ServiceQuoteRequestModel[]> {
  const filters: string[] = []

  if (params?.employeeId) {
    filters.push(`tecnico_contratado = "${params.employeeId}"`)
  }
  if (params?.userId) {
    filters.push(`tecnico_user = "${params.userId}" || solicitado_por = "${params.userId}"`)
  }
  if (params?.status) {
    filters.push(`status = "${params.status}"`)
  }

  const filter = filters.length > 0 ? filters.join(' && ') : ''

  return pb.collection('service_quote_requests').getFullList<ServiceQuoteRequestModel>({
    filter,
    sort: '-created',
    expand: 'tecnico_contratado,tecnico_user,solicitado_por,ordem_servico',
    requestKey: null,
  })
}

/**
 * Busca notificações in-app para o usuário logado e/ou perfil de gestor
 */
export async function listInAppNotifications(params: {
  userId?: string
  employeeId?: string
  isGestorOrAdmin?: boolean
  onlyUnread?: boolean
  limit?: number
}): Promise<InAppNotificationModel[]> {
  const orClauses: string[] = []

  if (params.userId) {
    orClauses.push(`destinatario_user = "${params.userId}" || user = "${params.userId}"`)
  }
  if (params.employeeId) {
    orClauses.push(`destinatario_employee = "${params.employeeId}"`)
  }
  if (params.isGestorOrAdmin) {
    orClauses.push('para_gestores = true')
  }

  if (orClauses.length === 0) {
    return []
  }

  let filter = `(${orClauses.join(' || ')})`
  if (params.onlyUnread) {
    filter += ' && lida = false'
  }

  return pb
    .collection('in_app_notifications')
    .getList<InAppNotificationModel>(1, params.limit || 30, {
      filter,
      sort: '-created',
      requestKey: null,
    })
    .then((res) => res.items)
    .catch(() => [])
}

/**
 * Marca notificação como lida
 */
export async function markNotificationAsRead(notificationId: string): Promise<void> {
  await pb
    .collection('in_app_notifications')
    .update(notificationId, {
      lida: true,
      data_leitura: new Date().toISOString(),
    })
    .catch(() => {})
}

/**
 * Marca todas as notificações do usuário como lidas
 */
export async function markAllNotificationsAsRead(
  notifications: InAppNotificationModel[],
): Promise<void> {
  const unread = notifications.filter((n) => !n.lida)
  await Promise.all(
    unread.map((n) =>
      pb
        .collection('in_app_notifications')
        .update(n.id, {
          lida: true,
          data_leitura: new Date().toISOString(),
        })
        .catch(() => {}),
    ),
  )
}
