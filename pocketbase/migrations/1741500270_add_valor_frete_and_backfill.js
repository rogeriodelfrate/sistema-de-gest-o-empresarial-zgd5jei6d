/**
 * Migração 1741500270: Adiciona campo valor_frete na coleção invoices e
 * executa backfill idempotente para converter itens de frete em campo de frete.
 *
 * REGRA PERMANENTE: Frete é SEMPRE campo de frete da fatura/NF-e (incide ICMS),
 * NUNCA item com NCM/CFOP.
 */

migrate(
  (app) => {
    // 1. Garantir campo valor_frete na coleção invoices
    const invoicesCol = app.findCollectionByNameOrId('invoices')
    let fieldExists = false
    try {
      const f = invoicesCol.fields.getByName('valor_frete')
      if (f) fieldExists = true
    } catch (_) {
      fieldExists = false
    }

    if (!fieldExists) {
      invoicesCol.fields.add(
        new NumberField({
          name: 'valor_frete',
          required: false,
        }),
      )
      app.save(invoicesCol)
      console.log('[MIGRATION 1741500270] Campo valor_frete adicionado à coleção invoices.')
    }

    // 2. Backfill estrutural idempotente:
    // Localizar itens de frete existentes em faturas (rascunho / pendentes / não autorizadas)
    // Converte o valor do item para o campo valor_frete da fatura e remove o item.
    // NUNCA exclui faturas. Se a nota já foi autorizada, não altera (apenas registra aviso).
    const invItemsCol = app.findCollectionByNameOrId('invoice_items')
    const allItems = app.findRecordsByFilter('invoice_items', '1=1', 'created', 1000, 0)

    function isFreteItem(it) {
      if (!it) return false
      const nome = String(it.getString('nome_item') || '')
        .toLowerCase()
        .trim()
      const cfop = String(it.getString('cfop') || '').replace(/\D/g, '')
      return (
        nome.indexOf('frete') >= 0 ||
        nome.indexOf('despacho') >= 0 ||
        cfop === '5353' ||
        cfop === '6353'
      )
    }

    let freteItensConvertidos = 0
    const faturasAfetadas = new Set()

    for (let i = 0; i < allItems.length; i++) {
      const it = allItems[i]
      if (!isFreteItem(it)) continue

      const faturaId = it.getString('fatura')
      if (!faturaId) continue

      let invoice = null
      try {
        invoice = app.findRecordById('invoices', faturaId)
      } catch (_) {
        continue
      }

      if (!invoice) continue

      const statusFatura = invoice.getString('status')
      const statusProvedor = invoice.getString('status_provedor')

      // Se a nota já estiver autorizada, não alterar estruturalmente para não divergir da SEFAZ
      if (statusFatura === 'Autorizada' || statusProvedor === 'autorizado') {
        console.log(
          `[MIGRATION 1741500270] Fatura ${invoice.getString('numero')} (${invoice.id}) já autorizada com item de frete histórico — mantida intacta.`,
        )
        continue
      }

      // Adiciona o valor do item ao valor_frete da fatura
      const itemSubtotal =
        it.getFloat('subtotal') || it.getFloat('quantidade') * it.getFloat('preco_unitario') || 0
      const freteAtual = invoice.getFloat('valor_frete') || 0
      const novoFrete = Math.round((freteAtual + itemSubtotal) * 100) / 100

      invoice.set('valor_frete', novoFrete)
      app.save(invoice)

      // Exclui apenas o ITEM de frete (transformado em campo), nunca a fatura
      try {
        app.delete(it)
        freteItensConvertidos++
        faturasAfetadas.add(faturaId)
        console.log(
          `[MIGRATION 1741500270] Item de frete "${it.getString('nome_item')}" (R$ ${itemSubtotal}) removido e migrado para valor_frete da fatura ${invoice.getString('numero')}.`,
        )
      } catch (errDel) {
        console.warn(`[MIGRATION 1741500270] Erro ao remover item de frete ${it.id}:`, errDel)
      }
    }

    console.log(
      `[MIGRATION 1741500270] Concluído: ${freteItensConvertidos} item(ns) de frete convertidos para campo valor_frete em ${faturasAfetadas.size} fatura(s).`,
    )
  },
  (app) => {
    // Reversão segura
  },
)
