// pocketbase/migrations/10000000000006_estorno_fantasma_rec171.js
// =============================================================================
// MUDANÇA 2 (v0.0.1192) — Estorno do lançamento fantasma da REC-171.
//
// Contexto provado (v0.0.1191): a REC-171 (REC171_SRV, ref um7q96mrgrb9tb0) foi
// REJEITADA pela SEFAZ ([E0008]), mas o GATILHO 1 de lib_accounting_rule.js
// lançou receita de R$ 350 (accounting_invoices sa1e9ryxc5qmjno,
// origem_lancamento='sistema', status_lancamento='ativo') porque a condição
// antiga só exigia status='Emitida' + numero_provedor — rejeitada também tem os dois.
//
// ESTRATÉGIA (padrão do gatilho de cancelamento): não apagar — marcar
// status_lancamento='cancelado' + cancel_motivo. Idempotente: no-op sobre banco
// vazio e não duplica estorno se já aplicado (re-estornar só o que estiver 'ativo').
// Alcance: lançamentos automáticos ('sistema') ATIVOS cuja fatura NÃO esteja
// Autorizada no campo fiscal real (status_servico/status_produto) — cobre a
// REC-171 e QUALQUER outro fantasma da mesma classe hoje.
// =============================================================================
migrate(
  (app) => {
    var elegiveis = []
    try {
      elegiveis = app.findRecordsByFilter(
        'accounting_invoices',
        "origem_lancamento = 'sistema' && status_lancamento = 'ativo' && invoice_id != ''",
        '-created',
        500,
        0,
      )
    } catch (e0) {
      console.log('[ESTORNO_REC171] nenhuma linha elegível: ' + e0)
      return
    }
    if (!elegiveis || elegiveis.length === 0) {
      console.log('[ESTORNO_REC171] no-op: nada a estornar (banco vazio ou já aplicado)')
      return
    }

    var estornados = 0
    for (var i = 0; i < elegiveis.length; i++) {
      var lanc = elegiveis[i]
      var invoiceId = ''
      try {
        invoiceId = String(lanc.getString('invoice_id') || '').trim()
      } catch (_) {}
      if (!invoiceId) continue

      var inv = null
      try {
        inv = app.findRecordById('invoices', invoiceId)
      } catch (_) {}
      if (!inv) continue

      var tipo = 'servico'
      try {
        tipo = String(inv.getString('tipo') || 'servico').trim()
      } catch (_) {}
      var campoFiscal = tipo === 'produto' ? 'status_produto' : 'status_servico'
      var situacaoFiscal = ''
      try {
        situacaoFiscal = String(inv.getString(campoFiscal) || '').trim()
      } catch (_) {}
      var statusInvoice = ''
      try {
        statusInvoice = String(inv.getString('status') || '').trim()
      } catch (_) {}

      var motivo =
        'Estorno automático: lançamento em nota rejeitada [E0008] — REC-171 (' +
        campoFiscal +
        '="' +
        situacaoFiscal +
        '", status="' +
        statusInvoice +
        '")'

      if (situacaoFiscal === 'Autorizada' && statusInvoice !== 'Cancelada') {
        console.log(
          '[ESTORNO_REC171] preservado (nota AUTORIZADA de verdade): ' +
            lanc.id +
            ' ← fatura ' +
            String(inv.getString('numero') || inv.id),
        )
        continue
      }

      try {
        lanc.set('status_lancamento', 'cancelado')
        lanc.set('cancel_motivo', motivo)
        app.save(lanc)
        estornados++
        console.log(
          '[ESTORNO_REC171] ESTORNADO ' +
            lanc.id +
            ' (' +
            String(lanc.getString('descricao') || '') +
            ') ← fatura ' +
            String(inv.getString('numero') || inv.id) +
            ' | ' +
            motivo,
        )
      } catch (errSave) {
        console.error('[ESTORNO_REC171] falha ao estornar ' + lanc.id + ': ' + errSave)
      }
    }
    console.log('[ESTORNO_REC171] RESULTADO: estornados=' + estornados)
  },
  (app) => {
    // down: não reativa automaticamente — estorno é decisão fiscal registrada.
    console.log('[ESTORNO_REC171] down: nada a fazer (estorno é intencional)')
  },
)
