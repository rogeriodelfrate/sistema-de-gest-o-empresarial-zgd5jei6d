migrate(
  (app) => {
    // 1. Adicionar campo lc116_codigo6 na coleção products
    const productsCol = app.findCollectionByNameOrId('products')
    if (productsCol) {
      if (!productsCol.fields.getByName('lc116_codigo6')) {
        productsCol.fields.add(
          new TextField({
            name: 'lc116_codigo6',
            required: false,
          }),
        )
        app.save(productsCol)
      }
    }

    // 2. Adicionar campo lc116_codigo6 na coleção invoice_items se existir
    const invoiceItemsCol = app.findCollectionByNameOrId('invoice_items')
    if (invoiceItemsCol) {
      if (!invoiceItemsCol.fields.getByName('lc116_codigo6')) {
        invoiceItemsCol.fields.add(
          new TextField({
            name: 'lc116_codigo6',
            required: false,
          }),
        )
        app.save(invoiceItemsCol)
      }
    }

    // 3. Adicionar campo lc116_codigo6 na coleção quote_items se existir
    const quoteItemsCol = app.findCollectionByNameOrId('quote_items')
    if (quoteItemsCol) {
      if (!quoteItemsCol.fields.getByName('lc116_codigo6')) {
        quoteItemsCol.fields.add(
          new TextField({
            name: 'lc116_codigo6',
            required: false,
          }),
        )
        app.save(quoteItemsCol)
      }
    }

    // 4. CORREÇÕES DE DADOS DE PRODUTOS/SERVIÇOS
    // A) Trocar "14.02" e "14,02" por "14.01" em todos os serviços com código municipal 07498
    //    Especialmente SVC-0015 ("Cadastramento de Tag veicular")
    try {
      const servicos07498 = app.findRecordsByFilter(
        'products',
        "tipo = 'Serviço' && (codigo_municipal = '07498' || codigo = 'SVC-0015')",
        'created',
        500,
        0,
      )

      for (let i = 0; i < servicos07498.length; i++) {
        const prod = servicos07498[i]
        let changed = false
        const lc116Val = (prod.getString('lc116') || '').trim()
        const codEmissaoVal = (prod.getString('codigo_emissao') || '').trim()

        if (
          lc116Val === '14.02' ||
          lc116Val === '14,02' ||
          lc116Val === '14.2' ||
          lc116Val === '14,2'
        ) {
          prod.set('lc116', '14.01')
          changed = true
        }

        if (
          codEmissaoVal === '14.02' ||
          codEmissaoVal === '14,02' ||
          codEmissaoVal === '14.2' ||
          codEmissaoVal === '14,2'
        ) {
          prod.set('codigo_emissao', '14.01')
          changed = true
        }

        if (prod.getString('codigo') === 'SVC-0015') {
          prod.set('lc116', '14.01')
          prod.set('codigo_emissao', '14.01')
          changed = true
        }

        if (changed) {
          app.save(prod)
        }
      }
    } catch (e14) {
      console.warn(
        '[migration_1741500081] Aviso ao corrigir códigos 14.01 para municipal 07498:',
        e14,
      )
    }

    // B) Serviços do item 07.03 (engenharia e assessoria técnica)
    // - SVC-0012 e serviços cujas descrições/atividades falam em estudos de viabilidade / levantamento de dados / identificação de cenário / indicação de opções viáveis -> 07.03.01
    // - SVC-0013 e serviços cujas descrições falam em elaboração de projeto / desenho técnico / projeto executivo -> 07.03.02
    try {
      const servicos0703 = app.findRecordsByFilter(
        'products',
        "tipo = 'Serviço' && (codigo_municipal = '01694' || lc116 ~ '07.03' || codigo_emissao ~ '07.03' || codigo = 'SVC-0012' || codigo = 'SVC-0013')",
        'created',
        200,
        0,
      )

      for (let j = 0; j < servicos0703.length; j++) {
        const prod = servicos0703[j]
        const cod = prod.getString('codigo')
        const nome = (prod.getString('nome') || '').toLowerCase()
        const desc = (prod.getString('descricao') || '').toLowerCase()
        const texto = nome + ' ' + desc
        let targetCodigo6 = ''

        if (cod === 'SVC-0012') {
          targetCodigo6 = '07.03.01'
        } else if (cod === 'SVC-0013') {
          targetCodigo6 = '07.03.02'
        } else if (
          texto.includes('viabilidade') ||
          texto.includes('cenário') ||
          texto.includes('cenario') ||
          texto.includes('opções viáveis') ||
          texto.includes('opcoes viaveis') ||
          texto.includes('plano diretor') ||
          texto.includes('estudos organizacionais')
        ) {
          targetCodigo6 = '07.03.01'
        } else if (
          texto.includes('elaboração de projeto') ||
          texto.includes('elaboracao de projeto') ||
          texto.includes('desenho técnico') ||
          texto.includes('desenho tecnico') ||
          texto.includes('projeto executivo') ||
          texto.includes('anteprojeto') ||
          texto.includes('projeto técnico') ||
          texto.includes('projeto tecnico') ||
          texto.includes('projeto de aumento de carga') ||
          texto.includes('micro geração') ||
          texto.includes('micro geracao')
        ) {
          targetCodigo6 = '07.03.02'
        }

        if (targetCodigo6) {
          let prodChanged = false
          if (prod.getString('lc116_codigo6') !== targetCodigo6) {
            prod.set('lc116_codigo6', targetCodigo6)
            prodChanged = true
          }
          if (!prod.getString('lc116')) {
            prod.set('lc116', '07.03')
            prodChanged = true
          }
          if (prodChanged) {
            app.save(prod)
          }
        }
      }
    } catch (e07) {
      console.warn('[migration_1741500081] Aviso ao classificar 07.03.01/07.03.02:', e07)
    }
  },
  (app) => {
    // Rollback seguro
  },
)
