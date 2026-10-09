migrate(
  (app) => {
    const employees = app.findCollectionByNameOrId('employees')

    if (!employees.fields.getByName('data_desligamento')) {
      employees.fields.add(
        new DateField({
          name: 'data_desligamento',
          required: false,
        }),
      )
    }

    if (!employees.fields.getByName('historico_cargos')) {
      employees.fields.add(
        new JSONField({
          name: 'historico_cargos',
          required: false,
          maxSize: 2000000,
        }),
      )
    }

    if (!employees.fields.getByName('sancoes')) {
      employees.fields.add(
        new JSONField({
          name: 'sancoes',
          required: false,
          maxSize: 2000000,
        }),
      )
    }

    if (!employees.fields.getByName('historico_ferias')) {
      employees.fields.add(
        new JSONField({
          name: 'historico_ferias',
          required: false,
          maxSize: 2000000,
        }),
      )
    }

    if (!employees.fields.getByName('beneficios')) {
      employees.fields.add(
        new JSONField({
          name: 'beneficios',
          required: false,
          maxSize: 2000000,
        }),
      )
    }

    app.save(employees)
  },
  (app) => {
    const employees = app.findCollectionByNameOrId('employees')
    employees.fields.removeByName('data_desligamento')
    employees.fields.removeByName('historico_cargos')
    employees.fields.removeByName('sancoes')
    employees.fields.removeByName('historico_ferias')
    employees.fields.removeByName('beneficios')
    app.save(employees)
  },
)
