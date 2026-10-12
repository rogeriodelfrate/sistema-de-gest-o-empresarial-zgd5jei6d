migrate(
  (app) => {
    // 1. Atualizar customers com latitude e longitude
    try {
      const customers = app.findCollectionByNameOrId('customers')
      if (!customers.fields.getByName('latitude')) {
        customers.fields.add(new NumberField({ name: 'latitude', required: false }))
      }
      if (!customers.fields.getByName('longitude')) {
        customers.fields.add(new NumberField({ name: 'longitude', required: false }))
      }
      app.save(customers)
    } catch (e) {
      console.log('Erro ao atualizar customers:', e)
    }

    // 2. Atualizar suppliers com campos de endereço complementares e latitude/longitude
    try {
      const suppliers = app.findCollectionByNameOrId('suppliers')
      if (!suppliers.fields.getByName('complemento')) {
        suppliers.fields.add(new TextField({ name: 'complemento', required: false }))
      }
      if (!suppliers.fields.getByName('latitude')) {
        suppliers.fields.add(new NumberField({ name: 'latitude', required: false }))
      }
      if (!suppliers.fields.getByName('longitude')) {
        suppliers.fields.add(new NumberField({ name: 'longitude', required: false }))
      }
      app.save(suppliers)
    } catch (e) {
      console.log('Erro ao atualizar suppliers:', e)
    }

    // 3. Atualizar employees com latitude e longitude da residência
    try {
      const employees = app.findCollectionByNameOrId('employees')
      if (!employees.fields.getByName('latitude')) {
        employees.fields.add(new NumberField({ name: 'latitude', required: false }))
      }
      if (!employees.fields.getByName('longitude')) {
        employees.fields.add(new NumberField({ name: 'longitude', required: false }))
      }
      app.save(employees)
    } catch (e) {
      console.log('Erro ao atualizar employees:', e)
    }

    // 4. Atualizar company_settings com latitude e longitude da sede
    try {
      const companySettings = app.findCollectionByNameOrId('company_settings')
      if (!companySettings.fields.getByName('latitude')) {
        companySettings.fields.add(new NumberField({ name: 'latitude', required: false }))
      }
      if (!companySettings.fields.getByName('longitude')) {
        companySettings.fields.add(new NumberField({ name: 'longitude', required: false }))
      }
      app.save(companySettings)
    } catch (e) {
      console.log('Erro ao atualizar company_settings:', e)
    }
  },
  (app) => {
    // Reverter campos se necessário
    try {
      const customers = app.findCollectionByNameOrId('customers')
      customers.fields.removeByName('latitude')
      customers.fields.removeByName('longitude')
      app.save(customers)
    } catch (_) {}

    try {
      const suppliers = app.findCollectionByNameOrId('suppliers')
      suppliers.fields.removeByName('complemento')
      suppliers.fields.removeByName('latitude')
      suppliers.fields.removeByName('longitude')
      app.save(suppliers)
    } catch (_) {}

    try {
      const employees = app.findCollectionByNameOrId('employees')
      employees.fields.removeByName('latitude')
      employees.fields.removeByName('longitude')
      app.save(employees)
    } catch (_) {}

    try {
      const companySettings = app.findCollectionByNameOrId('company_settings')
      companySettings.fields.removeByName('latitude')
      companySettings.fields.removeByName('longitude')
      app.save(companySettings)
    } catch (_) {}
  },
)
