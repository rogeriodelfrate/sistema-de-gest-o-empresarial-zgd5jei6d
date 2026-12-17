/// <reference path="../pb_data/types.d.ts" />
/**
 * Backfill ESTRUTURAL de parcelas_json em proposals (v0.0.1062, migration 1787100000043).
 *
 * Causa raiz: propostas com condição "Sinal (30% a 50%) + Parcelas (2 a 5)"
 * (ex.: 424/26, 262/26, 270/26, 276/26) gravadas ANTES da v0.0.1060 não têm
 * parcelas_json — o Financeiro nunca gera os recebíveis das parcelas.
 *
 * Estratégia idempotente: varre TODAS as proposals com forma_pagamento_tipo =
 * "Sinal (30% a 50%) + Parcelas (2 a 5)" e parcelas_json VAZIO (null, '' ou '[]'),
 * derivando o parcelamento da condição gravada (mesma lógica de
 * src/lib/proposalParcelas.ts / proposalParcelasBackfill.ts). Propostas que já
 * têm parcelas_json não-vazio NÃO são tocadas. Propostas de outro tipo de
 * pagamento não entram na varredura.
 *
 * Valor gravado SEMPRE via JSON.stringify (string JSON válida) — nunca objeto
 * Go cru no campo json (lição v0.0.1039: bytes Go corrompem o campo).
 */
migrate(
  (app) => {
    var TIPO_SINAL_PARCELAS = 'Sinal (30% a 50%) + Parcelas (2 a 5)'

    var parseParcelasAtuais = function (raw) {
      var arr = []
      if (Array.isArray(raw)) {
        arr = raw
      } else if (typeof raw === 'string' && raw.trim()) {
        try {
          var parsed = JSON.parse(raw)
          if (Array.isArray(parsed)) arr = parsed
        } catch (_) {
          arr = []
        }
      }
      // Normaliza via JSON para matar tipos Go antes de regravar
      if (arr.length > 0) {
        try {
          arr = JSON.parse(JSON.stringify(arr))
        } catch (_) {
          arr = []
        }
      }
      return arr
    }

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
      if (nParc < 1 || valorTotal <= 0) return []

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
    var puladasComValor = 0
    var semDetalheUtil = 0
    var erros = 0

    for (var r = 0; r < records.length; r++) {
      var rec = records[r]
      try {
        var atuais = parseParcelasAtuais(rec.get('parcelas_json'))
        if (atuais.length > 0) {
          puladasComValor++
          continue // idempotência: já tem parcelas_json — não tocar
        }

        var numero = rec.getString('numero') || rec.getString('id')
        var parcelas = derivarParcelas(
          rec.getString('forma_pagamento_detalhe'),
          Number(rec.get('valor')) || 0,
        )
        if (parcelas.length === 0) {
          semDetalheUtil++
          console.warn(
            '[backfill-parcelas] ' +
              numero +
              ': condição sem sinal/parcelas deriváveis — não gravado',
          )
          continue
        }

        rec.set('parcelas_json', JSON.stringify(parcelas))
        app.save(rec)
        preenchidas++
        console.log('[backfill-parcelas] ' + numero + ': ' + parcelas.length + ' linhas gravadas')
      } catch (errRec) {
        erros++
        console.warn(
          '[backfill-parcelas] falha em proposal ' + rec.getString('id') + ': ' + String(errRec),
        )
      }
    }

    console.log(
      '[backfill-parcelas] varredura: ' +
        records.length +
        ' proposals "Sinal + Parcelas" | preenchidas=' +
        preenchidas +
        ' já_com_valor=' +
        puladasComValor +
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
