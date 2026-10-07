migrate((app) => {
  // 1. Criar collection 'systems' se não existir
  let systemsCol = null
  try {
    systemsCol = app.findCollectionByNameOrId('systems')
  } catch (_) {
    // não existe, cria abaixo
  }

  if (!systemsCol) {
    const col = new Collection({
      name: 'systems',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'nome',
          type: 'text',
          required: true,
          system: false,
        },
        {
          name: 'descricao',
          type: 'text',
          required: false,
          system: false,
        },
        {
          name: 'cor',
          type: 'text',
          required: false,
          system: false,
        },
        {
          name: 'ativo',
          type: 'bool',
          required: false,
          system: false,
        },
        {
          name: 'ordem',
          type: 'number',
          required: false,
          system: false,
        },
      ],
      indexes: ['CREATE UNIQUE INDEX idx_systems_nome ON systems (nome)'],
    })
    app.save(col)
  }

  // 2. Criar collection 'environments' se não existir
  let envsCol = null
  try {
    envsCol = app.findCollectionByNameOrId('environments')
  } catch (_) {
    // não existe, cria abaixo
  }

  if (!envsCol) {
    const col = new Collection({
      name: 'environments',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'nome',
          type: 'text',
          required: true,
          system: false,
        },
        {
          name: 'descricao',
          type: 'text',
          required: false,
          system: false,
        },
        {
          name: 'tipo',
          type: 'text',
          required: false,
          system: false,
        },
        {
          name: 'ordem',
          type: 'number',
          required: false,
          system: false,
        },
      ],
      indexes: ['CREATE UNIQUE INDEX idx_environments_nome ON environments (nome)'],
    })
    app.save(col)
  }

  // 3. Adicionar campo 'system_id' em product_subgroups se não existir
  try {
    const subCol = app.findCollectionByNameOrId('product_subgroups')
    const hasSystemId = subCol.fields.find((f) => f.name === 'system_id')
    if (!hasSystemId) {
      subCol.fields.add(
        new Field({
          name: 'system_id',
          type: 'relation',
          required: false,
          system: false,
          collectionId: app.findCollectionByNameOrId('systems').id,
          cascadeDelete: false,
          maxSelect: 1,
        }),
      )
      app.save(subCol)
    }
  } catch (err) {
    console.log('product_subgroups field check error:', err)
  }

  // 4. Adicionar campos 'sistema_id' e 'sistema_nome' em quote_items se não existirem
  try {
    const quoteItemsCol = app.findCollectionByNameOrId('quote_items')
    const hasSistemaId = quoteItemsCol.fields.find((f) => f.name === 'sistema_id')
    if (!hasSistemaId) {
      quoteItemsCol.fields.add(
        new Field({
          name: 'sistema_id',
          type: 'relation',
          required: false,
          system: false,
          collectionId: app.findCollectionByNameOrId('systems').id,
          cascadeDelete: false,
          maxSelect: 1,
        }),
      )
    }
    const hasSistemaNome = quoteItemsCol.fields.find((f) => f.name === 'sistema_nome')
    if (!hasSistemaNome) {
      quoteItemsCol.fields.add(
        new Field({
          name: 'sistema_nome',
          type: 'text',
          required: false,
          system: false,
        }),
      )
    }
    app.save(quoteItemsCol)
  } catch (err) {
    console.log('quote_items fields check error:', err)
  }

  // 5. Seeds essenciais de Sistemas (apenas se não existirem)
  const defaultSystems = [
    {
      nome: 'CFTV',
      cor: '#0284c7',
      descricao: 'Circuito Fechado de Televisão, câmeras, gravadores e monitoramento de imagem',
      ordem: 1,
    },
    {
      nome: 'Alarme',
      cor: '#0F766E',
      descricao: 'Centrais de intrusão, sensores, sirenes e teclados',
      ordem: 2,
    },
    {
      nome: 'Controle de Acesso',
      cor: '#6366f1',
      descricao: 'Catracas, biometrias, cartões RFID, fechaduras eletroímã e botoeiras',
      ordem: 3,
    },
    {
      nome: 'Cerca Elétrica',
      cor: '#f59e0b',
      descricao: 'Eletrificadores, hastes, fios de inox e isoladores perimetrais',
      ordem: 4,
    },
    {
      nome: 'Interfonia',
      cor: '#8b5cf6',
      descricao: 'Porteiros eletrônicos residenciais e condominiais, vídeo-porteiro e ramais',
      ordem: 5,
    },
    {
      nome: 'Rede e Dados',
      cor: '#10b981',
      descricao: 'Roteadores, switches, cabeamento estruturado e fibra óptica',
      ordem: 6,
    },
    {
      nome: 'Incêndio',
      cor: '#ef4444',
      descricao: 'Centrais de detecção, acionadores manuais e sinalizadores',
      ordem: 7,
    },
    {
      nome: 'Elétrica e Automação',
      cor: '#64748b',
      descricao: 'Quadros, iluminação de emergência e automação predial',
      ordem: 8,
    },
  ]

  for (const sys of defaultSystems) {
    try {
      const existing = app.findFirstRecordByData('systems', 'nome', sys.nome)
      if (!existing) {
        const sysCol = app.findCollectionByNameOrId('systems')
        const rec = new Record(sysCol)
        rec.set('nome', sys.nome)
        rec.set('cor', sys.cor)
        rec.set('descricao', sys.descricao)
        rec.set('ordem', sys.ordem)
        rec.set('ativo', true)
        app.save(rec)
      }
    } catch (_) {
      try {
        const sysCol = app.findCollectionByNameOrId('systems')
        const rec = new Record(sysCol)
        rec.set('nome', sys.nome)
        rec.set('cor', sys.cor)
        rec.set('descricao', sys.descricao)
        rec.set('ordem', sys.ordem)
        rec.set('ativo', true)
        app.save(rec)
      } catch (e2) {}
    }
  }

  // 6. Seeds essenciais de Ambientes padrão
  const defaultEnvironments = [
    { nome: 'Geral', ordem: 1 },
    { nome: 'Portaria', ordem: 2 },
    { nome: 'Entrada Social', ordem: 3 },
    { nome: 'Entrada de Serviços', ordem: 4 },
    { nome: 'Garagem / Subsolo', ordem: 5 },
    { nome: 'Perímetro Externo', ordem: 6 },
    { nome: 'Recepção', ordem: 7 },
    { nome: 'Hall dos Elevadores', ordem: 8 },
    { nome: 'Área Técnica / CPD', ordem: 9 },
    { nome: 'Área de Lazer', ordem: 10 },
  ]

  for (const env of defaultEnvironments) {
    try {
      const existing = app.findFirstRecordByData('environments', 'nome', env.nome)
      if (!existing) {
        const envCol = app.findCollectionByNameOrId('environments')
        const rec = new Record(envCol)
        rec.set('nome', env.nome)
        rec.set('ordem', env.ordem)
        app.save(rec)
      }
    } catch (_) {
      try {
        const envCol = app.findCollectionByNameOrId('environments')
        const rec = new Record(envCol)
        rec.set('nome', env.nome)
        rec.set('ordem', env.ordem)
        app.save(rec)
      } catch (e2) {}
    }
  }
})
