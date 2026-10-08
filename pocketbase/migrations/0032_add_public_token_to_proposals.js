/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    // 1. Adicionar campo public_token na collection proposals se não existir
    try {
      const colProposals = app.findCollectionByNameOrId('proposals')
      let hasTokenField = false
      try {
        colProposals.fields.getByName('public_token')
        hasTokenField = true
      } catch (_) {
        hasTokenField = false
      }

      if (!hasTokenField) {
        colProposals.fields.add(
          new TextField({
            name: 'public_token',
            required: false,
          }),
        )
        app.save(colProposals)
        console.log('[0032] Campo public_token adicionado à collection proposals.')
      }

      // Adicionar index em public_token se não existir
      try {
        app
          .db()
          .newQuery(
            'CREATE INDEX IF NOT EXISTS idx_proposals_public_token ON proposals (public_token);',
          )
          .execute()
      } catch (idxErr) {
        console.warn('[0032] Erro ao criar índice public_token:', idxErr)
      }

      // Backfill de tokens aleatórios únicos para propostas existentes via query direta ou findRecordsByFilter sem campo antes de recarregar
      const allProposals = app.findRecordsByFilter('proposals', '', '', 1000, 0)
      for (let i = 0; i < allProposals.length; i++) {
        const prop = allProposals[i]
        const currentToken = prop.getString('public_token')
        if (!currentToken) {
          const randomToken = $security.randomString(32)
          prop.set('public_token', randomToken)
          app.save(prop)
        }
      }
      console.log(
        `[0032] Backfill de public_token verificado para ${allProposals.length} propostas.`,
      )
    } catch (err) {
      console.error('[0032] Erro na migration de public_token:', err)
      throw err
    }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('proposals')
      col.fields.removeByName('public_token')
      app.save(col)
    } catch (_) {}
  },
)
