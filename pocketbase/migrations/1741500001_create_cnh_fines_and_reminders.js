migrate(
  (app) => {
    // 1. Expandir 'employees' com dados de CNH se ainda não possuir
    try {
      const employees = app.findCollectionByNameOrId('employees')
      if (!employees.fields.getByName('cnh_numero')) {
        employees.fields.add(new TextField({ name: 'cnh_numero', required: false }))
      }
      if (!employees.fields.getByName('cnh_categoria')) {
        employees.fields.add(new TextField({ name: 'cnh_categoria', required: false }))
      }
      if (!employees.fields.getByName('cnh_validade')) {
        employees.fields.add(new DateField({ name: 'cnh_validade', required: false }))
      }
      if (!employees.fields.getByName('cnh_primeira_habilitacao')) {
        employees.fields.add(new DateField({ name: 'cnh_primeira_habilitacao', required: false }))
      }
      app.save(employees)
    } catch (err) {
      console.log('Aviso ao adicionar campos CNH em employees:', err)
    }

    const employeeCol = app.findCollectionByNameOrId('employees')
    const vehicleCol = app.findCollectionByNameOrId('vehicles')

    // 2. Coleção 'cnh_fines' (Multas e Infrações de Trânsito vinculadas ao funcionário e veículo)
    if (!app.hasTable('cnh_fines')) {
      const col = new Collection({
        name: 'cnh_fines',
        type: 'base',
        // list/view: usuários autenticados (a UI e hook filtram para funcionário comum)
        listRule: '@request.auth.id != ""',
        viewRule: '@request.auth.id != ""',
        createRule: '@request.auth.id != ""',
        updateRule: '@request.auth.id != ""',
        deleteRule: '@request.auth.id != ""',
        fields: [
          // Vínculo principal com funcionário responsável/condutor cadastrado
          {
            name: 'funcionario',
            type: 'relation',
            required: true,
            collectionId: employeeCol.id,
            cascadeDelete: false,
            maxSelect: 1,
          },
          // Veículo da empresa (opcional pois pode ser locado ou em trânsito)
          {
            name: 'veiculo',
            type: 'relation',
            required: false,
            collectionId: vehicleCol.id,
            cascadeDelete: false,
            maxSelect: 1,
          },
          { name: 'veiculo_placa', type: 'text' },
          { name: 'veiculo_modelo', type: 'text' },
          { name: 'veiculo_empresa', type: 'bool' }, // Registrado em nome da empresa (PJ)

          // Dados da infração
          { name: 'numero_auto', type: 'text', required: true }, // Auto de infração
          { name: 'data_infracao', type: 'date', required: true },
          { name: 'hora_infracao', type: 'text' },
          { name: 'data_notificacao', type: 'date' },
          { name: 'orgao_autuador', type: 'text', required: true }, // Ex: DER, PREFEITURA, PRF, DETRAN, CET
          { name: 'descricao_infracao', type: 'text', required: true },
          { name: 'codigo_infracao', type: 'text' }, // Código CTB, ex: 745-5-0, 500-2
          {
            name: 'gravidade',
            type: 'select',
            values: ['Leve', 'Média', 'Grave', 'Gravíssima'],
            maxSelect: 1,
            required: true,
          },
          { name: 'pontos', type: 'number', min: 0, max: 20 }, // 3, 4, 5, 7
          { name: 'valor_original', type: 'number', min: 0 },
          { name: 'valor_final', type: 'number', min: 0 }, // Dobrado se sem indicação em veículo PJ

          // Prazos
          { name: 'prazo_indicacao_condutor', type: 'date' },
          { name: 'prazo_defesa', type: 'date' },

          // Status do processo
          {
            name: 'status',
            type: 'select',
            values: [
              'notificada',
              'aguardando_indicacao',
              'indicado',
              'sem_indicacao_dobrada',
              'em_defesa',
              'paga',
              'cancelada',
            ],
            maxSelect: 1,
            required: true,
          },

          // Escolha / Decisão do Funcionário
          // (a) Indicar condutor real
          // (b) Não indicar / assumir multa dobrada (NIC)
          {
            name: 'decisao_tipo',
            type: 'select',
            values: ['nenhuma', 'indicar_condutor', 'assumir_sem_indicacao'],
            maxSelect: 1,
          },
          { name: 'condutor_indicado_nome', type: 'text' },
          { name: 'condutor_indicado_cpf', type: 'text' },
          { name: 'condutor_indicado_cnh', type: 'text' },
          { name: 'condutor_indicado_cnh_categoria', type: 'text' },
          { name: 'condutor_indicado_cnh_validade', type: 'date' },
          { name: 'multa_dobrada', type: 'bool' }, // True se não indicou condutor para veículo PJ

          // Ciência e concordância de desconto em folha
          { name: 'ciencia_registrada', type: 'bool' },
          { name: 'ciencia_data', type: 'date' },
          { name: 'ciencia_horario', type: 'text' },
          { name: 'ciencia_usuario_nome', type: 'text' },
          { name: 'ciencia_texto_concordancia', type: 'text' },
          { name: 'ciencia_ip', type: 'text' },

          // Anexo / Notificação / Foto
          {
            name: 'anexo_notificacao',
            type: 'file',
            maxSelect: 1,
            maxSize: 10485760,
            mimeTypes: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
          },

          // Pagamento e Baixa
          { name: 'data_pagamento', type: 'date' },
          { name: 'valor_pago', type: 'number', min: 0 },
          { name: 'comprovante_pagamento', type: 'file', maxSelect: 1, maxSize: 10485760 },
          { name: 'despesa_financeiro_id', type: 'text' }, // ID na coleção 'expenses' se lançado
          { name: 'observacoes', type: 'text' },

          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_cnh_fines_func ON cnh_fines (funcionario)',
          'CREATE INDEX idx_cnh_fines_veic ON cnh_fines (veiculo)',
          'CREATE INDEX idx_cnh_fines_data ON cnh_fines (data_infracao DESC)',
          'CREATE INDEX idx_cnh_fines_status ON cnh_fines (status)',
          'CREATE UNIQUE INDEX idx_cnh_fines_auto ON cnh_fines (numero_auto)',
        ],
      })
      app.save(col)
    }

    // 3. Coleção 'cnh_monthly_reminders' para armazenar registros dos lembretes gerados no dia 1º
    if (!app.hasTable('cnh_monthly_reminders')) {
      const col = new Collection({
        name: 'cnh_monthly_reminders',
        type: 'base',
        listRule: '@request.auth.id != ""',
        viewRule: '@request.auth.id != ""',
        createRule: '@request.auth.id != ""',
        updateRule: '@request.auth.id != ""',
        deleteRule: '@request.auth.id != ""',
        fields: [
          { name: 'mes_referencia', type: 'text', required: true }, // ex: "2026-11"
          { name: 'dia_execucao', type: 'number' }, // ex: 1
          { name: 'data_execucao', type: 'date', required: true },
          { name: 'total_colaboradores_habilitados', type: 'number' },
          { name: 'total_pontos_acumulados_geral', type: 'number' },
          { name: 'colaboradores_alerta_json', type: 'json', maxSize: 2000000 }, // lista de colaboradores com > 0 pontos ou perto do limite
          { name: 'mensagem', type: 'text', required: true },
          { name: 'visualizado', type: 'bool' },
          { name: 'visualizado_em', type: 'date' },
          { name: 'visualizado_por_nome', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: ['CREATE UNIQUE INDEX idx_cnh_rem_mes ON cnh_monthly_reminders (mes_referencia)'],
      })
      app.save(col)
    }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('cnh_monthly_reminders')
      app.delete(col)
    } catch (_) {}
    try {
      const col = app.findCollectionByNameOrId('cnh_fines')
      app.delete(col)
    } catch (_) {}
  },
)
