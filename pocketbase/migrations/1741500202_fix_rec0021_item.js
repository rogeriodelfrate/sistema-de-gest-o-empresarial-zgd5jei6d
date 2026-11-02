migrate(
  (app) => {
    // 1741500202: Atualizar REC-0021 com os dados completos do item de software da proposta vinculada (371q5lzn535z90m / orcamento i1unp2i8mxe2cvj)
    const inv = app.findFirstRecordByData('invoices', 'numero', 'REC-0021')
    if (!inv) return

    inv.set('valor', 314.3)
    inv.set('valor_servicos', 314.3)
    inv.set('valor_produtos', 0)
    app.save(inv)

    const items = app.findRecordsByFilter('invoice_items', `fatura = "${inv.id}"`, '', 10, 0)
    for (let i = 0; i < items.length; i++) {
      app.delete(items[i])
    }

    const colItems = app.findCollectionByNameOrId('invoice_items')
    const item = new Record(colItems)
    item.set('fatura', inv.id)
    item.set('nome_item', 'Software Condfy')
    item.set('produto', '8c7707b892uh94l')
    item.set('quantidade', 1)
    item.set('preco_unitario', 314.3)
    item.set('subtotal', 314.3)
    item.set('lc116', '1.05')
    item.set('codigo_municipal', '02798')
    item.set('cnae', '62.01-5-01')
    item.set('aliquota_imposto', 0)
    item.set('valor_imposto', 0)
    app.save(item)
  },
  () => {},
)
