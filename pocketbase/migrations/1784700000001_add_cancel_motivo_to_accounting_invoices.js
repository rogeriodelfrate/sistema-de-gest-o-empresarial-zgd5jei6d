/// <reference path="../pb_data/types.d.ts" />
// v0.0.666 — PARTE 1: campo `cancel_motivo` na coleção accounting_invoices.
//
// O hook da regra automática de Contabilidade (lib_accounting_rule.js, v0.0.663)
// tenta gravar o motivo do cancelamento em `cancel_motivo` ao marcar o
// lançamento como 'cancelado' — mas o campo não existia, o erro era engolido
// pelo try/catch e o motivo nunca era persistido. Esta migration ADICIONA o
// campo de texto (até 300 caracteres, vazio permitido — lançamentos manuais e
// de importação do Drive continuam sem motivo). Nenhum dado existente é
// alterado: estrutura apenas.
migrate(
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('accounting_invoices')
      if (col) {
        const hasField = col.fields.some((f) => f.name === 'cancel_motivo')
        if (!hasField) {
          col.fields.add(
            new TextField({
              name: 'cancel_motivo',
              max: 300,
              required: false,
            }),
          )
          app.save(col)
          console.log('[MIG_666] campo cancel_motivo adicionado a accounting_invoices')
        } else {
          console.log('[MIG_666] cancel_motivo já existe — nada a fazer')
        }
      }
    } catch (e) {
      console.log('Erro ao adicionar cancel_motivo em accounting_invoices:', e)
      throw e
    }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('accounting_invoices')
      if (col) {
        col.fields.removeByName('cancel_motivo')
        app.save(col)
      }
    } catch (_) {}
  },
)
