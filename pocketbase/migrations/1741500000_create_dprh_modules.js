migrate(
  (app) => {
    // 1. Expandir 'employees' com campos de ficha completa (RG, CTPS, dados bancários, endereço, contato de emergência, foto)
    try {
      const employees = app.findCollectionByNameOrId('employees')

      if (!employees.fields.getByName('ctps')) {
        employees.fields.add(new TextField({ name: 'ctps', required: false }))
      }
      if (!employees.fields.getByName('rg_orgao_emissor')) {
        employees.fields.add(new TextField({ name: 'rg_orgao_emissor', required: false }))
      }
      if (!employees.fields.getByName('data_nascimento')) {
        employees.fields.add(new DateField({ name: 'data_nascimento', required: false }))
      }
      if (!employees.fields.getByName('estado_civil')) {
        employees.fields.add(
          new SelectField({
            name: 'estado_civil',
            values: [
              'Solteiro(a)',
              'Casado(a)',
              'Divorciado(a)',
              'Viúvo(a)',
              'União Estável',
              'Outro',
            ],
            maxSelect: 1,
            required: false,
          }),
        )
      }
      if (!employees.fields.getByName('endereco_rua')) {
        employees.fields.add(new TextField({ name: 'endereco_rua', required: false }))
      }
      if (!employees.fields.getByName('endereco_numero')) {
        employees.fields.add(new TextField({ name: 'endereco_numero', required: false }))
      }
      if (!employees.fields.getByName('endereco_complemento')) {
        employees.fields.add(new TextField({ name: 'endereco_complemento', required: false }))
      }
      if (!employees.fields.getByName('endereco_bairro')) {
        employees.fields.add(new TextField({ name: 'endereco_bairro', required: false }))
      }
      if (!employees.fields.getByName('endereco_cidade')) {
        employees.fields.add(new TextField({ name: 'endereco_cidade', required: false }))
      }
      if (!employees.fields.getByName('endereco_uf')) {
        employees.fields.add(new TextField({ name: 'endereco_uf', required: false }))
      }
      if (!employees.fields.getByName('endereco_cep')) {
        employees.fields.add(new TextField({ name: 'endereco_cep', required: false }))
      }

      // Dados bancários (sensíveis)
      if (!employees.fields.getByName('banco_nome')) {
        employees.fields.add(new TextField({ name: 'banco_nome', required: false }))
      }
      if (!employees.fields.getByName('banco_agencia')) {
        employees.fields.add(new TextField({ name: 'banco_agencia', required: false }))
      }
      if (!employees.fields.getByName('banco_conta')) {
        employees.fields.add(new TextField({ name: 'banco_conta', required: false }))
      }
      if (!employees.fields.getByName('banco_tipo_conta')) {
        employees.fields.add(new TextField({ name: 'banco_tipo_conta', required: false }))
      }
      if (!employees.fields.getByName('banco_chave_pix')) {
        employees.fields.add(new TextField({ name: 'banco_chave_pix', required: false }))
      }

      // Contato de emergência
      if (!employees.fields.getByName('contato_emergencia_nome')) {
        employees.fields.add(new TextField({ name: 'contato_emergencia_nome', required: false }))
      }
      if (!employees.fields.getByName('contato_emergencia_parentesco')) {
        employees.fields.add(
          new TextField({ name: 'contato_emergencia_parentesco', required: false }),
        )
      }
      if (!employees.fields.getByName('contato_emergencia_telefone')) {
        employees.fields.add(
          new TextField({ name: 'contato_emergencia_telefone', required: false }),
        )
      }

      // Demissão / Admissão detalhes
      if (!employees.fields.getByName('motivo_desligamento')) {
        employees.fields.add(new TextField({ name: 'motivo_desligamento', required: false }))
      }
      if (!employees.fields.getByName('tipo_demissao')) {
        employees.fields.add(
          new SelectField({
            name: 'tipo_demissao',
            values: [
              'Sem justa causa pelo empregador',
              'Com justa causa pelo empregador',
              'Pedido de demissão pelo empregado',
              'Acordo mútuo (art. 484-A CLT)',
              'Término de contrato de experiência/prazo',
              'Outro',
            ],
            maxSelect: 1,
            required: false,
          }),
        )
      }

      // Foto do colaborador
      if (!employees.fields.getByName('foto')) {
        employees.fields.add(
          new FileField({
            name: 'foto',
            maxSelect: 1,
            maxSize: 5242880,
            mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
          }),
        )
      }

      app.save(employees)
    } catch (err) {
      console.log('Erro ao expandir employees:', err)
    }

    const employeeCol = app.findCollectionByNameOrId('employees')

    // 2. Coleção 'employee_documents' (Controle de Documentos do Colaborador)
    if (!app.hasTable('employee_documents')) {
      const col = new Collection({
        name: 'employee_documents',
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
          { name: 'tipo_documento', type: 'text', required: true }, // RG, CPF, CNH, ASO, Certificado, CTPS, Comprovante Residência, Outro
          { name: 'titulo', type: 'text', required: true },
          { name: 'numero_registro', type: 'text' },
          { name: 'data_emissao', type: 'date' },
          { name: 'data_validade', type: 'date' },
          {
            name: 'arquivo',
            type: 'file',
            maxSelect: 1,
            maxSize: 10485760,
            mimeTypes: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
          },
          { name: 'observacoes', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_emp_docs_func ON employee_documents (funcionario)',
          'CREATE INDEX idx_emp_docs_val ON employee_documents (data_validade)',
        ],
      })
      app.save(col)
    }

    // 3. Coleção 'rh_benefit_catalog' (Catálogo Central de Benefícios do RH)
    if (!app.hasTable('rh_benefit_catalog')) {
      const col = new Collection({
        name: 'rh_benefit_catalog',
        type: 'base',
        listRule: '@request.auth.id != ""',
        viewRule: '@request.auth.id != ""',
        createRule: '@request.auth.id != ""',
        updateRule: '@request.auth.id != ""',
        deleteRule: '@request.auth.id != ""',
        fields: [
          { name: 'nome', type: 'text', required: true }, // Vale Transporte, Vale Refeição, Plano de Saúde, Seguro de Vida, etc.
          { name: 'codigo', type: 'text' },
          {
            name: 'categoria',
            type: 'select',
            values: [
              'Alimentação / Refeição',
              'Transporte',
              'Saúde & Odonto',
              'Educação',
              'Auxílio / Custo',
              'Seguro / Previdência',
              'Outros',
            ],
            maxSelect: 1,
          },
          { name: 'fornecedor_operadora', type: 'text' },
          { name: 'valor_padrao', type: 'number' },
          { name: 'percentual_desconto_clt', type: 'number' }, // Ex: 6% VT
          { name: 'descricao', type: 'text' },
          { name: 'ativo', type: 'bool' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
      })
      app.save(col)

      // Seed de benefícios padrão da empresa RD
      try {
        const seedBenefits = [
          {
            nome: 'Vale Refeição (VR)',
            categoria: 'Alimentação / Refeição',
            fornecedor_operadora: 'Ticket / Sodexo',
            valor_padrao: 700,
            percentual_desconto_clt: 0,
            ativo: true,
          },
          {
            nome: 'Vale Alimentação (VA)',
            categoria: 'Alimentação / Refeição',
            fornecedor_operadora: 'Ticket / Sodexo',
            valor_padrao: 400,
            percentual_desconto_clt: 0,
            ativo: true,
          },
          {
            nome: 'Vale Transporte (VT)',
            categoria: 'Transporte',
            fornecedor_operadora: 'SPTrans / EMTU',
            valor_padrao: 250,
            percentual_desconto_clt: 6,
            ativo: true,
          },
          {
            nome: 'Plano de Saúde',
            categoria: 'Saúde & Odonto',
            fornecedor_operadora: 'Amil / Bradesco',
            valor_padrao: 450,
            percentual_desconto_clt: 0,
            ativo: true,
          },
          {
            nome: 'Plano Odontológico',
            categoria: 'Saúde & Odonto',
            fornecedor_operadora: 'OdontoPrev',
            valor_padrao: 45,
            percentual_desconto_clt: 0,
            ativo: true,
          },
          {
            nome: 'Seguro de Vida em Grupo',
            categoria: 'Seguro / Previdência',
            fornecedor_operadora: 'Porto Seguro',
            valor_padrao: 35,
            percentual_desconto_clt: 0,
            ativo: true,
          },
          {
            nome: 'Ajuda de Custo Home Office / KM',
            categoria: 'Auxílio / Custo',
            fornecedor_operadora: 'Direto RD',
            valor_padrao: 200,
            percentual_desconto_clt: 0,
            ativo: true,
          },
          {
            nome: 'Bolsa de Estudos / Cursos',
            categoria: 'Educação',
            fornecedor_operadora: 'Incentivo RD',
            valor_padrao: 300,
            percentual_desconto_clt: 0,
            ativo: true,
          },
        ]
        for (const item of seedBenefits) {
          app.save(new Record(col, item))
        }
      } catch (e) {
        console.log('Erro ao semear benefícios:', e)
      }
    }

    // 4. Coleção 'rh_job_positions' (Perfis de Cargos e Faixas Salariais)
    if (!app.hasTable('rh_job_positions')) {
      const col = new Collection({
        name: 'rh_job_positions',
        type: 'base',
        listRule: '@request.auth.id != ""',
        viewRule: '@request.auth.id != ""',
        createRule: '@request.auth.id != ""',
        updateRule: '@request.auth.id != ""',
        deleteRule: '@request.auth.id != ""',
        fields: [
          { name: 'titulo', type: 'text', required: true },
          { name: 'departamento', type: 'text' }, // Operações / Engenharia / Administrativo / Comercial
          { name: 'nivel', type: 'text' }, // Estagiário, Júnior, Pleno, Sênior, Especialista, Coordenação
          { name: 'cbo', type: 'text' }, // Classificação Brasileira de Ocupações
          { name: 'salario_piso', type: 'number' },
          { name: 'salario_teto', type: 'number' },
          { name: 'descricao_perfil', type: 'text' },
          { name: 'requisitos_qualificacao', type: 'text' },
          { name: 'competencias_esperadas', type: 'text' },
          { name: 'ativo', type: 'bool' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
      })
      app.save(col)

      // Seed cargos comuns de engenharia, CFTV e segurança eletrônica
      try {
        const seedPositions = [
          {
            titulo: 'Técnico de Instalação e CFTV Júnior',
            departamento: 'Operações Técnicas',
            nivel: 'Júnior',
            cbo: '3132-20',
            salario_piso: 2200,
            salario_teto: 2800,
            descricao_perfil:
              'Instalação de câmeras IP, alarmes, infraestrutura de tubulação e passagem de cabos.',
            ativo: true,
          },
          {
            titulo: 'Técnico de Instalação e CFTV Pleno',
            departamento: 'Operações Técnicas',
            nivel: 'Pleno',
            cbo: '3132-20',
            salario_piso: 2900,
            salario_teto: 3800,
            descricao_perfil:
              'Configuração de NVRs, centrais de acesso, switches e manutenção preventiva/corretiva.',
            ativo: true,
          },
          {
            titulo: 'Técnico de Segurança Eletrônica Sênior',
            departamento: 'Operações Técnicas',
            nivel: 'Sênior',
            cbo: '3132-20',
            salario_piso: 3900,
            salario_teto: 5200,
            descricao_perfil:
              'Liderança técnica em campo, diagnóstico de redes, comissionamento e treinamento.',
            ativo: true,
          },
          {
            titulo: 'Consultor Comercial de Segurança',
            departamento: 'Comercial',
            nivel: 'Pleno',
            cbo: '3541-25',
            salario_piso: 2500,
            salario_teto: 4500,
            descricao_perfil:
              'Venda de sistemas de segurança, levantamento de campo, elaboração de propostas comerciais.',
            ativo: true,
          },
          {
            titulo: 'Assistente Administrativo / DP',
            departamento: 'Administrativo',
            nivel: 'Júnior',
            cbo: '4110-10',
            salario_piso: 2000,
            salario_teto: 2700,
            descricao_perfil:
              'Rotinas de departamento pessoal, folha, benefícios, ponto e documentação.',
            ativo: true,
          },
        ]
        for (const pos of seedPositions) {
          app.save(new Record(col, pos))
        }
      } catch (e) {
        console.log('Erro ao semear cargos:', e)
      }
    }

    // 5. Coleção 'rh_talent_pool' (Banco de Talentos para futuras vagas — pronto para plugar com o site)
    if (!app.hasTable('rh_talent_pool')) {
      const col = new Collection({
        name: 'rh_talent_pool',
        type: 'base',
        listRule: '@request.auth.id != ""',
        viewRule: '@request.auth.id != ""',
        createRule: '@request.auth.id != ""',
        updateRule: '@request.auth.id != ""',
        deleteRule: '@request.auth.id != ""',
        fields: [
          { name: 'nome_completo', type: 'text', required: true },
          { name: 'email', type: 'text', required: true },
          { name: 'telefone', type: 'text' },
          { name: 'cidade_uf', type: 'text' },
          { name: 'cargo_interesse', type: 'text', required: true },
          { name: 'pretensao_salarial', type: 'number' },
          {
            name: 'status',
            type: 'select',
            values: [
              'Novo',
              'Triagem',
              'Entrevista',
              'Banco de Reserva',
              'Contratado',
              'Desqualificado',
            ],
            maxSelect: 1,
          },
          { name: 'resumo_experiencia', type: 'text' },
          { name: 'linkedin_portfolio', type: 'text' },
          {
            name: 'curriculo_arquivo',
            type: 'file',
            maxSelect: 1,
            maxSize: 10485760,
            mimeTypes: [
              'application/pdf',
              'application/msword',
              'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            ],
          },
          { name: 'observacoes_rh', type: 'text' },
          { name: 'origem', type: 'text' }, // "Site da Empresa", "Indicação", "LinkedIn", "Cadastro Interno"
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_talent_status ON rh_talent_pool (status)',
          'CREATE INDEX idx_talent_cargo ON rh_talent_pool (cargo_interesse)',
        ],
      })
      app.save(col)
    }

    // 6. Coleção 'rh_performance_reviews' (Avaliação de Desempenho e Ciclos)
    if (!app.hasTable('rh_performance_reviews')) {
      const col = new Collection({
        name: 'rh_performance_reviews',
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
          { name: 'ciclo_periodo', type: 'text', required: true }, // Ex: "2026 - 1º Semestre", "Anual 2026", "Experiência 90 dias"
          { name: 'data_avaliacao', type: 'date', required: true },
          { name: 'avaliador_nome', type: 'text' },
          {
            name: 'status',
            type: 'select',
            values: ['Rascunho', 'Concluída', 'Cancelada'],
            maxSelect: 1,
          },
          { name: 'nota_geral', type: 'number' }, // 0 a 10
          { name: 'criterios_json', type: 'json', maxSize: 2000000 }, // [{ criterio: "Pontualidade e Assiduidade", nota: 9, comentario: "" }, ...]
          { name: 'pontos_fortes', type: 'text' },
          { name: 'pontos_melhoria', type: 'text' },
          { name: 'plano_desenvolvimento_pdi', type: 'text' },
          { name: 'comentarios_gerais', type: 'text' },
          { name: 'ciencia_colaborador', type: 'bool' },
          { name: 'data_ciencia_colaborador', type: 'date' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_rh_eval_func ON rh_performance_reviews (funcionario)',
          'CREATE INDEX idx_rh_eval_ciclo ON rh_performance_reviews (ciclo_periodo)',
        ],
      })
      app.save(col)
    }

    // 7. Coleção 'employee_accidents' (Registro de Acidente de Trabalho / CAT)
    if (!app.hasTable('employee_accidents')) {
      const col = new Collection({
        name: 'employee_accidents',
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
          { name: 'data_acidente', type: 'date', required: true },
          { name: 'hora_acidente', type: 'text' },
          { name: 'local_acidente', type: 'text' }, // Na empresa, em trânsito, em cliente/obra
          {
            name: 'tipo_acidente',
            type: 'select',
            values: [
              'Típico (no local de trabalho)',
              'Trajeto (ida/volta do trabalho)',
              'Doença Ocupacional',
            ],
            maxSelect: 1,
          },
          {
            name: 'gravidade',
            type: 'select',
            values: [
              'Leve (sem afastamento)',
              'Moderada (afastamento temporário)',
              'Grave',
              'Fatal',
            ],
            maxSelect: 1,
          },
          { name: 'houve_afastamento', type: 'bool' },
          { name: 'dias_afastamento', type: 'number' },
          { name: 'descricao_ocorrencia', type: 'text', required: true },
          { name: 'parte_corpo_atingida', type: 'text' },
          { name: 'agente_causador', type: 'text' }, // Máquina, escada, veículo, choque elétrico, ferramenta...
          { name: 'houve_cat', type: 'bool' }, // Comunicação de Acidente de Trabalho
          { name: 'numero_cat', type: 'text' },
          { name: 'data_emissao_cat', type: 'date' },
          {
            name: 'arquivo_cat',
            type: 'file',
            maxSelect: 1,
            maxSize: 10485760,
            mimeTypes: ['application/pdf', 'image/jpeg', 'image/png'],
          },
          { name: 'medidas_preventivas_adotadas', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_emp_accidents_func ON employee_accidents (funcionario)',
          'CREATE INDEX idx_emp_accidents_data ON employee_accidents (data_acidente DESC)',
        ],
      })
      app.save(col)
    }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('employee_accidents')
      app.delete(col)
    } catch (_) {}
    try {
      const col = app.findCollectionByNameOrId('rh_performance_reviews')
      app.delete(col)
    } catch (_) {}
    try {
      const col = app.findCollectionByNameOrId('rh_talent_pool')
      app.delete(col)
    } catch (_) {}
    try {
      const col = app.findCollectionByNameOrId('rh_job_positions')
      app.delete(col)
    } catch (_) {}
    try {
      const col = app.findCollectionByNameOrId('rh_benefit_catalog')
      app.delete(col)
    } catch (_) {}
    try {
      const col = app.findCollectionByNameOrId('employee_documents')
      app.delete(col)
    } catch (_) {}
  },
)
