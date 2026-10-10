migrate(
  (app) => {
    // Migration 1741480528:
    // Remove os 2 itens de demonstração/teste antigos do catálogo (PRO-0001 e PRO-0002)
    // e todos os seus movimentos de estoque correspondentes, conforme solicitado pelo usuário.
    // Esses itens geravam alertas de "abaixo do mínimo" indevidos.

    const targetProductCodes = ['PRO-0001', 'PRO-0002']
    const targetProductIds = ['itmr4vkmemwukza', '1nnyztsef6mfk56']

    // 1. Apagar movimentos de estoque vinculados a esses produtos
    try {
      app
        .db()
        .newQuery(
          `DELETE FROM stock_movements WHERE produto IN ('itmr4vkmemwukza', '1nnyztsef6mfk56')`,
        )
        .execute()
      console.log('Movimentos de estoque dos itens PRO-0001 e PRO-0002 excluídos com sucesso.')
    } catch (err) {
      console.warn('Erro ao excluir movimentos de estoque via SQL:', err)
    }

    // 2. Apagar os produtos do catálogo se existirem por ID ou Código
    for (const id of targetProductIds) {
      try {
        const prod = app.findFirstRecordByData('products', 'id', id)
        if (prod) {
          app.delete(prod)
          console.log(`Produto ${id} (${prod.getString('codigo')}) excluído do catálogo.`)
        }
      } catch (_) {
        // Já não existe por ID
      }
    }

    for (const code of targetProductCodes) {
      try {
        const prod = app.findFirstRecordByData('products', 'codigo', code)
        if (prod) {
          app.delete(prod)
          console.log(`Produto com código ${code} excluído do catálogo.`)
        }
      } catch (_) {
        // Já não existe por código
      }
    }
  },
  (app) => {
    // down migration: produtos de teste não precisam ser recriados
  },
)
