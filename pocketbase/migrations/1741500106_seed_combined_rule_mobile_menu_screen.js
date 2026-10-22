migrate(
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('combined_rules')
      if (!col) return

      let record
      try {
        record = app.findFirstRecordByFilter(
          'combined_rules',
          'slug = "tela-inicial-mobile-menu-inteiro"',
        )
      } catch (e) {
        // não existe ainda
      }

      const ruleData = {
        titulo:
          'Tela inicial no celular: Menu em tela cheia com botões largos, barra superior com logo oficial e sem gaveta de meia tela inicial',
        descricao:
          'No celular (< 1024px), ao entrar no sistema ou após o login (rota raiz autenticada), a PRIMEIRA tela é um menu em tela cheia ocupando a largura total, composto por botões largos de altura confortável (mínimo 56px) em coluna única no padrão ergonômico do sistema. No topo, barra com o logo oficial da empresa em miniatura à esquerda e nome "RD Gestão". Ao tocar num item, navega normalmente. O menu em gaveta (overlay lateral) permanece nas telas internas para troca rápida de módulo; telas de desktop (≥ 1024px) e rotas internas permanecem 100% intocadas.',
        status: 'ativo',
        categoria: 'Ergonomia & Mobile',
        observacao_pendente:
          'Implementado na rota /inicio com botões ergonômicos seguindo a ordem acordada (Dashboard fixo no topo, Configurações fixo na base, demais alfabéticos, Sobre o Sistema no rodapé). Barra do topo no mobile também traz link direto de volta ao Menu.',
        ordem: 23,
        slug: 'tela-inicial-mobile-menu-inteiro',
      }

      if (record) {
        record.set('titulo', ruleData.titulo)
        record.set('descricao', ruleData.descricao)
        record.set('status', ruleData.status)
        record.set('categoria', ruleData.categoria)
        record.set('observacao_pendente', ruleData.observacao_pendente)
        record.set('ordem', ruleData.ordem)
        app.save(record)
      } else {
        const newRec = new Record(col, ruleData)
        app.save(newRec)
      }
    } catch (err) {
      console.log('Erro ao semear regra combinada tela-inicial-mobile-menu-inteiro:', err)
    }
  },
  (app) => {
    try {
      const record = app.findFirstRecordByFilter(
        'combined_rules',
        'slug = "tela-inicial-mobile-menu-inteiro"',
      )
      if (record) {
        app.delete(record)
      }
    } catch (e) {
      // ignora se não encontrar
    }
  },
)
