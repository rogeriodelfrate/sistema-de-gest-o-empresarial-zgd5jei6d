/// <reference path="../pb_data/types.d.ts" />
/**
 * Revisão da REC-117 (v0.0.1064, migration 1787100000047).
 *
 * A migration 1787100000046 foi marcada como aplicada mas a REC-117 não mudou
 * e nenhum log "[revisao-rec117]" apareceu — aborto silencioso. Suspeito
 * principal: record.get('parcelas_json') na JSVM pode devolver o json em forma
 * nem string nem array (objeto cru/GoRaw), caindo na guarda de formato sem que
 * o log fosse visível. Esta versão:
 * - LOGA a entrada e o valor/typeof de CADA guarda (nunca aborta em silêncio);
 * - aceita parcelas_json como string, array ou objeto já parseado;
 * - usa filtro de idempotência simples (fatura_pai) com filtragem em JS;
 * - revisa a REC-117 para Sinal 50% + 2 parcelas (proposta 424/26),
 *   REAPROVEITANDO a REC-118 como Sinal (mesma data 2026-12-03) e criando as
 *   2 parcelas mensais — sem apagar histórico (historico_status recebe entrada
 *   nova, nada é removido).
 *
 * PROTEÇÃO DE PAGAMENTOS: aborta (com log) se a mãe ou o filho tiver
 * pagamento registrado (data_pagamento_produto/servico ou status 'Paga').
 * Estado real verificado no banco em 2026-12-17: nenhum pagamento registrado;
 * o "81,16%" exibido na tela é a MARGEM da fatura (não % pago).
 */
migrate(
  (app) => {
    var MOTHER_ID = 'wbgn0nezyifegwk'
    var CHILD_SINAL_ID = 'rh5a7xrwz4vh2kd'
    var PROPOSAL_ID = 'zfvedsc9y871x6f'
    var TAG = '[revisao-rec117-v47]'

    console.log(TAG + ' iniciando — mãe=' + MOTHER_ID + ' filho=' + CHILD_SINAL_ID)

    var mother = null
    try {
      mother = app.findRecordById('invoices', MOTHER_ID)
    } catch (e) {
      mother = null
    }
    if (!mother) {
      console.warn(TAG + ' ABORTADO: fatura-mãe REC-117 não encontrada')
      return
    }

    // GUARDA 1 — preservação de pagamentos (loga valores)
    var statusMae = (mother.getString('status') || '').trim()
    var pagProd = (mother.getString('data_pagamento_produto') || '').trim()
    var pagServ = (mother.getString('data_pagamento_servico') || '').trim()
    console.log(
      TAG +
        ' guarda1: status=' +
        statusMae +
        ' pagProd=' +
        (pagProd || 'vazio') +
        ' pagServ=' +
        (pagServ || 'vazio'),
    )
    if (statusMae === 'Paga' || pagProd || pagServ) {
      console.warn(TAG + ' ABORTADO: mãe tem quitação registrada — revisão manual necessária')
      return
    }

    // GUARDA 2 — idempotência: filhos recebíveis existentes (filtro simples + JS)
    var filhos = []
    try {
      filhos = app.findRecordsByFilter(
        'invoices',
        'fatura_pai = "' + MOTHER_ID + '"',
        'parcela_numero',
        50,
        0,
      )
    } catch (e) {
      console.warn(TAG + ' guarda2: findRecordsByFilter falhou: ' + String(e))
    }
    var filhosRecebivel = []
    for (var f = 0; f < filhos.length; f++) {
      if ((filhos[f].getString('tipo_documento_financeiro') || '') === 'recebivel') {
        filhosRecebivel.push(filhos[f])
      }
    }
    console.log(TAG + ' guarda2: filhos recebíveis existentes = ' + filhosRecebivel.length)
    if (filhosRecebivel.length >= 3) {
      console.log(TAG + ' idempotência: já existem 3+ recebíveis — nada a fazer')
      return
    }

    // GUARDA 3 — filho REC-118 intacto
    var childSinal = null
    try {
      childSinal = app.findRecordById('invoices', CHILD_SINAL_ID)
    } catch (e) {}
    if (!childSinal) {
      console.warn(TAG + ' ABORTADO: filho REC-118 não encontrado')
      return
    }
    var statusFilho = (childSinal.getString('status') || '').trim()
    var paiFilho = (childSinal.getString('fatura_pai') || '').trim()
    var pagFilho =
      (childSinal.getString('data_pagamento_produto') || '').trim() ||
      (childSinal.getString('data_pagamento_servico') || '').trim()
    console.log(
      TAG +
        ' guarda3: filho status=' +
        statusFilho +
        ' pai=' +
        paiFilho +
        ' pago=' +
        (pagFilho || 'não'),
    )
    if (statusFilho !== 'Emitida' || paiFilho !== MOTHER_ID || pagFilho) {
      console.warn(TAG + ' ABORTADO: filho REC-118 alterado/pago — revisão manual necessária')
      return
    }

    // FONTE — parcelas_json da proposta (aceita string, array ou objeto)
    var prop = null
    try {
      prop = app.findRecordById('proposals', PROPOSAL_ID)
    } catch (e) {}
    if (!prop) {
      console.warn(TAG + ' ABORTADO: proposta ' + PROPOSAL_ID + ' não encontrada')
      return
    }
    var rawPj = null
    try {
      rawPj = prop.get('parcelas_json')
    } catch (e) {
      console.warn(TAG + ' ABORTADO: erro lendo parcelas_json: ' + String(e))
      return
    }
    console.log(TAG + ' fonte: typeof(parcelas_json)=' + typeof rawPj)
    var parcelas = []
    if (Array.isArray(rawPj)) {
      parcelas = rawPj
    } else if (rawPj && typeof rawPj === 'object') {
      // GoRaw/json já parseado em objeto — se tiver length numérico, tratar como array
      var keys = Object.keys(rawPj)
      console.log(TAG + ' fonte: objeto com chaves=' + keys.slice(0, 6).join(','))
      if (
        keys.length > 0 &&
        keys.every(function (k) {
          return /^\d+$/.test(k)
        })
      ) {
        for (var kk = 0; kk < keys.length; kk++) parcelas.push(rawPj[keys[kk]])
      } else if (keys.length === 3 && rawPj.tipo) {
        parcelas = [rawPj]
      }
    } else if (typeof rawPj === 'string' && rawPj) {
      try {
        var parsedPj = JSON.parse(rawPj)
        if (Array.isArray(parsedPj)) parcelas = parsedPj
      } catch (e) {
        console.warn(TAG + ' fonte: JSON.parse falhou: ' + String(e))
      }
    }
    console.log(TAG + ' fonte: parcelas parseadas = ' + parcelas.length)
    if (parcelas.length !== 3 || !parcelas[0] || parcelas[0].tipo !== 'sinal') {
      console.warn(
        TAG +
          ' ABORTADO: parcelas_json fora do formato (sinal + 2 parcelas) — len=' +
          parcelas.length,
      )
      return
    }

    var valorMae = mother.getFloat('valor') || 0
    var somaItens = 0
    for (var s = 0; s < parcelas.length; s++) somaItens += Number(parcelas[s].valor) || 0
    somaItens = Math.round(somaItens * 100) / 100
    console.log(TAG + ' fonte: soma parcelas=' + somaItens + ' valor mãe=' + valorMae)
    if (Math.abs(somaItens - valorMae) > 0.05) {
      console.warn(TAG + ' ABORTADO: soma das parcelas diverge do valor da fatura')
      return
    }

    // DATAS — base = emissão da nota (2026-12-03)
    var base = new Date('2026-12-03T00:00:00Z')
    var addDays = function (d, days) {
      var nd = new Date(d.getTime())
      nd.setDate(nd.getDate() + days)
      return nd.toISOString().slice(0, 10)
    }
    var dueDates = []
    for (var di = 0; di < parcelas.length; di++) {
      var diasItem = Number(parcelas[di].dias)
      dueDates.push(
        Number.isFinite(diasItem) ? addDays(base, diasItem) : addDays(base, di === 0 ? 0 : di * 30),
      )
    }
    console.log(TAG + ' datas: ' + dueDates.join(' | '))

    // NUMERAÇÃO — próximo REC- a partir do maior número existente
    var nextSeqNum = 1
    try {
      var ultimas = app.findRecordsByFilter('invoices', 'numero ~ "REC-"', '-created', 300, 0)
      for (var li = 0; li < ultimas.length; li++) {
        var mN = String(ultimas[li].getString('numero') || '').match(/REC-?(\d+)/i)
        if (mN && mN[1]) {
          var nParsed = parseInt(mN[1], 10)
          if (nParsed >= nextSeqNum) nextSeqNum = nParsed + 1
        }
      }
    } catch (e) {}
    var fmtSeq = function (n) {
      return 'REC-' + String(n).padStart(3, '0')
    }
    console.log(TAG + ' numeração: próximo seq = ' + fmtSeq(nextSeqNum))

    var nowIso = new Date().toISOString()
    var compLabel = 'Serviços (NFS-e)'

    // 1) REC-118 reaproveitado como SINAL (1/3) — histórico PRESERVADO (unshift)
    var histFilho = []
    try {
      var rawH = childSinal.get('historico_status')
      if (Array.isArray(rawH)) histFilho = rawH
      else if (typeof rawH === 'string' && rawH) {
        var parsedH = JSON.parse(rawH)
        if (Array.isArray(parsedH)) histFilho = parsedH
      }
    } catch (e) {}
    if (!Array.isArray(histFilho)) histFilho = []
    histFilho.unshift({
      data: nowIso,
      status_anterior: 'Emitida',
      novo_status: 'Emitida',
      motivo:
        'Revisado de "À vista 1/1" para "' +
        String(parcelas[0].descricao) +
        '" (1/3) pela migration 1787100000047 — alinhamento à Proposta 424/26',
    })
    childSinal.set('valor', Number(parcelas[0].valor) || 0)
    childSinal.set('valor_produtos', 0)
    childSinal.set('valor_servicos', Number(parcelas[0].valor) || 0)
    childSinal.set('data_vencimento', dueDates[0])
    childSinal.set('parcela_numero', 1)
    childSinal.set('parcelas_total', 3)
    childSinal.set(
      'observacoes',
      'Contas a Receber — ' +
        compLabel +
        ' — ' +
        String(parcelas[0].descricao) +
        ' (1/3) — Origem: Fatura REC-117. Vencimento: ' +
        dueDates[0],
    )
    childSinal.set('historico_status', histFilho.slice(0, 30))
    app.save(childSinal)
    console.log(
      TAG +
        ' sinal: REC-118 atualizado → R$ ' +
        (Number(parcelas[0].valor) || 0).toFixed(2) +
        ' venc. ' +
        dueDates[0],
    )

    // 2) Criar as 2 parcelas mensais novas
    var colInvoices = app.findCollectionByNameOrId('invoices')
    for (var k = 1; k < parcelas.length; k++) {
      var pVal = Math.round((Number(parcelas[k].valor) || 0) * 100) / 100
      var pDue = dueDates[k]
      var pNum = k + 1
      var rec = new Record(colInvoices)
      rec.set('numero', fmtSeq(nextSeqNum++))
      rec.set('cliente', mother.getString('cliente'))
      rec.set('endereco_execucao', mother.getString('endereco_execucao') || '')
      rec.set('tipo', 'servico')
      rec.set('data_emissao', '2026-12-03')
      rec.set('data_vencimento', pDue)
      rec.set('status', 'Emitida')
      rec.set('valor', pVal)
      rec.set('valor_produtos', 0)
      rec.set('valor_servicos', pVal)
      rec.set('custo_total', 0)
      rec.set('margem', 100)
      rec.set('provedor', 'manual')
      rec.set('link_orcamento', mother.getString('link_orcamento') || '')
      rec.set('link_proposta', mother.getString('link_proposta') || '')
      rec.set('fatura_pai', mother.id)
      rec.set('tipo_documento_financeiro', 'recebivel')
      rec.set('parcela_numero', pNum)
      rec.set('parcelas_total', 3)
      rec.set(
        'observacoes',
        'Contas a Receber — ' +
          compLabel +
          ' — ' +
          String(parcelas[k].descricao) +
          ' (' +
          pNum +
          '/3) — Origem: Fatura REC-117. Vencimento: ' +
          pDue,
      )
      rec.set('historico_status', [
        {
          data: nowIso,
          status_anterior: '',
          novo_status: 'Emitida',
          motivo:
            'Recebível ' +
            pNum +
            '/3 (' +
            String(parcelas[k].descricao) +
            ') criado pela migration 1787100000047 na revisão da REC-117 conforme parcelas_json da Proposta 424/26',
        },
      ])
      app.save(rec)
      console.log(
        TAG +
          ' criado ' +
          String(rec.getString('numero')) +
          ' R$ ' +
          pVal.toFixed(2) +
          ' venc. ' +
          pDue,
      )
    }

    // 3) Mãe: duplicatas_json com TODAS as parcelas + 1º vencimento do bloco
    var duplicatas = []
    for (var dg = 0; dg < parcelas.length; dg++) {
      duplicatas.push({
        numero: String(dg + 1).padStart(3, '0'),
        data_vencimento: dueDates[dg],
        valor: Math.round((Number(parcelas[dg].valor) || 0) * 100) / 100,
      })
    }
    var histMae = []
    try {
      var rawHM = mother.get('historico_status')
      if (Array.isArray(rawHM)) histMae = rawHM
      else if (typeof rawHM === 'string' && rawHM) {
        var parsedHM = JSON.parse(rawHM)
        if (Array.isArray(parsedHM)) histMae = parsedHM
      }
    } catch (e) {}
    if (!Array.isArray(histMae)) histMae = []
    histMae.unshift({
      data: nowIso,
      status_anterior: statusMae,
      novo_status: statusMae,
      motivo:
        'Revisão REC-117 (migration 1787100000047): recebível único "à vista" refeito conforme parcelas_json da Proposta 424/26 — Sinal (50%) + 2 parcelas mensais; sem pagamentos registrados, histórico preservado.',
    })
    mother.set('duplicatas_json', duplicatas)
    mother.set('data_vencimento_servico', dueDates[0])
    mother.set(
      'financeiro_status_detalhe',
      'Recebíveis revisados (migration 1787100000047): Sinal (50%) + 2 parcelas mensais conforme Proposta 424/26',
    )
    mother.set('historico_status', histMae.slice(0, 30))
    app.save(mother)

    console.log(
      TAG +
        ' OK — REC-117 revisada: Sinal R$ ' +
        (Number(parcelas[0].valor) || 0).toFixed(2) +
        ' (' +
        dueDates[0] +
        ') + ' +
        (parcelas.length - 1) +
        ' parcelas mensais; duplicatas_json gravado; pagamentos preservados',
    )
  },
  (app) => {
    // down: no-op — revisão de dados não é reversível sem apagar recebíveis legítimos
  },
)
