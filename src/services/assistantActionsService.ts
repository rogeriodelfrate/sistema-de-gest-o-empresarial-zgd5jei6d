import pb from '@/lib/pocketbase/client'
import { getAuthBearerToken } from '@/lib/authedRequest'
import { ProposalModel, CustomerModel, ProductModel } from '@/types/erp'
import { getNextProposalNumber } from '@/services/proposalNumberService'
import { handleProposalMovedToEmAndamento } from '@/services/stockLocationService'
import { generateReceivablesForProposal } from '@/services/financialReceivablesService'
import { resolveParcelasJsonForProposal } from '@/lib/proposalParcelas'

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
  formaPagamentoTipo?: string
  formaPagamentoDetalhe?: string
  prazoExecucao?: string
  meiosPagamento?: string[]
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
    const {
      customerQuery,
      environmentName = 'Geral',
      items,
      observacoes,
      userId,
      formaPagamentoTipo = '50% Sinal + 50% ao Término',
      formaPagamentoDetalhe = '50% de entrada no aceite e 50% na conclusão da obra.',
      prazoExecucao = '10 a 15 dias úteis',
      meiosPagamento = ['Boleto Bancário', 'PIX'],
    } = params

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
      unidade?: string
    }> = []

    let totalGeral = 0
    let totalProdutos = 0
    let totalServicos = 0

    // Função de pontuação inteligente para casar termo pedido com produto do catálogo
    const findBestProductMatch = (
      query: string,
      tipoPreferido?: 'produto' | 'servico',
    ): ProductModel | null => {
      const cleanTokens = normalizeStr(query)
        .split(/[^a-z0-9]+/)
        .filter(
          (t) =>
            t.length >= 2 &&
            !['com', 'sem', 'de', 'da', 'do', 'para', 'em', 'um', 'uma'].includes(t),
        )

      if (cleanTokens.length === 0) return null

      let bestScore = 0
      let bestMatch: ProductModel | null = null

      for (const prod of allProducts) {
        const prodTipo = (prod.tipo || '').toLowerCase().startsWith('serv') ? 'servico' : 'produto'
        // Bônus se tipo bater com a preferência
        let score = tipoPreferido && prodTipo === tipoPreferido ? 5 : 0

        const normNome = normalizeStr(prod.nome)
        const normDesc = normalizeStr(prod.descricao)
        const normCod = normalizeStr(prod.codigo)
        const fullProdText = `${normNome} ${normDesc} ${normCod}`

        let matchedTokens = 0
        for (const token of cleanTokens) {
          if (normNome.includes(token)) {
            matchedTokens++
            score += 10
            // Bônus se for palavra-chave exata ou prefixo
            if (normNome.split(/[^a-z0-9]+/).some((w) => w === token || w.startsWith(token))) {
              score += 5
            }
          } else if (fullProdText.includes(token)) {
            matchedTokens++
            score += 4
          }
        }

        // Casos especiais de alta precisão
        if (cleanTokens.includes('1220b') || cleanTokens.includes('1220')) {
          if (normNome.includes('1220b') || normNome.includes('vhl 1220')) score += 50
        }
        if (cleanTokens.includes('1316') || cleanTokens.includes('mhdx')) {
          if (normNome.includes('mhdx 1316') || normNome.includes('1316')) score += 50
        }
        if (cleanTokens.includes('fonte') && cleanTokens.includes('1a')) {
          if (normNome.includes('fonte') && normNome.includes('1a')) score += 40
        }
        if (
          cleanTokens.includes('tubular') &&
          (cleanTokens.includes('1') || cleanTokens.includes('polegada'))
        ) {
          if (
            normNome.includes('tubular') &&
            (normNome.includes('1"') || normNome.includes('1 pol'))
          )
            score += 50
        }
        if (cleanTokens.includes('instalacao') && cleanTokens.includes('camera')) {
          if (normNome.includes('instalacao de camera')) score += 50
        }
        if (cleanTokens.includes('instalacao') && cleanTokens.includes('dvr')) {
          if (normNome.includes('instalacao de dvr')) score += 50
        }

        // Penalização se tiver muitos tokens da query que não constam no produto
        if (matchedTokens >= 1 && score > bestScore) {
          bestScore = score
          bestMatch = prod
        }
      }

      // Limiar mínimo para considerar match válido (evita falsos positivos como casamento acidental de 1 letra)
      return bestScore >= 10 ? bestMatch : null
    }

    for (const spec of items) {
      const q = spec.query.trim()
      const rawTipo = spec.tipo
      const tipoPreferido: 'produto' | 'servico' | undefined = rawTipo
        ? rawTipo.toLowerCase().startsWith('serv')
          ? 'servico'
          : 'produto'
        : undefined

      const matched = findBestProductMatch(q, tipoPreferido)

      const qty = Math.max(1, spec.quantity || 1)
      const preco =
        spec.preco_unitario !== undefined && spec.preco_unitario > 0
          ? spec.preco_unitario
          : matched
            ? matched.preco_venda || 0
            : 0

      const tipo: 'produto' | 'servico' =
        matched && matched.tipo
          ? matched.tipo.toLowerCase().startsWith('serv')
            ? 'servico'
            : 'produto'
          : tipoPreferido || 'produto'

      // Se encontrou no catálogo, usa SEMPRE o NOME COMPLETO oficial do catálogo!
      const nome = matched ? matched.nome : spec.nome_customizado || spec.query
      const subtotal = Math.round(qty * preco * 100) / 100

      builtItems.push({
        produtoId: matched ? matched.id : null,
        nome,
        quantidade: qty,
        preco,
        tipo,
        subtotal,
        unidade:
          matched?.unidade_medida ||
          matched?.unidade_comercial ||
          (tipo === 'servico' ? 'SERVIÇO' : 'UN'),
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
      meios_pagamento: meiosPagamento,
      forma_pagamento_tipo: formaPagamentoTipo,
      forma_pagamento_detalhe: formaPagamentoDetalhe,
      prazo_execucao: prazoExecucao,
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
      meios_pagamento: meiosPagamento,
      forma_pagamento_tipo: formaPagamentoTipo,
      forma_pagamento_detalhe: formaPagamentoDetalhe,
      parcelas_json: resolveParcelasJsonForProposal({
        forma_pagamento_tipo: formaPagamentoTipo,
        forma_pagamento_detalhe: formaPagamentoDetalhe,
        valor: totalGeral,
        parcelas_json: [],
      }),
      condicoes_garantia_texto: 'Garantia de 12 meses sobre equipamentos e serviços instalados.',
      observacoes_padrao_texto: observacoes || 'Proposta elaborada pelo Assistente Inteligente RD.',
      prazo_execucao: prazoExecucao,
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
  subject?: string
  message?: string
  updateStatusToEnviada?: boolean
}): Promise<AssistantActionResult> {
  try {
    const res = await pb.send('/backend/v1/assistant/send-proposal-email', {
      method: 'POST',
      body: {
        proposal_id: params.proposalId,
        recipient_email: params.recipientEmail,
        subject: params.subject,
        message: params.message,
        update_status: params.updateStatusToEnviada ?? true,
      },
      // Rotas custom com $apis.requireAuth exigem "Bearer <token>" — o token
      // puro do SDK é rejeitado com 401 (padrão v0.0.871/872).
      headers: { Authorization: getAuthBearerToken() },
    })

    const isOk = Boolean(res?.ok && res?.sent !== false)
    return {
      ok: isOk,
      message:
        res.message ||
        (isOk ? 'E-mail enviado com sucesso!' : res.error || 'Falha no envio de e-mail via SMTP.'),
      data: res,
    }
  } catch (err: any) {
    // Trata resposta de erro HTTP retornada pelo pb.send (status 400/500 traz data/response)
    const serverMessage =
      err?.response?.message ||
      err?.data?.message ||
      err?.response?.error ||
      err?.data?.error ||
      err?.message ||
      String(err)

    return {
      ok: false,
      message: serverMessage,
      data: err?.response || err?.data,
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
      // "Bearer <token>" explícito: token puro do SDK é rejeitado pelo gate.
      headers: { Authorization: getAuthBearerToken() },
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
