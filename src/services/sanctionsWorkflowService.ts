import pb from '@/lib/pocketbase/client'
import { EmployeeModel, SancaoAdministrativa, SancaoTipo, SancaoStatusAprovacao } from '@/types/erp'

export interface SubmitSancaoInput {
  employeeId: string
  tipo: SancaoTipo
  data: string
  motivo: string
  diasSuspensao?: number
  duracao?: string
  authorUserId: string
  authorName: string
  isDirectManager?: boolean // Se quem está aplicando for Gerente/Admin, pode aprovar diretamente
}

/**
 * Submete uma sanção para aprovação gerencial (Supervisor/Coordenador)
 * Se for Gestor/Admin, já aprova e autoriza a conversa com o colaborador
 */
export async function submitSancaoWorkflow(
  input: SubmitSancaoInput,
): Promise<SancaoAdministrativa> {
  const emp = await pb.collection('employees').getOne<EmployeeModel>(input.employeeId)
  const currentSancoes: SancaoAdministrativa[] = Array.isArray(emp.sancoes) ? [...emp.sancoes] : []

  const isAutoApproved = !!input.isDirectManager
  const statusAprovacao: SancaoStatusAprovacao = isAutoApproved ? 'aprovada' : 'submetida'

  const newSancao: SancaoAdministrativa = {
    id: `sanc_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    tipo: input.tipo,
    data: input.data,
    motivo: input.motivo.trim(),
    dias_suspensao: input.diasSuspensao,
    duracao: input.duracao,
    registrado_em: new Date().toISOString(),
    status_aprovacao: statusAprovacao,
    submetido_por_id: input.authorUserId,
    submetido_por_nome: input.authorName,
    submetido_em: new Date().toISOString(),
    aprovado_por_id: isAutoApproved ? input.authorUserId : undefined,
    aprovado_por_nome: isAutoApproved ? input.authorName : undefined,
    data_decisao_gestor: isAutoApproved ? new Date().toISOString() : undefined,
    motivo_aprovacao_reprovacao: isAutoApproved ? 'Aprovação direta por gestor' : undefined,
  }

  currentSancoes.unshift(newSancao)

  await pb.collection('employees').update(input.employeeId, {
    sancoes: currentSancoes,
  })

  // Se não foi auto-aprovado, envia notificação in-app para a Gerência/Diretoria
  if (!isAutoApproved) {
    try {
      await pb.collection('in_app_notifications').create({
        para_gestores: true,
        titulo: `Sanção Disciplinar aguardando aprovação: ${emp.nome}`,
        mensagem: `${input.authorName} submeteu uma medida (${input.tipo}) para ${emp.nome}. Acesse o Dashboard Administrativo para aprovar ou reprovar.`,
        tipo: 'sancao_pendente_aprovacao',
        link_acao: '/dashboard/administrativo',
        referencia_id: emp.id,
        lida: false,
      })
    } catch (notifErr) {
      console.warn('Falha informativa ao criar notificação de sanção pendente:', notifErr)
    }
  }

  return newSancao
}

/**
 * Gestor aprova ou reprova a sanção submetida com motivo obrigatório
 */
export async function evaluateSancaoWorkflow(params: {
  employeeId: string
  sancaoId: string
  aprovado: boolean
  motivoDecisao: string
  gestorUserId: string
  gestorNome: string
}): Promise<void> {
  if (!params.motivoDecisao?.trim()) {
    throw new Error('O motivo da decisão gerencial é obrigatório.')
  }

  const emp = await pb.collection('employees').getOne<EmployeeModel>(params.employeeId)
  const currentSancoes: SancaoAdministrativa[] = Array.isArray(emp.sancoes) ? [...emp.sancoes] : []

  let targetSancao: SancaoAdministrativa | null = null

  const updatedList = currentSancoes.map((s) => {
    if (s.id === params.sancaoId) {
      const updated: SancaoAdministrativa = {
        ...s,
        status_aprovacao: params.aprovado ? 'aprovada' : 'reprovada',
        aprovado_por_id: params.gestorUserId,
        aprovado_por_nome: params.gestorNome,
        motivo_aprovacao_reprovacao: params.motivoDecisao.trim(),
        data_decisao_gestor: new Date().toISOString(),
      }
      targetSancao = updated
      return updated
    }
    return s
  })

  await pb.collection('employees').update(params.employeeId, {
    sancoes: updatedList,
  })

  // Se havia um solicitante supervisor/coordenador, devolve notificação com o aviso obrigatório
  if (targetSancao && (targetSancao as any).submetido_por_id) {
    try {
      const submetidoPor = (targetSancao as any).submetido_por_id
      const statusTxt = params.aprovado ? 'AUTORIZADA' : 'REPROVADA'
      const instrucao = params.aprovado
        ? 'ATENÇÃO: Você só pode publicar a sanção no sistema após conversar verbalmente com o colaborador.'
        : `Motivo da recusa: ${params.motivoDecisao.trim()}`

      await pb.collection('in_app_notifications').create({
        destinatario_user: submetidoPor,
        para_gestores: false,
        titulo: `Sanção de ${emp.nome} foi ${statusTxt}`,
        mensagem: `${instrucao}`,
        tipo: params.aprovado ? 'sancao_aprovada' : 'sancao_reprovada',
        link_acao: '/dashboard/administrativo',
        referencia_id: emp.id,
        lida: false,
      })
    } catch (notifErr) {
      console.warn('Falha informativa ao enviar notificação de decisão da sanção:', notifErr)
    }
  }
}

/**
 * Publicar a sanção no sistema após o gestor/supervisor confirmar que já conversou verbalmente com o colaborador
 */
export async function publishSancaoWorkflow(params: {
  employeeId: string
  sancaoId: string
  publicadoPorNome: string
  conversouPreviamente: boolean
}): Promise<void> {
  if (!params.conversouPreviamente) {
    throw new Error(
      'É obrigatório ter conversado previamente com o colaborador antes de publicar a sanção.',
    )
  }

  const emp = await pb.collection('employees').getOne<EmployeeModel>(params.employeeId)
  const currentSancoes: SancaoAdministrativa[] = Array.isArray(emp.sancoes) ? [...emp.sancoes] : []

  let publishedSancao: SancaoAdministrativa | null = null

  const updatedList = currentSancoes.map((s) => {
    if (s.id === params.sancaoId) {
      const updated: SancaoAdministrativa = {
        ...s,
        status_aprovacao: 'publicada',
        publicada_em: new Date().toISOString(),
        publicada_por_nome: params.publicadoPorNome,
        aviso_conversado_previo: true,
      }
      publishedSancao = updated
      return updated
    }
    return s
  })

  // Se a sanção for Demissão (com ou sem justa causa), atualiza automaticamente o status do funcionário para "Desligado"
  const extraPayload: any = {}
  if (publishedSancao) {
    const tipo = (publishedSancao as any).tipo
    if (tipo === 'Demissão com Justa Causa' || tipo === 'Demissão sem Justa Causa') {
      extraPayload.status = 'Desligado'
      if (!emp.data_desligamento) {
        extraPayload.data_desligamento =
          (publishedSancao as any).data || new Date().toISOString().split('T')[0]
      }
    }
  }

  await pb.collection('employees').update(params.employeeId, {
    sancoes: updatedList,
    ...extraPayload,
  })

  // Notificar o funcionário (somente agora ela aparece para o colaborador)
  try {
    if (emp.user) {
      await pb.collection('in_app_notifications').create({
        destinatario_user: emp.user,
        destinatario_employee: emp.id,
        para_gestores: false,
        titulo: `Notificação de Medida Disciplinar: ${publishedSancao ? (publishedSancao as any).tipo : 'Sanção'}`,
        mensagem:
          'Uma medida disciplinar foi publicada em seu prontuário. Acesse para registrar sua ciência obrigatória.',
        tipo: 'sancao_publicada',
        link_acao: '/funcionarios',
        referencia_id: emp.id,
        lida: false,
      })
    }
  } catch (notifErr) {
    console.warn('Falha informativa ao notificar colaborador sobre sanção publicada:', notifErr)
  }
}

/**
 * Registro de ciência pelo próprio colaborador (informa se houve comunicação verbal prévia pelo responsável)
 */
export async function registerSancaoCiencia(params: {
  employeeId: string
  sancaoId: string
  houveComunicacaoVerbal: boolean
}): Promise<void> {
  const emp = await pb.collection('employees').getOne<EmployeeModel>(params.employeeId)
  const currentSancoes: SancaoAdministrativa[] = Array.isArray(emp.sancoes) ? [...emp.sancoes] : []

  const updatedList = currentSancoes.map((s) => {
    if (s.id === params.sancaoId) {
      return {
        ...s,
        status_aprovacao: 'aplicada' as SancaoStatusAprovacao,
        ciencia_funcionario: true,
        data_ciencia: new Date().toISOString(),
        houve_comunicacao_verbal_previa: params.houveComunicacaoVerbal,
      }
    }
    return s
  })

  await pb.collection('employees').update(params.employeeId, {
    sancoes: updatedList,
  })
}
