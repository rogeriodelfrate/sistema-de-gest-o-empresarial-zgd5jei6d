import pb from '@/lib/pocketbase/client'
import {
  ProductModel,
  StockLocationModel,
  StockMovementModel,
  MaterialRequestModel,
  MaterialRequestItem,
  QuoteItemModel,
  ProposalModel,
  ServiceOrderModel,
  getNextSequence,
} from '@/types/erp'

export interface LocationStockSummary {
  produtoId: string
  produtoNome: string
  codigo: string
  unidade: string
  custoUnitario: number
  saldo: number
  totalEntradas: number
  totalSaidas: number
  estoqueMinimoLocal: number
  abaixoDoMinimo: boolean
  hasEntrada: boolean
}

/**
 * Busca todas as localizações de estoque cadastradas.
 */
export async function getStockLocations(onlyActive = true): Promise<StockLocationModel[]> {
  try {
    const filter = onlyActive ? 'ativo = true' : ''
    return await pb.collection('stock_locations').getFullList<StockLocationModel>({
      filter,
      sort: 'tipo,nome',
      expand: 'responsavel_tecnico',
    })
  } catch (err) {
    console.error('Erro ao buscar localizações de estoque:', err)
    return []
  }
}

/**
 * Obtém a localização do Estoque Central.
 */
export async function getCentralStockLocation(): Promise<StockLocationModel | null> {
  try {
    const list = await pb.collection('stock_locations').getList<StockLocationModel>(1, 1, {
      filter: 'tipo = "central"',
    })
    return list.items[0] || null
  } catch (err) {
    console.error('Erro ao buscar estoque central:', err)
    return null
  }
}

/**
 * Busca a localização de estoque vinculada a um técnico (usuário).
 */
export async function getTechnicianLocation(userId: string): Promise<StockLocationModel | null> {
  if (!userId) return null
  try {
    const list = await pb.collection('stock_locations').getList<StockLocationModel>(1, 1, {
      filter: `responsavel_tecnico = "${userId}"`,
    })
    return list.items[0] || null
  } catch (err) {
    console.error('Erro ao buscar localização do técnico:', err)
    return null
  }
}

/**
 * Calcula os saldos por produto para uma localização específica (ou geral se locationId não informada).
 * Regra:
 * - Se locationId for especificado:
 *     Entrada nesta localização: m.localizacao_destino === locationId
 *     Saída desta localização: m.localizacao_origem === locationId
 * - Se locationId não for fornecido:
 *     Soma de todas as entradas vs todas as saídas
 */
export function calculateLocationBalances(
  movements: StockMovementModel[],
  products: ProductModel[],
  location?: StockLocationModel | null,
): Record<string, LocationStockSummary> {
  const summaries: Record<string, LocationStockSummary> = {}

  // Inicializa mapa com produtos
  products.forEach((p) => {
    // Estoque mínimo configurado no local ou herda o mínimo geral do produto
    let minLocal = p.estoque_minimo || 0
    if (location?.minimos_config && location.minimos_config[p.id] !== undefined) {
      minLocal = location.minimos_config[p.id]
    }

    summaries[p.id] = {
      produtoId: p.id,
      produtoNome: p.nome,
      codigo: p.codigo,
      unidade: p.unidade_medida || 'UN',
      custoUnitario: p.custo_unitario || 0,
      saldo: 0,
      totalEntradas: 0,
      totalSaidas: 0,
      estoqueMinimoLocal: minLocal,
      abaixoDoMinimo: false,
      hasEntrada: false,
    }
  })

  // Processa movimentos
  movements.forEach((m) => {
    const item = summaries[m.produto]
    if (!item) return

    const qty = Number(m.quantidade) || 0

    if (!location) {
      // Visão Global
      if (m.tipo === 'entrada') {
        item.totalEntradas += qty
        item.saldo += qty
        item.hasEntrada = true
      } else {
        item.totalSaidas += qty
        item.saldo -= qty
      }
    } else {
      // Visão por Localização específica
      const isEntrada = m.localizacao_destino === location.id
      const isSaida = m.localizacao_origem === location.id

      if (isEntrada) {
        item.totalEntradas += qty
        item.saldo += qty
        item.hasEntrada = true
      }
      if (isSaida) {
        item.totalSaidas += qty
        item.saldo -= qty
      }
    }
  })

  // Avalia alerta de mínimo
  Object.values(summaries).forEach((sum) => {
    // Alerta de mínimo dispara se o item tiver movimentação/existir no estoque desse local ou se tem mínimo > 0 configurado
    if (sum.estoqueMinimoLocal > 0 && sum.saldo < sum.estoqueMinimoLocal) {
      sum.abaixoDoMinimo = true
    }
  })

  return summaries
}

export interface TransferStockParams {
  produtoId: string
  quantidade: number
  origemId: string
  destinoId: string
  observacoes?: string
  usuarioId?: string
}

/**
 * Realiza transferência entre localizações de estoque.
 * Registra a saída da origem e a entrada no destino de forma rastreável.
 */
export async function executeStockTransfer(params: TransferStockParams): Promise<{
  success: boolean
  message: string
}> {
  const { produtoId, quantidade, origemId, destinoId, observacoes, usuarioId } = params

  if (origemId === destinoId) {
    throw new Error('A localização de origem e destino não podem ser iguais.')
  }
  if (quantidade <= 0) {
    throw new Error('A quantidade para transferência deve ser maior que zero.')
  }

  // 1. Obter nomes dos locais para o histórico legível
  const [origem, destino, produto] = await Promise.all([
    pb.collection('stock_locations').getOne<StockLocationModel>(origemId),
    pb.collection('stock_locations').getOne<StockLocationModel>(destinoId),
    pb.collection('products').getOne<ProductModel>(produtoId),
  ])

  const descOrigem = `Transferência para ${destino.nome}${observacoes ? ` — ${observacoes}` : ''}`
  const descDestino = `Transferência recebida de ${origem.nome}${observacoes ? ` — ${observacoes}` : ''}`
  const nowIso = new Date().toISOString()

  // 2. Registrar saída na origem
  await pb.collection('stock_movements').create({
    produto: produtoId,
    tipo: 'saida',
    quantidade,
    motivo: 'transferencia',
    data: nowIso,
    localizacao_origem: origemId,
    localizacao_destino: destinoId,
    observacoes: descOrigem,
    usuario: usuarioId || null,
  })

  // 3. Registrar entrada no destino
  await pb.collection('stock_movements').create({
    produto: produtoId,
    tipo: 'entrada',
    quantidade,
    motivo: 'transferencia',
    data: nowIso,
    localizacao_origem: origemId,
    localizacao_destino: destinoId,
    observacoes: descDestino,
    usuario: usuarioId || null,
  })

  return {
    success: true,
    message: `Transferência de ${quantidade} ${produto.unidade_medida || 'UN'} de "${produto.nome}" de ${origem.nome} para ${destino.nome} realizada com sucesso.`,
  }
}

/**
 * Atualiza o nível de estoque mínimo de um item para uma localização específica (ex: carro do técnico).
 */
export async function updateLocationMinimum(
  locationId: string,
  produtoId: string,
  minimo: number,
): Promise<StockLocationModel> {
  const loc = await pb.collection('stock_locations').getOne<StockLocationModel>(locationId)
  const currentMinimos = loc.minimos_config || {}
  const updated = {
    ...currentMinimos,
    [produtoId]: Math.max(0, minimo),
  }
  return await pb.collection('stock_locations').update<StockLocationModel>(locationId, {
    minimos_config: updated,
  })
}

/**
 * Cria automaticamente Ordem de Serviço de Instalação e Solicitação de Materiais
 * quando uma Proposta Comercial muda para o status "Em Andamento".
 */
export async function handleProposalMovedToEmAndamento(
  proposal: ProposalModel,
  currentUser?: { id: string; name?: string },
): Promise<{
  osCreated?: ServiceOrderModel
  requestCreated?: MaterialRequestModel
  message: string
}> {
  // 1. Verificar se já existe OS gerada para esta proposta
  const existingOs = await pb.collection('service_orders').getFullList<ServiceOrderModel>({
    filter: `proposta_origem = "${proposal.id}"`,
  })

  let targetOs: ServiceOrderModel
  let isNewOs = false

  // Técnico responsável: prioriza vendedor da proposta (se técnico) ou o próprio usuário logado
  const tecnicoId = proposal.vendedor || currentUser?.id || null

  if (existingOs.length > 0) {
    targetOs = existingOs[0]
  } else {
    // Gerar novo número sequencial de OS (OS-0001)
    const osNumero = await getNextSequence('service_orders', 'OS')
    const customerId = proposal.cliente || ''

    targetOs = await pb.collection('service_orders').create<ServiceOrderModel>({
      numero: osNumero,
      cliente: customerId,
      descricao: `Instalação referente à Proposta ${proposal.numero}${proposal.descricao ? ` - ${proposal.descricao}` : ''}`,
      responsavel: tecnicoId,
      prioridade: 'Alta',
      status: 'Aberta',
      data_abertura: new Date().toISOString().slice(0, 10),
      total: proposal.valor || 0,
      motivo_abertura: 'Instalação',
      observacoes_motivo: `Gerada automaticamente a partir da Proposta Comercial ${proposal.numero}`,
      proposta_origem: proposal.id,
    })
    isNewOs = true
  }

  // 2. Buscar itens da proposta via quote_items
  const quoteId = proposal.orcamento_origem || ''
  let quoteItems: QuoteItemModel[] = []
  if (quoteId) {
    quoteItems = await pb.collection('quote_items').getFullList<QuoteItemModel>({
      filter: `orcamento = "${quoteId}"`,
      expand: 'produto',
    })
  }

  // Filtrar apenas produtos físicos (tipo_item === 'produto' ou que tenham id de produto)
  const productItems = quoteItems.filter(
    (qi) => qi.tipo_item === 'produto' && qi.produto && (qi.quantidade || 0) > 0,
  )

  // Se já for uma OS nova, replicar os itens para service_order_items (itens da OS)
  if (isNewOs && productItems.length > 0) {
    for (const pi of quoteItems) {
      await pb.collection('service_order_items').create({
        os: targetOs.id,
        produto: pi.produto || null,
        tipo_item: pi.tipo_item || 'produto',
        nome_item: pi.nome_item || pi.expand?.produto?.nome || 'Item da Proposta',
        quantidade: pi.quantidade || 1,
        preco_unitario: pi.preco_unitario || 0,
        subtotal: pi.subtotal || 0,
      })
    }
  }

  // 3. Localização de destino do técnico (carro do técnico)
  let destinoLoc: StockLocationModel | null = null
  if (tecnicoId) {
    destinoLoc = await getTechnicianLocation(tecnicoId)
  }

  // 4. Criar ou consultar Solicitação de Materiais (material_requests)
  const existingReqs = await pb.collection('material_requests').getFullList<MaterialRequestModel>({
    filter: `ordem_servico = "${targetOs.id}"`,
  })

  let targetReq: MaterialRequestModel | undefined

  if (existingReqs.length > 0) {
    targetReq = existingReqs[0]
  } else if (productItems.length > 0) {
    const reqNumero = await getNextSequence('material_requests', 'SOL')
    const itensSolicitados: MaterialRequestItem[] = productItems.map((pi) => ({
      produtoId: pi.produto!,
      nome: pi.nome_item || pi.expand?.produto?.nome || 'Produto',
      quantidade: pi.quantidade || 1,
      unidade: pi.expand?.produto?.unidade_medida || 'UN',
      atendido: false,
      quantidade_atendida: 0,
    }))

    targetReq = await pb.collection('material_requests').create<MaterialRequestModel>({
      numero: reqNumero,
      ordem_servico: targetOs.id,
      proposta: proposal.id,
      tecnico: tecnicoId,
      localizacao_destino: destinoLoc?.id || null,
      status: 'Pendente',
      itens_solicitados: itensSolicitados,
      observacoes: `Solicitação gerada automaticamente pela Proposta ${proposal.numero} (OS ${targetOs.numero}) para abastecer o técnico.`,
    })
  }

  return {
    osCreated: targetOs,
    requestCreated: targetReq,
    message: `Ordem de Serviço ${targetOs.numero} ${isNewOs ? 'criada' : 'atualizada'} com sucesso! ${targetReq ? `Solicitação de Materiais ${targetReq.numero || ''} gerada com ${productItems.length} itens.` : ''}`,
  }
}

/**
 * Atende uma Solicitação de Materiais através de transferência de estoque do Estoque Central para o carro do técnico.
 */
export async function fulfillMaterialRequest(params: {
  solicitacaoId: string
  origemId?: string
  usuarioId: string
  itensAtendidos?: { produtoId: string; quantidade: number }[]
}): Promise<{ success: boolean; message: string }> {
  const { solicitacaoId, usuarioId } = params

  const req = await pb.collection('material_requests').getOne<MaterialRequestModel>(solicitacaoId, {
    expand: 'localizacao_destino,tecnico',
  })

  if (req.status === 'Atendida') {
    throw new Error('Esta solicitação já foi atendida anteriormente.')
  }

  // Origem: ou especificada ou o Estoque Central
  let origemLoc: StockLocationModel | null = null
  if (params.origemId) {
    origemLoc = await pb.collection('stock_locations').getOne<StockLocationModel>(params.origemId)
  } else {
    origemLoc = await getCentralStockLocation()
  }

  if (!origemLoc) {
    throw new Error('Estoque Central não encontrado para originar os materiais.')
  }

  // Destino: localização do técnico
  let destinoLoc: StockLocationModel | null = null
  if (req.localizacao_destino) {
    destinoLoc = await pb
      .collection('stock_locations')
      .getOne<StockLocationModel>(req.localizacao_destino)
  } else if (req.tecnico) {
    destinoLoc = await getTechnicianLocation(req.tecnico)
  }

  if (!destinoLoc) {
    throw new Error('Localização de destino (carro do técnico) não configurada.')
  }

  const itensList = (req.itens_solicitados || []) as MaterialRequestItem[]
  let transferCount = 0

  for (const item of itensList) {
    const qtdToTransfer =
      params.itensAtendidos?.find((it) => it.produtoId === item.produtoId)?.quantidade ??
      item.quantidade

    if (qtdToTransfer > 0) {
      await executeStockTransfer({
        produtoId: item.produtoId,
        quantidade: qtdToTransfer,
        origemId: origemLoc.id,
        destinoId: destinoLoc.id,
        observacoes: `Atendimento da Solicitação ${req.numero || req.id} (OS ${req.expand?.ordem_servico?.numero || ''})`,
        usuarioId,
      })

      item.atendido = true
      item.quantidade_atendida = qtdToTransfer
      transferCount++
    }
  }

  // Atualiza a solicitação para Atendida
  await pb.collection('material_requests').update(req.id, {
    status: 'Atendida',
    itens_solicitados: itensList,
    atendido_por: usuarioId,
    data_atendimento: new Date().toISOString(),
  })

  return {
    success: true,
    message: `Solicitação ${req.numero || ''} atendida! ${transferCount} itens transferidos de ${origemLoc.nome} para ${destinoLoc.nome}.`,
  }
}
