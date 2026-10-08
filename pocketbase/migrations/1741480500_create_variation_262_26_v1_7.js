/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    // Verificar se a variação 1.7 da proposta 262/26 já existe
    try {
      const existing = app.findFirstRecordByFilter(
        'proposals',
        "numero = '262/26' && versao = '1.7'",
      )
      if (existing) return
    } catch (_) {
      // Continua se não existir
    }

    // 1. Obter proposta original l0tea93uu0ra9vn
    const origProposal = app.findRecordById('proposals', 'l0tea93uu0ra9vn')
    const origQuoteId = 'w4jn61a3gbojze4'

    // 2. Buscar itens da quote original w4jn61a3gbojze4
    const origItems = app.findRecordsByFilter(
      'quote_items',
      'orcamento = {:origQuoteId}',
      '-created',
      100,
      0,
      { origQuoteId: origQuoteId },
    )

    if (!origItems || origItems.length === 0) {
      throw new Error('Não foi possível copiar os itens da versão anterior: itens originais vazios')
    }

    // 3. Criar nova quote com numero 262/26 e versao 1.7
    const quotesCollection = app.findCollectionByNameOrId('quotes')
    const newQuote = new Record(quotesCollection)
    newQuote.set('numero', '262/26')
    newQuote.set('versao', '1.7')
    newQuote.set('cliente', origProposal.get('cliente'))
    newQuote.set('ambiente', origProposal.get('descricao') || 'ESTACIONAMENTO (E/S) - TAG VEICULAR')
    newQuote.set('data_emissao', origProposal.get('data') || '2026-10-08')
    newQuote.set('validade', origProposal.get('validade') || '2026-10-23')
    newQuote.set('status', 'Rascunho')
    newQuote.set('vendedor', origProposal.get('vendedor') || null)
    newQuote.set('observacoes', origProposal.get('observacoes_padrao_texto') || '')
    newQuote.set('meios_pagamento', ['Boleto', 'Transferência Bancária'])
    newQuote.set(
      'forma_pagamento_tipo',
      origProposal.get('forma_pagamento_tipo') || 'Sinal (30% a 50%) + Parcelas (2 a 5)',
    )
    newQuote.set(
      'forma_pagamento_detalhe',
      origProposal.get('forma_pagamento_detalhe') || 'Sinal de 40% + 3 parcelas mensais',
    )
    newQuote.set('contato_aos_cuidados', origProposal.get('contato_aos_cuidados') || '')
    newQuote.set('prazo_execucao', origProposal.get('prazo_execucao') || '5')
    app.save(newQuote)

    const newQuoteId = newQuote.id

    // 4. Clonar itens para a nova quote e calcular subtotal total
    const qiCollection = app.findCollectionByNameOrId('quote_items')
    let totalCalculado = 0

    for (let i = 0; i < origItems.length; i++) {
      const it = origItems[i]
      const pu = Number(it.get('preco_unitario')) || 0
      const qtd = Number(it.get('quantidade')) || 1
      const desc = Number(it.get('desconto_percentual')) || 0
      const sub = Number(it.get('subtotal')) || pu * qtd * (1 - desc / 100)
      totalCalculado += sub

      const newQi = new Record(qiCollection)
      newQi.set('orcamento', newQuoteId)
      newQi.set('ambiente', it.get('ambiente') || 'Portaria / Guarita')
      newQi.set('grupo_nome', it.get('grupo_nome') || 'Controle de Acesso')
      newQi.set('sistema_id', it.get('sistema_id') || null)
      newQi.set('sistema_nome', it.get('sistema_nome') || 'Controle de Acesso')
      newQi.set('produto', it.get('produto') || null)
      newQi.set('nome_item', it.get('nome_item') || '')
      newQi.set('quantidade', qtd)
      newQi.set('preco_unitario', pu)
      newQi.set('desconto_percentual', desc)
      newQi.set('subtotal', sub)
      newQi.set('tipo_item', it.get('tipo_item') || 'produto')
      app.save(newQi)
    }

    // 5. Criar nova proposta 262/26 versão 1.7 apontando para a nova quote
    const proposalsCollection = app.findCollectionByNameOrId('proposals')
    const newProp = new Record(proposalsCollection)
    newProp.set('numero', '262/26')
    newProp.set('versao', '1.7')
    newProp.set('proposta_pai', origProposal.id)
    newProp.set('cliente', origProposal.get('cliente'))
    newProp.set('descricao', origProposal.get('descricao') || 'ESTACIONAMENTO (E/S) - TAG VEICULAR')
    newProp.set('valor', totalCalculado)
    newProp.set('data', origProposal.get('data') || '2026-10-08')
    newProp.set('validade', origProposal.get('validade') || '2026-10-23')
    newProp.set('status', 'Rascunho')
    newProp.set('orcamento_origem', newQuoteId)
    newProp.set('contato_aos_cuidados', origProposal.get('contato_aos_cuidados') || '')
    newProp.set('vendedor', origProposal.get('vendedor') || null)
    newProp.set('meios_pagamento', ['Boleto', 'Transferência Bancária'])
    newProp.set(
      'forma_pagamento_tipo',
      origProposal.get('forma_pagamento_tipo') || 'Sinal (30% a 50%) + Parcelas (2 a 5)',
    )
    newProp.set(
      'forma_pagamento_detalhe',
      origProposal.get('forma_pagamento_detalhe') || 'Sinal de 40% + 3 parcelas mensais',
    )
    newProp.set('condicoes_garantia_texto', origProposal.get('condicoes_garantia_texto') || '')
    newProp.set('observacoes_padrao_texto', origProposal.get('observacoes_padrao_texto') || '')
    newProp.set('prazo_execucao', origProposal.get('prazo_execucao') || '5')
    newProp.set('ocultar_valores_servicos', false)

    app.save(newProp)
  },
  (app) => {
    try {
      const prop = app.findFirstRecordByFilter('proposals', "numero = '262/26' && versao = '1.7'")
      if (prop) {
        const qId = prop.get('orcamento_origem')
        app.delete(prop)
        if (qId) {
          const items = app.findRecordsByFilter(
            'quote_items',
            'orcamento = {:qId}',
            'created',
            100,
            0,
            { qId: qId },
          )
          for (let i = 0; i < items.length; i++) {
            app.delete(items[i])
          }
          const quote = app.findRecordById('quotes', qId)
          if (quote) app.delete(quote)
        }
      }
    } catch (_) {
      // Ignore down errors
    }
  },
)
