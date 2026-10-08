/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    // Ação 4: Checar se existem snapshots de proposal_versions para propostas 262/26 ou 263/26 ver 1.0.
    // Se existir snapshot com snapshot_itens, recria a proposta-irmã ver 1.0 (status Rascunho), preservando a 1.1 atual.
    // Se não existir snapshot (ex: criado após o teste do usuário), criar proposta irmã 1.0 usando os itens de quote irmãs disponíveis.
    try {
      const colProposals = app.findCollectionByNameOrId('proposals')
      const colQuotes = app.findCollectionByNameOrId('quotes')
      const colQuoteItems = app.findCollectionByNameOrId('quote_items')

      // Verificar 262/26
      const existing262_v1 = app.findRecordsByFilter(
        'proposals',
        'numero = "262/26" && versao = "1.0"',
        '',
        1,
        0,
      )

      if (existing262_v1.length === 0) {
        // Buscar proposta 262/26 atual para obter dados básicos do cliente
        let currentProp262 = null
        try {
          currentProp262 = app.findFirstRecordByData('proposals', 'numero', '262/26')
        } catch (_) {}

        if (currentProp262) {
          // Checar se há snapshot em proposal_versions
          let snapItens = []
          let snapProp = {}
          try {
            const snaps = app.findRecordsByFilter(
              'proposal_versions',
              'numero = "262/26" && versao = "1.0"',
              '-created',
              1,
              0,
            )
            if (snaps.length > 0) {
              const raw = snaps[0].get('snapshot_itens')
              if (Array.isArray(raw)) snapItens = raw
              else if (typeof raw === 'string') snapItens = JSON.parse(raw)
              const rawP = snaps[0].get('snapshot_proposta')
              if (rawP && typeof rawP === 'object') snapProp = rawP
            }
          } catch (_) {}

          // Se não achou em snapshot_versions, buscar quote original com itens da 262/26
          if (snapItens.length === 0) {
            try {
              const qOriginal = app.findFirstRecordByData('quotes', 'id', '9atr6uq1wrzon1q')
              if (qOriginal) {
                const itemsQ = app.findRecordsByFilter(
                  'quote_items',
                  'orcamento = "9atr6uq1wrzon1q"',
                  'created',
                  500,
                  0,
                )
                if (itemsQ.length > 0) {
                  snapItens = itemsQ
                }
              }
            } catch (_) {}
          }

          if (snapItens.length > 0) {
            // Criar quote 1.0 para a 262/26
            const q10 = new Record(colQuotes)
            q10.set('numero', '262/26')
            q10.set('versao', '1.0')
            q10.set('cliente', currentProp262.getString('cliente'))
            q10.set('ambiente', currentProp262.getString('descricao'))
            q10.set('data_emissao', currentProp262.getString('data'))
            q10.set('validade', currentProp262.getString('validade'))
            q10.set('status', 'Rascunho')
            q10.set('observacoes', currentProp262.getString('observacoes_padrao_texto'))
            q10.set('meios_pagamento', currentProp262.get('meios_pagamento'))
            q10.set('forma_pagamento_tipo', currentProp262.getString('forma_pagamento_tipo'))
            q10.set('forma_pagamento_detalhe', currentProp262.getString('forma_pagamento_detalhe'))
            q10.set('contato_aos_cuidados', currentProp262.getString('contato_aos_cuidados'))
            q10.set('prazo_execucao', currentProp262.getString('prazo_execucao'))
            app.save(q10)

            let total10 = 0
            for (let i = 0; i < snapItens.length; i++) {
              const it = snapItens[i]
              const itRec = new Record(colQuoteItems)
              itRec.set('orcamento', q10.id)

              const amb =
                (typeof it.getString === 'function' ? it.getString('ambiente') : it.ambiente) ||
                'Geral'
              const grp =
                (typeof it.getString === 'function' ? it.getString('grupo_nome') : it.grupo_nome) ||
                'Controle de Acesso'
              const sysId =
                (typeof it.getString === 'function' ? it.getString('sistema_id') : it.sistema_id) ||
                null
              const sysNome =
                (typeof it.getString === 'function'
                  ? it.getString('sistema_nome')
                  : it.sistema_nome) || grp
              const prod =
                (typeof it.getString === 'function'
                  ? it.getString('produto')
                  : it.produto || it.produtoId) || null
              const nome =
                (typeof it.getString === 'function'
                  ? it.getString('nome_item')
                  : it.nome_item || it.nome) || ''
              const qtd =
                (typeof it.getFloat === 'function'
                  ? it.getFloat('quantidade')
                  : Number(it.quantidade)) || 1
              const pu =
                (typeof it.getFloat === 'function'
                  ? it.getFloat('preco_unitario')
                  : Number(it.preco_unitario !== undefined ? it.preco_unitario : it.preco)) || 0
              const desc =
                (typeof it.getFloat === 'function'
                  ? it.getFloat('desconto_percentual')
                  : Number(
                      it.desconto_percentual !== undefined ? it.desconto_percentual : it.desconto,
                    )) || 0
              const sub =
                (typeof it.getFloat === 'function'
                  ? it.getFloat('subtotal')
                  : Number(
                      it.subtotal !== undefined && Number(it.subtotal) > 0
                        ? it.subtotal
                        : pu * qtd * (1 - desc / 100),
                    )) || 0
              const tipo =
                (typeof it.getString === 'function'
                  ? it.getString('tipo_item')
                  : it.tipo_item || it.tipo) || 'produto'

              itRec.set('ambiente', amb)
              itRec.set('grupo_nome', grp)
              itRec.set('sistema_id', sysId)
              itRec.set('sistema_nome', sysNome)
              itRec.set('produto', prod)
              itRec.set('nome_item', nome)
              itRec.set('quantidade', qtd)
              itRec.set('preco_unitario', pu)
              itRec.set('desconto_percentual', desc)
              itRec.set('subtotal', sub)
              itRec.set('tipo_item', tipo)
              app.save(itRec)

              total10 += sub
            }

            // Criar proposta 262/26 ver 1.0 como registro autônomo
            const prop10 = new Record(colProposals)
            prop10.set('numero', '262/26')
            prop10.set('versao', '1.0')
            prop10.set('cliente', currentProp262.getString('cliente'))
            prop10.set('descricao', currentProp262.getString('descricao'))
            prop10.set('valor', total10 > 0 ? total10 : 9532.14)
            prop10.set('data', currentProp262.getString('data'))
            prop10.set('validade', currentProp262.getString('validade'))
            prop10.set('status', 'Rascunho')
            prop10.set('orcamento_origem', q10.id)
            prop10.set('contato_aos_cuidados', currentProp262.getString('contato_aos_cuidados'))
            prop10.set('vendedor', currentProp262.getString('vendedor'))
            prop10.set('meios_pagamento', currentProp262.get('meios_pagamento'))
            prop10.set('forma_pagamento_tipo', currentProp262.getString('forma_pagamento_tipo'))
            prop10.set(
              'forma_pagamento_detalhe',
              currentProp262.getString('forma_pagamento_detalhe'),
            )
            prop10.set(
              'condicoes_garantia_texto',
              currentProp262.getString('condicoes_garantia_texto'),
            )
            prop10.set(
              'observacoes_padrao_texto',
              currentProp262.getString('observacoes_padrao_texto'),
            )
            prop10.set('prazo_execucao', currentProp262.getString('prazo_execucao'))
            prop10.set(
              'ocultar_valores_servicos',
              currentProp262.getBool('ocultar_valores_servicos'),
            )
            prop10.set('historico_versoes', [
              {
                versao: '1.0',
                data_alteracao: currentProp262.getString('created'),
                descricao_resumo: 'Versão 1.0 original restaurada',
                valor: total10 > 0 ? total10 : 9532.14,
                numero: '262/26',
              },
            ])
            app.save(prop10)
            console.log('[0031] Proposta 262/26 ver 1.0 restaurada com sucesso.')
          }
        }
      }

      // Verificar 263/26
      const existing263_v1 = app.findRecordsByFilter(
        'proposals',
        'numero = "263/26" && versao = "1.0"',
        '',
        1,
        0,
      )

      if (existing263_v1.length === 0) {
        let currentProp263 = null
        try {
          currentProp263 = app.findFirstRecordByData('proposals', 'numero', '263/26')
        } catch (_) {}

        if (currentProp263) {
          let snapItens263 = []
          try {
            const snaps = app.findRecordsByFilter(
              'proposal_versions',
              'numero = "263/26" && versao = "1.0"',
              '-created',
              1,
              0,
            )
            if (snaps.length > 0) {
              const raw = snaps[0].get('snapshot_itens')
              if (Array.isArray(raw)) snapItens263 = raw
              else if (typeof raw === 'string') snapItens263 = JSON.parse(raw)
            }
          } catch (_) {}

          // Se não achou em snapshot_versions, buscar quote original com itens da 263/26
          if (snapItens263.length === 0) {
            try {
              const qOriginal = app.findFirstRecordByData('quotes', 'id', 'z0ywb7ekfl4o7wo')
              if (qOriginal) {
                const itemsQ = app.findRecordsByFilter(
                  'quote_items',
                  'orcamento = "z0ywb7ekfl4o7wo"',
                  'created',
                  500,
                  0,
                )
                if (itemsQ.length > 0) {
                  snapItens263 = itemsQ
                }
              }
            } catch (_) {}
          }

          // Se ainda vazio, usar os itens da própria quote atual da 263/26 que contém a descrição idêntica
          if (snapItens263.length === 0) {
            const currentQId = currentProp263.getString('orcamento_origem')
            if (currentQId) {
              try {
                const curItems = app.findRecordsByFilter(
                  'quote_items',
                  `orcamento = "${currentQId}"`,
                  'created',
                  500,
                  0,
                )
                if (curItems.length > 0) {
                  snapItens263 = curItems
                }
              } catch (_) {}
            }
          }

          if (snapItens263.length > 0) {
            // Criar quote 1.0 para a 263/26
            const q10 = new Record(colQuotes)
            q10.set('numero', '263/26')
            q10.set('versao', '1.0')
            q10.set('cliente', currentProp263.getString('cliente'))
            q10.set('ambiente', currentProp263.getString('descricao'))
            q10.set('data_emissao', currentProp263.getString('data'))
            q10.set('validade', currentProp263.getString('validade'))
            q10.set('status', 'Rascunho')
            q10.set('observacoes', currentProp263.getString('observacoes_padrao_texto'))
            q10.set('meios_pagamento', currentProp263.get('meios_pagamento'))
            q10.set('forma_pagamento_tipo', currentProp263.getString('forma_pagamento_tipo'))
            q10.set('forma_pagamento_detalhe', currentProp263.getString('forma_pagamento_detalhe'))
            q10.set('contato_aos_cuidados', currentProp263.getString('contato_aos_cuidados'))
            q10.set('prazo_execucao', currentProp263.getString('prazo_execucao'))
            app.save(q10)

            let total10 = 0
            for (let i = 0; i < snapItens263.length; i++) {
              const it = snapItens263[i]
              const itRec = new Record(colQuoteItems)
              itRec.set('orcamento', q10.id)

              const amb =
                (typeof it.getString === 'function' ? it.getString('ambiente') : it.ambiente) ||
                'Geral'
              const grp =
                (typeof it.getString === 'function' ? it.getString('grupo_nome') : it.grupo_nome) ||
                'Controle de Acesso'
              const sysId =
                (typeof it.getString === 'function' ? it.getString('sistema_id') : it.sistema_id) ||
                null
              const sysNome =
                (typeof it.getString === 'function'
                  ? it.getString('sistema_nome')
                  : it.sistema_nome) || grp
              const prod =
                (typeof it.getString === 'function'
                  ? it.getString('produto')
                  : it.produto || it.produtoId) || null
              const nome =
                (typeof it.getString === 'function'
                  ? it.getString('nome_item')
                  : it.nome_item || it.nome) || ''
              const qtd =
                (typeof it.getFloat === 'function'
                  ? it.getFloat('quantidade')
                  : Number(it.quantidade)) || 1
              const pu =
                (typeof it.getFloat === 'function'
                  ? it.getFloat('preco_unitario')
                  : Number(it.preco_unitario !== undefined ? it.preco_unitario : it.preco)) || 0
              const desc =
                (typeof it.getFloat === 'function'
                  ? it.getFloat('desconto_percentual')
                  : Number(
                      it.desconto_percentual !== undefined ? it.desconto_percentual : it.desconto,
                    )) || 0
              const sub =
                (typeof it.getFloat === 'function'
                  ? it.getFloat('subtotal')
                  : Number(
                      it.subtotal !== undefined && Number(it.subtotal) > 0
                        ? it.subtotal
                        : pu * qtd * (1 - desc / 100),
                    )) || 0
              const tipo =
                (typeof it.getString === 'function'
                  ? it.getString('tipo_item')
                  : it.tipo_item || it.tipo) || 'produto'

              itRec.set('ambiente', amb)
              itRec.set('grupo_nome', grp)
              itRec.set('sistema_id', sysId)
              itRec.set('sistema_nome', sysNome)
              itRec.set('produto', prod)
              itRec.set('nome_item', nome)
              itRec.set('quantidade', qtd)
              itRec.set('preco_unitario', pu)
              itRec.set('desconto_percentual', desc)
              itRec.set('subtotal', sub)
              itRec.set('tipo_item', tipo)
              app.save(itRec)

              total10 += sub
            }

            const prop10 = new Record(colProposals)
            prop10.set('numero', '263/26')
            prop10.set('versao', '1.0')
            prop10.set('cliente', currentProp263.getString('cliente'))
            prop10.set('descricao', currentProp263.getString('descricao'))
            prop10.set('valor', total10 > 0 ? total10 : currentProp263.getFloat('valor'))
            prop10.set('data', currentProp263.getString('data'))
            prop10.set('validade', currentProp263.getString('validade'))
            prop10.set('status', 'Rascunho')
            prop10.set('orcamento_origem', q10.id)
            prop10.set('contato_aos_cuidados', currentProp263.getString('contato_aos_cuidados'))
            prop10.set('vendedor', currentProp263.getString('vendedor'))
            prop10.set('meios_pagamento', currentProp263.get('meios_pagamento'))
            prop10.set('forma_pagamento_tipo', currentProp263.getString('forma_pagamento_tipo'))
            prop10.set(
              'forma_pagamento_detalhe',
              currentProp263.getString('forma_pagamento_detalhe'),
            )
            prop10.set(
              'condicoes_garantia_texto',
              currentProp263.getString('condicoes_garantia_texto'),
            )
            prop10.set(
              'observacoes_padrao_texto',
              currentProp263.getString('observacoes_padrao_texto'),
            )
            prop10.set('prazo_execucao', currentProp263.getString('prazo_execucao'))
            prop10.set(
              'ocultar_valores_servicos',
              currentProp263.getBool('ocultar_valores_servicos'),
            )
            prop10.set('historico_versoes', [
              {
                versao: '1.0',
                data_alteracao: currentProp263.getString('created'),
                descricao_resumo: 'Versão 1.0 original restaurada',
                valor: total10 > 0 ? total10 : currentProp263.getFloat('valor'),
                numero: '263/26',
              },
            ])
            app.save(prop10)
            console.log('[0031] Proposta 263/26 ver 1.0 restaurada com sucesso.')
          }
        }
      }
    } catch (err) {
      console.log('Erro na migration 0031:', err)
      throw err
    }
  },
  (app) => {},
)
