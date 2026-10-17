migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('pricing_settings')

    // 1. Adicionar campos de cadeias separadas para Produtos e Serviços
    if (!col.fields.getByName('componentes_produtos')) {
      col.fields.add(new JSONField({ name: 'componentes_produtos' }))
    }
    if (!col.fields.getByName('componentes_servicos')) {
      col.fields.add(new JSONField({ name: 'componentes_servicos' }))
    }

    // 2. Quadro analítico de taxa sugerida separado para produtos e serviços
    if (!col.fields.getByName('custo_pessoal_produtos_anual')) {
      col.fields.add(new NumberField({ name: 'custo_pessoal_produtos_anual' }))
    }
    if (!col.fields.getByName('custo_pessoal_servicos_anual')) {
      col.fields.add(new NumberField({ name: 'custo_pessoal_servicos_anual' }))
    }

    app.save(col)

    // 3. Backfill no registro singleton default
    try {
      const rec = app.findFirstRecordByData('pricing_settings', 'singleton_key', 'default')
      if (rec) {
        // Produtos: Não incide custo de pessoal técnico (apenas administrativo)
        const compsProdutos = [
          {
            id: 'prod-imposto',
            nome: 'Impostos sobre Venda de Produtos (ICMS / CBS / IBS)',
            percentual: 12.0,
            habilitado: true,
            ordem: 1,
            tipo: 'imposto',
            incide_departamentos: false,
          },
          {
            id: 'prod-taxa-adm',
            nome: 'Taxa Administrativa (Estrutura / Operação)',
            percentual: 12.0,
            habilitado: true,
            ordem: 2,
            tipo: 'taxa_adm',
            incide_departamentos: true,
          },
          {
            id: 'prod-comissao',
            nome: 'Comissão Comercial / Vendas de Produtos',
            percentual: 4.0,
            habilitado: true,
            ordem: 3,
            tipo: 'comissao',
            incide_departamentos: false,
          },
          {
            id: 'prod-margem',
            nome: 'Margem de Lucro Líquida Alvo (Produtos)',
            percentual: 20.0,
            habilitado: true,
            ordem: 4,
            tipo: 'margem',
            incide_departamentos: false,
          },
        ]

        // Serviços: Incide salários operacionais/técnicos + administrativos
        const compsServicos = [
          {
            id: 'serv-imposto',
            nome: 'Impostos sobre Serviços (ISS / CBS / IBS)',
            percentual: 8.5,
            habilitado: true,
            ordem: 1,
            tipo: 'imposto',
            incide_departamentos: false,
          },
          {
            id: 'serv-taxa-adm',
            nome: 'Taxa Administrativa e Operacional (Técnicos + Adm)',
            percentual: 18.0,
            habilitado: true,
            ordem: 2,
            tipo: 'taxa_adm',
            incide_departamentos: true,
          },
          {
            id: 'serv-comissao',
            nome: 'Comissão Comercial / Vendas de Serviços',
            percentual: 5.0,
            habilitado: true,
            ordem: 3,
            tipo: 'comissao',
            incide_departamentos: false,
          },
          {
            id: 'serv-margem',
            nome: 'Margem de Lucro Líquida Alvo (Serviços)',
            percentual: 23.0,
            habilitado: true,
            ordem: 4,
            tipo: 'margem',
            incide_departamentos: false,
          },
        ]

        if (!rec.get('componentes_produtos')) {
          rec.set('componentes_produtos', compsProdutos)
        }
        if (!rec.get('componentes_servicos')) {
          rec.set('componentes_servicos', compsServicos)
        }
        if (!rec.get('custo_pessoal_produtos_anual')) {
          // Apenas pessoal administrativo (ex: R$ 120.000)
          rec.set('custo_pessoal_produtos_anual', 120000)
        }
        if (!rec.get('custo_pessoal_servicos_anual')) {
          // Pessoal técnico + administrativo (ex: R$ 360.000)
          rec.set('custo_pessoal_servicos_anual', 360000)
        }

        app.save(rec)
      }
    } catch (err) {
      console.log('Aviso ao inicializar componentes_produtos e componentes_servicos:', err)
    }
  },
  (app) => {
    // Reverter
    try {
      const col = app.findCollectionByNameOrId('pricing_settings')
      if (col.fields.getByName('componentes_produtos')) {
        col.fields.removeByName('componentes_produtos')
      }
      if (col.fields.getByName('componentes_servicos')) {
        col.fields.removeByName('componentes_servicos')
      }
      app.save(col)
    } catch (_) {}
  },
)
