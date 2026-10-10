/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('proposals')
      let hasField = false
      try {
        col.fields.getByName('public_token')
        hasField = true
      } catch (_) {
        hasField = false
      }

      if (!hasField) {
        col.fields.add(
          new TextField({
            name: 'public_token',
            required: false,
          }),
        )
        app.save(col)
      }

      // Preencher public_token único para todas as propostas com campo vazio ou nulo
      const records = app.findRecordsByFilter('proposals', '', '', 1000, 0)
      let count = 0
      for (let i = 0; i < records.length; i++) {
        const p = records[i]
        const currentToken = p.getString('public_token')
        if (!currentToken || currentToken.trim() === '') {
          const generated = $security.randomString(32)
          p.set('public_token', generated)
          app.save(p)
          count++
        }
      }
      console.log(
        `[1741480532] Backfill de public_token concluído: ${count} propostas atualizadas.`,
      )
    } catch (err) {
      console.error('[1741480532] Erro na migration de public_token backfill:', err)
      throw err
    }
  },
  (app) => {
    // Reversão não limpa tokens para preservar links compartilhados
  },
)
