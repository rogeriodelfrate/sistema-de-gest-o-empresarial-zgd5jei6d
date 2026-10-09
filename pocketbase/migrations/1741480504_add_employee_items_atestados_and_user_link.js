migrate(
  (app) => {
    // 1. Adicionar campo 'user' (relation -> users) na collection 'employees' se não existir
    try {
      const employees = app.findCollectionByNameOrId('employees')
      if (!employees.fields.getByName('user')) {
        employees.fields.add(
          new RelationField({
            name: 'user',
            collectionId: '_pb_users_auth_',
            cascadeDelete: false,
            maxSelect: 1,
            required: false,
          }),
        )
        app.save(employees)
      }
    } catch (err) {
      console.log('Erro ao adicionar campo user em employees:', err)
    }

    // 2. Criar coleção 'employee_items' (EPIs, Ferramentas, Uniformes)
    // Suporta:
    // - categoria: 'EPI' | 'Ferramenta' | 'Uniforme'
    // - nome_item, ca (para EPI), data_entrega
    // - data_validade_reposicao (para EPI e Uniforme)
    // - tipo_entrega: 'Nova' | 'Reposição' (para Ferramentas)
    // - motivo_reposicao: 'Desgaste Natural' | 'Mau Uso' | 'Extravio' | 'Furto'
    // - valor_desconto: number (caso haja mau uso / extravio)
    // - ciencia_recebimento: bool + data_ciencia_recebimento
    // - ciencia_desconto: bool + data_ciencia_desconto + texto_ciencia_desconto
    if (!app.hasTable('employee_items')) {
      const employeeCol = app.findCollectionByNameOrId('employees')
      const employeeItemsCol = new Collection({
        name: 'employee_items',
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
            collectionId: employeeCol.id,
            cascadeDelete: true,
            maxSelect: 1,
          },
          {
            name: 'categoria',
            type: 'select',
            required: true,
            values: ['EPI', 'Ferramenta', 'Uniforme'],
            maxSelect: 1,
          },
          { name: 'nome_item', type: 'text', required: true },
          { name: 'ca', type: 'text' }, // Certificado de Aprovação (para EPI)
          { name: 'data_entrega', type: 'date', required: true },
          { name: 'data_validade_reposicao', type: 'date' }, // Validade para reposição (EPI e Uniforme)
          {
            name: 'tipo_entrega',
            type: 'select',
            values: ['Nova', 'Reposição'],
            maxSelect: 1,
          },
          {
            name: 'motivo_reposicao',
            type: 'select',
            values: ['Desgaste Natural', 'Mau Uso', 'Extravio', 'Furto'],
            maxSelect: 1,
          },
          { name: 'valor_desconto', type: 'number' },
          { name: 'observacoes', type: 'text' },
          // Confirmação de recebimento pelo funcionário
          { name: 'ciencia_recebimento', type: 'bool' },
          { name: 'data_ciencia_recebimento', type: 'date' },
          // Ciência de desconto em folha (Mau Uso / Extravio)
          { name: 'ciencia_desconto', type: 'bool' },
          { name: 'data_ciencia_desconto', type: 'date' },
          { name: 'texto_ciencia_desconto', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_emp_items_func ON employee_items (funcionario)',
          'CREATE INDEX idx_emp_items_cat ON employee_items (categoria)',
          'CREATE INDEX idx_emp_items_val ON employee_items (data_validade_reposicao)',
        ],
      })
      app.save(employeeItemsCol)
    }

    // 3. Criar coleção 'employee_atestados' para atestados médicos
    if (!app.hasTable('employee_atestados')) {
      const employeeCol = app.findCollectionByNameOrId('employees')
      const employeeAtestadosCol = new Collection({
        name: 'employee_atestados',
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
            collectionId: employeeCol.id,
            cascadeDelete: true,
            maxSelect: 1,
          },
          { name: 'data_emissao', type: 'date', required: true },
          { name: 'dias_afastamento', type: 'number' },
          { name: 'cid', type: 'text' },
          { name: 'medico_crm', type: 'text' },
          { name: 'motivo', type: 'text' },
          {
            name: 'arquivo',
            type: 'file',
            maxSelect: 1,
            maxSize: 10485760, // 10MB
            mimeTypes: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
          },
          { name: 'observacoes', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_emp_atestados_func ON employee_atestados (funcionario)',
          'CREATE INDEX idx_emp_atestados_data ON employee_atestados (data_emissao DESC)',
        ],
      })
      app.save(employeeAtestadosCol)
    }
  },
  (app) => {
    try {
      const atestados = app.findCollectionByNameOrId('employee_atestados')
      app.delete(atestados)
    } catch (_) {}

    try {
      const items = app.findCollectionByNameOrId('employee_items')
      app.delete(items)
    } catch (_) {}

    try {
      const employees = app.findCollectionByNameOrId('employees')
      employees.fields.removeByName('user')
      app.save(employees)
    } catch (_) {}
  },
)
