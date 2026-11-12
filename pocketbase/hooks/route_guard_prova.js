// pocketbase/hooks/route_guard_prova.js
// Rota de PROVA da guarda de conciliação NFS-e (v0.0.599).
// NÃO consulta a Focus NFe. Usa a resposta REAL gravada pela migração 1778000002
// na REC-0052 (Salvador) — a resposta que contaminou a fatura na v0.0.598 — e
// executa a MESMA função validarConcordanciaNotaFatura() de lib_nfse_conciliacao_guard.js,
// provando que hoje ela marca divergência e não grava dados da nota 26.
// GET /backend/v1/fiscal/nfse-guarda-prova?key=rec0052_guarda_prova_2026[&invoice_id=]
// Idempotente: nunca grava dados de nota na fatura — no divergência só reescreve historico_status.
routerAdd('GET', '/backend/v1/fiscal/nfse-guarda-prova', (e) => {
  const secret = e.request.url.query().get('key')
  if (secret !== 'rec0052_guarda_prova_2026') {
    return e.json(403, { ok: false, error: 'Acesso negado.' })
  }
  try {
    const invoiceId = (e.request.url.query().get('invoice_id') || 'wt6bz549i43ypnr').trim()
    let invoice = null
    try {
      invoice = $app.findRecordById('invoices', invoiceId)
    } catch (_) {
      return e.json(404, { ok: false, error: 'Fatura ' + invoiceId + ' não localizada.' })
    }

    // Resposta REAL devolvida pela Focus para a ref da Salvador na v0.0.598
    // (é essa resposta que continha a nota 26 da Recife, contaminadora).
    const raw = invoice.getString('focus_data_1778000002') || ''
    if (!raw) {
      return e.json(404, {
        ok: false,
        error:
          'Resposta Focus da contaminação não encontrada em focus_data_1778000002 (migração 1778000002).',
      })
    }
    let focusData = null
    try {
      focusData = JSON.parse(raw)
    } catch (errP) {
      return e.json(500, {
        ok: false,
        error: 'focus_data_1778000002 não é JSON válido: ' + String(errP),
      })
    }

    // MESMA função usada pela conciliação em route_nfe_consultar.js
    const guard =
      globalThis.__libNfseConciliacaoGuard ||
      (typeof __libNfseConciliacaoGuard !== 'undefined' ? __libNfseConciliacaoGuard : null)
    if (!guard || typeof guard.validarConcordanciaNotaFatura !== 'function') {
      return e.json(500, {
        ok: false,
        error: 'Guarda de conciliação não disponível (lib não carregada).',
      })
    }

    const refConsultada = invoice.getString('numero_provedor') || 'REC0052_SRV_mwdr86n1'
    const check = guard.validarConcordanciaNotaFatura(invoice, focusData, refConsultada)

    // Prova no log da plataforma (visível em list_logs)
    console.log(
      '[GUARDA_PROVA] fatura=' +
        invoice.getString('numero') +
        ' valido=' +
        String(check.valido) +
        ' rpsEsperado=' +
        (check.rpsEsperado || '') +
        ' rpsNota=' +
        (check.rpsNota || '') +
        ' refNota=' +
        (check.refNota || '') +
        ' motivos=' +
        JSON.stringify(check.motivos),
    )

    let divergenciaRegistrada = false
    if (!check.valido) {
      // Executa de fato a gravação da divergência (histórico, sem tocar em número/URL/contador)
      guard.registrarDivergenciaConciliacao(invoice, check, refConsultada, focusData)
      divergenciaRegistrada = true
    }

    return e.json(200, {
      ok: true,
      fatura: invoice.getString('numero'),
      ref_consultada: refConsultada,
      valido: check.valido,
      motivos: check.motivos,
      rpsEsperado: check.rpsEsperado,
      rpsNota: check.rpsNota,
      refNota: check.refNota,
      divergencia_registrada: divergenciaRegistrada,
    })
  } catch (errP) {
    console.error('[GUARDA_PROVA] ERRO:', errP)
    return e.json(500, { ok: false, error: String(errP) })
  }
})
