// pocketbase/migrations/1741500260_cleanup_rec020_orphan_draft_children.js
//
// LIMPEZA ESTRITA E AUTORIZADA DOS FILHOS ÓRFÃOS REC-020-PRD E REC-020-SRV.
//
// Autorização explícita do usuário:
// Excluir SOMENTE os registros:
//   - 1wxov5fuo5rgzq0 (REC-020-PRD, R$ 57.898,93)
//   - 3reo1ip98lmqdlh (REC-020-SRV, R$ 7.220,00)
// Filhos Rascunho da fatura mãe 36c6v7hte83ubwl (REC-020) criados antes da autorização.
//
// REGRAS ESTRITAS DE BLINDAGEM:
// 1. NÃO tocar na fatura mãe (36c6v7hte83ubwl / REC-020).
// 2. NÃO tocar na REC-022 nem em qualquer outra fatura.
// 3. Checar estritamente se o status é 'Rascunho' e se a fatura_pai é 36c6v7hte83ubwl antes de excluir.
// 4. Idempotente: se já foram excluídos, é no-op seguro.
migrate(
  (app) => {
    const TARGET_IDS = ['1wxov5fuo5rgzq0', '3reo1ip98lmqdlh']
    const MOTHER_ID = '36c6v7hte83ubwl'
    let deletedCount = 0

    for (let i = 0; i < TARGET_IDS.length; i++) {
      const targetId = TARGET_IDS[i]
      let rec = null
      try {
        rec = app.findRecordById('invoices', targetId)
      } catch (_) {
        rec = null
      }

      if (!rec) {
        console.log(
          `[migration-1741500260] Registro ${targetId} não encontrado ou já excluído (no-op).`,
        )
        continue
      }

      const st = rec.getString('status') || ''
      const faturaPai = rec.getString('fatura_pai') || ''
      const num = rec.getString('numero') || ''

      // Verificação defensiva estrita
      if (st !== 'Rascunho') {
        console.warn(
          `[migration-1741500260] Registro ${targetId} (${num}) NÃO está em Rascunho (${st}). Exclusão abortada para este registro por segurança.`,
        )
        continue
      }
      if (faturaPai !== MOTHER_ID) {
        console.warn(
          `[migration-1741500260] Registro ${targetId} (${num}) não tem fatura_pai = ${MOTHER_ID}. Exclusão abortada por segurança.`,
        )
        continue
      }

      // Excluir primeiro eventuais itens da fatura filha (invoice_items)
      try {
        const items = app.findRecordsByFilter('invoice_items', `fatura = '${targetId}'`, '', 0, 0)
        for (let j = 0; j < items.length; j++) {
          app.delete(items[j])
        }
      } catch (errItems) {
        console.warn(
          `[migration-1741500260] Erro ao buscar/deletar itens da fatura ${targetId}:`,
          errItems,
        )
      }

      // Desvincular fatura_pai para não disparar hooks de cascata indesejados antes do delete
      try {
        rec.set('fatura_pai', '')
        app.save(rec)
      } catch (_) {}

      app.delete(rec)
      deletedCount++
      console.log(
        `[migration-1741500260] Registro órfão ${targetId} (${num}) excluído com sucesso.`,
      )
    }

    console.log(
      `[migration-1741500260] Concluído. Total de registros órfãos excluídos: ${deletedCount}`,
    )
  },
  (app) => {
    // Down: registros órfãos excluídos deliberadamente, no-op seguro.
  },
)
