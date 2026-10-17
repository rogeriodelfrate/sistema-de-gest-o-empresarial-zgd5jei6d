import pb from '@/lib/pocketbase/client'
import type { FinancialWalletModel, InboundInvoiceModel, InvoiceModel } from '@/types/erp'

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
}

export interface SchedulePaymentParams {
  parcelas: PaymentScheduleItem[]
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
 */
export async function markInboundServiceAsPaid(
  inboundId: string,
  params: MarkAsPaidParams,
  userName?: string,
): Promise<InboundInvoiceModel> {
  const current = await pb.collection('inbound_invoices').getOne<InboundInvoiceModel>(inboundId)
  const auditLog = Array.isArray(current.audit_log_json) ? [...current.audit_log_json] : []
  auditLog.unshift({
    data: new Date().toISOString(),
    usuario: userName || 'Usuário',
    acao: 'Pagamento de Serviço Efetuado',
    detalhe: `Marcada como Paga em ${params.dataPagamento}. Carteira: ${params.carteiraId || 'Não informada'}. Obs: ${params.observacoes || 'Nenhuma'}`,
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

    for (const exp of linkedExpenses) {
      if (exp.status !== 'Paga') {
        const hist = Array.isArray(exp.historico_status) ? [...exp.historico_status] : []
        hist.unshift({
          data: new Date().toISOString(),
          usuario: userName || 'Sistema',
          usuario_nome: userName || 'Usuário',
          status_anterior: exp.status || 'Pendente',
          novo_status: 'Paga',
          motivo: 'Baixa efetuada via tela de notas de serviço recebidas',
        })

        await pb.collection('expenses').update(exp.id, {
          status: 'Paga',
          data: params.dataPagamento || exp.data,
          carteira: params.carteiraId || exp.carteira || null,
          historico_status: hist,
        })
      }
    }
  } catch (expErr) {
    console.warn('Aviso: Não foi possível dar baixa automática nas expenses vinculadas:', expErr)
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
