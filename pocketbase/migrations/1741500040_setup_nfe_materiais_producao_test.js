// pocketbase/migrations/1741500040_setup_nfe_materiais_producao_test.js
// Criação da fatura-rascunho REC-004 de R$ 1,00 para teste de NOTA DE MATERIAIS (NF-e modelo 55)
// com o produto existente 'Câmera Bullet' (NCM 8525.89.13, CFOP 5.102, Simples Nacional CRT=1)
// para o cliente fictício Focus NFe ("Cliente Teste Fictício", CNPJ 85.904.290/0001-50).

migrate(
  (app) => {
    const nowIso = new Date().toISOString()
    const todayStr = nowIso.slice(0, 10) + ' 00:00:00.000Z'
    const vencimentoDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
    const vencimentoStr = vencimentoDate.toISOString().slice(0, 10) + ' 00:00:00.000Z'

    // 1. Localizar cliente fictício pelo documento
    const docFicticio = '85.904.290/0001-50'
    let clienteRecord = null
    try {
      clienteRecord = app.findFirstRecordByData('customers', 'documento', docFicticio)
    } catch (_) {}

    if (!clienteRecord) {
      // Fallback: criar caso não exista
      const customersCol = app.findCollectionByNameOrId('customers')
      clienteRecord = new Record(customersCol)
      clienteRecord.set('nome_razao', 'Fictício Tomador LTDA')
      clienteRecord.set('nome_fantasia', 'Cliente Teste Fictício')
      clienteRecord.set('tipo', 'PJ')
      clienteRecord.set('documento', docFicticio)
      clienteRecord.set('email', 'test@example.com')
      clienteRecord.set('telefone', '(41) 3256-8060')
      clienteRecord.set('cep', '05608-040')
      clienteRecord.set('logradouro', 'Rua Fictícia')
      clienteRecord.set('numero', '2')
      clienteRecord.set('complemento', 'ap02')
      clienteRecord.set('bairro', 'Centro')
      clienteRecord.set('cidade', 'São Paulo')
      clienteRecord.set('uf', 'SP')
      clienteRecord.set('codigo_municipio_ibge', '3550308')
      clienteRecord.set('latitude', -23.5505)
      clienteRecord.set('longitude', -46.6333)
      clienteRecord.set('status', 'Ativo')
      clienteRecord.set(
        'observacoes',
        'Cliente fictício criado exclusivamente para teste de emissão NF-e/NFS-e em produção (Focus NFe).',
      )
      app.save(clienteRecord)
    }

    // 2. Localizar produto "Câmera Bullet"
    let prodRecord = null
    try {
      prodRecord = app.findFirstRecordByData('products', 'codigo', 'PRO-0003')
    } catch (_) {
      try {
        const prodMatches = app.findRecordsByFilter(
          'products',
          'nome ~ "Câmera Bullet" || nome ~ "Camera Bullet"',
          'created',
          1,
          0,
        )
        if (prodMatches.length > 0) prodRecord = prodMatches[0]
      } catch (_) {}
    }

    // 3. Criar ou atualizar a fatura de teste REC-004
    const invoicesCol = app.findCollectionByNameOrId('invoices')
    const invoiceItemsCol = app.findCollectionByNameOrId('invoice_items')
    const numeroFatura = 'REC-004'

    let invoiceRecord = null
    try {
      invoiceRecord = app.findFirstRecordByData('invoices', 'numero', numeroFatura)
    } catch (_) {}

    if (!invoiceRecord) {
      invoiceRecord = new Record(invoicesCol)
      invoiceRecord.set('numero', numeroFatura)
    }

    invoiceRecord.set('cliente', clienteRecord.id)
    invoiceRecord.set('tipo', 'produto') // NOTA DE MATERIAIS / PRODUTO (NF-e modelo 55)
    invoiceRecord.set('data_emissao', todayStr)
    invoiceRecord.set('data_vencimento', vencimentoStr)
    invoiceRecord.set('status', 'Rascunho')
    invoiceRecord.set('valor', 1.0)
    invoiceRecord.set('custo_total', 0.0)
    invoiceRecord.set('margem', 100.0)
    invoiceRecord.set('provedor', 'focus_nfe')
    invoiceRecord.set('numero_provedor', '')
    invoiceRecord.set('url_provedor', '')
    invoiceRecord.set(
      'observacoes',
      'TESTE DE MATERIAIS — fatura-rascunho NF-e (modelo 55) de R$ 1,00 para validação com Focus NFe em produção. Exige Certificado Digital A1 ativo no painel Focus. Item: Câmera Bullet (NCM 8525.89.13, CFOP 5.102).',
    )

    const hist = [
      {
        data: nowIso,
        usuario: 'sistema',
        usuario_nome: 'Preparação do Teste NF-e Materiais',
        status_anterior: 'Novo',
        novo_status: 'Rascunho',
        motivo:
          'Fatura de teste de materiais (NF-e modelo 55) de R$ 1,00 criada em Rascunho para emissão via Focus NFe pelo usuário.',
      },
    ]
    invoiceRecord.set('historico_status', JSON.stringify(hist))
    app.save(invoiceRecord)

    // 4. Limpar itens antigos da fatura se houver
    const oldItems = app.findRecordsByFilter(
      'invoice_items',
      `fatura = "${invoiceRecord.id}"`,
      'created',
      100,
      0,
    )
    for (let i = 0; i < oldItems.length; i++) {
      app.delete(oldItems[i])
    }

    // 5. Inserir item fiscal de produto
    const invoiceItem = new Record(invoiceItemsCol)
    invoiceItem.set('fatura', invoiceRecord.id)
    if (prodRecord) {
      invoiceItem.set('produto', prodRecord.id)
      invoiceItem.set('nome_item', prodRecord.getString('nome') || 'Câmera Bullet')
    } else {
      invoiceItem.set('nome_item', 'Câmera Bullet / Full HD / Lente 2,8mm / IR 20m - VHL 1220B')
    }
    invoiceItem.set('quantidade', 1)
    invoiceItem.set('preco_unitario', 1.0)
    invoiceItem.set('custo_unitario', 0.0)
    invoiceItem.set('subtotal', 1.0)
    invoiceItem.set('ncm', '8525.89.13')
    invoiceItem.set('cfop', '5.102')
    invoiceItem.set('aliquota_icms', 0)
    invoiceItem.set('aliquota_ipi', 0)
    app.save(invoiceItem)
  },
  (app) => {
    try {
      const inv = app.findFirstRecordByData('invoices', 'numero', 'REC-004')
      if (inv) {
        const items = app.findRecordsByFilter(
          'invoice_items',
          `fatura = "${inv.id}"`,
          'created',
          100,
          0,
        )
        for (let i = 0; i < items.length; i++) {
          app.delete(items[i])
        }
        app.delete(inv)
      }
    } catch (_) {}
  },
)
