migrate(
  (app) => {
    const usersCollection = app.findCollectionByNameOrId('_pb_users_auth_')

    // 1. Coleção time_bank_movements (Movimentações do Banco de Horas - CLT Art. 59 e Portaria MTE 671/2021)
    let timeBankCol
    try {
      timeBankCol = app.findCollectionByNameOrId('time_bank_movements')
    } catch (_) {
      timeBankCol = new Collection({
        name: 'time_bank_movements',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: null, // Histórico de banco de horas preservado para auditoria trabalhista
        fields: [
          {
            name: 'funcionario',
            type: 'relation',
            required: true,
            collectionId: usersCollection.id,
            cascadeDelete: false,
            maxSelect: 1,
          },
          {
            name: 'tipo',
            type: 'select',
            required: true,
            values: [
              'credito',
              'debito',
              'compensacao_folga',
              'ajuste_gestor',
              'pagamento_rescisao',
              'pagamento_expirado',
            ],
            maxSelect: 1,
          },
          {
            name: 'minutos',
            type: 'number',
            required: true,
          },
          {
            name: 'data_referencia',
            type: 'date',
            required: true,
          },
          {
            name: 'data_limite_compensacao',
            type: 'date',
            required: false,
          },
          {
            name: 'saldo_apos_minutos',
            type: 'number',
            required: false,
          },
          {
            name: 'status_liquidacao',
            type: 'select',
            required: false,
            values: ['pendente', 'compensado', 'a_pagar', 'pago'],
            maxSelect: 1,
          },
          {
            name: 'origem_lancamento',
            type: 'select',
            required: false,
            values: ['apuracao_automatica', 'manual_gestor', 'rescisao'],
            maxSelect: 1,
          },
          {
            name: 'observacao',
            type: 'text',
            required: false,
          },
          {
            name: 'registrado_por',
            type: 'relation',
            required: false,
            collectionId: usersCollection.id,
            cascadeDelete: false,
            maxSelect: 1,
          },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_tbm_func ON time_bank_movements (funcionario)',
          'CREATE INDEX idx_tbm_data ON time_bank_movements (data_referencia)',
          'CREATE INDEX idx_tbm_tipo ON time_bank_movements (tipo)',
        ],
      })
      app.save(timeBankCol)
    }

    // 2. Expandir coleção employees com configurações do acordo de Banco de Horas (CLT Art. 59 § 5º e § 6º)
    try {
      const employeesCol = app.findCollectionByNameOrId('employees')
      let changed = false

      if (!employeesCol.fields.getByName('tipo_acordo_banco_horas')) {
        employeesCol.fields.add(
          new SelectField({
            name: 'tipo_acordo_banco_horas',
            required: false,
            values: ['nenhum', 'tacito', 'individual_escrito', 'acordo_coletivo'],
            maxSelect: 1,
          }),
        )
        changed = true
      }

      if (!employeesCol.fields.getByName('data_assinatura_acordo')) {
        employeesCol.fields.add(
          new DateField({
            name: 'data_assinatura_acordo',
            required: false,
          }),
        )
        changed = true
      }

      if (!employeesCol.fields.getByName('tolerancia_minutos')) {
        employeesCol.fields.add(
          new NumberField({
            name: 'tolerancia_minutos',
            required: false,
          }),
        )
        changed = true
      }

      if (!employeesCol.fields.getByName('limite_banco_horas_meses')) {
        employeesCol.fields.add(
          new NumberField({
            name: 'limite_banco_horas_meses',
            required: false,
          }),
        )
        changed = true
      }

      if (changed) {
        app.save(employeesCol)
      }
    } catch (_) {}
  },
  (app) => {
    try {
      const timeBankCol = app.findCollectionByNameOrId('time_bank_movements')
      app.delete(timeBankCol)
    } catch (_) {}
  },
)
