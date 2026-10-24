/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    const collection = app.findCollectionByNameOrId('combined_rules')

    let existing = null
    try {
      existing = app.findFirstRecordByFilter(
        'combined_rules',
        "slug = 'ergonomia-mobile-global' || titulo ~ 'Ergonomia mobile global'",
      )
    } catch (e) {
      existing = null
    }

    if (!existing) {
      const record = new Record(collection, {
        slug: 'ergonomia-mobile-global',
        categoria: 'Geral',
        titulo:
          'Ergonomia mobile global: fonte ≥16px, alvos ≥48px, menos informação por tela com rolagem vertical; Enter nunca envia — só o botão de enviar',
        descricao:
          'Padrão de ergonomia mobile (<1024px) aplicado em todos os módulos do sistema: tipografia legível sem necessidade de zoom em campo (corpo ≥16px, evitando auto-zoom no iOS, labels ≥14-15px, títulos de cards destacados), botões e alvos de toque grandes (≥48-56px), selects, inputs e checkboxes/radios com área tátil confortável, baixa densidade com hierarquia prioritária no topo e rolagem vertical empilhada. Desativação do envio por tecla Enter em campos de texto/formulários (Enter sempre quebra linha ou não submete acidentalmente; envio exclusivo via botão). Desktop (≥1024px) 100% preservado.',
        status: 'ativo',
        ordem: 27,
        data_registro: '2025-03-09 12:00:00.000Z',
        data_ultima_atualizacao: '2025-03-09 12:00:00.000Z',
      })
      app.save(record)
    }
  },
  (app) => {
    try {
      const record = app.findFirstRecordByFilter(
        'combined_rules',
        "slug = 'ergonomia-mobile-global'",
      )
      if (record) {
        app.delete(record)
      }
    } catch (e) {
      // ignore
    }
  },
)
