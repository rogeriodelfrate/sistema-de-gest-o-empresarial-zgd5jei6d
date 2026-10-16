import pb from '@/lib/pocketbase/client'
import { ProposalModel, getNextSequence, calculateLocacaoPricing } from '@/types/erp'

export interface GenerateReceivablesResult {
  generated: boolean
  count: number
  total: number
  alreadyExisted?: boolean
  message: string
}

/**
 * Normaliza número de dias a partir de texto (ex: "30", "45 dias" -> 30)
 */
function parseDays(detail?: string, fallback = 30): number {
  if (!detail) return fallback
  const m = detail.match(/\d+/)
  return m ? parseInt(m[0], 10) : fallback
}

/**
 * Normaliza número de parcelas a partir de texto (ex: "3x", "4", "3 parcelas" -> 3)
 */
function parseInstallments(detail?: string, fallback = 3): number {
  if (!detail) return fallback
  const m = detail.match(/\d+/)
  return m ? Math.max(1, parseInt(m[0], 10)) : fallback
}

/**
 * Adiciona dias a uma data base
 */
function addDays(baseDate: Date, days: number): string {
  const d = new Date(baseDate.getTime())
  d.setDate(d.getDate() + days)
  return d.toISOString().slice(0, 10)
}

/**
 * Gera os lançamentos de Contas a Receber (invoices) no módulo Financeiro
 * a partir de uma proposta que foi marcada como Aceita.
 * Idempotente: se já existirem invoices vinculadas à proposta, não duplica.
 */
export async function generateReceivablesForProposal(
  proposal: ProposalModel,
  options?: {
    customTotal?: number
    custoMateriais?: number
    valorServicos?: number
  },
): Promise<GenerateReceivablesResult> {
  if (!proposal.id || !proposal.cliente) {
    return {
      generated: false,
      count: 0,
      total: 0,
      message: 'Proposta sem identificador ou cliente vinculado.',
    }
  }

  // 1. Verificar idempotência: se já existem faturas vinculadas à proposta
  const propNumeroClean = (proposal.numero || '').replace(/"/g, '\\"')
  const existingByRelation = await pb.collection('invoices').getList(1, 1, {
    filter: `link_proposta = "${proposal.id}" || observacoes ~ "Proposta ${propNumeroClean}"`,
  })

  if (existingByRelation.totalItems > 0) {
    return {
      generated: false,
      count: existingByRelation.totalItems,
      total: 0,
      alreadyExisted: true,
      message: `Financeiro já foi gerado anteriormente para a Proposta ${proposal.numero}. Lançamentos preservados para não duplicar.`,
    }
  }

  const baseDate = proposal.data ? new Date(proposal.data) : new Date()
  // Se a data da proposta for inválida, usar data de hoje
  const acceptanceDate = isNaN(baseDate.getTime()) ? new Date() : baseDate
  // Se options.customTotal não foi passado, usar proposal.valor (já gravado como líquido).
  // Se proposal.valor estiver zerado mas houver itens / descontos, calcular líquido
  let computedTotal = options?.customTotal ?? proposal.valor ?? 0
  if (!computedTotal && (proposal.desconto_servicos_valor || proposal.desconto_materiais_valor)) {
    const srvDesc = Number(proposal.desconto_servicos_valor) || 0
    const matDesc = Number(proposal.desconto_materiais_valor) || 0
    // Manter o total líquido coerente
    computedTotal = Math.max(0, computedTotal - srvDesc - matDesc)
  }
  const totalValue = computedTotal

  const formaTipo = (proposal.forma_pagamento_tipo || '50% Sinal + 50% ao Término').trim()
  const formaDetalhe = (proposal.forma_pagamento_detalhe || '').trim()

  interface InstallmentPlan {
    dueDate: string
    value: number
    label: string
  }

  const installments: InstallmentPlan[] = []

  // Regra 1: "À Vista"
  // 1 parcela no valor total, vencimento na data da aceitação
  if (formaTipo === 'À Vista' || formaTipo === 'a_vista') {
    installments.push({
      dueDate: acceptanceDate.toISOString().slice(0, 10),
      value: totalValue,
      label: 'Parcela única à vista',
    })
  }

  // Regra 2: "Faturado _____ dias"
  // 1 parcela com vencimento = data de aceitação + N dias
  else if (formaTipo.startsWith('Faturado')) {
    const days = parseDays(formaDetalhe, 30)
    installments.push({
      dueDate: addDays(acceptanceDate, days),
      value: totalValue,
      label: `Faturado para ${days} dias`,
    })
  }

  // Regra 3: "Parcelas _____" (2x, 3x, 4x, 5x - a cada 30 dias)
  // valor total dividido em N parcelas iguais, vencimentos a cada 30 dias
  else if (formaTipo.startsWith('Parcelas') || formaTipo === 'parcelado') {
    const n = parseInstallments(formaDetalhe, 3)
    const partValue = Math.round((totalValue / n) * 100) / 100
    let accumulated = 0

    for (let i = 1; i <= n; i++) {
      const isLast = i === n
      const val = isLast ? Math.round((totalValue - accumulated) * 100) / 100 : partValue
      accumulated += val
      installments.push({
        dueDate: addDays(acceptanceDate, i * 30),
        value: val,
        label: `Parcela ${i}/${n}`,
      })
    }
  }

  // Regra 4: "50% Sinal + 50% ao Término"
  // 2 lançamentos: 50% na aceitação e 50% na data prevista de término/prazo
  else if (formaTipo.includes('50% Sinal') || formaTipo === '50_50' || formaTipo === 'sinal_50') {
    const half1 = Math.round(totalValue * 0.5 * 100) / 100
    const half2 = Math.round((totalValue - half1) * 100) / 100

    // Extrair dias do prazo_execucao se houver (ex: "20 DIAS", "30 dias corridos")
    const prazoDias = parseDays(proposal.prazo_execucao, 30)

    installments.push({
      dueDate: acceptanceDate.toISOString().slice(0, 10),
      value: half1,
      label: 'Entrada / Sinal 50%',
    })
    installments.push({
      dueDate: addDays(acceptanceDate, prazoDias),
      value: half2,
      label: `Término da obra (50% - ${prazoDias} dias)`,
    })
  }

  // Regra 5: "Sinal (30% a 50%) + Parcelas (2 a 5)"
  // sinal de X% na aceitação e o restante em N parcelas a cada 30 dias
  else if (formaTipo.startsWith('Sinal')) {
    // Tentar extrair % de sinal do texto ou campos (ex: "Sinal de 30% + 3 parcelas", "30%|3x")
    let percentualSinal = 30
    const matchPercent = formaDetalhe.match(/(\d{1,2})\s*%/)
    if (matchPercent) {
      percentualSinal = Math.min(95, Math.max(5, parseInt(matchPercent[1], 10)))
    }

    // Tentar extrair qtd de parcelas
    let numParcelas = 3
    const matchParc = formaDetalhe.match(/(\d+)\s*(?:x|vezes|parcelas?)/i)
    if (matchParc) {
      numParcelas = Math.min(24, Math.max(1, parseInt(matchParc[1], 10)))
    } else {
      // Se tiver formato "30% + 3 parcelas" ou só dígitos adicionais
      const nums = formaDetalhe.match(/\d+/g)
      if (nums && nums.length >= 2) {
        numParcelas = Math.min(24, Math.max(1, parseInt(nums[1], 10)))
      }
    }

    const valorSinal = Math.round(totalValue * (percentualSinal / 100) * 100) / 100
    const restante = totalValue - valorSinal

    installments.push({
      dueDate: acceptanceDate.toISOString().slice(0, 10),
      value: valorSinal,
      label: `Sinal (${percentualSinal}%)`,
    })

    const valorParcela = Math.round((restante / numParcelas) * 100) / 100
    let accRestante = 0

    for (let i = 1; i <= numParcelas; i++) {
      const isLast = i === numParcelas
      const val = isLast ? Math.round((restante - accRestante) * 100) / 100 : valorParcela
      accRestante += val
      installments.push({
        dueDate: addDays(acceptanceDate, i * 30),
        value: val,
        label: `Parcela ${i}/${numParcelas}`,
      })
    }
  }

  // Regra 6: "Locação (12, 24, 36, 48, 60 meses)"
  // Taxa de implantação (= valor dos serviços) como primeiro lançamento na aceitação,
  // + N mensalidades conforme o cálculo de locação já implementado no sistema.
  else if (formaTipo.startsWith('Locação')) {
    const meses = parseInstallments(formaDetalhe || String(proposal.meses_locacao || 36), 36)
    const taxaImplantacao = proposal.taxa_implantacao || options?.valorServicos || 0

    // Se temos taxa de implantação definida
    if (taxaImplantacao > 0) {
      installments.push({
        dueDate: acceptanceDate.toISOString().slice(0, 10),
        value: taxaImplantacao,
        label: 'Taxa de Implantação (Serviços de Instalação)',
      })
    }

    // Se temos valor de mensalidade estimado ou calculável
    let mensalidade = 0
    if (options?.custoMateriais && options.custoMateriais > 0) {
      const pricing = calculateLocacaoPricing({
        custoMateriais: options.custoMateriais,
        markup: 1.35,
        valorServicos: taxaImplantacao,
        mesesContrato: meses,
      })
      mensalidade = Math.round(pricing.mensalidadeLocacao * 100) / 100
    } else {
      // Se não temos custo detalhado, divide o valor residual da proposta pelos meses
      const valorEquip = Math.max(0, totalValue - taxaImplantacao)
      // Conforme regra de amortização em metade do tempo
      const mesesAmort = Math.max(1, Math.floor(meses / 2))
      mensalidade = Math.round((valorEquip / mesesAmort) * 100) / 100
    }

    if (mensalidade <= 0 && totalValue > 0) {
      mensalidade = Math.round((totalValue / meses) * 100) / 100
    }

    // Gerar as N mensalidades a cada 30 dias
    for (let i = 1; i <= meses; i++) {
      installments.push({
        dueDate: addDays(acceptanceDate, i * 30),
        value: mensalidade,
        label: `Mensalidade Locação ${i}/${meses}`,
      })
    }
  }

  // Fallback padrão se não caiu em nenhuma das regras
  else {
    installments.push({
      dueDate: acceptanceDate.toISOString().slice(0, 10),
      value: totalValue,
      label: 'Valor total da proposta aceita',
    })
  }

  // 2. Analisar se o orçamento/proposta tem produtos, serviços ou ambos
  let hasProdutos = false
  let hasServicos = false
  let orcProdutosTotal = 0
  let orcServicosTotal = 0

  if (proposal.orcamento_origem) {
    try {
      const qItems = await pb.collection('quote_items').getFullList({
        filter: `orcamento = "${proposal.orcamento_origem}"`,
      })
      for (const qi of qItems as any[]) {
        const itemTipo = qi.tipo_item || 'produto'
        const sub = qi.subtotal || (qi.quantidade || 1) * (qi.preco_unitario || 0)
        if (itemTipo === 'servico') {
          hasServicos = true
          orcServicosTotal += sub
        } else {
          hasProdutos = true
          orcProdutosTotal += sub
        }
      }
    } catch (qErr) {
      console.warn('Não foi possível carregar quote_items para determinar tipo da fatura:', qErr)
    }
  }

  // Fallback com base em options
  if (options?.valorServicos && options.valorServicos > 0) {
    hasServicos = true
    if (!orcServicosTotal) orcServicosTotal = options.valorServicos
  }
  if (options?.custoMateriais && options.custoMateriais > 0) {
    hasProdutos = true
    if (!orcProdutosTotal) orcProdutosTotal = options.custoMateriais
  }

  // Se houver frete cadastrado na proposta, soma na parte de produtos/transporte
  if ((proposal.frete || 0) > 0) {
    hasProdutos = true
    orcProdutosTotal += proposal.frete || 0
  }

  // Determinar tipo padrão: se tiver apenas produtos -> 'produto', caso contrário 'servico' (se for misto, tipo='servico' com nota_divisao='mae' para desdobramento na emissão fiscal)
  const isMisto = hasProdutos && hasServicos
  const defaultTipo: 'servico' | 'produto' = hasProdutos && !hasServicos ? 'produto' : 'servico'

  // 3. Gravar os lançamentos na coleção invoices (Contas a Receber)
  let createdCount = 0
  const totalInstallments = installments.length

  if (isMisto) {
    // PROPOSTA MISTA (PRODUTOS + SERVIÇOS):
    // Gerar DOIS blocos independentes de recebíveis:
    // Bloco 1: "Recebimento NF-e Materiais" (desdobrada_produto, tipo='produto') sobre valor_produtos
    // Bloco 2: "Recebimento NFS-e Serviços" (desdobrada_servico, tipo='servico') sobre valor_servicos
    // Proporção de cada bloco para que a soma = total da fatura
    const ratioProd =
      totalValue > 0 ? orcProdutosTotal / (orcProdutosTotal + orcServicosTotal) : 0.5
    const ratioServ = 1 - ratioProd

    let accProd = 0
    let accServ = 0

    for (let idx = 0; idx < totalInstallments; idx++) {
      const item = installments[idx]
      const isLast = idx === totalInstallments - 1

      const valProd = isLast
        ? Math.round((orcProdutosTotal - accProd) * 100) / 100
        : Math.round(item.value * ratioProd * 100) / 100
      accProd += valProd

      const valServ = isLast
        ? Math.round((orcServicosTotal - accServ) * 100) / 100
        : Math.round(item.value * ratioServ * 100) / 100
      accServ += valServ

      // 3.1 Bloco NF-e Materiais
      if (valProd > 0) {
        const seqProd = await getNextSequence('invoices', 'REC')
        const obsProd =
          `Recebimento NF-e Materiais — Proposta ${proposal.numero} — ${item.label} (${idx + 1}/${totalInstallments}). ${
            proposal.descricao ? `Assunto: ${proposal.descricao}` : ''
          }`.trim()

        await pb.collection('invoices').create({
          numero: seqProd,
          cliente: proposal.cliente,
          tipo: 'produto',
          data_emissao: acceptanceDate.toISOString().slice(0, 10),
          data_vencimento: item.dueDate,
          status: 'Emitida',
          valor: valProd,
          custo_total: 0,
          margem: 100,
          provedor: 'manual',
          link_proposta: proposal.id,
          link_orcamento: proposal.orcamento_origem || null,
          observacoes: obsProd,
          nota_divisao: 'desdobrada_produto',
          valor_produtos: valProd,
          historico_status: [
            {
              data: new Date().toISOString(),
              status_anterior: '',
              novo_status: 'Emitida',
              motivo: `Programação Recebimento NF-e Materiais — Proposta ${proposal.numero} (${item.label})`,
            },
          ],
        })
        createdCount++
      }

      // 3.2 Bloco NFS-e Serviços
      if (valServ > 0) {
        const seqServ = await getNextSequence('invoices', 'REC')
        const obsServ =
          `Recebimento NFS-e Serviços — Proposta ${proposal.numero} — ${item.label} (${idx + 1}/${totalInstallments}). ${
            proposal.descricao ? `Assunto: ${proposal.descricao}` : ''
          }`.trim()

        await pb.collection('invoices').create({
          numero: seqServ,
          cliente: proposal.cliente,
          tipo: 'servico',
          data_emissao: acceptanceDate.toISOString().slice(0, 10),
          data_vencimento: item.dueDate,
          status: 'Emitida',
          valor: valServ,
          custo_total: 0,
          margem: 100,
          provedor: 'manual',
          link_proposta: proposal.id,
          link_orcamento: proposal.orcamento_origem || null,
          observacoes: obsServ,
          nota_divisao: 'desdobrada_servico',
          valor_servicos: valServ,
          historico_status: [
            {
              data: new Date().toISOString(),
              status_anterior: '',
              novo_status: 'Emitida',
              motivo: `Programação Recebimento NFS-e Serviços — Proposta ${proposal.numero} (${item.label})`,
            },
          ],
        })
        createdCount++
      }
    }

    return {
      generated: true,
      count: createdCount,
      total: totalValue,
      message: `Financeiro gerado com separação fiscal: ${createdCount} parcelas criadas (NF-e Materiais R$ ${orcProdutosTotal.toFixed(2)} e NFS-e Serviços R$ ${orcServicosTotal.toFixed(2)}).`,
    }
  }

  // FLUXO UNIFICADO (apenas produtos OU apenas serviços)
  for (let idx = 0; idx < totalInstallments; idx++) {
    const item = installments[idx]
    const seq = await getNextSequence('invoices', 'REC')
    const obs = `Proposta ${proposal.numero} — ${item.label} (${idx + 1}/${totalInstallments}). ${
      proposal.descricao ? `Assunto: ${proposal.descricao}` : ''
    }`.trim()

    await pb.collection('invoices').create({
      numero: seq,
      cliente: proposal.cliente,
      tipo: defaultTipo,
      data_emissao: acceptanceDate.toISOString().slice(0, 10),
      data_vencimento: item.dueDate,
      status: 'Emitida', // Status ativo de conta a receber ("Emitida (Aguardando Pagamento)")
      valor: item.value,
      custo_total: 0,
      margem: 100,
      provedor: 'manual',
      link_proposta: proposal.id,
      link_orcamento: proposal.orcamento_origem || null,
      observacoes: obs,
      nota_divisao: 'unica',
      valor_produtos: orcProdutosTotal > 0 ? orcProdutosTotal : undefined,
      valor_servicos: orcServicosTotal > 0 ? orcServicosTotal : undefined,
      historico_status: [
        {
          data: new Date().toISOString(),
          status_anterior: '',
          novo_status: 'Emitida',
          motivo: `Gerada automaticamente na aceitação da Proposta ${proposal.numero} (${item.label})`,
        },
      ],
    })
    createdCount++
  }

  return {
    generated: true,
    count: createdCount,
    total: installments.reduce((acc, i) => acc + i.value, 0),
    message: `Financeiro gerado com sucesso: ${createdCount} ${
      createdCount === 1 ? 'parcela a receber criada' : 'parcelas a receber criadas'
    }.`,
  }
}
