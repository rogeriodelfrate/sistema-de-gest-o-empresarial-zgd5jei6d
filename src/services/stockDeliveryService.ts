import pb from '@/lib/pocketbase/client'
import {
  ProductModel,
  StockLocationModel,
  StockDeliveryModel,
  StockDeliveryItem,
  getNextSequence,
} from '@/types/erp'

export interface CreateDeliveryParams {
  tecnicoId: string
  origemId: string
  destinoId: string
  tipoOrigem?: 'proposta_os' | 'transferencia_manual' | 'avulso'
  ordemServicoId?: string
  propostaId?: string
  observacoes?: string
  enviadoPorId?: string
  itens: Array<{
    produtoId: string
    quantidade: number
    categoria?: 'Material' | 'Ferramenta' | 'Uniforme' | 'EPI' | 'Geral'
    nome?: string
    codigo?: string
    unidade?: string
  }>
}

/**
 * Cria uma Entrega de Estoque (para o técnico) com status "pendente".
 * Para cada item enviado, é gerado imediatamente o movimento de saída da localização de origem
 * (ex: Estoque Central), e o crédito na localização do técnico fica aguardando a confirmação item a item.
 */
export async function createStockDelivery(
  params: CreateDeliveryParams,
): Promise<StockDeliveryModel> {
  const {
    tecnicoId,
    origemId,
    destinoId,
    tipoOrigem = 'transferencia_manual',
    ordemServicoId,
    propostaId,
    observacoes,
    enviadoPorId,
    itens,
  } = params

  if (!tecnicoId) throw new Error('Técnico destinatário é obrigatório.')
  if (!origemId || !destinoId) throw new Error('Origem e destino são obrigatórios.')
  if (origemId === destinoId) throw new Error('Origem e destino não podem ser iguais.')
  if (!itens || itens.length === 0) throw new Error('A entrega deve conter ao menos um item.')

  const [origem, destino] = await Promise.all([
    pb.collection('stock_locations').getOne<StockLocationModel>(origemId),
    pb.collection('stock_locations').getOne<StockLocationModel>(destinoId),
  ])

  // Buscar dados dos produtos para carregar código, nome, unidade e categoria (caso não tenham sido passados)
  const productIds = Array.from(new Set(itens.map((i) => i.produtoId)))
  const productsMap = new Map<string, ProductModel>()
  for (const pid of productIds) {
    try {
      const p = await pb.collection('products').getOne<ProductModel>(pid, { expand: 'grupo' })
      productsMap.set(pid, p)
    } catch {
      /* intentionally ignored */
    }
  }

  const nowIso = new Date().toISOString()
  const deliveryNumero = await getNextSequence('stock_deliveries', 'ENT')

  // Preparar os itens com IDs únicos
  const deliveryItems: StockDeliveryItem[] = itens.map((item, index) => {
    const prod = productsMap.get(item.produtoId)
    const grupoNome = (prod?.expand as any)?.grupo?.nome?.toLowerCase() || ''
    let cat: 'Material' | 'Ferramenta' | 'Uniforme' | 'EPI' | 'Geral' = item.categoria || 'Geral'

    if (!item.categoria && grupoNome) {
      if (grupoNome.includes('epi')) cat = 'EPI'
      else if (grupoNome.includes('ferramenta')) cat = 'Ferramenta'
      else if (grupoNome.includes('uniforme')) cat = 'Uniforme'
      else cat = 'Material'
    }

    return {
      id: `item_${Date.now()}_${index}_${Math.random().toString(36).slice(2, 6)}`,
      produtoId: item.produtoId,
      codigo: item.codigo || prod?.codigo || '',
      nome: item.nome || prod?.nome || 'Item',
      unidade: item.unidade || prod?.unidade_medida || 'UN',
      categoria: cat,
      quantidade_enviada: Number(item.quantidade) || 1,
      quantidade_recebida: 0,
      confirmado: false,
      divergencia: false,
    }
  })

  // 1. Criar a entrega no banco
  const createdDelivery = await pb.collection('stock_deliveries').create<StockDeliveryModel>({
    numero: deliveryNumero,
    tecnico: tecnicoId,
    localizacao_origem: origemId,
    localizacao_destino: destinoId,
    ordem_servico: ordemServicoId || null,
    proposta: propostaId || null,
    tipo_origem: tipoOrigem,
    status: 'pendente',
    itens: deliveryItems,
    observacoes: observacoes || '',
    enviado_por: enviadoPorId || null,
    data_envio: nowIso,
  })

  // 2. Registrar saída da origem para cada item
  const updatedItems = [...deliveryItems]
  for (const item of updatedItems) {
    try {
      const movSaida = await pb.collection('stock_movements').create({
        produto: item.produtoId,
        tipo: 'saida',
        quantidade: item.quantidade_enviada,
        motivo: 'transferencia',
        data: nowIso,
        localizacao_origem: origemId,
        localizacao_destino: destinoId,
        observacoes: `Envio de entrega ${createdDelivery.numero || createdDelivery.id} para técnico (${destino.nome}) [${item.categoria || 'Item'}]`,
        usuario: enviadoPorId || null,
        entrega: createdDelivery.id,
      })
      item.movimento_saida_id = movSaida.id
    } catch (movErr) {
      console.error('Erro ao registrar saída de estoque da entrega:', movErr)
    }
  }

  // Atualizar a entrega com os IDs dos movimentos de saída
  await pb.collection('stock_deliveries').update(createdDelivery.id, {
    itens: updatedItems,
  })

  return {
    ...createdDelivery,
    itens: updatedItems,
  }
}

export interface ConfirmDeliveryItemParams {
  deliveryId: string
  itemId: string
  quantidadeRecebida: number
  divergenciaMotivo?: string
  tecnicoUsuario: { id: string; name?: string; email?: string }
}

/**
 * Confirma o recebimento de UM item da entrega pelo técnico.
 * Quando a quantidade recebida é > 0, registra a entrada efetiva na localização do técnico (carro).
 * Se houver divergência (recebido < enviado), registra o retorno do excedente para a origem ou ajuste.
 */
export async function confirmDeliveryItem(
  params: ConfirmDeliveryItemParams,
): Promise<{ delivery: StockDeliveryModel; completed: boolean }> {
  const { deliveryId, itemId, quantidadeRecebida, divergenciaMotivo, tecnicoUsuario } = params

  const delivery = await pb.collection('stock_deliveries').getOne<StockDeliveryModel>(deliveryId, {
    expand: 'tecnico,localizacao_origem,localizacao_destino,ordem_servico,proposta',
  })

  if (delivery.status === 'cancelado' || delivery.status === 'negado') {
    throw new Error('Esta entrega foi encerrada e não pode mais receber confirmações.')
  }

  const items = [...(delivery.itens || [])]
  const itemIndex = items.findIndex((i) => i.id === itemId)
  if (itemIndex === -1) {
    throw new Error('Item não encontrado na entrega.')
  }

  const item = { ...items[itemIndex] }
  if (item.confirmado) {
    throw new Error('Este item já foi confirmado anteriormente.')
  }

  const qtdRecebida = Math.max(0, Number(quantidadeRecebida))
  const qtdEnviada = Number(item.quantidade_enviada) || 0
  const temDivergencia = qtdRecebida !== qtdEnviada

  const nowIso = new Date().toISOString()

  // 1. Registrar a entrada no estoque do técnico para a quantidade REALMENTE recebida
  let entradaId: string | undefined
  if (qtdRecebida > 0) {
    try {
      const movEntrada = await pb.collection('stock_movements').create({
        produto: item.produtoId,
        tipo: 'entrada',
        quantidade: qtdRecebida,
        motivo: 'transferencia',
        data: nowIso,
        localizacao_origem: delivery.localizacao_origem,
        localizacao_destino: delivery.localizacao_destino,
        observacoes: `Recebimento confirmado pelo técnico ${tecnicoUsuario.name || tecnicoUsuario.email} (Entrega ${delivery.numero || delivery.id}) [${item.categoria || 'Item'}]`,
        usuario: tecnicoUsuario.id,
        entrega: delivery.id,
      })
      entradaId = movEntrada.id
    } catch (entErr) {
      console.error('Erro ao criar movimento de entrada no destino:', entErr)
      throw entErr
    }
  }

  // 2. Se o técnico recebeu MENOS do que foi enviado da origem,
  // devolver a diferença para a localização de origem (ex: Central) para manter a contabilidade correta!
  if (qtdRecebida < qtdEnviada) {
    const diferenca = qtdEnviada - qtdRecebida
    try {
      await pb.collection('stock_movements').create({
        produto: item.produtoId,
        tipo: 'entrada',
        quantidade: diferenca,
        motivo: 'ajuste',
        data: nowIso,
        localizacao_origem: delivery.localizacao_destino,
        localizacao_destino: delivery.localizacao_origem,
        observacoes: `Estorno automático de divergência da Entrega ${delivery.numero || delivery.id}: recebido ${qtdRecebida} de ${qtdEnviada} (${divergenciaMotivo || 'Divergência apontada pelo técnico'})`,
        usuario: tecnicoUsuario.id,
        entrega: delivery.id,
      })
    } catch (revertErr) {
      console.error('Erro ao estornar divergência para a origem:', revertErr)
    }
  }

  // Atualiza item
  item.confirmado = true
  item.quantidade_recebida = qtdRecebida
  item.divergencia = temDivergencia
  item.divergencia_motivo = temDivergencia
    ? divergenciaMotivo || 'Quantidade divergente'
    : undefined
  item.negado = false
  item.data_confirmacao = nowIso
  item.movimento_entrada_id = entradaId

  items[itemIndex] = item

  // Checar se todos os itens foram confirmados ou negados
  const allProcessed = items.every((i) => i.confirmado || i.negado)
  const allDenied = items.every((i) => i.negado)
  const anyDivergenceOrDenial = items.some((i) => i.divergencia || i.negado)

  let newStatus: StockDeliveryModel['status'] = 'pendente'
  if (allProcessed) {
    if (allDenied) {
      newStatus = 'negado'
    } else if (anyDivergenceOrDenial) {
      newStatus = 'confirmado_parcial'
    } else {
      newStatus = 'confirmado_total'
    }
  }

  const updatePayload: Partial<StockDeliveryModel> = {
    itens: items,
    status: newStatus,
  }

  if (allProcessed) {
    updatePayload.data_conclusao_termo = nowIso
    updatePayload.termo_assinado_por_nome =
      tecnicoUsuario.name || tecnicoUsuario.email || 'Técnico Responsável'
    updatePayload.termo_hash = `TR-${delivery.numero || delivery.id}-${Date.now().toString(36).toUpperCase()}`
  }

  const updatedDelivery = await pb
    .collection('stock_deliveries')
    .update<StockDeliveryModel>(delivery.id, updatePayload, {
      expand: 'tecnico,localizacao_origem,localizacao_destino,ordem_servico,proposta,enviado_por',
    })

  return {
    delivery: updatedDelivery,
    completed: allProcessed,
  }
}

export interface DenyDeliveryItemParams {
  deliveryId: string
  itemId: string
  motivoNegacao: string
  tecnicoUsuario: { id: string; name?: string; email?: string }
}

/**
 * Nega o recebimento de UM item da entrega pelo técnico.
 * A quantidade total enviada deste item é estornada para a localização de origem (ex: Central),
 * mantendo o saldo contábil íntegro, e o item é marcado como negado.
 */
export async function denyDeliveryItem(
  params: DenyDeliveryItemParams,
): Promise<{ delivery: StockDeliveryModel; completed: boolean }> {
  const { deliveryId, itemId, motivoNegacao, tecnicoUsuario } = params

  if (!motivoNegacao || !motivoNegacao.trim()) {
    throw new Error('O motivo da negação do item é obrigatório.')
  }

  const delivery = await pb.collection('stock_deliveries').getOne<StockDeliveryModel>(deliveryId, {
    expand: 'tecnico,localizacao_origem,localizacao_destino,ordem_servico,proposta',
  })

  if (delivery.status === 'cancelado' || delivery.status === 'negado') {
    throw new Error('Esta entrega já foi finalizada e não pode mais receber alterações.')
  }

  const items = [...(delivery.itens || [])]
  const itemIndex = items.findIndex((i) => i.id === itemId)
  if (itemIndex === -1) {
    throw new Error('Item não encontrado na entrega.')
  }

  const item = { ...items[itemIndex] }
  if (item.confirmado || item.negado) {
    throw new Error('Este item já foi processado anteriormente.')
  }

  const nowIso = new Date().toISOString()
  const qtdEnviada = Number(item.quantidade_enviada) || 0

  // 1. Se o item já gerou movimento de saída na origem ao ser enviado,
  // estornar toda a quantidade de volta para a localização de origem.
  if (qtdEnviada > 0) {
    try {
      await pb.collection('stock_movements').create({
        produto: item.produtoId,
        tipo: 'entrada',
        quantidade: qtdEnviada,
        motivo: 'ajuste',
        data: nowIso,
        localizacao_origem: delivery.localizacao_destino,
        localizacao_destino: delivery.localizacao_origem,
        observacoes: `Estorno por negação de item na Entrega ${delivery.numero || delivery.id}: "${item.nome}" (${qtdEnviada} ${item.unidade || 'UN'}) negado pelo técnico. Motivo: ${motivoNegacao}`,
        usuario: tecnicoUsuario.id,
        entrega: delivery.id,
      })
    } catch (revertErr) {
      console.error('Erro ao estornar item negado para a origem:', revertErr)
    }
  }

  // Atualizar dados do item
  item.confirmado = false
  item.negado = true
  item.quantidade_recebida = 0
  item.motivo_negacao = motivoNegacao.trim()
  item.data_confirmacao = nowIso

  items[itemIndex] = item

  // Checar status da entrega
  const allProcessed = items.every((i) => i.confirmado || i.negado)
  const allDenied = items.every((i) => i.negado)
  const anyDivergenceOrDenial = items.some((i) => i.divergencia || i.negado)

  let newStatus: StockDeliveryModel['status'] = 'pendente'
  if (allProcessed) {
    if (allDenied) {
      newStatus = 'negado'
    } else if (anyDivergenceOrDenial) {
      newStatus = 'confirmado_parcial'
    } else {
      newStatus = 'confirmado_total'
    }
  }

  const updatePayload: Partial<StockDeliveryModel> = {
    itens: items,
    status: newStatus,
  }

  if (allProcessed) {
    updatePayload.data_conclusao_termo = nowIso
    updatePayload.termo_assinado_por_nome =
      tecnicoUsuario.name || tecnicoUsuario.email || 'Técnico Responsável'
    updatePayload.termo_hash = `TR-${delivery.numero || delivery.id}-${Date.now().toString(36).toUpperCase()}`
  }

  const updatedDelivery = await pb
    .collection('stock_deliveries')
    .update<StockDeliveryModel>(delivery.id, updatePayload, {
      expand: 'tecnico,localizacao_origem,localizacao_destino,ordem_servico,proposta,enviado_por',
    })

  return {
    delivery: updatedDelivery,
    completed: allProcessed,
  }
}

export interface DenyAllDeliveryParams {
  deliveryId: string
  motivoNegacao: string
  tecnicoUsuario: { id: string; name?: string; email?: string }
}

/**
 * Nega TODOS os itens restantes da entrega de uma só vez.
 * Cada item pendente é estornado para a localização de origem (ex: Central),
 * e a entrega muda para status 'negado' (ou 'confirmado_parcial' caso algum já tenha sido aceito).
 */
export async function denyAllDeliveryItems(
  params: DenyAllDeliveryParams,
): Promise<StockDeliveryModel> {
  const { deliveryId, motivoNegacao, tecnicoUsuario } = params

  if (!motivoNegacao || !motivoNegacao.trim()) {
    throw new Error('O motivo da negação da entrega é obrigatório.')
  }

  const delivery = await pb.collection('stock_deliveries').getOne<StockDeliveryModel>(deliveryId)

  for (const item of delivery.itens || []) {
    if (!item.confirmado && !item.negado) {
      await denyDeliveryItem({
        deliveryId,
        itemId: item.id,
        motivoNegacao,
        tecnicoUsuario,
      })
    }
  }

  return await pb.collection('stock_deliveries').getOne<StockDeliveryModel>(deliveryId, {
    expand: 'tecnico,localizacao_origem,localizacao_destino,ordem_servico,proposta,enviado_por',
  })
}

/**
 * Exclui uma entrega de estoque enquanto ela ainda estiver no status "pendente" (nenhum item confirmado).
 * Caso já exista algum movimento registrado atrelado a ela, remove-os ou impede a exclusão.
 */
export async function deletePendingDelivery(deliveryId: string): Promise<boolean> {
  const delivery = await pb.collection('stock_deliveries').getOne<StockDeliveryModel>(deliveryId)

  if (delivery.status !== 'pendente') {
    throw new Error('Apenas transferências/entregas com status "pendente" podem ser excluídas.')
  }

  const hasConfirmedItem = (delivery.itens || []).some(
    (item) => item.confirmado || (item.quantidade_recebida && item.quantidade_recebida > 0),
  )
  if (hasConfirmedItem) {
    throw new Error('Esta entrega já possui itens confirmados e não pode ser excluída.')
  }

  // Deletar movimentos de saída vinculados à entrega caso existam
  try {
    const movements = await pb.collection('stock_movements').getFullList({
      filter: `entrega = "${deliveryId}"`,
    })
    for (const mov of movements) {
      await pb.collection('stock_movements').delete(mov.id)
    }
  } catch (movErr) {
    console.warn('Nenhum movimento vinculado encontrado ou erro ao limpar movimentos:', movErr)
  }

  // Excluir o registro de entrega
  await pb.collection('stock_deliveries').delete(deliveryId)
  return true
}

/**
 * Confirma TODOS os itens restantes da entrega de uma só vez (com as quantidades enviadas).
 */
export async function confirmAllDeliveryItems(params: {
  deliveryId: string
  tecnicoUsuario: { id: string; name?: string; email?: string }
}): Promise<StockDeliveryModel> {
  const { deliveryId, tecnicoUsuario } = params
  const delivery = await pb.collection('stock_deliveries').getOne<StockDeliveryModel>(deliveryId)

  for (const item of delivery.itens || []) {
    if (!item.confirmado) {
      await confirmDeliveryItem({
        deliveryId,
        itemId: item.id,
        quantidadeRecebida: item.quantidade_enviada,
        tecnicoUsuario,
      })
    }
  }

  return await pb.collection('stock_deliveries').getOne<StockDeliveryModel>(deliveryId, {
    expand: 'tecnico,localizacao_origem,localizacao_destino,ordem_servico,proposta,enviado_por',
  })
}

/**
 * Busca entregas pendentes para um técnico específico (ou todas para administradores/gestores).
 */
export async function listStockDeliveries(options?: {
  tecnicoId?: string
  status?: 'pendente' | 'confirmado_parcial' | 'confirmado_total' | 'cancelado' | 'negado' | 'all'
  limit?: number
}): Promise<StockDeliveryModel[]> {
  try {
    const filters: string[] = []
    if (options?.tecnicoId) {
      filters.push(`tecnico = "${options.tecnicoId}"`)
    }
    if (options?.status && options.status !== 'all') {
      filters.push(`status = "${options.status}"`)
    }

    return await pb.collection('stock_deliveries').getFullList<StockDeliveryModel>({
      filter: filters.join(' && '),
      sort: '-created',
      expand: 'tecnico,localizacao_origem,localizacao_destino,ordem_servico,proposta,enviado_por',
    })
  } catch (err) {
    console.error('Erro ao listar entregas de estoque:', err)
    return []
  }
}
