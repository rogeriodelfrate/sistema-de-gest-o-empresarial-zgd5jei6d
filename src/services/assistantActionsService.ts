import { pb } from '@/lib/pocketbase/client'
import { ProposalModel, CustomerModel, ProductModel } from '@/types/erp'
import { getNextProposalNumber } from '@/services/proposalNumberService'
import { handleProposalMovedToEmAndamento } from '@/services/stockLocationService'
import { generateReceivablesForProposal } from '@/services/financialReceivablesService'

export interface CreateProposalFromAssistantParams {
  customerQuery: string
  environmentName?: string
  items: Array<{
    query: string // ex: "câmera", "DVR", "fonte"
    quantity: number
    tipo?: 'produto' | 'servico'
    preco_unitario?: number
    nome_customizado?: string
  }>
  observacoes?: string
  userId?: string
}

export interface AssistantActionResult {
  ok: boolean
  message: string
  data?: any
}

/**
 * Cria uma proposta comercial completa no formato nativo do sistema a partir de especificações do assistente.
 */
export async function createProposalFromAssistant(
  params: CreateProposalFromAssistantParams,
): Promise<AssistantActionResult> {
  try {
    const { customerQuery, environmentName = 'Geral', items, observacoes, userId } = params

    // 1. Localizar Cliente com tolerância a acentos, maiúsculas/minúsculas e variações de palavras
    const normalizeStr = (str: string) =>
      (str || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .trim()

    const rawQuery = customerQuery.trim()
    const cleanCustomerQuery = rawQuery.replace(/'/g, "\\'")
    const unaccentedQuery = normalizeStr(rawQuery).replace(/'/g, "\\'")

    // Primeira tentativa: contains direto com a query informada ou sem acento
    let customers = await pb.collection('customers').getFullList<CustomerModel>({
      filter: `nome_razao ~ '${cleanCustomerQuery}' || nome_fantasia ~ '${cleanCustomerQuery}' || nome_razao ~ '${unaccentedQuery}' || nome_fantasia ~ '${unaccentedQuery}' || documento ~ '${cleanCustomerQuery}'`,
      sort: '-created',
    })

    // Se não encontrou, tenta buscar por tokens significativos (ex: "Condomínio", "Brás", "F2")
    if (!customers || customers.length === 0) {
      const tokens = rawQuery
        .split(/[\s,.-]+/)
        .map((t) => t.trim())
        .filter(
          (t) =>
            t.length >= 2 &&
            !['de', 'do', 'da', 'dos', 'das', 'e', 'para', 'o', 'a', 'os', 'as'].includes(
              t.toLowerCase(),
            ),
        )

      for (const token of tokens) {
        const cleanToken = token.replace(/'/g, "\\'")
        const unaccentedToken = normalizeStr(token).replace(/'/g, "\\'")
        const partialMatches = await pb.collection('customers').getFullList<CustomerModel>({
          filter: `nome_razao ~ '${cleanToken}' || nome_fantasia ~ '${cleanToken}' || nome_razao ~ '${unaccentedToken}' || nome_fantasia ~ '${unaccentedToken}'`,
          sort: '-created',
        })
        if (partialMatches && partialMatches.length > 0) {
          customers = partialMatches
          break
        }
      }
    }

    // Se ainda não encontrou com filtro direto, busca os clientes ativos e compara na memória com normalização
    if (!customers || customers.length === 0) {
      const allActive = await pb.collection('customers').getFullList<CustomerModel>({
        filter: "status = 'Ativo'",
        sort: 'nome_razao',
      })
      const normTarget = normalizeStr(rawQuery)
      const matchedMemory = allActive.filter((c) => {
        const nr = normalizeStr(c.nome_razao)
        const nf = normalizeStr(c.nome_fantasia)
        const doc = (c.documento || '').replace(/\D/g, '')
        const targetDoc = rawQuery.replace(/\D/g, '')
        if (targetDoc && targetDoc.length >= 6 && doc.includes(targetDoc)) return true
        return (
          nr.includes(normTarget) ||
          normTarget.includes(nr) ||
          nf.includes(normTarget) ||
          normTarget.includes(nf) ||
          (normTarget.includes('bras') && (nr.includes('bras') || nf.includes('bras')))
        )
      })
      if (matchedMemory.length > 0) {
        customers = matchedMemory
      }
    }

    if (!customers || customers.length === 0) {
      return {
        ok: false,
        message: `Não foi encontrado nenhum cliente correspondente a "${customerQuery}". Verifique o cadastro de clientes.`,
      }
    }

    const selectedCustomer = customers[0]
    const customerDisplayName = selectedCustomer.nome_fantasia || selectedCustomer.nome_razao

    // 2. Buscar itens no catálogo de produtos e serviços (coleção usa 'status = "Ativo"')
    const allProducts = await pb.collection('products').getFullList<ProductModel>({
      filter: "status = 'Ativo'",
      sort: 'nome',
    })

    const builtItems: Array<{
      produtoId: string | null
      nome: string
      quantidade: number
      preco: number
      tipo: 'produto' | 'servico'
      subtotal: number
    }> = []

    let totalGeral = 0
    let totalProdutos = 0
    let totalServicos = 0

    for (const spec of items) {
      const q = spec.query.toLowerCase().trim()
      const normQ = normalizeStr(spec.query)
      const matched = allProducts.find((p) => {
        const pNome = (p.nome || '').toLowerCase()
        const pDesc = (p.descricao || '').toLowerCase()
        const pCod = (p.codigo || '').toLowerCase()
        const pNomeNorm = normalizeStr(p.nome)
        const pDescNorm = normalizeStr(p.descricao)
        return (
          pNome.includes(q) ||
          pDesc.includes(q) ||
          pCod.includes(q) ||
          pNomeNorm.includes(normQ) ||
          pDescNorm.includes(normQ)
        )
      })

      const qty = Math.max(1, spec.quantity || 1)
      const preco = spec.preco_unitario ?? (matched ? matched.preco_venda || 0 : 0)
      const rawTipo = spec.tipo ?? (matched ? matched.tipo || 'produto' : 'produto')
      const tipo: 'produto' | 'servico' = rawTipo.toLowerCase().startsWith('serv')
        ? 'servico'
        : 'produto'
      const nome = spec.nome_customizado || (matched ? matched.nome : spec.query)
      const subtotal = qty * preco

      builtItems.push({
        produtoId: matched ? matched.id : null,
        nome,
        quantidade: qty,
        preco,
        tipo,
        subtotal,
      })

      totalGeral += subtotal
      if (tipo === 'servico') {
        totalServicos += subtotal
      } else {
        totalProdutos += subtotal
      }
    }

    // 3. Obter próximo número sequencial de proposta (ex: 264/26)
    const nextNumber = await getNextProposalNumber()

    // Validade calculada como data ISO YYYY-MM-DD (o PocketBase armazena campo "validade" do tipo date)
    const validadeDate = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
    const dataHoje = new Date().toISOString().slice(0, 10)

    // 4. Criar o orçamento (quotes) e seus itens (quote_items)
    const quotePayload = {
      numero: nextNumber,
      versao: '1.0',
      cliente: selectedCustomer.id,
      ambiente: environmentName,
      data_emissao: dataHoje,
      validade: validadeDate,
      status: 'Rascunho',
      observacoes: observacoes || 'Proposta elaborada com auxílio do Assistente de IA.',
      meios_pagamento: ['Boleto Bancário', 'PIX'],
      forma_pagamento_tipo: 'a_vista',
      forma_pagamento_detalhe: 'Sinal de 50% e saldo na entrega/conclusão.',
      prazo_execucao: '10 a 15 dias úteis',
    }

    let createdQuote: any
    try {
      createdQuote = await pb.collection('quotes').create(quotePayload)
    } catch (quoteErr: any) {
      console.error('Falha ao criar registro em quotes:', quoteErr)
      const detail = quoteErr?.data?.data
        ? Object.entries(quoteErr.data.data)
            .map(([k, v]: [string, any]) => `${k}: ${v?.message || JSON.stringify(v)}`)
            .join('; ')
        : quoteErr?.message || String(quoteErr)
      return {
        ok: false,
        message: `Falha ao salvar orçamento base (quotes): ${detail}`,
      }
    }

    // Criar os quote_items vinculados
    for (const item of builtItems) {
      try {
        await pb.collection('quote_items').create({
          orcamento: createdQuote.id,
          ambiente: environmentName,
          grupo_nome: environmentName,
          sistema_nome: 'Segurança & Infraestrutura',
          produto: item.produtoId,
          nome_item: item.nome,
          quantidade: item.quantidade,
          preco_unitario: item.preco,
          desconto_percentual: 0,
          subtotal: item.subtotal,
          tipo_item: item.tipo,
        })
      } catch (itemErr: any) {
        console.warn('Aviso ao criar quote_item individual:', itemErr)
      }
    }

    // 5. Criar a Proposta Comercial em status "Rascunho" com public_token
    const publicToken =
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID().replace(/-/g, '')
        : Math.random().toString(36).substring(2) + Date.now().toString(36)

    const proposalPayload = {
      numero: nextNumber,
      versao: '1.0',
      cliente: selectedCustomer.id,
      descricao: `Projeto ${environmentName} - ${customerDisplayName}`,
      valor: totalGeral,
      data: dataHoje,
      validade: validadeDate,
      status: 'Rascunho',
      orcamento_origem: createdQuote.id,
      vendedor: userId || null,
      meios_pagamento: ['Boleto Bancário', 'PIX'],
      forma_pagamento_tipo: 'a_vista',
      forma_pagamento_detalhe: 'Sinal de 50% e saldo na conclusão.',
      condicoes_garantia_texto: 'Garantia de 12 meses sobre equipamentos e serviços instalados.',
      observacoes_padrao_texto: observacoes || 'Proposta elaborada pelo Assistente Inteligente RD.',
      prazo_execucao: '10 a 15 dias úteis',
      public_token: publicToken,
      historico_versoes: [
        {
          versao: '1.0',
          data_alteracao: new Date().toISOString(),
          descricao_resumo: 'Versão inicial gerada pelo Assistente IA',
          valor: totalGeral,
          numero: nextNumber,
        },
      ],
    }

    let createdProposal: ProposalModel
    try {
      createdProposal = await pb.collection('proposals').create<ProposalModel>(proposalPayload)
    } catch (proposalErr: any) {
      console.error('Falha ao criar registro em proposals:', proposalErr)
      const detail = proposalErr?.data?.data
        ? Object.entries(proposalErr.data.data)
            .map(([k, v]: [string, any]) => `${k}: ${v?.message || JSON.stringify(v)}`)
            .join('; ')
        : proposalErr?.message || String(proposalErr)
      return {
        ok: false,
        message: `Falha ao salvar proposta comercial (proposals): ${detail}`,
      }
    }

    return {
      ok: true,
      message: `Proposta comercial ${nextNumber} (v1.0) criada com sucesso como Rascunho para ${customerDisplayName}!`,
      data: {
        proposal: createdProposal,
        totalGeral,
        totalProdutos,
        totalServicos,
        itemCount: builtItems.length,
        items: builtItems,
        publicToken,
      },
    }
  } catch (err: any) {
    console.error('Falha ao criar proposta via assistente:', err)
    const detailedMessage =
      err?.data?.data && typeof err.data.data === 'object'
        ? Object.entries(err.data.data)
            .map(
              ([field, item]: [string, any]) =>
                `${field}: ${item?.message || JSON.stringify(item)}`,
            )
            .join('; ')
        : err?.data?.message || err?.message || String(err)
    return {
      ok: false,
      message: 'Erro detalhado ao gerar proposta comercial: ' + detailedMessage,
    }
  }
}

/**
 * Envia proposta comercial por e-mail chamando a rota transacional oficial do PocketBase.
 */
export async function sendProposalEmailFromAssistant(params: {
  proposalId: string
  recipientEmail?: string
  updateStatusToEnviada?: boolean
}): Promise<AssistantActionResult> {
  try {
    const res = await pb.send('/backend/v1/assistant/send-proposal-email', {
      method: 'POST',
      body: {
        proposal_id: params.proposalId,
        recipient_email: params.recipientEmail,
        update_status: params.updateStatusToEnviada ?? true,
      },
    })

    return {
      ok: !!res.ok,
      message: res.message || (res.ok ? 'E-mail enviado com sucesso!' : res.error),
      data: res,
    }
  } catch (err: any) {
    return {
      ok: false,
      message: 'Erro ao solicitar envio de e-mail da proposta: ' + (err?.message || String(err)),
    }
  }
}

/**
 * Altera status da proposta respeitando todas as regras do ERP (geração de financeiro no Aceite e indicação de técnico em "Em Andamento").
 */
export async function changeProposalStatusFromAssistant(params: {
  proposalId: string
  newStatus: 'Rascunho' | 'Enviada' | 'Aceita' | 'Em Andamento' | 'Recusada' | 'Cancelada'
  technicianId?: string
  currentUser?: { id: string; name?: string }
}): Promise<AssistantActionResult> {
  try {
    const { proposalId, newStatus, technicianId, currentUser } = params
    const proposal = await pb.collection('proposals').getOne<ProposalModel>(proposalId, {
      expand: 'cliente',
    })

    if (!proposal) {
      return { ok: false, message: 'Proposta não encontrada.' }
    }

    // Regra: Mudar para "Em Andamento" exige técnico
    if (newStatus === 'Em Andamento') {
      if (!technicianId) {
        return {
          ok: false,
          message:
            'A transição para "Em Andamento" exige indicar o técnico responsável pela instalação. Por favor, especifique o técnico para que o sistema possa gerar a Ordem de Serviço (OS) e a Solicitação de Materiais.',
          data: { needsTechnician: true, proposal },
        }
      }

      // Executa rotina completa de movimentação para Em Andamento
      const moveResult = await handleProposalMovedToEmAndamento(proposal, currentUser, technicianId)

      await pb.collection('proposals').update(proposal.id, {
        status: 'Em Andamento',
      })

      return {
        ok: true,
        message: `Proposta ${proposal.numero} alterada para "Em Andamento"! ${moveResult.message}`,
        data: moveResult,
      }
    }

    // Regra: Mudar para "Aceita" gera financeiro automaticamente
    if (newStatus === 'Aceita') {
      await pb.collection('proposals').update(proposal.id, {
        status: 'Aceita',
      })

      const finResult = await generateReceivablesForProposal(proposal)

      return {
        ok: true,
        message: `Proposta ${proposal.numero} Aceita! ${finResult.message}`,
        data: finResult,
      }
    }

    // Outros status simples
    await pb.collection('proposals').update(proposal.id, {
      status: newStatus,
    })

    return {
      ok: true,
      message: `Status da proposta ${proposal.numero} alterado de "${proposal.status}" para "${newStatus}".`,
      data: { proposalId: proposal.id, newStatus },
    }
  } catch (err: any) {
    return {
      ok: false,
      message: 'Erro ao alterar status da proposta: ' + (err?.message || String(err)),
    }
  }
}

/**
 * Emite Nota Fiscal via integração Focus NFe já existente no sistema.
 */
export async function emitFiscalInvoiceFromAssistant(params: {
  invoiceId: string
}): Promise<AssistantActionResult> {
  try {
    const invoice = await pb.collection('invoices').getOne(params.invoiceId, {
      expand: 'cliente',
    })

    if (!invoice) {
      return { ok: false, message: 'Fatura não encontrada.' }
    }

    const res = await pb.send('/backend/v1/fiscal/emit', {
      method: 'POST',
      body: { invoice_id: invoice.id },
    })

    if (res.ok) {
      return {
        ok: true,
        message: `Nota fiscal emitida com sucesso para a Fatura ${invoice.numero}! Número de registro no provedor: ${res.numero_provedor}.`,
        data: res,
      }
    } else {
      return {
        ok: false,
        message:
          'Falha na emissão fiscal: ' + (res.error || 'Erro reportado pelo provedor Focus NFe.'),
        data: res,
      }
    }
  } catch (err: any) {
    return {
      ok: false,
      message: 'Erro ao emitir nota fiscal: ' + (err?.message || String(err)),
    }
  }
}
