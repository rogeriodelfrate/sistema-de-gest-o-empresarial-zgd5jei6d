/// <reference path="../pb_data/types.d.ts" />

// Fase 1 do DP (folha de pagamento): coleção folha_aprovacoes — base da folha
// gerada pela validação do gestor no Espelho de Ponto (horas extras: pagar ×
// banco de horas, por lançamento) + regra no painel Combinados
// (categoria Ponto & Jornada, ordem livre após a 26 do GPS nacional).
// Idempotente: coleção e regra só são criadas se não existirem.
migrate(
  (app) => {
    // 1. Coleção folha_aprovacoes (idempotente)
    let col = null
    try {
      col = app.findCollectionByNameOrId('folha_aprovacoes')
    } catch (_) {
      col = null
    }
    if (!col) {
      col = new Collection({
        name: 'folha_aprovacoes',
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
          { name: 'data_referencia', type: 'text' },
          {
            name: 'tipo_lancamento',
            type: 'select',
            values: ['hora_extra', 'falta', 'aprovacao_mensal'],
            required: true,
          },
          { name: 'minutos', type: 'number' },
          {
            name: 'decisao',
            type: 'select',
            values: ['pagar', 'banco', 'sem_decisao'],
            required: true,
          },
          { name: 'status', type: 'select', values: ['validado', 'pendente'], required: true },
          { name: 'justificativa', type: 'text' },
          { name: 'observacao', type: 'text' },
          { name: 'aprovado_por', type: 'text' },
          { name: 'data_aprovacao', type: 'text' },
          { name: 'snapshot_json', type: 'text' },
        ],
      })
      app.save(col)
      console.log('[migration 1786695118021] Coleção folha_aprovacoes criada.')
    }

    // 2. Regra no painel Combinados (idempotente)
    let combinedRulesCol = null
    try {
      combinedRulesCol = app.findCollectionByNameOrId('combined_rules')
    } catch (_) {
      combinedRulesCol = null
    }
    if (!combinedRulesCol) {
      throw new Error(
        '[migration 1786695118021] Coleção combined_rules não encontrada — não é possível semear a regra.',
      )
    }
    const ruleData = {
      slug: 'ponto-aprovacao-horas-base-folha',
      titulo:
        'Aprovação de horas do espelho pelo gestor (pagar × banco de horas) é a base da folha',
      descricao:
        'Aprovação de horas do espelho pelo gestor (pagar × banco de horas) é a base da folha; ajuste de ponto com justificativa na mesma tela; nada entra na folha sem validação do gestor (Fase 1 do DP). A decisão pagar × banco fica registrada por lançamento na coleção folha_aprovacoes, com referência de mês/ano, colaborador, gestor que aprovou e data da aprovação.',
      status: 'ativo',
      categoria: 'Ponto & Jornada',
      ordem: 27,
      observacao_pendente:
        'Fase 1 do DP: gestor valida horas extras (pagar × banco) por lançamento no Espelho de Ponto e lança ajuste de ponto com justificativa na mesma tela. Base consumida pela Fase 2 (motor de folha); trava de fechamento é Fase 3.',
      data_registro: new Date().toISOString(),
      data_ultima_atualizacao: new Date().toISOString(),
    }

    let existing = null
    try {
      existing = app.findFirstRecordByData('combined_rules', 'slug', ruleData.slug)
    } catch (_) {
      existing = null
    }
    if (existing) {
      existing.set('titulo', ruleData.titulo)
      existing.set('descricao', ruleData.descricao)
      existing.set('status', ruleData.status)
      existing.set('categoria', ruleData.categoria)
      existing.set('ordem', ruleData.ordem)
      existing.set('observacao_pendente', ruleData.observacao_pendente)
      existing.set('data_ultima_atualizacao', ruleData.data_ultima_atualizacao)
      app.save(existing)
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

    // 3. Prova (roda SÓ no apply, inline contra o DB real):
    //    releitura estrutural — coleção e regra devem existir.
    const checkCol = app.findCollectionByNameOrId('folha_aprovacoes')
    if (!checkCol) {
      throw new Error('[migration 1786695118021] Prova falhou: folha_aprovacoes não encontrada')
    }
    const checkRule = app.findFirstRecordByData('combined_rules', 'slug', ruleData.slug)
    if (!checkRule) {
      throw new Error('[migration 1786695118021] Prova falhou: regra do Combinados não gravada')
    }
    console.log('[migration 1786695118021] Prova OK: coleção + regra do Combinados presentes.')
  },
  (app) => {
    try {
      const rule = app.findFirstRecordByData(
        'combined_rules',
        'slug',
        'ponto-aprovacao-horas-base-folha',
      )
      if (rule) app.delete(rule)
    } catch (_) {}
    try {
      const col = app.findCollectionByNameOrId('folha_aprovacoes')
      app.delete(col)
    } catch (_) {}
  },
)
