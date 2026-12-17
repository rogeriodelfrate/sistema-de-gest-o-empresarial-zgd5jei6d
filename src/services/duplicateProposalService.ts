import pb from '@/lib/pocketbase/client'
import { ProposalModel, QuoteModel, QuoteItemModel, CustomerModel } from '@/types/erp'
import { getNextProposalNumber } from './proposalNumberService'
import { resolveParcelasJsonForProposal } from '@/lib/proposalParcelas'

export interface DuplicateProposalOptions {
  sourceProposalId: string
  newClientId?: string
  customNumber?: string
}

export interface DuplicateProposalResult {
  proposal: ProposalModel
  quoteId: string
  newNumber: string
}

/**
 * Duplica uma proposta existente gerando um NOVO número sequencial automático,
 * versão "1.0", status "Rascunho", novo cliente (ou o mesmo), copiando todos
 * os ambientes, grupos e itens de quote_items, sem financeiro copiado e aceite limpo.
 */
export async function duplicateProposal(
  options: DuplicateProposalOptions,
): Promise<DuplicateProposalResult> {
  const { sourceProposalId, newClientId, customNumber } = options

  // 1. Obter a proposta de origem
  const sourceProp = await pb.collection('proposals').getOne<ProposalModel>(sourceProposalId, {
    expand: 'cliente,orcamento_origem',
  })

  // 2. Definir o cliente final
  const targetClientId = newClientId || sourceProp.cliente || ''

  // Buscar dados do cliente novo (para preencher contato "aos cuidados de" caso troque)
  let contatoCuidados = sourceProp.contato_aos_cuidados || ''
  if (newClientId && newClientId !== sourceProp.cliente) {
    try {
      const newCust = await pb.collection('customers').getOne<CustomerModel>(newClientId)
      contatoCuidados = newCust.contato_nome || ''
    } catch {
      /* intentionally ignored */
    }
  }

  // 3. Determinar o novo número sequencial com base no ano corrente (sem quebrar a sequência)
  const nextNum = customNumber?.trim() || (await getNextProposalNumber())

  // 4. Copiar os itens do orçamento de origem (se houver)
  let sourceQuoteItems: QuoteItemModel[] = []
  if (sourceProp.orcamento_origem) {
    try {
      sourceQuoteItems = await pb.collection('quote_items').getFullList<QuoteItemModel>({
        filter: `orcamento = "${sourceProp.orcamento_origem}"`,
        sort: 'created',
      })
    } catch (e) {
      console.warn('Erro ao carregar itens da proposta de origem:', e)
    }
  }

  // 5. Criar novo registro de quote correspondente (unificado)
  const newQuotePayload = {
    numero: nextNum,
    cliente: targetClientId,
    ambiente: sourceProp.descricao || 'Geral',
    data_emissao: new Date().toISOString().slice(0, 10),
    validade: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
    status: 'Rascunho',
    versao: '1.0',
    historico_versoes: [],
    observacoes: sourceProp.observacoes_padrao_texto || '',
    meios_pagamento: sourceProp.meios_pagamento || ['Boleto', 'Transferência Bancária'],
    forma_pagamento_tipo: sourceProp.forma_pagamento_tipo || '50% Sinal + 50% ao Término',
    forma_pagamento_detalhe: sourceProp.forma_pagamento_detalhe || '',
    contato_aos_cuidados: contatoCuidados,
    prazo_execucao: sourceProp.prazo_execucao || '',
    prazos_agrupamento: sourceProp.prazos_agrupamento || 'ambiente',
    prazos_por_grupo: sourceProp.prazos_por_grupo || null,
    desconto_servicos_valor: sourceProp.desconto_servicos_valor || 0,
    desconto_servicos_tipo: sourceProp.desconto_servicos_tipo || 'percentual',
    desconto_materiais_valor: sourceProp.desconto_materiais_valor || 0,
    desconto_materiais_tipo: sourceProp.desconto_materiais_tipo || 'percentual',
  }

  const createdQuote = await pb.collection('quotes').create<QuoteModel>(newQuotePayload)

  // 6. Replicar todos os quote_items para a nova quote
  for (const item of sourceQuoteItems) {
    await pb.collection('quote_items').create({
      orcamento: createdQuote.id,
      ambiente: item.ambiente || 'Geral',
      grupo_nome: item.grupo_nome || 'Geral',
      produto: item.produto || null,
      nome_item: item.nome_item || '',
      quantidade: item.quantidade || 1,
      preco_unitario: item.preco_unitario || 0,
      desconto_percentual: item.desconto_percentual || 0,
      subtotal: item.subtotal || 0,
      tipo_item: item.tipo_item || 'produto',
    })
  }

  // 7. Criar novo registro de proposals
  const newProposalPayload = {
    numero: nextNum,
    versao: '1.0',
    historico_versoes: [
      {
        versao: '1.0',
        data_alteracao: new Date().toISOString(),
        descricao_resumo: `Duplicado a partir da proposta ${sourceProp.numero || ''}`,
      },
    ],
    cliente: targetClientId,
    endereco_execucao:
      targetClientId === sourceProp.cliente ? sourceProp.endereco_execucao || null : null,
    descricao: sourceProp.descricao
      ? `${sourceProp.descricao} (Cópia)`
      : 'Proposta Comercial (Cópia)',
    valor: sourceProp.valor || 0,
    data: new Date().toISOString().slice(0, 10),
    validade: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10),
    status: 'Rascunho' as const, // Status inicial sempre Rascunho
    orcamento_origem: createdQuote.id,
    contato_aos_cuidados: contatoCuidados,
    meios_pagamento: sourceProp.meios_pagamento,
    forma_pagamento_tipo: sourceProp.forma_pagamento_tipo,
    forma_pagamento_detalhe: sourceProp.forma_pagamento_detalhe,
    // REGRA ESTRUTURAL (Sinal + Parcelas): copiar parcelas_json da origem ou derivar
    // da condição gravada (v0.0.1062) — nunca duplicar proposta sem o parcelamento.
    parcelas_json: resolveParcelasJsonForProposal({
      forma_pagamento_tipo: sourceProp.forma_pagamento_tipo,
      forma_pagamento_detalhe: sourceProp.forma_pagamento_detalhe,
      valor: sourceProp.valor,
      parcelas_json: sourceProp.parcelas_json,
    }),
    condicoes_garantia_texto: sourceProp.condicoes_garantia_texto || '',
    observacoes_padrao_texto: sourceProp.observacoes_padrao_texto || '',
    prazo_execucao: sourceProp.prazo_execucao || '',
    prazos_agrupamento: sourceProp.prazos_agrupamento || 'ambiente',
    prazos_por_grupo: sourceProp.prazos_por_grupo || null,
    ocultar_valores_servicos: sourceProp.ocultar_valores_servicos ?? false,
    desconto_servicos_valor: sourceProp.desconto_servicos_valor || 0,
    desconto_servicos_tipo: sourceProp.desconto_servicos_tipo || 'percentual',
    desconto_materiais_valor: sourceProp.desconto_materiais_valor || 0,
    desconto_materiais_tipo: sourceProp.desconto_materiais_tipo || 'percentual',
    modalidade: sourceProp.modalidade || null,
    meses_locacao: sourceProp.meses_locacao || 0,
    taxa_implantacao: sourceProp.taxa_implantacao || 0,
    public_token:
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID().replace(/-/g, '')
        : Math.random().toString(36).substring(2) + Date.now().toString(36),
  }

  const createdProposal = await pb
    .collection('proposals')
    .create<ProposalModel>(newProposalPayload, { expand: 'cliente' })

  return {
    proposal: createdProposal,
    quoteId: createdQuote.id,
    newNumber: nextNum,
  }
}
