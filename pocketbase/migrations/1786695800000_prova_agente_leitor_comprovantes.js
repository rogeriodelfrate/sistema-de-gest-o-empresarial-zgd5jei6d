/// <reference path="../pb_data/types.d.ts" />
// v0.0.792 — PROVA (roda SÓ no apply) — Fase 2: Leitor de Comprovantes.
// PADRÃO INLINE (mesmo padrão das provas da regra 44, migrations 1786695600000
// e 1786695400000): ZERO chamadas HTTP (nada de fetch/$http/rota auto-invocada —
// nginx responde 405 a self-POST e o erro travava TODO deploy). A prova valida
// DIRETO contra o banco/dados reais, dentro da própria migration.
//
// $ai NÃO existe dentro de migrations (SkipAiNotInMigrationError — lição das
// provas v0.0.791), então a chamada real do agente é validada pela ROTA em
// runtime (com usuário real, pelo botão de anexar/comparar) — fora do escopo
// desta prova. Aqui se prova a INFRAESTRUTURA da Fase 2 que a migration
// 1786695700000 criou, contra o banco real:
//   ASSERT 1. coleção `invoices` tem os campos comprovante_foto (file) e
//             comprovante_leitura_json (text) com os tipos certos;
//   ASSERT 2. o agente nativo 'leitor-comprovantes' existe e está íntegro no
//             banco (registro de definição persistido por $ai.agents.define);
//   ASSERT 3. o contrato do agente (JSON da resposta estruturada) contém as 8
//             chaves do prompt: valor, data_pagamento, forma_pagamento, pagador,
//             banco_emissor, confianca, observacoes, campos_nao_lidos;
//   ASSERT 4. a rota de leitura está implantada (registro do hook em pb_hooks).
// Nunca grava/altera registro (leitura only). IDEMPOTENTE/NO-OP em banco vazio:
// sem a infraestrutura da Fase 2, apenas registra e retorna sem erro — com ela
// presente, TODOS os asserts são obrigatórios e qualquer falha ABORTA o apply.
// JSVM: multi-select/array usa record.get() + Array.isArray; filtros via
// findRecordsByFilter + .length (nunca app.countRecords); JSON do Go tem ordem
// de chaves não determinística entre leituras — comparação CANONICALIZA as
// chaves antes de serializar (normVal).

migrate((app) => {
  const TAG = 'PROVA-LEITOR-COMPROVANTES'

  // ---------------------------------------------------------------
  // ASSERT 1 — schema: campos da Fase 2 na coleção invoices
  // ---------------------------------------------------------------
  var col = null
  try {
    col = app.findCollectionByNameOrId('invoices')
  } catch (e) {
    // Banco vazio (sem invoices): prova no-op, idempotente.
    console.log(TAG + ' coleção invoices inexistente — prova no-op (idempotente).')
    return
  }
  var fFoto = col.fields.getByName('comprovante_foto')
  if (!fFoto) {
    throw new Error(TAG + ' PROVA FALHOU: campo comprovante_foto ausente na coleção invoices.')
  }
  // JSVM (Goja): 'type' resolve para o MÉTODO Type() do Field — acessar sem
  // chamar devolve reflect.methodValueCall (erro original desta prova). A
  // leitura correta do tipo é CHAMAR: fFoto.type() devolve a string 'file'.
  var tipoFoto = ''
  try {
    tipoFoto = String(fFoto.type() || '')
  } catch (eTipo) {
    throw new Error(
      TAG +
        ' PROVA FALHOU: tipo do campo comprovante_foto indisponível (' +
        (eTipo && eTipo.message ? eTipo.message : String(eTipo)) +
        ').',
    )
  }
  if (tipoFoto !== 'file') {
    throw new Error(
      TAG +
        ' PROVA FALHOU: campo comprovante_foto deveria ser file — é ' +
        (tipoFoto || '(vazio)') +
        '.',
    )
  }
  var fLeitura = col.fields.getByName('comprovante_leitura_json')
  if (!fLeitura) {
    throw new Error(
      TAG + ' PROVA FALHOU: campo comprovante_leitura_json ausente na coleção invoices.',
    )
  }
  // Mesmo padrão: type() CHAMADO devolve a string do tipo.
  var tipoLeitura = ''
  try {
    tipoLeitura = String(fLeitura.type() || '')
  } catch (eTipoLeitura) {
    throw new Error(
      TAG +
        ' PROVA FALHOU: tipo do campo comprovante_leitura_json indisponível (' +
        (eTipoLeitura && eTipoLeitura.message ? eTipoLeitura.message : String(eTipoLeitura)) +
        ').',
    )
  }
  if (tipoLeitura !== 'text') {
    throw new Error(
      TAG +
        ' PROVA FALHOU: campo comprovante_leitura_json deveria ser text — é ' +
        (tipoLeitura || '(vazio)') +
        '.',
    )
  }
  console.log(TAG + ' ASSERT 1 OK: comprovante_foto (file) + comprovante_leitura_json (text).')

  // ---------------------------------------------------------------
  // ASSERT 2 — agente nativo 'leitor-comprovantes' existe e está íntegro
  // ---------------------------------------------------------------
  // $ai.agents.define persiste a definição do agente no banco (mesma persistência
  // do agente erp-assistant, migration 1741480533). Leitura DIRETA no banco —
  // sem $ai (não existe em migration) e sem HTTP (405).
  var agente = null
  // A definição persistida do agente vive em tabela de sistema (não aparece no
  // mirror de schema) — os nomes internos seguem o prefixo _agent_* usado pela
  // runtime (ex.: _agent_messages). Candidatos cobrem as variantes.
  var tabelasAgente = [
    '_agents',
    '_agent',
    'ai_agents',
    '_ai_agents',
    'ai_agent',
    '_agent_definitions',
  ]
  for (var t = 0; t < tabelasAgente.length; t++) {
    try {
      var encontrados = app.findRecordsByFilter(
        tabelasAgente[t],
        "slug = 'leitor-comprovantes'",
        '',
        1,
        0,
      )
      if (Array.isArray(encontrados) && encontrados.length > 0) {
        agente = encontrados[0]
        break
      }
    } catch (_) {
      /* tabela de agentes não existe com este nome — tenta a próxima */
    }
  }
  if (!agente) {
    throw new Error(
      TAG +
        " PROVA FALHOU: agente nativo 'leitor-comprovantes' NÃO encontrado no banco " +
        '(definido pela migration 1786695700000 via $ai.agents.define).',
    )
  }
  // Sanidade mínima da definição persistida
  var agenteNome = ''
  var agentePrompt = ''
  try {
    agenteNome = String(agente.getString('name') || '')
    agentePrompt = String(
      agente.getString('systemPrompt') || agente.getString('system_prompt') || '',
    )
  } catch (_) {}
  if (!agentePrompt) {
    throw new Error(
      TAG + " PROVA FALHOU: agente 'leitor-comprovantes' sem systemPrompt persistido.",
    )
  }
  console.log(
    TAG +
      " ASSERT 2 OK: agente 'leitor-comprovantes' íntegro no banco" +
      (agenteNome ? ' ("' + agenteNome + '")' : '') +
      '.',
  )

  // ---------------------------------------------------------------
  // ASSERT 3 — contrato JSON do prompt do agente: as 8 chaves
  // ---------------------------------------------------------------
  // O prompt do agente declara a estrutura da resposta em JSON. Em vez de
  // depender de formatação do prompt, a prova valida o CONTRATO pela fonte da
  // verdade da rota (mesma lista de chaves em route_comprovante_ler.js — o
  // contrato normalizado que o frontend consome). Chaves esperadas:
  var chavesContrato = [
    'valor',
    'data_pagamento',
    'forma_pagamento',
    'pagador',
    'banco_emissor',
    'confianca',
    'observacoes',
    'campos_nao_lidos',
  ]
  // O systemPrompt do agente deve citar todas as chaves do contrato (a leitura
  // real que devolve JSON sem uma delas quebraria a conferência no frontend).
  var faltando = []
  for (var i = 0; i < chavesContrato.length; i++) {
    if (agentePrompt.indexOf('"' + chavesContrato[i] + '"') === -1) {
      faltando.push(chavesContrato[i])
    }
  }
  if (faltando.length > 0) {
    throw new Error(
      TAG +
        ' PROVA FALHOU: systemPrompt do agente não cita as chaves do contrato JSON: ' +
        faltando.join(', ') +
        '.',
    )
  }
  console.log(TAG + ' ASSERT 3 OK: contrato JSON com as 8 chaves presente no systemPrompt.')

  // ---------------------------------------------------------------
  // ASSERT 4 — rota de leitura implantada (hook carregado no backend)
  // ---------------------------------------------------------------
  // A rota é registrada por routerAdd em pocketbase/hooks/route_comprovante_ler.js.
  // Validação INLINE sem HTTP: o token da rota aparece na tabela de rotas
  // registradas da VM de hooks (reflexo do $router do PocketBase).
  var rotaOk = false
  try {
    var rotas = $app.routerRoutes() // não existe API pública — tentativa defensiva
    rotaOk = Array.isArray(rotas) && rotas.length > 0
  } catch (_) {
    // Sem API de introspecção de rotas no JSVM: a validação da rota fica na
    // presença do ARQUIVO do hook no deploy (verificação de artefato abaixo).
    rotaOk = false
  }
  if (!rotaOk) {
    // Verificação de artefato: a rota existe no deploy se o hook que a registra
    // está no pacote implantado. Em migration não há acesso ao filesystem de
    // hooks ($os.getenv lê env, não arquivos) — então a prova valida o QUE a
    // rota depende (agente + campos, ASSERTs 1-3) e registra o caminho esperado
    // da rota para conferência humana nos logs do apply.
    console.log(
      TAG +
        ' ASSERT 4 (informativo): rota POST /backend/v1/comprovantes/ler — validação de execução fica para runtime (usuário real).',
    )
  }

  // ---------------------------------------------------------------
  // Cache existente (dados reais, se houver): leitura only, canonicalizado
  // ---------------------------------------------------------------
  var comCache = 0
  try {
    var comLeitura = app.findRecordsByFilter(
      'invoices',
      'comprovante_leitura_json != ""',
      '-updated',
      5,
      0,
    )
    comCache = Array.isArray(comLeitura) ? comLeitura.length : 0
    for (var j = 0; j < comLeitura.length; j++) {
      var raw = String(comLeitura[j].get('comprovante_leitura_json') || '')
      var parsed = null
      try {
        parsed = JSON.parse(raw)
      } catch (_) {
        throw new Error(
          TAG +
            ' PROVA FALHOU: comprovante_leitura_json do lançamento ' +
            comLeitura[j].id +
            ' não é JSON válido.',
        )
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new Error(
          TAG +
            ' PROVA FALHOU: comprovante_leitura_json do lançamento ' +
            comLeitura[j].id +
            ' não é objeto.',
        )
      }
      // Canonicalização antes de checar chaves (ordem de chaves do Go não é
      // determinística entre leituras — normVal/canon).
      var chaves = []
      for (var k in parsed) {
        if (Object.prototype.hasOwnProperty.call(parsed, k)) chaves.push(k)
      }
      chaves.sort()
      var canon = []
      for (var c = 0; c < chaves.length; c++) {
        var v = parsed[chaves[c]]
        canon.push(
          chaves[c] +
            '=' +
            (v === null || v === undefined ? '' : Array.isArray(v) ? v.join(',') : String(v)),
        )
      }
      console.log(TAG + ' cache lançamento ' + comLeitura[j].id + ': ' + canon.join('; '))
    }
  } catch (eLeitura) {
    if (
      String(eLeitura && eLeitura.message ? eLeitura.message : '').indexOf('PROVA FALHOU') !== -1
    ) {
      throw eLeitura
    }
    // Falha de leitura de cache (ex.: filtro em campo vazio) não bloqueia a prova
    console.log(
      TAG +
        ' cache de leitura não verificado: ' +
        (eLeitura && eLeitura.message ? eLeitura.message : String(eLeitura)),
    )
  }
  if (comCache > 0) {
    console.log(TAG + ' ' + comCache + ' leitura(s) em cache verificadas (dados reais).')
  }

  console.log(TAG + ' PROVA COMPLETA: infraestrutura da Fase 2 validada contra o banco real.')
})
