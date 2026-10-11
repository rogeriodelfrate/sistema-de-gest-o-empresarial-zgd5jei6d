/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    // 1. Atualizar campo tipo_contrato da collection employees para incluir 'Contratado'
    const employeesCol = app.findCollectionByNameOrId('employees')
    const tipoContratoField = employeesCol.fields.getByName('tipo_contrato')
    if (tipoContratoField) {
      // Manter valores existentes e acrescentar 'Contratado'
      // Valores anteriores: CLT | PJ | Estágio | Terceirizado
      tipoContratoField.values = ['CLT', 'PJ', 'Estágio', 'Terceirizado', 'Contratado']
      tipoContratoField.maxSelect = 1
      employeesCol.fields.add(tipoContratoField)
      app.save(employeesCol)
    }

    // 2. Adicionar campo custo_atendimento (number) na collection service_orders
    const soCol = app.findCollectionByNameOrId('service_orders')
    if (!soCol.fields.getByName('custo_atendimento')) {
      soCol.fields.add(
        new NumberField({
          name: 'custo_atendimento',
          min: 0,
        }),
      )
      app.save(soCol)
    }
  },
  (app) => {
    try {
      const soCol = app.findCollectionByNameOrId('service_orders')
      const field = soCol.fields.getByName('custo_atendimento')
      if (field) {
        soCol.fields.removeByName('custo_atendimento')
        app.save(soCol)
      }
    } catch (_) {}

    try {
      const employeesCol = app.findCollectionByNameOrId('employees')
      const tipoContratoField = employeesCol.fields.getByName('tipo_contrato')
      if (tipoContratoField) {
        tipoContratoField.values = ['CLT', 'PJ', 'Estágio', 'Terceirizado']
        employeesCol.fields.add(tipoContratoField)
        app.save(employeesCol)
      }
    } catch (_) {}
  },
)
