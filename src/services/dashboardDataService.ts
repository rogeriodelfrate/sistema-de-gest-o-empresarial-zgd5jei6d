import pb from '@/lib/pocketbase/client'
import {
  DepartmentModel,
  SalesGoalModel,
  SalesCommissionModel,
  PurchaseOrderModel,
  PurchaseOrderItem,
  PurchaseOrderStatus,
} from '@/types/erp'

// ==========================================
// 1. DEPARTAMENTOS
// ==========================================
export async function listDepartments(): Promise<DepartmentModel[]> {
  try {
    return await pb.collection('departments').getFullList<DepartmentModel>({
      sort: 'nome',
      expand: 'responsavel',
    })
  } catch (err) {
    console.error('Erro ao listar departamentos:', err)
    return []
  }
}

/**
 * Nomes oficiais da estrutura vigente (4 departamentos ativos):
 * - Departamento Administrativo (ADM)
 * - Departamento Técnico (TEC)
 * - Departamento Operacional (OPER)
 * - Departamento Comercial (COM)
 *
 * Departamentos anteriores ("Administrativo / Financeiro", "Diretoria / Gestão", etc.)
 * são dados legados mantidos no banco para auditoria.
 */
export const OFFICIAL_DEPARTMENT_NAMES = [
  'Departamento Administrativo',
  'Departamento Técnico',
  'Departamento Operacional',
  'Departamento Comercial',
] as const

export function isOfficialDepartment(dept: DepartmentModel | { nome?: string }): boolean {
  const nome = (dept?.nome || '').trim().toLowerCase()
  return OFFICIAL_DEPARTMENT_NAMES.some((oficial) => oficial.toLowerCase() === nome)
}

/**
 * Retorna os departamentos para alocação de colaboradores, priorizando a estrutura
 * atual de 4 departamentos oficiais ativos (ordenados por nome).
 * Caso existam departamentos legados cadastrados, eles são rotulados/separados.
 */
export async function listActiveAllocationDepartments(): Promise<{
  active: DepartmentModel[]
  all: DepartmentModel[]
  legacy: DepartmentModel[]
}> {
  const all = await listDepartments()
  const active: DepartmentModel[] = []
  const legacy: DepartmentModel[] = []

  all.forEach((d) => {
    if (d.ativo !== false && isOfficialDepartment(d)) {
      active.push(d)
    } else {
      legacy.push(d)
    }
  })

  // Se por algum motivo nenhum bateu o nome oficial, cai para os que estão marcados ativo !== false
  if (active.length === 0) {
    return {
      active: all.filter((d) => d.ativo !== false),
      all,
      legacy: all.filter((d) => d.ativo === false),
    }
  }

  active.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
  legacy.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))

  return { active, all, legacy }
}

export async function saveDepartment(
  data: Partial<DepartmentModel> & { id?: string },
): Promise<DepartmentModel> {
  const payload = {
    nome: data.nome,
    codigo: data.codigo || '',
    descricao: data.descricao || '',
    responsavel: data.responsavel || null,
    cor: data.cor || '#0284c7',
    ativo: data.ativo ?? true,
  }
  if (data.id) {
    return await pb.collection('departments').update<DepartmentModel>(data.id, payload)
  }
  return await pb.collection('departments').create<DepartmentModel>(payload)
}

export async function deleteDepartment(id: string): Promise<void> {
  await pb.collection('departments').delete(id)
}

// ==========================================
// 2. METAS DE VENDAS / FATURAMENTO
// ==========================================
export async function listSalesGoals(params?: {
  ano?: number
  mes?: number
  consultorId?: string
}): Promise<SalesGoalModel[]> {
  try {
    const filters: string[] = []
    if (params?.ano) filters.push(`ano = ${params.ano}`)
    if (params?.mes !== undefined) filters.push(`mes = ${params.mes}`)
    if (params?.consultorId) filters.push(`consultor = "${params.consultorId}"`)

    return await pb.collection('sales_goals').getFullList<SalesGoalModel>({
      filter: filters.length > 0 ? filters.join(' && ') : undefined,
      sort: 'ano,-mes',
      expand: 'consultor',
    })
  } catch (err) {
    console.error('Erro ao listar metas de faturamento:', err)
    return []
  }
}

export async function saveSalesGoal(
  data: Partial<SalesGoalModel> & { id?: string },
): Promise<SalesGoalModel> {
  const payload = {
    ano: Number(data.ano),
    mes: data.mes !== undefined ? Number(data.mes) : 0,
    consultor: data.consultor || null,
    meta_valor: Number(data.meta_valor) || 0,
    meta_quantidade: Number(data.meta_quantidade) || 0,
    observacoes: data.observacoes || '',
  }
  if (data.id) {
    return await pb.collection('sales_goals').update<SalesGoalModel>(data.id, payload)
  }
  return await pb.collection('sales_goals').create<SalesGoalModel>(payload)
}

export async function deleteSalesGoal(id: string): Promise<void> {
  await pb.collection('sales_goals').delete(id)
}

// ==========================================
// 3. COMISSÕES DE VENDAS
// ==========================================
export async function listSalesCommissions(): Promise<SalesCommissionModel[]> {
  try {
    return await pb.collection('sales_commissions').getFullList<SalesCommissionModel>({
      sort: 'created',
      expand: 'consultor',
    })
  } catch (err) {
    console.error('Erro ao listar comissões:', err)
    return []
  }
}

export async function saveSalesCommission(
  data: Partial<SalesCommissionModel> & { id?: string },
): Promise<SalesCommissionModel> {
  const payload = {
    consultor: data.consultor,
    percentual_padrao: Number(data.percentual_padrao) || 0,
    percentual_servicos:
      data.percentual_servicos !== undefined ? Number(data.percentual_servicos) : null,
    percentual_produtos:
      data.percentual_produtos !== undefined ? Number(data.percentual_produtos) : null,
    percentual_recorrente:
      data.percentual_recorrente !== undefined ? Number(data.percentual_recorrente) : null,
    ativo: data.ativo ?? true,
    observacoes: data.observacoes || '',
  }
  if (data.id) {
    return await pb.collection('sales_commissions').update<SalesCommissionModel>(data.id, payload)
  }
  return await pb.collection('sales_commissions').create<SalesCommissionModel>(payload)
}

// ==========================================
// 4. PEDIDOS DE COMPRA
// ==========================================
export async function listPurchaseOrders(params?: {
  status?: PurchaseOrderStatus
  solicitanteId?: string
}): Promise<PurchaseOrderModel[]> {
  try {
    const filters: string[] = []
    if (params?.status) filters.push(`status = "${params.status}"`)
    if (params?.solicitanteId) filters.push(`solicitante = "${params.solicitanteId}"`)

    return await pb.collection('purchase_orders').getFullList<PurchaseOrderModel>({
      filter: filters.length > 0 ? filters.join(' && ') : undefined,
      sort: '-created',
      expand: 'solicitante,fornecedor,aprovado_por,ordem_servico,proposta',
    })
  } catch (err) {
    console.error('Erro ao listar pedidos de compra:', err)
    return []
  }
}

export async function createPurchaseOrder(params: {
  titulo: string
  solicitanteId: string
  fornecedorId?: string
  fornecedorNome?: string
  itens: PurchaseOrderItem[]
  justificativa?: string
  previsaoEntrega?: string
  ordemServicoId?: string
  propostaId?: string
  observacoes?: string
}): Promise<PurchaseOrderModel> {
  // Gerar número sequencial PC-YYYY-XXXX
  const year = new Date().getFullYear()
  const randomSuffix = Math.floor(1000 + Math.random() * 9000)
  const numero = `PC-${year}-${randomSuffix}`

  const valorTotal = params.itens.reduce((acc, it) => acc + (Number(it.subtotal) || 0), 0)

  const payload = {
    numero,
    titulo: params.titulo.trim(),
    solicitante: params.solicitanteId,
    fornecedor: params.fornecedorId || null,
    fornecedor_nome: params.fornecedorNome || '',
    valor_total: valorTotal,
    status: 'Aguardando Aprovação' as PurchaseOrderStatus,
    itens_json: params.itens,
    justificativa_solicitacao: params.justificativa || '',
    previsao_entrega: params.previsaoEntrega || null,
    ordem_servico: params.ordemServicoId || null,
    proposta: params.propostaId || null,
    observacoes: params.observacoes || '',
  }

  const created = await pb.collection('purchase_orders').create<PurchaseOrderModel>(payload)

  // Notificar gestores/administradores da nova solicitação de compra
  try {
    await pb.collection('in_app_notifications').create({
      para_gestores: true,
      titulo: `Novo Pedido de Compra: ${numero}`,
      mensagem: `${params.titulo} — R$ ${valorTotal.toFixed(2)} aguardando aprovação gerencial.`,
      tipo: 'pedido_compra_aprovacao',
      link_acao: '/dashboard/administrativo',
      referencia_id: created.id,
      lida: false,
    })
  } catch (notifErr) {
    console.warn('Falha informativa ao criar notificação de compra:', notifErr)
  }

  return created
}

export async function evaluatePurchaseOrder(params: {
  orderId: string
  decisao: 'Aprovado' | 'Aprovado com Ressalva' | 'Reprovado'
  gestorUserId: string
  parecerTexto?: string
}): Promise<PurchaseOrderModel> {
  const order = await pb.collection('purchase_orders').getOne<PurchaseOrderModel>(params.orderId)
  if (params.decisao === 'Reprovado' && !params.parecerTexto?.trim()) {
    throw new Error('A justificativa é obrigatória para reprovação do pedido de compra.')
  }

  const updated = await pb
    .collection('purchase_orders')
    .update<PurchaseOrderModel>(params.orderId, {
      status: params.decisao,
      parecer_gestor: params.parecerTexto?.trim() || '',
      aprovado_por: params.gestorUserId,
      data_aprovacao: new Date().toISOString(),
    })

  // Notificar solicitante da decisão
  try {
    if (order.solicitante) {
      const verb =
        params.decisao === 'Aprovado'
          ? 'aprovado'
          : params.decisao === 'Aprovado com Ressalva'
            ? 'aprovado com ressalva'
            : 'reprovado'

      await pb.collection('in_app_notifications').create({
        destinatario_user: order.solicitante,
        para_gestores: false,
        titulo: `Pedido ${order.numero} ${verb}!`,
        mensagem:
          params.parecerTexto?.trim() ||
          `Seu pedido de compra foi ${verb} pela gerência. Verifique os detalhes.`,
        tipo: 'pedido_compra_aprovacao',
        link_acao: '/dashboard/administrativo',
        referencia_id: order.id,
        lida: false,
      })
    }
  } catch (notifErr) {
    console.warn('Falha ao notificar solicitante sobre pedido de compra:', notifErr)
  }

  return updated
}
