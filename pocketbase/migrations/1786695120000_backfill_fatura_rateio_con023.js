// v0.0.758+ — BACKFILL REAL: fatura-mãe de rateio do contrato CON-023
// (Atlanta Locação de Mão de Obra Ltda), encerrado em 2026-11-20 com o
// período de 01/11/2026 a 20/11/2026 — o encerramento NÃO gerou a fatura
// (bug do fluxo v0.0.655/v0.0.662), e o usuário precisa dela para emitir
// a nota no módulo Fiscal.
//
// Cálculo proporcional (idêntico ao cron validado, cron_invoices.js):
//   (valor_mensal / dias do mês) × dia final = (1305 / 30) × 20 = 870,00
//
// A fatura criada é REAL (backfill de caso real): NADA é apagado depois
// da prova. A prova roda SÓ no apply — relê o registro criado e asserre
// valor, observação, vínculo ao contrato e item fiscal.
//
// IDEMPOTENTE: se já existir fatura do contrato com a observação de rateio
// deste período, NÃO cria de novo (rodar 2× não duplica).
//
// NOTA sobre o id do contrato: o briefing citava "Q8D0WjKwUvBbGJ4fTqk8zL",
// mas esse id NÃO existe em contracts — o registro real de CON-023 (valor
// mensal 1305,00, status Encerrado, data_fim 2026-11-20, mesma observação
// de rateio) tem id 9gt22jspgvaz7vy. A migration resolve o contrato por
// NUMERO (fonte canônica do caso) com fallback para o id citado.

migrate(
  (app) => {
    const OBS_RATEIO_EXATA = 'Rateio referente ao período de 01/11/2026 a 20/11/2026'
    const CONTRATO_ID_CITADO = 'Q8D0WjKwUvBbGJ4fTqk8zL'
    const CONTRATO_NUMERO = 'CON-023'

    // ---------------------------------------------------------------
    // 1. Resolver o contrato (por numero; fallback id citado)
    // ---------------------------------------------------------------
    let contract = null
    try {
      contract = app.findFirstRecordByData('contracts', 'numero', CONTRATO_NUMERO)
    } catch (_) {
      contract = null
    }
    if (!contract) {
      try {
        contract = app.findRecordById('contracts', CONTRATO_ID_CITADO)
      } catch (_) {
        contract = null
      }
    }
    if (!contract) {
      throw new Error(
        '[backfill CON-023] Contrato não encontrado (numero ' +
          CONTRATO_NUMERO +
          ' nem id ' +
          CONTRATO_ID_CITADO +
          ') — nada foi criado.',
      )
    }
    const contratoId = contract.id
    const valorMensal = Math.round((contract.getFloat('valor_mensal') || 0) * 100) / 100
    console.log(
      '[backfill CON-023] Contrato resolvido: id=' +
        contratoId +
        ' numero=' +
        (contract.getString('numero') || '') +
        ' cliente=' +
        contract.getString('cliente') +
        ' valor_mensal=' +
        valorMensal.toFixed(2),
    )
    if (valorMensal <= 0) {
      throw new Error(
        '[backfill CON-023] Contrato sem valor_mensal válido (' +
          valorMensal +
          ') — nada foi criado.',
      )
    }

    // ---------------------------------------------------------------
    // 2. Idempotência: fatura de rateio deste período já existe?
    // ---------------------------------------------------------------
    const existentes = app.findRecordsByFilter(
      'invoices',
      'contrato_id = "' +
        contratoId +
        '" && observacoes ~ "Rateio referente ao período de 01/11/2026 a 20/11/2026"',
      '-created',
      10,
      0,
    )
    if (existentes && existentes.length > 0) {
      console.log(
        '[backfill CON-023] Idempotência: fatura de rateio já existe (' +
          existentes[0].getString('numero') +
          ', id=' +
          existentes[0].id +
          ') — nada criado.',
      )
      return
    }

    // ---------------------------------------------------------------
    // 3. Itens fiscais do contrato (espelho do itens_json)
    // ---------------------------------------------------------------
    let itensContrato = []
    try {
      const raw = contract.getString('itens_json') || '[]'
      const parsed = JSON.parse(raw)
      if (Array.isArray(parsed)) itensContrato = parsed
    } catch (_) {
      itensContrato = []
    }
    itensContrato = itensContrato.filter(
      (it) => it && it.cobrar_mensalmente !== false && it.informativo !== true,
    )
    if (itensContrato.length === 0) {
      itensContrato = [
        {
          nome: 'Serviços contratados - ' + OBS_RATEIO_EXATA,
          quantidade: 1,
          preco: 0,
          lc116: contract.getString('lc116_codigo') || '14.06',
          codigo_municipal: '07498',
          cnae: '43.21-5-00',
        },
      ]
    }

    // ---------------------------------------------------------------
    // 4. Cálculo do rateio — MESMA fórmula do cron (validado)
    //    (1305,00 / 30 dias de nov/2026) × 20 dias = 870,00
    // ---------------------------------------------------------------
    const ANO = 2026
    const MES = 11 // novembro — 30 dias
    const DIA_FINAL = 20
    const diasNoMes = new Date(Date.UTC(ANO, MES, 0)).getUTCDate() // 30
    const valorRateio = Math.round((valorMensal / diasNoMes) * DIA_FINAL * 100) / 100

    // ---------------------------------------------------------------
    // 5. Criar a fatura-mãe de rateio (espelho do fluxo do cron)
    // ---------------------------------------------------------------
    const hojeYmd = new Date().toISOString().slice(0, 10)

    // Número na sequência NORMAL de REC (sem sufixo) — mesma mecânica
    // validada do cron (getNextRecInvoiceNumber).
    let maxSeq = 0
    const recs = app.findRecordsByFilter('invoices', 'numero ~ "REC"', '-created', 300, 0)
    for (let i = 0; i < recs.length; i++) {
      const m = (recs[i].getString('numero') || '').match(/REC-?(\d+)/i)
      if (m && m[1]) {
        const v = parseInt(m[1], 10)
        if (!isNaN(v) && v > maxSeq) maxSeq = v
      }
    }
    const numeroFatura = 'REC-' + String(maxSeq + 1).padStart(4, '0')

    // Vencimento pelo dia do contrato — regra v0.0.616 (contratos NUNCA à
    // vista): dia_vencimento do mês; se já passou, mês seguinte.
    const diaVenc = contract.getInt('dia_vencimento') || 10
    const hoje = new Date()
    let vencDate = new Date(hoje.getFullYear(), hoje.getMonth(), diaVenc)
    if (vencDate <= hoje) {
      vencDate = new Date(hoje.getFullYear(), hoje.getMonth() + 1, diaVenc)
    }

    // Provedor fiscal do singleton (mesma origem do cron).
    let provedor = 'focus_nfe'
    try {
      const fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
      if (fs && fs.getString('provedor')) provedor = fs.getString('provedor')
    } catch (_) {}

    const round2 = (v) => Math.round((Number(v) || 0) * 100) / 100

    const faturaCol = app.findCollectionByNameOrId('invoices')
    const fatura = new Record(faturaCol)
    fatura.set('numero', numeroFatura)
    fatura.set('cliente', contract.getString('cliente'))
    fatura.set('tipo', 'servico')
    fatura.set('tipo_documento_financeiro', 'recebivel')
    // 'Pendente' não é status de invoices — fatura pronta para emissão
    // fica 'Rascunho' (mesmo fluxo do cron/rotina; é o que o módulo Fiscal
    // emite).
    fatura.set('status', 'Rascunho')
    fatura.set('data_emissao', hojeYmd)
    fatura.set('data_vencimento', vencDate.toISOString().slice(0, 10))
    fatura.set('valor', valorRateio)
    fatura.set('valor_servicos', valorRateio)
    fatura.set('valor_produtos', 0)
    fatura.set('custo_total', 0)
    fatura.set('margem', 100)
    fatura.set('provedor', provedor)
    fatura.set('contrato_id', contratoId)
    fatura.set('observacoes', OBS_RATEIO_EXATA)
    fatura.set('historico_status', [
      {
        data: new Date().toISOString(),
        status_anterior: '',
        novo_status: 'Rascunho',
        motivo:
          'Backfill: fatura de rateio do encerramento do contrato ' +
          CONTRATO_NUMERO +
          ' (período 01/11/2026 a 20/11/2026) criada por migration.',
      },
    ])
    app.save(fatura)

    // Itens fiscais da fatura — espelho dos itens do contrato com a PARCELA
    // PROPORCIONAL de cada item no rateio: peso do item = subtotal mensal
    // cobrável do item ÷ soma dos subtotais cobráveis; o ÚLTIMO item absorve
    // o ajuste de centavos para a soma fechar exatamente no rateio (870,00).
    // LC 116 do nível do contrato (14.06, confirmado no cadastro) tem
    // prioridade sobre a do item; cnae/codigo_municipal vêm do item.
    let somaMensalCobravel = 0
    for (let k = 0; k < itensContrato.length; k++) {
      const q = Number(itensContrato[k].quantidade) || 1
      const p = Number(itensContrato[k].preco) || 0
      const sub = Number(itensContrato[k].subtotal)
      somaMensalCobravel += round2(isFinite(sub) && sub > 0 ? sub : q * p)
    }
    if (somaMensalCobravel <= 0) somaMensalCobravel = 1 // evita divisão por zero
    const itensCol = app.findCollectionByNameOrId('invoice_items')
    let acumuladoItens = 0
    for (let k = 0; k < itensContrato.length; k++) {
      const it = itensContrato[k]
      const q = Number(it.quantidade) || 1
      const p = Number(it.preco) || 0
      const subMensal = round2(
        isFinite(Number(it.subtotal)) && Number(it.subtotal) > 0 ? Number(it.subtotal) : q * p,
      )
      let parte =
        k === itensContrato.length - 1
          ? round2(valorRateio - acumuladoItens) // último absorve ajuste de centavos
          : round2((subMensal / somaMensalCobravel) * valorRateio)
      if (parte < 0) parte = 0
      acumuladoItens = round2(acumuladoItens + parte)
      const item = new Record(itensCol)
      item.set('fatura', fatura.id)
      item.set('nome_item', String(it.nome || 'Serviços contratados - ' + OBS_RATEIO_EXATA))
      item.set('quantidade', q)
      item.set('preco_unitario', parte)
      item.set('subtotal', parte)
      const lc116 = String(contract.getString('lc116_codigo') || it.lc116 || '14.06').trim()
      item.set('lc116', lc116)
      if (it.codigo_municipal) item.set('codigo_municipal', String(it.codigo_municipal))
      if (it.cnae) item.set('cnae', String(it.cnae))
      if (it.ncm) item.set('ncm', String(it.ncm))
      if (it.cfop) item.set('cfop', String(it.cfop))
      item.set('aliquota_imposto', 0)
      item.set('valor_imposto', 0)
      app.save(item)
    }

    console.log(
      '[backfill CON-023] Fatura ' +
        numeroFatura +
        ' (id=' +
        fatura.id +
        ') criada: valor=' +
        valorRateio.toFixed(2) +
        ' contrato=' +
        contratoId +
        ' itens=' +
        itensContrato.length +
        '.',
    )

    // ---------------------------------------------------------------
    // 6. PROVA INLINE (roda SÓ no apply — fatura REAL, nada é apagado)
    // ---------------------------------------------------------------
    const reLida = app.findRecordById('invoices', fatura.id)
    const valorRelido = Math.round(reLida.getFloat('valor') * 100) / 100
    if (Math.abs(valorRelido - valorRateio) > 0.01) {
      throw new Error(
        '[backfill CON-023] PROVA FALHOU: valor reído (' +
          valorRelido +
          ') difere do calculado (' +
          valorRateio +
          ').',
      )
    }
    if (Math.abs(valorRelido - 870) > 0.01) {
      throw new Error(
        '[backfill CON-023] PROVA FALHOU: valor esperado ≈ 870,00, obtido ' + valorRelido + '.',
      )
    }
    if ((reLida.getString('observacoes') || '') !== OBS_RATEIO_EXATA) {
      throw new Error(
        '[backfill CON-023] PROVA FALHOU: observação reída ("' +
          reLida.getString('observacoes') +
          '") difere da exata.',
      )
    }
    if (reLida.getString('contrato_id') !== contratoId) {
      throw new Error('[backfill CON-023] PROVA FALHOU: vínculo contrato_id divergente.')
    }
    if (reLida.getString('tipo_documento_financeiro') !== 'recebivel') {
      throw new Error('[backfill CON-023] PROVA FALHOU: tipo não é recebivel.')
    }
    const itensRelidos = app.findRecordsByFilter(
      'invoice_items',
      'fatura = "' + fatura.id + '"',
      'id',
      10,
      0,
    )
    if (!itensRelidos || itensRelidos.length === 0) {
      throw new Error('[backfill CON-023] PROVA FALHOU: fatura sem item fiscal.')
    }
    let subtotalItens = 0
    for (let x = 0; x < itensRelidos.length; x++) {
      subtotalItens += itensRelidos[x].getFloat('subtotal') || 0
    }
    subtotalItens = Math.round(subtotalItens * 100) / 100
    if (Math.abs(subtotalItens - valorRateio) > 0.01) {
      throw new Error(
        '[backfill CON-023] PROVA FALHOU: soma dos subtotais (' +
          subtotalItens +
          ') difere do valor da fatura (' +
          valorRateio +
          ').',
      )
    }

    console.log(
      '[backfill CON-023] PROVA OK: fatura ' +
        numeroFatura +
        ' id=' +
        fatura.id +
        ' valor=' +
        valorRelido.toFixed(2) +
        ' obs exata confere, contrato_id=' +
        contratoId +
        ', itens=' +
        itensRelidos.length +
        ' (soma ' +
        subtotalItens.toFixed(2) +
        '). Fatura REAL — permanece no banco para emissão no módulo Fiscal.',
    )
  },
  (app) => {
    // Revert: remove a fatura de rateio do backfill (e seus itens) se existir.
    let contract = null
    try {
      contract = app.findFirstRecordByData('contracts', 'numero', 'CON-023')
    } catch (_) {
      contract = null
    }
    if (!contract) return
    const faturas = app.findRecordsByFilter(
      'invoices',
      'contrato_id = "' +
        contract.id +
        '" && observacoes ~ "Rateio referente ao período de 01/11/2026 a 20/11/2026"',
      '-created',
      10,
      0,
    )
    for (let i = 0; i < faturas.length; i++) {
      const itens = app.findRecordsByFilter(
        'invoice_items',
        'fatura = "' + faturas[i].id + '"',
        'id',
        50,
        0,
      )
      for (let k = 0; k < itens.length; k++) app.delete(itens[k])
      app.delete(faturas[i])
      console.log(
        '[backfill CON-023] revert: fatura ' + faturas[i].getString('numero') + ' removida.',
      )
    }
  },
)
