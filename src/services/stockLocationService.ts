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
 * Regra v0.0.93: Se o destino for o estoque de um técnico (tipo 'veiculo' ou 'tecnico' com responsavel_tecnico),
 * cria automaticamente uma Entrega de Estoque pendente de confirmação item a item pelo técnico (com Termo de Recebimento).
 * O movimento de saída da origem é lançado de imediato, e o crédito no veículo ocorre mediante confirmação do técnico.
 * Para outras transferências (entre centrais/depósitos sem técnico), credita imediatamente.
 */
export async function executeStockTransfer(params: TransferStockParams): Promise<{
  success: boolean
  message: string
  deliveryId?: string
}> {
  const { produtoId, quantidade, origemId, destinoId, observacoes, usuarioId } = params

  if (origemId === destinoId) {
    throw new Error('A localização de origem e destino não podem ser iguais.')
  }
  if (quantidade <= 0) {
    throw new Error('A quantidade para transferência deve ser maior que zero.')
  }

  // 1. Obter dados dos locais e produto
  const [origem, destino, produto] = await Promise.all([
    pb.collection('stock_locations').getOne<StockLocationModel>(origemId),
    pb.collection('stock_locations').getOne<StockLocationModel>(destinoId),
    pb.collection('products').getOne<ProductModel>(produtoId, { expand: 'grupo' }),
  ])

  // Se o destino é um estoque sob responsabilidade de um técnico, gera Entrega pendente de termo!
  if (destino.responsavel_tecnico) {
    const { createStockDelivery } = await import('./stockDeliveryService')
    const delivery = await createStockDelivery({
      tecnicoId: destino.responsavel_tecnico,
      origemId,
      destinoId,
      tipoOrigem: 'transferencia_manual',
      observacoes: observacoes || `Transferência manual de ${produto.nome}`,
      enviadoPorId: usuarioId,
      itens: [
        {
          produtoId: produto.id,
          quantidade,
          nome: produto.nome,
          codigo: produto.codigo,
          unidade: produto.unidade_medida || 'UN',
        },
      ],
    })

    return {
      success: true,
      message: `Transferência de ${quantidade} ${produto.unidade_medida || 'UN'} de "${produto.nome}" enviada para ${destino.nome}. Aguarda confirmação item a item pelo técnico para emissão do Termo de Recebimento (Entrega ${delivery.numero || delivery.id}).`,
      deliveryId: delivery.id,
    }
  }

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
export interface MoveProposalToEmAndamentoParams {
  proposal: ProposalModel
  tecnicoId: string
  currentUser?: { id: string; name?: string }
}

export interface MoveProposalToEmAndamentoResult {
  osCreated?: ServiceOrderModel
  requestCreated?: MaterialRequestModel
  deliveryCreated?: any
  saldoAvisos: string[]
  message: string
  destinoLocation?: StockLocationModel
}

/**
 * Fluxo v0.0.93: Quando a proposta muda para "Em Andamento", o usuário indica o técnico responsável pela instalação.
 * Ao confirmar:
 * 1. A OS de instalação é gerada/atualizada atribuída a esse técnico;
 * 2. Os produtos físicos da proposta são transferidos automaticamente do Estoque Central para o estoque (carro) do técnico indicado;
 * 3. Cria-se a Entrega de Estoque (stock_deliveries) pendente de confirmação item a item pelo técnico (com Termo de Recebimento);
 * 4. A solicitação de materiais também é marcada como atendida/vinculada;
 * 5. Se o Central não tiver saldo de algum item, registra aviso claro sem travar o fluxo.
 */
export async function handleProposalMovedToEmAndamento(
  proposal: ProposalModel,
  currentUser?: { id: string; name?: string },
  tecnicoIdParam?: string,
): Promise<MoveProposalToEmAndamentoResult> {
  const tecnicoId = tecnicoIdParam || proposal.vendedor || currentUser?.id || null
  if (!tecnicoId) {
    throw new Error(
      'É necessário indicar o técnico responsável pela instalação para colocar a obra em andamento.',
    )
  }

  // 1. Verificar se já existe OS gerada para esta proposta
  const existingOs = await pb.collection('service_orders').getFullList<ServiceOrderModel>({
    filter: `proposta_origem = "${proposal.id}"`,
  })

  let targetOs: ServiceOrderModel
  let isNewOs = false

  if (existingOs.length > 0) {
    targetOs = existingOs[0]
    // Se o técnico for diferente, atualiza o responsável na OS
    if (targetOs.responsavel !== tecnicoId) {
      targetOs = await pb.collection('service_orders').update<ServiceOrderModel>(targetOs.id, {
        responsavel: tecnicoId,
      })
    }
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
      expand: 'produto,produto.grupo',
    })
  }

  // Filtrar apenas produtos físicos (tipo_item === 'produto' ou que tenham id de produto)
  const productItems = quoteItems.filter(
    (qi) => qi.tipo_item === 'produto' && qi.produto && (qi.quantidade || 0) > 0,
  )

  // Se for uma OS nova, replicar os itens para service_order_items (itens da OS)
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

  // 3. Obter Estoque Central e localização de destino do técnico (carro do técnico)
  const centralLoc = await getCentralStockLocation()
  if (!centralLoc) {
    throw new Error('Estoque Central não encontrado no sistema.')
  }

  // 4. Checar saldos no Estoque Central para alertar diferenças sem travar
  const saldoAvisos: string[] = []

  // Busca a localização atribuída manualmente ao técnico (responsavel_tecnico = tecnicoId)
  let destinoLoc = await getTechnicianLocation(tecnicoId)
  let usouCentralComoDestino = false

  if (!destinoLoc) {
    // REGRA DE GESTÃO MANUAL: NÃO criar localização automaticamente.
    // Se nenhum estoque/veículo foi atribuído manualmente a este técnico, utiliza o Estoque Central com aviso explícito.
    destinoLoc = centralLoc
    usouCentralComoDestino = true
    saldoAvisos.push(
      'O técnico selecionado não possui estoque ou veículo atribuído manualmente. Os materiais permanecem registrados no Estoque Central.',
    )
  }
  if (productItems.length > 0) {
    // Buscar movimentos do Central para os produtos envolvidos
    const productIds = productItems.map((pi) => pi.produto!)
    const movements = await pb.collection('stock_movements').getFullList<StockMovementModel>({
      filter: `localizacao_origem = "${centralLoc.id}" || localizacao_destino = "${centralLoc.id}"`,
    })

    const centralBalances: Record<string, number> = {}
    movements.forEach((m) => {
      const pId = m.produto
      const qty = Number(m.quantidade) || 0
      if (!centralBalances[pId]) centralBalances[pId] = 0
      if (m.localizacao_destino === centralLoc.id) centralBalances[pId] += qty
      if (m.localizacao_origem === centralLoc.id) centralBalances[pId] -= qty
    })

    productItems.forEach((pi) => {
      const currentSaldo = centralBalances[pi.produto!] || 0
      const needed = pi.quantidade || 0
      const prodName = pi.nome_item || pi.expand?.produto?.nome || 'Item'
      if (currentSaldo < needed) {
        saldoAvisos.push(
          `Item "${prodName}": Saldo no Central (${currentSaldo}) é inferior à quantidade necessária (${needed}).`,
        )
      }
    })
  }

  // 5. Transferência para o estoque do técnico (se houver estoque atribuído):
  // Criar Entrega de Estoque pendente de confirmação item a item pelo técnico (com Termo de Recebimento)
  let createdDelivery: any = null
  if (productItems.length > 0) {
    if (!usouCentralComoDestino && destinoLoc.id !== centralLoc.id) {
      const { createStockDelivery } = await import('./stockDeliveryService')
      createdDelivery = await createStockDelivery({
        tecnicoId,
        origemId: centralLoc.id,
        destinoId: destinoLoc.id,
        tipoOrigem: 'proposta_os',
        ordemServicoId: targetOs.id,
        propostaId: proposal.id,
        observacoes: `Transferência automática da Proposta ${proposal.numero} (OS ${targetOs.numero})`,
        enviadoPorId: currentUser?.id,
        itens: productItems.map((pi) => {
          const prod = pi.expand?.produto
          const grupoNome = (prod?.expand as any)?.grupo?.nome?.toLowerCase() || ''
          let cat: 'Material' | 'Ferramenta' | 'Uniforme' | 'EPI' | 'Geral' = 'Material'
          if (grupoNome.includes('epi')) cat = 'EPI'
          else if (grupoNome.includes('ferramenta')) cat = 'Ferramenta'
          else if (grupoNome.includes('uniforme')) cat = 'Uniforme'

          return {
            produtoId: pi.produto!,
            quantidade: pi.quantidade || 1,
            nome: pi.nome_item || prod?.nome || 'Item',
            codigo: prod?.codigo,
            unidade: prod?.unidade_medida || 'UN',
            categoria: cat,
          }
        }),
      })
    }
  }

  // 6. Criar / Atualizar Solicitação de Materiais (material_requests) com status Atendida/Vinculada
  const existingReqs = await pb.collection('material_requests').getFullList<MaterialRequestModel>({
    filter: `ordem_servico = "${targetOs.id}"`,
  })

  let targetReq: MaterialRequestModel | undefined

  if (existingReqs.length > 0) {
    targetReq = existingReqs[0]
    await pb.collection('material_requests').update(targetReq.id, {
      tecnico: tecnicoId,
      localizacao_destino: destinoLoc.id,
      status: 'Atendida',
      atendido_por: currentUser?.id || null,
      data_atendimento: new Date().toISOString(),
    })
  } else if (productItems.length > 0) {
    const reqNumero = await getNextSequence('material_requests', 'SOL')
    const itensSolicitados: MaterialRequestItem[] = productItems.map((pi) => ({
      produtoId: pi.produto!,
      nome: pi.nome_item || pi.expand?.produto?.nome || 'Produto',
      quantidade: pi.quantidade || 1,
      unidade: pi.expand?.produto?.unidade_medida || 'UN',
      atendido: true,
      quantidade_atendida: pi.quantidade || 1,
    }))

    targetReq = await pb.collection('material_requests').create<MaterialRequestModel>({
      numero: reqNumero,
      ordem_servico: targetOs.id,
      proposta: proposal.id,
      tecnico: tecnicoId,
      localizacao_destino: destinoLoc.id,
      status: 'Atendida',
      itens_solicitados: itensSolicitados,
      observacoes: `Solicitação gerada e atendida automaticamente para o técnico da OS ${targetOs.numero}.`,
      atendido_por: currentUser?.id || null,
      data_atendimento: new Date().toISOString(),
    })
  }

  const msgFinal = usouCentralComoDestino
    ? `Ordem de Serviço ${targetOs.numero} gerada para o técnico! Como o técnico não possui estoque/veículo atribuído manualmente, os materiais foram mantidos no Estoque Central.`
    : `Ordem de Serviço ${targetOs.numero} gerada para o técnico! Materiais enviados ao estoque dele (${destinoLoc.nome}). Aguarda confirmação item a item pelo técnico no Termo de Recebimento.${saldoAvisos.length > 0 ? ` Atenção: ${saldoAvisos.length} aviso(s) de estoque.` : ''}`

  return {
    osCreated: targetOs,
    requestCreated: targetReq,
    deliveryCreated: createdDelivery,
    saldoAvisos,
    message: msgFinal,
    destinoLocation: destinoLoc,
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
