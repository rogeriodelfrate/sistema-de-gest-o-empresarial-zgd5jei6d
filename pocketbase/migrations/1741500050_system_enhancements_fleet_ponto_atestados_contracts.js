/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    // 1. Atualizar 'vehicle_usage_logs' com campos de justificativa de chegada divergente e ciência de rodízio
    try {
      const usageLogs = app.findCollectionByNameOrId('vehicle_usage_logs')
      if (usageLogs) {
        let modified = false
        if (!usageLogs.fields.getByName('justificativa_chegada')) {
          usageLogs.fields.add(
            new TextField({
              name: 'justificativa_chegada',
              required: false,
            }),
          )
          modified = true
        }
        if (!usageLogs.fields.getByName('justificativa_texto')) {
          usageLogs.fields.add(
            new TextField({
              name: 'justificativa_texto',
              required: false,
            }),
          )
          modified = true
        }
        if (!usageLogs.fields.getByName('distancia_destino_metros')) {
          usageLogs.fields.add(
            new NumberField({
              name: 'distancia_destino_metros',
              required: false,
            }),
          )
          modified = true
        }
        if (!usageLogs.fields.getByName('destino_latitude')) {
          usageLogs.fields.add(
            new NumberField({
              name: 'destino_latitude',
              required: false,
            }),
          )
          modified = true
        }
        if (!usageLogs.fields.getByName('destino_longitude')) {
          usageLogs.fields.add(
            new NumberField({
              name: 'destino_longitude',
              required: false,
            }),
          )
          modified = true
        }
        if (!usageLogs.fields.getByName('rodizio_popup_ciencia')) {
          usageLogs.fields.add(
            new BoolField({
              name: 'rodizio_popup_ciencia',
              required: false,
            }),
          )
          modified = true
        }
        if (!usageLogs.fields.getByName('rodizio_popup_data')) {
          usageLogs.fields.add(
            new TextField({
              name: 'rodizio_popup_data',
              required: false,
            }),
          )
          modified = true
        }
        if (modified) {
          app.save(usageLogs)
        }
      }
    } catch (e) {
      console.log('Erro ao atualizar vehicle_usage_logs:', e)
    }

    // 2. Atualizar 'employee_atestados' com campos de ciência de gestor e tipo
    try {
      const atestados = app.findCollectionByNameOrId('employee_atestados')
      if (atestados) {
        let modified = false
        if (!atestados.fields.getByName('tipo')) {
          atestados.fields.add(
            new TextField({
              name: 'tipo',
              required: false,
            }),
          )
          modified = true
        }
        if (!atestados.fields.getByName('ciencia_gestor')) {
          atestados.fields.add(
            new BoolField({
              name: 'ciencia_gestor',
              required: false,
            }),
          )
          modified = true
        }
        if (!atestados.fields.getByName('ciencia_gestor_id')) {
          atestados.fields.add(
            new TextField({
              name: 'ciencia_gestor_id',
              required: false,
            }),
          )
          modified = true
        }
        if (!atestados.fields.getByName('ciencia_gestor_nome')) {
          atestados.fields.add(
            new TextField({
              name: 'ciencia_gestor_nome',
              required: false,
            }),
          )
          modified = true
        }
        if (!atestados.fields.getByName('ciencia_gestor_data')) {
          atestados.fields.add(
            new TextField({
              name: 'ciencia_gestor_data',
              required: false,
            }),
          )
          modified = true
        }
        if (modified) {
          app.save(atestados)
        }
      }
    } catch (e) {
      console.log('Erro ao atualizar employee_atestados:', e)
    }

    // 3. Criar coleção 'employee_contracts_manuals'
    if (!app.hasTable('employee_contracts_manuals')) {
      const empCol = app.findCollectionByNameOrId('employees')
      const contractsCol = new Collection({
        name: 'employee_contracts_manuals',
        type: 'base',
        listRule: '@request.auth.id != ""',
        viewRule: '@request.auth.id != ""',
        createRule: '@request.auth.id != ""',
        updateRule: '@request.auth.id != ""',
        deleteRule: '@request.auth.id != ""',
        fields: [
          {
            name: 'funcionario',
            type: 'relation',
            required: true,
            collectionId: empCol.id,
            cascadeDelete: true,
            maxSelect: 1,
          },
          { name: 'titulo', type: 'text', required: true },
          { name: 'tipo', type: 'text', required: true }, // 'Contrato de Trabalho' | 'Manual de Procedimentos' | 'Termo de Conduta' | 'Outro'
          { name: 'versao', type: 'text' },
          { name: 'conteudo', type: 'text' },
          {
            name: 'arquivo',
            type: 'file',
            maxSelect: 1,
            maxSize: 10485760, // 10MB
            mimeTypes: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
          },
          { name: 'status', type: 'text' }, // 'pendente_aceite' | 'assinado' | 'arquivado'
          { name: 'data_publicacao', type: 'date' },
          { name: 'aceite_realizado', type: 'bool' },
          { name: 'aceite_data_hora', type: 'date' },
          { name: 'aceite_assinatura', type: 'text' },
          { name: 'aceite_ip', type: 'text' },
          { name: 'origem_upload', type: 'bool' },
          { name: 'observacoes', type: 'text' },
          { name: 'criado_por_nome', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_emp_contracts_func ON employee_contracts_manuals (funcionario)',
          'CREATE INDEX idx_emp_contracts_tipo ON employee_contracts_manuals (tipo)',
          'CREATE INDEX idx_emp_contracts_status ON employee_contracts_manuals (status)',
        ],
      })
      app.save(contractsCol)
    }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('employee_contracts_manuals')
      if (col) app.delete(col)
    } catch (_) {}
  },
)
