/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    // 1. Garantir que o funcionário Rafael esteja com tipo_contrato = 'Contratado'
    try {
      const employeesCol = app.findCollectionByNameOrId('employees')
      const rafaelRecords = app.findRecordsByFilter(
        'employees',
        'nome ~ "Rafael" || user = "rh71fx2dplhjqur"',
        '',
        5,
        0,
      )
      rafaelRecords.forEach((emp) => {
        emp.set('tipo_contrato', 'Contratado')
        app.save(emp)
      })
    } catch (err) {
      console.log('Aviso ao sincronizar Rafael como Contratado:', err)
    }

    // 2. Adicionar campos de fotos ao vivo com GPS e assinaturas digitais na collection service_orders
    const soCol = app.findCollectionByNameOrId('service_orders')

    // foto_gps_latitude (number)
    if (!soCol.fields.getByName('foto_gps_latitude')) {
      soCol.fields.add(
        new NumberField({
          name: 'foto_gps_latitude',
        }),
      )
    }

    // foto_gps_longitude (number)
    if (!soCol.fields.getByName('foto_gps_longitude')) {
      soCol.fields.add(
        new NumberField({
          name: 'foto_gps_longitude',
        }),
      )
    }

    // foto_gps_precisao (number)
    if (!soCol.fields.getByName('foto_gps_precisao')) {
      soCol.fields.add(
        new NumberField({
          name: 'foto_gps_precisao',
        }),
      )
    }

    // foto_gps_texto (text)
    if (!soCol.fields.getByName('foto_gps_texto')) {
      soCol.fields.add(
        new TextField({
          name: 'foto_gps_texto',
        }),
      )
    }

    // foto_timestamp (text)
    if (!soCol.fields.getByName('foto_timestamp')) {
      soCol.fields.add(
        new TextField({
          name: 'foto_timestamp',
        }),
      )
    }

    // assinatura_tecnico (text / dataURL)
    if (!soCol.fields.getByName('assinatura_tecnico')) {
      soCol.fields.add(
        new TextField({
          name: 'assinatura_tecnico',
        }),
      )
    }

    // assinatura_tecnico_data (text)
    if (!soCol.fields.getByName('assinatura_tecnico_data')) {
      soCol.fields.add(
        new TextField({
          name: 'assinatura_tecnico_data',
        }),
      )
    }

    // assinatura_cliente (text / dataURL)
    if (!soCol.fields.getByName('assinatura_cliente')) {
      soCol.fields.add(
        new TextField({
          name: 'assinatura_cliente',
        }),
      )
    }

    // assinatura_cliente_nome (text)
    if (!soCol.fields.getByName('assinatura_cliente_nome')) {
      soCol.fields.add(
        new TextField({
          name: 'assinatura_cliente_nome',
        }),
      )
    }

    // assinatura_cliente_data (text)
    if (!soCol.fields.getByName('assinatura_cliente_data')) {
      soCol.fields.add(
        new TextField({
          name: 'assinatura_cliente_data',
        }),
      )
    }

    app.save(soCol)
  },
  (app) => {
    try {
      const soCol = app.findCollectionByNameOrId('service_orders')
      const fieldsToRemove = [
        'foto_gps_latitude',
        'foto_gps_longitude',
        'foto_gps_precisao',
        'foto_gps_texto',
        'foto_timestamp',
        'assinatura_tecnico',
        'assinatura_tecnico_data',
        'assinatura_cliente',
        'assinatura_cliente_nome',
        'assinatura_cliente_data',
      ]
      fieldsToRemove.forEach((f) => {
        if (soCol.fields.getByName(f)) {
          soCol.fields.removeByName(f)
        }
      })
      app.save(soCol)
    } catch (_) {}
  },
)
