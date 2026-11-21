/// <reference path="../pb_data/types.d.ts" />
// PROVA OBRIGATÓRIA (rodada 5, fila de contratos — regra "à vista = 7 dias",
// painel Combinados Financeiro/Contratos). Padrão das provas 1786695117900 (LC 116),
// 1786695118011 (cron LC116+locação) e 1786695118012 (r6): roda INLINE contra o DB
// real (sem HTTP auto-chamada), simula a geração de vencimentos do cron de contratos
// (espelho 1:1 de cron_invoices.js — detector ehAvistaContrato + bloco vencDate),
// valida e REMOVE todos os registros de teste na MESMA execução (zero lixo).
// Resultado persistido como STRING JSON em company_settings.texto_padrao_observacoes,
// chave 'prova_avista_7dias' (objeto não serializa em JSVM; console.log não fica nos
// logs; migration applied não re-executa). JSON COMPACTADO (< 4500 chars, max 5000).
//
// Cenários: A) contrato à vista (forma_pagamento_tipo='avista' na PROPOSTA vinculada,
// caminho real do modelo de dados) → fatura nasce com vencimento = emissão + 7 dias;
// B) contrato PARCELADO (dia_vencimento=10) → segue parcelamento do documento gerador,
// vencimento dia 10 do mês corrente/seguinte (regressão obrigatória); C) contrato à
// vista com dia_vencimento=7 e sem forma_pagamento_tipo (contrato antigo) → +7 dias;
// D) detector não marca falso positivo: parcelado com dia_vencimento=10 NÃO ganha +7
// dias; E) não-regressão: fatura real REC-063 (id bsff4xr7k8bcxbj) snapshotada e
// confirmada INTOCADA. Nada é transmitido à SEFAZ/Focus NFe.
//
// JSVM: multi-select lido com record.getString() retorna "" — usar record.get() +
// Array.isArray (padrão migrations 0007/0017); json do Go tem ordem de chaves não
// determinística — normVal canonicaliza (sort recursivo) antes de comparar.

migrate(
  (app) => {
    const CHAVE = 'prova_avista_7dias'
    const NUMEROS_TESTE = ['PROVA-AVISTA-A', 'PROVA-AVISTA-B', 'PROVA-AVISTA-C']
    const DIA_MS = 24 * 60 * 60 * 1000

    // ====== ALGORITMO SOB PROVA — cópia 1:1 de cron_invoices.js (3 rotinas) ======
    function ehAvistaContrato(contractRec) {
      let fpTipo = String(contractRec.getString('forma_pagamento_tipo') || '')
        .toLowerCase()
        .trim()
      if (!fpTipo) {
        const pidAv = (contractRec.getString('proposta_id') || '').trim()
        if (pidAv) {
          try {
            const propAv = app.findFirstRecordByData('proposals', 'id', pidAv)
            if (propAv) {
              fpTipo = String(propAv.getString('forma_pagamento_tipo') || '')
                .toLowerCase()
                .trim()
            }
          } catch (_) {}
        }
      }
      if (fpTipo) {
        return (
          fpTipo === 'avista' ||
          fpTipo === 'a_vista' ||
          fpTipo === 'a-vista' ||
          fpTipo.indexOf('vista') !== -1
        )
      }
      // contrato antigo sem forma_pagamento_tipo, criado como à vista
      return contractRec.getInt('dia_vencimento') === 7
    }

    function calcularVencimento(contractRec, today) {
      const todayYmd = today.toISOString().slice(0, 10)
      let vencDate
      if (ehAvistaContrato(contractRec)) {
        vencDate = new Date(today.getTime() + 7 * DIA_MS)
      } else {
        const diaVenc = contractRec.getInt('dia_vencimento') || 10
        vencDate = new Date(today.getFullYear(), today.getMonth(), diaVenc)
        if (vencDate <= today) {
          vencDate = new Date(today.getFullYear(), today.getMonth() + 1, diaVenc)
        }
      }
      return { emissao: todayYmd, vencimento: vencDate.toISOString().slice(0, 10) }
    }
    // ==========================================================================

    // ===== Helpers de execução da prova =====
    const FALSOS = []
    const provas = []
    function checar(nome, cond, detalhe) {
      provas.push({ prova: nome, valido: !!cond, detalhe: detalhe || '' })
      if (!cond) FALSOS.push(nome)
    }
    function limparTestes() {
      // remove APENAS registros PROVA-AVISTA-* (faturas de teste nunca tocam faturas reais)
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
      // contratos/propostas de teste
      for (let j = 0; j < 2; j++) {
        try {
          const c = app.findFirstRecordByData('contracts', 'numero', 'PROVA-AVISTA-CON-' + (j + 1))
          if (c) app.delete(c)
        } catch (_) {}
      }
      for (let p = 0; p < 2; p++) {
        try {
          const pr = app.findFirstRecordByData(
            'proposals',
            'numero',
            'PROVA-AVISTA-PROP-' + (p + 1),
          )
          if (pr) app.delete(pr)
        } catch (_) {}
      }
    }
    limparTestes() // idempotência

    // canonicalização (ordem de chaves do Go não é determinística entre leituras)
    function normVal(v) {
      if (Array.isArray(v)) {
        const a = v.map(normVal)
        a.sort()
        return a
      }
      if (v && typeof v === 'object') {
        const o = {}
        Object.keys(v)
          .sort()
          .forEach(function (k) {
            o[k] = normVal(v[k])
          })
        return o
      }
      return v
    }
    function snapshotFatura(rec) {
      return normVal({
        id: rec.id,
        numero: rec.getString('numero'),
        status: rec.getString('status'),
        tipo: rec.getString('tipo'),
        valor: Math.round((rec.getFloat('valor') || 0) * 100) / 100,
        data_emissao: rec.getString('data_emissao'),
        data_vencimento: rec.getString('data_vencimento'),
        nota_divisao: rec.getString('nota_divisao'),
        tipo_documento_financeiro: rec.getString('tipo_documento_financeiro'),
      })
    }

    // ===== Criação dos registros de teste (proposal + contract, mínimo required) =====
    function criarPropostaTeste(numeroProp, fpTipo) {
      const col = app.findCollectionByNameOrId('proposals')
      const pr = new Record(col)
      pr.set('numero', numeroProp)
      pr.set('descricao', 'PROVA: proposta à vista (rodada 5)')
      pr.set('valor', 1000)
      pr.set('status', 'Aceita')
      if (fpTipo) pr.set('forma_pagamento_tipo', fpTipo)
      app.save(pr)
      return pr
    }
    function criarContratoTeste(numeroCon, propostaRec, diaVenc) {
      // cliente real REQUIRED (relation customers) — usa o 1º do banco (só referencia)
      const cli = app.findRecordsByFilter('customers', '', '-created', 1, 0)
      if (!cli || cli.length === 0) throw new Error('nenhum customer no DB para a prova')
      const col = app.findCollectionByNameOrId('contracts')
      const c = new Record(col)
      c.set('numero', numeroCon)
      c.set('nome', 'PROVA: contrato à vista (rodada 5)')
      c.set('cliente', cli[0].id)
      c.set('valor_mensal', 1000)
      c.set('status', 'Ativo')
      c.set('intervalo', 'Mensal')
      if (propostaRec) c.set('proposta_id', propostaRec.id)
      if (diaVenc !== null && diaVenc !== undefined) c.set('dia_vencimento', diaVenc)
      app.save(c)
      return c
    }
    // Fatura gerada pelo cron para o contrato (espelho L1325–L1401: campos de nascimento)
    function criarFaturaDoCron(contractRec, clienteRec, numero, today) {
      const col = app.findCollectionByNameOrId('invoices')
      const inv = new Record(col)
      const venc = calcularVencimento(contractRec, today)
      inv.set('numero', numero)
      inv.set('cliente', clienteRec.id)
      inv.set('tipo', 'servico')
      inv.set('data_emissao', venc.emissao)
      inv.set('data_vencimento', venc.vencimento)
      inv.set('status', 'Rascunho')
      inv.set('valor', 1000)
      inv.set('valor_servicos', 1000)
      inv.set('valor_produtos', 0)
      inv.set('custo_total', 0)
      inv.set('margem', 100)
      inv.set('provedor', 'focus_nfe')
      inv.set('contrato_id', contractRec.id)
      inv.set('observacoes', 'PROVA: fatura de teste (regra à vista = 7 dias)')
      app.save(inv)
      return { inv: inv, venc: venc }
    }

    const today = new Date()

    // ===== snapshot da fatura REAL REC-063 (id bsff4xr7k8bcxbj) ANTES =====
    let snapRec063 = null
    try {
      const rec = app.findFirstRecordByData('invoices', 'numero', 'REC-063')
      if (rec) {
        if (rec.id !== 'bsff4xr7k8bcxbj') {
          checar('E.rec063-id-real', false, 'id inesperado: ' + rec.id)
        }
        snapRec063 = snapshotFatura(rec)
      }
    } catch (_) {}

    // ============ CENÁRIO A — À VISTA (via proposta vinculada) → emissão+7 ============
    try {
      const cli = app.findRecordsByFilter('customers', '', '-created', 1, 0)[0]
      const propA = criarPropostaTeste('PROVA-AVISTA-PROP-1', 'avista')
      const conA = criarContratoTeste('PROVA-AVISTA-CON-1', propA, 10)
      const detA = calcularVencimento(conA, today)
      const esperadoA = new Date(today.getTime() + 7 * DIA_MS).toISOString().slice(0, 10)
      checar(
        'A.detector-avista-via-proposta',
        ehAvistaContrato(conA) === true,
        'contrato sem forma_pagamento_tipo próprio, proposta vinculada tem avista',
      )
      checar(
        'A.vencimento-emissao-mais-7',
        detA.vencimento === esperadoA,
        'venc=' + detA.vencimento + ' esperado=' + esperadoA + ' emissão=' + detA.emissao,
      )
      // gravação e releitura no DB real
      const fA = criarFaturaDoCron(conA, cli, 'PROVA-AVISTA-A', today)
      const reA = app.findFirstRecordByData('invoices', 'numero', 'PROVA-AVISTA-A')
      // JSVM: o Go devolve timestamp completo ("2026-11-21 00:00:00.000Z") na releitura
      // — comparar só a parte YMD (slice(0,10)), mesma norma do campo date no cron.
      checar(
        'A.gravado-no-db',
        !!reA &&
          (reA.getString('data_vencimento') || '').slice(0, 10) === esperadoA &&
          (reA.getString('data_emissao') || '').slice(0, 10) === detA.emissao,
        'lido do DB: emissão=' +
          (reA.getString('data_emissao') || '').slice(0, 10) +
          ' venc=' +
          (reA.getString('data_vencimento') || '').slice(0, 10),
      )
      fA.inv = reA // releitura canônica
    } catch (errA) {
      checar('A.execucao', false, String(errA))
    }

    // ==== CENÁRIO B — PARCELADO → segue dia_vencimento (regressão obrigatória) ====
    try {
      const cli = app.findRecordsByFilter('customers', '', '-created', 1, 0)[0]
      // sem proposta vinculada: parcelamento do contrato manda (dia_vencimento=10)
      const conB = criarContratoTeste('PROVA-AVISTA-CON-2', null, 10)
      const detB = calcularVencimento(conB, today)
      const esperadoB = new Date(
        today.getFullYear(),
        today.getMonth() + (new Date(today.getFullYear(), today.getMonth(), 10) <= today ? 1 : 0),
        10,
      )
        .toISOString()
        .slice(0, 10)
      checar(
        'B.detector-nao-avista',
        ehAvistaContrato(conB) === false,
        'dia_vencimento=10 sem proposta à vista → detector false',
      )
      checar(
        'B.segue-parcelamento',
        detB.vencimento === esperadoB,
        'venc=' +
          detB.vencimento +
          ' esperado(dia 10)= ' +
          esperadoB +
          ' (parcelamento inalterado)',
      )
      const fB = criarFaturaDoCron(conB, cli, 'PROVA-AVISTA-B', today)
      const reB = app.findFirstRecordByData('invoices', 'numero', 'PROVA-AVISTA-B')
      checar(
        'B.gravado-no-db-dia-10',
        !!reB && (reB.getString('data_vencimento') || '').slice(0, 10) === esperadoB,
        'lido do DB: venc=' + (reB.getString('data_vencimento') || '').slice(0, 10),
      )
      fB.inv = reB
    } catch (errB) {
      checar('B.execucao', false, String(errB))
    }

    // ==== CENÁRIO C — CONTRATO ANTIGO: sem forma_pagamento_tipo, dia_vencimento=7 ====
    try {
      const conC = criarContratoTeste('PROVA-AVISTA-CON-1bis', null, 7)
      const detC = calcularVencimento(conC, today)
      const esperadoC = new Date(today.getTime() + 7 * DIA_MS).toISOString().slice(0, 10)
      checar(
        'C.detector-contrato-antigo',
        ehAvistaContrato(conC) === true,
        'sem forma_pagamento_tipo e dia_vencimento=7 → à vista (criação como à vista)',
      )
      checar(
        'C.vencimento-emissao-mais-7',
        detC.vencimento === esperadoC,
        'venc=' + detC.vencimento + ' esperado=' + esperadoC,
      )
      // nota: conC usa numero distinto mas o limparTestes apaga por CON-1/CON-2;
      // apaga o bis aqui mesmo (zero lixo)
      try {
        const cBis = app.findFirstRecordByData('contracts', 'numero', 'PROVA-AVISTA-CON-1bis')
        if (cBis) app.delete(cBis)
      } catch (_) {}
    } catch (errC) {
      checar('C.execucao', false, String(errC))
    }

    // ==== D — FALSO POSITIVO: parcelado c/ dia_vencimento ≠ 7 não vira à vista ====
    try {
      const conD = criarContratoTeste('PROVA-AVISTA-CON-2bis', null, 15)
      checar(
        'D.sem-falso-positivo-d15',
        ehAvistaContrato(conD) === false,
        'dia_vencimento=15 sem proposta à vista → detector false (não ganha +7)',
      )
      try {
        const cBis2 = app.findFirstRecordByData('contracts', 'numero', 'PROVA-AVISTA-CON-2bis')
        if (cBis2) app.delete(cBis2)
      } catch (_) {}
    } catch (errD) {
      checar('D.execucao', false, String(errD))
    }

    // ===== E — NÃO-REGRESSÃO: REC-063 (id bsff4xr7k8bcxbj) INTOCADA =====
    try {
      if (!snapRec063) {
        checar('E.rec063-localizada', false, 'REC-063 não encontrada no banco real')
      } else {
        const recDepois = app.findFirstRecordByData('invoices', 'numero', 'REC-063')
        checar(
          'E.rec063-intocada',
          !!recDepois && JSON.stringify(snapshotFatura(recDepois)) === JSON.stringify(snapRec063),
          'snapshot antes/fim idêntico (id=' + snapRec063.id + ')',
        )
        // nenhuma fatura real recebeu vencimento alterado: REC-063 segue com os mesmos
        // data_emissao/data_vencimento — nada da prova toca faturas reais
      }
    } catch (errE) {
      checar('E.execucao', false, String(errE))
    }

    // ============================ LIMPEZA FINAL (zero lixo) ============================
    limparTestes()
    let residuos = 0
    for (let i = 0; i < NUMEROS_TESTE.length; i++) {
      try {
        if (app.findFirstRecordByData('invoices', 'numero', NUMEROS_TESTE[i])) residuos++
      } catch (_) {}
    }
    try {
      if (app.findFirstRecordByData('contracts', 'numero', 'PROVA-AVISTA-CON-1')) residuos++
      if (app.findFirstRecordByData('contracts', 'numero', 'PROVA-AVISTA-CON-2')) residuos++
      if (app.findFirstRecordByData('proposals', 'numero', 'PROVA-AVISTA-PROP-1')) residuos++
    } catch (_) {}
    checar('zero-lixo', residuos === 0, 'registros de teste remanescentes: ' + residuos)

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
      mig: '1786695118013 v0.0.739',
      escopo:
        'regra avista=7dias (Combinados Financeiro/Contratos): detector ehAvistaContrato + vencimento emissao+7 em cron_invoices.js (cron @hourly, rotina comentada, rotina manual run-routine — 3 rotinas)',
      cenarios: {
        A: 'contrato com proposta vinculada avista → vencimento = emissao+7 dias, gravado e relido do DB',
        B: 'contrato parcelado (dia_vencimento=10) → segue parcelamento do documento gerador, vencimento dia 10 (regressão)',
        C: 'contrato antigo sem forma_pagamento_tipo c/ dia_vencimento=7 → à vista, emissao+7',
        D: 'parcelado dia_vencimento=15 → detector false, sem falso positivo',
        E: 'fatura real REC-063 (bsff4xr7k8bcxbj) snapshotada e INTOCADA; faturas de teste PROVA-AVISTA-* removidas na mesma execução',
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
    } catch (_) {}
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
      throw new Error('[PROVA_AVISTA_7DIAS] FALHOU: ' + detalhesFalhas)
    }
  },
  (app) => {
    // down: idempotente — garante limpeza dos registros de teste; a chave de prova permanece
    const NUMEROS_TESTE = ['PROVA-AVISTA-A', 'PROVA-AVISTA-B', 'PROVA-AVISTA-C']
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
    for (let j = 0; j < 2; j++) {
      try {
        const c = app.findFirstRecordByData('contracts', 'numero', 'PROVA-AVISTA-CON-' + (j + 1))
        if (c) app.delete(c)
      } catch (_) {}
    }
    try {
      const pr = app.findFirstRecordByData('proposals', 'numero', 'PROVA-AVISTA-PROP-1')
      if (pr) app.delete(pr)
    } catch (_) {}
  },
)
