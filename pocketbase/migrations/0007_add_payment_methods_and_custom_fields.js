migrate(
  (app) => {
    // 1. Em company_settings: adicionar campo json 'meios_pagamento_disponiveis' para gerenciar meios configuráveis
    const colCompany = app.findCollectionByNameOrId('company_settings')
    if (!colCompany.fields.getByName('meios_pagamento_disponiveis')) {
      colCompany.fields.add(new JSONField({ name: 'meios_pagamento_disponiveis' }))
      app.save(colCompany)
    }

    // Inicializar os meios padrão na empresa se estiver vazio
    try {
      const cs = app.findFirstRecordByData('company_settings', 'singleton_key', 'only')
      const defaultMeios = [
        'Transferência Bancária',
        'Boleto',
        'Cartão de Crédito',
        'Cartão de Débito',
        'Pix',
        'Dinheiro',
        'Link de Pagamento',
      ]
      const current = cs.get('meios_pagamento_disponiveis')
      if (!current || (Array.isArray(current) && current.length === 0)) {
        cs.set('meios_pagamento_disponiveis', defaultMeios)
        app.save(cs)
      }
    } catch (_) {}

    // 2. Em proposals: adicionar campos para meios selecionados (JSON), forma de pagamento (text), detalhes de forma (JSON ou texto)
    const colProposals = app.findCollectionByNameOrId('proposals')
    if (!colProposals.fields.getByName('meios_pagamento')) {
      colProposals.fields.add(new JSONField({ name: 'meios_pagamento' }))
    }
    if (!colProposals.fields.getByName('forma_pagamento_tipo')) {
      colProposals.fields.add(new TextField({ name: 'forma_pagamento_tipo' }))
    }
    if (!colProposals.fields.getByName('forma_pagamento_detalhe')) {
      colProposals.fields.add(new TextField({ name: 'forma_pagamento_detalhe' }))
    }
    if (!colProposals.fields.getByName('contato_aos_cuidados')) {
      colProposals.fields.add(new TextField({ name: 'contato_aos_cuidados' }))
    }
    app.save(colProposals)

    // 3. Em quotes: também adicionar para permitir a unificação suave
    const colQuotes = app.findCollectionByNameOrId('quotes')
    if (!colQuotes.fields.getByName('meios_pagamento')) {
      colQuotes.fields.add(new JSONField({ name: 'meios_pagamento' }))
    }
    if (!colQuotes.fields.getByName('forma_pagamento_tipo')) {
      colQuotes.fields.add(new TextField({ name: 'forma_pagamento_tipo' }))
    }
    if (!colQuotes.fields.getByName('forma_pagamento_detalhe')) {
      colQuotes.fields.add(new TextField({ name: 'forma_pagamento_detalhe' }))
    }
    if (!colQuotes.fields.getByName('contato_aos_cuidados')) {
      colQuotes.fields.add(new TextField({ name: 'contato_aos_cuidados' }))
    }
    app.save(colQuotes)
  },
  (app) => {
    // Reversão
  },
)
