/// <reference path="../hooks/_types.d.ts" />
/**
 * Migration 1787100000062 — cria o campo de cabeçalho valor_desconto (number)
 * na coleção invoices.
 *
 * Regra permanente do usuário: desconto NÃO é item a item — a fatura/documento
 * nasce com VALOR CHEIO e o DESCONTO TOTAL entra em um CAMPO PRÓPRIO DO
 * CABEÇALHO (valor final = cheio − desconto). Vale para TODOS os caminhos de
 * geração de documento (formulário, aceite, orçamento, modal de OS, cron de
 * contratos, run-routine, devolução, substitutiva) e para os que vierem.
 *
 * Idempotente: só adiciona quando o campo não existe. Callback migrate(app)
 * (JSVM recebe `app`, não $app). Migration é TRAVADA ao aplicar — se falhar,
 * criar versão nova, nunca reescrever esta.
 */
migrate(
  (app) => {
    const collection = app.findCollectionByNameOrId('invoices')
    const jaExiste = collection.fields.some(function (f) {
      return f.name === 'valor_desconto'
    })
    if (jaExiste) return
    collection.fields.add(
      new Field({
        name: 'valor_desconto',
        type: 'number',
        required: false,
      }),
    )
    app.save(collection)
  },
  (app) => {
    const collection = app.findCollectionByNameOrId('invoices')
    const field = collection.fields.getByName('valor_desconto')
    if (!field) return
    collection.fields.removeByName('valor_desconto')
    app.save(collection)
  },
)
