/// <reference path="../pb_data/types.d.ts" />
/**
 * Revisão da REC-117 (v0.0.1064, migration 1787100000046).
 *
 * A REC-117 (id wbgn0nezyifegwk — NFS-e 69 de serviços, proposta 424/26,
 * R$ 14.030, "Sinal de 50% + 2 parcelas mensais") nasceu ANTES do conserto do
 * gerador: tinha um único recebível filho (REC-118, "À vista 1/1", R$ 14.030).
 * Esta migration alinha a fatura ao que o gerador NOVO
 * (src/services/financialReceivablesService.ts / bipartite_installments.js)
 * produziria a partir do parcelas_json da proposta: 3 recebíveis —
 * Sinal (50%) + Parcela 1/2 + Parcela 2/2.
 *
 * Guardas estruturais (nada além da REC-117 é tocado):
 * - Só age sobre a mãe id=wbgn0nezyifegwk e o filho id=rh5a7xrwz4vh2kd (ids fixos).
 * - ABORTA sem alterar nada se houver pagamento registrado (status 'Paga',
 *   data_pagamento_produto/servico na mãe, ou filho fora de 'Emitida').
 * - IDEMPOTENTE: se a mãe já tem 3 recebíveis com parcelas_total=3, não faz nada.
 * - Valores/datas vêm do parcelas_json REAL da proposta zfvedsc9y871x6f
 *   (correção na fonte, não valores cravados); soma validada contra R$ 14.030.
 * - REC-118 é REAPROVEITADO como Sinal (mesma data de vencimento 2026-12-03),
 *   preservando id/número; as 2 parcelas mensais são criadas novas.
 */
migrate(
  (app) => {
    var MOTHER_ID = 'wbgn0nezyifegwk'
    var CHILD_SINAL_ID = 'rh5a7xrwz4vh2kd'
    var PROPOSAL_ID = 'zfvedsc9y871x6f'

    var mother = null
    try {
      mother = app.findRecordById('invoices', MOTHER_ID)
    } catch (_) {
      console.warn('[revisao-rec117] fatura-mãe REC-117 não encontrada — nada a fazer')
      return
    }
    if (!mother) {
      console.warn('[revisao-rec117] fatura-mãe REC-117 não encontrada — nada a fazer')
      return
    }

    // GUARDA 1 — não destruir histórico de pagamentos
    var statusMae = (mother.getString('status') || '').trim()
    var pagProd = (mother.getString('data_pagamento_produto') || '').trim()
    var pagServ = (mother.getString('data_pagamento_servico') || '').trim()
    if (statusMae === 'Paga' || pagProd || pagServ) {
      console.warn(
        '[revisao-rec117] ABORTADO: mãe tem quitação registrada (status=' +
          statusMae +
          ', pagProd=' +
          (pagProd || 'não') +
          ', pagServ=' +
          (pagServ || 'não') +
          ') — revisão manual necessária',
      )
      return
    }

    // GUARDA 2 — idempotência: já revisada?
    var jaRevista = []
    try {
      jaRevista = app.findRecordsByFilter(
        'invoices',
        'fatura_pai = "' +
          MOTHER_ID +
          '" && tipo_documento_financeiro = "recebivel" && parcelas_total = 3',
        'parcela_numero',
        10,
        0,
      )
    } catch (_) {}
    if (jaRevista && jaRevista.length >= 3) {
      console.log('[revisao-rec117] já possui 3 recebíveis parcelados — idempotência, nada a fazer')
      return
    }

    // GUARDA 3 — filho único "à vista" precisa estar intacto (Emitida, sem pagamento)
    var childSinal = null
    try {
      childSinal = app.findRecordById('invoices', CHILD_SINAL_ID)
    } catch (_) {}
    if (!childSinal) {
      console.warn(
        '[revisao-rec117] ABORTADO: filho REC-118 (id ' + CHILD_SINAL_ID + ') não encontrado',
      )
      return
    }
    var statusFilho = (childSinal.getString('status') || '').trim()
    var paiFilho = (childSinal.getString('fatura_pai') || '').trim()
    if (statusFilho !== 'Emitida' || paiFilho !== MOTHER_ID) {
      console.warn(
        '[revisao-rec117] ABORTADO: filho REC-118 alterado pelo usuário (status=' +
          statusFilho +
          ', fatura_pai=' +
          paiFilho +
          ') — revisão manual necessária',
      )
      return
    }

    // FONTE — parcelas_json real da proposta 424/26 (mesma fonte do gerador novo)
    var prop = null
    try {
      prop = app.findRecordById('proposals', PROPOSAL_ID)
    } catch (_) {}
    if (!prop) {
      console.warn('[revisao-rec117] ABORTADO: proposta ' + PROPOSAL_ID + ' não encontrada')
      return
    }
    // campo json: pode voltar string OU array já parseado (lição backfill v0.0.1063)
    var rawPj = prop.get('parcelas_json')
    var parcelas = []
    if (Array.isArray(rawPj)) {
      parcelas = rawPj
    } else if (typeof rawPj === 'string' && rawPj) {
      try {
        var parsedPj = JSON.parse(rawPj)
        if (Array.isArray(parsedPj)) parcelas = parsedPj
      } catch (_) {}
    }
    if (parcelas.length !== 3 || !parcelas[0] || parcelas[0].tipo !== 'sinal') {
      console.warn(
        '[revisao-rec117] ABORTADO: parcelas_json da proposta 424/26 não tem o formato esperado (sinal + 2 parcelas) — len=' +
          parcelas.length,
      )
      return
    }

    var valorMae = mother.getFloat('valor') || 0
    var somaItens = 0
    for (var s = 0; s < parcelas.length; s++) somaItens += Number(parcelas[s].valor) || 0
    somaItens = Math.round(somaItens * 100) / 100
    if (Math.abs(somaItens - valorMae) > 0.05) {
      console.warn(
        '[revisao-rec117] ABORTADO: soma das parcelas (' +
          somaItens +
          ') diverge do valor da fatura (' +
          valorMae +
          ')',
      )
      return
    }

    // DATAS — base = emissão da nota (2026-12-03), como o gerador usa os dias do parcelas_json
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

    // NUMERAÇÃO — próximo REC- a partir do maior número existente
    var nextSeqNum = 1
    try {
      var ultimas = app.findRecordsByFilter('invoices', '', '-created', 300, 0)
      for (var li = 0; li < ultimas.length; li++) {
        var mN = String(ultimas[li].getString('numero') || '').match(/REC-?(\d+)/i)
        if (mN && mN[1]) {
          var nParsed = parseInt(mN[1], 10)
          if (nParsed >= nextSeqNum) nextSeqNum = nParsed + 1
        }
      }
    } catch (_) {}
    var fmtSeq = function (n) {
      return 'REC-' + String(n).padStart(3, '0')
    }

    var nowIso = new Date().toISOString()
    var compLabel = 'Serviços (NFS-e)'
    var motivoMae =
      'Revisão REC-117 (migration 1787100000046): recebível único "à vista" refeito conforme parcelas_json da Proposta 424/26 — Sinal (50%) + 2 parcelas mensais; sem pagamentos registrados, histórico preservado.'

    // 1) REC-118 reaproveitado como SINAL (mesma data de vencimento 2026-12-03)
    // campos json recebem VALOR direto (array), nunca JSON.stringify (lição RODADA 8)
    var histFilho = []
    try {
      var rawH = childSinal.get('historico_status')
      if (Array.isArray(rawH)) {
        histFilho = rawH
      } else if (typeof rawH === 'string' && rawH) {
        try {
          var parsedH = JSON.parse(rawH)
          if (Array.isArray(parsedH)) histFilho = parsedH
        } catch (_) {}
      }
    } catch (_) {}
    if (!Array.isArray(histFilho)) histFilho = []
    histFilho.unshift({
      data: nowIso,
      status_anterior: 'Emitida',
      novo_status: 'Emitida',
      motivo:
        'Revisado de "À vista 1/1" para "' +
        String(parcelas[0].descricao) +
        '" (1/3) pela migration 1787100000046 — alinhamento à Proposta 424/26',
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

    // 2) Criar as 2 parcelas mensais novas (formato idêntico ao gerador novo)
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
            ') criado pela migration 1787100000046 na revisão da REC-117 conforme parcelas_json da Proposta 424/26',
        },
      ])
      app.save(rec)
      console.log(
        '[revisao-rec117] criado ' +
          String(rec.getString('numero')) +
          ' — ' +
          String(parcelas[k].descricao) +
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
    mother.set('duplicatas_json', duplicatas)
    mother.set('data_vencimento_servico', dueDates[0])
    mother.set(
      'financeiro_status_detalhe',
      'Recebíveis revisados (migration 1787100000046): Sinal (50%) + 2 parcelas mensais conforme Proposta 424/26',
    )
    var histMae = []
    try {
      var rawHM = mother.get('historico_status')
      if (Array.isArray(rawHM)) {
        histMae = rawHM
      } else if (typeof rawHM === 'string' && rawHM) {
        try {
          var parsedHM = JSON.parse(rawHM)
          if (Array.isArray(parsedHM)) histMae = parsedHM
        } catch (_) {}
      }
    } catch (_) {}
    if (!Array.isArray(histMae)) histMae = []
    histMae.unshift({
      data: nowIso,
      status_anterior: statusMae,
      novo_status: statusMae,
      motivo: motivoMae,
    })
    mother.set('historico_status', histMae.slice(0, 30))
    app.save(mother)

    console.log(
      '[revisao-rec117] OK — REC-117 revisada: Sinal R$ ' +
        (Number(parcelas[0].valor) || 0).toFixed(2) +
        ' (' +
        dueDates[0] +
        ') + ' +
        (parcelas.length - 1) +
        ' parcelas mensais; duplicatas_json gravado',
    )
  },
  (app) => {
    // down: no-op — revisão de dados não é reversível sem apagar recebíveis legítimos
  },
)
