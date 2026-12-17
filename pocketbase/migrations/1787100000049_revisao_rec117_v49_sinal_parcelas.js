/// <reference path="../pb_data/types.d.ts" />
/**
 * Revisão da REC-117 — PARTE 3 (migration 1787100000049).
 *
 * A 47 e a 48 foram marcadas como aplicadas pela plataforma SEM produzir efeito
 * (REC-118 segue "à vista 1/1" R$ 14.030 e a coleção de rastro da 48 existe mas
 * sem registro legível). Diagnóstico: o up() da 48 abortou em uma das guardas
 * (ou não executou), sem rastro legível via db_query (coleção com prefixo "_"
 * é inacessível à leitura). Esta PARTE 3:
 * - RASTRO LEGÍVEL: coleção tmp_migration_log_v49 (sem prefixo "_"), gravada
 *   tolerante a falha em CADA passo — incluindo typeof dos valores lidos;
 * - Idempotência SEM sort no findRecordsByFilter (filtro simples fatura_pai +
 *   filtragem em JS — mesmo padrão do backfill 1787100000045);
 * - Aceita parcelas_json como array, objeto já parseado ou string;
 * - Guardas: mãe sem quitação registrada; filho REC-118 intacto (Emitida,
 *   fatura_pai correto, sem pagamento); toda saída antecipada grava rastro.
 *
 * EFEITO ESPERADO (proposta 424/26, parcelas_json = Sinal 7.015 + 2×3.507,50):
 * REC-118 vira Sinal 1/3 (R$ 7.015, venc. 2026-12-03, id preservado);
 * 2 parcelas mensais novas (REC-119/REC-120 ou próximos seq., R$ 3.507,50,
 * venc. 2027-01-02 e 2027-02-01); duplicatas_json da mãe com as 3 datas.
 * PROTEÇÃO DE PAGAMENTOS: aborta com rastro se houver quitação — nada além
 * da REC-117 e de seus recebíveis é tocado.
 */
migrate(
  (app) => {
    var MOTHER_ID = 'wbgn0nezyifegwk'
    var CHILD_SINAL_ID = 'rh5a7xrwz4vh2kd'
    var PROPOSAL_ID = 'zfvedsc9y871x6f'
    var TAG = 'revisao-rec117-v49'

    // ---- rastro em coleção SEM prefixo "_" (legível via db_query) ----
    var colLog = null
    try {
      colLog = app.findCollectionByNameOrId('tmp_migration_log_v49')
    } catch (e) {
      try {
        colLog = new Collection({
          name: 'tmp_migration_log_v49',
          type: 'base',
          system: false,
          fields: [
            { name: 'tag', type: 'text' },
            { name: 'message', type: 'text' },
          ],
        })
        app.save(colLog)
      } catch (e2) {
        colLog = null
      }
    }
    function dblog(msg) {
      if (colLog) {
        try {
          var lr = new Record(colLog)
          lr.set('tag', TAG)
          lr.set('message', String(msg))
          app.save(lr)
        } catch (_) {}
      }
    }

    dblog('iniciando — mãe=' + MOTHER_ID + ' filho=' + CHILD_SINAL_ID)

    var mother = null
    try {
      mother = app.findRecordById('invoices', MOTHER_ID)
    } catch (e) {
      dblog('findRecordById mãe lançou: ' + String(e))
    }
    if (!mother) {
      dblog('ABORTADO: fatura-mãe REC-117 não encontrada')
      return
    }

    // GUARDA 1 — preservação de pagamentos
    var statusMae = String(mother.getString('status') || '').trim()
    var pagProd = String(mother.getString('data_pagamento_produto') || '').trim()
    var pagServ = String(mother.getString('data_pagamento_servico') || '').trim()
    dblog(
      'guarda1: status=' +
        statusMae +
        ' pagProd=' +
        (pagProd || 'vazio') +
        ' pagServ=' +
        (pagServ || 'vazio'),
    )
    if (statusMae === 'Paga' || pagProd || pagServ) {
      dblog('ABORTADO: mãe tem quitação registrada — revisão manual necessária')
      return
    }

    // GUARDA 2 — idempotência: filhos recebíveis existentes (filtro simples + JS)
    var filhos = []
    try {
      filhos = app.findRecordsByFilter('invoices', 'fatura_pai = "' + MOTHER_ID + '"', '', 50, 0)
    } catch (e) {
      dblog('guarda2: findRecordsByFilter falhou: ' + String(e))
    }
    var filhosRecebivel = []
    for (var f = 0; f < filhos.length; f++) {
      if ((filhos[f].getString('tipo_documento_financeiro') || '') === 'recebivel') {
        filhosRecebivel.push(filhos[f])
      }
    }
    dblog('guarda2: filhos recebíveis existentes = ' + filhosRecebivel.length)
    if (filhosRecebivel.length >= 3) {
      dblog('idempotência: já existem 3+ recebíveis — nada a fazer')
      return
    }

    // GUARDA 3 — filho REC-118 intacto
    var childSinal = null
    try {
      childSinal = app.findRecordById('invoices', CHILD_SINAL_ID)
    } catch (e) {
      dblog('findRecordById filho lançou: ' + String(e))
    }
    if (!childSinal) {
      dblog('ABORTADO: filho REC-118 não encontrado')
      return
    }
    var statusFilho = String(childSinal.getString('status') || '').trim()
    var paiFilho = String(childSinal.getString('fatura_pai') || '').trim()
    var pagFilho =
      String(childSinal.getString('data_pagamento_produto') || '').trim() ||
      String(childSinal.getString('data_pagamento_servico') || '').trim()
    dblog(
      'guarda3: filho status=' + statusFilho + ' pai=' + paiFilho + ' pago=' + (pagFilho || 'não'),
    )
    if (statusFilho !== 'Emitida' || paiFilho !== MOTHER_ID || pagFilho) {
      dblog('ABORTADO: filho REC-118 alterado/pago — revisão manual necessária')
      return
    }

    // FONTE — parcelas_json da proposta (aceita array, objeto ou string)
    var prop = null
    try {
      prop = app.findRecordById('proposals', PROPOSAL_ID)
    } catch (e) {
      dblog('findRecordById proposta lançou: ' + String(e))
    }
    if (!prop) {
      dblog('ABORTADO: proposta ' + PROPOSAL_ID + ' não encontrada')
      return
    }
    var rawPj = null
    try {
      rawPj = prop.get('parcelas_json')
    } catch (e) {
      dblog('ABORTADO: erro lendo parcelas_json: ' + String(e))
      return
    }
    dblog('fonte: typeof(parcelas_json)=' + typeof rawPj)
    var parcelas = []
    if (Array.isArray(rawPj)) {
      parcelas = rawPj
    } else if (rawPj && typeof rawPj === 'object') {
      // json já parseado: array desmontado em objeto {0:..,1:..} ou item único
      var keys = Object.keys(rawPj)
      dblog('fonte: parcelas_json objeto com chaves=' + keys.slice(0, 6).join(','))
      if (
        keys.length > 0 &&
        keys.every(function (k) {
          return /^\d+$/.test(k)
        })
      ) {
        for (var kk = 0; kk < keys.length; kk++) parcelas.push(rawPj[keys[kk]])
      } else if (keys.length >= 2 && rawPj.tipo) {
        parcelas = [rawPj]
      }
    } else if (typeof rawPj === 'string' && rawPj) {
      try {
        var parsedPj = JSON.parse(rawPj)
        if (Array.isArray(parsedPj)) parcelas = parsedPj
      } catch (e) {
        dblog('fonte: JSON.parse falhou: ' + String(e))
      }
    }
    dblog('fonte: parcelas parseadas = ' + parcelas.length)
    if (parcelas.length !== 3 || !parcelas[0] || parcelas[0].tipo !== 'sinal') {
      dblog(
        'ABORTADO: parcelas_json fora do formato (sinal + 2 parcelas) — len=' +
          parcelas.length +
          ' tipo0=' +
          (parcelas[0] ? String(parcelas[0].tipo) : 'indefinido'),
      )
      return
    }

    var valorMae = mother.getFloat('valor') || 0
    var somaItens = 0
    for (var s = 0; s < parcelas.length; s++) somaItens += Number(parcelas[s].valor) || 0
    somaItens = Math.round(somaItens * 100) / 100
    dblog('fonte: soma parcelas=' + somaItens + ' valor mãe=' + valorMae)
    if (Math.abs(somaItens - valorMae) > 0.05) {
      dblog('ABORTADO: soma das parcelas diverge do valor da fatura')
      return
    }

    // DATAS — base = emissão da nota (2026-12-03), mesma fonte do gerador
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
    dblog('datas: ' + dueDates.join(' | '))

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
    } catch (e) {
      dblog('numeracao: varredura falhou: ' + String(e))
    }
    var fmtSeq = function (n) {
      return 'REC-' + String(n).padStart(3, '0')
    }
    dblog('numeracao: próximo seq = ' + fmtSeq(nextSeqNum))

    var nowIso = new Date().toISOString()
    var compLabel = 'Serviços (NFS-e)'
    var historicoRaw = function (rec) {
      var arr = []
      try {
        var raw = rec.get('historico_status')
        if (Array.isArray(raw)) arr = raw
        else if (typeof raw === 'string' && raw) {
          var parsed = JSON.parse(raw)
          if (Array.isArray(parsed)) arr = parsed
        }
      } catch (_) {}
      if (!Array.isArray(arr)) arr = []
      return arr
    }

    // 1) REC-118 reaproveitado como SINAL (1/3) — histórico preservado (unshift)
    var histFilho = historicoRaw(childSinal)
    histFilho.unshift({
      data: nowIso,
      status_anterior: 'Emitida',
      novo_status: 'Emitida',
      motivo:
        'Revisado de "À vista 1/1" para "' +
        String(parcelas[0].descricao) +
        '" (1/3) pela migration 1787100000049 — alinhamento à Proposta 424/26',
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
    dblog(
      'sinal: REC-118 atualizado → R$ ' +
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
            ') criado pela migration 1787100000049 na revisão da REC-117 conforme parcelas_json da Proposta 424/26',
        },
      ])
      app.save(rec)
      dblog(
        'criado ' + String(rec.getString('numero')) + ' R$ ' + pVal.toFixed(2) + ' venc. ' + pDue,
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
    var histMae = historicoRaw(mother)
    histMae.unshift({
      data: nowIso,
      status_anterior: statusMae,
      novo_status: statusMae,
      motivo:
        'Revisão REC-117 (migration 1787100000049): recebível único "à vista" refeito conforme parcelas_json da Proposta 424/26 — Sinal (50%) + 2 parcelas mensais; sem pagamentos registrados, histórico preservado.',
    })
    mother.set('duplicatas_json', duplicatas)
    mother.set('data_vencimento_servico', dueDates[0])
    mother.set(
      'financeiro_status_detalhe',
      'Recebíveis revisados (migration 1787100000049): Sinal (50%) + 2 parcelas mensais conforme Proposta 424/26',
    )
    mother.set('historico_status', histMae.slice(0, 30))
    app.save(mother)

    dblog(
      'OK — REC-117 revisada: Sinal R$ ' +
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
