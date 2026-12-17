import pb from '@/lib/pocketbase/client'
import { ProposalModel, ProposalVersionRecord, CustomerModel } from '@/types/erp'
import { incrementVersion } from './proposalNumberService'
import { resolveParcelasJsonForProposal } from '@/lib/proposalParcelas'

export interface SaveProposalVersionParams {
  proposalId: string
  version: string
  proposalNumber: string
  proposalData: any
  items: any[]
  totalValue: number
  userId?: string
  observation?: string
}

/**
 * Salva um snapshot completo e imutável de uma versão de proposta na coleção `proposal_versions`.
 * Se já existir uma entrada com mesma proposta e versão (ex: salvar repetido mantendo a versão),
 * atualiza o snapshot daquela versão. Se for nova versão, insere novo registro histórico.
 */
export async function saveProposalVersionSnapshot(
  params: SaveProposalVersionParams,
): Promise<ProposalVersionRecord> {
  const {
    proposalId,
    version,
    proposalNumber,
    proposalData,
    items,
    totalValue,
    userId,
    observation,
  } = params

  // 1. Procurar se já existe versão com esse número para essa proposta
  let existingId: string | null = null
  try {
    const existing = await pb
      .collection('proposal_versions')
      .getFirstListItem(`proposta = "${proposalId}" && versao = "${version}"`)
    if (existing) {
      existingId = existing.id
    }
  } catch (_) {
    // Não existe ainda, criaremos um novo
  }

  const payload: any = {
    proposta: proposalId,
    versao: version,
    numero: proposalNumber,
    snapshot_proposta: proposalData,
    snapshot_itens: items,
    valor_total: totalValue,
    observacao_versao: observation || `Versão ${version}`,
  }

  if (userId) {
    payload.criado_por = userId
  }

  if (existingId) {
    return await pb
      .collection('proposal_versions')
      .update<ProposalVersionRecord>(existingId, payload)
  }

  return await pb.collection('proposal_versions').create<ProposalVersionRecord>(payload)
}

/**
 * Busca todas as versões gravadas de uma proposta específica, ordenadas da mais recente para a mais antiga.
 */
export async function listProposalVersions(proposalId: string): Promise<ProposalVersionRecord[]> {
  try {
    return await pb.collection('proposal_versions').getFullList<ProposalVersionRecord>({
      filter: `proposta = "${proposalId}"`,
      sort: '-created',
      expand: 'criado_por,proposta.cliente',
    })
  } catch (err) {
    console.error('Erro ao buscar histórico de versões:', err)
    return []
  }
}

/**
 * Busca uma versão específica pelo ID do snapshot
 */
export async function getProposalVersionById(
  versionId: string,
): Promise<ProposalVersionRecord | null> {
  try {
    return await pb.collection('proposal_versions').getOne<ProposalVersionRecord>(versionId, {
      expand: 'criado_por,proposta.cliente',
    })
  } catch (err) {
    console.error('Erro ao buscar versão da proposta:', err)
    return null
  }
}

/**
 * Restaura uma versão anterior criando uma NOVA versão a partir dela,
 * sem nunca sobrescrever destrutivamente o histórico anterior.
 * Exemplo: se a atual for 1.2 e restaurar a 1.0, gera a 1.3 com o conteúdo da 1.0.
 */
export async function restoreProposalVersion(params: {
  currentProposal: ProposalModel
  sourceVersionRecord: ProposalVersionRecord
  userId?: string
  userName?: string
}): Promise<{
  newProposal: ProposalModel
  newVersion: string
}> {
  const { currentProposal, sourceVersionRecord, userId, userName } = params

  // Descobrir a maior versão entre as propostas vivas deste número
  let highestVer = currentProposal.versao || '1.0'
  try {
    const siblings = await listSiblingProposalVersions(currentProposal.numero, true)
    for (const sib of siblings) {
      const vSib = sib.versao || '1.0'
      const partsSib = vSib.split('.')
      const partsHigh = highestVer.split('.')
      const majorSib = parseInt(partsSib[0], 10) || 1
      const minorSib = parseInt(partsSib[1], 10) || 0
      const majorHigh = parseInt(partsHigh[0], 10) || 1
      const minorHigh = parseInt(partsHigh[1], 10) || 0
      if (majorSib > majorHigh || (majorSib === majorHigh && minorSib > minorHigh)) {
        highestVer = vSib
      }
    }
  } catch (_) {
    // Fallback: incrementa a partir da currentProposal.versao
  }

  const newVer = incrementVersion(highestVer)

  const restoredData = sourceVersionRecord.snapshot_proposta || {}
  const restoredItems = sourceVersionRecord.snapshot_itens || []
  const restoredValue =
    sourceVersionRecord.valor_total ?? restoredData.valor ?? currentProposal.valor ?? 0

  const formaPagamentoTipoRestaurada =
    restoredData.forma_pagamento_tipo ?? currentProposal.forma_pagamento_tipo ?? ''
  const formaPagamentoDetalheRestaurada =
    restoredData.forma_pagamento_detalhe ?? currentProposal.forma_pagamento_detalhe ?? ''

  // Valor final da versão restaurada (recalculado a partir dos itens do snapshot quando existirem)
  const calculatedRestoredTotal = restoredItems.reduce((acc: number, it: any) => {
    const pu = Number(it.preco_unitario !== undefined ? it.preco_unitario : it.preco) || 0
    const qtd = Number(it.quantidade) || 1
    const desc =
      Number(it.desconto_percentual !== undefined ? it.desconto_percentual : it.desconto) || 0
    const subtotal =
      it.subtotal !== undefined && Number(it.subtotal) > 0
        ? Number(it.subtotal)
        : pu * qtd * (1 - desc / 100)
    return acc + subtotal
  }, 0)
  const finalRestoredValue =
    (Array.isArray(restoredItems) && restoredItems.length > 0 ? calculatedRestoredTotal : 0) ||
    restoredValue

  // REGRA ESTRUTURAL (Sinal + Parcelas): parcelas_json sempre presente e coerente com a condição gravada
  const parcelasJsonRestauradas = resolveParcelasJsonForProposal({
    forma_pagamento_tipo: formaPagamentoTipoRestaurada,
    forma_pagamento_detalhe: formaPagamentoDetalheRestaurada,
    valor: finalRestoredValue,
    parcelas_json: restoredData.parcelas_json ?? currentProposal.parcelas_json ?? [],
  })

  // 1. Criar nova Quote independente para a versão restaurada
  const newQuotePayload: any = {
    numero: currentProposal.numero,
    versao: newVer,
    cliente: restoredData.cliente || currentProposal.cliente || '',
    ambiente: restoredData.descricao || currentProposal.descricao || 'Geral',
    data_emissao: new Date().toISOString().slice(0, 10),
    validade:
      restoredData.validade ||
      currentProposal.validade ||
      new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
    status: 'Rascunho',
    observacoes: restoredData.observacoes_padrao_texto || '',
    meios_pagamento: restoredData.meios_pagamento || currentProposal.meios_pagamento || [],
    forma_pagamento_tipo:
      restoredData.forma_pagamento_tipo || currentProposal.forma_pagamento_tipo || '',
    forma_pagamento_detalhe:
      restoredData.forma_pagamento_detalhe ?? currentProposal.forma_pagamento_detalhe ?? '',
    parcelas_json: parcelasJsonRestauradas,
    contato_aos_cuidados:
      restoredData.contato_aos_cuidados || currentProposal.contato_aos_cuidados || '',
    prazo_execucao: restoredData.prazo_execucao || currentProposal.prazo_execucao || '',
    prazos_agrupamento:
      restoredData.prazos_agrupamento || currentProposal.prazos_agrupamento || 'ambiente',
    prazos_por_grupo: restoredData.prazos_por_grupo ?? currentProposal.prazos_por_grupo ?? null,
  }

  const createdQuote = await pb.collection('quotes').create(newQuotePayload)
  const newQuoteId = createdQuote.id

  // 2. Criar quote_items vinculados à nova quote
  const flatSavedItems: any[] = []

  for (const it of restoredItems) {
    const pu = Number(it.preco_unitario !== undefined ? it.preco_unitario : it.preco) || 0
    const qtd = Number(it.quantidade) || 1
    const desc =
      Number(it.desconto_percentual !== undefined ? it.desconto_percentual : it.desconto) || 0
    const subtotal =
      it.subtotal !== undefined && Number(it.subtotal) > 0
        ? Number(it.subtotal)
        : pu * qtd * (1 - desc / 100)

    const createdQi = await pb.collection('quote_items').create({
      orcamento: newQuoteId,
      ambiente: it.ambiente || 'Geral',
      grupo_nome: it.grupo_nome || it.sistema_nome || 'Geral',
      sistema_id: it.sistema_id || null,
      sistema_nome: it.sistema_nome || it.grupo_nome || '',
      produto: it.produto || it.produtoId || null,
      nome_item: it.nome_item || it.nome || '',
      quantidade: qtd,
      preco_unitario: pu,
      desconto_percentual: desc,
      subtotal: subtotal,
      tipo_item: it.tipo_item || it.tipo || 'produto',
    })

    flatSavedItems.push({
      id: createdQi.id,
      orcamento: newQuoteId,
      ambiente: it.ambiente || 'Geral',
      grupo_nome: it.grupo_nome || it.sistema_nome || 'Geral',
      sistema_id: it.sistema_id || null,
      sistema_nome: it.sistema_nome || it.grupo_nome || '',
      produto: it.produto || it.produtoId || null,
      nome_item: it.nome_item || it.nome || '',
      quantidade: qtd,
      preco_unitario: pu,
      desconto_percentual: desc,
      subtotal: subtotal,
      tipo_item: it.tipo_item || it.tipo || 'produto',
    })
  }

  // 3. Montar histórico resumido da nova versão
  const existingHistory = Array.isArray(currentProposal.historico_versoes)
    ? [...currentProposal.historico_versoes]
    : []

  existingHistory.unshift({
    versao: newVer,
    data_alteracao: new Date().toISOString(),
    usuario: userId,
    usuario_nome: userName,
    descricao_resumo: `Versão ${newVer} gerada por restauração da ver ${sourceVersionRecord.versao}`,
    valor: finalRestoredValue,
    numero: currentProposal.numero,
  })

  // 4. Criar NOVO registro autônomo na coleção proposals (NUNCA update/patch da atual)
  const proposalPayload: any = {
    numero: currentProposal.numero,
    versao: newVer,
    historico_versoes: existingHistory,
    proposta_pai: currentProposal.id,
    cliente: restoredData.cliente || currentProposal.cliente,
    descricao: restoredData.descricao || currentProposal.descricao,
    valor: finalRestoredValue,
    data: new Date().toISOString().slice(0, 10),
    validade:
      restoredData.validade ||
      currentProposal.validade ||
      new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
    status: 'Rascunho',
    orcamento_origem: newQuoteId,
    contato_aos_cuidados:
      restoredData.contato_aos_cuidados ?? currentProposal.contato_aos_cuidados ?? '',
    vendedor: restoredData.vendedor ?? currentProposal.vendedor ?? null,
    meios_pagamento: restoredData.meios_pagamento ?? currentProposal.meios_pagamento ?? [],
    forma_pagamento_tipo:
      restoredData.forma_pagamento_tipo ?? currentProposal.forma_pagamento_tipo ?? '',
    forma_pagamento_detalhe:
      restoredData.forma_pagamento_detalhe ?? currentProposal.forma_pagamento_detalhe ?? '',
    parcelas_json: parcelasJsonRestauradas,
    condicoes_garantia_texto:
      restoredData.condicoes_garantia_texto ?? currentProposal.condicoes_garantia_texto ?? '',
    observacoes_padrao_texto:
      restoredData.observacoes_padrao_texto ?? currentProposal.observacoes_padrao_texto ?? '',
    prazo_execucao: restoredData.prazo_execucao ?? currentProposal.prazo_execucao ?? '',
    prazos_agrupamento:
      restoredData.prazos_agrupamento ?? currentProposal.prazos_agrupamento ?? 'ambiente',
    prazos_por_grupo: restoredData.prazos_por_grupo ?? currentProposal.prazos_por_grupo ?? null,
    ocultar_valores_servicos:
      restoredData.ocultar_valores_servicos ?? currentProposal.ocultar_valores_servicos ?? false,
    public_token:
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID().replace(/-/g, '')
        : Math.random().toString(36).substring(2) + Date.now().toString(36),
  }

  const createdProposal = await pb.collection('proposals').create<ProposalModel>(proposalPayload, {
    expand: 'cliente,orcamento_origem,vendedor',
  })

  // 5. Salvar o snapshot da nova versão restaurada na coleção proposal_versions
  await saveProposalVersionSnapshot({
    proposalId: createdProposal.id,
    version: newVer,
    proposalNumber: currentProposal.numero,
    proposalData: proposalPayload,
    items: flatSavedItems,
    totalValue: finalRestoredValue,
    userId,
    observation: `Restauração a partir da versão ${sourceVersionRecord.versao}`,
  })

  return {
    newProposal: createdProposal,
    newVersion: newVer,
  }
}

/**
 * Executa o procedimento PASSO 1 e PASSO 2 solicitado pelo usuário:
 * PASSO 1: Arquiva/persiste a versão antiga completa (snapshot imutável no Hall de Versões).
 * PASSO 2: Duplica o quote com novos quote_items independentes, atualiza a proposta mantendo
 * o MESMO número ({numero}), incrementa a versão (ex: 1.0 -> 1.1) e registra o histórico.
 */
/**
 * Executa o fluxo de geração de nova variação de projeto:
 * - A versão atual permanece intacta como registro vivo e autônomo na listagem de propostas
 * - Cria um NOVO registro em `proposals` com o MESMO número ({numero}), versão incrementada (ex: 1.1),
 *   sua própria quote, quote_items, status e valores próprios independentes.
 * - Também salva snapshot em proposal_versions para rastreabilidade de auditoria.
 * Ambas as versões ficam vivas, ativas e editáveis lado a lado na listagem.
 */
/**
 * Cria uma nova variação da proposta diretamente através do endpoint atômico do backend pb_hooks.
 * Executa todo o fork no servidor (leitura de itens, cópia de quote, gravação de snapshot e novo registro em proposals).
 * A proposta original NUNCA é tocada e nenhuma falha cai em fallback PATCH.
 */
export interface CreateProposalVariationParams {
  sourceProposalId: string
  nextVersion?: string
  userId?: string
  userName?: string
  customFormData?: Partial<ProposalModel>
  customEnvironments?: any[]
  customTotalGeral?: number
}

export interface CreateProposalVariationResult {
  proposal: ProposalModel
  quoteId: string
  originalVersion: string
  nextVersion: string
  itemsCount: number
  totalValue: number
}

/**
 * CORREÇÃO 1: Criação de Nova Variação 100% no cliente via SDK PocketBase.
 * Segue estritamente os passos requeridos:
 * 1. Lê a proposta original e seus itens: pb.collection('quote_items').getFullList({ filter: 'orcamento = "<quote da proposta>"' })
 *    Se falhar ou vier vazio enquanto a proposta tem itens, ABORTA com alerta claro "Não foi possível copiar os itens da versão anterior".
 * 2. pb.collection('quotes').create(...) com o MESMO número base e versão incrementada (ex: 1.6 -> 1.7),
 *    copiando cliente, condições, observações; vendedor = pb.authStore.model?.id.
 * 3. Clona cada item em quote_items vinculado à nova quote id.
 * 4. pb.collection('proposals').create(...) apontando para a nova quote, mesmo número, versão nova — a proposta original NUNCA é atualizada.
 * 5. Retorna o novo registro criado com itens clonados e valor recalculado.
 */
export async function createProposalVariation(
  params: CreateProposalVariationParams,
): Promise<CreateProposalVariationResult> {
  const {
    sourceProposalId,
    nextVersion: explicitNextVersion,
    userId: explicitUserId,
    userName,
    customFormData,
    customEnvironments,
    customTotalGeral,
  } = params

  if (!sourceProposalId) {
    throw new Error('ID da proposta de origem é obrigatório.')
  }

  // 1. Ler proposta original
  const originalProposal = await pb.collection('proposals').getOne<ProposalModel>(sourceProposalId)
  if (!originalProposal) {
    throw new Error('Proposta original não encontrada no banco de dados.')
  }

  const originalQuoteId = originalProposal.orcamento_origem || ''
  let originalQuote: any = null
  if (originalQuoteId) {
    try {
      originalQuote = await pb.collection('quotes').getOne(originalQuoteId)
    } catch (err) {
      console.warn('Quote original não encontrada pelo ID direto:', err)
    }
  }

  // Determinar a maior versão entre os irmãos para incremento correto
  let highestVersion = originalProposal.versao || '1.0'
  try {
    const siblings = await listSiblingProposalVersions(originalProposal.numero, true)
    for (const sib of siblings) {
      const vSib = sib.versao || '1.0'
      const partsSib = vSib.split('.')
      const partsHigh = highestVersion.split('.')
      const majorSib = parseInt(partsSib[0], 10) || 1
      const minorSib = parseInt(partsSib[1], 10) || 0
      const majorHigh = parseInt(partsHigh[0], 10) || 1
      const minorHigh = parseInt(partsHigh[1], 10) || 0
      if (majorSib > majorHigh || (majorSib === majorHigh && minorSib > minorHigh)) {
        highestVersion = vSib
      }
    }
  } catch (_) {
    // Mantém originalProposal.versao
  }

  const targetVersion = explicitNextVersion || incrementVersion(highestVersion)

  // 1.1 Ler itens da quote original
  let sourceQuoteItems: any[] = []
  if (originalQuoteId) {
    try {
      sourceQuoteItems = await pb.collection('quote_items').getFullList({
        filter: `orcamento = "${originalQuoteId}"`,
        sort: 'created',
      })
    } catch (err) {
      console.error('Falha ao buscar itens da quote original:', err)
      throw new Error('Não foi possível copiar os itens da versão anterior')
    }
  }

  // Se a quote direta não retornou itens mas temos snapshot prévio da versão original
  if (sourceQuoteItems.length === 0) {
    try {
      const snapRec = await pb
        .collection('proposal_versions')
        .getFirstListItem(
          `proposta = "${sourceProposalId}" && versao = "${originalProposal.versao || '1.0'}"`,
        )
      if (snapRec && Array.isArray(snapRec.snapshot_itens) && snapRec.snapshot_itens.length > 0) {
        sourceQuoteItems = snapRec.snapshot_itens
      }
    } catch (_) {
      /* intentionally ignored */
    }
  }

  // Se o formulário atual passou alterações customizadas (ambientes e itens editados na tela antes do clique)
  const formItemsList: any[] = []
  if (Array.isArray(customEnvironments) && customEnvironments.length > 0) {
    for (const env of customEnvironments) {
      // Itens diretos do ambiente (sistema opcional / livre por ambiente)
      for (const it of env?.directItems || []) {
        const hasContent =
          (it.nome && it.nome.trim() !== '') ||
          it.produtoId ||
          (it.preco && Number(it.preco) > 0) ||
          (it.subtotal && Number(it.subtotal) > 0)
        if (hasContent) {
          formItemsList.push({
            ambiente: env.nome || 'Geral',
            grupo_nome: it.sistema_nome || 'Geral',
            sistema_id: it.sistema_id || null,
            sistema_nome: it.sistema_nome || '',
            produto: it.produtoId || null,
            nome_item: it.nome || '',
            quantidade: Number(it.quantidade) || 1,
            preco_unitario: Number(it.preco) || 0,
            desconto_percentual: Number(it.desconto) || 0,
            subtotal: Number(it.subtotal) || (Number(it.preco) || 0) * (Number(it.quantidade) || 1),
            tipo_item: it.tipo || 'produto',
          })
        }
      }

      // Itens agrupados por sistema (fluxo estruturado existente)
      for (const sys of env?.systems || []) {
        for (const it of sys?.items || []) {
          const hasContent =
            (it.nome && it.nome.trim() !== '') ||
            it.produtoId ||
            (it.preco && Number(it.preco) > 0) ||
            (it.subtotal && Number(it.subtotal) > 0)
          if (hasContent) {
            formItemsList.push({
              ambiente: env.nome || 'Geral',
              grupo_nome: sys.sistemaNome || it.sistema_nome || 'Geral',
              sistema_id: sys.sistemaId || it.sistema_id || null,
              sistema_nome: sys.sistemaNome || it.sistema_nome || '',
              produto: it.produtoId || null,
              nome_item: it.nome || '',
              quantidade: Number(it.quantidade) || 1,
              preco_unitario: Number(it.preco) || 0,
              desconto_percentual: Number(it.desconto) || 0,
              subtotal:
                Number(it.subtotal) || (Number(it.preco) || 0) * (Number(it.quantidade) || 1),
              tipo_item: it.tipo || 'produto',
            })
          }
        }
      }
    }
  }

  // Decidir lista de itens a clonar: se o usuário editou na tela, usa formItemsList; caso contrário usa itens da quote do banco
  let itemsToClone: any[] = []
  if (formItemsList.length > 0) {
    itemsToClone = formItemsList
  } else if (sourceQuoteItems.length > 0) {
    itemsToClone = sourceQuoteItems.map((it) => ({
      ambiente: it.ambiente || 'Geral',
      grupo_nome: it.grupo_nome || it.sistema_nome || 'Geral',
      sistema_id: it.sistema_id || null,
      sistema_nome: it.sistema_nome || it.grupo_nome || '',
      produto: it.produto || it.produtoId || null,
      nome_item: it.nome_item || it.nome || '',
      quantidade: Number(it.quantidade) || 1,
      preco_unitario: Number(it.preco_unitario !== undefined ? it.preco_unitario : it.preco) || 0,
      desconto_percentual:
        Number(it.desconto_percentual !== undefined ? it.desconto_percentual : it.desconto) || 0,
      subtotal: Number(it.subtotal) || 0,
      tipo_item: it.tipo_item || it.tipo || 'produto',
    }))
  }

  // REGRA LITERAL: Se falhar ou vier vazio enquanto a proposta tem itens, ABORTAR com alerta claro
  // (nunca criar documento vazio).
  const originalHadValueOrItems =
    (originalProposal.valor && Number(originalProposal.valor) > 0) ||
    sourceQuoteItems.length > 0 ||
    formItemsList.length > 0

  if (itemsToClone.length === 0 && originalHadValueOrItems) {
    throw new Error('Não foi possível copiar os itens da versão anterior')
  }

  // 2. Criar quotes com o MESMO número base e versão incrementada (ex: 1.6 -> 1.7), copiando cliente, condições, observações; vendedor = pb.authStore.model?.id
  const authUserId = pb.authStore.model?.id || explicitUserId || originalProposal.vendedor || null

  const newQuotePayload: any = {
    numero: originalProposal.numero,
    versao: targetVersion,
    cliente: customFormData?.cliente || originalProposal.cliente || originalQuote?.cliente || '',
    ambiente:
      customFormData?.descricao || originalProposal.descricao || originalQuote?.ambiente || 'Geral',
    data_emissao:
      customFormData?.data ||
      originalProposal.data ||
      originalQuote?.data_emissao ||
      new Date().toISOString().slice(0, 10),
    validade:
      customFormData?.validade ||
      originalProposal.validade ||
      originalQuote?.validade ||
      new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
    status: 'Rascunho',
    vendedor: authUserId,
    observacoes:
      customFormData?.observacoes_padrao_texto ??
      originalProposal.observacoes_padrao_texto ??
      originalQuote?.observacoes ??
      '',
    meios_pagamento: customFormData?.meios_pagamento ??
      originalProposal.meios_pagamento ??
      originalQuote?.meios_pagamento ?? ['Boleto', 'Transferência Bancária'],
    forma_pagamento_tipo:
      customFormData?.forma_pagamento_tipo ||
      originalProposal.forma_pagamento_tipo ||
      originalQuote?.forma_pagamento_tipo ||
      'Sinal (30% a 50%) + Parcelas (2 a 5)',
    forma_pagamento_detalhe:
      customFormData?.forma_pagamento_detalhe ??
      originalProposal.forma_pagamento_detalhe ??
      originalQuote?.forma_pagamento_detalhe ??
      '',
    contato_aos_cuidados:
      customFormData?.contato_aos_cuidados ??
      originalProposal.contato_aos_cuidados ??
      originalQuote?.contato_aos_cuidados ??
      '',
    prazo_execucao:
      customFormData?.prazo_execucao ??
      originalProposal.prazo_execucao ??
      originalQuote?.prazo_execucao ??
      '',
    prazos_agrupamento:
      customFormData?.prazos_agrupamento ??
      originalProposal.prazos_agrupamento ??
      (originalQuote as any)?.prazos_agrupamento ??
      'ambiente',
    prazos_por_grupo:
      customFormData?.prazos_por_grupo ??
      originalProposal.prazos_por_grupo ??
      (originalQuote as any)?.prazos_por_grupo ??
      null,
  }

  const newQuote = await pb.collection('quotes').create(newQuotePayload)
  const newQuoteId = newQuote.id

  // 3. Clonar cada item em quote_items vinculado à nova quote id
  const clonedItems: any[] = []
  let calculatedTotal = 0

  for (const it of itemsToClone) {
    const pu = Number(it.preco_unitario) || 0
    const qtd = Number(it.quantidade) || 1
    const desc = Number(it.desconto_percentual) || 0
    const subtotal =
      it.subtotal !== undefined && Number(it.subtotal) > 0
        ? Number(it.subtotal)
        : pu * qtd * (1 - desc / 100)

    calculatedTotal += subtotal

    const createdQi = await pb.collection('quote_items').create({
      orcamento: newQuoteId,
      ambiente: it.ambiente || 'Geral',
      grupo_nome: it.grupo_nome || it.sistema_nome || 'Geral',
      sistema_id: it.sistema_id || null,
      sistema_nome: it.sistema_nome || it.grupo_nome || '',
      produto: it.produto || null,
      nome_item: it.nome_item || '',
      quantidade: qtd,
      preco_unitario: pu,
      desconto_percentual: desc,
      subtotal: subtotal,
      tipo_item: it.tipo_item || 'produto',
    })

    clonedItems.push(createdQi)
  }

  // Se tínhamos itens mas nenhum foi clonado, aborta
  if (itemsToClone.length > 0 && clonedItems.length === 0) {
    try {
      await pb.collection('quotes').delete(newQuoteId)
    } catch {
      /* intentionally ignored */
    }
    throw new Error('Não foi possível copiar os itens da versão anterior')
  }

  const finalTotalValue =
    clonedItems.length > 0
      ? calculatedTotal
      : customTotalGeral && customTotalGeral > 0
        ? customTotalGeral
        : Number(originalProposal.valor) || 0

  // 4. pb.collection('proposals').create(...) apontando para a nova quote, mesmo número, versão nova
  // A proposta original NUNCA é atualizada (nenhum PATCH/update na origem dentro deste fluxo).
  const existingHistory = Array.isArray(originalProposal.historico_versoes)
    ? [...originalProposal.historico_versoes]
    : []

  const hasOldInHist = existingHistory.some((h) => h.versao === (originalProposal.versao || '1.0'))
  if (!hasOldInHist) {
    existingHistory.push({
      versao: originalProposal.versao || '1.0',
      data_alteracao: originalProposal.updated || new Date().toISOString(),
      descricao_resumo: `Versão ${originalProposal.versao || '1.0'} original`,
      valor: Number(originalProposal.valor) || 0,
      numero: originalProposal.numero,
    })
  }

  existingHistory.unshift({
    versao: targetVersion,
    data_alteracao: new Date().toISOString(),
    usuario: authUserId,
    usuario_nome: userName || pb.authStore.model?.name || pb.authStore.model?.email || '',
    descricao_resumo: `Versão ${targetVersion} gerada a partir da ver ${originalProposal.versao || '1.0'}`,
    valor: finalTotalValue,
    numero: originalProposal.numero,
  })

  const newProposalPayload: any = {
    numero: originalProposal.numero,
    versao: targetVersion,
    historico_versoes: existingHistory,
    proposta_pai: originalProposal.id,
    cliente: customFormData?.cliente || originalProposal.cliente,
    endereco_execucao:
      customFormData?.endereco_execucao || originalProposal.endereco_execucao || null,
    descricao: customFormData?.descricao || originalProposal.descricao,
    valor: finalTotalValue,
    data: customFormData?.data || originalProposal.data || new Date().toISOString().slice(0, 10),
    validade:
      customFormData?.validade ||
      originalProposal.validade ||
      new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
    status: 'Rascunho',
    orcamento_origem: newQuoteId,
    contato_aos_cuidados:
      customFormData?.contato_aos_cuidados ?? originalProposal.contato_aos_cuidados ?? '',
    vendedor: authUserId,
    meios_pagamento: customFormData?.meios_pagamento ??
      originalProposal.meios_pagamento ?? ['Boleto', 'Transferência Bancária'],
    forma_pagamento_tipo:
      customFormData?.forma_pagamento_tipo ||
      originalProposal.forma_pagamento_tipo ||
      'Sinal (30% a 50%) + Parcelas (2 a 5)',
    forma_pagamento_detalhe:
      customFormData?.forma_pagamento_detalhe ?? originalProposal.forma_pagamento_detalhe ?? '',
    condicoes_garantia_texto:
      customFormData?.condicoes_garantia_texto ?? originalProposal.condicoes_garantia_texto ?? '',
    observacoes_padrao_texto:
      customFormData?.observacoes_padrao_texto ?? originalProposal.observacoes_padrao_texto ?? '',
    prazo_execucao: customFormData?.prazo_execucao ?? originalProposal.prazo_execucao ?? '',
    prazos_agrupamento:
      customFormData?.prazos_agrupamento ?? originalProposal.prazos_agrupamento ?? 'ambiente',
    prazos_por_grupo: customFormData?.prazos_por_grupo ?? originalProposal.prazos_por_grupo ?? null,
    ocultar_valores_servicos:
      customFormData?.ocultar_valores_servicos ??
      originalProposal.ocultar_valores_servicos ??
      false,
    desconto_servicos_valor:
      customFormData?.desconto_servicos_valor ?? originalProposal.desconto_servicos_valor ?? 0,
    desconto_servicos_tipo:
      customFormData?.desconto_servicos_tipo ??
      originalProposal.desconto_servicos_tipo ??
      'percentual',
    desconto_materiais_valor:
      customFormData?.desconto_materiais_valor ?? originalProposal.desconto_materiais_valor ?? 0,
    desconto_materiais_tipo:
      customFormData?.desconto_materiais_tipo ??
      originalProposal.desconto_materiais_tipo ??
      'percentual',
    frete: customFormData?.frete ?? originalProposal.frete ?? 0,
    parcelas_json: resolveParcelasJsonForProposal({
      forma_pagamento_tipo:
        customFormData?.forma_pagamento_tipo || originalProposal.forma_pagamento_tipo || '',
      forma_pagamento_detalhe:
        customFormData?.forma_pagamento_detalhe ?? originalProposal.forma_pagamento_detalhe ?? '',
      valor: finalTotalValue,
      parcelas_json: customFormData?.parcelas_json ?? originalProposal.parcelas_json ?? [],
    }),
    public_token:
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID().replace(/-/g, '')
        : Math.random().toString(36).substring(2) + Date.now().toString(36),
  }

  const createdProposal = await pb
    .collection('proposals')
    .create<ProposalModel>(newProposalPayload, {
      expand: 'cliente,orcamento_origem,vendedor',
    })

  // Salvar snapshot na coleção proposal_versions para rastreabilidade
  try {
    await saveProposalVersionSnapshot({
      proposalId: createdProposal.id,
      version: targetVersion,
      proposalNumber: originalProposal.numero,
      proposalData: newProposalPayload,
      items: clonedItems,
      totalValue: finalTotalValue,
      userId: authUserId || undefined,
      observation: `Variação ${targetVersion} gerada diretamente via SDK`,
    })
  } catch (snapErr) {
    console.warn('Aviso ao gravar snapshot da versão:', snapErr)
  }

  return {
    proposal: createdProposal,
    quoteId: newQuoteId,
    originalVersion: originalProposal.versao || '1.0',
    nextVersion: targetVersion,
    itemsCount: clonedItems.length,
    totalValue: finalTotalValue,
  }
}

/**
 * Descarta uma variação de proposta.
 * Marca com status "Descartada" em vez de exclusão física, preservando dados para auditoria.
 * Versões descartadas são ocultadas da listagem padrão por default e não contam para numeração.
 */
export async function discardProposalVersion(proposalId: string): Promise<ProposalModel> {
  return await pb.collection('proposals').update<ProposalModel>(proposalId, {
    status: 'Descartada',
  })
}

/**
 * Busca todas as versões vivas de um mesmo número de proposta (variações do mesmo projeto).
 */
export async function listSiblingProposalVersions(
  proposalNumber: string,
  includeDiscarded: boolean = false,
): Promise<ProposalModel[]> {
  if (!proposalNumber) return []
  try {
    const filter = includeDiscarded
      ? `numero = "${proposalNumber}"`
      : `numero = "${proposalNumber}" && status != "Descartada"`
    return await pb.collection('proposals').getFullList<ProposalModel>({
      filter,
      sort: '-created',
      expand: 'cliente,orcamento_origem,vendedor',
    })
  } catch (err) {
    console.error('Erro ao buscar versões irmãs da proposta:', err)
    return []
  }
}
