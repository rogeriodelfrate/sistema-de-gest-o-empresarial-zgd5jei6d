migrate(
  (app) => {
    // Executa o faturamento da proposta PROP-TESTE-407 diretamente pelo banco
    const prop = app.findFirstRecordByData('proposals', 'numero', 'PROP-TESTE-407')
    if (!prop) {
      console.log('[migration 1741500142] Proposta PROP-TESTE-407 não encontrada.')
      return
    }

    const orcId = prop.getString('orcamento_origem')
    const qItems = app.findRecordsByFilter(
      'quote_items',
      `orcamento = "${orcId}"`,
      'created',
      100,
      0,
    )

    let orcProdutosTotal = 0
    let orcServicosTotal = 0
    const prodItems = []
    const srvItems = []

    for (let i = 0; i < qItems.length; i++) {
      const qi = qItems[i]
      const tipo = qi.getString('tipo_item') || 'produto'
      const sub =
        qi.getFloat('subtotal') || qi.getFloat('quantidade') * qi.getFloat('preco_unitario')
      if (tipo === 'servico') {
        orcServicosTotal += sub
        srvItems.push(qi)
      } else {
        orcProdutosTotal += sub
        prodItems.push(qi)
      }
    }

    const invoicesCol = app.findCollectionByNameOrId('invoices')
    const invoiceItemsCol = app.findCollectionByNameOrId('invoice_items')

    // Gerar NF-e de materiais
    let nfeRec = null
    if (orcProdutosTotal > 0) {
      nfeRec = new Record(invoicesCol)
      nfeRec.set('numero', 'REC-TEST-407-PRD')
      nfeRec.set('cliente', prop.getString('cliente'))
      nfeRec.set('tipo', 'produto')
      nfeRec.set('data_emissao', new Date().toISOString().slice(0, 10))
      nfeRec.set('data_vencimento', new Date().toISOString().slice(0, 10))
      nfeRec.set('status', 'Emitida')
      nfeRec.set('valor', orcProdutosTotal)
      nfeRec.set('valor_produtos', orcProdutosTotal)
      nfeRec.set('valor_servicos', 0)
      nfeRec.set('link_proposta', prop.id)
      nfeRec.set('link_orcamento', orcId)
      nfeRec.set('nota_divisao', 'desdobrada_produto')
      nfeRec.set('tipo_documento_financeiro', 'nota_fiscal')
      nfeRec.set('observacoes', 'NF-e Materiais Proposta Teste 407')
      app.save(nfeRec)

      // Gravar itens da NF-e
      for (let p = 0; p < prodItems.length; p++) {
        const it = prodItems[p]
        const invIt = new Record(invoiceItemsCol)
        invIt.set('fatura', nfeRec.id)
        invIt.set('produto', it.getString('produto'))
        invIt.set('nome_item', it.getString('nome_item'))
        invIt.set('quantidade', it.getFloat('quantidade'))
        invIt.set('preco_unitario', it.getFloat('preco_unitario'))
        invIt.set('subtotal', it.getFloat('subtotal'))
        invIt.set('ncm', '85258913')
        invIt.set('cfop', '5102')
        app.save(invIt)
      }
    }

    // Gerar NFS-e de serviços
    let nfseRec = null
    if (orcServicosTotal > 0) {
      nfseRec = new Record(invoicesCol)
      nfseRec.set('numero', 'REC-TEST-407-SRV')
      nfseRec.set('cliente', prop.getString('cliente'))
      nfseRec.set('tipo', 'servico')
      nfseRec.set('data_emissao', new Date().toISOString().slice(0, 10))
      nfseRec.set('data_vencimento', new Date().toISOString().slice(0, 10))
      nfseRec.set('status', 'Emitida')
      nfseRec.set('valor', orcServicosTotal)
      nfseRec.set('valor_produtos', 0)
      nfseRec.set('valor_servicos', orcServicosTotal)
      nfseRec.set('link_proposta', prop.id)
      nfseRec.set('link_orcamento', orcId)
      nfseRec.set('nota_divisao', 'desdobrada_servico')
      nfseRec.set('tipo_documento_financeiro', 'nota_fiscal')
      nfseRec.set('observacoes', 'NFS-e Serviços Proposta Teste 407')
      app.save(nfseRec)

      // Gravar itens da NFS-e
      for (let s = 0; s < srvItems.length; s++) {
        const it = srvItems[s]
        const invIt = new Record(invoiceItemsCol)
        invIt.set('fatura', nfseRec.id)
        invIt.set('produto', it.getString('produto'))
        invIt.set('nome_item', it.getString('nome_item'))
        invIt.set('quantidade', it.getFloat('quantidade'))
        invIt.set('preco_unitario', it.getFloat('preco_unitario'))
        invIt.set('subtotal', it.getFloat('subtotal'))
        invIt.set('codigo_municipal', '07285')
        invIt.set('lc116', '14.06')
        app.save(invIt)
      }
    }

    console.log(
      `[migration 1741500142] Faturamento de teste concluído com sucesso: PRD=${nfeRec ? nfeRec.id : 'none'}, SRV=${nfseRec ? nfseRec.id : 'none'}`,
    )
  },
  (app) => {
    try {
      const prd = app.findFirstRecordByData('invoices', 'numero', 'REC-TEST-407-PRD')
      if (prd) {
        const items = app.findRecordsByFilter(
          'invoice_items',
          `fatura = "${prd.id}"`,
          'created',
          100,
          0,
        )
        for (let i = 0; i < items.length; i++) app.delete(items[i])
        app.delete(prd)
      }
    } catch (_) {}
    try {
      const srv = app.findFirstRecordByData('invoices', 'numero', 'REC-TEST-407-SRV')
      if (srv) {
        const items = app.findRecordsByFilter(
          'invoice_items',
          `fatura = "${srv.id}"`,
          'created',
          100,
          0,
        )
        for (let i = 0; i < items.length; i++) app.delete(items[i])
        app.delete(srv)
      }
    } catch (_) {}
  },
)
