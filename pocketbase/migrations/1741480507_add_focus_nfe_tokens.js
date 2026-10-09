migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('fiscal_settings')

    // Adicionar token_homologacao_focus
    if (!col.fields.getByName('token_homologacao_focus')) {
      col.fields.add(
        new TextField({
          name: 'token_homologacao_focus',
          required: false,
        }),
      )
    }

    // Adicionar token_producao_focus
    if (!col.fields.getByName('token_producao_focus')) {
      col.fields.add(
        new TextField({
          name: 'token_producao_focus',
          required: false,
        }),
      )
    }

    app.save(col)

    // Migrar dados existentes se houver (se client_id_focus tinha valor, mover para token_producao_focus)
    try {
      app
        .db()
        .newQuery(`
      UPDATE fiscal_settings 
      SET token_producao_focus = client_id_focus 
      WHERE (token_producao_focus IS NULL OR token_producao_focus = '') 
        AND client_id_focus IS NOT NULL 
        AND client_id_focus != ''
    `)
        .execute()
    } catch (e) {
      console.log('Aviso ao migrar client_id_focus para token_producao_focus:', e)
    }
  },
  (app) => {
    const col = app.findCollectionByNameOrId('fiscal_settings')
    if (col.fields.getByName('token_homologacao_focus')) {
      col.fields.removeByName('token_homologacao_focus')
    }
    if (col.fields.getByName('token_producao_focus')) {
      col.fields.removeByName('token_producao_focus')
    }
    app.save(col)
  },
)
