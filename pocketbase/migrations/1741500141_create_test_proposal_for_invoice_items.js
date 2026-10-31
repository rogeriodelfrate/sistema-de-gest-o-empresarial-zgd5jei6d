migrate(
  (app) => {
    // Teste prático de validação fiscal e faturamento de proposta
    // 1. Obter ou criar um cliente PJ com IBGE de Curitiba (4106902)
    let custCuritiba = null
    try {
      custCuritiba = app.findFirstRecordByData('customers', 'codigo_municipio_ibge', '4106902')
    } catch (_) {}

    if (!custCuritiba) {
      const custCol = app.findCollectionByNameOrId('customers')
      custCuritiba = new Record(custCol)
      custCuritiba.set('nome_razao', 'MEDCOF CURITIBA TESTE')
      custCuritiba.set('tipo', 'PJ')
      custCuritiba.set('documento', '34.185.732/0005-49')
      custCuritiba.set('cidade', 'CURITIBA')
      custCuritiba.set('uf', 'PR')
      custCuritiba.set('codigo_municipio_ibge', '4106902')
      custCuritiba.set('regime_tributario_tomador', 'empresa_lucro_real')
      custCuritiba.set('tipo_contribuinte_icms', 'contribuinte')
      app.save(custCuritiba)
    }

    // 2. Buscar um produto e um serviço existentes para compor a proposta de teste
    let prodRec = null
    let srvRec = null
    try {
      prodRec = app.findFirstRecordByData('products', 'tipo', 'Produto')
    } catch (_) {}
    try {
      srvRec = app.findFirstRecordByData('products', 'tipo', 'Serviço')
    } catch (_) {}

    // 3. Criar orçamento e itens
    const quotesCol = app.findCollectionByNameOrId('quotes')
    const quoteItemsCol = app.findCollectionByNameOrId('quote_items')
    const proposalsCol = app.findCollectionByNameOrId('proposals')

    const testQuote = new Record(quotesCol)
    testQuote.set('numero', 'ORC-TESTE-FISCAL-407')
    testQuote.set('cliente', custCuritiba.id)
    testQuote.set('status', 'Aprovado')
    testQuote.set('data_emissao', new Date().toISOString().slice(0, 10))
    app.save(testQuote)

    // Item de Produto
    const qiProd = new Record(quoteItemsCol)
    qiProd.set('orcamento', testQuote.id)
    qiProd.set('nome_item', prodRec ? prodRec.getString('nome') : 'Câmera Teste Material')
    qiProd.set('produto', prodRec ? prodRec.id : '')
    qiProd.set('tipo_item', 'produto')
    qiProd.set('quantidade', 2)
    qiProd.set('preco_unitario', 150)
    qiProd.set('subtotal', 300)
    app.save(qiProd)

    // Item de Serviço
    const qiSrv = new Record(quoteItemsCol)
    qiSrv.set('orcamento', testQuote.id)
    qiSrv.set('nome_item', srvRec ? srvRec.getString('nome') : 'Instalação Teste Serviço')
    qiSrv.set('produto', srvRec ? srvRec.id : '')
    qiSrv.set('tipo_item', 'servico')
    qiSrv.set('quantidade', 1)
    qiSrv.set('preco_unitario', 250)
    qiSrv.set('subtotal', 250)
    app.save(qiSrv)

    // 4. Criar proposta vinculada
    const testProp = new Record(proposalsCol)
    testProp.set('numero', 'PROP-TESTE-407')
    testProp.set('cliente', custCuritiba.id)
    testProp.set('orcamento_origem', testQuote.id)
    testProp.set('valor', 550)
    testProp.set('status', 'Aceita')
    testProp.set('data', new Date().toISOString().slice(0, 10))
    testProp.set(
      'descricao',
      'Teste automatizado de faturamento com quote_items e segregação fiscal',
    )
    app.save(testProp)

    console.log(
      `[migration 1741500141] Proposta de teste ${testProp.id} criada com orçamento ${testQuote.id}`,
    )
  },
  (app) => {
    try {
      const p = app.findFirstRecordByData('proposals', 'numero', 'PROP-TESTE-407')
      if (p) app.delete(p)
    } catch (_) {}
    try {
      const q = app.findFirstRecordByData('quotes', 'numero', 'ORC-TESTE-FISCAL-407')
      if (q) app.delete(q)
    } catch (_) {}
  },
)
