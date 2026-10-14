migrate(
  (app) => {
    // 1. Garantir que a collection 'departments' existe com campos necessários
    const deptCol = app.findCollectionByNameOrId('departments')

    // 2. Definir os 4 departamentos solicitados
    const departamentosDef = [
      {
        nome: 'Departamento Administrativo',
        codigo: 'ADM',
        cor: '#8b5cf6',
        descricao: 'Gestão administrativa, financeira, recepção e zeladoria.',
      },
      {
        nome: 'Departamento Técnico',
        codigo: 'TEC',
        cor: '#0284c7',
        descricao: 'Instalação, comissionamento e manutenção técnica de segurança eletrônica.',
      },
      {
        nome: 'Departamento Operacional',
        codigo: 'OPER',
        cor: '#0d9488',
        descricao: 'Monitoramento 24h, portaria remota e controle de acesso.',
      },
      {
        nome: 'Departamento Comercial',
        codigo: 'COM',
        cor: '#10b981',
        descricao: 'Vendas, novos negócios e relacionamento com clientes.',
      },
    ]

    // Inserir de forma idempotente (se não existir por nome)
    departamentosDef.forEach((d) => {
      let exists = false
      try {
        const found = app.findFirstRecordByData('departments', 'nome', d.nome)
        if (found) exists = true
      } catch (_) {
        exists = false
      }

      if (!exists) {
        try {
          const rec = new Record(deptCol, {
            nome: d.nome,
            codigo: d.codigo,
            cor: d.cor,
            descricao: d.descricao,
            ativo: true,
          })
          app.save(rec)
        } catch (e) {
          console.log('Erro ao semear departamento ' + d.nome + ':', e)
        }
      }
    })

    // 3. Garantir que a collection 'rh_job_positions' existe
    const jobPosCol = app.findCollectionByNameOrId('rh_job_positions')

    // Garantir campo 'ordem' numérico em rh_job_positions para manter a ordem exata exigida
    if (!jobPosCol.fields.getByName('ordem')) {
      jobPosCol.fields.add(
        new NumberField({
          name: 'ordem',
          onlyInt: true,
        }),
      )
      app.save(jobPosCol)
    }

    // 4. Lista dos 22 cargos em seus 4 respectivos departamentos com a ordem exata do usuário
    const cargosDef = [
      // Departamento Administrativo:
      // Recepcionista; Auxiliar de Limpeza; Assistente Administrativo 1; Assistente Administrativo 2; Supervisor Administrativo; Gerente Administrativo / Financeiro.
      {
        departamento: 'Departamento Administrativo',
        titulo: 'Recepcionista',
        nivel: 'Operacional',
        cbo: '4221-05',
        ordem: 1,
      },
      {
        departamento: 'Departamento Administrativo',
        titulo: 'Auxiliar de Limpeza',
        nivel: 'Operacional',
        cbo: '5143-20',
        ordem: 2,
      },
      {
        departamento: 'Departamento Administrativo',
        titulo: 'Assistente Administrativo 1',
        nivel: 'Júnior',
        cbo: '4110-10',
        ordem: 3,
      },
      {
        departamento: 'Departamento Administrativo',
        titulo: 'Assistente Administrativo 2',
        nivel: 'Pleno',
        cbo: '4110-10',
        ordem: 4,
      },
      {
        departamento: 'Departamento Administrativo',
        titulo: 'Supervisor Administrativo',
        nivel: 'Supervisão',
        cbo: '4101-05',
        ordem: 5,
      },
      {
        departamento: 'Departamento Administrativo',
        titulo: 'Gerente Administrativo / Financeiro',
        nivel: 'Gerência',
        cbo: '1421-05',
        ordem: 6,
      },

      // Departamento Técnico:
      // Auxiliar de Instalação 1; Auxiliar de Instalação 2; Estagiário Técnico em Eletrônica; Técnico de Segurança Eletrônica júnior; Técnico de Segurança Eletrônica pleno; Técnico de Segurança Eletrônica sênior; Supervisor Técnico; Coordenador Técnico; Gerente Técnico / Operacional.
      {
        departamento: 'Departamento Técnico',
        titulo: 'Auxiliar de Instalação 1',
        nivel: 'Operacional / Auxiliar',
        cbo: '7313-20',
        ordem: 7,
      },
      {
        departamento: 'Departamento Técnico',
        titulo: 'Auxiliar de Instalação 2',
        nivel: 'Operacional / Auxiliar',
        cbo: '7313-20',
        ordem: 8,
      },
      {
        departamento: 'Departamento Técnico',
        titulo: 'Estagiário Técnico em Eletrônica',
        nivel: 'Estágio',
        cbo: '3132-20',
        ordem: 9,
      },
      {
        departamento: 'Departamento Técnico',
        titulo: 'Técnico de Segurança Eletrônica júnior',
        nivel: 'Júnior',
        cbo: '3132-20',
        ordem: 10,
      },
      {
        departamento: 'Departamento Técnico',
        titulo: 'Técnico de Segurança Eletrônica pleno',
        nivel: 'Pleno',
        cbo: '3132-20',
        ordem: 11,
      },
      {
        departamento: 'Departamento Técnico',
        titulo: 'Técnico de Segurança Eletrônica sênior',
        nivel: 'Sênior',
        cbo: '3132-20',
        ordem: 12,
      },
      {
        departamento: 'Departamento Técnico',
        titulo: 'Supervisor Técnico',
        nivel: 'Supervisão',
        cbo: '3132-15',
        ordem: 13,
      },
      {
        departamento: 'Departamento Técnico',
        titulo: 'Coordenador Técnico',
        nivel: 'Coordenação',
        cbo: '3132-15',
        ordem: 14,
      },
      {
        departamento: 'Departamento Técnico',
        titulo: 'Gerente Técnico / Operacional',
        nivel: 'Gerência',
        cbo: '1425-05',
        ordem: 15,
      },

      // Departamento Operacional:
      // Operador de Monitoramento; Operador de Portaria Remota; Operador Líder de Monitoramento; Supervisor de Monitoramento; Porteiro Plantonista.
      {
        departamento: 'Departamento Operacional',
        titulo: 'Operador de Monitoramento',
        nivel: 'Operacional',
        cbo: '5174-10',
        ordem: 16,
      },
      {
        departamento: 'Departamento Operacional',
        titulo: 'Operador de Portaria Remota',
        nivel: 'Operacional',
        cbo: '5174-10',
        ordem: 17,
      },
      {
        departamento: 'Departamento Operacional',
        titulo: 'Operador Líder de Monitoramento',
        nivel: 'Liderança',
        cbo: '5174-10',
        ordem: 18,
      },
      {
        departamento: 'Departamento Operacional',
        titulo: 'Supervisor de Monitoramento',
        nivel: 'Supervisão',
        cbo: '5174-15',
        ordem: 19,
      },
      {
        departamento: 'Departamento Operacional',
        titulo: 'Porteiro Plantonista',
        nivel: 'Operacional',
        cbo: '5174-10',
        ordem: 20,
      },

      // Departamento Comercial:
      // Consultor de Vendas; Executivo de Vendas; Gerente Comercial.
      {
        departamento: 'Departamento Comercial',
        titulo: 'Consultor de Vendas',
        nivel: 'Consultor',
        cbo: '3541-25',
        ordem: 21,
      },
      {
        departamento: 'Departamento Comercial',
        titulo: 'Executivo de Vendas',
        nivel: 'Executivo',
        cbo: '3541-25',
        ordem: 22,
      },
      {
        departamento: 'Departamento Comercial',
        titulo: 'Gerente Comercial',
        nivel: 'Gerência',
        cbo: '1423-05',
        ordem: 23,
      },
    ]

    // Inserir cada cargo se ainda não existir por titulo
    cargosDef.forEach((c) => {
      let exists = false
      try {
        const found = app.findFirstRecordByData('rh_job_positions', 'titulo', c.titulo)
        if (found) exists = true
      } catch (_) {
        exists = false
      }

      if (!exists) {
        try {
          const rec = new Record(jobPosCol, {
            titulo: c.titulo,
            departamento: c.departamento,
            nivel: c.nivel,
            cbo: c.cbo,
            ordem: c.ordem,
            ativo: true,
            salario_piso: 0,
            salario_teto: 0,
          })
          app.save(rec)
        } catch (e) {
          console.log('Erro ao semear cargo ' + c.titulo + ':', e)
        }
      }
    })
  },
  (app) => {
    // Reversão defensiva
  },
)
