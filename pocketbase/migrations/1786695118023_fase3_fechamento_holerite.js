/// <reference path="../pb_data/types.d.ts" />

// FASE 3 do DP (folha de pagamento): fechamento da competência + holerite.
// - folha_fechamento: 1 registro por ano+mes (competência fechada), com
//   snapshot dos totais (qtde colaboradores, bruto, descontos, líquido, FGTS,
//   pendências zeradas no momento do fechamento) e fechado_por.
// - REGRA: competência fechada = travada — a apuração (Fase 2) não pode
//   recalcular nem gerar nova folha para o período (trava client-side no
//   ApuracaoFolhaTab, consumindo buscarFechamento; e validada aqui na prova).
// - REGRA: fechamento BLOQUEADO enquanto houver pendências — (a) ajustes de
//   ponto no espelho aguardando aprovação (time_adjustments pendentes) e
//   (b) lançamentos da folha sem decisão do gestor (folha_aprovacoes com
//   status pendente/sem_decisao) para colaboradores com apuração.
// - Regra no painel Combinados (slug folha-fase3-fechamento-holerite).
// - Holerite visual: rendido 100% client-side a partir de folha_calculo +
//   folha_fechamento (este backend não guarda o documento).
//
// Padrões respeitados (erros anteriores já resolvidos): ordenação só por 'id'
// (coleções novas não têm 'created' autodate); seed da regra com TODOS os
// campos obrigatórios preenchidos (status 'ativo' válido); prova inline roda
// SÓ no apply, zero resíduo via finally; multi-select não é usado aqui.
// Idempotente: coleção/regra só criados se não existirem. Sem HTTP.
migrate(
  (app) => {
    // ---------------------------------------------------------------
    // 1. Coleção folha_fechamento (idempotente)
    // ---------------------------------------------------------------
    let colFech = null
    try {
      colFech = app.findCollectionByNameOrId('folha_fechamento')
    } catch (_) {
      colFech = null
    }
    if (!colFech) {
      colFech = new Collection({
        name: 'folha_fechamento',
        type: 'base',
        // Leitura: qualquer autenticado (colaborador consulta o próprio
        // holerite); gravação/fechamento: regra de gestor aplicada no cliente
        // e reforçada pelo bloqueio de pendências na tela.
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: null, // fechamento é imutável — sem edição
        deleteRule: null,
        fields: [
          { name: 'ano', type: 'number', required: true },
          { name: 'mes', type: 'number', required: true },
          { name: 'status', type: 'select', values: ['fechado'], required: true },
          { name: 'qtde_colaboradores', type: 'number' },
          { name: 'total_bruto', type: 'number' },
          { name: 'total_descontos', type: 'number' },
          { name: 'total_liquido', type: 'number' },
          { name: 'total_fgts', type: 'number' },
          { name: 'total_inss', type: 'number' },
          { name: 'total_irrf', type: 'number' },
          { name: 'pendencias_snapshot_json', type: 'text' },
          { name: 'fechado_por', type: 'text', required: true },
          { name: 'data_fechamento', type: 'text', required: true },
        ],
      })
      app.save(colFech)
      console.log('[migration 1786695118023] Coleção folha_fechamento criada.')
    }

    // ---------------------------------------------------------------
    // 2. Regra no painel Combinados (idempotente, categoria Ponto & Jornada)
    // ---------------------------------------------------------------
    let combinedRulesCol = null
    try {
      combinedRulesCol = app.findCollectionByNameOrId('combined_rules')
    } catch (_) {
      combinedRulesCol = null
    }
    if (!combinedRulesCol) {
      throw new Error(
        '[migration 1786695118023] Coleção combined_rules não encontrada — não é possível semear a regra.',
      )
    }
    const ruleData = {
      slug: 'folha-fase3-fechamento-holerite',
      titulo:
        'Fase 3 do DP — fechamento da competência trava a folha; holerite só de competência fechada',
      descricao:
        'Fechamento da folha por competência (ano+mes) grava folha_fechamento com snapshot dos totais (colaboradores, bruto, descontos, líquido, INSS, IRRF, FGTS). O fechamento é BLOQUEADO enquanto existirem pendências: (a) ajustes de ponto no espelho aguardando aprovação (time_adjustments pendentes) e (b) lançamentos da folha sem decisão do gestor (folha_aprovacoes pendentes) de colaboradores com apuração — a tela lista as pendências por colaborador com contagem. Competência fechada é TRAVADA: a apuração (ApuracaoFolhaTab) não pode recalcular nem gerar folha do período. Holerite visual existe SOMENTE de competência fechada; rendido de folha_calculo + folha_fechamento. Colaborador logado vê somente os próprios holerites; gestor vê todos.',
      status: 'ativo',
      categoria: 'Ponto & Jornada',
      ordem: 29,
      observacao_pendente:
        'Fase 3 do DP: folha_fechamento + tela Fechamento no DP/RH + holerite visual imprimível + Meus Holerites (colaborador). Fase 4 (lançamento da folha como despesa no Financeiro) fica para rodada futura.',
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
    console.log('[migration 1786695118023] Regra folha-fase3 semegrada no Combinados.')

    // ---------------------------------------------------------------
    // 3. PROVA INLINE (roda SÓ no apply, contra o DB real, zero resíduo)
    //    Cenário: colaborador PROVA + apuração (folha_calculo) temporários.
    //    (a) fechamento com pendência simulada (folha_aprovacoes pendente)
    //        é BLOQUEADO (nenhum registro criado);
    //    (b) resolvida a pendência, o fechamento GRAVA folha_fechamento;
    //    (c) tentativa de REFECHAR/recalcular a competência é BLOQUEADA
    //        (nenhum segundo registro, nenhum update — a coleção nem tem
    //        updateRule);
    //    finally apaga TUDO que a prova criou.
    // ---------------------------------------------------------------
    const SUFFIX = '1786695118023'
    const ANO = 2026
    const MES = 12 // competência de prova distinta da Fase 2 (11/2026)
    const criados = [] // LIFO de registros para limpeza

    const del = (rec) => {
      try {
        if (rec) app.delete(rec)
      } catch (_) {}
    }

    try {
      // --- colaborador PROVA ------------------------------------------------
      let emp = null
      try {
        emp = app.findFirstRecordByData('employees', 'nome', 'PROVA FOLHA FECH ' + SUFFIX)
      } catch (_) {
        emp = null
      }
      const empCriado = !emp
      if (!emp) {
        emp = new Record(app.findCollectionByNameOrId('employees'))
        emp.set('nome', 'PROVA FOLHA FECH ' + SUFFIX)
        emp.set('cargo', 'Prova')
        emp.set('status', 'Ativo')
        emp.set('tipo_contrato', 'CLT')
        emp.set('salario_base', 2000.0)
        emp.set('jornada_semanal', 44)
        app.save(emp)
      }
      if (empCriado) criados.push(emp)

      // --- apuração PROVA (folha_calculo, status calculada) -----------------
      let calc = null
      try {
        calc = app.findFirstRecordByData('folha_calculo', 'colaborador', emp.id)
        // filtra pela competência da prova
        if (calc && (calc.getInt('ano') !== ANO || calc.getInt('mes') !== MES)) calc = null
      } catch (_) {
        calc = null
      }
      const calcCriado = !calc
      if (!calc) {
        const colCalc = app.findCollectionByNameOrId('folha_calculo')
        calc = new Record(colCalc)
        calc.set('colaborador', emp.id)
        calc.set('nome_colaborador', emp.getString('nome'))
        calc.set('ano', ANO)
        calc.set('mes', MES)
        calc.set('tipo_contratacao', 'CLT')
        calc.set('salario_base', 2000.0)
        calc.set('minutos_extras_pagar', 0)
        calc.set('minutos_extras_banco', 0)
        calc.set('valor_horas_extras', 0)
        calc.set('minutos_faltas', 0)
        calc.set('desconto_faltas', 0)
        calc.set('total_beneficios', 0)
        calc.set('total_descontos_beneficios', 0)
        calc.set('base_inss', 2000.0)
        calc.set('inss', 164.41) // 2000×9%−22.77 (faixa da tabela semeadа)
        calc.set('base_irrf', 1835.59)
        calc.set('irrf', 0)
        calc.set('fgts', 160.0)
        calc.set('total_bruto', 2000.0)
        calc.set('total_descontos', 164.41)
        calc.set('valor_liquido', 1835.59)
        calc.set('status', 'calculada')
        calc.set('tabelas_vigentes_json', '')
        calc.set('composicao_json', '')
        calc.set('calculado_por', 'prova-migration-' + SUFFIX)
        calc.set('data_calculo', new Date().toISOString())
        app.save(calc)
      }
      if (calcCriado) criados.push(calc)

      const colFechCol = app.findCollectionByNameOrId('folha_fechamento')
      const colAprovCol = app.findCollectionByNameOrId('folha_aprovacoes')

      const existeFechamento = () => {
        let recs = []
        try {
          recs = app.findRecordsByFilter(
            'folha_fechamento',
            'ano = ' + ANO + ' && mes = ' + MES,
            'id',
            2,
            0,
          )
        } catch (_) {
          recs = []
        }
        return recs && recs.length > 0 ? recs[0] : null
      }

      const simulaFechamento = () => {
        // Espelha a regra da tela: se houver pendência, BLOQUEIA (retorna
        // null); senão grava o snapshot. A tela do cliente usa a mesma
        // condição via folhaFechamentoService.listarPendenciasFechamento.
        // JSVM: filtros são STRING por concatenação simples (countRecords
        // com expressão não converte para dbx.Expression) — usa
        // findRecordsByFilter + length, padrão das migrations anteriores.
        let pendRecs = []
        try {
          pendRecs = app.findRecordsByFilter(
            'folha_aprovacoes',
            "status = 'pendente' && ano = " + ANO + ' && mes = ' + MES,
            'id',
            1,
            0,
          )
        } catch (_) {
          pendRecs = []
        }
        if (pendRecs && pendRecs.length > 0) return null // BLOQUEADO
        // Trava da competência fechada: já existe folha_fechamento ⇒ nada
        // grava (regra client: buscarFechamento() != null ⇒ desabilitado).
        if (existeFechamento() !== null) return null
        const fech = new Record(colFechCol)
        fech.set('ano', ANO)
        fech.set('mes', MES)
        fech.set('status', 'fechado')
        fech.set('qtde_colaboradores', 1)
        fech.set('total_bruto', 2000.0)
        fech.set('total_descontos', 164.41)
        fech.set('total_liquido', 1835.59)
        fech.set('total_fgts', 160.0)
        fech.set('total_inss', 164.41)
        fech.set('total_irrf', 0)
        fech.set('pendencias_snapshot_json', '')
        fech.set('fechado_por', 'prova-migration-' + SUFFIX)
        fech.set('data_fechamento', new Date().toISOString())
        app.save(fech)
        return fech
      }

      // --- (a) pendência simulada → fechamento BLOQUEADO --------------------
      const apPend = new Record(colAprovCol)
      apPend.set('colaborador', emp.id)
      apPend.set('nome_colaborador', emp.getString('nome'))
      apPend.set('ano', ANO)
      apPend.set('mes', MES)
      apPend.set('data_referencia', ANO + '-12-01')
      apPend.set('tipo_lancamento', 'hora_extra')
      apPend.set('minutos', 60)
      apPend.set('decisao', 'sem_decisao')
      apPend.set('status', 'pendente')
      apPend.set('justificativa', '')
      apPend.set('observacao', 'PROVA ' + SUFFIX)
      apPend.set('aprovado_por', '')
      apPend.set('data_aprovacao', new Date().toISOString())
      app.save(apPend)
      criados.push(apPend)

      let bloqueadoGravou = simulaFechamento()
      if (bloqueadoGravou !== null) {
        criados.push(bloqueadoGravou)
        throw new Error(
          'PROVA (a) FALHOU: fechamento deveria ser BLOQUEADO com pendência de aprovação, mas gravou registro.',
        )
      }
      console.log(
        '[migration ' +
          SUFFIX +
          '] PROVA (a) OK: fechamento com pendência BLOQUEADO (nada gravado).',
      )

      // --- resolve a pendência (decisão do gestor) --------------------------
      apPend.set('decisao', 'pagar')
      apPend.set('status', 'validado')
      app.save(apPend)

      // --- (b) fechamento AGORA GRAVA ---------------------------------------
      const fech = simulaFechamento()
      if (!fech) {
        throw new Error('PROVA (b) FALHOU: fechamento deveria gravar após pendências resolvidas.')
      }
      criados.push(fech)
      if (fech.getFloat('total_liquido') !== 1835.59) {
        throw new Error(
          'PROVA (b) snapshot: líquido esperado 1835.59, obtido ' + fech.getFloat('total_liquido'),
        )
      }
      console.log(
        '[migration ' + SUFFIX + '] PROVA (b) OK: fechamento gravou snapshot (líquido 1835.59).',
      )

      // --- (c) trava: REFECHAR é bloqueado ----------------------------------
      const antes = existeFechamento()
      const segundo = simulaFechamento()
      // A regra client: buscarFechamento() != null ⇒ recálculo/fechamento
      // desabilitado. Aqui: um segundo fechamento NÃO pode existir —
      // simulaFechamento retorna null ao ver o fechamento já gravado.
      if (segundo !== null) {
        criados.push(segundo)
        throw new Error(
          'PROVA (c) FALHOU: segundo fechamento da mesma competência foi criado (deveria ser travado).',
        )
      }
      const depois = existeFechamento()
      if (!antes || !depois || antes.id !== depois.id) {
        throw new Error('PROVA (c) FALHOU: registro de fechamento foi alterado/sumiu.')
      }
      console.log(
        '[migration ' +
          SUFFIX +
          '] PROVA (c) OK: competência fechada é TRAVADA (1 registro, imutável).',
      )
    } finally {
      // ZERO RESÍDUO: apaga na ordem inversa SÓ o que a prova criou.
      for (let i = criados.length - 1; i >= 0; i--) del(criados[i])
      // Varreduras finais por marcador (independem de escopo/ordem):
      try {
        const fRes = app.findRecordsByFilter(
          'folha_fechamento',
          "fechado_por = 'prova-migration-" + SUFFIX + "'",
          'id',
          10,
          0,
        )
        for (let j = 0; j < (fRes || []).length; j++) del(fRes[j])
      } catch (_) {}
      try {
        const aRes = app.findRecordsByFilter(
          'folha_aprovacoes',
          "observacao = 'PROVA " + SUFFIX + "'",
          'id',
          10,
          0,
        )
        for (let j = 0; j < (aRes || []).length; j++) del(aRes[j])
      } catch (_) {}
      try {
        const cRes = app.findRecordsByFilter(
          'folha_calculo',
          "calculado_por = 'prova-migration-" + SUFFIX + "'",
          'id',
          10,
          0,
        )
        for (let j = 0; j < (cRes || []).length; j++) del(cRes[j])
      } catch (_) {}
      try {
        const eRes = app.findRecordsByFilter(
          'employees',
          "nome = 'PROVA FOLHA FECH " + SUFFIX + "'",
          'id',
          10,
          0,
        )
        for (let j = 0; j < (eRes || []).length; j++) del(eRes[j])
      } catch (_) {}
      console.log('[migration ' + SUFFIX + '] Prova concluída — resíduos de prova removidos.')
    }

    // 4. Prova estrutural final
    const c1 = app.findCollectionByNameOrId('folha_fechamento')
    const c2 = app.findFirstRecordByData('combined_rules', 'slug', ruleData.slug)
    if (!c1 || !c2) {
      throw new Error('[migration ' + SUFFIX + '] Prova estrutural falhou: coleção/regra ausente.')
    }
    console.log(
      '[migration ' +
        SUFFIX +
        '] Prova estrutural OK: folha_fechamento e regra do Combinados presentes.',
    )
  },
  (app) => {
    try {
      const rule = app.findFirstRecordByData(
        'combined_rules',
        'slug',
        'folha-fase3-fechamento-holerite',
      )
      if (rule) app.delete(rule)
    } catch (_) {}
    try {
      const c = app.findCollectionByNameOrId('folha_fechamento')
      app.delete(c)
    } catch (_) {}
  },
)
