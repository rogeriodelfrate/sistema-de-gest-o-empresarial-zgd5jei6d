// pocketbase/migrations/1741500024_revert_ghost_invoices_to_draft.js
// Migração para reverter faturas com número fantasma gerado localmente (ex: NFE-944794)
// para status "Rascunho", limpando numero_provedor/url_provedor e registrando
// histórico auditável em historico_status, permitindo reemissão real ao provedor.

migrate(
  (app) => {
    const invoices = app.findRecordsByFilter('invoices', 'status = "Emitida"', 'created', 200, 0)

    let revertedCount = 0

    for (let i = 0; i < invoices.length; i++) {
      const inv = invoices[i]
      const numProvedor = (inv.getString('numero_provedor') || '').trim()

      // Identificar números fantasmas no formato NFE-XXXXXX gerados por math.random / numSeq local
      // A nota legítima autorizada em 2026-10-10 foi NFE-245840. Mas a fatura REC-002 foi revertida
      // e depois reemitida com o número fantasma NFE-944794 (que não existe na Focus NFe).
      const isGhostRec002 = inv.id === 'o9fnxjliwzk7bak' && numProvedor === 'NFE-944794'
      const isOtherGhost =
        numProvedor === 'NFE-944794' ||
        (inv.getString('provedor') === 'focus_nfe' &&
          /^NFE-\d{6}$/.test(numProvedor) &&
          numProvedor !== 'NFE-245840')

      if (isGhostRec002 || isOtherGhost) {
        let history = []
        try {
          const raw = inv.getString('historico_status')
          if (raw) history = JSON.parse(raw)
        } catch (_) {}
        if (!Array.isArray(history)) history = []

        history.unshift({
          data: new Date().toISOString(),
          usuario: 'sistema',
          usuario_nome: 'Sistema (Correção Fiscal v0.0.188)',
          status_anterior: inv.getString('status') || 'Emitida',
          novo_status: 'Rascunho',
          motivo:
            'correção de emissão fantasma — nota não localizada no provedor (' +
            numProvedor +
            '). Fatura liberada para emissão real via Focus NFe.',
        })

        inv.set('status', 'Rascunho')
        inv.set('numero_provedor', '')
        inv.set('url_provedor', '')
        inv.set('historico_status', JSON.stringify(history.slice(0, 30)))

        app.save(inv)
        revertedCount++
      }
    }

    console.log(
      `[Migration 1741500024] Faturas fantasmas revertidas para Rascunho: ${revertedCount}`,
    )
  },
  (app) => {
    // Rollback não altera dados retroativamente
  },
)
