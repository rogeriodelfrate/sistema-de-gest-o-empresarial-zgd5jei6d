/// <reference path="../pb_data/types.d.ts" />
//
// v0.0.796 — Comercial no vínculo de despesas de campo.
// Adiciona o valor 'comercial' ao select vinculo_tipo da coleção
// expense_entries (IDEMPOTENTE: só adiciona se ainda não existir).
// Comercial grava normalmente, SEM exigir controle financeiro de projeto —
// o guard (expense_vinculo_guard.js) trata 'comercial' como os demais
// vínculos sem projeto (a checagem dele já cobre isso: só 'proposta'/'os'
// consultam projects).
//
// A prova inline dos 3 casos (a/b/c) está na migration 1786695900002
// (mesma rodada, roda DEPOIS desta).

migrate(
  (app) => {
    const TAG = 'DESPESAS-VINCULO-COMERCIAL'
    const col = app.findCollectionByNameOrId('expense_entries')
    const fV = col.fields.getByName('vinculo_tipo')
    if (fV && Array.isArray(fV.values) && fV.values.indexOf('comercial') === -1) {
      fV.values.push('comercial')
      console.log(TAG + " vinculo_tipo: valor 'comercial' adicionado.")
    }
    app.save(col)
  },
  (app) => {
    // down: nada — o contrato final é o vigente
  },
)
