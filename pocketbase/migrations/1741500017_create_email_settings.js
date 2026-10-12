migrate(
  (app) => {
    // 1. Criar coleção email_settings (singleton)
    const emailSettings = new Collection({
      name: 'email_settings',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        { name: 'singleton_key', type: 'text', required: true },
        { name: 'host', type: 'text', required: false },
        { name: 'port', type: 'number', required: false },
        { name: 'username', type: 'text', required: false },
        { name: 'password', type: 'text', required: false },
        { name: 'sender_name', type: 'text', required: false },
        { name: 'sender_email', type: 'text', required: false },
        {
          name: 'security',
          type: 'select',
          values: ['TLS', 'SSL', 'NONE'],
          maxSelect: 1,
          required: false,
        },
        { name: 'active', type: 'bool', required: false },
        { name: 'last_test_at', type: 'text', required: false },
        { name: 'last_test_status', type: 'text', required: false },
        { name: 'last_test_message', type: 'text', required: false },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_email_settings_singleton ON email_settings (singleton_key)',
      ],
    })
    app.save(emailSettings)

    // 2. Criar registro inicial padrão se não existir
    try {
      app.findFirstRecordByData('email_settings', 'singleton_key', 'only')
    } catch (_) {
      const col = app.findCollectionByNameOrId('email_settings')
      const rec = new Record(col)
      rec.set('singleton_key', 'only')
      rec.set('host', 'smtp.gmail.com')
      rec.set('port', 587)
      rec.set('username', '')
      rec.set('password', '')
      rec.set('sender_name', 'RD ENGENHARIA E SEGURANÇA')
      rec.set('sender_email', '')
      rec.set('security', 'TLS')
      rec.set('active', false)
      app.save(rec)
    }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('email_settings')
      app.delete(col)
    } catch (_) {}
  },
)
