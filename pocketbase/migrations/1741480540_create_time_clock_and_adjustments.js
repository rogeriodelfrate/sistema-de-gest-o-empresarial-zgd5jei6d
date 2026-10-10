migrate(
  (app) => {
    const usersCollection = app.findCollectionByNameOrId('_pb_users_auth_')

    // 1. Coleção time_clock_entries (Marcações de Ponto - Portaria MTE 671/2021)
    let timeEntriesCol
    try {
      timeEntriesCol = app.findCollectionByNameOrId('time_clock_entries')
    } catch (_) {
      timeEntriesCol = new Collection({
        name: 'time_clock_entries',
        type: 'base',
        // list/view: funcionário logado acessa os próprios registros ou usuário autenticado (regras finas no app/gestão)
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: null, // IMUTABILIDADE: Não permite update direto via API comum
        deleteRule: null, // IMUTABILIDADE: Não permite exclusão direta via API comum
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
            values: ['entrada', 'intervalo_saida', 'intervalo_retorno', 'saida'],
            maxSelect: 1,
          },
          { name: 'timestamp_servidor', type: 'date', required: true },
          { name: 'origem', type: 'select', values: ['app', 'web', 'ajuste_manual'], maxSelect: 1 },
          {
            name: 'foto',
            type: 'file',
            required: false,
            maxSelect: 1,
            maxSize: 10485760,
            mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
          },
          { name: 'latitude', type: 'number', required: false },
          { name: 'longitude', type: 'number', required: false },
          { name: 'localizacao_precisao', type: 'number', required: false },
          { name: 'localizacao_texto', type: 'text', required: false },
          { name: 'sem_geolocalizacao', type: 'bool', required: false },
          { name: 'hash_anterior', type: 'text', required: false },
          { name: 'hash_registro', type: 'text', required: true },
          { name: 'ip_origem', type: 'text', required: false },
          { name: 'user_agent', type: 'text', required: false },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_tce_func ON time_clock_entries (funcionario)',
          'CREATE INDEX idx_tce_timestamp ON time_clock_entries (timestamp_servidor DESC)',
          'CREATE INDEX idx_tce_tipo ON time_clock_entries (tipo)',
        ],
      })
      app.save(timeEntriesCol)
    }

    // 2. Coleção time_adjustments (Ajustes de Ponto / Espelho / Correções que preservam histórico)
    let timeAdjustmentsCol
    try {
      timeAdjustmentsCol = app.findCollectionByNameOrId('time_adjustments')
    } catch (_) {
      timeAdjustmentsCol = new Collection({
        name: 'time_adjustments',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: null, // Ajustes não devem ser excluídos para manter trilha de auditoria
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
            name: 'registro_original',
            type: 'relation',
            required: false,
            collectionId: timeEntriesCol.id,
            cascadeDelete: false,
            maxSelect: 1,
          },
          {
            name: 'tipo_ajuste',
            type: 'select',
            required: true,
            values: ['inclusao_manual', 'estorno', 'correcao_horario'],
            maxSelect: 1,
          },
          {
            name: 'tipo_marcacao',
            type: 'select',
            required: true,
            values: ['entrada', 'intervalo_saida', 'intervalo_retorno', 'saida'],
            maxSelect: 1,
          },
          { name: 'data_referencia', type: 'date', required: true },
          { name: 'horario_ajustado', type: 'text', required: true },
          { name: 'justificativa', type: 'text', required: true },
          {
            name: 'status',
            type: 'select',
            required: true,
            values: ['pendente', 'aprovado', 'rejeitado'],
            maxSelect: 1,
          },
          {
            name: 'solicitado_por',
            type: 'relation',
            required: false,
            collectionId: usersCollection.id,
            cascadeDelete: false,
            maxSelect: 1,
          },
          {
            name: 'aprovado_por',
            type: 'relation',
            required: false,
            collectionId: usersCollection.id,
            cascadeDelete: false,
            maxSelect: 1,
          },
          { name: 'data_aprovacao', type: 'date', required: false },
          { name: 'parecer_gestor', type: 'text', required: false },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_tadj_func ON time_adjustments (funcionario)',
          'CREATE INDEX idx_tadj_status ON time_adjustments (status)',
          'CREATE INDEX idx_tadj_data ON time_adjustments (data_referencia)',
        ],
      })
      app.save(timeAdjustmentsCol)
    }

    // 3. Adicionar campos de configuração de jornada e tolerância se aplicável na coleção employees
    try {
      const employeesCol = app.findCollectionByNameOrId('employees')
      let changed = false
      if (!employeesCol.fields.getByName('jornada_entrada_padrao')) {
        employeesCol.fields.add(new TextField({ name: 'jornada_entrada_padrao', required: false }))
        changed = true
      }
      if (!employeesCol.fields.getByName('jornada_saida_padrao')) {
        employeesCol.fields.add(new TextField({ name: 'jornada_saida_padrao', required: false }))
        changed = true
      }
      if (!employeesCol.fields.getByName('jornada_intervalo_minutos')) {
        employeesCol.fields.add(
          new NumberField({ name: 'jornada_intervalo_minutos', required: false }),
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
      const timeAdjustmentsCol = app.findCollectionByNameOrId('time_adjustments')
      app.delete(timeAdjustmentsCol)
    } catch (_) {}

    try {
      const timeEntriesCol = app.findCollectionByNameOrId('time_clock_entries')
      app.delete(timeEntriesCol)
    } catch (_) {}
  },
)
