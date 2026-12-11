/// <reference path="../pb_data/types.d.ts" />
// v0.0.1005 — Medcof: grava a chave de acesso da NF-e 24694, informada pelo usuário
// via DANFE: 35261134324237000140550010000246941757447200
// (44 dígitos, DV módulo-11 válido; estrutura cUF=35, AAMM=2611, série 001, nNF 24694).
// Gravada nos MESMOS campos das notas 24696/24699 (numero_provedor + chave_acesso_nfse),
// com append no historico_status (nunca apagar histórico).

migrate(
  (app) => {
    const chave = '35261134324237000140550010000246941757447200'

    let invoice = null
    try {
      invoice = app.findFirstRecordByData('invoices', 'numero', '24694')
    } catch (_) {}
    if (!invoice) {
      try {
        const cands = app.findRecordsByFilter('invoices', "numero ~ '24694'", '-created', 1, 0)
        if (cands.length > 0) invoice = cands[0]
      } catch (_) {}
    }
    if (!invoice) {
      console.log('[1787100000025] Fatura 24694 não encontrada — nada a fazer.')
      return
    }

    // numero_provedor: append sem duplicar (a fatura pode ter múltiplas refs separadas por ';')
    const partes = String(invoice.getString('numero_provedor') || '')
      .split(';')
      .map((p) => p.trim())
      .filter(Boolean)
    if (partes.indexOf(chave) < 0) {
      partes.push(chave)
    }
    invoice.set('numero_provedor', partes.join(';'))
    invoice.set('chave_acesso_nfse', chave)

    // Histórico: append citando a origem da chave (DANFE), sem apagar o existente
    let hist = []
    try {
      const raw = invoice.getString('historico_status')
      if (raw) hist = JSON.parse(raw)
    } catch (_) {}
    if (!Array.isArray(hist)) hist = []

    hist.unshift({
      data: new Date().toISOString(),
      usuario: 'sistema',
      usuario_nome: 'Chave de acesso informada via DANFE (v0.0.1005)',
      status_anterior: invoice.getString('status') || 'Emitida',
      novo_status: invoice.getString('status') || 'Emitida',
      motivo:
        'Chave de acesso da NF-e 24694 informada pelo usuário via DANFE e gravada em ' +
        'numero_provedor/chave_acesso_nfse: ' +
        chave +
        '. Habilita consulta e cancelamento junto ao provedor Focus NFe.',
    })
    invoice.set('historico_status', JSON.stringify(hist.slice(0, 30)))

    app.save(invoice)
    console.log('[1787100000025] Chave de acesso da 24694 gravada:', chave)
  },
  (app) => {
    // rollback: a chave é evidência fiscal válida (DANFE) — não há o que desfazer
  },
)
