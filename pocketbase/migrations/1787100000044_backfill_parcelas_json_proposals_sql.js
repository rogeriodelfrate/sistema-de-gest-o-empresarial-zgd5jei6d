/// <reference path="../pb_data/types.d.ts" />
/**
 * Backfill ESTRUTURAL de parcelas_json em proposals — parte 2 (v0.0.1062, migration 1787100000044).
 *
 * A migration 1787100000043 (app.save + revalidação completa do registro) só
 * preencheu as propostas 262/26; em 424/26, 270/26 e 276/26 o save foi
 * engolido pelo try/catch sem log (suspeita: validação de campo alheio ao
 * backfill). Esta migration usa UPDATE SQL parametrizado, alterando APENAS a
 * coluna parcelas_json — sem revalidar o registro inteiro.
 *
 * Idempotente por construção: o UPDATE só toca registros com forma_pagamento_tipo
 * "Sinal (30% a 50%) + Parcelas (2 a 5)" E parcelas_json vazio
 * (NULL, '' ou '[]'), condição embutida no WHERE. Propostas que já têm
 * parcelas_json ou que usam outra condição de pagamento nunca são alteradas.
 *
 * Valor gravado = string JSON válida (JSON.stringify do array de parcelas,
 * mesma forma gravada pelos writers do frontend v0.0.1061) — nunca objeto Go
 * cru (lição v0.0.1039). Mesma lógica de derivação de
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
      var parcelas = []
      try {
        // Idempotência dupla: reconfere na fonte que parcelas_json segue vazio
        var cru = rec.get('parcelas_json')
        var vazio =
          cru === null ||
          cru === undefined ||
          (typeof cru === 'string' && cru.trim() === '') ||
          (typeof cru === 'string' && cru.trim() === '[]')
        if (!vazio) continue

        var numero = rec.getString('numero') || rec.getString('id')
        parcelas = derivarParcelas(
          rec.getString('forma_pagamento_detalhe'),
          Number(rec.get('valor')) || 0,
        )
        if (parcelas.length === 0) {
          semDetalheUtil++
          console.warn(
            '[backfill-parcelas-2] ' +
              numero +
              ': condição sem sinal/parcelas deriváveis — não gravado',
          )
          continue
        }

        // UPDATE SQL parametrizado: só a coluna parcelas_json, sem revalidar o registro
        var res = app
          .db()
          .newQuery(
            "UPDATE proposals SET parcelas_json = {:pj} WHERE id = {:id} " +
              "AND (parcelas_json IS NULL OR parcelas_json = '' OR parcelas_json = '[]')",
          )
          .bind({ pj: JSON.stringify(parcelas), id: rec.id })
          .execute()
        preenchidas++
        console.log(
          '[backfill-parcelas-2] ' +
            numero +
            ': ' +
            parcelas.length +
            ' linhas gravadas (id=' +
            rec.id +
            ', linhas=' +
            res +
            ')',
        )
      } catch (errRec) {
        erros++
        console.warn(
          '[backfill-parcelas-2] falha em proposal ' +
            rec.getString('id') +
            ': ' +
            String(errRec),
        )
      }
    }

    console.log(
      '[backfill-parcelas-2] varredura: ' +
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
