// pocketbase/hooks/route_diag_globals.js
// =============================================================================
// ROTA DE DIAGNÓSTICO — ESCOPO GLOBAL DA VM (Goja/PocketBase, Skip Cloud)
// =============================================================================
// OBJETIVO (gerado na rodada v0.0.584): responder com PROVA (não hipótese)
// o que de fato existe no escopo global da VM onde as rotas fiscais executam,
// para diagnosticar por que a lib_fiscal_iss_retencao.js não é vista nem por
// globalThis (v0.0.584), nem por load() (v0.0.582), nem por require() de
// arquivo local (v0.0.583, "GoError: Invalid module").
//
// Este hook NÃO altera nenhum dado, NÃO toca em fluxo fiscal e NÃO altera
// nenhuma lib/rota existente — é somente leitura do estado da VM.
//
// GET /backend/v1/diag/globals (pública, como as rotas de simulação fiscal —
// expõe APENAS metadados do escopo da VM, nenhum dado de cliente/nota)
// =============================================================================
routerAdd('GET', '/backend/v1/diag/globals', (e) => {
  const diag = {
    globalThis_disponivel: false,
    libs_esperadas: {},
    chaves_globalThis_fiscal: [],
    total_chaves_globalThis: 0,
    amostra_chaves_globalThis: [],
    typeof_load: 'indefinido',
    typeof_require: 'indefinido',
    typeof_module: 'indefinido',
    typeof_exports: 'indefinido',
  }

  try {
    // 1. globalThis existe?
    diag.globalThis_disponivel = typeof globalThis !== 'undefined'

    // 2. Chaves fiscais esperadas no globalThis (as libs canônicas)
    const libsEsperadas = [
      '__libFiscalIssRetencao',
      '__libNfseNacional',
      '__libFiscalGuards',
      '__libRateioFrete',
      '__fiscalNfseNacionalPayload',
      '__generateBipartiteInstallmentsForBlock',
      'determinarRetencaoIssAutomatica',
      'analisarRetencaoIss',
    ]
    libsEsperadas.forEach(function (k) {
      let presente = false
      let tipo = 'undefined'
      try {
        if (diag.globalThis_disponivel) {
          presente = k in globalThis
          tipo = typeof globalThis[k]
        }
      } catch (_) {}
      diag.libs_esperadas[k] = { presente: presente, tipo: tipo }
    })

    // 3. Todas as chaves de globalThis começando com __ ou conhecidas como fiscais
    if (diag.globalThis_disponivel) {
      const todas = Object.keys(globalThis)
      diag.total_chaves_globalThis = todas.length
      diag.chaves_globalThis_fiscal = todas.filter(function (k) {
        return (
          k.indexOf('__lib') === 0 ||
          k.indexOf('__fiscal') === 0 ||
          k.indexOf('__generate') === 0 ||
          k.indexOf('Iss') !== -1 ||
          k.indexOf('Fiscal') !== -1 ||
          k.indexOf('Nfse') !== -1 ||
          k.indexOf('nfse') !== -1
        )
      })
      diag.amostra_chaves_globalThis = todas.slice(0, 60)
    }

    // 4. Disponibilidade dos mecanismos de carga já testados
    diag.typeof_load = typeof load
    diag.typeof_require = typeof require
    diag.typeof_module = typeof module
    diag.typeof_exports = typeof exports

    // 5. Teste ATIVO de carga da lib via require (SEM alterar nada) —
    //    captura o erro real exato desta VM, sem adivinhar.
    let testeRequire = 'não executado'
    try {
      const mod = require('./lib_fiscal_iss_retencao.js')
      testeRequire =
        mod && typeof mod.determinarRetencaoIssAutomatica === 'function'
          ? 'RESOLVIDO via require relativo (mod.determinarRetencaoIssAutomatica presente)'
          : 'require executou MAS retornou ' + typeof mod + ' sem determinarRetencaoIssAutomatica'
    } catch (errReq) {
      testeRequire = 'FALHA: ' + String(errReq)
    }
    diag.teste_require_relativo = testeRequire

    // require('nome') BARE: NÃO testar em runtime — comprovado em build time
    // (QA v0.0.585) que o bundler do Skip Cloud trata require() bare como
    // dependência npm e falha o deploy com ERR_PNPM_FETCH_404. Isso explica
    // mecanicamente o erro da v0.0.583. Bare require é proibido nos hooks.
    diag.teste_require_bare =
      'PROIBIDO: bundler trata require() bare como dependência npm (ERR_PNPM_FETCH_404 em build) — comprovado nesta rodada'

    let testeLoad = 'não executado'
    try {
      if (typeof load === 'function') {
        load('./lib_fiscal_iss_retencao.js')
        testeLoad =
          typeof globalThis.__libFiscalIssRetencao === 'object'
            ? 'RESOLVIDO via load() — globalThis.__libFiscalIssRetencao presente após load'
            : 'load() executou mas globalThis.__libFiscalIssRetencao segue ausente'
      } else {
        testeLoad = 'load() NÃO existe nesta VM (typeof=' + typeof load + ')'
      }
    } catch (errLoad) {
      testeLoad = 'FALHA: ' + String(errLoad)
    }
    diag.teste_load = testeLoad
  } catch (errDiag) {
    diag.erro = String(errDiag)
  }

  console.log('[DIAG_GLOBALS] escopo VM: ' + JSON.stringify(diag))

  return e.json(200, {
    ok: true,
    descricao:
      'Diagnóstico somente-leitura do escopo global da VM de execução de hooks (Goja/PocketBase). Não altera dados.',
    diagnostico: diag,
  })
})
