migrate(
  (app) => {
    // 1. Restaurar unidade_medida para os produtos que tinham valores antigos ou defaults
    app
      .db()
      .newQuery(
        "UPDATE products SET unidade_medida = 'UN' WHERE (unidade_medida IS NULL OR unidade_medida = '') AND tipo = 'Produto'",
      )
      .execute()
    app
      .db()
      .newQuery(
        "UPDATE products SET unidade_medida = 'SERVIÇO' WHERE (unidade_medida IS NULL OR unidade_medida = '') AND tipo = 'Serviço'",
      )
      .execute()

    // 2. Garantir que a collection units possua todas as unidades usuais
    const unitsCollection = app.findCollectionByNameOrId('units')
    const defaults = [
      { nome: 'Unidade', sigla: 'UN', ordem: 1 },
      { nome: 'Peça', sigla: 'Pç', ordem: 2 },
      { nome: 'Metro', sigla: 'M', ordem: 3 },
      { nome: 'Caixa', sigla: 'CX', ordem: 4 },
      { nome: 'Barra', sigla: 'BR', ordem: 5 },
      { nome: 'Quilograma', sigla: 'KG', ordem: 6 },
      { nome: 'Metro Quadrado', sigla: 'M²', ordem: 7 },
      { nome: 'Hora', sigla: 'H', ordem: 8 },
      { nome: 'Dia', sigla: 'DIA', ordem: 9 },
      { nome: 'Mês', sigla: 'MÊS', ordem: 10 },
      { nome: 'Serviço', sigla: 'SERVIÇO', ordem: 11 },
      { nome: 'Bobina', sigla: 'BOBINA', ordem: 12 },
      { nome: 'Pacote', sigla: 'PCT', ordem: 13 },
      { nome: 'Rolo', sigla: 'ROLO', ordem: 14 },
      { nome: 'Par', sigla: 'PAR', ordem: 15 },
      { nome: 'Jogo', sigla: 'JG', ordem: 16 },
      { nome: 'Litro', sigla: 'L', ordem: 17 },
    ]

    for (const d of defaults) {
      try {
        app.findFirstRecordByData('units', 'nome', d.nome)
      } catch (_) {
        try {
          const rec = new Record(unitsCollection)
          rec.set('nome', d.nome)
          rec.set('sigla', d.sigla)
          rec.set('ativo', true)
          rec.set('ordem', d.ordem)
          app.save(rec)
        } catch (_) {}
      }
    }
  },
  (app) => {},
)
