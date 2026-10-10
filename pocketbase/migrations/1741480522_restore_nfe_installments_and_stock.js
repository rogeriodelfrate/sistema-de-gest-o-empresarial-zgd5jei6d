migrate(
  (app) => {
    // 1. Restaurar Parcela 3/3 da NF-e 94551
    const expensesCol = app.findCollectionByNameOrId('expenses')
    let parcela3Existe = false
    try {
      const existing = app.findRecordsByFilter(
        'expenses',
        'link_nota_entrada = "6yelsux7w0wudoy" && descricao ~ "Parcela 3/3"',
        '',
        1,
        0,
      )
      if (existing && existing.length > 0) {
        parcela3Existe = true
      }
    } catch (_) {}

    if (!parcela3Existe) {
      const p3 = new Record(expensesCol)
      p3.set('descricao', 'NF-e 94551 - DIPROSEG SP LTDA (Parcela 3/3)')
      p3.set('fornecedor', 'DIPROSEG SP LTDA')
      p3.set('numero_nota', '94551')
      p3.set('link_nota_entrada', '6yelsux7w0wudoy')
      p3.set('categoria', 'Compras')
      p3.set('forma_pagamento', 'Boleto')
      p3.set('status', 'Pendente')
      p3.set('valor', 556.43)
      p3.set('data', '2027-01-07 00:00:00.000Z')
      p3.set(
        'observacoes',
        'Contas a Pagar gerado pela entrada da NF-e 94551. Emitente: DIPROSEG SP LTDA.',
      )
      app.save(p3)
    }

    // 2. Reprocessar itens das 2 notas para criar produtos faltantes e gerar stock_movements
    const productsCol = app.findCollectionByNameOrId('products')
    const stockMovementsCol = app.findCollectionByNameOrId('stock_movements')
    const invoicesCol = app.findCollectionByNameOrId('inbound_invoices')
    const linksCol = app.findCollectionByNameOrId('nfe_item_links')

    // Função auxiliar para normalizar texto
    function normalize(text) {
      if (!text) return ''
      return text
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    }

    // Obter próximo código de produto incremental
    let nextCodeNum = 550
    try {
      const allProds = app.findRecordsByFilter('products', 'tipo = "Produto"', '-codigo', 10, 0)
      for (const p of allProds) {
        const cod = p.getString('codigo')
        const m = cod.match(/^PRO-(\d+)$/i)
        if (m) {
          const n = parseInt(m[1], 10)
          if (n >= nextCodeNum) {
            nextCodeNum = n + 1
          }
        }
      }
    } catch (_) {}

    function getNextProductCode() {
      const cod = 'PRO-' + nextCodeNum
      nextCodeNum++
      return cod
    }

    // Processar notas 94551 e 94441
    const invoiceIds = ['6yelsux7w0wudoy', 'eclha738c85bt44']

    for (const invId of invoiceIds) {
      let invRecord
      try {
        invRecord = app.findFirstRecordByData('inbound_invoices', 'id', invId)
      } catch (_) {
        continue
      }

      const itensJsonRaw = invRecord.getString('itens_json')
      if (!itensJsonRaw) continue

      let items = []
      try {
        items = JSON.parse(itensJsonRaw)
      } catch (_) {
        items = []
      }
      if (!Array.isArray(items) || items.length === 0) continue

      const numeroNota = invRecord.getString('numero_nota')
      const emitenteNome = invRecord.getString('emitente_nome')
      const emitenteCnpj = invRecord.getString('emitente_cnpj')
      const cleanCnpj = emitenteCnpj.replace(/\D/g, '')

      let updatedItems = []
      let movimentadosCount = 0

      for (let it of items) {
        if (it.movimentar_estoque === false) {
          updatedItems.push(it)
          continue
        }

        const qtdParaEstoque =
          it.desmembramento && it.desmembramento.ativo
            ? Number(it.desmembramento.quantidade_final) || it.quantidade
            : it.quantidade

        const obsDesmembramento =
          it.desmembramento && it.desmembramento.ativo
            ? ' [Desmembrado: ' +
              it.quantidade +
              ' ' +
              (it.unidade || 'un') +
              ' x ' +
              it.desmembramento.fator_conversao +
              ' = ' +
              qtdParaEstoque +
              ' ' +
              (it.desmembramento.unidade_destino || 'un') +
              ']'
            : ''

        let foundProd = null

        // Tenta achar por link_id ou produto_id
        if (it.produto_id) {
          try {
            foundProd = app.findFirstRecordByData('products', 'id', it.produto_id)
          } catch (_) {}
        }

        // Tenta achar na tabela nfe_item_links
        if (!foundProd) {
          try {
            const linkRecs = app.findRecordsByFilter(
              'nfe_item_links',
              'supplier_cnpj ~ "' +
                cleanCnpj +
                '" && (supplier_product_code = "' +
                it.codigo +
                '" || supplier_description_normalized = "' +
                normalize(it.descricao) +
                '")',
              '-created',
              1,
              0,
            )
            if (linkRecs && linkRecs.length > 0) {
              const pId = linkRecs[0].getString('product')
              if (pId) {
                foundProd = app.findFirstRecordByData('products', 'id', pId)
              }
            }
          } catch (_) {}
        }

        // Tenta achar no catálogo por código exato ou nome exato normalizado
        if (!foundProd && it.codigo) {
          try {
            foundProd = app.findFirstRecordByData('products', 'codigo', it.codigo)
          } catch (_) {}
        }

        if (!foundProd && it.descricao) {
          try {
            const candidates = app.findRecordsByFilter(
              'products',
              'tipo = "Produto"',
              '-created',
              200,
              0,
            )
            const normDesc = normalize(it.descricao)
            for (const c of candidates) {
              if (normalize(c.getString('nome')) === normDesc) {
                foundProd = c
                break
              }
            }
          } catch (_) {}
        }

        // Se ainda não existir produto, CRIA automaticamente no catálogo
        if (!foundProd) {
          const newProd = new Record(productsCol)
          const newCod = getNextProductCode()
          const prodNome =
            it.nome_personalizado && it.nome_personalizado.trim()
              ? it.nome_personalizado.trim()
              : it.descricao
          const unitMedida = (it.unidade || 'UN').toUpperCase()

          newProd.set('codigo', newCod)
          newProd.set('nome', prodNome)
          newProd.set('tipo', 'Produto')
          newProd.set('status', 'Ativo')
          newProd.set('ncm', it.ncm || '')
          newProd.set('cfop', it.cfop || '5.102')
          newProd.set('unidade_medida', unitMedida)
          newProd.set('unidade_comercial', it.unidade || 'UN')
          newProd.set('custo_unitario', it.preco_unitario || 0)
          newProd.set('preco_venda', Number(((it.preco_unitario || 0) * 1.5).toFixed(2)))
          newProd.set('markup', 1.5)
          newProd.set('estoque_minimo', 0)
          newProd.set('fornecedor_padrao', emitenteNome)
          newProd.set('ultimo_preco_pago', it.preco_unitario || 0)
          newProd.set('nao_faturavel', false)
          app.save(newProd)
          foundProd = newProd

          // Grava também o vínculo em nfe_item_links para memorizar para próximas notas
          try {
            const newLink = new Record(linksCol)
            newLink.set('supplier_cnpj', cleanCnpj)
            newLink.set('supplier_product_code', it.codigo || '')
            newLink.set('supplier_description', it.descricao || '')
            newLink.set('supplier_description_normalized', normalize(it.descricao))
            newLink.set('ncm', it.ncm || '')
            newLink.set('product', foundProd.id)
            newLink.set('custom_name', prodNome)
            app.save(newLink)
          } catch (_) {}
        }

        // Atualizar campos do item para guardar referência do produto
        it.produto_id = foundProd.id
        it.produto_codigo = foundProd.getString('codigo')
        it.produto_nome = foundProd.getString('nome')

        // Checar se já existe stock_movement para esta nota e este produto
        let movementExists = false
        try {
          const existingMovements = app.findRecordsByFilter(
            'stock_movements',
            'produto = "' +
              foundProd.id +
              '" && motivo = "compra" && observacoes ~ "NF-e ' +
              numeroNota +
              '"',
            '-created',
            5,
            0,
          )
          if (existingMovements && existingMovements.length > 0) {
            movementExists = true
          }
        } catch (_) {}

        if (!movementExists) {
          const sm = new Record(stockMovementsCol)
          const nomeEfetivo = it.nome_personalizado || it.descricao
          sm.set('produto', foundProd.id)
          sm.set('tipo', 'entrada')
          sm.set('quantidade', qtdParaEstoque)
          sm.set('motivo', 'compra')
          sm.set('data', '2026-10-10 10:00:00.000Z')
          sm.set(
            'observacoes',
            'Entrada NF-e ' +
              numeroNota +
              ' (' +
              emitenteNome +
              ') - Item: "' +
              nomeEfetivo +
              '"' +
              obsDesmembramento,
          )
          app.save(sm)
        }
        movimentadosCount++

        // Atualizar último preço pago e fornecedor padrão do produto
        const precoUnitarioCalculado =
          it.desmembramento && it.desmembramento.ativo
            ? Number((it.subtotal / qtdParaEstoque).toFixed(4))
            : it.preco_unitario || 0

        foundProd.set('ultimo_preco_pago', precoUnitarioCalculado)
        foundProd.set('fornecedor_padrao', emitenteNome)
        app.save(foundProd)

        updatedItems.push(it)
      }

      // Atualizar inbound_invoices com itens_json atualizados e observações corretas
      invRecord.set('itens_json', JSON.stringify(updatedItems))
      invRecord.set(
        'observacoes',
        'Nota de compra com entrada de estoque (' +
          movimentadosCount +
          ' de ' +
          items.length +
          ' itens movimentados).',
      )
      app.save(invRecord)
    }
  },
  (app) => {
    // Reversão
  },
)
