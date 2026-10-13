// pocketbase/migrations/1741500038_add_proposal_discounts_fields.js
// Adiciona campos de desconto por bloco (serviços e materiais) nas propostas e quotes
// Campos:
// - desconto_servicos_valor (number): valor digitado (seja % ou R$)
// - desconto_servicos_tipo (select: 'percentual' | 'valor'): modo do desconto
// - desconto_materiais_valor (number): valor digitado (seja % ou R$)
// - desconto_materiais_tipo (select: 'percentual' | 'valor'): modo do desconto

migrate(
  (app) => {
    const colProposals = app.findCollectionByNameOrId('proposals')
    if (colProposals) {
      if (!colProposals.fields.getByName('desconto_servicos_valor')) {
        colProposals.fields.add(
          new NumberField({
            name: 'desconto_servicos_valor',
            min: 0,
            required: false,
          }),
        )
      }
      if (!colProposals.fields.getByName('desconto_servicos_tipo')) {
        colProposals.fields.add(
          new SelectField({
            name: 'desconto_servicos_tipo',
            values: ['percentual', 'valor'],
            maxSelect: 1,
            required: false,
          }),
        )
      }
      if (!colProposals.fields.getByName('desconto_materiais_valor')) {
        colProposals.fields.add(
          new NumberField({
            name: 'desconto_materiais_valor',
            min: 0,
            required: false,
          }),
        )
      }
      if (!colProposals.fields.getByName('desconto_materiais_tipo')) {
        colProposals.fields.add(
          new SelectField({
            name: 'desconto_materiais_tipo',
            values: ['percentual', 'valor'],
            maxSelect: 1,
            required: false,
          }),
        )
      }
      app.save(colProposals)
    }

    const colQuotes = app.findCollectionByNameOrId('quotes')
    if (colQuotes) {
      if (!colQuotes.fields.getByName('desconto_servicos_valor')) {
        colQuotes.fields.add(
          new NumberField({
            name: 'desconto_servicos_valor',
            min: 0,
            required: false,
          }),
        )
      }
      if (!colQuotes.fields.getByName('desconto_servicos_tipo')) {
        colQuotes.fields.add(
          new SelectField({
            name: 'desconto_servicos_tipo',
            values: ['percentual', 'valor'],
            maxSelect: 1,
            required: false,
          }),
        )
      }
      if (!colQuotes.fields.getByName('desconto_materiais_valor')) {
        colQuotes.fields.add(
          new NumberField({
            name: 'desconto_materiais_valor',
            min: 0,
            required: false,
          }),
        )
      }
      if (!colQuotes.fields.getByName('desconto_materiais_tipo')) {
        colQuotes.fields.add(
          new SelectField({
            name: 'desconto_materiais_tipo',
            values: ['percentual', 'valor'],
            maxSelect: 1,
            required: false,
          }),
        )
      }
      app.save(colQuotes)
    }
  },
  (app) => {
    const colProposals = app.findCollectionByNameOrId('proposals')
    if (colProposals) {
      if (colProposals.fields.getByName('desconto_servicos_valor')) {
        colProposals.fields.removeByName('desconto_servicos_valor')
      }
      if (colProposals.fields.getByName('desconto_servicos_tipo')) {
        colProposals.fields.removeByName('desconto_servicos_tipo')
      }
      if (colProposals.fields.getByName('desconto_materiais_valor')) {
        colProposals.fields.removeByName('desconto_materiais_valor')
      }
      if (colProposals.fields.getByName('desconto_materiais_tipo')) {
        colProposals.fields.removeByName('desconto_materiais_tipo')
      }
      app.save(colProposals)
    }

    const colQuotes = app.findCollectionByNameOrId('quotes')
    if (colQuotes) {
      if (colQuotes.fields.getByName('desconto_servicos_valor')) {
        colQuotes.fields.removeByName('desconto_servicos_valor')
      }
      if (colQuotes.fields.getByName('desconto_servicos_tipo')) {
        colQuotes.fields.removeByName('desconto_servicos_tipo')
      }
      if (colQuotes.fields.getByName('desconto_materiais_valor')) {
        colQuotes.fields.removeByName('desconto_materiais_valor')
      }
      if (colQuotes.fields.getByName('desconto_materiais_tipo')) {
        colQuotes.fields.removeByName('desconto_materiais_tipo')
      }
      app.save(colQuotes)
    }
  },
)
