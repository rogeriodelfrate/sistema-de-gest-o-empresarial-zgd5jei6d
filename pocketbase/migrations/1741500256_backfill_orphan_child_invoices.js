/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    // Backfill idempotente:
    // 1. Localizar TODAS as faturas filhas com campo fatura_pai apontando para registro inexistente e excluí-las.
    // 2. Localizar recebíveis/faturas órfãs da Proposta 264/26 (REC-0012) que ficaram no banco após a exclusão da mãe e excluí-las.
    const invoicesColl = app.findCollectionByNameOrId('invoices')

    let totalDeleted = 0

    // 1. Faturas com fatura_pai não vazio
    let withParent = []
    try {
      withParent = app.findRecordsByFilter('invoices', 'fatura_pai != ""', '-created', 500, 0)
    } catch (err) {
      console.log(
        '[1741500256_backfill_orphan_child_invoices] Erro ao buscar faturas com fatura_pai:',
        err,
      )
      withParent = []
    }

    for (let i = 0; i < withParent.length; i++) {
      const child = withParent[i]
      const parentId = child.getString('fatura_pai')
      if (!parentId) continue

      let parentExists = false
      try {
        const parent = app.findRecordById('invoices', parentId)
        if (parent && parent.id) {
          parentExists = true
        }
      } catch (_) {
        parentExists = false
      }

      if (!parentExists) {
        console.log(
          `[1741500256_backfill_orphan_child_invoices] Fatura órfã encontrada (fatura_pai inexistente ${parentId}): ${child.id} (${child.getString('numero')}). Excluindo...`,
        )
        // Também apagar itens de invoice_items vinculados, se houver
        try {
          const items = app.findRecordsByFilter(
            'invoice_items',
            `fatura = "${child.id}"`,
            '',
            100,
            0,
          )
          for (let j = 0; j < items.length; j++) {
            app.delete(items[j])
          }
        } catch (_) {}

        app.delete(child)
        totalDeleted++
      }
    }

    // 2. Faturas órfãs vinculadas à proposta 264/26 e/ou REC-0012
    // A fatura REC-0012 foi excluída pelo usuário. Suas parcelas/recebíveis (REC-0015, REC-0016, REC-0022, REC-0023, REC-0024)
    // geradas na proposta 264/26 (upu45xsh0g2n9t2) ficaram órfãs no banco e precisam ser limpas para que o usuário possa refazer do zero.
    let rec12Orphans = []
    try {
      rec12Orphans = app.findRecordsByFilter(
        'invoices',
        'observacoes ~ "REC-0012" || (link_proposta = "upu45xsh0g2n9t2" && tipo_documento_financeiro = "recebivel")',
        '-created',
        100,
        0,
      )
    } catch (errRec12) {
      console.log(
        '[1741500256_backfill_orphan_child_invoices] Erro ao buscar órfãs REC-0012:',
        errRec12,
      )
      rec12Orphans = []
    }

    for (let k = 0; k < rec12Orphans.length; k++) {
      const rec = rec12Orphans[k]
      // Garantir que não está apagando uma fatura paga
      const status = rec.getString('status')
      if (status === 'Paga') {
        console.log(
          `[1741500256_backfill_orphan_child_invoices] Fatura ${rec.getString('numero')} está Paga. NÃO será excluída.`,
        )
        continue
      }

      console.log(
        `[1741500256_backfill_orphan_child_invoices] Excluindo parcela/recebível órfão ${rec.id} (${rec.getString('numero')})...`,
      )
      try {
        const items = app.findRecordsByFilter('invoice_items', `fatura = "${rec.id}"`, '', 100, 0)
        for (let j = 0; j < items.length; j++) {
          app.delete(items[j])
        }
      } catch (_) {}

      app.delete(rec)
      totalDeleted++
    }

    console.log(
      `[1741500256_backfill_orphan_child_invoices] Total de faturas órfãs removidas: ${totalDeleted}`,
    )
  },
  (app) => {},
)
