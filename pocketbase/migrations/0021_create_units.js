migrate(
  (app) => {
    // 1. Criar collection 'units' se não existir
    let unitsCol = null
    try {
      unitsCol = app.findCollectionByNameOrId('units')
    } catch (_) {
      // não existe, cria abaixo
    }

    if (!unitsCol) {
      const col = new Collection({
        name: 'units',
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
          },
          {
            name: 'sigla',
            type: 'text',
            required: false,
          },
          {
            name: 'ativo',
            type: 'bool',
            required: false,
          },
          {
            name: 'ordem',
            type: 'number',
            required: false,
          },
          {
            name: 'created',
            type: 'autodate',
            onCreate: true,
            onUpdate: false,
          },
          {
            name: 'updated',
            type: 'autodate',
            onCreate: true,
            onUpdate: true,
          },
        ],
        indexes: ['CREATE UNIQUE INDEX idx_units_nome ON units (nome)'],
      })
      app.save(col)
    }

    // 2. Popular seed mínimo de unidades
    const defaultUnits = [
      { nome: 'Unidade', sigla: 'un', ativo: true, ordem: 1 },
      { nome: 'Metro', sigla: 'm', ativo: true, ordem: 2 },
      { nome: 'Bobina', sigla: 'bobina', ativo: true, ordem: 3 },
      { nome: 'Pacote', sigla: 'pct', ativo: true, ordem: 4 },
      { nome: 'Caixa', sigla: 'cx', ativo: true, ordem: 5 },
      { nome: 'Par', sigla: 'par', ativo: true, ordem: 6 },
      { nome: 'Jogo', sigla: 'jg', ativo: true, ordem: 7 },
      { nome: 'Rolo', sigla: 'rolo', ativo: true, ordem: 8 },
      { nome: 'Quilograma', sigla: 'kg', ativo: true, ordem: 9 },
      { nome: 'Litro', sigla: 'L', ativo: true, ordem: 10 },
      { nome: 'Peça', sigla: 'pç', ativo: true, ordem: 11 },
      { nome: 'Metro Quadrado', sigla: 'm²', ativo: true, ordem: 12 },
      { nome: 'Hora', sigla: 'h', ativo: true, ordem: 13 },
      { nome: 'Dia', sigla: 'dia', ativo: true, ordem: 14 },
      { nome: 'Mês', sigla: 'mês', ativo: true, ordem: 15 },
      { nome: 'Serviço', sigla: 'sv', ativo: true, ordem: 16 },
    ]

    for (const u of defaultUnits) {
      try {
        const existing = app.findFirstRecordByData('units', 'nome', u.nome)
        if (!existing) {
          const unitsCollection = app.findCollectionByNameOrId('units')
          const rec = new Record(unitsCollection)
          rec.set('nome', u.nome)
          rec.set('sigla', u.sigla)
          rec.set('ativo', u.ativo)
          rec.set('ordem', u.ordem)
          app.save(rec)
        }
      } catch (_) {
        try {
          const unitsCollection = app.findCollectionByNameOrId('units')
          const rec = new Record(unitsCollection)
          rec.set('nome', u.nome)
          rec.set('sigla', u.sigla)
          rec.set('ativo', u.ativo)
          rec.set('ordem', u.ordem)
          app.save(rec)
        } catch (e2) {
          console.log('Erro ao criar seed de unidade:', e2)
        }
      }
    }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('units')
      app.delete(col)
    } catch (_) {}
  },
)
