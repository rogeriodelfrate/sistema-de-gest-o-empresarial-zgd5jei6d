/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    const soCol = app.findCollectionByNameOrId('service_orders')

    // 1. Campo de arquivo da foto real da OS (máx 15MB, imagens jpeg/png/webp)
    if (!soCol.fields.getByName('foto_arquivo')) {
      soCol.fields.add(
        new FileField({
          name: 'foto_arquivo',
          maxSelect: 1,
          maxSize: 15728640,
          mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
        }),
      )
    }

    // 2. Campo de arquivo da assinatura do técnico desenhada na tela
    if (!soCol.fields.getByName('assinatura_tecnico_arquivo')) {
      soCol.fields.add(
        new FileField({
          name: 'assinatura_tecnico_arquivo',
          maxSelect: 1,
          maxSize: 5242880,
          mimeTypes: ['image/png', 'image/jpeg', 'image/webp'],
        }),
      )
    }

    // 3. Campo de arquivo da assinatura do cliente desenhada na tela
    if (!soCol.fields.getByName('assinatura_cliente_arquivo')) {
      soCol.fields.add(
        new FileField({
          name: 'assinatura_cliente_arquivo',
          maxSelect: 1,
          maxSize: 5242880,
          mimeTypes: ['image/png', 'image/jpeg', 'image/webp'],
        }),
      )
    }

    app.save(soCol)
  },
  (app) => {
    try {
      const soCol = app.findCollectionByNameOrId('service_orders')
      const fieldsToRemove = [
        'foto_arquivo',
        'assinatura_tecnico_arquivo',
        'assinatura_cliente_arquivo',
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
