migrate(
  (app) => {
    // 1. Expandir collection products com campos de tempo e estrutura de execução
    const productsCol = app.findCollectionByNameOrId('products')
    if (!productsCol.fields.getByName('tempo_execucao_horas')) {
      productsCol.fields.add(new NumberField({ name: 'tempo_execucao_horas' }))
    }
    if (!productsCol.fields.getByName('estrutura_execucao')) {
      productsCol.fields.add(
        new SelectField({
          name: 'estrutura_execucao',
          values: [
            '1 técnico',
            '1 técnico + 1 auxiliar',
            '2 técnicos',
            '1 técnico + 2 auxiliares',
            '2 técnicos + 2 auxiliares',
          ],
          maxSelect: 1,
        }),
      )
    }
    if (!productsCol.fields.getByName('custo_materiais')) {
      productsCol.fields.add(new NumberField({ name: 'custo_materiais' }))
    }
    if (!productsCol.fields.getByName('custo_mao_de_obra')) {
      productsCol.fields.add(new NumberField({ name: 'custo_mao_de_obra' }))
    }
    app.save(productsCol)

    // 2. Expandir collection pricing_settings com salários de referência e parâmetros de faixas do Simples
    const pricingCol = app.findCollectionByNameOrId('pricing_settings')
    if (!pricingCol.fields.getByName('salario_ref_tecnico')) {
      pricingCol.fields.add(new NumberField({ name: 'salario_ref_tecnico' }))
    }
    if (!pricingCol.fields.getByName('salario_ref_auxiliar')) {
      pricingCol.fields.add(new NumberField({ name: 'salario_ref_auxiliar' }))
    }
    if (!pricingCol.fields.getByName('encargos_medios_folha_percentual')) {
      pricingCol.fields.add(new NumberField({ name: 'encargos_medios_folha_percentual' }))
    }
    // Tabelas editáveis de faixas do Simples Nacional { limite_superior, aliquota, deducao }
    if (!pricingCol.fields.getByName('simples_faixas_produtos')) {
      pricingCol.fields.add(new JSONField({ name: 'simples_faixas_produtos' }))
    }
    if (!pricingCol.fields.getByName('simples_faixas_servicos')) {
      pricingCol.fields.add(new JSONField({ name: 'simples_faixas_servicos' }))
    }
    // Dados consolidados do último cálculo de Simples
    if (!pricingCol.fields.getByName('simples_rbt12_atual')) {
      pricingCol.fields.add(new NumberField({ name: 'simples_rbt12_atual' }))
    }
    if (!pricingCol.fields.getByName('simples_faixa_aplicada_produtos')) {
      pricingCol.fields.add(new TextField({ name: 'simples_faixa_aplicada_produtos' }))
    }
    if (!pricingCol.fields.getByName('simples_faixa_aplicada_servicos')) {
      pricingCol.fields.add(new TextField({ name: 'simples_faixa_aplicada_servicos' }))
    }
    if (!pricingCol.fields.getByName('simples_aliquota_produtos')) {
      pricingCol.fields.add(new NumberField({ name: 'simples_aliquota_produtos' }))
    }
    if (!pricingCol.fields.getByName('simples_aliquota_servicos')) {
      pricingCol.fields.add(new NumberField({ name: 'simples_aliquota_servicos' }))
    }
    if (!pricingCol.fields.getByName('simples_ultimo_calculo')) {
      pricingCol.fields.add(new TextField({ name: 'simples_ultimo_calculo' }))
    }
    if (!pricingCol.fields.getByName('simples_mes_vigente')) {
      pricingCol.fields.add(new TextField({ name: 'simples_mes_vigente' }))
    }
    app.save(pricingCol)

    // 3. Criar collection hr_provisions para registrar snapshots mensais de férias e 13º
    let hrProvisionsCol = null
    try {
      hrProvisionsCol = app.findCollectionByNameOrId('hr_provisions')
    } catch (_) {
      hrProvisionsCol = null
    }

    if (!hrProvisionsCol) {
      hrProvisionsCol = new Collection({
        name: 'hr_provisions',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: "@request.auth.id != ''",
        fields: [
          { name: 'mes_ano', type: 'text', required: true }, // ex: "2026-10"
          { name: 'data_referencia', type: 'date' },
          { name: 'total_funcionarios_ativos', type: 'number' },
          { name: 'total_folha_mensal', type: 'number' },
          { name: 'total_provisao_ferias', type: 'number' },
          { name: 'total_provisao_13', type: 'number' },
          { name: 'total_geral_provisao', type: 'number' },
          { name: 'detalhes_funcionarios', type: 'json' },
          { name: 'registrado_por_id', type: 'text' },
          { name: 'registrado_por_nome', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE UNIQUE INDEX idx_hr_provisions_mes_ano ON hr_provisions (mes_ano)',
          'CREATE INDEX idx_hr_provisions_data ON hr_provisions (data_referencia)',
        ],
      })
      app.save(hrProvisionsCol)
    }

    // 4. Criar collection simples_history para auditoria e histórico de alíquotas mensais do Simples
    let simplesHistoryCol = null
    try {
      simplesHistoryCol = app.findCollectionByNameOrId('simples_history')
    } catch (_) {
      simplesHistoryCol = null
    }

    if (!simplesHistoryCol) {
      simplesHistoryCol = new Collection({
        name: 'simples_history',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: "@request.auth.id != ''",
        fields: [
          { name: 'mes_competencia', type: 'text', required: true }, // ex: "2026-10"
          { name: 'data_calculo', type: 'date' },
          { name: 'rbt12', type: 'number' },
          { name: 'faixa_produtos', type: 'text' },
          { name: 'aliquota_produtos', type: 'number' },
          { name: 'faixa_servicos', type: 'text' },
          { name: 'aliquota_servicos', type: 'number' },
          { name: 'faturamento_12m_detalhe', type: 'json' },
          { name: 'origem_calculo', type: 'text' }, // 'cron_mensal' | 'manual_painel' | 'on_demand_view'
          { name: 'itens_recalculados', type: 'number' },
          { name: 'executado_por', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE UNIQUE INDEX idx_simples_history_mes ON simples_history (mes_competencia)',
          'CREATE INDEX idx_simples_history_data ON simples_history (data_calculo)',
        ],
      })
      app.save(simplesHistoryCol)
    }

    // 5. Inicializar defaults no registro singleton default de pricing_settings
    try {
      const rec = app.findFirstRecordByData('pricing_settings', 'singleton_key', 'default')
      if (rec) {
        if (!rec.get('salario_ref_tecnico')) {
          rec.set('salario_ref_tecnico', 3500)
        }
        if (!rec.get('salario_ref_auxiliar')) {
          rec.set('salario_ref_auxiliar', 2200)
        }
        if (!rec.get('encargos_medios_folha_percentual')) {
          rec.set('encargos_medios_folha_percentual', 70)
        }

        // Faixas reais oficiais do Simples Nacional:
        // Anexo I - Comércio (Produtos):
        // 1ª Faixa: até 180.000,00 -> Alíq 4.00% -> Ded R$ 0,00
        // 2ª Faixa: de 180.000,01 a 360.000,00 -> Alíq 7.30% -> Ded R$ 5.940,00
        // 3ª Faixa: de 360.000,01 a 720.000,00 -> Alíq 9.50% -> Ded R$ 13.860,00
        // 4ª Faixa: de 720.000,01 a 1.800.000,00 -> Alíq 10.70% -> Ded R$ 22.500,00
        // 5ª Faixa: de 1.800.000,01 a 3.600.000,00 -> Alíq 14.30% -> Ded R$ 87.300,00
        // 6ª Faixa: de 3.600.000,01 a 4.800.000,00 -> Alíq 19.00% -> Ded R$ 378.000,00
        const defaultFaixasProdutos = [
          { faixa: 1, limite_superior: 180000, aliquota: 4.0, deducao: 0 },
          { faixa: 2, limite_superior: 360000, aliquota: 7.3, deducao: 5940 },
          { faixa: 3, limite_superior: 720000, aliquota: 9.5, deducao: 13860 },
          { faixa: 4, limite_superior: 1800000, aliquota: 10.7, deducao: 22500 },
          { faixa: 5, limite_superior: 3600000, aliquota: 14.3, deducao: 87300 },
          { faixa: 6, limite_superior: 4800000, aliquota: 19.0, deducao: 378000 },
        ]

        // Anexo III - Serviços:
        // 1ª Faixa: até 180.000,00 -> Alíq 6.00% -> Ded R$ 0,00
        // 2ª Faixa: de 180.000,01 a 360.000,00 -> Alíq 11.20% -> Ded R$ 9.360,00
        // 3ª Faixa: de 360.000,01 a 720.000,00 -> Alíq 13.50% -> Ded R$ 17.640,00
        // 4ª Faixa: de 720.000,01 a 1.800.000,00 -> Alíq 16.00% -> Ded R$ 35.640,00
        // 5ª Faixa: de 1.800.000,01 a 3.600.000,00 -> Alíq 21.00% -> Ded R$ 125.640,00
        // 6ª Faixa: de 3.600.000,01 a 4.800.000,00 -> Alíq 33.00% -> Ded R$ 648.000,00
        const defaultFaixasServicos = [
          { faixa: 1, limite_superior: 180000, aliquota: 6.0, deducao: 0 },
          { faixa: 2, limite_superior: 360000, aliquota: 11.2, deducao: 9360 },
          { faixa: 3, limite_superior: 720000, aliquota: 13.5, deducao: 17640 },
          { faixa: 4, limite_superior: 1800000, aliquota: 16.0, deducao: 35640 },
          { faixa: 5, limite_superior: 3600000, aliquota: 21.0, deducao: 125640 },
          { faixa: 6, limite_superior: 4800000, aliquota: 33.0, deducao: 648000 },
        ]

        if (!rec.get('simples_faixas_produtos')) {
          rec.set('simples_faixas_produtos', defaultFaixasProdutos)
        }
        if (!rec.get('simples_faixas_servicos')) {
          rec.set('simples_faixas_servicos', defaultFaixasServicos)
        }
        app.save(rec)
      }
    } catch (err) {
      console.log('Aviso ao inicializar defaults em pricing_settings:', err)
    }
  },
  (app) => {
    try {
      const colP = app.findCollectionByNameOrId('hr_provisions')
      app.delete(colP)
    } catch (_) {}
    try {
      const colS = app.findCollectionByNameOrId('simples_history')
      app.delete(colS)
    } catch (_) {}
  },
)
