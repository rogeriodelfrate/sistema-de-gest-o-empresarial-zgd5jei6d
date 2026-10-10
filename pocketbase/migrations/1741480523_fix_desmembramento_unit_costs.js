/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    // Migration 1741480523:
    // Correção retroativa do custo unitário de itens desmembrados nas notas de compra 94441 e 94551 (DIPROSEG SP LTDA).
    // No desmembramento, o custo unitário deve ser dividido pelo fator de conversão (subtotal da linha / quantidade total de unidades desmembradas),
    // e não manter o valor do pacote original.
    // Produtos identificados com custo de pacote ao invés de unitário:
    // 1. Conector RJ45 Passante (id: 5gj7bq8f4d95ihn):
    //    Linha original: 3 pacotes com 100 peças = 300 unidades. Subtotal: R$ 140,10.
    //    Custo correto por unidade: 140.10 / 300 = R$ 0,4670 / un (estava R$ 46,701).
    //    Preço de venda com markup 1.5: R$ 0,70.
    // 2. Conector Emenda Gel (id: zq09juxgpwec73a):
    //    Linha original: 2 pacotes com 100 peças = 200 unidades. Subtotal: R$ 221,54.
    //    Custo correto por unidade: 221.54 / 200 = R$ 1,1077 / un (estava R$ 110,77).
    //    Preço de venda com markup 1.5: R$ 1,66.

    // 1. Corrigir produtos no catálogo
    try {
      const prodRJ45 = app.findRecordById('products', '5gj7bq8f4d95ihn')
      if (prodRJ45) {
        prodRJ45.set('custo_unitario', 0.467)
        prodRJ45.set('ultimo_preco_pago', 0.467)
        prodRJ45.set('preco_venda', 0.7)
        prodRJ45.set('unidade_medida', 'UN')
        prodRJ45.set('unidade_comercial', 'UN')
        app.save(prodRJ45)
      }
    } catch (err) {
      console.warn('[Migration 1741480523] Aviso ao atualizar produto RJ45:', err)
    }

    try {
      const prodEmendaGel = app.findRecordById('products', 'zq09juxgpwec73a')
      if (prodEmendaGel) {
        prodEmendaGel.set('custo_unitario', 1.1077)
        prodEmendaGel.set('ultimo_preco_pago', 1.1077)
        prodEmendaGel.set('preco_venda', 1.66)
        prodEmendaGel.set('unidade_medida', 'UN')
        prodEmendaGel.set('unidade_comercial', 'UN')
        app.save(prodEmendaGel)
      }
    } catch (err) {
      console.warn('[Migration 1741480523] Aviso ao atualizar produto Emenda Gel:', err)
    }

    // 2. Corrigir observações dos movimentos de estoque para registrar o custo unitário desmembrado
    try {
      const movRJ45 = app.findRecordById('stock_movements', 'kzixhfl7k18vhg3')
      if (movRJ45) {
        movRJ45.set(
          'observacoes',
          'Entrada NF-e 94441 (DIPROSEG SP LTDA) - Item: "CONECTOR RJ45 CAT6E PASSANTE PCT C 100" [Desmembrado: 3 UND x 100 = 300 un a R$ 0,4670/un]',
        )
        app.save(movRJ45)
      }
    } catch (err) {
      console.warn('[Migration 1741480523] Aviso ao atualizar movimento RJ45:', err)
    }

    try {
      const movEmendaGel = app.findRecordById('stock_movements', 'w2xzdlycteu710g')
      if (movEmendaGel) {
        movEmendaGel.set(
          'observacoes',
          'Entrada NF-e 94441 (DIPROSEG SP LTDA) - Item: "CONECTOR EMENDA GEL C 100" [Desmembrado: 2 PCT x 100 = 200 un a R$ 1,1077/un]',
        )
        app.save(movEmendaGel)
      }
    } catch (err) {
      console.warn('[Migration 1741480523] Aviso ao atualizar movimento Emenda Gel:', err)
    }

    // 3. Revisar quaisquer outros produtos cadastrados com código da nota ou descrição similar que possam ter ficado com custo antigo
    try {
      const prods = app.findRecordsByFilter(
        'products',
        'nome ~ "CONECTOR RJ45 CAT6E" || nome ~ "CONECTOR EMENDA GEL"',
      )
      for (const p of prods) {
        if (p.get('nome').includes('CONECTOR RJ45') && p.getFloat('custo_unitario') > 10) {
          p.set('custo_unitario', 0.467)
          p.set('ultimo_preco_pago', 0.467)
          p.set('preco_venda', 0.7)
          app.save(p)
        }
        if (p.get('nome').includes('EMENDA GEL') && p.getFloat('custo_unitario') > 10) {
          p.set('custo_unitario', 1.1077)
          p.set('ultimo_preco_pago', 1.1077)
          p.set('preco_venda', 1.66)
          app.save(p)
        }
      }
    } catch (err) {
      console.warn('[Migration 1741480523] Aviso na busca abrangente de produtos:', err)
    }
  },
  (app) => {
    // Revert
  },
)
