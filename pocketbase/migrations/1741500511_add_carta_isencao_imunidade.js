/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    // IMUNIDADE (v0.0.595): clientes órgão público com carta de isenção/imunidade
    // (CF88 art. 150, VI, a) — novo valor de regime_tributario_tomador + campo
    // de texto com o número/referência da carta. Nenhum dado é alterado.
    try {
      const col = app.findCollectionByNameOrId('customers')
      if (col) {
        let changed = false
        const regimeField = col.fields.getByName('regime_tributario_tomador')
        if (regimeField) {
          const currentValues = Array.isArray(regimeField.values) ? regimeField.values.slice() : []
          if (!currentValues.includes('orgao_publico_com_carta_isencao')) {
            currentValues.push('orgao_publico_com_carta_isencao')
            regimeField.values = currentValues
            changed = true
          }
        }
        if (!col.fields.getByName('carta_isencao_numero')) {
          const cartaField = new TextField({ name: 'carta_isencao_numero' })
          col.fields.add(cartaField)
          changed = true
        }
        if (changed) {
          app.save(col)
          console.log(
            '[migration 1741500511] customers: regime orgao_publico_com_carta_isencao + campo carta_isencao_numero adicionados.',
          )
        }
      }
    } catch (err) {
      console.warn('[migration 1741500511] Erro ao atualizar schema de customers:', err)
    }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('customers')
      if (col) {
        const f = col.fields.getByName('carta_isencao_numero')
        if (f) col.fields.removeByName('carta_isencao_numero')
        const regimeField = col.fields.getByName('regime_tributario_tomador')
        if (regimeField) {
          regimeField.values = (regimeField.values || []).filter(
            (v) => v !== 'orgao_publico_com_carta_isencao',
          )
        }
        app.save(col)
      }
    } catch (_) {}
  },
)
