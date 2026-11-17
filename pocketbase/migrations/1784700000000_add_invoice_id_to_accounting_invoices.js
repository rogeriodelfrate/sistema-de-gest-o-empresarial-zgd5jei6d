/// <reference path="../pb_data/types.d.ts" />
// v0.0.663 — Regra automática de Contabilidade (parte 1: só o hook, sem telas)
// Adiciona à coleção accounting_invoices o campo `invoice_id` (vínculo
// nota→lançamento usado pela regra automática de lançamento/cancelamento).
// SEM RETROATIVO: não processa nenhuma nota antiga — os lançamentos manuais
// jan-out/2026 permanecem intocados (decisão do usuário).
migrate(
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('accounting_invoices')
      if (col) {
        let changed = false
        const hasInvoiceId = col.fields.some((f) => f.name === 'invoice_id')
        if (!hasInvoiceId) {
          col.fields.add(
            new TextField({
              name: 'invoice_id',
              required: false,
            }),
          )
          changed = true
        }

        const hasStatusLanc = col.fields.some((f) => f.name === 'status_lancamento')
        if (!hasStatusLanc) {
          col.fields.add(
            new SelectField({
              name: 'status_lancamento',
              values: ['ativo', 'cancelado'],
              maxSelect: 1,
              required: false,
            }),
          )
          changed = true
        }
        if (changed) {
          const idx = 'CREATE INDEX idx_acc_inv_invoice_id ON accounting_invoices (invoice_id)'
          if (!col.indexes || col.indexes.indexOf(idx) === -1) {
            col.indexes.push(idx)
          }
          app.save(col)
        }

        // PROVA DE VALIDAÇÃO (padrão aceito no projeto): new Record + app.validate,
        // SEM persistir — garante que um lançamento com invoice_id passa na coleção.
        const prova = new Record(col)
        prova.set('data_emissao', '2026-11-17')
        prova.set('competencia', '2026-11')
        prova.set('tipo', 'servico')
        prova.set('numero_nota', 'PROVA-MIGRACAO-663')
        prova.set('valor_total', 1)
        prova.set('origem_lancamento', 'sistema')
        prova.set('invoice_id', 'prova-validacao-sem-persistir')
        prova.set('status_lancamento', 'ativo')
        app.validate(prova)
        console.log(
          '[MIGRACAO_663] accounting_invoices.invoice_id + status_lancamento OK (validação sem persistir)',
        )
      }
    } catch (e) {
      console.log('Erro ao atualizar accounting_invoices com invoice_id:', e)
      throw e
    }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('accounting_invoices')
      if (col) {
        col.fields.removeByName('invoice_id')
        app.save(col)
      }
    } catch (e) {
      // ignore
    }
  },
)
