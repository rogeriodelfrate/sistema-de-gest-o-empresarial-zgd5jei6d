// pocketbase/hooks/bipartite_installments.js
// Helper global para geração idempotente de parcelas 0/30/60 de propostas bipartidas
// Regras aprovadas pelo usuário:
// 1. Vencimentos 0/30/60 dias a partir da data de autorização da nota; cada data recebe um PAR de faturas (uma de materiais, uma de serviços).
// 2. Blocos INDEPENDENTES: NF-e de materiais autorizada gera só as 3 parcelas de materiais; NFS-e de serviços gera só as 3 de serviços.
// 3. Valores: dividir total do bloco em 3 parcelas com centavo ajustado na última.
// 4. IDEMPOTÊNCIA: não duplicar parcelas se já existirem para a mãe/bloco.
// 5. fatura_pai vinculada à mãe para cascata de exclusão/cancelamento funcionar intacta.

/**
 * Gera parcelas 0/30/60 de forma idempotente para um bloco de fatura bipartida.
 * @param {object} app Instância do PocketBase ($app)
 * @param {string} motherInvoiceId ID da fatura-mãe
 * @param {'produto' | 'servico'} bloco Bloco fiscal autorizado ('produto' ou 'servico')
 * @param {string} [baseDateStr] Data base da autorização (YYYY-MM-DD), default hoje
 * @returns {object} { count: number, total: number, message: string, ja_existia: boolean }
 */
function generateBipartiteInstallmentsForBlock(app, motherInvoiceId, bloco, baseDateStr) {
  if (!motherInvoiceId || !bloco) {
    return { count: 0, total: 0, message: 'Parâmetros inválidos.', ja_existia: false }
  }

  let mother = null
  try {
    mother = app.findFirstRecordByData('invoices', 'id', motherInvoiceId)
  } catch (e) {
    return {
      count: 0,
      total: 0,
      message: 'Fatura-mãe não encontrada: ' + String(e),
      ja_existia: false,
    }
  }

  if (!mother) {
    return { count: 0, total: 0, message: 'Fatura-mãe inexistente.', ja_existia: false }
  }

  // PROTEÇÃO INEGOCIÁVEL: faturas protegidas historicamente
  const numLimpo = (mother.getString('numero') || '').toUpperCase().trim()
  if (['REC-005', 'REC-006', 'REC-007', 'REC-008', 'REC-0012', 'REC-0013'].indexOf(numLimpo) >= 0) {
    return {
      count: 0,
      total: 0,
      message: 'Fatura ' + numLimpo + ' protegida por integridade histórica.',
      ja_existia: true,
    }
  }

  // REGRA ESTRUTURAL (VINCULAÇÃO À QUITAÇÃO EXISTENTE):
  // Se a fatura-mãe já está com status 'Paga' ou possui pagamento registrado no bloco
  // (data_pagamento_produto ou data_pagamento_servico preenchida), NUNCA criar recebível novo!
  // Em vez de duplicar no caixa, vincula à quitação existente.
  const isProd = bloco === 'produto'
  const motherStatus = (mother.getString('status') || '').trim()
  const dataPagProd = (mother.getString('data_pagamento_produto') || '').trim()
  const dataPagServ = (mother.getString('data_pagamento_servico') || '').trim()
  const jaQuitadoBloco = isProd ? !!dataPagProd : !!dataPagServ
  const faturaTotalmentePaga = motherStatus === 'Paga' || (!!dataPagProd && !!dataPagServ)

  if (faturaTotalmentePaga || jaQuitadoBloco) {
    const dataRefPag =
      (isProd ? dataPagProd : dataPagServ) || dataPagProd || dataPagServ || 'registro anterior'
    return {
      count: 0,
      total: 0,
      message: `Fatura ${numLimpo} já possui quitação/pagamento registrado (${dataRefPag}, status="${motherStatus}"). Nenhum recebível adicional gerado (evitada dupla contagem).`,
      ja_existia: true,
      ja_quitado: true,
    }
  }

  // 1. IDEMPOTÊNCIA ESTRITA: Verificar se já existem parcelas recebíveis para este bloco
  const colInvoices = app.findCollectionByNameOrId('invoices')

  // Checar filhas existentes da mãe com tipo correspondente
  let existingChildReceivables = []
  try {
    existingChildReceivables = app.findRecordsByFilter(
      'invoices',
      `fatura_pai = "${mother.id}" && tipo = "${bloco}" && (tipo_documento_financeiro = "recebivel" || parcela_numero > 0)`,
      'parcela_numero',
      100,
      0,
    )
  } catch (_) {}

  if (existingChildReceivables && existingChildReceivables.length > 0) {
    return {
      count: 0,
      total: 0,
      message: `Parcelas de ${isProd ? 'materiais' : 'serviços'} já foram geradas para a fatura-mãe ${numLimpo} (idempotência preservada).`,
      ja_existia: true,
    }
  }

  // Checar se existem recebíveis vinculados à mesma proposta (inclusive manuais ou já gerados)
  const propostaId = mother.getString('link_proposta')
  if (propostaId) {
    let existingProposalReceivables = []
    try {
      existingProposalReceivables = app.findRecordsByFilter(
        'invoices',
        `link_proposta = "${propostaId}" && tipo = "${bloco}" && tipo_documento_financeiro = "recebivel"`,
        'parcela_numero',
        100,
        0,
      )
    } catch (_) {}

    if (existingProposalReceivables && existingProposalReceivables.length > 0) {
      // Reusar recebíveis existentes da proposta: amarrar à fatura_pai se ainda não estiver vinculado
      for (let ep = 0; ep < existingProposalReceivables.length; ep++) {
        const er = existingProposalReceivables[ep]
        if (!er.getString('fatura_pai')) {
          er.set('fatura_pai', mother.id)
          try {
            app.save(er)
          } catch (_) {}
        }
      }
      return {
        count: 0,
        total: 0,
        message: `Recebíveis de ${isProd ? 'materiais' : 'serviços'} da proposta já identificados e vinculados à fatura-mãe ${numLimpo} (reuso estrutural).`,
        ja_existia: true,
      }
    }
  }

  // 2. Determinar o valor do bloco
  const valorBloco = isProd
    ? mother.getFloat('valor_produtos') || 0
    : mother.getFloat('valor_servicos') || 0

  if (valorBloco <= 0) {
    return {
      count: 0,
      total: 0,
      message: `Valor do bloco de ${isProd ? 'materiais' : 'serviços'} é zero ou não informado na fatura-mãe.`,
      ja_existia: false,
    }
  }

  // 3. Determinar o plano de parcelamento e datas a partir do DOCUMENTO DE ORIGEM
  // REGRA ESTRUTURAL DO PROJETO:
  // a) O parcelamento vem SEMPRE do documento gerador (proposal.parcelas_json > contrato > OS > fatura).
  //    NUNCA assumir 'à vista no ato da emissão' sem consultar o documento de origem.
  // b) Se "à vista", regra geral: à vista = 7 dias da emissão (nunca 0 dias).
  // c) Pareamento: se o outro bloco já gerou parcelas, usar as MESMAS datas para parear perfeitamente.
  let proposalRecord = null
  let parcelasJsonArr = []
  let regimeOrigemTipo = ''
  let regimeOrigemDetalhe = ''

  if (propostaId) {
    try {
      proposalRecord = app.findRecordById('proposals', propostaId)
      if (proposalRecord) {
        regimeOrigemTipo = (proposalRecord.getString('forma_pagamento_tipo') || '').trim()
        regimeOrigemDetalhe = (proposalRecord.getString('forma_pagamento_detalhe') || '').trim()
        const rawPj = proposalRecord.getString('parcelas_json')
        if (rawPj) {
          try {
            const parsed = JSON.parse(rawPj)
            if (Array.isArray(parsed) && parsed.length > 0) {
              parcelasJsonArr = parsed
            }
          } catch (_) {}
        }
      }
    } catch (_) {}
  }

  // Se não tem proposta direta, verificar contrato vinculado
  const contratoId = mother.getString('contrato_id')
  if (!proposalRecord && contratoId) {
    try {
      const contractRecord = app.findRecordById('contracts', contratoId)
      if (contractRecord) {
        const propAtreladaId = contractRecord.getString('proposta_id')
        if (propAtreladaId) {
          try {
            const propContrato = app.findRecordById('proposals', propAtreladaId)
            if (propContrato) {
              regimeOrigemTipo = (propContrato.getString('forma_pagamento_tipo') || '').trim()
              regimeOrigemDetalhe = (propContrato.getString('forma_pagamento_detalhe') || '').trim()
              const rawPj = propContrato.getString('parcelas_json')
              if (rawPj) {
                try {
                  const parsed = JSON.parse(rawPj)
                  if (Array.isArray(parsed) && parsed.length > 0) {
                    parcelasJsonArr = parsed
                  }
                } catch (_) {}
              }
            }
          } catch (_) {}
        }
      }
    } catch (_) {}
  }

  // Se não tem proposta nem contrato, verificar OS vinculada
  const osId = mother.getString('link_os')
  if (!proposalRecord && parcelasJsonArr.length === 0 && osId) {
    try {
      const osRecord = app.findRecordById('service_orders', osId)
      if (osRecord) {
        const propOsId = osRecord.getString('proposta_origem')
        if (propOsId) {
          try {
            const propOs = app.findRecordById('proposals', propOsId)
            if (propOs) {
              regimeOrigemTipo = (propOs.getString('forma_pagamento_tipo') || '').trim()
              regimeOrigemDetalhe = (propOs.getString('forma_pagamento_detalhe') || '').trim()
              const rawPj = propOs.getString('parcelas_json')
              if (rawPj) {
                try {
                  const parsed = JSON.parse(rawPj)
                  if (Array.isArray(parsed) && parsed.length > 0) {
                    parcelasJsonArr = parsed
                  }
                } catch (_) {}
              }
            }
          } catch (_) {}
        }
      }
    } catch (_) {}
  }

  const outroBloco = isProd ? 'servico' : 'produto'
  let datasPareadas = []
  try {
    const irmaosRecebiveis = app.findRecordsByFilter(
      'invoices',
      `fatura_pai = "${mother.id}" && tipo = "${outroBloco}" && (tipo_documento_financeiro = "recebivel" || parcela_numero > 0)`,
      'parcela_numero',
      20,
      0,
    )
    if (irmaosRecebiveis && irmaosRecebiveis.length > 0) {
      for (let ir = 0; ir < irmaosRecebiveis.length; ir++) {
        const dtV = irmaosRecebiveis[ir].getString('data_vencimento')
        if (dtV) datasPareadas.push(dtV.slice(0, 10))
      }
    }
  } catch (_) {}

  // Helpers de data
  const baseDate = baseDateStr ? new Date(baseDateStr) : new Date()
  const addDays = (d, days) => {
    const nd = new Date(d.getTime())
    nd.setDate(nd.getDate() + days)
    return nd.toISOString().slice(0, 10)
  }

  let dueDates = []
  let parcelValues = []
  let numParcelas = 3

  if (parcelasJsonArr.length > 0) {
    numParcelas = parcelasJsonArr.length
    for (let pj = 0; pj < parcelasJsonArr.length; pj++) {
      const pItem = parcelasJsonArr[pj]
      const diasItem = Number(pItem.dias)
      const dtP =
        datasPareadas[pj] ||
        pItem.data_vencimento ||
        (Number.isFinite(diasItem)
          ? addDays(baseDate, diasItem)
          : addDays(baseDate, pj === 0 ? 0 : pj * 30))
      dueDates.push(dtP)

      // Se a parcela do JSON já traz valor_materiais ou valor_servicos específico, usar
      let vPart = 0
      if (isProd && typeof pItem.valor_materiais === 'number' && pItem.valor_materiais > 0) {
        vPart = pItem.valor_materiais
      } else if (!isProd && typeof pItem.valor_servicos === 'number' && pItem.valor_servicos > 0) {
        vPart = pItem.valor_servicos
      }
      parcelValues.push(vPart)
    }

    // Se os valores não vieram específicos no parcelas_json, ratear valorBloco proporcionalmente
    const sumVal = parcelValues.reduce((a, b) => a + b, 0)
    if (Math.abs(sumVal - valorBloco) > 0.05) {
      const partBase = Math.round((valorBloco / numParcelas) * 100) / 100
      let accP = 0
      parcelValues = []
      for (let k = 0; k < numParcelas; k++) {
        const isL = k === numParcelas - 1
        const valK = isL ? Math.round((valorBloco - accP) * 100) / 100 : partBase
        accP += valK
        parcelValues.push(valK)
      }
    }
  } else {
    // Sem parcelas_json estruturado: ler regime do documento de origem (ou fallback bipartido padrão 3x)
    let nParcelasCalculadas = 3
    if (regimeOrigemTipo === 'À Vista' || regimeOrigemTipo === 'a_vista') {
      nParcelasCalculadas = 1
    } else if (regimeOrigemTipo.startsWith('Parcelas') || regimeOrigemTipo === 'parcelado') {
      const mP = regimeOrigemDetalhe.match(/\d+/)
      nParcelasCalculadas = mP ? Math.max(1, parseInt(mP[0], 10)) : 3
    } else if (regimeOrigemTipo.startsWith('Faturado')) {
      nParcelasCalculadas = 1
    }

    numParcelas = nParcelasCalculadas
    dueDates = []
    parcelValues = []

    if (numParcelas === 1) {
      const diasPrazo = regimeOrigemTipo.startsWith('Faturado')
        ? (function () {
            const m = regimeOrigemDetalhe.match(/\d+/)
            return m ? parseInt(m[0], 10) : 30
          })()
        : 7 // À vista = 7 dias da emissão (regra permanente)
      dueDates.push(datasPareadas[0] || addDays(baseDate, diasPrazo))
      parcelValues.push(valorBloco)
    } else {
      const partBase = Math.round((valorBloco / numParcelas) * 100) / 100
      let accP = 0
      for (let k = 0; k < numParcelas; k++) {
        const isL = k === numParcelas - 1
        const valK = isL ? Math.round((valorBloco - accP) * 100) / 100 : partBase
        accP += valK
        parcelValues.push(valK)
        const dOffset = k === 0 ? 7 : k * 30
        dueDates.push(datasPareadas[k] || addDays(baseDate, dOffset))
      }
    }
  }

  // 5. Próximo sequencial de fatura REC-XXXX
  let nextSeqNum = 1
  try {
    const lastInvs = app.findRecordsByFilter('invoices', '', '-created', 40, 0)
    for (let li = 0; li < lastInvs.length; li++) {
      const nStr = lastInvs[li].getString('numero') || ''
      const mN = nStr.match(/REC-?(\d+)/i)
      if (mN && mN[1]) {
        const parsedN = parseInt(mN[1], 10)
        if (parsedN >= nextSeqNum) nextSeqNum = parsedN + 1
      }
    }
  } catch (_) {}

  const compLabel = isProd ? 'Materiais (NF-e)' : 'Serviços (NFS-e)'
  const todayStr = new Date().toISOString().slice(0, 10)
  const nowIso = new Date().toISOString()
  let createdCount = 0
  let createdTotal = 0

  for (let i = 0; i < numParcelas; i++) {
    const pVal = parcelValues[i]
    const pDue = dueDates[i]
    const pNum = i + 1
    const pSeq = 'REC-' + String(nextSeqNum++).padStart(4, '0')

    // IDEMPOTÊNCIA POR PARCELA: checar se já existe parcela com mesma fatura_pai, parcela_numero e tipo
    let existingSingle = null
    try {
      existingSingle = app.findFirstRecordByFilter(
        'invoices',
        `fatura_pai = "${mother.id}" && tipo = "${bloco}" && tipo_documento_financeiro = "recebivel" && parcela_numero = ${pNum}`,
      )
    } catch (_) {}

    if (existingSingle) {
      continue
    }

    const rec = new Record(colInvoices)
    rec.set('numero', pSeq)
    rec.set('cliente', mother.getString('cliente'))
    rec.set('endereco_execucao', mother.getString('endereco_execucao') || '')
    rec.set('tipo', bloco)
    rec.set('data_emissao', todayStr)
    rec.set('data_vencimento', pDue)
    rec.set('status', 'Emitida')
    rec.set('valor', pVal)
    rec.set('valor_produtos', isProd ? pVal : 0)
    rec.set('valor_servicos', isProd ? 0 : pVal)
    rec.set('custo_total', 0)
    rec.set('margem', mother.getFloat('margem') || 100)
    rec.set('provedor', 'manual')
    rec.set('link_proposta', mother.getString('link_proposta') || '')
    rec.set('link_orcamento', mother.getString('link_orcamento') || '')
    rec.set('link_os', mother.getString('link_os') || '')
    rec.set('contrato_id', mother.getString('contrato_id') || '')
    rec.set('fatura_pai', mother.id)
    rec.set('tipo_documento_financeiro', 'recebivel')
    rec.set('parcela_numero', pNum)
    rec.set('parcelas_total', numParcelas)
    rec.set(
      'observacoes',
      `Contas a Receber — ${compLabel} — Parcela ${pNum}/${numParcelas} (${pDue}) — Origem: Fatura ${mother.getString('numero')}`,
    )
    rec.set(
      'historico_status',
      JSON.stringify([
        {
          data: nowIso,
          status_anterior: '',
          novo_status: 'Emitida',
          motivo: `Parcela ${pNum}/${numParcelas} (${pDue}) gerada automaticamente após autorização da nota fiscal de ${compLabel}`,
        },
      ]),
    )

    app.save(rec)
    createdCount++
    createdTotal = Math.round((createdTotal + pVal) * 100) / 100
  }

  // RODADA 7 (decisão do usuário): a nota fiscal PARCELADA deve levar TODAS as
  // datas de vencimento no campo de vencimento da nota — gravar duplicatas_json
  // com TODAS as parcelas geradas (o emissor NF-e, route_provider_emit.js, lê
  // este campo e injeta as duplicatas reais no payload). Mantém o 1º vencimento
  // como está (data_vencimento_produto/servico = dueDates[0]).
  try {
    const duplicatasParaGravar = []
    for (let dgi = 0; dgi < dueDates.length; dgi++) {
      duplicatasParaGravar.push({
        numero: String(dgi + 1).padStart(3, '0'),
        data_vencimento: String(dueDates[dgi] || '').slice(0, 10),
        valor: Math.round((Number(parcelValues[dgi]) || 0) * 100) / 100,
      })
    }
    if (duplicatasParaGravar.length > 0) {
      // RODADA 8: duplicatas_json é campo json — grava o VALOR direto (o array);
      // JSON.stringify gravaria uma string que o PocketBase explode em array de caracteres.
      mother.set('duplicatas_json', duplicatasParaGravar)
    }
  } catch (_) {}

  // 6. Atualizar a fatura-mãe com status e vencimentos correspondentes
  if (isProd) {
    mother.set('status_produto', 'Pendente')
    mother.set('data_vencimento_produto', dueDates[0])
  } else {
    mother.set('status_servico', 'Pendente')
    mother.set('data_vencimento_servico', dueDates[0])
  }

  if (!mother.getString('data_vencimento')) {
    mother.set('data_vencimento', dueDates[0])
  }

  // Atualizar detalhe de status financeiro
  const outroTemParcelas = datasPareadas.length >= 3
  if (outroTemParcelas) {
    mother.set(
      'financeiro_status_detalhe',
      'Parcelas 0/30/60 geradas para Materiais e Serviços após autorização fiscal (6 parcelas pareadas)',
    )
  } else {
    mother.set(
      'financeiro_status_detalhe',
      `Parcelas 0/30/60 de ${isProd ? 'Materiais' : 'Serviços'} geradas. Aguardando emissão da nota do outro bloco.`,
    )
  }

  // Registrar histórico na mãe
  let maeHistory = []
  try {
    const rawH = mother.getString('historico_status')
    if (rawH) maeHistory = JSON.parse(rawH)
  } catch (_) {}
  if (!Array.isArray(maeHistory)) maeHistory = []
  maeHistory.unshift({
    data: nowIso,
    status_anterior: mother.getString('status') || 'Emitida',
    novo_status: mother.getString('status') || 'Emitida',
    motivo: `3 parcelas de recebimento (0/30/60) geradas com sucesso para o bloco de ${compLabel} (R$ ${createdTotal.toFixed(2)}).`,
  })
  mother.set('historico_status', JSON.stringify(maeHistory.slice(0, 30)))

  app.save(mother)

  return {
    count: createdCount,
    total: createdTotal,
    message: `${createdCount} parcelas de ${compLabel} geradas com sucesso (R$ ${createdTotal.toFixed(2)}).`,
    ja_existia: false,
  }
}

globalThis.__generateBipartiteInstallmentsForBlock = generateBipartiteInstallmentsForBlock
