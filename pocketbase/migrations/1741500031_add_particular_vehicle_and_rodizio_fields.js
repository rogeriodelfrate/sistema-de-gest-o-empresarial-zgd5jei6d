migrate(
  (app) => {
    const vehiclesCol = app.findCollectionByNameOrId('vehicles')

    // Adicionar campo categoria_propriedade ("Proprio", "Particular", "Alugado", "Leasing")
    if (!vehiclesCol.fields.getByName('categoria_propriedade')) {
      vehiclesCol.fields.add(
        new SelectField({
          name: 'categoria_propriedade',
          values: ['Proprio', 'Particular', 'Alugado', 'Leasing'],
          maxSelect: 1,
          required: false,
        }),
      )
    }

    // Adicionar campo funcionario_vinculado (relação com employees para saber de quem é o carro particular ou a quem está atribuído)
    if (!vehiclesCol.fields.getByName('funcionario_vinculado')) {
      const employeesCol = app.findCollectionByNameOrId('employees')
      vehiclesCol.fields.add(
        new RelationField({
          name: 'funcionario_vinculado',
          collectionId: employeesCol.id,
          maxSelect: 1,
          cascadeDelete: false,
          required: false,
        }),
      )
    }

    app.save(vehiclesCol)

    // Também verificar vehicle_usage_logs para campos de ciência de rodízio e km manual por divergência de local
    const logsCol = app.findCollectionByNameOrId('vehicle_usage_logs')

    if (!logsCol.fields.getByName('dentro_rodizio')) {
      logsCol.fields.add(
        new BoolField({
          name: 'dentro_rodizio',
          required: false,
        }),
      )
    }

    if (!logsCol.fields.getByName('ciencia_rodizio')) {
      logsCol.fields.add(
        new BoolField({
          name: 'ciencia_rodizio',
          required: false,
        }),
      )
    }

    if (!logsCol.fields.getByName('km_manual_motivo')) {
      logsCol.fields.add(
        new TextField({
          name: 'km_manual_motivo',
          required: false,
        }),
      )
    }

    app.save(logsCol)
  },
  (app) => {
    const vehiclesCol = app.findCollectionByNameOrId('vehicles')
    const catField = vehiclesCol.fields.getByName('categoria_propriedade')
    if (catField) vehiclesCol.fields.removeById(catField.id)
    const funcField = vehiclesCol.fields.getByName('funcionario_vinculado')
    if (funcField) vehiclesCol.fields.removeById(funcField.id)
    app.save(vehiclesCol)

    const logsCol = app.findCollectionByNameOrId('vehicle_usage_logs')
    const dRod = logsCol.fields.getByName('dentro_rodizio')
    if (dRod) logsCol.fields.removeById(dRod.id)
    const cRod = logsCol.fields.getByName('ciencia_rodizio')
    if (cRod) logsCol.fields.removeById(cRod.id)
    const kmMot = logsCol.fields.getByName('km_manual_motivo')
    if (kmMot) logsCol.fields.removeById(kmMot.id)
    app.save(logsCol)
  },
)
