import pb from '@/lib/pocketbase/client'
import type {
  ExpenseModel,
  FinancialWalletModel,
  InboundInvoiceModel,
  InvoiceModel,
  PagamentoDetalhe,
} from '@/types/erp'
import {
  construirCamposDetalhe,
  motivoBaixaPagarComDetalhe,
} from '@/services/pagamentoDetalheService'

export interface PaymentScheduleItem {
  numero: number
  vencimento: string
  valor: number
  pago?: boolean
  observacao?: string
}

export interface MarkAsPaidParams {
  dataPagamento: string
  carteiraId?: string
  observacoes?: string
  /**
   * Detalhamento do pagamento (peça 2, v0.0.982) — composição da baixa de
   * NFS-e tomada (inbound): acréscimos, retenções e valor efetivamente pago.
   * Opcional: ausente = payload exatamente igual ao de antes (regressão zero).
   */
  detalhe?: PagamentoDetalhe
}

export interface SchedulePaymentParams {
  parcelas: PaymentScheduleItem[]
}

export interface SyncInboundPurchaseExpenseParams {
  inboundId: string
  numeroNota: string
  fornecedorNome: string
  fornecedorCnpj?: string
  valorTotal: number
  dataEmissao?: string
  dataVencimento?: string
  formaPagamento?: string
  numParcelas?: number
  parcelas?: Array<{ numero: number; vencimento: string; valor: number; observacao?: string }>
  userName?: string
  observacoes?: string
}

export interface SyncInboundPurchaseExpenseResult {
  success: boolean
  parcelasGeradas: number
  valorTotal: number
  expenses: ExpenseModel[]
  error?: string
}

/**
 * Cria ou sincroniza os lançamentos de Contas a Pagar (expenses) de uma NOTA DE COMPRA (NF-e de entrada):
 * - Proteção contra duplicidade: remove despesas pendentes anteriores vinculadas a esta nota
 * - Preserva despesas que já foram baixadas como 'Paga'
 * - Cria parcelas com link_nota_entrada, categoria='Compras', fornecedor, numero_nota
 * - Atualiza inbound_invoices com financeiro_auto_gerado=true, pagamento_status e trilha de auditoria
 */
export async function syncInboundPurchaseExpense(
  params: SyncInboundPurchaseExpenseParams,
): Promise<SyncInboundPurchaseExpenseResult> {
  const {
    inboundId,
    numeroNota,
    fornecedorNome,
    valorTotal,
    dataEmissao,
    dataVencimento,
    formaPagamento = 'Boleto',
    numParcelas = 1,
    parcelas,
    userName = 'Sistema',
    observacoes,
  } = params

  if (!inboundId || valorTotal <= 0) {
    return {
      success: false,
      parcelasGeradas: 0,
      valorTotal: 0,
      expenses: [],
      error: 'ID da nota ou valor total inválido.',
    }
  }

  // 1. Buscar despesas já vinculadas para evitar duplicidade
  const existingExpenses = await pb
    .collection('expenses')
    .getFullList<ExpenseModel>({
      filter: `link_nota_entrada = "${inboundId}" || (numero_nota = "${numeroNota}" && fornecedor ~ "${fornecedorNome.slice(0, 15)}")`,
      requestKey: null,
    })
    .catch(() => [])

  // 2. Verificar se já há parcelas pagas
  const paidExpenses = existingExpenses.filter((e) => e.status === 'Paga')
  const hasPaid = paidExpenses.length > 0

  // 3. Remover despesas pendentes anteriores desta nota para evitar duplicidade
  for (const exp of existingExpenses) {
    if (exp.status !== 'Paga') {
      try {
        await pb.collection('expenses').delete(exp.id)
      } catch (delErr) {
        console.warn('Aviso ao remover despesa pendente antiga da nota de compra:', delErr)
      }
    }
  }

  // 4. Montar lista de parcelas
  let parcelasToCreate: Array<{
    numero: number
    vencimento: string
    valor: number
    observacao?: string
  }> = []

  if (parcelas && parcelas.length > 0) {
    parcelasToCreate = parcelas
  } else {
    const nParc = Math.max(1, numParcelas)
    const valorPorParcela = Math.round((valorTotal / nParc) * 100) / 100
    let acumulado = 0

    let baseVencDate: Date
    if (dataVencimento && dataVencimento.trim()) {
      baseVencDate = new Date(dataVencimento)
    } else if (dataEmissao && dataEmissao.trim()) {
      const emDate = new Date(dataEmissao)
      baseVencDate = new Date(emDate.getTime() + 30 * 24 * 60 * 60 * 1000)
    } else {
      baseVencDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
    }

    if (isNaN(baseVencDate.getTime())) {
      baseVencDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
    }

    for (let i = 1; i <= nParc; i++) {
      const isLast = i === nParc
      const valorFinal = isLast ? Math.round((valorTotal - acumulado) * 100) / 100 : valorPorParcela
      acumulado += valorFinal

      const dueDate = new Date(baseVencDate.getTime())
      dueDate.setDate(dueDate.getDate() + (i - 1) * 30)

      parcelasToCreate.push({
        numero: i,
        vencimento: dueDate.toISOString().slice(0, 10),
        valor: valorFinal,
      })
    }
  }

  // 5. Criar parcelas na collection expenses (substituindo apenas as pendentes; parcelas pagas são intocáveis)
  const createdExpenses: ExpenseModel[] = []
  const totalParcs = parcelasToCreate.length

  for (const p of parcelasToCreate) {
    const labelParcela = totalParcs > 1 ? ` (Parcela ${p.numero}/${totalParcs})` : ''
    const desc = `NF-e ${numeroNota} - ${fornecedorNome}${labelParcela}`
    const obsFinal =
      p.observacao ||
      observacoes ||
      `Contas a Pagar gerado pela entrada da NF-e ${numeroNota}. Fornecedor: ${fornecedorNome}.`

    // Normalizar forma de pagamento para os valores aceitos pela collection expenses
    let formaPgtoClean: 'Boleto' | 'Pix' | 'Cartao' | 'Transferencia' | 'Dinheiro' = 'Boleto'
    const fpUpper = String(formaPagamento || '').toUpperCase()
    if (fpUpper.includes('PIX')) {
      formaPgtoClean = 'Pix'
    } else if (fpUpper.includes('DINHEIRO')) {
      formaPgtoClean = 'Dinheiro'
    } else if (
      fpUpper.includes('CART') ||
      fpUpper.includes('CRÉDITO') ||
      fpUpper.includes('CREDITO') ||
      fpUpper.includes('DÉBITO') ||
      fpUpper.includes('DEBITO')
    ) {
      formaPgtoClean = 'Cartao'
    } else if (fpUpper.includes('TRANSF') || fpUpper.includes('TED') || fpUpper.includes('DOC')) {
      formaPgtoClean = 'Transferencia'
    } else {
      formaPgtoClean = 'Boleto'
    }

    const exp = await pb.collection('expenses').create<ExpenseModel>({
      descricao: desc,
      categoria: 'Compras',
      valor: p.valor,
      data: p.vencimento ? p.vencimento.split('T')[0] : new Date().toISOString().split('T')[0],
      status: 'Pendente',
      forma_pagamento: formaPgtoClean,
      link_nota_entrada: inboundId,
      numero_nota: numeroNota,
      fornecedor: fornecedorNome,
      observacoes: obsFinal,
    })
    createdExpenses.push(exp)
  }

  // 6. Atualizar a nota em inbound_invoices
  try {
    const currentInv = await pb
      .collection('inbound_invoices')
      .getOne<InboundInvoiceModel>(inboundId)
    const auditLog = Array.isArray(currentInv.audit_log_json) ? [...currentInv.audit_log_json] : []
    auditLog.unshift({
      data: new Date().toISOString(),
      usuario: userName,
      acao: 'Entrada Financeira Concluída',
      detalhe: `Contas a Pagar gerado no valor de R$ ${valorTotal.toFixed(2)} (${totalParcs} parcela(s)). Vencimento inicial: ${parcelasToCreate[0]?.vencimento || '-'}.`,
    })

    const payloadUpdate: any = {
      financeiro_auto_gerado: true,
      pagamento_status: hasPaid ? 'pago' : totalParcs > 1 ? 'programado' : 'pendente',
      pagamento_parcelas_json: parcelasToCreate,
      audit_log_json: auditLog,
    }

    if (
      !currentInv.status_automacao ||
      currentInv.status_automacao === 'Pendente' ||
      currentInv.status_automacao === 'Aguardando conferência manual'
    ) {
      payloadUpdate.status_automacao = 'Entrada completa gerada'
    }

    await pb.collection('inbound_invoices').update(inboundId, payloadUpdate)
  } catch (invErr) {
    console.warn('Aviso ao atualizar inbound_invoices após geração financeira:', invErr)
  }

  return {
    success: true,
    parcelasGeradas: createdExpenses.length,
    valorTotal,
    expenses: createdExpenses,
  }
}

/**
 * Busca carteiras ativas para seleção de pagamento
 */
export async function getActiveFinancialWallets(): Promise<FinancialWalletModel[]> {
  try {
    const records = await pb.collection('financial_wallets').getFullList<FinancialWalletModel>({
      sort: 'nome',
      filter: 'ativo = true',
      requestKey: null,
    })
    return records
  } catch (err) {
    console.warn('Erro ao carregar carteiras ativas:', err)
    return []
  }
}

/**
 * Marca uma NOTA RECEBIDA (inbound_invoices) como Paga:
 * - Atualiza inbound_invoices: pagamento_status='pago', pagamento_pago_em, carteira_pagamento, pagamento_observacoes
 * - Dá baixa no Contas a Pagar (expenses) vinculado (link_nota_entrada = id) se existir
 *   - Com detalhamento (params.detalhe): a composição (emissão + acréscimos −
 *     retenções) entra no motivo do histórico e, quando a nota tem UMA despesa
 *     vinculada (caso comum da NFS-e), o detalhe é gravado no lançamento pago
 *     (pagamento_detalhe_*), sem alterar expense.valor. Com várias parcelas o
 *     valor de emissão por parcela não corresponde ao da nota, então a
 *     composição fica no motivo de cada baixa e no log de auditoria da nota —
 *     nunca um detalhe com emissão errada gravado em cada parcela.
 */
export async function markInboundServiceAsPaid(
  inboundId: string,
  params: MarkAsPaidParams,
  userName?: string,
): Promise<InboundInvoiceModel> {
  const detalhe = params.detalhe || null
  const motivoBaixaExp = detalhe
    ? motivoBaixaPagarComDetalhe('Baixa efetuada via tela de notas de serviço recebidas', detalhe)
    : 'Baixa efetuada via tela de notas de serviço recebidas'

  const current = await pb.collection('inbound_invoices').getOne<InboundInvoiceModel>(inboundId)
  const auditLog = Array.isArray(current.audit_log_json) ? [...current.audit_log_json] : []
  auditLog.unshift({
    data: new Date().toISOString(),
    usuario: userName || 'Usuário',
    acao: 'Pagamento de Serviço Efetuado',
    detalhe: detalhe
      ? `${motivoBaixaExp}. Obs: ${params.observacoes || 'Nenhuma'}`
      : `Marcada como Paga em ${params.dataPagamento}. Carteira: ${params.carteiraId || 'Não informada'}. Obs: ${params.observacoes || 'Nenhuma'}`,
  })

  const updated = await pb.collection('inbound_invoices').update<InboundInvoiceModel>(inboundId, {
    pagamento_status: 'pago',
    pagamento_pago_em: params.dataPagamento,
    carteira_pagamento: params.carteiraId || null,
    pagamento_observacoes: params.observacoes || '',
    audit_log_json: auditLog,
  })

  // Baixa correspondente em expenses vinculadas (Contas a Pagar gerado automaticamente ou manual)
  try {
    const linkedExpenses = await pb.collection('expenses').getFullList({
      filter: `link_nota_entrada = "${inboundId}"`,
      requestKey: null,
    })

    // Detalhamento gravado no lançamento pago: só quando há UMA despesa
    // vinculada — o valor_emissao do detalhe é o da nota e só corresponde ao
    // lançamento nesse caso (multi-parcela preserva o motivo com a composição).
    const pendentes = linkedExpenses.filter((exp) => exp.status !== 'Paga')
    const gravarDetalhe = detalhe && pendentes.length === 1 ? detalhe : null

    for (const exp of pendentes) {
      const hist = Array.isArray(exp.historico_status) ? [...exp.historico_status] : []
      hist.unshift({
        data: new Date().toISOString(),
        usuario: userName || 'Sistema',
        usuario_nome: userName || 'Usuário',
        status_anterior: exp.status || 'Pendente',
        novo_status: 'Paga',
        motivo: motivoBaixaExp,
      })

      const payloadExp: any = {
        status: 'Paga',
        data: params.dataPagamento || exp.data,
        carteira: params.carteiraId || exp.carteira || null,
        historico_status: hist,
      }
      if (gravarDetalhe) Object.assign(payloadExp, construirCamposDetalhe(gravarDetalhe))

      await pb.collection('expenses').update(exp.id, payloadExp)
    }
  } catch (expErr) {
    console.warn('Aviso: Não foi possível dar baixa automática nas expenses vinculadas:', expErr)
  }

  return updated
}

/**
 * Estorna o pagamento de uma NOTA RECEBIDA (inbound_invoices), revertendo-a para Pendente:
 * - Atualiza inbound_invoices: pagamento_status='pendente', remove data de pagamento
 * - Estorna as despesas (expenses) vinculadas correspondentes de 'Paga' para 'Pendente'
 */
export async function revertInboundServicePayment(
  inboundId: string,
  userName?: string,
): Promise<InboundInvoiceModel> {
  const current = await pb.collection('inbound_invoices').getOne<InboundInvoiceModel>(inboundId)
  const auditLog = Array.isArray(current.audit_log_json) ? [...current.audit_log_json] : []
  auditLog.unshift({
    data: new Date().toISOString(),
    usuario: userName || 'Usuário',
    acao: 'Estorno de Pagamento de Serviço',
    detalhe: 'Pagamento desfeito/estornado pelo usuário. Nota retornada para status Pendente.',
  })

  const updated = await pb.collection('inbound_invoices').update<InboundInvoiceModel>(inboundId, {
    pagamento_status: 'pendente',
    pagamento_pago_em: null,
    audit_log_json: auditLog,
  })

  // Reverte despesas vinculadas para 'Pendente'
  try {
    const linkedExpenses = await pb.collection('expenses').getFullList({
      filter: `link_nota_entrada = "${inboundId}"`,
      requestKey: null,
    })

    for (const exp of linkedExpenses) {
      if (exp.status === 'Paga') {
        const hist = Array.isArray(exp.historico_status) ? [...exp.historico_status] : []
        hist.unshift({
          data: new Date().toISOString(),
          usuario: userName || 'Sistema',
          usuario_nome: userName || 'Usuário',
          status_anterior: 'Paga',
          novo_status: 'Pendente',
          motivo: 'Estorno de pagamento efetuado via tela de notas de serviço recebidas',
        })

        await pb.collection('expenses').update(exp.id, {
          status: 'Pendente',
          historico_status: hist,
        })
      }
    }
  } catch (expErr) {
    console.warn('Aviso: Não foi possível estornar despesas vinculadas:', expErr)
  }

  return updated
}

/**
 * Programa pagamento de uma NOTA RECEBIDA (inbound_invoices):
 * - Atualiza pagamento_status='programado'
 * - Salva pagamento_parcelas_json
 */
export async function scheduleInboundServicePayment(
  inboundId: string,
  params: SchedulePaymentParams,
  userName?: string,
): Promise<InboundInvoiceModel> {
  const current = await pb.collection('inbound_invoices').getOne<InboundInvoiceModel>(inboundId)
  const auditLog = Array.isArray(current.audit_log_json) ? [...current.audit_log_json] : []
  auditLog.unshift({
    data: new Date().toISOString(),
    usuario: userName || 'Usuário',
    acao: 'Programação de Pagamento Registrada',
    detalhe: `Programado em ${params.parcelas.length} parcela(s). Primeira parcela: ${params.parcelas[0]?.vencimento || '-'}.`,
  })

  const updated = await pb.collection('inbound_invoices').update<InboundInvoiceModel>(inboundId, {
    pagamento_status: 'programado',
    pagamento_parcelas_json: params.parcelas,
    audit_log_json: auditLog,
  })

  // Sincroniza lançamentos no Contas a Pagar (expenses) vinculados a esta nota
  try {
    const existingExpenses = await pb.collection('expenses').getFullList({
      filter: `link_nota_entrada = "${inboundId}"`,
      requestKey: null,
    })

    // Remove despesas pendentes anteriores desta nota para evitar duplicidade
    for (const exp of existingExpenses) {
      if (exp.status !== 'Paga') {
        try {
          await pb.collection('expenses').delete(exp.id)
        } catch (delErr) {
          console.warn('Aviso ao remover despesa pendente antiga da nota:', delErr)
        }
      }
    }

    // Cria/atualiza uma despesa para cada parcela programada
    const inbNum = current.numero_nota || 'S/N'
    const emitNome = current.emitente_nome || 'Prestador de Serviço'
    const totalParcs = params.parcelas.length

    for (const p of params.parcelas) {
      const parcDesc =
        totalParcs > 1
          ? `NFS-e ${inbNum} - ${emitNome} (${p.numero}/${totalParcs})`
          : `NFS-e ${inbNum} - ${emitNome}`

      await pb.collection('expenses').create({
        descricao: parcDesc,
        categoria: 'Serviços de Terceiros',
        valor: Number(p.valor) || 0,
        data: p.vencimento ? p.vencimento.split('T')[0] : new Date().toISOString().split('T')[0],
        status: p.pago ? 'Paga' : 'Pendente',
        forma_pagamento: 'Boleto',
        link_nota_entrada: inboundId,
        numero_nota: inbNum,
        fornecedor: emitNome,
        observacoes:
          p.observacao ||
          `Programação de pagamento parcela ${p.numero}/${totalParcs} vinculada à NFS-e ${inbNum}.`,
      })
    }
  } catch (expErr) {
    console.warn('Aviso: Falha ao sincronizar contas a pagar programadas da nota:', expErr)
  }

  return updated
}

/**
 * Marca uma NOTA FISCAL DE SERVIÇO EMITIDA (invoices) como Paga:
 * - Atualiza invoices: pagamento_status='pago', pagamento_data, pagamento_carteira, pagamento_observacoes, status='Paga' se aplicável
 * - Se a nota tiver lançamento financeiro vinculado ou fatura, atualiza status
 */
export async function markInvoiceServiceAsPaid(
  invoiceId: string,
  params: MarkAsPaidParams,
  userName?: string,
): Promise<InvoiceModel> {
  const inv = await pb.collection('invoices').getOne<InvoiceModel>(invoiceId)
  const prevStatus = inv.status || 'Rascunho'
  const hist = Array.isArray(inv.historico_status) ? [...inv.historico_status] : []
  hist.unshift({
    data: new Date().toISOString(),
    usuario: userName || 'Usuário',
    usuario_nome: userName || 'Usuário',
    status_anterior: prevStatus,
    novo_status: 'Paga',
    motivo:
      `Marcada como Paga em ${params.dataPagamento}. Carteira: ${params.carteiraId || 'Não informada'}. ${params.observacoes || ''}`.trim(),
  })

  const payload: any = {
    status: 'Paga',
    pagamento_status: 'pago',
    pagamento_data: params.dataPagamento,
    pagamento_carteira: params.carteiraId || null,
    pagamento_observacoes: params.observacoes || '',
    carteira: params.carteiraId || inv.carteira || null,
    historico_status: hist,
  }

  // Se for bipartida ou tiver bloco de serviço, atualiza bloco de serviço
  if (
    inv.nota_divisao === 'mae' ||
    inv.nota_divisao === 'desdobrada_servico' ||
    inv.tipo === 'servico'
  ) {
    payload.status_servico = 'Pago'
    payload.data_pagamento_servico = params.dataPagamento
    if (params.carteiraId) payload.carteira_servico = params.carteiraId
  }

  return await pb.collection('invoices').update<InvoiceModel>(invoiceId, payload)
}

/**
 * Programa pagamento de uma NOTA FISCAL DE SERVIÇO EMITIDA (invoices):
 * - Atualiza pagamento_status='programado'
 * - Salva pagamento_parcelas_json
 */
export async function scheduleInvoiceServicePayment(
  invoiceId: string,
  params: SchedulePaymentParams,
  userName?: string,
): Promise<InvoiceModel> {
  const inv = await pb.collection('invoices').getOne<InvoiceModel>(invoiceId)
  const hist = Array.isArray(inv.historico_status) ? [...inv.historico_status] : []
  hist.unshift({
    data: new Date().toISOString(),
    usuario: userName || 'Usuário',
    usuario_nome: userName || 'Usuário',
    status_anterior: inv.status || 'Emitida',
    novo_status: inv.status || 'Emitida',
    motivo: `Programação de pagamento registrada com ${params.parcelas.length} parcela(s).`,
  })

  return await pb.collection('invoices').update<InvoiceModel>(invoiceId, {
    pagamento_status: 'programado',
    pagamento_parcelas_json: params.parcelas,
    historico_status: hist,
  })
}
