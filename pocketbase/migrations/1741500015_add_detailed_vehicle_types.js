migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('vehicles')

    // 1. Atualizar ou adicionar valores no campo 'tipo' da coleção 'vehicles'
    // Tipos solicitados exatamente:
    // Hatch, Sedan, SUV, Pickup Cabine Simples, Pickup Cabine Dupla, Furgão, Mini Furgão, Van, VUC, Caminhão, Moto
    const tipoField = col.fields.getByName('tipo')
    if (tipoField) {
      tipoField.values = [
        'Hatch',
        'Sedan',
        'SUV',
        'Pickup Cabine Simples',
        'Pickup Cabine Dupla',
        'Furgão',
        'Mini Furgão',
        'Van',
        'VUC',
        'Caminhão',
        'Moto',
        // mantemos legados como fallback de leitura se houver
        'Carro',
        'Utilitário',
        'Outro',
      ]
      col.fields.add(tipoField)
    } else {
      col.fields.add(
        new SelectField({
          name: 'tipo',
          values: [
            'Hatch',
            'Sedan',
            'SUV',
            'Pickup Cabine Simples',
            'Pickup Cabine Dupla',
            'Furgão',
            'Mini Furgão',
            'Van',
            'VUC',
            'Caminhão',
            'Moto',
          ],
          maxSelect: 1,
        }),
      )
    }

    app.save(col)

    // 2. Atualizar veículos existentes com base na marca/modelo e nas diretrizes:
    // Renault Sandero -> Hatch
    // Renault Kangoo -> Mini Furgão
    // Outros: mapear sensatamente ou default Hatch / Furgão
    try {
      // Sandero -> Hatch
      app
        .db()
        .newQuery(`
        UPDATE vehicles 
        SET tipo = 'Hatch' 
        WHERE LOWER(marca_modelo) LIKE '%sandero%'
      `)
        .execute()

      // Kangoo -> Mini Furgão
      app
        .db()
        .newQuery(`
        UPDATE vehicles 
        SET tipo = 'Mini Furgão' 
        WHERE LOWER(marca_modelo) LIKE '%kangoo%'
      `)
        .execute()

      // Veículos com tipo legado 'Carro' que não foram Sandero -> Sedan (ou Hatch se hatchback)
      app
        .db()
        .newQuery(`
        UPDATE vehicles 
        SET tipo = 'Hatch' 
        WHERE tipo = 'Carro'
      `)
        .execute()

      // Veículos com tipo legado 'Utilitário' -> Furgão
      app
        .db()
        .newQuery(`
        UPDATE vehicles 
        SET tipo = 'Furgão' 
        WHERE tipo = 'Utilitário'
      `)
        .execute()

      // Qualquer outro que tenha ficado nulo ou 'Outro' -> Hatch
      app
        .db()
        .newQuery(`
        UPDATE vehicles 
        SET tipo = 'Hatch' 
        WHERE tipo IS NULL OR tipo = '' OR tipo = 'Outro'
      `)
        .execute()
    } catch (err) {
      console.log('Aviso ao atualizar tipos de veículos existentes:', err)
    }
  },
  (app) => {
    const col = app.findCollectionByNameOrId('vehicles')
    const tipoField = col.fields.getByName('tipo')
    if (tipoField) {
      tipoField.values = ['Moto', 'Carro', 'Utilitário', 'Van', 'Caminhão', 'Outro']
      col.fields.add(tipoField)
      app.save(col)
    }
  },
)
