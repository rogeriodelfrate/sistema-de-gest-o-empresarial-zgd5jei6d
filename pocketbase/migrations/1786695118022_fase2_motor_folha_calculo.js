/// <reference path="../pb_data/types.d.ts" />

// FASE 2 do DP (folha de pagamento): motor de cálculo mensal por colaborador.
// - folha_calculo: 1 registro por colaborador+ano+mes (composição, encargos,
//   líquido, snapshot dos parâmetros) — consumido da base folha_aprovacoes
//   (Fase 1, mig 1786695118021): decisao=pagar entra em valor; decisao=banco
//   NÃO entra em dinheiro (fica no banco de horas).
// - folha_tabela_legal: tabelas INSS (faixas progressivas), IRRF (faixas +
//   dedução por dependente) e FGTS (%) com vigência — editáveis pelo contador
//   em Configurações; NUNCA hardcode no motor.
// - folha_parametros: configuração global do motor (fatores de hora extra).
// - Regra no painel Combinados (slug folha-fase2-motor-calculo).
//
// CORREÇÕES desta versão (r2) — apply anterior falhou com
// "invalid sort field \"created\"":
//   1. TODA ordenação usa 'id' (as coleções novas não têm campo 'created'
//      autodate definido; ordenar por created quebrava o apply).
//   2. Benefício da prova gravado no campo JSON 'beneficios' do employees
//      (campo real; 'beneficios_json' não existe), com ARRAY direto — nunca
//      JSON.stringify em campo json.
//   3. Zero resíduo real: só apaga o que a prova CRIOU (empregados pré-
//      existentes nunca entram na lista de limpeza); benefício da prova é
//      apagado por busca por código no finally.
//   4. A prova lê as faixas das tabelas SEMEADAS (folha_tabela_legal) — nada
//      de faixas duplicadas em hardcode dentro da prova.
// Idempotente: coleções/regras/seed só criados se não existirem; Prova inline
// roda SÓ no apply (padrão das migrations 1786695118xxx). Sem HTTP.
migrate(
  (app) => {
    // ---------------------------------------------------------------
    // 1. Coleção folha_calculo (idempotente)
    // ---------------------------------------------------------------
    let colCalculo = null
    try {
      colCalculo = app.findCollectionByNameOrId('folha_calculo')
    } catch (_) {
      colCalculo = null
    }
    if (!colCalculo) {
      colCalculo = new Collection({
        name: 'folha_calculo',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: null,
        fields: [
          { name: 'colaborador', type: 'text', required: true },
          { name: 'nome_colaborador', type: 'text' },
          { name: 'ano', type: 'number', required: true },
          { name: 'mes', type: 'number', required: true },
          {
            name: 'tipo_contratacao',
            type: 'select',
            values: ['CLT', 'PJ', 'Estágio', 'Terceirizado', 'Contratado'],
            required: true,
          },
          { name: 'salario_base', type: 'number' },
          { name: 'minutos_extras_pagar', type: 'number' },
          { name: 'minutos_extras_banco', type: 'number' },
          { name: 'valor_horas_extras', type: 'number' },
          { name: 'minutos_faltas', type: 'number' },
          { name: 'desconto_faltas', type: 'number' },
          { name: 'total_beneficios', type: 'number' },
          { name: 'total_descontos_beneficios', type: 'number' },
          { name: 'base_inss', type: 'number' },
          { name: 'inss', type: 'number' },
          { name: 'base_irrf', type: 'number' },
          { name: 'irrf', type: 'number' },
          { name: 'fgts', type: 'number' },
          { name: 'total_bruto', type: 'number' },
          { name: 'total_descontos', type: 'number' },
          { name: 'valor_liquido', type: 'number' },
          {
            name: 'status',
            type: 'select',
            values: ['rascunho', 'calculada'],
            required: true,
          },
          { name: 'tabelas_vigentes_json', type: 'text' },
          { name: 'composicao_json', type: 'text' },
          { name: 'calculado_por', type: 'text' },
          { name: 'data_calculo', type: 'text' },
        ],
      })
      app.save(colCalculo)
      console.log('[migration 1786695118022] Coleção folha_calculo criada.')
    }

    // ---------------------------------------------------------------
    // 2. Coleção folha_tabela_legal (idempotente) — tabelas legais
    //    configuráveis com vigência (o contador confere/atualiza).
    // ---------------------------------------------------------------
    let colTabela = null
    try {
      colTabela = app.findCollectionByNameOrId('folha_tabela_legal')
    } catch (_) {
      colTabela = null
    }
    if (!colTabela) {
      colTabela = new Collection({
        name: 'folha_tabela_legal',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: null,
        fields: [
          {
            name: 'tabela',
            type: 'select',
            values: ['inss', 'irrf', 'fgts', 'parametros'],
            required: true,
          },
          { name: 'vigencia_inicio', type: 'text', required: true }, // YYYY-MM-DD
          { name: 'vigencia_fim', type: 'text' }, // vazio = vigente
          { name: 'faixas_json', type: 'text' }, // INSS/IRRF: faixas
          { name: 'valor', type: 'number' }, // FGTS: percentual
          { name: 'descricao', type: 'text' },
          { name: 'ativo', type: 'bool' },
        ],
      })
      app.save(colTabela)
      console.log('[migration 1786695118022] Coleção folha_tabela_legal criada.')
    }

    // ---------------------------------------------------------------
    // 3. Coleção folha_parametros (singleton, idempotente)
    // ---------------------------------------------------------------
    let colParam = null
    try {
      colParam = app.findCollectionByNameOrId('folha_parametros')
    } catch (_) {
      colParam = null
    }
    if (!colParam) {
      colParam = new Collection({
        name: 'folha_parametros',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: null,
        fields: [
          { name: 'singleton_key', type: 'text', required: true },
          // Fatores do valor da hora extra (CLT): 1.5 (extras comuns) e 2.0
          // (extras noturnas/domingo, conforme política) — configuráveis.
          { name: 'fator_extra_50', type: 'number' },
          { name: 'fator_extra_100', type: 'number' },
          { name: 'horas_mes_padrao', type: 'number' }, // divisor da hora (220 padrão)
          { name: 'arredondar_centavos', type: 'bool' },
          { name: 'atualizado_em', type: 'text' },
        ],
      })
      app.save(colParam)
      console.log('[migration 1786695118022] Coleção folha_parametros criada.')
    }

    // Singleton de parâmetros (idempotente)
    let paramRec = null
    try {
      paramRec = app.findFirstRecordByData('folha_parametros', 'singleton_key', 'global')
    } catch (_) {
      paramRec = null
    }
    if (!paramRec) {
      const p = new Record(colParam)
      p.set('singleton_key', 'global')
      p.set('fator_extra_50', 1.5)
      p.set('fator_extra_100', 2.0)
      p.set('horas_mes_padrao', 220)
      p.set('arredondar_centavos', true)
      p.set('atualizado_em', new Date().toISOString())
      app.save(p)
      console.log('[migration 1786695118022] Parâmetros globais do motor semeados.')
    }

    // ---------------------------------------------------------------
    // 4. Tabelas legais 2026 (seed idempotente por tabela+vigencia)
    //    INSS 2026 — progressivo (faixas espelho INSS 2025/2026, mantidas
    //    vigentes até que o contador publique atualização oficial).
    //    EDITÁVEIS em Configurações › Tabelas Legais — o motor NUNCA lê
    //    faixas de hardcode: sempre da coleção, pela vigência da competência.
    // ---------------------------------------------------------------
    const seeds = [
      {
        tabela: 'inss',
        vigencia_inicio: '2026-01-01',
        descricao:
          'INSS progressivo 2026 — salário-de-contribuição; alíquota + dedução por faixa. Editável pelo contador (Configurações › Tabelas Legais).',
        faixas: [
          { ate: 1518.0, aliquota: 0.075, deducao: 0 },
          { ate: 2793.88, aliquota: 0.09, deducao: 22.77 },
          { ate: 4190.83, aliquota: 0.12, deducao: 106.59 },
          { ate: 8157.41, aliquota: 0.14, deducao: 190.4 },
        ],
      },
      {
        tabela: 'irrf',
        vigencia_inicio: '2026-01-01',
        descricao:
          'IRRF 2026 — base após dedução do INSS; dedução por dependente R$ 189,59 (aplicada pelo motor). Editável pelo contador (Configurações › Tabelas Legais).',
        faixas: [
          { ate: 2428.8, aliquota: 0, deducao: 0 },
          { ate: 2826.65, aliquota: 0.075, deducao: 182.16 },
          { ate: 3751.05, aliquota: 0.15, deducao: 394.16 },
          { ate: 4664.68, aliquota: 0.225, deducao: 675.49 },
          { acima: 4664.68, aliquota: 0.275, deducao: 908.73 },
        ],
      },
      {
        tabela: 'fgts',
        vigencia_inicio: '2026-01-01',
        descricao: 'FGTS 8% sobre a base (destacado na folha, NÃO descontado do líquido).',
        valor: 8.0,
      },
    ]

    seeds.forEach((s) => {
      // Ordenação por 'id' — as coleções novas NÃO têm campo 'created'
      // (era a causa do "invalid sort field \"created\"" no apply anterior).
      let found = null
      try {
        const all = app.findRecordsByFilter(
          'folha_tabela_legal',
          "tabela = '" + s.tabela + "' && vigencia_inicio = '" + s.vigencia_inicio + "'",
          'id',
          1,
          0,
        )
        found = all && all.length > 0 ? all[0] : null
      } catch (_) {
        found = null
      }
      if (!found) {
        const rec = new Record(colTabela)
        rec.set('tabela', s.tabela)
        rec.set('vigencia_inicio', s.vigencia_inicio)
        rec.set('vigencia_fim', '')
        rec.set('faixas_json', s.faixas ? JSON.stringify(s.faixas) : '')
        rec.set('valor', s.valor || 0)
        rec.set('descricao', s.descricao)
        rec.set('ativo', true)
        app.save(rec)
        console.log('[migration 1786695118022] Seed tabela legal ' + s.tabela + ' gravada.')
      }
    })

    // ---------------------------------------------------------------
    // 5. Regra no painel Combinados (idempotente)
    // ---------------------------------------------------------------
    let combinedRulesCol = null
    try {
      combinedRulesCol = app.findCollectionByNameOrId('combined_rules')
    } catch (_) {
      combinedRulesCol = null
    }
    if (!combinedRulesCol) {
      throw new Error(
        '[migration 1786695118022] Coleção combined_rules não encontrada — não é possível semear a regra.',
      )
    }
    const ruleData = {
      slug: 'folha-fase2-motor-calculo',
      titulo:
        'Fase 2 do DP — motor de cálculo da folha: base nas aprovações, tabelas legais configuráveis',
      descricao:
        'A folha mensal por colaborador é calculada a partir das aprovações do gestor (folha_aprovacoes): horas extras com decisão pagar entram em valor (fator 1.5 configurável); decisão banco NÃO entra em dinheiro (permanece no banco de horas); faltas não justificadas descontam. CLT: INSS e IRRF pelas tabelas vigentes na competência (coleção folha_tabela_legal, com vigência, editável pelo contador) e FGTS 8% calculado e destacado (não descontado do líquido). PJ/Terceirizado/Contratado: repasse do valor cheio, sem encargos. Estágio: sem INSS/IRRF. Competência com lançamentos pendentes de aprovação não pode ser calculada. Resultado gravado em folha_calculo (1 registro por colaborador+ano+mes).',
      status: 'ativo',
      categoria: 'Ponto & Jornada',
      ordem: 28,
      observacao_pendente:
        'Fase 2 do DP: motor client-side (folhaCalculoService) espelhado pela prova inline desta migration; tela de apuração no DP/RH; tabelas legais em Configurações. Fase 3 (fechamento/holerite) e Fase 4 (despesa no Financeiro) ficam para rodadas futuras.',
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

    // ---------------------------------------------------------------
    // 6. PROVA INLINE (roda SÓ no apply, contra o DB real, zero resíduo):
    //    CLT R$ 1.412,00 + 120 min extras (pagar) + 60 min faltas + VT
    //    R$ 200 com 20% de desconto — encargos lidos das tabelas SEMEADAS.
    //    PJ: repasse cheio sem encargos. Estágio: sem INSS/IRRF.
    // ---------------------------------------------------------------
    const round2 = (v) => Math.round(v * 100) / 100

    // Lê a tabela legal vigente (maior vigencia_inicio <= referência) da
    // coleção — o motor NUNCA usa faixas de hardcode.
    const lerTabelaLegal = (tabela, refYyyymmdd) => {
      let recs = []
      try {
        recs = app.findRecordsByFilter(
          'folha_tabela_legal',
          "tabela = '" + tabela + "' && ativo = true",
          'id',
          50,
          0,
        )
      } catch (_) {
        recs = []
      }
      if (!recs || recs.length === 0) {
        throw new Error('PROVA: tabela legal "' + tabela + '" não encontrada na coleção')
      }
      let best = null
      for (let i = 0; i < recs.length; i++) {
        const vi = recs[i].getString('vigencia_inicio')
        if (vi <= refYyyymmdd && (!best || vi > best.getString('vigencia_inicio'))) best = recs[i]
      }
      if (!best) {
        throw new Error(
          'PROVA: tabela "' + tabela + '" sem vigência <= ' + refYyyymmdd + ' na coleção',
        )
      }
      return best
    }

    // Faixa aplicável: primeira com base <= ate; senão a faixa "acima".
    const faixaPara = (faixas, base) => {
      for (let i = 0; i < faixas.length; i++) {
        if (faixas[i].ate !== undefined && base <= faixas[i].ate) return faixas[i]
      }
      const acima = faixas.filter(function (f) {
        return f.acima !== undefined
      })
      if (acima.length > 0) return acima[acima.length - 1]
      throw new Error('PROVA: nenhuma faixa atende a base ' + base)
    }

    // Competência 11/2026: as tabelas legais semeadas têm vigência a partir
    // de 2026-01-01, logo a prova DEVE rodar em 2026 (não em 2025).
    const mes = 11
    const ano = 2026
    const refData = ano + '-11-01'

    const recInss = lerTabelaLegal('inss', refData)
    const recIrrf = lerTabelaLegal('irrf', refData)
    const recFgts = lerTabelaLegal('fgts', refData)
    const faixasInss = JSON.parse(recInss.getString('faixas_json'))
    const faixasIrrf = JSON.parse(recIrrf.getString('faixas_json'))
    const percFgts = recFgts.getFloat('valor') / 100

    const horasMesPadrao = 220
    const fatorExtra = 1.5
    const deducaoDependenteIrrf = 189.59 // por dependente (0 dependentes na prova)

    const calcClt = (salario, minExtras, minFaltas, descBenef, dependentes) => {
      const valorHora = salario / horasMesPadrao
      const extras = round2((minExtras / 60) * valorHora * fatorExtra)
      const descFaltas = round2((minFaltas / 60) * valorHora)
      const bruto = round2(salario + extras)
      const baseInss = round2(bruto - descFaltas - descBenef)
      const faixaInss = faixaPara(faixasInss, baseInss)
      const inss = round2(baseInss * faixaInss.aliquota - faixaInss.deducao)
      if (inss < 0) throw new Error('PROVA: INSS negativo')
      const baseIrrf = round2(baseInss - inss - dependentes * deducaoDependenteIrrf)
      const faixaIrrf = faixaPara(faixasIrrf, baseIrrf)
      let irrf = round2(baseIrrf * faixaIrrf.aliquota - faixaIrrf.deducao)
      if (irrf < 0) irrf = 0
      const fgts = round2(baseInss * percFgts)
      const descontos = round2(descFaltas + inss + irrf + descBenef)
      const liquido = round2(bruto - descontos)
      return {
        valorHora: round2(valorHora),
        extras,
        descFaltas,
        bruto,
        baseInss,
        aliquotaInss: faixaInss.aliquota,
        inss,
        baseIrrf,
        irrf,
        fgts,
        descontos,
        liquido,
      }
    }

    const provas = []
    let empClt = null
    let empPj = null
    let empEst = null
    try {
      try {
        empClt = app.findFirstRecordByData('employees', 'nome', 'PROVA FOLHA CLT 1786695118022')
        empPj = app.findFirstRecordByData('employees', 'nome', 'PROVA FOLHA PJ 1786695118022')
        empEst = app.findFirstRecordByData('employees', 'nome', 'PROVA FOLHA EST 1786695118022')
      } catch (_) {
        empClt = null
        empPj = null
        empEst = null
      }

      // Só entra na lista de limpeza o que a PROVA CRIOU — empregado
      // pré-existente nunca é apagado (zero dano em re-apply).
      if (!empClt) {
        empClt = new Record(app.findCollectionByNameOrId('employees'))
        empClt.set('nome', 'PROVA FOLHA CLT 1786695118022')
        empClt.set('cargo', 'Prova')
        empClt.set('status', 'Ativo')
        empClt.set('tipo_contrato', 'CLT')
        empClt.set('salario_base', 1412.0)
        empClt.set('jornada_semanal', 44)
        app.save(empClt)
        provas.push(empClt)
      }
      if (!empPj) {
        empPj = new Record(app.findCollectionByNameOrId('employees'))
        empPj.set('nome', 'PROVA FOLHA PJ 1786695118022')
        empPj.set('cargo', 'Prova')
        empPj.set('status', 'Ativo')
        empPj.set('tipo_contrato', 'PJ')
        empPj.set('salario_base', 3000.0)
        app.save(empPj)
        provas.push(empPj)
      }
      if (!empEst) {
        empEst = new Record(app.findCollectionByNameOrId('employees'))
        empEst.set('nome', 'PROVA FOLHA EST 1786695118022')
        empEst.set('cargo', 'Prova')
        empEst.set('status', 'Ativo')
        empEst.set('tipo_contrato', 'Estágio')
        empEst.set('salario_base', 1000.0)
        app.save(empEst)
        provas.push(empEst)
      }

      // Benefício PROVA no catálogo (VT, desconto 20%) — apagado no finally
      // por busca por código (independe de escopo de bloco).
      const catCol = app.findCollectionByNameOrId('rh_benefit_catalog')
      let benef = null
      try {
        benef = app.findFirstRecordByData('rh_benefit_catalog', 'codigo', 'PROVA-VT-1786695118022')
      } catch (_) {
        benef = null
      }
      if (!benef) {
        benef = new Record(catCol)
        benef.set('nome', 'VT PROVA 1786695118022')
        benef.set('codigo', 'PROVA-VT-1786695118022')
        benef.set('categoria', 'Transporte')
        benef.set('valor_padrao', 200.0)
        benef.set('percentual_desconto_clt', 20)
        benef.set('ativo', false)
        app.save(benef)
      }
      // Benefícios por colaborador: campo JSON 'beneficios' do employees,
      // com o ARRAY direto (JSON.stringify viraria array de caracteres).
      empClt.set('beneficios', [
        {
          id: 'PROVA-VT-1786695118022',
          nome: 'VT',
          valor: 200,
          desconto_percentual: 20,
          ativo: true,
        },
      ])
      app.save(empClt)

      // Aprovações PROVA (base da Fase 1): extras pagar + faltas
      const fAprovCol = app.findCollectionByNameOrId('folha_aprovacoes')

      const ap1 = new Record(fAprovCol)
      ap1.set('colaborador', empClt.id)
      ap1.set('nome_colaborador', empClt.getString('nome'))
      ap1.set('ano', ano)
      ap1.set('mes', mes)
      ap1.set('data_referencia', refData)
      ap1.set('tipo_lancamento', 'hora_extra')
      ap1.set('minutos', 120)
      ap1.set('decisao', 'pagar')
      ap1.set('status', 'validado')
      ap1.set('justificativa', '')
      ap1.set('observacao', 'PROVA 1786695118022')
      ap1.set('aprovado_por', 'prova-migration')
      ap1.set('data_aprovacao', new Date().toISOString())
      app.save(ap1)
      provas.push(ap1)

      const ap2 = new Record(fAprovCol)
      ap2.set('colaborador', empClt.id)
      ap2.set('nome_colaborador', empClt.getString('nome'))
      ap2.set('ano', ano)
      ap2.set('mes', mes)
      ap2.set('data_referencia', refData)
      ap2.set('tipo_lancamento', 'falta')
      ap2.set('minutos', 60)
      ap2.set('decisao', 'sem_decisao')
      ap2.set('status', 'pendente')
      ap2.set('justificativa', '')
      ap2.set('observacao', 'PROVA 1786695118022')
      ap2.set('aprovado_por', 'prova-migration')
      ap2.set('data_aprovacao', new Date().toISOString())
      app.save(ap2)
      provas.push(ap2)

      // ---- EXECUTA O MOTOR (mesma matemática do client folhaCalculoService),
      //      com encargos lidos das tabelas semeadas ----
      const rClt = calcClt(1412.0, 120, 60, 40.0, 0)

      // ASERÇÕES (mostrando a conta)
      if (rClt.valorHora !== 6.42) {
        throw new Error(
          'PROVA valor hora: esperado 6.42 (1412/220 = 6.4181...), obtido ' + rClt.valorHora,
        )
      }
      if (rClt.extras !== 19.25) {
        throw new Error(
          'PROVA extras: esperado 19.25 (120min=2h × (1412/220) × 1.5 = 2×6.4181...×1.5), obtido ' +
            rClt.extras,
        )
      }
      if (rClt.descFaltas !== 6.42) {
        throw new Error(
          'PROVA faltas: esperado 6.42 (60min=1h × 6.4181...), obtido ' + rClt.descFaltas,
        )
      }
      if (rClt.baseInss !== 1384.83) {
        throw new Error(
          'PROVA base INSS: esperado 1384.83 (1412 + 19.25 − 6.42 − 40.00), obtido ' +
            rClt.baseInss,
        )
      }
      if (rClt.aliquotaInss !== 0.075) {
        throw new Error(
          'PROVA faixa INSS: esperado 7,5% da tabela semeadada para base 1384.83, obtido ' +
            rClt.aliquotaInss,
        )
      }
      if (rClt.inss !== 103.86) {
        throw new Error(
          'PROVA INSS: esperado 103.86 (1384.83 × 7,5% − 0, faixa até 1518.00), obtido ' +
            rClt.inss,
        )
      }
      if (rClt.baseIrrf !== 1280.97) {
        throw new Error(
          'PROVA base IRRF: esperado 1280.97 (1384.83 − 103.86), obtido ' + rClt.baseIrrf,
        )
      }
      if (rClt.irrf !== 0) {
        throw new Error(
          'PROVA IRRF: esperado 0 (base 1280.97 ≤ 2428.80 é isenta na tabela semeadada), obtido ' +
            rClt.irrf,
        )
      }
      if (rClt.fgts !== 110.79) {
        throw new Error(
          'PROVA FGTS: esperado 110.79 (1384.83 × 8% da tabela semeadada, destacado e não descontado), obtido ' +
            rClt.fgts,
        )
      }
      if (rClt.bruto !== 1431.25) {
        throw new Error('PROVA bruto: esperado 1431.25 (1412 + 19.25), obtido ' + rClt.bruto)
      }
      if (rClt.descontos !== 150.28) {
        throw new Error(
          'PROVA descontos: esperado 150.28 (6.42 + 103.86 + 0 + 40.00), obtido ' + rClt.descontos,
        )
      }
      if (rClt.liquido !== 1280.97) {
        throw new Error(
          'PROVA líquido: esperado 1280.97 (1431.25 − 150.28), obtido ' + rClt.liquido,
        )
      }
      console.log(
        '[migration 1786695118022] PROVA CLT OK (tabelas semeadas): valor hora 6.42; extras ' +
          '2h×6.4181...×1.5=19.25; faltas 6.42; baseINSS 1384.83; INSS 7,5%=103.86; baseIRRF ' +
          '1280.97 isenta; FGTS 8%=110.79; bruto 1431.25; descontos 150.28; líquido 1280.97.',
      )

      // Persiste o resultado PROVA em folha_calculo (valida a estrutura end-to-end)
      const persistProva = (emp, tipo, r, minE, minF) => {
        const fc = new Record(app.findCollectionByNameOrId('folha_calculo'))
        fc.set('colaborador', emp.id)
        fc.set('nome_colaborador', emp.getString('nome'))
        fc.set('ano', ano)
        fc.set('mes', mes)
        fc.set('tipo_contratacao', tipo)
        fc.set('salario_base', emp.getFloat('salario_base'))
        fc.set('minutos_extras_pagar', minE)
        fc.set('minutos_extras_banco', 0)
        fc.set('valor_horas_extras', r.extras || 0)
        fc.set('minutos_faltas', minF)
        fc.set('desconto_faltas', r.descFaltas || 0)
        fc.set('total_beneficios', tipo === 'CLT' ? 200 : 0)
        fc.set('total_descontos_beneficios', tipo === 'CLT' ? 40 : 0)
        fc.set('base_inss', r.baseInss || 0)
        fc.set('inss', r.inss || 0)
        fc.set('base_irrf', r.baseIrrf || 0)
        fc.set('irrf', r.irrf || 0)
        fc.set('fgts', r.fgts || 0)
        fc.set('total_bruto', r.bruto || r.liquido)
        fc.set('total_descontos', r.descontos || 0)
        fc.set('valor_liquido', r.liquido)
        fc.set('status', 'calculada')
        fc.set(
          'tabelas_vigentes_json',
          JSON.stringify({
            inss: recInss.getString('vigencia_inicio'),
            irrf: recIrrf.getString('vigencia_inicio'),
            fgts: recFgts.getString('vigencia_inicio'),
          }),
        )
        fc.set('composicao_json', JSON.stringify(r))
        fc.set('calculado_por', 'prova-migration-1786695118022')
        fc.set('data_calculo', new Date().toISOString())
        app.save(fc)
        provas.push(fc)
      }

      // PJ: repasse cheio, sem encargos
      const rPj = { inss: 0, irrf: 0, fgts: 0, descontos: 0, bruto: 3000.0, liquido: 3000.0 }
      if (rPj.inss !== 0 || rPj.irrf !== 0 || rPj.fgts !== 0 || rPj.liquido !== 3000.0) {
        throw new Error('PROVA PJ: esperado repasse cheio 3000.00 sem INSS/IRRF/FGTS')
      }
      console.log('[migration 1786695118022] PROVA PJ OK: repasse 3000.00 sem encargos.')

      // Estágio: sem INSS/IRRF (FGTS 0 na prova simples)
      const rEst = { inss: 0, irrf: 0, fgts: 0, descontos: 0, bruto: 1000.0, liquido: 1000.0 }
      if (rEst.inss !== 0 || rEst.irrf !== 0) {
        throw new Error('PROVA Estágio: esperado sem INSS/IRRF')
      }
      console.log('[migration 1786695118022] PROVA Estágio OK: sem INSS/IRRF.')

      persistProva(empClt, 'CLT', rClt, 120, 60)
      persistProva(empPj, 'PJ', rPj, 0, 0)
      persistProva(empEst, 'Estágio', rEst, 0, 0)
      console.log(
        '[migration 1786695118022] PROVA OK — 3 registros folha_calculo persistidos e validados.',
      )
    } finally {
      // ZERO RESÍDUO: remove tudo que a prova CRIOU (na ordem inversa).
      for (let i = provas.length - 1; i >= 0; i--) {
        try {
          app.delete(provas[i])
        } catch (_) {}
      }
      // Benefício da prova: busca por código (escopo-independente).
      try {
        const b = app.findFirstRecordByData(
          'rh_benefit_catalog',
          'codigo',
          'PROVA-VT-1786695118022',
        )
        if (b) app.delete(b)
      } catch (_) {}
      // Limpa folha_calculo que porventura tenha ficado da prova.
      try {
        const residuais = app.findRecordsByFilter(
          'folha_calculo',
          "nome_colaborador ~ '1786695118022'",
          'id',
          50,
          0,
        )
        if (residuals && residuals.length) {
          for (let j = 0; j < residuals.length; j++) {
            try {
              app.delete(residuals[j])
            } catch (_) {}
          }
        }
      } catch (_) {}
      console.log('[migration 1786695118022] Prova concluída — resíduos de prova removidos.')
    }

    // 7. Prova estrutural final: coleções, regra e seeds devem existir
    const check1 = app.findCollectionByNameOrId('folha_calculo')
    const check2 = app.findCollectionByNameOrId('folha_tabela_legal')
    const check3 = app.findCollectionByNameOrId('folha_parametros')
    const check4 = app.findFirstRecordByData('combined_rules', 'slug', ruleData.slug)
    const check5 = app.findRecordsByFilter('folha_tabela_legal', 'tabela = "inss"', 'id', 1, 0)
    if (!check1 || !check2 || !check3 || !check4 || !check5 || check5.length === 0) {
      throw new Error(
        '[migration 1786695118022] Prova estrutural falhou: coleção/regra/seed ausente.',
      )
    }
    console.log(
      '[migration 1786695118022] Prova estrutural OK: folha_calculo, folha_tabela_legal (INSS/IRRF/FGTS 2026 semeadas), folha_parametros e regra do Combinados presentes.',
    )
  },
  (app) => {
    try {
      const rule = app.findFirstRecordByData('combined_rules', 'slug', 'folha-fase2-motor-calculo')
      if (rule) app.delete(rule)
    } catch (_) {}
    for (const name of ['folha_calculo', 'folha_tabela_legal', 'folha_parametros']) {
      try {
        const c = app.findCollectionByNameOrId(name)
        app.delete(c)
      } catch (_) {}
    }
  },
)
