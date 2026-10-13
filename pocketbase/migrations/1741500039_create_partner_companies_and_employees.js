// pocketbase/migrations/1741500039_create_partner_companies_and_employees.js
// Criação das coleções para a Área de Colaboradores:
// - partner_companies (Empresas parceiras terceirizadas)
// - partner_employees (Colaboradores vinculados às parceiras)
// - partner_documents (Documentos e NRs dos colaboradores e do responsável)

migrate(
  (app) => {
    // 1. Coleção partner_companies (Empresas parceiras terceirizadas)
    if (!app.hasTable('partner_companies')) {
      const col = new Collection({
        name: 'partner_companies',
        type: 'base',
        listRule: '@request.auth.id != ""',
        viewRule: '@request.auth.id != ""',
        createRule: '@request.auth.id != ""',
        updateRule: '@request.auth.id != ""',
        deleteRule: '@request.auth.id != ""',
        fields: [
          { name: 'razao_social', type: 'text', required: true },
          { name: 'nome_fantasia', type: 'text' },
          { name: 'cnpj', type: 'text', required: true },
          { name: 'responsavel_nome', type: 'text', required: true },
          { name: 'responsavel_telefone', type: 'text' },
          { name: 'responsavel_email', type: 'text' },
          {
            name: 'responsavel_user',
            type: 'relation',
            collectionId: '_pb_users_auth_',
            cascadeDelete: false,
            maxSelect: 1,
          },
          { name: 'telefone', type: 'text' },
          { name: 'email', type: 'text' },
          { name: 'cep', type: 'text' },
          { name: 'logradouro', type: 'text' },
          { name: 'numero', type: 'text' },
          { name: 'complemento', type: 'text' },
          { name: 'bairro', type: 'text' },
          { name: 'cidade', type: 'text' },
          { name: 'uf', type: 'text' },
          {
            name: 'status',
            type: 'select',
            values: ['Ativo', 'Inativo'],
            maxSelect: 1,
          },
          { name: 'observacoes', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_partner_comp_cnpj ON partner_companies (cnpj)',
          'CREATE INDEX idx_partner_comp_status ON partner_companies (status)',
          'CREATE INDEX idx_partner_comp_resp_user ON partner_companies (responsavel_user)',
        ],
      })
      app.save(col)
    }

    const partnerCompaniesCol = app.findCollectionByNameOrId('partner_companies')

    // 2. Coleção partner_employees (Colaboradores vinculados à parceira)
    // Enxuto: nome completo + função/especialidade apenas (sem admissão, sem email, sem CLT)
    // Não excluir: status Ativo / Inativo
    if (!app.hasTable('partner_employees')) {
      const col = new Collection({
        name: 'partner_employees',
        type: 'base',
        listRule: '@request.auth.id != ""',
        viewRule: '@request.auth.id != ""',
        createRule: '@request.auth.id != ""',
        updateRule: '@request.auth.id != ""',
        deleteRule: '@request.auth.id != ""',
        fields: [
          {
            name: 'empresa',
            type: 'relation',
            required: true,
            collectionId: partnerCompaniesCol.id,
            cascadeDelete: true,
            maxSelect: 1,
          },
          { name: 'nome_completo', type: 'text', required: true },
          { name: 'funcao', type: 'text', required: true }, // Especialidade / Função
          { name: 'telefone', type: 'text' },
          {
            name: 'status',
            type: 'select',
            values: ['Ativo', 'Inativo'],
            maxSelect: 1,
          },
          { name: 'observacoes', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_partner_emp_empresa ON partner_employees (empresa)',
          'CREATE INDEX idx_partner_emp_status ON partner_employees (status)',
          'CREATE INDEX idx_partner_emp_nome ON partner_employees (nome_completo)',
        ],
      })
      app.save(col)
    }

    const partnerEmployeesCol = app.findCollectionByNameOrId('partner_employees')

    // 3. Coleção partner_documents (Documentos e NRs tanto do colaborador quanto do responsável)
    // Tipos: NR-35, NR-10, NR-18, NR-06, ASO, CNH, Ficha de Integração, Outros
    if (!app.hasTable('partner_documents')) {
      const col = new Collection({
        name: 'partner_documents',
        type: 'base',
        listRule: '@request.auth.id != ""',
        viewRule: '@request.auth.id != ""',
        createRule: '@request.auth.id != ""',
        updateRule: '@request.auth.id != ""',
        deleteRule: '@request.auth.id != ""',
        fields: [
          {
            name: 'empresa',
            type: 'relation',
            required: true,
            collectionId: partnerCompaniesCol.id,
            cascadeDelete: true,
            maxSelect: 1,
          },
          {
            name: 'colaborador',
            type: 'relation',
            required: false,
            collectionId: partnerEmployeesCol.id,
            cascadeDelete: true,
            maxSelect: 1,
          },
          { name: 'is_responsavel', type: 'bool' }, // true se pertencer ao responsável da empresa
          {
            name: 'tipo_documento',
            type: 'select',
            values: [
              'NR-35',
              'NR-10',
              'NR-18',
              'NR-06',
              'ASO',
              'CNH',
              'Ficha de Integração',
              'Outros',
            ],
            maxSelect: 1,
            required: true,
          },
          { name: 'titulo', type: 'text', required: true },
          { name: 'numero_certificado', type: 'text' },
          { name: 'data_emissao', type: 'date' },
          { name: 'data_validade', type: 'date' },
          {
            name: 'arquivo',
            type: 'file',
            maxSelect: 1,
            maxSize: 15728640, // 15MB
            mimeTypes: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
          },
          { name: 'observacoes', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_partner_doc_empresa ON partner_documents (empresa)',
          'CREATE INDEX idx_partner_doc_colab ON partner_documents (colaborador)',
          'CREATE INDEX idx_partner_doc_validade ON partner_documents (data_validade)',
        ],
      })
      app.save(col)
    }
  },
  (app) => {
    if (app.hasTable('partner_documents')) {
      const col = app.findCollectionByNameOrId('partner_documents')
      app.delete(col)
    }
    if (app.hasTable('partner_employees')) {
      const col = app.findCollectionByNameOrId('partner_employees')
      app.delete(col)
    }
    if (app.hasTable('partner_companies')) {
      const col = app.findCollectionByNameOrId('partner_companies')
      app.delete(col)
    }
  },
)
