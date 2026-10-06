migrate(
  (app) => {
    // 1. Em proposals: adicionar versao, historico_versoes e proposta_pai
    const colProposals = app.findCollectionByNameOrId('proposals')
    if (!colProposals.fields.getByName('versao')) {
      colProposals.fields.add(new TextField({ name: 'versao' }))
    }
    if (!colProposals.fields.getByName('historico_versoes')) {
      colProposals.fields.add(new JSONField({ name: 'historico_versoes' }))
    }
    if (!colProposals.fields.getByName('proposta_pai')) {
      colProposals.fields.add(
        new RelationField({
          name: 'proposta_pai',
          collectionId: colProposals.id,
          maxSelect: 1,
        }),
      )
    }
    app.save(colProposals)

    // 2. Em quotes: adicionar versao e historico_versoes para consistência de dados
    const colQuotes = app.findCollectionByNameOrId('quotes')
    if (!colQuotes.fields.getByName('versao')) {
      colQuotes.fields.add(new TextField({ name: 'versao' }))
    }
    if (!colQuotes.fields.getByName('historico_versoes')) {
      colQuotes.fields.add(new JSONField({ name: 'historico_versoes' }))
    }
    app.save(colQuotes)

    // 3. Atualizar propostas existentes que estão sem versão para '1.0'
    try {
      app
        .db()
        .newQuery("UPDATE proposals SET versao = '1.0' WHERE versao IS NULL OR versao = ''")
        .execute()
      app
        .db()
        .newQuery("UPDATE quotes SET versao = '1.0' WHERE versao IS NULL OR versao = ''")
        .execute()
    } catch (e) {
      console.log('Erro ao atualizar versoes iniciais:', e)
    }
  },
  (app) => {
    try {
      const colProposals = app.findCollectionByNameOrId('proposals')
      if (colProposals.fields.getByName('proposta_pai')) {
        colProposals.fields.removeByName('proposta_pai')
      }
      if (colProposals.fields.getByName('historico_versoes')) {
        colProposals.fields.removeByName('historico_versoes')
      }
      if (colProposals.fields.getByName('versao')) {
        colProposals.fields.removeByName('versao')
      }
      app.save(colProposals)
    } catch (_) {}

    try {
      const colQuotes = app.findCollectionByNameOrId('quotes')
      if (colQuotes.fields.getByName('historico_versoes')) {
        colQuotes.fields.removeByName('historico_versoes')
      }
      if (colQuotes.fields.getByName('versao')) {
        colQuotes.fields.removeByName('versao')
      }
      app.save(colQuotes)
    } catch (_) {}
  },
)
