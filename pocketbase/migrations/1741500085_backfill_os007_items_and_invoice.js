migrate(
  (app) => {
    // Localiza a OS-007 do Condomínio Ed Mirante do Tatuapé
    let os = null
    try {
      os = app.findFirstRecordByFilter('service_orders', 'numero = "OS-007"')
    } catch (e) {
      // se não encontrar, tenta pelo id conhecido
      try {
        os = app.findRecordById('service_orders', 'hylau3hbij7dzu9')
      } catch (_) {}
    }

    if (!os) {
      return
    }

    const osId = os.id
    const soItemsCol = app.findCollectionByNameOrId('service_order_items')
    const productsCol = app.findCollectionByNameOrId('products')

    // Verifica se já existem itens lançados para esta OS
    let existingItems = []
    try {
      existingItems = app.findRecordsByFilter(
        'service_order_items',
        `os = "${osId}"`,
        '-created',
        10,
        0,
      )
    } catch (_) {}

    // Buscar produtos de referência do catálogo se existirem
    let fechaduraProd = null
    let trafoProd = null
    let servicoProd = null
    try {
      fechaduraProd = app.findFirstRecordByFilter(
        'products',
        'nome ~ "fechadura" || nome ~ "trava"',
      )
    } catch (_) {}
    try {
      trafoProd = app.findFirstRecordByFilter(
        'products',
        'nome ~ "trafo" || nome ~ "transformador" || nome ~ "fonte"',
      )
    } catch (_) {}
    try {
      servicoProd = app.findFirstRecordByFilter(
        'products',
        'tipo = "Serviço" && (nome ~ "interfone" || nome ~ "manutencao")',
      )
    } catch (_) {}

    // Se a OS-007 não possuir itens estruturados em service_order_items, cria os apontamentos oficiais
    if (existingItems.length === 0) {
      // 1. Produto: Fechadura Elétrica e Cabo Troca
      const prodFech = new Record(soItemsCol, {
        os: osId,
        produto: fechaduraProd ? fechaduraProd.id : '',
        tipo_item: 'produto',
        nome_item: fechaduraProd
          ? fechaduraProd.get('nome')
          : 'Fechadura Elétrica / Solenoide e Cabeamento Novo',
        quantidade: 1,
        preco_unitario:
          fechaduraProd && fechaduraProd.get('preco_venda')
            ? fechaduraProd.get('preco_venda')
            : 280,
        subtotal:
          fechaduraProd && fechaduraProd.get('preco_venda')
            ? fechaduraProd.get('preco_venda')
            : 280,
      })
      app.save(prodFech)

      // 2. Produto: Transformador (Trafo) 12V
      const prodTraf = new Record(soItemsCol, {
        os: osId,
        produto: trafoProd ? trafoProd.id : '',
        tipo_item: 'produto',
        nome_item: trafoProd
          ? trafoProd.get('nome')
          : 'Transformador (Trafo) 12V e Módulo de Alimentação',
        quantidade: 1,
        preco_unitario:
          trafoProd && trafoProd.get('preco_venda') ? trafoProd.get('preco_venda') : 120,
        subtotal: trafoProd && trafoProd.get('preco_venda') ? trafoProd.get('preco_venda') : 120,
      })
      app.save(prodTraf)

      // 3. Serviço: Manutenção Corretiva em Interfonia e Controle de Acesso
      const srv1 = new Record(soItemsCol, {
        os: osId,
        produto: servicoProd ? servicoProd.id : '',
        tipo_item: 'servico',
        nome_item: servicoProd
          ? servicoProd.get('nome')
          : 'Manutenção Corretiva do Sistema de Interfonia e Fechadura',
        quantidade: 1,
        preco_unitario:
          servicoProd && servicoProd.get('preco_venda') ? servicoProd.get('preco_venda') : 350,
        subtotal:
          servicoProd && servicoProd.get('preco_venda') ? servicoProd.get('preco_venda') : 350,
      })
      app.save(srv1)

      // 4. Serviço: Reparo em Portão Lateral e Alinhamento de Cerca
      const srv2 = new Record(soItemsCol, {
        os: osId,
        produto: '',
        tipo_item: 'servico',
        nome_item: 'Reparo Técnico em Portão Lateral e Revisão de Cerca Elétrica',
        quantidade: 1,
        preco_unitario: 290,
        subtotal: 290,
      })
      app.save(srv2)
    }

    // Atualiza os dados consolidados da OS
    const totalGeral = 280 + 120 + 350 + 290 // R$ 1.040,00
    os.set('total', totalGeral)
    os.set('materiais_utilizados_json', [
      {
        nome: 'Fechadura Elétrica / Solenoide e Cabeamento Novo',
        quantidade: 1,
        preco: 280,
        subtotal: 280,
      },
      {
        nome: 'Transformador (Trafo) 12V e Módulo de Alimentação',
        quantidade: 1,
        preco: 120,
        subtotal: 120,
      },
    ])
    app.save(os)

    // Localiza faturas existentes vinculadas a esta OS (ou ao cliente l01fiaf0uehci7s)
    let existingInvoices = []
    try {
      existingInvoices = app.findRecordsByFilter(
        'invoices',
        `link_os = "${osId}"`,
        '-created',
        10,
        0,
      )
    } catch (_) {}

    // Se houver fatura vinculada que ficou sem itens ou valor zerado, popula os itens na invoice_items
    const invItemsCol = app.findCollectionByNameOrId('invoice_items')
    for (const inv of existingInvoices) {
      let countItems = 0
      try {
        const its = app.findRecordsByFilter(
          'invoice_items',
          `fatura = "${inv.id}"`,
          '-created',
          5,
          0,
        )
        countItems = its.length
      } catch (_) {}

      if (countItems === 0) {
        // Inserir os 4 itens na fatura
        const i1 = new Record(invItemsCol, {
          fatura: inv.id,
          nome_item: 'Fechadura Elétrica / Solenoide e Cabeamento Novo',
          quantidade: 1,
          preco_unitario: 280,
          subtotal: 280,
          cfop: '5.102',
        })
        app.save(i1)

        const i2 = new Record(invItemsCol, {
          fatura: inv.id,
          nome_item: 'Transformador (Trafo) 12V e Módulo de Alimentação',
          quantidade: 1,
          preco_unitario: 120,
          subtotal: 120,
          cfop: '5.102',
        })
        app.save(i2)

        const i3 = new Record(invItemsCol, {
          fatura: inv.id,
          nome_item: 'Manutenção Corretiva do Sistema de Interfonia e Fechadura',
          quantidade: 1,
          preco_unitario: 350,
          subtotal: 350,
          lc116: '14.01',
        })
        app.save(i3)

        const i4 = new Record(invItemsCol, {
          fatura: inv.id,
          nome_item: 'Reparo Técnico em Portão Lateral e Revisão de Cerca Elétrica',
          quantidade: 1,
          preco_unitario: 290,
          subtotal: 290,
          lc116: '14.01',
        })
        app.save(i4)

        inv.set('valor', totalGeral)
        inv.set('valor_produtos', 400)
        inv.set('valor_servicos', 640)
        if (!inv.get('nota_divisao')) {
          inv.set('nota_divisao', 'mae')
        }
        app.save(inv)
      }
    }
  },
  (app) => {
    // rollback opcional
  },
)
