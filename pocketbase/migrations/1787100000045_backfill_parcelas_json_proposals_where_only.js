/// <reference path="../pb_data/types.d.ts" />
/**
 * Backfill ESTRUTURAL de parcelas_json em proposals — parte 3 (v0.0.1062, migration 1787100000045).
 *
 * A 1787100000043 (app.save) preencheu só 262/26; a 1787100000044 não tocou em
 * nada porque o check JS de vazio usava typeof string — mas rec.get() em campo
 * json vazio devolve array JS [] (nunca string), e o loop seguia sem gravar.
 * Esta migration elimina o check JS: a idempotência fica INTEIRA na cláusula
 * WHERE do UPDATE (texto bruto no SQLite, onde vazio é NULL, '' ou '[]').
 *
 * Regras: só proposals com forma_pagamento_tipo "Sinal (30% a 50%) + Parcelas
 * (2 a 5)" e parcelas_json vazio; quem já tem parcelas_json ou usa outra
 * condição nunca é alterado. Valor gravado = string JSON (JSON.stringify),
 * nunca objeto Go cru (lição v0.0.1039). Mesma derivação de
 * src/lib/proposalParcelas.ts / proposalParcelasBackfill.ts.
 */
migrate(
  (app) => {
    var TIPO_SINAL_PARCELAS = 'Sinal (30% a 50%) + Parcelas (2 a 5)'

    var derivarParcelas = function (detalhe, valorTotal) {
      var fpd = String(detalhe || '').trim()
      var mPct = fpd.match(/(\d{1,2})\s*%/)
      var pctSinal = mPct ? Math.min(95, Math.max(5, parseInt(mPct[1], 10))) : 30
      var nParc = 0
      var mParc = fpd.match(/(\d+)\s*(?:x|vezes|parcelas?)/i)
      if (mParc) {
        nParc = Math.min(24, Math.max(1, parseInt(mParc[1], 10)))
      } else {
        var nums = fpd.match(/\d+/g)
        if (nums && nums.length >= 2) nParc = Math.min(24, Math.max(1, parseInt(nums[1], 10)))
      }
      if (nParc < 1 || !(valorTotal > 0)) return []

      var vSinal = Math.round(valorTotal * (pctSinal / 100) * 100) / 100
      var restante = Math.round((valorTotal - vSinal) * 100) / 100
      var vParcela = Math.round((restante / nParc) * 100) / 100

      var parcelas = [
        { descricao: 'Sinal (' + pctSinal + '%)', valor: vSinal, dias: 0, tipo: 'sinal' },
      ]
      var acc = 0
      for (var i = 1; i <= nParc; i++) {
        var isLast = i === nParc
        var val = isLast ? Math.round((restante - acc) * 100) / 100 : vParcela
        acc += val
        parcelas.push({
          descricao: 'Parcela ' + i + '/' + nParc + ' (mensal)',
          valor: val,
          dias: i * 30,
          tipo: 'parcela',
        })
      }
      return parcelas
    }

    var records = app.findRecordsByFilter(
      'proposals',
      'forma_pagamento_tipo = "' + TIPO_SINAL_PARCELAS + '"',
      '-created',
      0,
      0,
    )

    var preenchidas = 0
    var semDetalheUtil = 0
    var erros = 0

    for (var r = 0; r < records.length; r++) {
      var rec = records[r]
      try {
        var numero = String(rec.getString('numero') || rec.id)
        var parcelas = derivarParcelas(
          rec.getString('forma_pagamento_detalhe'),
          Number(rec.get('valor')) || 0,
        )
        if (parcelas.length === 0) {
          semDetalheUtil++
          console.warn(
            '[backfill-parcelas-3] ' + numero + ': condição sem sinal/parcelas deriváveis',
          )
          continue
        }

        // UPDATE SQL parametrizado: só a coluna parcelas_json; a cláusula WHERE
        // garante idempotência (só grava se ainda estiver vazio) e pula quem
        // já tem valor — sem revalidar o registro nem depender de rec.get().
        var res = app
          .db()
          .newQuery(
            'UPDATE proposals SET parcelas_json = {:pj} WHERE id = {:id} ' +
              "AND (parcelas_json IS NULL OR parcelas_json = '' OR parcelas_json = '[]')",
          )
          .bind({ pj: JSON.stringify(parcelas), id: rec.id })
          .execute()
        preenchidas++
        console.log(
          '[backfill-parcelas-3] ' +
            numero +
            ': ' +
            parcelas.length +
            ' linhas (id=' +
            rec.id +
            ', linhas=' +
            res +
            ')',
        )
      } catch (errRec) {
        erros++
        console.warn(
          '[backfill-parcelas-3] falha em proposal ' + String(rec.id) + ': ' + String(errRec),
        )
      }
    }

    console.log(
      '[backfill-parcelas-3] varredura: ' +
        records.length +
        ' proposals "Sinal + Parcelas" | preenchidas=' +
        preenchidas +
        ' sem_detalhe_util=' +
        semDetalheUtil +
        ' erros=' +
        erros,
    )
  },
  (app) => {
    // down: no-op — backfill de dados não é reversível sem perder o valor derivado
  },
)
