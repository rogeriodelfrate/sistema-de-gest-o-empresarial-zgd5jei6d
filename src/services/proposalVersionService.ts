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

  const currentVer = currentProposal.versao || '1.0'
  const newVer = incrementVersion(currentVer)

  const restoredData = sourceVersionRecord.snapshot_proposta || {}
  const restoredItems = sourceVersionRecord.snapshot_itens || []
  const restoredValue =
    sourceVersionRecord.valor_total ?? restoredData.valor ?? currentProposal.valor ?? 0

  // 1. Atualizar histórico resumido em JSON dentro da proposta
  const existingHistory = Array.isArray(currentProposal.historico_versoes)
    ? [...currentProposal.historico_versoes]
    : []

  existingHistory.unshift({
    versao: newVer,
    data_alteracao: new Date().toISOString(),
    usuario: userId,
    usuario_nome: userName,
    descricao_resumo: `Versão ${newVer} gerada por restauração da ver ${sourceVersionRecord.versao}`,
    valor: restoredValue,
    numero: currentProposal.numero,
  })

  // 2. Se a proposta tiver orcamento_origem, atualizar itens no quotes/quote_items
  const quoteId = currentProposal.orcamento_origem
  if (quoteId) {
    try {
      await pb.collection('quotes').update(quoteId, {
        versao: newVer,
        observacoes: restoredData.observacoes_padrao_texto || '',
        meios_pagamento: restoredData.meios_pagamento || [],
        forma_pagamento_tipo: restoredData.forma_pagamento_tipo || '',
        forma_pagamento_detalhe: restoredData.forma_pagamento_detalhe || '',
        contato_aos_cuidados: restoredData.contato_aos_cuidados || '',
        prazo_execucao: restoredData.prazo_execucao || '',
      })

      // Substituir itens de quote_items pelos itens restaurados
      const oldItems = await pb.collection('quote_items').getFullList({
        filter: `orcamento = "${quoteId}"`,
      })
      for (const it of oldItems) {
        await pb.collection('quote_items').delete(it.id)
      }

      for (const it of restoredItems) {
        await pb.collection('quote_items').create({
          orcamento: quoteId,
          ambiente: it.ambiente || 'Geral',
          grupo_nome: it.grupo_nome || it.sistema_nome || 'Geral',
          sistema_id: it.sistema_id || null,
          sistema_nome: it.sistema_nome || it.grupo_nome || '',
          produto: it.produto || null,
          nome_item: it.nome_item || '',
          quantidade: it.quantidade || 1,
          preco_unitario: it.preco_unitario || 0,
          desconto_percentual: it.desconto_percentual || 0,
          subtotal: it.subtotal || 0,
          tipo_item: it.tipo_item || 'produto',
        })
      }
    } catch (qErr) {
      console.warn('Erro ao restaurar quote_items:', qErr)
    }
  }

  // 3. Atualizar a proposta atual com os dados restaurados e nova numeração de versão
  const proposalPayload: any = {
    versao: newVer,
    historico_versoes: existingHistory,
    descricao: restoredData.descricao ?? currentProposal.descricao,
    valor: restoredValue,
    contato_aos_cuidados: restoredData.contato_aos_cuidados ?? currentProposal.contato_aos_cuidados,
    vendedor: restoredData.vendedor ?? currentProposal.vendedor ?? null,
    meios_pagamento: restoredData.meios_pagamento ?? currentProposal.meios_pagamento,
    forma_pagamento_tipo: restoredData.forma_pagamento_tipo ?? currentProposal.forma_pagamento_tipo,
    forma_pagamento_detalhe:
      restoredData.forma_pagamento_detalhe ?? currentProposal.forma_pagamento_detalhe,
    condicoes_garantia_texto:
      restoredData.condicoes_garantia_texto ?? currentProposal.condicoes_garantia_texto,
    observacoes_padrao_texto:
      restoredData.observacoes_padrao_texto ?? currentProposal.observacoes_padrao_texto,
    prazo_execucao: restoredData.prazo_execucao ?? currentProposal.prazo_execucao,
    ocultar_valores_servicos:
      restoredData.ocultar_valores_servicos ?? currentProposal.ocultar_valores_servicos ?? false,
  }

  const updatedProposal = await pb
    .collection('proposals')
    .update<ProposalModel>(currentProposal.id, proposalPayload, {
      expand: 'cliente,orcamento_origem,vendedor',
    })

  // 4. Salvar o snapshot da nova versão restaurada na coleção proposal_versions
  await saveProposalVersionSnapshot({
    proposalId: currentProposal.id,
    version: newVer,
    proposalNumber: currentProposal.numero,
    proposalData: restoredData,
    items: restoredItems,
    totalValue: restoredValue,
    userId,
    observation: `Restauração a partir da versão ${sourceVersionRecord.versao}`,
  })

  return {
    newProposal: updatedProposal,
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
  newTotalGeral: number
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

  // 1. Snapshot da versão anterior em proposal_versions (preservação de histórico)
  await saveProposalVersionSnapshot({
    proposalId,
    version: currentVersion,
    proposalNumber,
    proposalData: oldProposalData,
    items: oldItems,
    totalValue: oldTotalValue,
    userId,
    observation: observation || `Versão ${currentVersion} preservada antes de gerar ${nextVersion}`,
  })

  // 2. Criar nova Quote independente para a nova versão irmã
  const newQuotePayload: any = {
    numero: proposalNumber,
    versao: nextVersion,
    cliente: newFormData.cliente,
    ambiente: newFormData.descricao || 'Geral',
    data_emissao: newFormData.data,
    validade: newFormData.validade,
    status: newFormData.status === 'Aceita' ? 'Aprovado' : 'Rascunho',
    observacoes: newFormData.observacoes_padrao_texto || '',
    meios_pagamento: newFormData.meios_pagamento || [],
    forma_pagamento_tipo: newFormData.forma_pagamento_tipo || '',
    forma_pagamento_detalhe: newFormData.forma_pagamento_detalhe || '',
    contato_aos_cuidados: newFormData.contato_aos_cuidados || '',
    prazo_execucao: newFormData.prazo_execucao || '',
  }

  const createdQuote = await pb.collection('quotes').create(newQuotePayload)
  const newQuoteId = createdQuote.id

  // 3. Criar os quote_items vinculados à nova quote isolada
  const flatSavedItems: any[] = []
  for (const env of newEnvironments) {
    for (const sys of env.systems || []) {
      for (const it of sys.items || []) {
        await pb.collection('quote_items').create({
          orcamento: newQuoteId,
          ambiente: env.nome || 'Geral',
          grupo_nome: sys.sistemaNome || 'Geral',
          sistema_id: sys.sistemaId || it.sistema_id || null,
          sistema_nome: sys.sistemaNome || it.sistema_nome || '',
          produto: it.produtoId || null,
          nome_item: it.nome || '',
          quantidade: it.quantidade || 1,
          preco_unitario: it.preco || 0,
          desconto_percentual: it.desconto || 0,
          subtotal: it.subtotal || 0,
          tipo_item: it.tipo || 'produto',
        })

        flatSavedItems.push({
          orcamento: newQuoteId,
          ambiente: env.nome,
          grupo_nome: sys.sistemaNome,
          sistema_id: sys.sistemaId || it.sistema_id || null,
          sistema_nome: sys.sistemaNome || it.sistema_nome || '',
          produto: it.produtoId || null,
          nome_item: it.nome,
          quantidade: it.quantidade,
          preco_unitario: it.preco,
          desconto_percentual: it.desconto,
          subtotal: it.subtotal,
          tipo_item: it.tipo,
        })
      }
    }
  }

  // 4. Montar histórico resumido da nova versão
  const existingHistory = Array.isArray(oldProposalData.historico_versoes)
    ? [...oldProposalData.historico_versoes]
    : []

  const hasOldInHist = existingHistory.some((h) => h.versao === currentVersion)
  if (!hasOldInHist) {
    existingHistory.push({
      versao: currentVersion,
      data_alteracao: new Date().toISOString(),
      descricao_resumo: `Versão ${currentVersion}`,
      valor: oldTotalValue,
      numero: proposalNumber,
    })
  }

  existingHistory.unshift({
    versao: nextVersion,
    data_alteracao: new Date().toISOString(),
    usuario: userId,
    usuario_nome: userName,
    descricao_resumo: `Versão ${nextVersion} gerada a partir da ver ${currentVersion}`,
    valor: newTotalGeral,
    numero: proposalNumber,
  })

  // 5. CRIAR NOVO REGISTRO AUTÔNOMO NA COLEÇÃO `proposals`
  // A proposta original (proposalId) continua intacta com versao=currentVersion
  // Esta nova proposta recebe seu próprio ID, status independente e valores próprios
  const newProposalPayload: any = {
    numero: proposalNumber,
    versao: nextVersion,
    historico_versoes: existingHistory,
    proposta_pai: proposalId,
    cliente: newFormData.cliente,
    descricao: newFormData.descricao,
    valor: newTotalGeral,
    data: newFormData.data,
    validade: newFormData.validade,
    status: newFormData.status,
    orcamento_origem: newQuoteId,
    contato_aos_cuidados: newFormData.contato_aos_cuidados,
    vendedor: newFormData.vendedor || null,
    meios_pagamento: newFormData.meios_pagamento,
    forma_pagamento_tipo: newFormData.forma_pagamento_tipo,
    forma_pagamento_detalhe: newFormData.forma_pagamento_detalhe,
    condicoes_garantia_texto: newFormData.condicoes_garantia_texto,
    observacoes_padrao_texto: newFormData.observacoes_padrao_texto,
    prazo_execucao: newFormData.prazo_execucao,
    ocultar_valores_servicos: newFormData.ocultar_valores_servicos,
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
    totalValue: newTotalGeral,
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
