/// <reference path="../pb_data/types.d.ts" />

/**
 * Migration 1741500088: Preenchimento idempotente dos invoice_items das faturas filhas
 * desdobradas (-PRD e -SRV) a partir dos itens gravados na fatura-mãe.
 *
 * Corrige especificamente REC-006-PRD (id: mwmguew3kfprfhx) e REC-006-SRV (id: cc67l3koe5302ef)
 * copiando os itens da fatura-mãe REC-006 (id: 01lrpkmjh35bcku), e qualquer outra fatura bipartida.
 *
 * REGRA PERMANENTE: Não altera service_orders ou service_order_items.
 */
migrate((app) => {
  try {
    // 1. Localizar faturas-mãe bipartidas
    const motherInvoices = app.findRecordsByFilter(
      'invoices',
      'nota_divisao = "mae" || (valor_produtos > 0 && valor_servicos > 0)',
      'created',
      200,
      0,
    )

    const cleanDigits = (v) => (v ? String(v).replace(/\D/g, '') : '')

    for (let m = 0; m < motherInvoices.length; m++) {
      const mother = motherInvoices[m]

      // Buscar filhas
      const children = app.findRecordsByFilter(
        'invoices',
        `fatura_pai = "${mother.id}"`,
        'created',
        50,
        0,
      )

      if (!children || children.length === 0) continue

      // Buscar itens da mãe
      const motherItems = app.findRecordsByFilter(
        'invoice_items',
        `fatura = "${mother.id}"`,
        'created',
        100,
        0,
      )

      if (!motherItems || motherItems.length === 0) continue

      const prdChild = children.find(
        (c) =>
          c.getString('nota_divisao') === 'desdobrada_produto' ||
          c.getString('tipo') === 'produto' ||
          c.getString('numero').endsWith('-PRD'),
      )

      const srvChild = children.find(
        (c) =>
          c.getString('nota_divisao') === 'desdobrada_servico' ||
          c.getString('tipo') === 'servico' ||
          c.getString('numero').endsWith('-SRV'),
      )

      for (let i = 0; i < motherItems.length; i++) {
        const item = motherItems[i]
        const prodId = item.getString('produto')
        let prodRecord = null
        if (prodId) {
          try {
            prodRecord = app.findFirstRecordByData('products', 'id', prodId)
          } catch (_) {}
        }

        const prodTipo = prodRecord ? (prodRecord.getString('tipo') || '').toLowerCase().trim() : ''
        const itemNameLower = (item.getString('nome_item') || '').toLowerCase().trim()
        const hasNcm = Boolean(
          cleanDigits(item.getString('ncm') || (prodRecord ? prodRecord.getString('ncm') : '')),
        )
        const hasServiceCodes = Boolean(
          item.getString('lc116') ||
          item.getString('codigo_municipal') ||
          (prodRecord &&
            (prodRecord.getString('lc116') || prodRecord.getString('codigo_municipal'))),
        )

        let isService = false
        if (prodTipo === 'servico' || prodTipo === 'serviço') {
          isService = true
        } else if (prodTipo === 'produto') {
          isService = false
        } else if (hasServiceCodes && !hasNcm) {
          isService = true
        } else if (hasNcm && !hasServiceCodes) {
          isService = false
        } else if (
          itemNameLower.startsWith('instala') ||
          itemNameLower.startsWith('manuten') ||
          itemNameLower.startsWith('visita') ||
          itemNameLower.startsWith('serviço') ||
          itemNameLower.startsWith('servico') ||
          itemNameLower.startsWith('mão de obra') ||
          itemNameLower.startsWith('mao de obra')
        ) {
          isService = true
        }

        const targetChild = isService ? srvChild : prdChild
        if (!targetChild) continue

        // Checar idempotência: se o item já existe na filha (mesmo nome_item e fatura)
        const safeName = item.getString('nome_item').replace(/"/g, '\\"')
        const existingChildItems = app.findRecordsByFilter(
          'invoice_items',
          `fatura = "${targetChild.id}" && nome_item = "${safeName}"`,
          'created',
          1,
          0,
        )

        if (existingChildItems.length === 0) {
          const newItem = new Record(app.findCollectionByNameOrId('invoice_items'))
          newItem.set('fatura', targetChild.id)
          newItem.set('produto', item.getString('produto'))
          newItem.set('nome_item', item.getString('nome_item'))
          newItem.set('quantidade', item.getFloat('quantidade'))
          newItem.set('preco_unitario', item.getFloat('preco_unitario'))
          newItem.set('subtotal', item.getFloat('subtotal'))
          newItem.set('custo_unitario', item.getFloat('custo_unitario'))
          newItem.set('ncm', item.getString('ncm'))
          newItem.set('cfop', item.getString('cfop'))
          newItem.set('codigo_emissao', item.getString('codigo_emissao'))
          newItem.set('codigo_municipal', item.getString('codigo_municipal'))
          newItem.set('cnae', item.getString('cnae'))
          newItem.set('lc116', item.getString('lc116'))
          newItem.set('lc116_codigo6', item.getString('lc116_codigo6'))
          newItem.set('aliquota_icms', item.getFloat('aliquota_icms'))
          newItem.set('aliquota_ipi', item.getFloat('aliquota_ipi'))
          app.save(newItem)
        }
      }
    }
  } catch (err) {
    console.warn('[migration 1741500088] Falha não bloqueante ao preencher itens das filhas:', err)
  }
})
