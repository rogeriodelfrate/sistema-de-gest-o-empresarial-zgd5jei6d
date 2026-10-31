import pb from '@/lib/pocketbase/client'
import { ProposalModel, getNextSequence, calculateLocacaoPricing, ProductModel } from '@/types/erp'
import { sanitizeRelation, sanitizeText } from '@/lib/pocketbase/payload'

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

  // 2. Analisar se o orçamento/proposta tem produtos, serviços ou ambos e carregar itens estruturados
  let hasProdutos = false
  let hasServicos = false
  let orcProdutosTotal = 0
  let orcServicosTotal = 0

  const quoteItemsList: any[] = []

  if (proposal.orcamento_origem) {
    try {
      const qItems = await pb.collection('quote_items').getFullList({
        filter: `orcamento = "${proposal.orcamento_origem}"`,
        expand: 'produto',
      })
      quoteItemsList.push(...qItems)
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

  // Carregar produtos vinculados para preencher metadados fiscais nos itens (NCM, CFOP, LC116, etc.)
  const quoteProdIds = Array.from(
    new Set(
      quoteItemsList
        .map((qi) => qi.produto)
        .filter((pId): pId is string =>
          Boolean(pId && typeof pId === 'string' && pId.trim().length > 0),
        ),
    ),
  )

  const productMetaMap = new Map<string, ProductModel>()
  if (quoteProdIds.length > 0) {
    try {
      const filterProds = quoteProdIds.map((id) => `id = "${id}"`).join(' || ')
      const prods = await pb.collection('products').getFullList<ProductModel>({
        filter: filterProds,
      })
      prods.forEach((p) => productMetaMap.set(p.id, p))
    } catch (pErr) {
      console.warn('Não foi possível carregar metadados fiscais dos produtos de quote_items:', pErr)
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

  // NOVO MODELO FINANCEIRO (FRENTE C):
  // 1. Geração de Notas Fiscais no valor INTEGRAL por natureza:
  //    - NF-e de materiais para o valor integral de PRODUTOS (orcProdutosTotal)
  //    - NFS-e de serviços para o valor integral de SERVIÇOS (orcServicosTotal)
  //    NUNCA dividir o total pelo número de faturas!
  // 2. Contas a Receber (vencimentos) gerados SEPARADAMENTE das notas fiscais,
  //    conforme as condições comerciais descritas na proposta (ex: 3x Cartão de Crédito).
  // 3. Controle de pagamento: NF-e + NFS-e pagas juntas ou separadas.
  const modoPagamento = (proposal as any).modo_pagamento_fiscal || 'juntas'
  const cartaoModo = (proposal as any).cartao_modalidade || 'parcelado'
  const taxaAntecipacao = (proposal as any).taxa_antecipacao_percentual || 0

  let nfeNotaId: string | null = null
  let nfseNotaId: string | null = null

  // A) NOTA FISCAL DE MATERIAIS (VALOR INTEGRAL DE PRODUTOS)
  if (orcProdutosTotal > 0) {
    const seqNfe = await getNextSequence('invoices', 'REC')
    const duplicatasNfe = installments.map((inst, di) => {
      const prop = inst.value / totalValue
      const isL = di === totalInstallments - 1
      const val = isL
        ? Math.round((orcProdutosTotal - inst.value * prop * di) * 100) / 100
        : Math.round(orcProdutosTotal * prop * 100) / 100
      return {
        numero: String(di + 1).padStart(3, '0'),
        data_vencimento: inst.dueDate,
        valor: val > 0 ? val : orcProdutosTotal,
      }
    })

    const nfeRec = await pb.collection('invoices').create({
      numero: seqNfe,
      cliente: proposal.cliente,
      tipo: 'produto',
      data_emissao: acceptanceDate.toISOString().slice(0, 10),
      data_vencimento: installments[0]?.dueDate || acceptanceDate.toISOString().slice(0, 10),
      status: 'Emitida',
      valor: orcProdutosTotal,
      valor_produtos: orcProdutosTotal,
      valor_servicos: 0,
      custo_total: 0,
      margem: 100,
      provedor: 'manual',
      link_proposta: proposal.id,
      link_orcamento: proposal.orcamento_origem || null,
      nota_divisao: 'desdobrada_produto',
      tipo_documento_financeiro: 'nota_fiscal',
      modo_pagamento_fiscal: modoPagamento,
      duplicatas_json: duplicatasNfe,
      observacoes:
        `NF-e de Materiais no valor integral dos produtos (R$ ${orcProdutosTotal.toFixed(2)}) — Proposta ${proposal.numero}. ${proposal.descricao ? `Assunto: ${proposal.descricao}` : ''}`.trim(),
      historico_status: [
        {
          data: new Date().toISOString(),
          status_anterior: '',
          novo_status: 'Emitida',
          motivo: `Nota fiscal de materiais gerada no valor integral dos produtos (R$ ${orcProdutosTotal.toFixed(2)}) conforme novo modelo fiscal`,
        },
      ],
    })
    nfeNotaId = nfeRec.id
    createdCount++

    // Gravar itens na tabela invoice_items da NF-e de materiais (produtos)
    const quoteProdItems = quoteItemsList.filter((qi) => (qi.tipo_item || 'produto') !== 'servico')
    for (const qi of quoteProdItems) {
      const prodId = qi.produto || ''
      const prodMeta = prodId
        ? (qi.expand?.produto as ProductModel) || productMetaMap.get(prodId)
        : undefined
      const sub =
        Number(qi.subtotal) || (Number(qi.quantidade) || 1) * (Number(qi.preco_unitario) || 0)
      const unit =
        Number(qi.preco_unitario) || (Number(qi.quantidade) ? sub / Number(qi.quantidade) : sub)

      await pb
        .collection('invoice_items')
        .create({
          fatura: nfeRec.id,
          produto: sanitizeRelation(prodId),
          nome_item: qi.nome_item || prodMeta?.nome || 'Item de Material',
          quantidade: Number(qi.quantidade) || 1,
          preco_unitario: unit,
          subtotal: sub,
          custo_unitario: Number(prodMeta?.custo_unitario) || 0,
          ncm: sanitizeText(prodMeta?.ncm),
          cfop: sanitizeText(prodMeta?.cfop || '5.102'),
          codigo_emissao: '',
          codigo_municipal: '',
          cnae: '',
          lc116: '',
          lc116_codigo6: '',
          aliquota_icms: prodMeta?.aliquota_icms || null,
          aliquota_ipi: prodMeta?.aliquota_ipi || null,
        })
        .catch((itemErr) => {
          console.warn(
            `[generateReceivablesForProposal] Falha ao inserir item em invoice_items (NF-e ${seqNfe}):`,
            itemErr,
          )
        })
    }
  }

  // B) NOTA FISCAL DE SERVIÇOS (VALOR INTEGRAL DE SERVIÇOS)
  if (orcServicosTotal > 0) {
    const seqNfse = await getNextSequence('invoices', 'REC')
    const nfseRec = await pb.collection('invoices').create({
      numero: seqNfse,
      cliente: proposal.cliente,
      tipo: 'servico',
      data_emissao: acceptanceDate.toISOString().slice(0, 10),
      data_vencimento: installments[0]?.dueDate || acceptanceDate.toISOString().slice(0, 10),
      status: 'Emitida',
      valor: orcServicosTotal,
      valor_produtos: 0,
      valor_servicos: orcServicosTotal,
      custo_total: 0,
      margem: 100,
      provedor: 'manual',
      link_proposta: proposal.id,
      link_orcamento: proposal.orcamento_origem || null,
      nota_divisao: 'desdobrada_servico',
      tipo_documento_financeiro: 'nota_fiscal',
      modo_pagamento_fiscal: modoPagamento,
      observacoes:
        `NFS-e de Serviços no valor integral da mão de obra (R$ ${orcServicosTotal.toFixed(2)}) — Proposta ${proposal.numero}. ${proposal.descricao ? `Assunto: ${proposal.descricao}` : ''}`.trim(),
      historico_status: [
        {
          data: new Date().toISOString(),
          status_anterior: '',
          novo_status: 'Emitida',
          motivo: `Nota fiscal de serviços gerada no valor integral da mão de obra (R$ ${orcServicosTotal.toFixed(2)}) conforme novo modelo fiscal`,
        },
      ],
    })
    nfseNotaId = nfseRec.id
    createdCount++

    // Gravar itens na tabela invoice_items da NFS-e de serviços
    const quoteSrvItems = quoteItemsList.filter((qi) => (qi.tipo_item || 'produto') === 'servico')
    for (const qi of quoteSrvItems) {
      const prodId = qi.produto || ''
      const prodMeta = prodId
        ? (qi.expand?.produto as ProductModel) || productMetaMap.get(prodId)
        : undefined
      const sub =
        Number(qi.subtotal) || (Number(qi.quantidade) || 1) * (Number(qi.preco_unitario) || 0)
      const unit =
        Number(qi.preco_unitario) || (Number(qi.quantidade) ? sub / Number(qi.quantidade) : sub)

      await pb
        .collection('invoice_items')
        .create({
          fatura: nfseRec.id,
          produto: sanitizeRelation(prodId),
          nome_item: qi.nome_item || prodMeta?.nome || 'Prestação de Serviço',
          quantidade: Number(qi.quantidade) || 1,
          preco_unitario: unit,
          subtotal: sub,
          custo_unitario: Number(prodMeta?.custo_unitario) || 0,
          ncm: '',
          cfop: '',
          codigo_emissao: sanitizeText(
            prodMeta?.codigo_emissao || (prodMeta as any)?.codigo_servico_municipal,
          ),
          codigo_municipal: sanitizeText(
            (prodMeta as any)?.codigo_servico_municipal || prodMeta?.codigo_municipal,
          ),
          cnae: sanitizeText(prodMeta?.cnae),
          lc116: sanitizeText(prodMeta?.lc116 || '14.01'),
          lc116_codigo6: sanitizeText(qi.lc116_codigo6 || prodMeta?.lc116_codigo6),
          aliquota_icms: null,
          aliquota_ipi: null,
        })
        .catch((itemErr) => {
          console.warn(
            `[generateReceivablesForProposal] Falha ao inserir item em invoice_items (NFS-e ${seqNfse}):`,
            itemErr,
          )
        })
    }
  }

  // C) CONTAS A RECEBER (VENCIMENTOS) SEPARADOS DAS NOTAS
  if (isMisto && modoPagamento === 'separadas') {
    // Modo separado: parcelas separadas para produtos e serviços
    let accP = 0
    let accS = 0
    const ratioProd = orcProdutosTotal / (orcProdutosTotal + orcServicosTotal)
    const ratioServ = 1 - ratioProd

    for (let idx = 0; idx < totalInstallments; idx++) {
      const item = installments[idx]
      const isLast = idx === totalInstallments - 1

      const valProd = isLast
        ? Math.round((orcProdutosTotal - accP) * 100) / 100
        : Math.round(item.value * ratioProd * 100) / 100
      accP += valProd

      const valServ = isLast
        ? Math.round((orcServicosTotal - accS) * 100) / 100
        : Math.round(item.value * ratioServ * 100) / 100
      accS += valServ

      if (valProd > 0) {
        const seqP = await getNextSequence('invoices', 'REC')
        await pb.collection('invoices').create({
          numero: seqP,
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
          tipo_documento_financeiro: 'recebivel',
          fatura_pai: nfeNotaId || undefined,
          modo_pagamento_fiscal: 'separadas',
          cartao_modalidade: cartaoModo,
          parcela_numero: idx + 1,
          parcelas_total: totalInstallments,
          observacoes: `Contas a Receber (Produtos) — ${item.label} (${idx + 1}/${totalInstallments}) — Proposta ${proposal.numero}. Vencimento: ${item.dueDate}`,
          historico_status: [
            {
              data: new Date().toISOString(),
              status_anterior: '',
              novo_status: 'Emitida',
              motivo: `Recebível de produtos ${idx + 1}/${totalInstallments} alocado no fluxo financeiro`,
            },
          ],
        })
        createdCount++
      }

      if (valServ > 0) {
        const seqS = await getNextSequence('invoices', 'REC')
        await pb.collection('invoices').create({
          numero: seqS,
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
          tipo_documento_financeiro: 'recebivel',
          fatura_pai: nfseNotaId || undefined,
          modo_pagamento_fiscal: 'separadas',
          cartao_modalidade: cartaoModo,
          parcela_numero: idx + 1,
          parcelas_total: totalInstallments,
          observacoes: `Contas a Receber (Serviços) — ${item.label} (${idx + 1}/${totalInstallments}) — Proposta ${proposal.numero}. Vencimento: ${item.dueDate}`,
          historico_status: [
            {
              data: new Date().toISOString(),
              status_anterior: '',
              novo_status: 'Emitida',
              motivo: `Recebível de serviços ${idx + 1}/${totalInstallments} alocado no fluxo financeiro`,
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
      message: `Novo modelo financeiro aplicado: Notas integrais (NF-e R$ ${orcProdutosTotal.toFixed(2)} e NFS-e R$ ${orcServicosTotal.toFixed(2)}) + Recebíveis separados criados com sucesso!`,
    }
  }

  // RECEBÍVEIS UNIFICADOS (modoPagamento === 'juntas' ou proposta só de produtos ou só de serviços)
  const isCartaoAntecipado = cartaoModo === 'antecipado'
  for (let idx = 0; idx < totalInstallments; idx++) {
    const item = installments[idx]
    const seq = await getNextSequence('invoices', 'REC')
    const obs =
      `Contas a Receber — Proposta ${proposal.numero} — ${item.label} (${idx + 1}/${totalInstallments}). Cobre as notas juntas. Vencimento: ${item.dueDate}. ${
        proposal.descricao ? `Assunto: ${proposal.descricao}` : ''
      }`.trim()

    await pb.collection('invoices').create({
      numero: seq,
      cliente: proposal.cliente,
      tipo: defaultTipo,
      data_emissao: acceptanceDate.toISOString().slice(0, 10),
      data_vencimento: item.dueDate,
      status: 'Emitida',
      valor: item.value,
      custo_total: 0,
      margem: 100,
      provedor: 'manual',
      link_proposta: proposal.id,
      link_orcamento: proposal.orcamento_origem || null,
      tipo_documento_financeiro: 'recebivel',
      fatura_pai: nfeNotaId || nfseNotaId || undefined,
      modo_pagamento_fiscal: 'juntas',
      cartao_modalidade: cartaoModo,
      parcela_numero: idx + 1,
      parcelas_total: totalInstallments,
      taxa_antecipacao_percentual: isCartaoAntecipado ? taxaAntecipacao : undefined,
      valor_antecipado_liquido: isCartaoAntecipado ? item.value : undefined,
      data_antecipacao: isCartaoAntecipado ? acceptanceDate.toISOString().slice(0, 10) : undefined,
      observacoes: obs,
      nota_divisao: 'unica',
      historico_status: [
        {
          data: new Date().toISOString(),
          status_anterior: '',
          novo_status: 'Emitida',
          motivo: `Recebível ${idx + 1}/${totalInstallments} alocado no fluxo financeiro conforme condições da Proposta ${proposal.numero}`,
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
