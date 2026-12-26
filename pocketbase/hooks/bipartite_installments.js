// pocketbase/hooks/bipartite_installments.js
// Helper global para geração idempotente de parcelas de propostas bipartidas
// Regras aprovadas pelo usuário:
// 1. Vencimentos a partir da data de autorização da nota; cada data recebe um PAR de faturas (uma de materiais, uma de serviços) quando pareado.
// 2. Blocos INDEPENDENTES: NF-e de materiais autorizada gera só as parcelas de materiais; NFS-e de serviços gera só as de serviços.
// 3. Valores: rateio com centavo ajustado na última parcela (soma EXATA do bloco).
// 4. IDEMPOTÊNCIA: não duplicar parcelas se já existirem para a mãe/bloco.
// 5. fatura_pai vinculada à mãe para cascata de exclusão/cancelamento funcionar intacta.
// 6. BLOCO DE PRODUTOS (decisão REC-161): as duplicatas da NF-e seguem o PLANO
//    DE PAGAMENTO da proposta vinculada (link_orcamento/link_proposta →
//    proposals.parcelas_json / forma_pagamento): 1º pagamento (sinal %) +
//    N parcelas mensais iguais do restante, com vencimentos mensais
//    consecutivos a partir da data-base já usada pela duplicata única
//    (1º vencimento da fatura: data_vencimento_produto || data_vencimento).
//    Sem plano legível na proposta → fallback: DUPLICATA ÚNICA do total, como
//    hoje (nada é inventado). BLOCO DE SERVIÇOS: permanece como está.

/**
 * Gera parcelas de forma idempotente para um bloco de fatura bipartida.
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
      `fatura_pai = "${mother.id}" && tipo = "${bloco}" && (tipo_documento_financeiro = "recebivel" || parcela_numero > 0) && status != "Cancelada"`,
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
      // Regra v0.0.1145 (todas as rotas): recebível Cancelada não conta como
      // existente — fatura cancelada não trava a regeneração de vencimentos.
      existingProposalReceivables = app.findRecordsByFilter(
        'invoices',
        `link_proposta = "${propostaId}" && tipo = "${bloco}" && tipo_documento_financeiro = "recebivel" && status != "Cancelada"`,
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
  // Soma N meses preservando o dia (ex.: 2027-01-19 + 1m = 2027-02-19).
  // Dia inexistente no mês-alvo (ex.: 31) cai no último dia do mês.
  const addMonths = (d, months) => {
    const nd = new Date(d.getTime())
    const dia = nd.getDate()
    nd.setMonth(nd.getMonth() + months)
    if (nd.getDate() !== dia) nd.setDate(0)
    return nd.toISOString().slice(0, 10)
  }
  // Data-base dos vencimentos do bloco de PRODUTOS: o 1º vencimento da fatura,
  // que é exatamente a data que a duplicata única usa hoje
  // (route_provider_emit: data_vencimento_produto || data_vencimento || +30d).
  const vencBaseProd = () => {
    const dv1 = (mother.getString('data_vencimento_produto') || '').slice(0, 10)
    const dv2 = (mother.getString('data_vencimento') || '').slice(0, 10)
    if (dv1) return dv1
    if (dv2) return dv2
    return addDays(baseDate, 30)
  }

  let dueDates = []
  let parcelValues = []
  let numParcelas = 3
  let planoOrigem = ''

  // ========================================================================
  // BLOCO DE PRODUTOS — PLANO DE PAGAMENTO DA PROPOSTA (ex.: "Sinal de 40% +
  // 3 parcelas mensais"). O plano é lido de proposals.parcelas_json
  // (estruturado, com { tipo: 'sinal' | 'parcela', valor }) ou, na falta,
  // parseado de forma_pagamento_tipo/detalhe (espelho de src/lib/proposalParcelas.ts).
  // Os VALORES são recalculados sobre o total do bloco (percentual do sinal +
  // N parcelas iguais do restante, centavo na última), pois o parcelas_json da
  // proposta é proporcional ao TOTAL da proposta, não ao bloco. Sem plano
  // legível → fallback: DUPLICATA ÚNICA do total, como hoje.
  // O ramo de SERVIÇOS permanece intocado.
  // ========================================================================
  if (isProd && parcelasJsonArr.length > 0) {
    let valSinalPlano = 0
    const itensParcela = []
    for (let pi = 0; pi < parcelasJsonArr.length; pi++) {
      const itP = parcelasJsonArr[pi]
      if (!itP) continue
      const descP = String(itP.descricao || '')
      const ehSinal = itP.tipo === 'sinal' || /sinal/i.test(descP)
      const ehParcela = itP.tipo === 'parcela' || /parcela/i.test(descP)
      if (ehSinal && valSinalPlano === 0) {
        valSinalPlano = Number(itP.valor) || 0
      } else if (ehParcela && Number(itP.valor) > 0) {
        itensParcela.push(Number(itP.valor))
      }
    }
    const somaPlano = valSinalPlano + itensParcela.reduce((a, b) => a + b, 0)
    if (
      valSinalPlano > 0 &&
      itensParcela.length > 0 &&
      itensParcela.length <= 24 &&
      somaPlano > 0
    ) {
      const percentualSinal = Math.min(
        95,
        Math.max(5, Math.round((valSinalPlano / somaPlano) * 100)),
      )
      const nMensais = itensParcela.length
      const vencBase = vencBaseProd()
      const valSinal = Math.round(valorBloco * (percentualSinal / 100) * 100) / 100
      const restante = Math.round((valorBloco - valSinal) * 100) / 100
      const valParcela = Math.round((restante / nMensais) * 100) / 100
      let accM = 0
      parcelValues = [valSinal]
      dueDates = [vencBase]
      for (let km = 1; km <= nMensais; km++) {
        const isL = km === nMensais
        const val = isL ? Math.round((restante - accM) * 100) / 100 : valParcela
        accM += val
        parcelValues.push(val)
        dueDates.push(addMonths(new Date(vencBase + 'T12:00:00Z'), km))
      }
      numParcelas = parcelValues.length
      planoOrigem =
        'proposta.parcelas_json (sinal ' +
        percentualSinal +
        '% + ' +
        nMensais +
        ' parcelas mensais)'
    }
  }

  if (isProd && !planoOrigem && parcelasJsonArr.length === 0) {
    // Sem parcelas_json: plano legível direto da condição de pagamento da proposta
    if (regimeOrigemTipo === 'Sinal (30% a 50%) + Parcelas (2 a 5)') {
      const mPercent = regimeOrigemDetalhe.match(/(\d{1,2})\s*%/)
      const mParc = regimeOrigemDetalhe.match(/(\d+)\s*(?:x|vezes|parcelas?)/i)
      if (mPercent && mParc) {
        const percentualSinal = Math.min(95, Math.max(5, parseInt(mPercent[1], 10)))
        const nMensais = Math.min(24, Math.max(1, parseInt(mParc[1], 10)))
        const vencBase = vencBaseProd()
        const valSinal = Math.round(valorBloco * (percentualSinal / 100) * 100) / 100
        const restante = Math.round((valorBloco - valSinal) * 100) / 100
        const valParcela = Math.round((restante / nMensais) * 100) / 100
        let accM = 0
        parcelValues = [valSinal]
        dueDates = [vencBase]
        for (let km = 1; km <= nMensais; km++) {
          const isL = km === nMensais
          const val = isL ? Math.round((restante - accM) * 100) / 100 : valParcela
          accM += val
          parcelValues.push(val)
          dueDates.push(addMonths(new Date(vencBase + 'T12:00:00Z'), km))
        }
        numParcelas = parcelValues.length
        planoOrigem =
          'proposta.forma_pagamento_detalhe (sinal ' +
          percentualSinal +
          '% + ' +
          nMensais +
          ' parcelas mensais)'
      }
    }
  }

  if (isProd && !planoOrigem) {
    if (parcelasJsonArr.length > 0) {
      // parcelas_json SEM estrutura sinal+parcelas (plano simples Nx): honra o plano existente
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

        let vPart = 0
        if (typeof pItem.valor_materiais === 'number' && pItem.valor_materiais > 0) {
          vPart = pItem.valor_materiais
        }
        parcelValues.push(vPart)
      }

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
      // Fallback SEM plano legível na proposta: DUPLICATA ÚNICA do total (como hoje)
      let nCalc = 0
      if (regimeOrigemTipo === 'À Vista' || regimeOrigemTipo === 'a_vista') {
        nCalc = 1
      } else if (regimeOrigemTipo.startsWith('Parcelas') || regimeOrigemTipo === 'parcelado') {
        const mP = regimeOrigemDetalhe.match(/\d+/)
        nCalc = mP ? Math.max(1, parseInt(mP[0], 10)) : 0
      } else if (regimeOrigemTipo.startsWith('Faturado')) {
        nCalc = 1
      }

      if (nCalc === 1) {
        numParcelas = 1
        const diasPrazo = regimeOrigemTipo.startsWith('Faturado')
          ? (function () {
              const m = regimeOrigemDetalhe.match(/\d+/)
              return m ? parseInt(m[0], 10) : 30
            })()
          : 7 // À vista = 7 dias da emissão (regra permanente)
        dueDates = [datasPareadas[0] || addDays(baseDate, diasPrazo)]
        parcelValues = [valorBloco]
      } else if (nCalc > 1) {
        numParcelas = nCalc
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
      } else {
        // Nenhum plano legível (nem regime reconhecido): duplicata única do total,
        // com o 1º vencimento da fatura — a mesma data-base que o emissor usa hoje.
        numParcelas = 1
        dueDates = [vencBaseProd()]
        parcelValues = [valorBloco]
      }
    }
  }

  if (!isProd) {
    // BLOCO DE SERVIÇOS — comportamento legado intocado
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

        let vPart = 0
        if (typeof pItem.valor_servicos === 'number' && pItem.valor_servicos > 0) {
          vPart = pItem.valor_servicos
        }
        parcelValues.push(vPart)
      }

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

  // LOG DE PROVA (exigência do usuário): lista das duplicatas geradas
  // (número, valor, vencimento) antes da gravação dos recebíveis.
  const provaDuplicatas = []
  for (let i = 0; i < numParcelas; i++) {
    provaDuplicatas.push({
      numero: String(i + 1).padStart(3, '0'),
      valor: Math.round((Number(parcelValues[i]) || 0) * 100) / 100,
      vencimento: String(dueDates[i] || '').slice(0, 10),
    })
  }
  console.log(
    'PROVA_DUPLICATAS_: ' +
      numLimpo +
      ' bloco=' +
      (isProd ? 'produto' : 'servico') +
      ' plano=' +
      (planoOrigem || 'fallback') +
      ' total_bloco=' +
      valorBloco.toFixed(2) +
      ' duplicatas=' +
      JSON.stringify(provaDuplicatas),
  )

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
  } else if (planoOrigem) {
    mother.set(
      'financeiro_status_detalhe',
      `Duplicatas conforme o plano de pagamento da proposta (${planoOrigem}) geradas para ${isProd ? 'Materiais' : 'Serviços'}. Aguardando emissão da nota do outro bloco.`,
    )
  } else {
    mother.set(
      'financeiro_status_detalhe',
      `Parcelas de ${isProd ? 'Materiais' : 'Serviços'} geradas. Aguardando emissão da nota do outro bloco.`,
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
    motivo: `${createdCount} parcela(s) de recebimento gerada(s) com sucesso para o bloco de ${compLabel} (R$ ${createdTotal.toFixed(2)}).`,
  })
  mother.set('historico_status', JSON.stringify(maeHistory.slice(0, 30)))

  app.save(mother)

  return {
    count: createdCount,
    total: createdTotal,
    message: `${createdCount} parcela(s) de ${compLabel} gerada(s) com sucesso (R$ ${createdTotal.toFixed(2)}).`,
    ja_existia: false,
  }
}

module.exports = { generateBipartiteInstallmentsForBlock }
globalThis.__generateBipartiteInstallmentsForBlock = generateBipartiteInstallmentsForBlock
console.log('[LIB_CARREGADA] bipartite_installments.js | via require')
