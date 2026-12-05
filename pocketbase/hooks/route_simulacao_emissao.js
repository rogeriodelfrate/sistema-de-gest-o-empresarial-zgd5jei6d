// pocketbase/hooks/route_simulacao_emissao.js — Peça 2 (bateria permanente)
// =====================================================================
// GET /backend/v1/fiscal/simulacao-emissao
//
// Executa a bateria de SIMULAÇÃO PURA da lib_simulacao_emissao.js (via
// globalThis.__libSimulacaoEmissao) e retorna o relatório JSON completo
// dos cenários — base do painel de visibilidade (Peça 3). A simulação
// NÃO grava records, NÃO chama Focus, NÃO transmite nada.
//
// Protegida por auth do painel (e.auth — mesmo padrão do
// /backend/v1/contracts/terminate em cron_invoices.js).
//
// Padrão JSVM do projeto: TODA a lógica dentro do callback do routerAdd
// (nenhuma declaração top-level dentro do callback; nenhum spread de
// object literal — usar literal + condicionais).
// =====================================================================
routerAdd('GET', '/backend/v1/fiscal/simulacao-emissao', (e) => {
  try {
    const auth = e.auth
    if (!auth || !auth.id) {
      return e.json(401, { ok: false, error: 'Não autenticado' })
    }

    // Deref no momento da execução (padrão globalThis do projeto).
    const libSim = (typeof globalThis !== 'undefined' && globalThis.__libSimulacaoEmissao) || null
    if (!libSim || typeof libSim.executarBateria !== 'function') {
      console.error('[SIM_EMISSAO][ROTA] lib_simulacao_emissao não carregada no runtime')
      return e.json(500, {
        ok: false,
        error: 'Lib de simulação não carregada (globalThis.__libSimulacaoEmissao ausente).',
      })
    }

    console.log(
      '[SIM_EMISSAO][ROTA] GET executado por usuario=' + (auth.id || '') + ' — iniciando bateria',
    )

    const relatorio = libSim.executarBateria(null)

    // Cópia literal sem spread (JSVM): cada campo atribuído à mão.
    const saida = {
      ok: relatorio && relatorio.ok === true,
      total: relatorio ? relatorio.total : 0,
      passaram: relatorio ? relatorio.passaram : 0,
      falhas: relatorio ? relatorio.falhas : 0,
      origem: relatorio ? relatorio.origem : '',
      cenarios: relatorio ? relatorio.cenarios : [],
      executado_por: auth.id || '',
    }
    return e.json(200, saida)
  } catch (errG) {
    console.error('[SIM_EMISSAO][ROTA] ERRO:', errG)
    return e.json(500, { ok: false, error: String(errG) })
  }
})

// ---- PROVA PERIÓDICA (cron leve, a cada 15 min) --------------------
// Executa a MESMA bateria pura (não grava, não transmite) e emite
// [SIM_EMISSAO] no stream de hooks — prova contínua pré-deploy, sem
// depender de token do painel. Registrado APÓS o routerAdd e blindado:
// se o runtime recusar o schedule, a rota acima já está registrada e
// nada além deste log de erro acontece.
try {
  cronAdd('sim_emissao_prova', '@every 15m', () => {
    function rodarProva() {
      const libSim = (typeof globalThis !== 'undefined' && globalThis.__libSimulacaoEmissao) || null
      if (!libSim || typeof libSim.executarBateria !== 'function') {
        console.error('[SIM_EMISSAO][PROVA] lib de simulação ausente no runtime do cron')
        return
      }
      libSim.executarBateria(null)
    }
    rodarProva()
  })
} catch (errCron) {
  console.error(
    '[SIM_EMISSAO][PROVA] falha ao registrar cron de prova (rota segue viva): ' + String(errCron),
  )
}
