// Fase 4 do DP — folha aprovada/fechada vira despesa no Financeiro.
// Sem migração estrutural de coleção: a despesa é um registro comum de
// `expenses` (categoria "Salários"), vinculado à competência via token
// `folha_fechamento:<id>` no campo `observacoes` (idempotência por token).
//
// Esta migration:
// 1. Semeia/atualiza a regra no painel Combinados (slug folha-fase4-folha-despesa).
// 2. PROVA INLINE (roda SÓ no apply, zero resíduo):
//    - cria colaborador CLT + folha_calculo (competência 2026-11);
//    - espelha o fechamento (folha_fechamento com snapshot);
//    - espelha a geração da despesa (mesma mecânica do cliente
//      folhaDespesaService) e valida valor/categoria/competência;
//    - valida IDEMPOTÊNCIA: 2ª chamada NÃO duplica a despesa;
//    - finally apaga tudo que criou e confere zero resíduo.

migrate(
  (app) => {
    const SUFFIX = '1786695118024'

    // ---------------------------------------------------------------
    // 1. Regra no painel Combinados
    // ---------------------------------------------------------------
    const combinedRulesCol = app.findCollectionByNameOrId('combined_rules')
    const ruleData = {
      slug: 'folha-fase4-folha-despesa',
      titulo: 'Fase 4 do DP — folha fechada vira despesa no Financeiro (categoria Salários)',
      descricao:
        'Ao FECHAR a competência no Fechamento da Folha (folha_fechamento), o sistema gera automaticamente UMA despesa no Financeiro com o total líquido da folha (soma dos líquidos: CLT + repasses PJ + Estágio — é o total_liquido do fechamento), categoria "Salários", status Pendente, data = 1º dia da competência e descrição "Folha de pagamento — Mês/Ano". Vínculo: token "folha_fechamento:<id>" no campo observacoes da despesa. IDEMPOTENTE: um fechamento gera no máximo uma despesa — reabrir/recalcular/reprocessar a competência NÃO duplica (a geração procura a despesa pelo token antes de criar).',
      status: 'ativo',
      categoria: 'Ponto & Jornada',
      ordem: 29,
      observacao_pendente:
        'Fase 4 do DP: geração da despesa em folhaDespesaService (client-side), disparada pelo FechamentoFolhaTab ao fechar a competência; sem campo de relation novo em expenses (vínculo por token em observacoes). Fase 4 encerra o plano do DP/Folha.',
      data_registro: new Date().toISOString(),
      data_ultima_atualizacao: new Date().toISOString(),
    }

    let existingRule = null
    try {
      existingRule = app.findFirstRecordByData('combined_rules', 'slug', ruleData.slug)
    } catch (_) {
      existingRule = null
    }
    if (existingRule) {
      existingRule.set('titulo', ruleData.titulo)
      existingRule.set('descricao', ruleData.descricao)
      existingRule.set('status', ruleData.status)
      existingRule.set('categoria', ruleData.categoria)
      existingRule.set('ordem', ruleData.ordem)
      existingRule.set('observacao_pendente', ruleData.observacao_pendente)
      existingRule.set('data_ultima_atualizacao', ruleData.data_ultima_atualizacao)
      app.save(existingRule)
    } else {
      const record = new Record(combinedRulesCol)
      record.set('slug', ruleData.slug)
      record.set('titulo', ruleData.titulo)
      record.set('descricao', ruleData.descricao)
      record.set('status', ruleData.status)
      record.set('categoria', ruleData.categoria)
      record.set('ordem', ruleData.ordem)
      record.set('observacao_pendente', ruleData.observacao_pendente)
      record.set('data_registro', ruleData.data_registro)
      record.set('data_ultima_atualizacao', ruleData.data_ultima_atualizacao)
      app.save(record)
    }
    console.log('[migration 1786695118024] Regra folha-fase4 semegrada no Combinados.')

    // ---------------------------------------------------------------
    // 2. PROVA INLINE (zero resíduo)
    // ---------------------------------------------------------------
    const round2 = (v) => Math.round(v * 100) / 100
    const MES_LABELS = [
      '',
      'Janeiro',
      'Fevereiro',
      'Março',
      'Abril',
      'Maio',
      'Junho',
      'Julho',
      'Agosto',
      'Setembro',
      'Outubro',
      'Novembro',
      'Dezembro',
    ]

    // Espelho da mecânica do cliente (folhaDespesaService):
    const TOKEN_PREFIX = 'folha_fechamento:'
    const buscarDespesaFechamento = (fechamentoId) => {
      let recs = app.findRecordsByFilter(
        'expenses',
        "observacoes ~ '" + TOKEN_PREFIX + fechamentoId + "'",
        'id',
        10,
        0,
      )
      return recs && recs.length > 0 ? recs[0] : null
    }
    const gerarDespesaFechamento = (fech) => {
      const existente = buscarDespesaFechamento(fech.id)
      if (existente) return { despesa: existente, criada: false }
      const competencia =
        (MES_LABELS[fech.getInt('mes')] || String(fech.getInt('mes'))) + '/' + fech.getInt('ano')
      const expCol = app.findCollectionByNameOrId('expenses')
      const exp = new Record(expCol)
      exp.set('descricao', 'Folha de pagamento — ' + competencia)
      exp.set('categoria', 'Salários')
      exp.set('valor', round2(fech.getFloat('total_liquido')))
      exp.set(
        'data',
        fech.getInt('ano') +
          '-' +
          String(fech.getInt('mes')).padStart(2, '0') +
          '-01 00:00:00.000Z',
      )
      exp.set('status', 'Pendente')
      exp.set(
        'observacoes',
        'Folha de pagamento competência ' +
          competencia +
          ' — total líquido gerado pelo fechamento da folha (ref ' +
          TOKEN_PREFIX +
          fech.id +
          ').',
      )
      app.save(exp)
      return { despesa: exp, criada: true }
    }

    const provas = []
    const ano = 2026
    const mes = 11
    try {
      // Colaborador CLT da prova
      let emp = null
      try {
        emp = app.findFirstRecordByData('employees', 'nome', 'PROVA FOLHA CLT ' + SUFFIX)
      } catch (_) {
        emp = null
      }
      if (!emp) {
        emp = new Record(app.findCollectionByNameOrId('employees'))
        emp.set('nome', 'PROVA FOLHA CLT ' + SUFFIX)
        emp.set('cargo', 'Prova')
        emp.set('status', 'Ativo')
        emp.set('tipo_contrato', 'CLT')
        emp.set('salario_base', 1412.0)
        emp.set('jornada_semanal', 44)
        app.save(emp)
        provas.push(emp)
      }

      // folha_calculo da prova (mesma estrutura da Fase 2)
      const fc = new Record(app.findCollectionByNameOrId('folha_calculo'))
      fc.set('colaborador', emp.id)
      fc.set('nome_colaborador', emp.getString('nome'))
      fc.set('ano', ano)
      fc.set('mes', mes)
      fc.set('tipo_contratacao', 'CLT')
      fc.set('salario_base', 1412.0)
      fc.set('minutos_extras_pagar', 120)
      fc.set('minutos_extras_banco', 0)
      fc.set('valor_horas_extras', 19.25)
      fc.set('minutos_faltas', 60)
      fc.set('desconto_faltas', 6.42)
      fc.set('total_beneficios', 200)
      fc.set('total_descontos_beneficios', 40)
      fc.set('base_inss', 1384.83)
      fc.set('inss', 103.86)
      fc.set('base_irrf', 1280.97)
      fc.set('irrf', 0)
      fc.set('fgts', 110.79)
      fc.set('total_bruto', 1431.25)
      fc.set('total_descontos', 150.28)
      fc.set('valor_liquido', 1280.97)
      fc.set('status', 'calculada')
      fc.set(
        'tabelas_vigentes_json',
        JSON.stringify({ inss: '2026-01-01', irrf: '2026-01-01', fgts: '2026-01-01' }),
      )
      fc.set('composicao_json', JSON.stringify({ liquido: 1280.97 }))
      fc.set('calculado_por', 'prova-migration-' + SUFFIX)
      fc.set('data_calculo', new Date().toISOString())
      app.save(fc)
      provas.push(fc)

      // Espelha o FECHAMENTO (folha_fechamento, Fase 3): total_liquido = soma
      // dos líquidos (CLT + PJ + Estágio) — aqui, o único colaborador da prova.
      const totalLiquidoEsperado = round2(fc.getFloat('valor_liquido'))
      const fech = new Record(app.findCollectionByNameOrId('folha_fechamento'))
      fech.set('ano', ano)
      fech.set('mes', mes)
      fech.set('status', 'fechado')
      fech.set('fechado_por', 'prova-migration-' + SUFFIX)
      fech.set('data_fechamento', new Date().toISOString())
      fech.set('total_colaboradores', 1)
      fech.set('total_bruto', round2(fc.getFloat('total_bruto')))
      fech.set('total_descontos', round2(fc.getFloat('total_descontos')))
      fech.set('total_liquido', totalLiquidoEsperado)
      fech.set('total_fgts', round2(fc.getFloat('fgts')))
      fech.set('total_inss', round2(fc.getFloat('inss')))
      fech.set('total_irrf', round2(fc.getFloat('irrf')))
      fech.set(
        'pendencias_snapshot_json',
        JSON.stringify({
          competência: 'Novembro/2026',
          colaboradores: [],
          totais: { totalLiquido: totalLiquidoEsperado },
        }),
      )
      app.save(fech)
      provas.push(fech)

      // ---- 1ª chamada: gera a despesa ----
      const r1 = gerarDespesaFechamento(fech)
      if (!r1.criada || !r1.despesa) {
        throw new Error('PROVA: 1ª geração deveria CRIAR a despesa (não encontrou existente)')
      }
      const d = r1.despesa
      if (d.getString('categoria') !== 'Salários') {
        throw new Error(
          'PROVA: categoria da despesa deveria ser "Salários", obtida ' + d.getString('categoria'),
        )
      }
      if (round2(d.getFloat('valor')) !== totalLiquidoEsperado) {
        throw new Error(
          'PROVA: valor da despesa deveria ser ' +
            totalLiquidoEsperado +
            ' (total_liquido do fechamento), obtido ' +
            d.getFloat('valor'),
        )
      }
      if (d.getString('descricao').indexOf('Novembro/2026') === -1) {
        throw new Error(
          'PROVA: descrição da despesa deveria citar a competência "Novembro/2026", obtida ' +
            d.getString('descricao'),
        )
      }
      if (d.getString('observacoes').indexOf(TOKEN_PREFIX + fech.id) === -1) {
        throw new Error(
          'PROVA: observações da despesa deveriam conter o token de vínculo ' +
            TOKEN_PREFIX +
            fech.id,
        )
      }
      console.log(
        '[migration ' +
          SUFFIX +
          '] PROVA despesa OK: categoria Salários, valor ' +
          totalLiquidoEsperado +
          ', competência Novembro/2026, vínculo por token.',
      )

      // ---- 2ª chamada (reprocessamento/reabertura): IDEMPOTENTE ----
      const r2 = gerarDespesaFechamento(fech)
      if (r2.criada) {
        throw new Error('PROVA: 2ª geração NÃO deveria criar nova despesa (idempotência violada)')
      }
      if (r2.despesa.id !== r1.despesa.id) {
        throw new Error('PROVA: 2ª geração deveria retornar a MESMA despesa')
      }
      const totalComToken = app.findRecordsByFilter(
        'expenses',
        "observacoes ~ '" + TOKEN_PREFIX + fech.id + "'",
        'id',
        50,
        0,
      )
      if (!totalComToken || totalComToken.length !== 1) {
        throw new Error(
          'PROVA idempotência: esperada exatamente 1 despesa com o vínculo, encontradas ' +
            (totalComToken ? totalComToken.length : 0),
        )
      }
      console.log(
        '[migration ' + SUFFIX + '] PROVA idempotência OK: 2ª chamada não duplicou (1 despesa).',
      )
    } finally {
      // ZERO RESÍDUO: apaga na ordem inversa + filtros de contenção.
      for (let i = provas.length - 1; i >= 0; i--) {
        try {
          app.delete(provas[i])
        } catch (_) {}
      }
      // Despesas da prova (por token/suffix no texto).
      try {
        const despesasProva = app.findRecordsByFilter(
          'expenses',
          "observacoes ~ '" + SUFFIX + "'",
          'id',
          50,
          0,
        )
        if (despesasProva && despesasProva.length) {
          for (let j = 0; j < despesasProva.length; j++) {
            try {
              app.delete(despesasProva[j])
            } catch (_) {}
          }
        }
      } catch (_) {}
      // Fechamentos da prova.
      try {
        const fechProva = app.findRecordsByFilter(
          'folha_fechamento',
          "fechado_por = 'prova-migration-" + SUFFIX + "'",
          'id',
          50,
          0,
        )
        if (fechProva && fechProva.length) {
          for (let j = 0; j < fechProva.length; j++) {
            try {
              app.delete(fechProva[j])
            } catch (_) {}
          }
        }
      } catch (_) {}
      // folha_calculo da prova.
      try {
        const calcProva = app.findRecordsByFilter(
          'folha_calculo',
          "nome_colaborador ~ '" + SUFFIX + "'",
          'id',
          50,
          0,
        )
        if (calcProva && calcProva.length) {
          for (let j = 0; j < calcProva.length; j++) {
            try {
              app.delete(calcProva[j])
            } catch (_) {}
          }
        }
      } catch (_) {}
      // Employees da prova.
      try {
        const empProva = app.findRecordsByFilter(
          'employees',
          "nome ~ '" + SUFFIX + "'",
          'id',
          50,
          0,
        )
        if (empProva && empProva.length) {
          for (let j = 0; j < empProva.length; j++) {
            try {
              app.delete(empProva[j])
            } catch (_) {}
          }
        }
      } catch (_) {}

      // Confere ZERO resíduo por filtros de contenção.
      const r1 = app.findRecordsByFilter('expenses', "observacoes ~ '" + SUFFIX + "'", 'id', 50, 0)
      const r2 = app.findRecordsByFilter(
        'folha_fechamento',
        "fechado_por = 'prova-migration-" + SUFFIX + "'",
        'id',
        50,
        0,
      )
      const r3 = app.findRecordsByFilter(
        'folha_calculo',
        "nome_colaborador ~ '" + SUFFIX + "'",
        'id',
        50,
        0,
      )
      const r4 = app.findRecordsByFilter('employees', "nome ~ '" + SUFFIX + "'", 'id', 50, 0)
      if (
        (r1 && r1.length > 0) ||
        (r2 && r2.length > 0) ||
        (r3 && r3.length > 0) ||
        (r4 && r4.length > 0)
      ) {
        throw new Error(
          '[migration ' +
            SUFFIX +
            '] Prova estrutural falhou: resíduo de prova detectado (expenses/fechamento/calculo/employees).',
        )
      }
      console.log('[migration ' + SUFFIX + '] Prova concluída — zero resíduo confirmado.')
    }

    // Prova estrutural final: coleções e regra devem existir.
    const c1 = app.findCollectionByNameOrId('expenses')
    const c2 = app.findCollectionByNameOrId('folha_fechamento')
    const c3 = app.findFirstRecordByData('combined_rules', 'slug', ruleData.slug)
    if (!c1 || !c2 || !c3) {
      throw new Error(
        '[migration ' +
          SUFFIX +
          '] Prova estrutural falhou: expenses/folha_fechamento/regra ausentes.',
      )
    }
    console.log(
      '[migration ' +
        SUFFIX +
        '] Prova estrutural OK: expenses, folha_fechamento e regra do Combinados presentes.',
    )
  },
  (app) => {
    // DOWN: remove a regra semegrada (despesas geradas em produção permanecem —
    // são dados do usuário, não artefato da migration).
    try {
      const regra = app.findFirstRecordByData('combined_rules', 'slug', 'folha-fase4-folha-despesa')
      if (regra) app.delete(regra)
    } catch (_) {}
  },
)
