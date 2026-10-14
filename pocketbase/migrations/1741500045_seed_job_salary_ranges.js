migrate(
  (app) => {
    const jobPosCol = app.findCollectionByNameOrId('rh_job_positions')

    // 1. Adicionar campos se ainda não existirem:
    // - salario_medio: number (valor médio da faixa salarial)
    // - remuneracao_variavel: text (comissão / bônus / variável, ex: Comercial)
    // - status_faixa: select ('sugerida', 'oficial') para diferenciar faixas sugeridas x oficiais
    if (!jobPosCol.fields.getByName('salario_medio')) {
      jobPosCol.fields.add(
        new NumberField({
          name: 'salario_medio',
        }),
      )
    }

    if (!jobPosCol.fields.getByName('remuneracao_variavel')) {
      jobPosCol.fields.add(
        new TextField({
          name: 'remuneracao_variavel',
        }),
      )
    }

    if (!jobPosCol.fields.getByName('status_faixa')) {
      jobPosCol.fields.add(
        new SelectField({
          name: 'status_faixa',
          values: ['sugerida', 'oficial'],
          maxSelect: 1,
        }),
      )
    }

    app.save(jobPosCol)

    // 2. Tabela com as faixas salariais dos 22 cargos aprovados
    // Pesquisa de mercado SP 2025/2026, setor segurança eletrônica
    const faixasSugeridas = [
      // ADMINISTRATIVO
      {
        departamento: 'Departamento Administrativo',
        titulo: 'Recepcionista',
        min: 1700,
        medio: 1950,
        teto: 2200,
        variavel: '',
      },
      {
        departamento: 'Departamento Administrativo',
        titulo: 'Auxiliar de Limpeza',
        min: 1600,
        medio: 1800,
        teto: 2000,
        variavel: '',
      },
      {
        departamento: 'Departamento Administrativo',
        titulo: 'Assistente Administrativo 1',
        min: 2000,
        medio: 2250,
        teto: 2500,
        variavel: '',
      },
      {
        departamento: 'Departamento Administrativo',
        titulo: 'Assistente Administrativo 2',
        min: 2500,
        medio: 2850,
        teto: 3200,
        variavel: '',
      },
      {
        departamento: 'Departamento Administrativo',
        titulo: 'Supervisor Administrativo',
        min: 3500,
        medio: 4000,
        teto: 4500,
        variavel: '',
      },
      {
        departamento: 'Departamento Administrativo',
        titulo: 'Gerente Administrativo / Financeiro',
        min: 5500,
        medio: 6750,
        teto: 8000,
        variavel: '',
      },

      // TÉCNICO
      {
        departamento: 'Departamento Técnico',
        titulo: 'Auxiliar de Instalação 1',
        min: 1800,
        medio: 2000,
        teto: 2200,
        variavel: '',
      },
      {
        departamento: 'Departamento Técnico',
        titulo: 'Auxiliar de Instalação 2',
        min: 2200,
        medio: 2450,
        teto: 2700,
        variavel: '',
      },
      {
        departamento: 'Departamento Técnico',
        titulo: 'Estagiário Técnico em Eletrônica',
        min: 1200,
        medio: 1400,
        teto: 1600,
        variavel: '',
      },
      {
        departamento: 'Departamento Técnico',
        titulo: 'Técnico de Segurança Eletrônica júnior',
        min: 2600,
        medio: 2900,
        teto: 3200,
        variavel: '',
      },
      {
        departamento: 'Departamento Técnico',
        titulo: 'Técnico de Segurança Eletrônica pleno',
        min: 3200,
        medio: 3600,
        teto: 4000,
        variavel: '',
      },
      {
        departamento: 'Departamento Técnico',
        titulo: 'Técnico de Segurança Eletrônica sênior',
        min: 4000,
        medio: 4600,
        teto: 5200,
        variavel: '',
      },
      {
        departamento: 'Departamento Técnico',
        titulo: 'Supervisor Técnico',
        min: 4500,
        medio: 5000,
        teto: 5500,
        variavel: '',
      },
      {
        departamento: 'Departamento Técnico',
        titulo: 'Coordenador Técnico',
        min: 5500,
        medio: 6250,
        teto: 7000,
        variavel: '',
      },
      {
        departamento: 'Departamento Técnico',
        titulo: 'Gerente Técnico / Operacional',
        min: 7000,
        medio: 8500,
        teto: 10000,
        variavel: '',
      },

      // OPERACIONAL
      {
        departamento: 'Departamento Operacional',
        titulo: 'Operador de Monitoramento',
        min: 2000,
        medio: 2300,
        teto: 2600,
        variavel: '',
      },
      {
        departamento: 'Departamento Operacional',
        titulo: 'Operador de Portaria Remota',
        min: 1900,
        medio: 2150,
        teto: 2400,
        variavel: '',
      },
      {
        departamento: 'Departamento Operacional',
        titulo: 'Operador Líder de Monitoramento',
        min: 2500,
        medio: 2750,
        teto: 3000,
        variavel: '',
      },
      {
        departamento: 'Departamento Operacional',
        titulo: 'Supervisor de Monitoramento',
        min: 3200,
        medio: 3600,
        teto: 4000,
        variavel: '',
      },
      {
        departamento: 'Departamento Operacional',
        titulo: 'Porteiro Plantonista',
        min: 1800,
        medio: 2050,
        teto: 2300,
        variavel: '',
      },

      // COMERCIAL (fixo + variável)
      {
        departamento: 'Departamento Comercial',
        titulo: 'Consultor de Vendas',
        min: 2500,
        medio: 3000,
        teto: 3500,
        variavel: 'Comissão 1–3% sobre contrato',
      },
      {
        departamento: 'Departamento Comercial',
        titulo: 'Executivo de Vendas',
        min: 3500,
        medio: 4250,
        teto: 5000,
        variavel: 'Comissão 2–5%',
      },
      {
        departamento: 'Departamento Comercial',
        titulo: 'Gerente Comercial',
        min: 7000,
        medio: 8500,
        teto: 10000,
        variavel: 'Comissão sobre equipe 0,5–1% ou bônus por meta',
      },
    ]

    // 3. Atualizar de forma IDEMPOTENTE:
    // Identificado por departamento + título exato (não criar cargos novos)
    // Não sobrescrever valores já preenchidos manualmente pelo usuário: só preencher onde estiver zerado/vazio
    faixasSugeridas.forEach((f) => {
      try {
        const records = app.findRecordsByFilter(
          'rh_job_positions',
          'departamento = {:dept} && titulo = {:titulo}',
          '',
          1,
          0,
          { dept: f.departamento, titulo: f.titulo },
        )

        if (records && records.length > 0) {
          const record = records[0]
          let changed = false

          const currentPiso = Number(record.get('salario_piso') || 0)
          const currentTeto = Number(record.get('salario_teto') || 0)
          const currentMedio = Number(record.get('salario_medio') || 0)
          const currentVariavel = record.get('remuneracao_variavel') || ''
          const currentStatus = record.get('status_faixa') || ''

          // Apenas atualiza se piso e teto estiverem zerados ou se o médio não estiver preenchido
          if (currentPiso === 0) {
            record.set('salario_piso', f.min)
            changed = true
          }

          if (currentTeto === 0) {
            record.set('salario_teto', f.teto)
            changed = true
          }

          if (currentMedio === 0) {
            record.set('salario_medio', f.medio)
            changed = true
          }

          if (!currentVariavel && f.variavel) {
            record.set('remuneracao_variavel', f.variavel)
            changed = true
          }

          if (!currentStatus) {
            record.set('status_faixa', 'sugerida')
            changed = true
          }

          if (changed) {
            app.save(record)
          }
        }
      } catch (err) {
        console.log('Erro ao atualizar faixa do cargo ' + f.titulo + ':', err)
      }
    })
  },
  (app) => {
    // Reversão defensiva (opcional)
  },
)
