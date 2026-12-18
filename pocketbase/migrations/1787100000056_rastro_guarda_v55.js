// pocketbase/migrations/1787100000056_rastro_guarda_v55.js
//
// 1787100000056 — RASTRO/PROVA da 1787100000055 (não altera dados de itens).
// A 055 gravava logs em _tmp_migration_log, que não existe mais nesta base
// (as rodadas anteriores a criavam temporariamente) — os logs caíram no catch.
// Esta migration:
//   1. cria a collection legível tmp_migration_log_v55 (padrão das v49–v53),
//      se não existir;
//   2. avalia as MESMAS guardas da 055 (idempotência + fechamento dos valores
//      medidos) sobre REC-0147 e REC-0147-SRV e grava o veredito.
// Segunda aplicação: coleção já existe + guardas dão PULO → logs de PULO,
// nenhum dado alterado. NUNCA grava em invoice_items.

migrate(
  (app) => {
    const V = '1787100000056'
    const TAG = 'PROVA_GUARDAS_V55'
    let colLog = null
    try {
      colLog = app.findCollectionByNameOrId('tmp_migration_log_v55')
      console.log('[' + V + '] coleção tmp_migration_log_v55 já existe')
    } catch (eFind) {
      colLog = new Collection({
        name: 'tmp_migration_log_v55',
        type: 'base',
        listRule: '@request.auth.id != ""',
        viewRule: '@request.auth.id != ""',
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          { name: 'tag', type: 'text' },
          { name: 'message', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        ],
        indexes: ['CREATE INDEX idx_tmp_log_v55_tag ON tmp_migration_log_v55 (tag)'],
      })
      app.save(colLog)
      console.log('[' + V + '] coleção tmp_migration_log_v55 CRIADA')
    }
    const log = (message) => {
      console.log('[' + V + '] ' + message)
      try {
        const rec = new Record(colLog)
        rec.set('tag', TAG)
        rec.set('message', String(message).substring(0, 500))
        app.save(rec)
      } catch (eLog) {
        console.log('[' + V + '] (falha ao gravar rastro: ' + String(eLog) + ')')
      }
    }

    log('INÍCIO — prova das guardas da 1787100000055 (nenhum item é alterado aqui)')

    const TOL = 0.01
    const arred = (x) => Math.round(x * 100) / 100
    const alvos = [
      {
        numero: 'REC-0147',
        faturaId: '7kjd3dpvyegzx7j',
        notaTipo: 'NF-e',
        descontoEsperado: 4927.9,
        liquidoEsperado: 97130.16,
      },
      {
        numero: 'REC-0147-SRV',
        faturaId: 'jfv4kv2auzqxm8f',
        notaTipo: 'NFS-e',
        descontoEsperado: 2309.0,
        liquidoEsperado: 20780.97,
      },
    ]

    for (let a = 0; a < alvos.length; a++) {
      const alvo = alvos[a]
      const fatura = app.findRecordById('invoices', alvo.faturaId)
      const itens = app.findRecordsByFilter(
        'invoice_items',
        "fatura = '" + alvo.faturaId + "'",
        'created',
        500,
        0,
      )
      let somaDesc = 0
      for (let i = 0; i < itens.length; i++)
        somaDesc += Number(itens[i].getFloat('valor_desconto')) || 0
      const somaCheia = itens.reduce((acc, it) => acc + (Number(it.getFloat('subtotal')) || 0), 0)
      const liquidoBloco =
        alvo.notaTipo === 'NF-e'
          ? (Number(fatura.getFloat('valor_produtos')) || 0) -
            (Number(fatura.getFloat('valor_frete')) || 0)
          : Number(fatura.getFloat('valor_servicos')) || 0

      if (arred(somaDesc) > TOL) {
        log(
          'PULO (idempotente) ' +
            alvo.numero +
            ': itens já têm valor_desconto somando R$ ' +
            arred(somaDesc).toFixed(2) +
            ' | cheio R$ ' +
            somaCheia.toFixed(2) +
            ' | líquido R$ ' +
            arred(somaCheia - somaDesc).toFixed(2) +
            ' — nada regravado',
        )
      } else {
        log(
          'VEREDITO (não deveria ocorrer): ' +
            alvo.numero +
            ' SEM valor_desconto — a 055 regravaria',
        )
      }

      const descontoCalc = arred(somaCheia - liquidoBloco)
      const ok =
        Math.abs(descontoCalc - alvo.descontoEsperado) <= TOL &&
        Math.abs(arred(somaCheia - somaDesc) - liquidoBloco) <= TOL
      log(
        'CONFERÊNCIA ' +
          alvo.numero +
          ': desconto R$ ' +
          arred(somaDesc).toFixed(2) +
          ' (esperado R$ ' +
          alvo.descontoEsperado.toFixed(2) +
          ') | cheio−líquido = R$ ' +
          descontoCalc.toFixed(2) +
          ' | fechou=' +
          (ok ? 'SIM' : 'NÃO'),
      )
    }

    log('FIM — prova concluída (nenhum item alterado por esta migration)')
  },
  (db) => {
    // rollback: a collection de rastro permanece (inofensiva); nada a desfazer em dados.
  },
)
