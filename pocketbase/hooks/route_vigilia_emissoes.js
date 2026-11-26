// pocketbase/hooks/route_vigilia_emissoes.js
// Rota de DIAGNÓSTICO/OPERAÇÃO da Vigília de Emissões (GET /backend/v1/fiscal/vigilia-emissoes)
// Autenticada ($apis.requireAuth()). NUNCA emite nota por conta própria: apenas executa
// UMA passada do mesmo processamento do cron (canônico em lib_vigilia_emissoes.js), para
// o usuário poder disparar/inspecionar a vigília no painel sem esperar os 15 minutos.
//
// Regra permanente respeitada: ENVIO_AUTOMATICO_DESATIVADO=true — só RETRY de emissões
// já pedidas (faturas com tentativa de emissão que falhou), nunca nota nova.
//
// GET sem ?invoice_id  → roda a passada completa (varre todos os candidatos elegíveis)
// GET ?invoice_id=...  → roda a passada para UMA fatura (para diagnóstico pontual)
routerAdd('GET', '/backend/v1/fiscal/vigilia-emissoes', (e) => {
  const info = (() => {
    try {
      return globalThis.__vigiliaEmissoesInfo()
    } catch (errInfo) {
      return { ok: false, error: 'Falha ao ler info da vigília: ' + String(errInfo) }
    }
  })()

  const invoiceId = String(
    (e.request && e.request.url && e.request.url.query().get('invoice_id')) || '',
  ).trim()

  // Sem invoice_id: passa apenas o DIAGNÓSTICO (contagem de elegíveis) — não executa emissão.
  if (!invoiceId) {
    return e.json(200, {
      ok: true,
      modo: 'diagnostico',
      vigilancia: info,
      nota:
        'A vigília automática roda a cada 15 minutos (cron vigilia_emissoes). ' +
        'Para forçar o processamento de UMA fatura específica, chame com ?invoice_id=... (só para emissões JÁ PEDIDAS pelo usuário).',
    })
  }

  // Com invoice_id: executa UMA passada restrita a essa fatura (mesmo processamento do cron).
  try {
    const res = globalThis.__vigiliaEmissoesProcessar(invoiceId)
    return e.json(res && res.ok === false ? 400 : 200, res)
  } catch (errProc) {
    return e.json(500, {
      ok: false,
      error: 'Falha ao processar fatura na vigília: ' + String(errProc),
    })
  }
})
