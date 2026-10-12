migrate(
  (app) => {
    // 1. Adicionar campo 'notification_emails' em email_settings para destinatários de alertas do sistema
    try {
      const emailSettingsCol = app.findCollectionByNameOrId('email_settings')
      if (!emailSettingsCol.fields.getByName('notification_emails')) {
        emailSettingsCol.fields.add(
          new TextField({
            name: 'notification_emails',
            required: false,
          }),
        )
        app.save(emailSettingsCol)
      }
    } catch (e) {
      console.warn('Erro ao atualizar email_settings:', e)
    }

    // 2. Adicionar campo 'ultimo_aviso_cnh_em' na coleção employees
    try {
      const employeesCol = app.findCollectionByNameOrId('employees')
      if (!employeesCol.fields.getByName('ultimo_aviso_cnh_em')) {
        employeesCol.fields.add(
          new TextField({
            name: 'ultimo_aviso_cnh_em',
            required: false,
          }),
        )
        app.save(employeesCol)
      }
    } catch (e) {
      console.warn('Erro ao atualizar employees:', e)
    }

    // 3. Adicionar campo 'ultimo_aviso_apolice_em' na coleção vehicles
    try {
      const vehiclesCol = app.findCollectionByNameOrId('vehicles')
      if (!vehiclesCol.fields.getByName('ultimo_aviso_apolice_em')) {
        vehiclesCol.fields.add(
          new TextField({
            name: 'ultimo_aviso_apolice_em',
            required: false,
          }),
        )
        app.save(vehiclesCol)
      }
    } catch (e) {
      console.warn('Erro ao atualizar vehicles:', e)
    }

    // 4. Adicionar campo 'historico_envios_email' na coleção proposals
    try {
      const proposalsCol = app.findCollectionByNameOrId('proposals')
      if (!proposalsCol.fields.getByName('historico_envios_email')) {
        proposalsCol.fields.add(
          new JSONField({
            name: 'historico_envios_email',
            required: false,
          }),
        )
        app.save(proposalsCol)
      }
    } catch (e) {
      console.warn('Erro ao atualizar proposals:', e)
    }
  },
  (app) => {
    // Reverter campos caso necessário
    try {
      const emailSettingsCol = app.findCollectionByNameOrId('email_settings')
      if (emailSettingsCol.fields.getByName('notification_emails')) {
        emailSettingsCol.fields.removeByName('notification_emails')
        app.save(emailSettingsCol)
      }
    } catch (_) {}

    try {
      const employeesCol = app.findCollectionByNameOrId('employees')
      if (employeesCol.fields.getByName('ultimo_aviso_cnh_em')) {
        employeesCol.fields.removeByName('ultimo_aviso_cnh_em')
        app.save(employeesCol)
      }
    } catch (_) {}

    try {
      const vehiclesCol = app.findCollectionByNameOrId('vehicles')
      if (vehiclesCol.fields.getByName('ultimo_aviso_apolice_em')) {
        vehiclesCol.fields.removeByName('ultimo_aviso_apolice_em')
        app.save(vehiclesCol)
      }
    } catch (_) {}

    try {
      const proposalsCol = app.findCollectionByNameOrId('proposals')
      if (proposalsCol.fields.getByName('historico_envios_email')) {
        proposalsCol.fields.removeByName('historico_envios_email')
        app.save(proposalsCol)
      }
    } catch (_) {}
  },
)
