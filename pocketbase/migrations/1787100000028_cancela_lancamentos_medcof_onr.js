/// <reference path="../pb_data/types.d.ts" />
// =============================================================================
// v0.0.1010 — CANCELA os 3 lançamentos automáticos indevidos das notas MEDCOF
// 24694 / 24696 / 24699 (Operação Não Realizada, resgate v0.0.1003).
// =============================================================================
// Após o resgate das notas na v0.0.1003, o caminho do resgate regravou os
// registros e o gatilho de contabilidade (lib_accounting_rule.js) criou um
// lançamento automático ATIVO (origem 'sistema') por nota — R$ 170.846,79
// indevidos no faturamento/RBT12. Esta migration NÃO apaga nada: marca os 3
// lançamentos como status_lancamento='cancelado' (estado final — o gatilho da
// v0.0.990 nunca reativa), preservando o histórico, com cancel_motivo próprio.
// Idempotente: só atinge lançamentos origem='sistema' ainda ativos dessas 3
// invoices; rodar de novo não muda nada.
// =============================================================================
migrate(
  (app) => {
    const NUMEROS = ['24694', '24696', '24699']

    for (let i = 0; i < NUMEROS.length; i++) {
      const numero = NUMEROS[i]

      // A nota é identificada pelo campo numero da fatura (24694/24696/24699).
      let nota = null
      try {
        nota = app.findFirstRecordByFilter('invoices', 'numero = "' + numero + '"')
      } catch (_) {}
      if (!nota) {
        console.log('[MIGRACAO_1010] nota ' + numero + ' não encontrada — nada feito.')
        continue
      }

      let lancamentos = []
      try {
        lancamentos = app.findRecordsByFilter(
          'accounting_invoices',
          'invoice_id = "' +
            nota.id +
            '" && origem_lancamento = "sistema" && status_lancamento != "cancelado"',
          '-created',
          50,
          0,
        )
      } catch (errBusca) {
        console.log(
          '[MIGRACAO_1010] erro ao buscar lançamentos da nota ' + numero + ': ' + errBusca,
        )
        continue
      }

      if (!lancamentos || lancamentos.length === 0) {
        console.log(
          '[MIGRACAO_1010] nota ' + numero + ' (' + nota.id + ') sem lançamento ativo — ok.',
        )
        continue
      }

      for (let j = 0; j < lancamentos.length; j++) {
        const lanc = lancamentos[j]
        try {
          lanc.set('status_lancamento', 'cancelado')
          lanc.set(
            'cancel_motivo',
            (
              'Operação Não Realizada — nota MEDCOF ' +
              numero +
              ' resgatada (v0.0.1003), cancelamento pendente na SEFAZ/SIPET-SP. Lançamento automático indevido cancelado (v0.0.1010); nota não compõe faturamento.'
            ).substring(0, 300),
          )
          app.save(lanc)
          console.log(
            '[MIGRACAO_1010] lançamento ' +
              lanc.id +
              ' (nota ' +
              numero +
              ', R$ ' +
              lanc.getFloat('valor_total').toFixed(2) +
              ') CANCELADO — fora da somatória.',
          )
        } catch (errCanc) {
          console.log(
            '[MIGRACAO_1010] falha ao cancelar lançamento da nota ' + numero + ': ' + errCanc,
          )
        }
      }
    }
    console.log('[MIGRACAO_1010] concluída.')
  },
  (app) => {
    // Rollback: nenhum — cancelado é estado final e o histórico é preservado.
    console.log('[MIGRACAO_1010] rollback no-op.')
    void app
  },
)
