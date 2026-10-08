/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    // 1. Garantir que proposta 262/26 ver 1.0 exista
    try {
      const colProposals = app.findCollectionByNameOrId('proposals')
      const colQuotes = app.findCollectionByNameOrId('quotes')
      const colQuoteItems = app.findCollectionByNameOrId('quote_items')

      const existing262_v1 = app.findRecordsByFilter(
        'proposals',
        'numero = "262/26" && versao = "1.0"',
        '',
        1,
        0,
      )

      if (existing262_v1.length === 0) {
        // Encontrar proposta 262/26 irmã
        const prop262 = app.findRecordsByFilter('proposals', 'numero = "262/26"', '-created', 1, 0)
        if (prop262.length > 0) {
          const current = prop262[0]
          // Buscar itens da quote original da 262
          let quoteItems = []
          try {
            quoteItems = app.findRecordsByFilter(
              'quote_items',
              'orcamento = "9atr6uq1wrzon1q"',
              'created',
              500,
              0,
            )
          } catch (_) {}

          if (quoteItems.length === 0 && current.getString('orcamento_origem')) {
            try {
              quoteItems = app.findRecordsByFilter(
                'quote_items',
                `orcamento = "${current.getString('orcamento_origem')}"`,
                'created',
                500,
                0,
              )
            } catch (_) {}
          }

          // Criar quote 1.0
          const q10 = new Record(colQuotes)
          q10.set('numero', '262/26')
          q10.set('versao', '1.0')
          q10.set('cliente', current.getString('cliente'))
          q10.set('ambiente', current.getString('descricao') || 'Geral')
          q10.set('data_emissao', current.getString('data'))
          q10.set('validade', current.getString('validade'))
          q10.set('status', 'Rascunho')
          q10.set('meios_pagamento', current.get('meios_pagamento'))
          q10.set('forma_pagamento_tipo', current.getString('forma_pagamento_tipo'))
          app.save(q10)

          let total = 0
          for (let i = 0; i < quoteItems.length; i++) {
            const it = quoteItems[i]
            const itRec = new Record(colQuoteItems)
            itRec.set('orcamento', q10.id)
            itRec.set('ambiente', it.getString('ambiente') || 'Geral')
            itRec.set('grupo_nome', it.getString('grupo_nome') || 'Controle de Acesso')
            itRec.set('sistema_id', it.getString('sistema_id') || null)
            itRec.set('sistema_nome', it.getString('sistema_nome') || '')
            itRec.set('produto', it.getString('produto') || null)
            itRec.set('nome_item', it.getString('nome_item'))
            itRec.set('quantidade', it.getFloat('quantidade') || 1)
            itRec.set('preco_unitario', it.getFloat('preco_unitario') || 0)
            itRec.set('desconto_percentual', it.getFloat('desconto_percentual') || 0)
            itRec.set('subtotal', it.getFloat('subtotal') || 0)
            itRec.set('tipo_item', it.getString('tipo_item') || 'produto')
            app.save(itRec)
            total += it.getFloat('subtotal') || 0
          }

          const prop10 = new Record(colProposals)
          prop10.set('numero', '262/26')
          prop10.set('versao', '1.0')
          prop10.set('cliente', current.getString('cliente'))
          prop10.set('descricao', current.getString('descricao'))
          prop10.set('valor', total > 0 ? total : 9532.14)
          prop10.set('data', current.getString('data'))
          prop10.set('validade', current.getString('validade'))
          prop10.set('status', 'Rascunho')
          prop10.set('orcamento_origem', q10.id)
          prop10.set('public_token', $security.randomString(32))
          prop10.set('meios_pagamento', current.get('meios_pagamento'))
          prop10.set('forma_pagamento_tipo', current.getString('forma_pagamento_tipo'))
          prop10.set('forma_pagamento_detalhe', current.getString('forma_pagamento_detalhe'))
          prop10.set('condicoes_garantia_texto', current.getString('condicoes_garantia_texto'))
          prop10.set('observacoes_padrao_texto', current.getString('observacoes_padrao_texto'))
          prop10.set('prazo_execucao', current.getString('prazo_execucao'))
          app.save(prop10)
          console.log('[0034] 262/26 v1.0 assegurada com sucesso.')
        }
      }

      // Garantir public_token em todas as propostas existentes
      const allProps = app.findRecordsByFilter('proposals', '', '', 1000, 0)
      for (let i = 0; i < allProps.length; i++) {
        const p = allProps[i]
        if (!p.getString('public_token')) {
          p.set('public_token', $security.randomString(32))
          app.save(p)
        }
      }
    } catch (e) {
      console.warn('[0034] Aviso:', e)
    }
  },
  (app) => {},
)
