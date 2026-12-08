// pocketbase/migrations/1787100000009_fix_contab_rec120_bipartida.js
// =============================================================================
// CORREÇÃO DE DADO — lançamento contábil da fatura bipartida REC-120 (Peça 1)
// =============================================================================
// Defeito (causa-raiz corrigida no hook lib_accounting_rule.js, v0.0.960):
// para fatura-mãe bipartida do tipo 'servico', o lançamento automático nascia
// com o valor TOTAL da mãe (44458.33) em vez do valor de SERVIÇOS
// (20438.95), e a observação citava a NF-e de materiais (246715) no lugar da
// NFS-e de serviços (68).
//
// Esta migração corrige APENAS o lançamento existente da REC-120, por
// condição explícita (fatura numero = 'REC-120', tipo 'servico',
// nota_divisao 'mae', numero_nfse '68', lançamento origem 'sistema' com
// numero_nota '68'). Idempotente: em banco vazio ou já corrigido, não altera
// nada. O restante de nov/dez será auditado na Peça 2 (rodada futura).
// =============================================================================

migrate(
  (app) => {
    var fatura = null
    try {
      fatura = app.findFirstRecordByFilter(
        'invoices',
        'numero = "REC-120" && tipo = "servico" && nota_divisao = "mae" && numero_nfse = "68"',
      )
    } catch (_) {
      fatura = null
    }
    if (!fatura) {
      console.log('[FIX_REC120] fatura REC-120 bipartida não encontrada — nada a corrigir.')
      return
    }

    var valorServicos = fatura.getFloat('valor_servicos') || 0
    if (!valorServicos || valorServicos <= 0) {
      console.log('[FIX_REC120] REC-120 sem valor_servicos válido — nada a corrigir.')
      return
    }

    var alvo = []
    try {
      alvo = app.findRecordsByFilter(
        'accounting_invoices',
        'invoice_id = "' + fatura.id + '" && origem_lancamento = "sistema" && numero_nota = "68"',
        '-created',
        10,
        0,
      )
    } catch (errF) {
      console.error('[FIX_REC120] falha ao buscar lançamentos: ' + errF)
      return
    }

    var obsCorreta =
      'Lançamento automático — NFS-e serviços 68 (fatura ' +
      String(fatura.getString('numero') || 'REC-120') +
      ')'

    for (var i = 0; i < alvo.length; i++) {
      var lanc = alvo[i]
      var valorAtual = lanc.getFloat('valor_total') || 0
      var obsAtual = String(lanc.getString('observacao') || '').trim()
      if (Math.abs(valorAtual - valorServicos) <= 0.005 && obsAtual === obsCorreta) {
        console.log(
          '[FIX_REC120] lançamento ' + lanc.id + ' já correto — idempotente, sem alteração.',
        )
        continue
      }
      lanc.set('valor_total', valorServicos)
      lanc.set('observacao', obsCorreta)
      try {
        app.save(lanc)
        console.log(
          '[FIX_REC120] lançamento ' +
            lanc.id +
            ' corrigido: valor ' +
            valorAtual.toFixed(2) +
            ' → ' +
            valorServicos.toFixed(2) +
            '; observação → "' +
            obsCorreta +
            '"',
        )
      } catch (errS) {
        console.error('[FIX_REC120] falha ao salvar lançamento ' + lanc.id + ': ' + errS)
      }
    }
  },
  (app) => {
    // down: nada reversível — correção pontual de dado (idempotente)
  },
)
