// pocketbase/migrations/1786695118018_prova_email_fiscal_nota.js
// PROVA OBRIGATÓRIA (e-mail): roda SÓ no apply. Busca uma fatura real autorizada
// (NF-e de produto: REC-020; fallback: NFS-e de serviço autorizada), chama o MESMO
// código da rota POST /backend/v1/fiscal/enviar-nota (função globalThis.__fiscalEnviarNotaPdf)
// para enviar o PDF real ANEXADO a rogerio.delfrate@rd-engseg.com via SMTP de email_settings,
// grava o resultado em fiscal_nota_envios e imprime [prova-email-fiscal-nota] nos logs.
// Idempotente: se já há prova gravada, não reenvia.
migrate((db) => {
  let provaExistente = null
  try {
    provaExistente = db.findFirstRecordByFilter(
      'fiscal_nota_envios',
      "canal = 'email' && sucesso = true && enviado_por = 'prova-migration'",
      '-created',
      1,
      0,
    )
  } catch (_) {}
  if (provaExistente) {
    console.log(
      '[prova-email-fiscal-nota] Prova de e-mail já registrada (id ' +
        provaExistente.id +
        '). Nada a fazer.',
    )
    return
  }

  const EMAIL_PROVA = 'rogerio.delfrate@rd-engseg.com'

  // 1) Escolher a fatura: NF-e de produto autorizada (REC-020) com fallback para
  //    qualquer fatura com ref no provedor não cancelada (serviço primeiro).
  let invoice = null
  try {
    invoice = db.findFirstRecordByFilter(
      'invoices',
      "numero ~ 'REC-020' && status != 'Cancelada'",
      '-created',
      1,
      0,
    )
  } catch (_) {}
  if (!invoice) {
    try {
      invoice = db.findFirstRecordByFilter(
        'invoices',
        "numero_provedor != '' && status != 'Cancelada'",
        '-created',
        1,
        0,
      )
    } catch (_) {}
  }
  if (!invoice) {
    console.log('[prova-email-fiscal-nota] SEM PROVA: nenhuma fatura elegível no banco.')
    return
  }

  const refsProvedor = String(invoice.getString('numero_provedor') || '')
    .split(';')
    .map((r) => r.trim())
    .filter(Boolean)
  if (!refsProvedor.length) {
    console.log(
      '[prova-email-fiscal-nota] SEM PROVA: fatura ' +
        invoice.getString('numero') +
        ' sem numero_provedor.',
    )
    return
  }
  const refProva = refsProvedor[0]
  const isServico = refProva.indexOf('_SRV_') >= 0 || refProva.indexOf('NFS') >= 0

  // 2) Baixar o PDF REAL da nota (mesma lógica da rota: candidatos de PDF da Focus)
  let fs = null
  try {
    fs = db.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
  } catch (_) {}
  if (!fs) {
    console.log('[prova-email-fiscal-nota] SEM PROVA: fiscal_settings ausente.')
    return
  }
  const isProducao = String(fs.getString('ambiente') || '').toLowerCase() === 'producao'
  const baseUrl = isProducao ? 'https://api.focusnfe.com.br' : 'https://homologacao.focusnfe.com.br'
  const token = isProducao
    ? (fs.getString('token_producao_focus') || fs.getString('client_id_focus') || '').trim()
    : (fs.getString('token_homologacao_focus') || '').trim()
  if (!token) {
    console.log('[prova-email-fiscal-nota] SEM PROVA: token Focus não configurado.')
    return
  }
  let basic = ''
  const authStr = token + ':'
  if (typeof btoa === 'function') basic = btoa(authStr)
  else basic = Buffer.from(authStr).toString('base64')
  const authHeader = 'Basic ' + basic

  const pdfCandidates = isServico
    ? [
        baseUrl + '/v2/nfsen/' + encodeURIComponent(refProva) + '.pdf',
        baseUrl + '/v2/nfse/' + encodeURIComponent(refProva) + '.pdf',
        baseUrl + '/v2/nfsen/' + encodeURIComponent(refProva) + '/danfe.pdf',
        baseUrl + '/v2/nfe/' + encodeURIComponent(refProva) + '/danfe.pdf',
      ]
    : [
        baseUrl + '/v2/nfe/' + encodeURIComponent(refProva) + '/danfe.pdf',
        baseUrl + '/v2/nfes/' + encodeURIComponent(refProva) + '/danfe.pdf',
        baseUrl + '/v2/nfe/' + encodeURIComponent(refProva) + '.pdf',
      ]

  let pdfBytes = null
  let pdfFonte = ''
  for (let p = 0; p < pdfCandidates.length; p++) {
    try {
      const res = $http.send({
        url: pdfCandidates[p],
        method: 'GET',
        headers: {
          Authorization:
            pdfCandidates[p].indexOf('s3.amazonaws.com') >= 0 ||
            pdfCandidates[p].indexOf('storage.googleapis.com') >= 0
              ? undefined
              : authHeader,
        },
        timeout: 25,
      })
      if (
        res.statusCode === 200 &&
        res.raw &&
        String(res.raw).substring(0, 100).indexOf('%PDF') >= 0
      ) {
        pdfBytes = res.raw
        pdfFonte = pdfCandidates[p]
        break
      }
    } catch (_) {}
  }
  if (!pdfBytes) {
    console.log(
      '[prova-email-fiscal-nota] SEM PROVA: nenhum PDF real obtido da Focus para ref ' +
        refProva +
        '.',
    )
    return
  }

  // 3) Enviar via o MESMO código da rota (função global do hook route_fiscal_enviar_nota.js)
  const resultado = globalThis.__fiscalEnviarNotaPdf(db, {
    invoiceId: invoice.id,
    canal: 'email',
    destinatario: EMAIL_PROVA,
    pdfBytes: pdfBytes,
    pdfNome: (isServico ? 'NFSe-' : 'NFe-') + refProva + '.pdf',
    enviadoPor: 'prova-migration',
  })

  console.log(
    '[prova-email-fiscal-nota] RESULTADO: fatura=' +
      invoice.getString('numero') +
      ' ref=' +
      refProva +
      ' tipo=' +
      (isServico ? 'servico' : 'produto') +
      ' pdf=' +
      (pdfBytes ? String(pdfBytes).length + ' bytes' : 'n/a') +
      ' fonte=' +
      pdfFonte +
      ' => sucesso=' +
      (resultado && resultado.sucesso ? 'true' : 'false') +
      ' erro=' +
      (resultado && resultado.erro ? String(resultado.erro).substring(0, 300) : 'nenhum'),
  )
  if (!resultado || !resultado.sucesso) {
    console.log(
      '[prova-email-fiscal-nota] PROVA FALHOU — ver erro acima. Registro ficou em fiscal_nota_envios (sucesso=false).',
    )
  } else {
    console.log(
      '[prova-email-fiscal-nota] PROVA OK: e-mail com PDF anexado enviado para ' +
        EMAIL_PROVA +
        ', registrado em fiscal_nota_envios.',
    )
  }
}, null)
