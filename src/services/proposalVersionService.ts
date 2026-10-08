import pb from '@/lib/pocketbase/client'
import { ProposalModel, ProposalVersionRecord, CustomerModel } from '@/types/erp'
import { incrementVersion } from './proposalNumberService'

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
      restoredData.forma_pagamento_detalhe || currentProposal.forma_pagamento_detalhe || '',
    contato_aos_cuidados:
      restoredData.contato_aos_cuidados || currentProposal.contato_aos_cuidados || '',
    prazo_execucao: restoredData.prazo_execucao || currentProposal.prazo_execucao || '',
  }

  const createdQuote = await pb.collection('quotes').create(newQuotePayload)
  const newQuoteId = createdQuote.id

  // 2. Criar quote_items vinculados à nova quote
  const flatSavedItems: any[] = []
  let calculatedRestoredTotal = 0

  for (const it of restoredItems) {
    const pu = Number(it.preco_unitario !== undefined ? it.preco_unitario : it.preco) || 0
    const qtd = Number(it.quantidade) || 1
    const desc =
      Number(it.desconto_percentual !== undefined ? it.desconto_percentual : it.desconto) || 0
    const subtotal =
      it.subtotal !== undefined && Number(it.subtotal) > 0
        ? Number(it.subtotal)
        : pu * qtd * (1 - desc / 100)

    calculatedRestoredTotal += subtotal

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

  const finalRestoredValue = flatSavedItems.length > 0 ? calculatedRestoredTotal : restoredValue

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
    condicoes_garantia_texto:
      restoredData.condicoes_garantia_texto ?? currentProposal.condicoes_garantia_texto ?? '',
    observacoes_padrao_texto:
      restoredData.observacoes_padrao_texto ?? currentProposal.observacoes_padrao_texto ?? '',
    prazo_execucao: restoredData.prazo_execucao ?? currentProposal.prazo_execucao ?? '',
    ocultar_valores_servicos:
      restoredData.ocultar_valores_servicos ?? currentProposal.ocultar_valores_servicos ?? false,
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
export async function createProposalVariationEndpoint(proposalId: string): Promise<{
  ok: boolean
  message: string
  proposal: ProposalModel
  next_version: string
  original_version: string
  items_copied: number
}> {
  if (!proposalId) {
    throw new Error('ID da proposta é obrigatório para gerar variação.')
  }

  const response = await pb.send<{
    ok: boolean
    message: string
    proposal: ProposalModel
    next_version: string
    original_version: string
    items_copied: number
  }>(`/backend/v1/rd/propostas/${proposalId}/variacao`, {
    method: 'POST',
  })

  if (!response || !response.proposal) {
    throw new Error('Resposta inválida do servidor ao criar variação da proposta.')
  }

  return response
}

export async function archiveOldAndAdvanceNewVersion(params: {
  proposalId: string
  proposalNumber: string
  currentVersion: string
  nextVersion: string
  oldProposalData: any
  oldItems: any[]
  oldTotalValue: number
  newFormData: any
  newEnvironments: any[]
  newTotalGeral?: number
  userId?: string
  userName?: string
  observation?: string
}): Promise<{
  archivedVersion: string
  newVersion: string
  proposal: ProposalModel
  quoteId: string
}> {
  const {
    proposalId,
    proposalNumber,
    currentVersion,
    nextVersion,
    oldProposalData,
    oldItems,
    oldTotalValue,
    newFormData,
    newEnvironments,
    newTotalGeral,
    userId,
    userName,
    observation,
  } = params

  // Se chamado em contexto de fallback mas o caller quiser criar diretamente no client, respeitar.
  // 1. Tentar primeiro via endpoint atômico do servidor
  try {
    const endpResult = await createProposalVariationEndpoint(proposalId)
    if (endpResult && endpResult.proposal) {
      return {
        archivedVersion: endpResult.original_version || currentVersion,
        newVersion: endpResult.next_version || nextVersion,
        proposal: endpResult.proposal,
        quoteId: endpResult.proposal.orcamento_origem || '',
      }
    }
  } catch (errEndp: any) {
    console.warn(
      '[archiveOldAndAdvanceNewVersion] Endpoint atômico indisponível ou falhou, prosseguindo com criação client-side robusta...',
      errEndp?.message || errEndp,
    )
  }

  // 1. CARREGAR FONTE DA VERDADE DO BANCO DA PROPOSTA ORIGINAL E DOS SEUS QUOTE_ITEMS
  let dbOriginalProposal: any = null
  let dbOriginalQuote: any = null
  let dbOriginalItems: any[] = []

  try {
    dbOriginalProposal = await pb.collection('proposals').getOne(proposalId)
  } catch (err) {
    console.warn('Não foi possível obter proposta original do banco:', err)
  }

  // Se a busca direta por ID falhar, tentar buscar pelo número da proposta no banco
  if (!dbOriginalProposal && proposalNumber) {
    try {
      dbOriginalProposal = await pb
        .collection('proposals')
        .getFirstListItem(`numero = "${proposalNumber}"`)
    } catch {
      /* intentionally ignored */
    }
  }

  const quoteOrigemId =
    dbOriginalProposal?.orcamento_origem ||
    oldProposalData?.orcamento_origem ||
    newFormData?.orcamento_origem

  if (quoteOrigemId) {
    try {
      dbOriginalQuote = await pb.collection('quotes').getOne(quoteOrigemId)
    } catch (err) {
      console.warn('Não foi possível obter quote original do banco:', err)
    }

    try {
      const fetchedItems = await pb.collection('quote_items').getFullList({
        filter: `orcamento = "${quoteOrigemId}"`,
        sort: 'created',
      })
      if (fetchedItems && fetchedItems.length > 0) {
        dbOriginalItems = fetchedItems
      }
    } catch (err) {
      console.warn('Não foi possível buscar quote_items originais do banco:', err)
    }
  }

  // Se ainda não encontrou itens pela quote direta, tentar buscar quotes irmãs do mesmo número de proposta
  if (dbOriginalItems.length === 0 && proposalNumber) {
    try {
      const siblingQuotes = await pb.collection('quotes').getFullList({
        filter: `numero = "${proposalNumber}"`,
        sort: '-created',
      })
      for (const sq of siblingQuotes) {
        try {
          const sqItems = await pb.collection('quote_items').getFullList({
            filter: `orcamento = "${sq.id}"`,
            sort: 'created',
          })
          const hasValid = sqItems.some(
            (it: any) => (it.nome_item || '').trim() !== '' || (it.subtotal || 0) > 0,
          )
          if (hasValid) {
            dbOriginalItems = sqItems
            if (!dbOriginalQuote) dbOriginalQuote = sq
            break
          }
        } catch {
          /* intentionally ignored */
        }
      }
    } catch {
      /* intentionally ignored */
    }
  }

  // Se dbOriginalItems estiver vazio mas tivermos em snapshot_itens em proposal_versions da versão anterior
  if (dbOriginalItems.length === 0) {
    try {
      const snapRec = await pb
        .collection('proposal_versions')
        .getFirstListItem(`proposta = "${proposalId}" && versao = "${currentVersion}"`)
      if (snapRec && Array.isArray(snapRec.snapshot_itens) && snapRec.snapshot_itens.length > 0) {
        dbOriginalItems = snapRec.snapshot_itens
      }
    } catch (_) {
      // Ignora se não houver snapshot prévio
    }
  }

  // Se ainda estiver vazio, tentar buscar snapshot em proposal_versions pelo número da proposta
  if (dbOriginalItems.length === 0 && proposalNumber) {
    try {
      const snapList = await pb.collection('proposal_versions').getFullList({
        filter: `numero = "${proposalNumber}"`,
        sort: '-created',
      })
      for (const s of snapList) {
        if (Array.isArray(s.snapshot_itens) && s.snapshot_itens.length > 0) {
          dbOriginalItems = s.snapshot_itens
          break
        }
      }
    } catch {
      /* intentionally ignored */
    }
  }

  // Fonte consolidada de itens da versão original
  const consolidatedOldItems: any[] =
    dbOriginalItems.length > 0
      ? dbOriginalItems
      : Array.isArray(oldItems) && oldItems.length > 0
        ? oldItems
        : []

  // Calcular valor consolidado da versão anterior
  const calculatedOldTotal =
    consolidatedOldItems.length > 0
      ? consolidatedOldItems.reduce((acc, it) => acc + (Number(it.subtotal) || 0), 0)
      : dbOriginalProposal?.valor || oldTotalValue || 0

  // 2. Snapshot da versão anterior em proposal_versions (preservação de histórico fiel)
  await saveProposalVersionSnapshot({
    proposalId,
    version: currentVersion,
    proposalNumber,
    proposalData: {
      ...(dbOriginalProposal || {}),
      ...(oldProposalData || {}),
    },
    items: consolidatedOldItems,
    totalValue: calculatedOldTotal,
    userId,
    observation: observation || `Versão ${currentVersion} preservada antes de gerar ${nextVersion}`,
  })

  // 3. DEFINIR ITENS PARA A NOVA VERSÃO:
  // Se o estado de environments do formulário tiver itens válidos (ao menos 1 com nome ou produto ou valor),
  // significa que o usuário estava editando e queremos usar as alterações dele.
  // SE O ESTADO ESTIVER VAZIO OU SEM ITENS VÁLIDOS, usar obrigatoriamente os itens do banco da versão original.
  const formItemsList: any[] = []
  if (Array.isArray(newEnvironments)) {
    for (const env of newEnvironments) {
      for (const sys of env?.systems || []) {
        for (const it of sys?.items || []) {
          // Checar se é um item válido e não vazio
          const hasContent =
            (it.nome && it.nome.trim() !== '') ||
            it.produtoId ||
            (it.preco && Number(it.preco) > 0) ||
            (it.subtotal && Number(it.subtotal) > 0)
          if (hasContent) {
            formItemsList.push({
              ambiente: env.nome || 'Geral',
              grupo_nome: sys.sistemaNome || 'Geral',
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

  // Decidir itens a salvar na nova quote
  let itemsToCreate: any[] = []
  if (formItemsList.length > 0) {
    itemsToCreate = formItemsList
  } else if (consolidatedOldItems.length > 0) {
    // Fallback obrigatório do banco original
    itemsToCreate = consolidatedOldItems.map((it) => ({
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

  // 4. SEGURANÇA EXTRA:
  // Se a versão original tinha itens mas não conseguimos nenhum item para gravar na nova versão, abortar.
  if (itemsToCreate.length === 0 && consolidatedOldItems.length > 0) {
    throw new Error('Não foi possível copiar os itens da versão anterior')
  }

  // 5. CONSOLIDAR DADOS DO FORMULÁRIO COM O BANCO DA PROPOSTA ORIGINAL (SE FORMDATA VIER VAZIO/INCOMPLETO)
  const resolvedCliente =
    newFormData?.cliente ||
    dbOriginalProposal?.cliente ||
    oldProposalData?.cliente ||
    dbOriginalQuote?.cliente ||
    ''

  const resolvedDescricao =
    newFormData?.descricao ||
    dbOriginalProposal?.descricao ||
    oldProposalData?.descricao ||
    dbOriginalQuote?.ambiente ||
    'Geral'

  const resolvedData =
    newFormData?.data ||
    dbOriginalProposal?.data ||
    oldProposalData?.data ||
    new Date().toISOString().slice(0, 10)

  const resolvedValidade =
    newFormData?.validade ||
    dbOriginalProposal?.validade ||
    oldProposalData?.validade ||
    new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)

  const resolvedStatus = newFormData?.status || 'Rascunho'

  const resolvedObs =
    newFormData?.observacoes_padrao_texto ??
    dbOriginalProposal?.observacoes_padrao_texto ??
    oldProposalData?.observacoes_padrao_texto ??
    dbOriginalQuote?.observacoes ??
    ''

  const resolvedMeios =
    Array.isArray(newFormData?.meios_pagamento) && newFormData.meios_pagamento.length > 0
      ? newFormData.meios_pagamento
      : Array.isArray(dbOriginalProposal?.meios_pagamento) &&
          dbOriginalProposal.meios_pagamento.length > 0
        ? dbOriginalProposal.meios_pagamento
        : Array.isArray(oldProposalData?.meios_pagamento) &&
            oldProposalData.meios_pagamento.length > 0
          ? oldProposalData.meios_pagamento
          : ['Boleto', 'Transferência Bancária']

  const resolvedFormaTipo =
    newFormData?.forma_pagamento_tipo ||
    dbOriginalProposal?.forma_pagamento_tipo ||
    oldProposalData?.forma_pagamento_tipo ||
    dbOriginalQuote?.forma_pagamento_tipo ||
    '50% Sinal + 50% ao Término'

  const resolvedFormaDetalhe =
    newFormData?.forma_pagamento_detalhe ??
    dbOriginalProposal?.forma_pagamento_detalhe ??
    oldProposalData?.forma_pagamento_detalhe ??
    dbOriginalQuote?.forma_pagamento_detalhe ??
    ''

  const resolvedContato =
    newFormData?.contato_aos_cuidados ??
    dbOriginalProposal?.contato_aos_cuidados ??
    oldProposalData?.contato_aos_cuidados ??
    dbOriginalQuote?.contato_aos_cuidados ??
    ''

  const resolvedPrazo =
    newFormData?.prazo_execucao ??
    dbOriginalProposal?.prazo_execucao ??
    oldProposalData?.prazo_execucao ??
    dbOriginalQuote?.prazo_execucao ??
    ''

  const resolvedGarantia =
    newFormData?.condicoes_garantia_texto ??
    dbOriginalProposal?.condicoes_garantia_texto ??
    oldProposalData?.condicoes_garantia_texto ??
    ''

  const resolvedVendedor =
    newFormData?.vendedor ||
    dbOriginalProposal?.vendedor ||
    oldProposalData?.vendedor ||
    userId ||
    null

  const resolvedOcultarServicos =
    newFormData?.ocultar_valores_servicos ??
    dbOriginalProposal?.ocultar_valores_servicos ??
    oldProposalData?.ocultar_valores_servicos ??
    false

  // 6. CRIAR NOVA QUOTE INDEPENDENTE PARA A NOVA VERSÃO IRMÃ
  const newQuotePayload: any = {
    numero: proposalNumber,
    versao: nextVersion,
    cliente: resolvedCliente,
    ambiente: resolvedDescricao,
    data_emissao: resolvedData,
    validade: resolvedValidade,
    status: resolvedStatus === 'Aceita' ? 'Aprovado' : 'Rascunho',
    vendedor: resolvedVendedor,
    observacoes: resolvedObs,
    meios_pagamento: resolvedMeios,
    forma_pagamento_tipo: resolvedFormaTipo,
    forma_pagamento_detalhe: resolvedFormaDetalhe,
    contato_aos_cuidados: resolvedContato,
    prazo_execucao: resolvedPrazo,
  }

  const createdQuote = await pb.collection('quotes').create(newQuotePayload)
  const newQuoteId = createdQuote.id

  // 7. CRIAR OS QUOTE_ITEMS VINCULADOS À NOVA QUOTE
  const flatSavedItems: any[] = []
  let calculatedNewTotal = 0

  for (const it of itemsToCreate) {
    const pu = Number(it.preco_unitario) || 0
    const qtd = Number(it.quantidade) || 1
    const desc = Number(it.desconto_percentual) || 0
    const subtotal =
      it.subtotal !== undefined && Number(it.subtotal) > 0
        ? Number(it.subtotal)
        : pu * qtd * (1 - desc / 100)

    calculatedNewTotal += subtotal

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

    flatSavedItems.push({
      id: createdQi.id,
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
  }

  // Se nenhum item foi gravado mas a versão original tinha itens, abortar e lançar erro claro
  if (flatSavedItems.length === 0 && consolidatedOldItems.length > 0) {
    // Tentar limpar a quote recém-criada
    try {
      await pb.collection('quotes').delete(newQuoteId)
    } catch {
      /* intentionally ignored */
    }
    throw new Error('Não foi possível copiar os itens da versão anterior')
  }

  // Valor da nova versão deve ser recalculado dos itens efetivamente gravados (soma dos subtotals)
  // Nunca 0 quando há itens gravados
  const finalNewTotal =
    flatSavedItems.length > 0
      ? calculatedNewTotal
      : newTotalGeral && newTotalGeral > 0
        ? newTotalGeral
        : dbOriginalProposal?.valor || oldTotalValue || 0

  // 8. Montar histórico resumido da nova versão
  const existingHistory = Array.isArray(oldProposalData?.historico_versoes)
    ? [...oldProposalData.historico_versoes]
    : Array.isArray(dbOriginalProposal?.historico_versoes)
      ? [...dbOriginalProposal.historico_versoes]
      : []

  const hasOldInHist = existingHistory.some((h) => h.versao === currentVersion)
  if (!hasOldInHist) {
    existingHistory.push({
      versao: currentVersion,
      data_alteracao: new Date().toISOString(),
      descricao_resumo: `Versão ${currentVersion}`,
      valor: calculatedOldTotal,
      numero: proposalNumber,
    })
  }

  existingHistory.unshift({
    versao: nextVersion,
    data_alteracao: new Date().toISOString(),
    usuario: userId,
    usuario_nome: userName,
    descricao_resumo: `Versão ${nextVersion} gerada a partir da ver ${currentVersion}`,
    valor: finalNewTotal,
    numero: proposalNumber,
  })

  // 9. CRIAR NOVO REGISTRO AUTÔNOMO NA COLEÇÃO `proposals`
  const newProposalPayload: any = {
    numero: proposalNumber,
    versao: nextVersion,
    historico_versoes: existingHistory,
    proposta_pai: proposalId,
    cliente: resolvedCliente,
    descricao: resolvedDescricao,
    valor: finalNewTotal,
    data: resolvedData,
    validade: resolvedValidade,
    status: resolvedStatus,
    orcamento_origem: newQuoteId,
    contato_aos_cuidados: resolvedContato,
    vendedor: resolvedVendedor,
    meios_pagamento: resolvedMeios,
    forma_pagamento_tipo: resolvedFormaTipo,
    forma_pagamento_detalhe: resolvedFormaDetalhe,
    condicoes_garantia_texto: resolvedGarantia,
    observacoes_padrao_texto: resolvedObs,
    prazo_execucao: resolvedPrazo,
    ocultar_valores_servicos: resolvedOcultarServicos,
  }

  const createdProposal = await pb
    .collection('proposals')
    .create<ProposalModel>(newProposalPayload, {
      expand: 'cliente,orcamento_origem,vendedor',
    })

  // Salvar snapshot também para a nova versão
  await saveProposalVersionSnapshot({
    proposalId: createdProposal.id,
    version: nextVersion,
    proposalNumber,
    proposalData: newProposalPayload,
    items: flatSavedItems,
    totalValue: finalNewTotal,
    userId,
    observation: `Versão ativa ${nextVersion} gerada em ${new Date().toLocaleDateString('pt-BR')}`,
  })

  return {
    archivedVersion: currentVersion,
    newVersion: nextVersion,
    proposal: createdProposal,
    quoteId: newQuoteId,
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
