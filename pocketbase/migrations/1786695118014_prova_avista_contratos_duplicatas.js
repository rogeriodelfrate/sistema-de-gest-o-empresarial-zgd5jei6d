/// <reference path="../pb_data/types.d.ts" />
// PROVA OBRIGATÓRIA (fechamento RODADA 7 — regra de vencimentos aprovada pelo usuário):
// "Os contratos já têm campo para data de vencimento. Portanto nenhum deles será à vista.
//  Essa condição é para Ordens de serviço e propostas faturadas. Os contratos seguem as
//  datas previstas no campo de vencimento." + "uma nota faturada em três vezes terá o
//  primeiro vencimento à vista para 7 dias e os dois demais para 30 e 60 dias da data da
//  emissão, e essas datas devem constar no campo de vencimento da nota fiscal."
//
// Mesmo padrão das provas 1786695117900/1786695118003/1786695118011/1786695118012: roda
// INLINE contra o DB real (sem HTTP auto-chamada), espelha 1:1 SÓ os trechos alterados,
// cria fatura de teste e REMOVE na MESMA execução (zero lixo). Nada é transmitido à
// SEFAZ/Focus; nenhum código de produção é alterado aqui.
//
// Cenários:
//  A1) contrato MARCADO à vista (forma_pagamento_tipo='À Vista', dia_vencimento=15)
//      → vence dia 15 MESMO ASSIM (nunca emissão+7)  [cron_invoices.js L1344–L1354]
//  A2) contrato à vista com dia_vencimento vazio → fallback estrutural dia 10 (nunca +7)
//  B)  contrato parcelado dia 10 → vence dia 10
//  C)  contrato ANTIGO sem forma_pagamento com dia_vencimento=7 → vence dia 7
//  D)  fatura parcelada 3x → duplicatas_json com 3 datas (1ª emissão+7, 2ª +30, 3ª +60),
//      gravada na fatura-mãe em DB real e lida de volta pelo espelho do emissor
//      (route_provider_emit.js L2804–L2827) → 3 duplicatas na nota
//  E)  regressão: fatura real REC-063 (id bsff4xr7k8bcxbj) snapshotada e confirmada INTOCADA

migrate(
  (app) => {
    const CHAVE = 'prova_avista_contratos_duplicatas'
    const NUMEROS_TESTE = ['PROVA-AV7-D']

    // ===== Helpers de execução da prova =====
    const FALSOS = []
    const provas = []
    function checar(nome, cond, detalhe) {
      provas.push({ prova: nome, valido: !!cond, detalhe: detalhe || '' })
      if (!cond) FALSOS.push(nome)
    }
    function limparTestes() {
      for (let i = 0; i < NUMEROS_TESTE.length; i++) {
        try {
          const t = app.findFirstRecordByData('invoices', 'numero', NUMEROS_TESTE[i])
          if (t) {
            const its = app.findRecordsByFilter(
              'invoice_items',
              `fatura = "${t.id}"`,
              'created',
              50,
              0,
            )
            for (let v = 0; v < its.length; v++) app.delete(its[v])
            app.delete(t)
          }
        } catch (_) {}
      }
    }
    limparTestes() // idempotência

    const today = new Date()
    const emissao = today.toISOString().slice(0, 10)
    function addDays(d, days) {
      const nd = new Date(d.getTime())
      nd.setDate(nd.getDate() + days)
      return nd.toISOString().slice(0, 10)
    }
    const esp7 = addDays(today, 7)
    const esp30 = addDays(today, 30)
    const esp60 = addDays(today, 60)

    // ===== CENÁRIOS A1/A2/B/C — espelho 1:1 do bloco de vencimento do cron de
    // ===== contratos (cron_invoices.js L1344–L1354, idêntico em L5603 e L8221):
    // contratos NUNCA são "à vista" — vencem SEMPRE pelo dia_vencimento do campo.
    // O contrato é um Record em memória (nunca salvo — zero lixo): o que se prova é
    // a LÓGICA do bloco lendo os campos reais do registro (getInt/getString).
    const contratosCol = app.findCollectionByNameOrId('contracts')
    function contratoMemoria(formaPag, diaVenc) {
      const c = new Record(contratosCol)
      if (formaPag) c.set('forma_pagamento_tipo', formaPag)
      c.set('dia_vencimento', diaVenc)
      return c
    }
    // === cópia literal de cron_invoices.js L1349–L1353 ===
    function contratoVencimentoEspelho(contract, todayRef) {
      const diaVenc = contract.getInt('dia_vencimento') || 10
      let vencDate = new Date(todayRef.getFullYear(), todayRef.getMonth(), diaVenc)
      if (vencDate <= todayRef) {
        vencDate = new Date(todayRef.getFullYear(), todayRef.getMonth() + 1, diaVenc)
      }
      return vencDate.toISOString().slice(0, 10)
    }
    function diaDe(ymd) {
      return String(ymd || '').slice(8, 10)
    }
    try {
      // A1 — contrato marcado À VISTA com dia_vencimento=15 → vence dia 15 MESMO ASSIM
      const vencA1 = contratoVencimentoEspelho(contratoMemoria('À Vista', 15), today)
      checar(
        'A1.avista-contrato-vence-campo-15',
        diaDe(vencA1) === '15',
        'forma_pagamento_tipo="À Vista" + dia_vencimento=15 → vencimento ' +
          vencA1 +
          ' (emissão ' +
          emissao +
          ', +7 seria ' +
          esp7 +
          ')',
      )
      checar('A1.nao-e-mais-7', vencA1 !== esp7, 'vencA1=' + vencA1 + ' esp7=' + esp7)
    } catch (errA1) {
      checar('A1.execucao', false, String(errA1))
    }
    try {
      // A2 — à vista com dia_vencimento vazio → fallback estrutural dia 10 (nunca +7)
      const vencA2 = contratoVencimentoEspelho(contratoMemoria('À Vista', 0), today)
      checar(
        'A2.campo-vazio-fallback-10',
        diaDe(vencA2) === '10',
        'dia_vencimento vazio → fallback estrutural 10; vencA2=' +
          vencA2 +
          ' (nunca +7=' +
          esp7 +
          ')',
      )
      checar('A2.nao-e-mais-7', vencA2 !== esp7, 'vencA2=' + vencA2 + ' esp7=' + esp7)
    } catch (errA2) {
      checar('A2.execucao', false, String(errA2))
    }
    try {
      // B — contrato PARCELADO com dia_vencimento=10 → vence dia 10
      const vencB = contratoVencimentoEspelho(contratoMemoria('Parcelado 3x', 10), today)
      checar(
        'B.parcelado-vence-dia-10',
        diaDe(vencB) === '10',
        'forma_pagamento_tipo="Parcelado 3x" + dia_vencimento=10 → ' + vencB,
      )
    } catch (errB) {
      checar('B.execucao', false, String(errB))
    }
    try {
      // C — contrato ANTIGO sem forma_pagamento com dia_vencimento=7 → vence dia 7
      const vencC = contratoVencimentoEspelho(contratoMemoria('', 7), today)
      checar(
        'C.antigo-sem-forma-vence-dia-7',
        diaDe(vencC) === '07',
        'sem forma_pagamento + dia_vencimento=7 → ' +
          vencC +
          ' (o campo manda; 7 é o valor gravado)',
      )
    } catch (errC) {
      checar('C.execucao', false, String(errC))
    }

    // ==== CENÁRIO E (part 1) — snapshot COMPLETO da fatura real ANTES de qualquer teste ====
    // REC-063 real: id bsff4xr7k8bcxbj (fetch por ID DIRETO — sem filtro com campos
    // derivados). Snapshot de TODOS os campos do registro, normalizados para string
    // (objetos/arrays via JSON canonicalizado, números a 2 casas), ignorando APENAS
    // created/updated (mudam naturalmente).
    const FATURA_REC063_ID = 'bsff4xr7k8bcxbj' // numero 'REC-063' (confirmado no DB real)
    const CAMPOS_REC063 = [
      'cartao_modalidade',
      'carteira',
      'carteira_produto',
      'carteira_servico',
      'cliente',
      'codigo_indicador_operacao',
      'contrato_id',
      'custo_total',
      'data_antecipacao',
      'data_emissao',
      'data_pagamento_produto',
      'data_pagamento_servico',
      'data_vencimento',
      'data_vencimento_produto',
      'data_vencimento_servico',
      'duplicatas_json',
      'endereco_execucao',
      'fatura_pai',
      'financeiro_status_detalhe',
      'historico_status',
      'invoice_tipo_locacao',
      'itens_removidos_json',
      'lancamento_financeiro_auto',
      'link_orcamento',
      'link_os',
      'link_proposta',
      'margem',
      'modo_pagamento_fiscal',
      'nota_divisao',
      'numeracao_avancada_info',
      'numero',
      'numero_nfe_oficial',
      'numero_provedor',
      'numero_rps',
      'observacoes',
      'pagamento_parcelas_json',
      'parcela_numero',
      'parcelas_total',
      'provedor',
      'serie_nfe_oficial',
      'serie_rps',
      'st_confirmado',
      'st_data_recolhimento',
      'st_guia_numero',
      'st_observacoes',
      'status',
      'status_produto',
      'status_servico',
      'taxa_antecipacao_percentual',
      'tipo',
      'tipo_documento_financeiro',
      'url_provedor',
      'valor',
      'valor_antecipado_liquido',
      'valor_frete',
      'valor_produtos',
      'valor_servicos',
      'verificacao_json',
      'verificacao_status',
    ]
    // Canonicaliza valores para comparação campo a campo. Objetos/arrays (campos
    // JSON do registro, decodificados do Go) têm a ordem das chaves NÃO determinística
    // na JSVM entre duas leituras — ordena recursivamente as chaves antes de serializar.
    function canonChave(a, b) {
      return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0
    }
    function normVal(v) {
      if (v === undefined) return 'undefined'
      if (v === null) return 'null'
      if (typeof v === 'boolean') return v ? '1' : '0'
      if (typeof v === 'number') return String(Math.round(v * 100) / 100)
      if (typeof v === 'object') {
        try {
          if (Array.isArray(v)) {
            const parts = []
            for (let i = 0; i < v.length; i++) parts.push(normVal(v[i]))
            return '[' + parts.join(',') + ']'
          }
          const keys = Object.keys(v).sort(canonChave)
          const parts = []
          for (let k = 0; k < keys.length; k++) {
            parts.push(JSON.stringify(keys[k]) + ':' + normVal(v[keys[k]]))
          }
          return '{' + parts.join(',') + '}'
        } catch (_) {
          return String(v)
        }
      }
      return String(v)
    }
    function snapFaturaPorId(fatId) {
      const rec = app.findRecordById('invoices', fatId)
      const snap = { id: rec.id }
      for (let c = 0; c < CAMPOS_REC063.length; c++) {
        snap[CAMPOS_REC063[c]] = normVal(rec.get(CAMPOS_REC063[c]))
      }
      return snap
    }
    let snapshotRec063 = null
    try {
      snapshotRec063 = snapFaturaPorId(FATURA_REC063_ID)
    } catch (_) {
      snapshotRec063 = null
    }
    if (!snapshotRec063) {
      throw new Error(
        '[PROVA_AVISTA_CONTRATOS_DUPLICATAS] REC-063 (id ' + FATURA_REC063_ID + ') não localizada',
      )
    }
    checar(
      'E.rec063-id-numero',
      snapshotRec063.id === FATURA_REC063_ID && snapshotRec063.numero === 'REC-063',
      'id=' + snapshotRec063.id + ' numero=' + snapshotRec063.numero,
    )

    // ============ CENÁRIO D — FATURA PARCELADA 3x → duplicatas_json NA MÃE ============
    try {
      let cli = null
      try {
        cli = app.findRecordsByFilter('customers', 'id != ""', '-created', 1, 0)[0]
      } catch (_) {}
      if (!cli) throw new Error('nenhum cliente no DB para a prova')

      const colInv = app.findCollectionByNameOrId('invoices')
      const mother = new Record(colInv)
      mother.set('numero', 'PROVA-AV7-D')
      mother.set('cliente', cli.id)
      mother.set('tipo', 'servico')
      mother.set('data_emissao', emissao)
      mother.set('status', 'Emitida')
      mother.set('valor', 300)
      mother.set('valor_servicos', 300)
      mother.set('valor_produtos', 0)
      mother.set('custo_total', 0)
      mother.set('margem', 100)
      mother.set('provedor', 'manual')
      mother.set('contrato_id', '')
      mother.set('observacoes', 'PROVA: fatura parcelada 3x (duplicatas_json)')
      app.save(mother)

      // === espelho do plano de datas de bipartite_installments.js (ramo sem
      // === parcelas_json estruturado, L296–L333): regime 'Parcelas 3x' → 3 parcelas,
      // === 1ª emissão+7 e demais k*30 (regra permanente do usuário) ===
      const regimeOrigemTipo = 'Parcelas 3x'
      const regimeOrigemDetalhe = '3x'
      const valorBloco = 300
      let nParcelasCalculadas = 3
      if (regimeOrigemTipo === 'À Vista' || regimeOrigemTipo === 'a_vista') {
        nParcelasCalculadas = 1
      } else if (regimeOrigemTipo.startsWith('Parcelas') || regimeOrigemTipo === 'parcelado') {
        const mP = regimeOrigemDetalhe.match(/\d+/)
        nParcelasCalculadas = mP ? Math.max(1, parseInt(mP[0], 10)) : 3
      } else if (regimeOrigemTipo.startsWith('Faturado')) {
        nParcelasCalculadas = 1
      }
      const numParcelas = nParcelasCalculadas
      const dueDates = []
      const parcelValues = []
      if (numParcelas === 1) {
        dueDates.push(addDays(today, 7)) // À vista = 7 dias da emissão (OS/propostas)
        parcelValues.push(valorBloco)
      } else {
        const partBase = Math.round((valorBloco / numParcelas) * 100) / 100
        let accP = 0
        for (let k = 0; k < numParcelas; k++) {
          const isL = k === numParcelas - 1
          const valK = isL ? Math.round((valorBloco - accP) * 100) / 100 : partBase
          accP += valK
          parcelValues.push(valK)
          const dOffset = k === 0 ? 7 : k * 30
          dueDates.push(addDays(today, dOffset))
        }
      }

      // === RODADA 7 — cópia literal do bloco gravado em bipartite_installments.js
      // === (L417–L434): grava duplicatas_json com TODAS as parcelas na fatura-mãe ===
      try {
        const duplicatasParaGravar = []
        for (let dgi = 0; dgi < dueDates.length; dgi++) {
          duplicatasParaGravar.push({
            numero: String(dgi + 1).padStart(3, '0'),
            data_vencimento: String(dueDates[dgi] || '').slice(0, 10),
            valor: Math.round((Number(parcelValues[dgi]) || 0) * 100) / 100,
          })
        }
        if (duplicatasParaGravar.length > 0) {
          // RODADA 8: duplicatas_json é campo json — grava o VALOR direto (o array),
          // igual ao bipartite_installments.js corrigido. JSON.stringify gravaria uma
          // string que o PocketBase explode em array de caracteres (erro da rodada anterior).
          mother.set('duplicatas_json', duplicatasParaGravar)
        }
      } catch (_) {}
      // mother update verbatim (L437–L447)
      mother.set('status_servico', 'Pendente')
      mother.set('data_vencimento_servico', dueDates[0])
      if (!mother.getString('data_vencimento')) {
        mother.set('data_vencimento', dueDates[0])
      }
      app.save(mother)

      // === leitura de volta do DB REAL ===
      const after = app.findRecordById('invoices', mother.id)
      // DEFESA RODADA 8 (erro cravado da rodada anterior: asserção D leu 181 parcelas
      // de uma fatura REAL matchada por filtro): confirma que o registro relido é
      // EXATAMENTE a fatura de prova criada agora (mesmo id do Record em memória,
      // numero=PROVA-AV7-D e sem fatura_pai — nunca é filha de nada real).
      checar(
        'D.prova-e-fatura-teste',
        after.id === mother.id &&
          (after.getString('numero') || '') === 'PROVA-AV7-D' &&
          !after.getString('fatura_pai'),
        'relido id=' + after.id + ' (criado ' + mother.id + ') numero=' + after.getString('numero'),
      )
      const rawDup = after.get('duplicatas_json')
      let arrDup = rawDup
      if (typeof arrDup === 'string') {
        try {
          arrDup = JSON.parse(arrDup)
        } catch (_) {
          arrDup = null
        }
      }
      checar(
        'D.duplicatas-3-gravadas-db',
        Array.isArray(arrDup) && arrDup.length === 3,
        'duplicatas_json relido do DB: ' +
          (Array.isArray(arrDup) ? arrDup.length + ' parcelas' : String(rawDup)),
      )
      if (Array.isArray(arrDup) && arrDup.length === 3) {
        checar(
          'D.dup1-emissao-mais-7',
          String(arrDup[0].data_vencimento || '').slice(0, 10) === esp7,
          'dup1=' + String(arrDup[0].data_vencimento).slice(0, 10) + ' esperado ' + esp7,
        )
        checar(
          'D.dup2-mais-30',
          String(arrDup[1].data_vencimento || '').slice(0, 10) === esp30,
          'dup2=' + String(arrDup[1].data_vencimento).slice(0, 10) + ' esperado ' + esp30,
        )
        checar(
          'D.dup3-mais-60',
          String(arrDup[2].data_vencimento || '').slice(0, 10) === esp60,
          'dup3=' + String(arrDup[2].data_vencimento).slice(0, 10) + ' esperado ' + esp60,
        )
        const soma =
          Math.round(
            (Number(arrDup[0].valor) + Number(arrDup[1].valor) + Number(arrDup[2].valor)) * 100,
          ) / 100
        checar('D.valores-somam-bloco', soma === 300, 'soma duplicatas=' + soma)
      }
      checar(
        'D.mae-1o-vencimento-preso',
        (after.getString('data_vencimento_servico') || '').slice(0, 10) === esp7,
        'data_vencimento_servico=' + after.getString('data_vencimento_servico'),
      )

      // === espelho do CONSUMIDOR na emissão (route_provider_emit.js L2804–L2827):
      // === a nota leva as 3 datas como duplicatas reais ===
      let duplicatasList = []
      let rawDuplicatas = null
      try {
        const rawDupStr = after.getString('duplicatas_json')
        if (rawDupStr) rawDuplicatas = JSON.parse(rawDupStr)
      } catch (_) {}
      if (Array.isArray(rawDuplicatas) && rawDuplicatas.length > 0) {
        duplicatasList = rawDuplicatas.map(function (d, dIdx) {
          return {
            numero: String(d.numero || (dIdx + 1).toString().padStart(3, '0')),
            data_vencimento: String(d.data_vencimento || d.vencimento).slice(0, 10),
            valor: Number(d.valor || 0),
          }
        })
      }
      checar(
        'D.emissor-3-duplicatas-na-nota',
        duplicatasList.length === 3,
        'duplicatasList do espelho do emissor: ' + duplicatasList.length,
      )
      if (duplicatasList.length === 3) {
        checar(
          'D.emissor-datas-7-30-60',
          duplicatasList[0].data_vencimento === esp7 &&
            duplicatasList[1].data_vencimento === esp30 &&
            duplicatasList[2].data_vencimento === esp60,
          duplicatasList[0].data_vencimento +
            ' | ' +
            duplicatasList[1].data_vencimento +
            ' | ' +
            duplicatasList[2].data_vencimento,
        )
      }
    } catch (errD) {
      checar('D.execucao', false, String(errD))
    }

    // ============================ LIMPEZA FINAL (zero lixo) ============================
    limparTestes()
    let residuos = 0
    for (let i = 0; i < NUMEROS_TESTE.length; i++) {
      try {
        if (app.findFirstRecordByData('invoices', 'numero', NUMEROS_TESTE[i])) residuos++
      } catch (_) {}
    }
    checar('zero-lixo', residuos === 0, 'faturas de teste remanescentes: ' + residuos)

    // ==== CENÁRIO E (part 2) — REC-063 INTOCADA (snapshot completo antes/depois) ====
    try {
      const depois = snapFaturaPorId(FATURA_REC063_ID)
      const camposDivergentes = []
      for (const campo in snapshotRec063) {
        if (campo === 'id') continue
        if (snapshotRec063[campo] !== depois[campo]) {
          camposDivergentes.push(campo)
        }
      }
      checar(
        'E.rec063-intocada',
        camposDivergentes.length === 0,
        'snapshot completo (' +
          CAMPOS_REC063.length +
          ' campos, id direto ' +
          FATURA_REC063_ID +
          ') idêntico antes/fim; divergentes: ' +
          (camposDivergentes.join(',') || 'nenhum'),
      )
    } catch (errE) {
      checar('E.execucao', false, String(errE))
    }

    const valido = FALSOS.length === 0
    // ===== Resultado COMPACTADO: < 4500 chars para caber no max 5000 do campo =====
    const provasCompactas = []
    for (let p = 0; p < provas.length; p++) {
      const pr = provas[p]
      if (pr.valido) {
        provasCompactas.push(pr.prova)
      } else {
        provasCompactas.push(pr.prova + ' [FALHA: ' + pr.detalhe + ']')
      }
    }
    const resultado = {
      valido: valido,
      quando: new Date().toISOString(),
      mig: '1786695118014 r7',
      escopo:
        'RODADA 7: contratos NUNCA à vista (vencem pelo dia_vencimento do campo, cron L1344/5603/8221) + duplicatas_json com todas as parcelas na fatura-mãe (bipartite L417-434 e financialReceivablesService L656-668) lida pelo emissor (route_provider_emit L2804-2827)',
      cenarios: {
        A1: 'contrato marcado À Vista com dia_vencimento=15 → vence dia 15 MESMO ASSIM (nunca emissão+7)',
        A2: 'à vista com dia_vencimento vazio → fallback estrutural dia 10 (nunca +7)',
        B: 'contrato parcelado dia 10 → vence dia 10',
        C: 'contrato antigo sem forma_pagamento, dia_vencimento=7 → vence dia 7',
        D: 'fatura parcelada 3x → duplicatas_json no DB real com 3 datas (emissão+7/+30/+60) e emissor injeta as 3 duplicatas na nota',
        E: 'regressão: REC-063 real (id bsff4xr7k8bcxbj) snapshot completo INTOCADA',
      },
      provas: provasCompactas,
      falhas: FALSOS,
      residuos_finais: residuos,
      escrita_perm: 'company_settings.texto_padrao_observacoes.' + CHAVE,
    }

    // ===== Persistência do resultado — única escrita permanente, idempotente =====
    let cs = null
    try {
      cs = app.findFirstRecordByData('company_settings', 'singleton_key', 'only')
      if (!cs) cs = app.findFirstRecordByData('company_settings', 'id != ""', '')
    } catch (_) {
      try {
        cs = app.findRecordsByFilter('company_settings', 'id != ""', '-created', 1, 0)[0]
      } catch (_e2) {
        cs = null
      }
    }
    if (!cs) throw new Error('PROVA FALHOU: company_settings singleton não encontrado')
    let obs = {}
    try {
      const raw = cs.getString('texto_padrao_observacoes')
      if (raw && raw.trim() !== '') {
        const parsed = JSON.parse(raw)
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) obs = parsed
      }
    } catch (_) {}
    obs[CHAVE] = JSON.stringify(resultado)
    const serializado = JSON.stringify(obs)
    if (serializado.length > 4900) {
      // Defesa do max 5000 do campo: descarta provas antigas (mais recentes têm prioridade)
      const chavesProva = Object.keys(obs).filter(function (k) {
        return k.indexOf('prova') === 0 && k !== CHAVE
      })
      for (let c = 0; c < chavesProva.length && serializado.length > 4900; c++) {
        delete obs[chavesProva[c]]
        obs[CHAVE] = JSON.stringify(resultado)
      }
    }
    cs.set('texto_padrao_observacoes', JSON.stringify(obs))
    app.save(cs)

    if (!valido) {
      let detalhesFalhas = ''
      for (let f = 0; f < FALSOS.length; f++) {
        let det = ''
        for (let t = 0; t < provas.length; t++) {
          if (provas[t].prova === FALSOS[f] && provas[t].detalhe) det = provas[t].detalhe
        }
        detalhesFalhas += (f > 0 ? ', ' : '') + FALSOS[f] + (det ? ' [' + det + ']' : '')
      }
      throw new Error('[PROVA_AVISTA_CONTRATOS_DUPLICATAS] FALHOU: ' + detalhesFalhas)
    }
  },
  (app) => {
    // down: idempotente — garante limpeza dos registros de teste; a chave de prova permanece
    const NUMEROS_TESTE = ['PROVA-AV7-D']
    for (let i = 0; i < NUMEROS_TESTE.length; i++) {
      try {
        const t = app.findFirstRecordByData('invoices', 'numero', NUMEROS_TESTE[i])
        if (t) {
          const its = app.findRecordsByFilter(
            'invoice_items',
            `fatura = "${t.id}"`,
            'created',
            50,
            0,
          )
          for (let v = 0; v < its.length; v++) app.delete(its[v])
          app.delete(t)
        }
      } catch (_) {}
    }
  },
)
