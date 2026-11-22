//
// route_fiscal_enviar_nota.js
// POST /backend/v1/fiscal/enviar-nota  { invoice_id, canal: 'email'|'whatsapp', destinatario, whatsapp_resultado? }
//
// Envia o PDF REAL da nota fiscal (NF-e -> DANFE da Focus; NFS-e -> PDF do provedor/Focus).
//  - E-MAIL: SMTP de email_settings (padrão da rota validada route_corporate_doc_share.js),
//    com o PDF REAL como ANEXO — nunca um link.
//  - WHATSAPP: o envio é feito no FRONTEND pelo conector do PRÓPRIO USUÁRIO (users' own,
//    /api/skip/connectors/execute). Aqui o hook apenas REGISTRA o resultado em
//    fiscal_nota_envios (canal 'whatsapp' + whatsapp_resultado no body).
// Grava o resultado em fiscal_nota_envios. NUNCA altera estado fiscal da invoice.
//
// A prova (migration 1786695118018) chama globalThis.__fiscalEnviarNotaPdf com pdfBytes
// já baixados — mesma função que a rota usa, para que a prova teste o MESMO código.
//
const NUMERO_NOTA_MAX = 60

function __fiscalLog(msg) {
  console.log('[fiscal/enviar-nota] ' + msg)
}

function slugNomeArquivo(invoice, ref, tipo) {
  const numero = String(invoice.getString('numero') || '').replace(/[^0-9]/g, '') || 'nota'
  const refLimpa = String(ref || '').replace(/[^A-Za-z0-9._-]/g, '')
  return (tipo === 'servico' ? 'NFSe-' : 'NFe-') + (refLimpa || numero) + '.pdf'
}

// ---------------------------------------------------------------- PDF da nota
function obterPdfDaNota(db, invoice, refsProvedor) {
  const fs = db.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
  if (!fs) throw new Error('fiscal_settings ausente')

  const isProducao = String(fs.getString('ambiente') || '').toLowerCase() === 'producao'
  const baseUrl = isProducao ? 'https://api.focusnfe.com.br' : 'https://homologacao.focusnfe.com.br'
  const token = isProducao
    ? (fs.getString('token_producao_focus') || fs.getString('client_id_focus') || '').trim()
    : (fs.getString('token_homologacao_focus') || '').trim()
  if (!token)
    throw new Error(
      'Token Focus NÃO configurado para o ambiente ' + (isProducao ? 'producao' : 'homologacao'),
    )

  let basic = ''
  const authStr = token + ':'
  if (typeof btoa === 'function') basic = btoa(authStr)
  else basic = Buffer.from(authStr).toString('base64')
  const authHeader = 'Basic ' + basic

  // Tenta cada ref do provedor em endpoints conhecidos da Focus (mesma família
  // de endpoints usada pelos botões "Ver DANFE" do app — nenhum PDF é gerado aqui).
  let ultimoStatus = 0
  for (let r = 0; r < refsProvedor.length; r++) {
    const ref = refsProvedor[r]
    const isServico = ref.indexOf('_SRV_') >= 0 || ref.indexOf('NFS') >= 0
    const candidatos = isServico
      ? [
          baseUrl + '/v2/nfsen/' + encodeURIComponent(ref) + '.pdf',
          baseUrl + '/v2/nfse/' + encodeURIComponent(ref) + '.pdf',
          baseUrl + '/v2/nfsen/' + encodeURIComponent(ref) + '/danfe.pdf',
          baseUrl + '/v2/nfe/' + encodeURIComponent(ref) + '/danfe.pdf',
        ]
      : [
          baseUrl + '/v2/nfe/' + encodeURIComponent(ref) + '/danfe.pdf',
          baseUrl + '/v2/nfes/' + encodeURIComponent(ref) + '/danfe.pdf',
          baseUrl + '/v2/nfe/' + encodeURIComponent(ref) + '.pdf',
        ]
    for (let c = 0; c < candidatos.length; c++) {
      try {
        const res = $http.send({
          url: candidatos[c],
          method: 'GET',
          headers: { Authorization: authHeader },
          timeout: 25,
        })
        ultimoStatus = res.statusCode
        if (res.statusCode === 200 && res.raw) {
          const head = String(res.raw).substring(0, 100)
          if (head.indexOf('%PDF') >= 0) {
            return {
              bytes: res.raw,
              nome: slugNomeArquivo(invoice, ref, isServico ? 'servico' : 'produto'),
              fonte: candidatos[c].replace(token, '***'),
              tipo: isServico ? 'servico' : 'produto',
              ref: ref,
            }
          }
        }
      } catch (e) {
        ultimoStatus = -1
      }
    }
  }
  throw new Error(
    'PDF da nota não obtido da Focus (último status ' +
      ultimoStatus +
      ') p/ ref ' +
      refsProvedor.join(','),
  )
}

// ------------------------------------------------------------------- E-MAIL
// Mesmo padrão da rota validada route_corporate_doc_share.js:
// email_settings singleton -> $app.settings().smtp (enabled/host/port/username/password/
// authMethod/tls) -> $app.newMailClient().send(...) -> $app.settings().merge(original).
// O PDF da nota vai como ANEXO real: MailerMessage.attachments é um mapa
// { "nome.pdf": io.Reader } — o reader vem de $filesystem.fileFromBytes(...).reader.open().
function enviarPorEmail(db, invoice, pdf, destinatario) {
  const fs = db.findFirstRecordByData('email_settings', 'singleton_key', 'only')
  if (!fs) {
    throw new Error(
      'Configurações de e-mail não encontradas. Configure o servidor em Configurações > E-mail.',
    )
  }
  if (!fs.getBool('active')) {
    throw new Error(
      'O serviço de e-mail SMTP está desativado no sistema. Ative-o em Configurações > E-mail.',
    )
  }

  const host = (fs.getString('host') || '').trim()
  const port = fs.getInt('port') || 587
  const username = (fs.getString('username') || '').trim()
  const password = (fs.getString('password') || '').trim()
  const security = (fs.getString('security') || 'TLS').toUpperCase()
  const senderName = (fs.getString('sender_name') || 'RD ENGENHARIA E SEGURANÇA').trim()
  const senderEmail = (fs.getString('sender_email') || username).trim()

  if (!host || !username || !password) {
    throw new Error(
      'Configurações de SMTP incompletas (host, usuário ou senha ausente). Verifique Configurações > E-mail.',
    )
  }

  const numNota = String(invoice.getString('numero') || 'sem número')
  const numProvedor = String(invoice.getString('numero_provedor') || '').trim()
  const assunto = 'Nota Fiscal ' + numNota + ' (PDF anexo) — RD ENGENHARIA E SEGURANÇA'

  const html =
    '<div style="font-family: -apple-system, BlinkMacSystemFont, \'Segoe UI\', Roboto, Helvetica, Arial, sans-serif; max-width: 620px; margin: 0 auto; color: #1e293b; padding: 24px; border: 1px solid #e2e8f0; border-radius: 8px;">' +
    '<h2 style="color: #0f172a; margin-top: 0; font-size: 20px;">Nota Fiscal Eletrônica</h2>' +
    '<p style="font-size: 14px; line-height: 1.6;">Olá.</p>' +
    '<p style="font-size: 14px; line-height: 1.6;">Segue em <strong>anexo</strong> o arquivo PDF do documento fiscal eletrônico emitido pela <strong>RD ENGENHARIA E SEGURANÇA</strong>.</p>' +
    '<div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; margin: 20px 0;">' +
    '<p style="margin: 0 0 6px; font-size: 13px;"><strong>Número da Fatura RD:</strong> ' +
    numNota +
    '</p>' +
    (numProvedor
      ? '<p style="margin: 0; font-size: 13px;"><strong>Referência no provedor:</strong> ' +
        numProvedor +
        '</p>'
      : '') +
    '</div>' +
    '<p style="font-size: 12px; color: #64748b; line-height: 1.5;">O PDF da nota segue anexo a este e-mail.</p>' +
    '<hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 24px 0;" />' +
    '<p style="font-size: 11px; color: #94a3b8; margin: 0;">RD ENGENHARIA E SEGURANÇA LTDA &bull; CNPJ 38.309.845/0001-40<br/>E-mail enviado automaticamente pelo sistema corporativo de gestão.</p>' +
    '</div>'

  // Mesmo padrão da rota validada: clonar settings, configurar SMTP, enviar, restaurar.
  const originalSettings = $app.settings().clone()
  try {
    const appSet = $app.settings()
    appSet.smtp.enabled = true
    appSet.smtp.host = host
    appSet.smtp.port = port
    appSet.smtp.username = username
    appSet.smtp.password = password
    appSet.smtp.authMethod = 'PLAIN'
    appSet.smtp.tls = security === 'SSL' || port === 465
    if (senderEmail) appSet.meta.senderAddress = senderEmail
    if (senderName) appSet.meta.senderName = senderName

    const meta = $app.settings().meta || {}
    const mailClient = $app.newMailClient()
    const anexos = {}
    let reader = null
    try {
      const file = $filesystem.fileFromBytes(pdf.bytes, pdf.nome)
      reader = file.reader.open()
      anexos[pdf.nome] = reader

      const message = new MailerMessage({
        from: {
          address: senderEmail || meta.senderAddress || username,
          name: senderName || 'RD ENGENHARIA E SEGURANÇA',
        },
        to: [{ address: destinatario }],
        subject: assunto,
        html: html,
        attachments: anexos,
      })
      mailClient.send(message)
    } finally {
      if (reader) {
        try {
          reader.close()
        } catch (_) {}
      }
    }
  } finally {
    $app.settings().merge(originalSettings)
  }

  return { assunto: assunto, nomeArquivo: pdf.nome, tamanho: String(pdf.bytes).length }
}

// ----------------------------------------------------- núcleo (rota + prova)
// globalThis.__fiscalEnviarNotaPdf(db, { invoiceId, canal, destinatario, pdfBytes?, pdfNome?, enviadoPor? })
// - rota chama SEM pdfBytes (baixa da Focus); prova chama COM pdfBytes já baixado.
// - canal 'whatsapp' NÃO envia nada aqui: só registra o resultado reportado pelo frontend
//   (conector users' own) em fiscal_nota_envios.
globalThis.__fiscalEnviarNotaPdf = function (db, params) {
  const invoiceId = String(params.invoiceId || '')
  const canal = String(params.canal || '')
  const destinatario = String(params.destinatario || '').trim()
  const enviadoPor = String(params.enviadoPor || 'usuario')

  if (!invoiceId || !destinatario || (canal !== 'email' && canal !== 'whatsapp')) {
    return {
      sucesso: false,
      erro: 'invoice_id, canal (email|whatsapp) e destinatário são obrigatórios',
    }
  }

  let invoice = null
  try {
    invoice = db.findRecordById('invoices', invoiceId)
  } catch (_) {}
  if (!invoice) return { sucesso: false, erro: 'Fatura não encontrada' }

  const refsProvedor = String(invoice.getString('numero_provedor') || '')
    .split(';')
    .map((r) => r.trim())
    .filter(Boolean)
  if (!refsProvedor.length) {
    return { sucesso: false, erro: 'Fatura sem numero_provedor (nota ainda não autorizada?)' }
  }

  const colEnvios = db.getCollection('fiscal_nota_envios')

  function registrar(sucesso, erro, detalhe) {
    try {
      const rec = new Record(colEnvios)
      rec.set('invoice_id', invoiceId)
      rec.set('numero_fatura', invoice.getString('numero'))
      rec.set('numero_provedor', refsProvedor.join(',').substring(0, 250))
      rec.set('canal', canal)
      rec.set('destinatario', destinatario)
      rec.set('nome_arquivo', detalhe && detalhe.nomeArquivo ? detalhe.nomeArquivo : '')
      rec.set('tamanho_pdf', detalhe && detalhe.tamanho ? detalhe.tamanho : 0)
      rec.set('sucesso', !!sucesso)
      rec.set('erro', erro ? String(erro).substring(0, 500) : '')
      rec.set('enviado_por', enviadoPor)
      db.save(rec)
    } catch (e) {
      __fiscalLog('Falha ao registrar envio: ' + e)
    }
  }

  try {
    if (canal === 'whatsapp') {
      // Registro do envio feito no frontend pelo conector do próprio usuário.
      const waRes = params.whatsappResultado || {}
      const waOk = !!waRes.sucesso
      const detalhe = {
        nomeArquivo: waRes.nomeArquivo || '',
        tamanho: Number(waRes.tamanho || 0),
      }
      registrar(
        waOk,
        waOk ? '' : String(waRes.erro || 'Envio WhatsApp reportado como falha'),
        detalhe,
      )
      if (!waOk) return { sucesso: false, erro: String(waRes.erro || 'Falha no envio WhatsApp') }
      return { sucesso: true, detalhe: detalhe }
    }

    const pdf = params.pdfBytes
      ? {
          bytes: params.pdfBytes,
          nome: params.pdfNome || 'nota.pdf',
          fonte: 'fornecido-externamente (prova)',
          tipo:
            refsProvedor[0].indexOf('_SRV_') >= 0 || refsProvedor[0].indexOf('NFS') >= 0
              ? 'servico'
              : 'produto',
          ref: refsProvedor[0],
        }
      : obterPdfDaNota(db, invoice, refsProvedor)

    const detalhe = enviarPorEmail(db, invoice, pdf, destinatario)
    registrar(true, '', detalhe)
    __fiscalLog(
      'E-MAIL enviado: fatura=' +
        invoice.getString('numero') +
        ' para=' +
        destinatario +
        ' anexo=' +
        detalhe.nomeArquivo +
        ' (' +
        detalhe.tamanho +
        ' bytes)',
    )
    return { sucesso: true, detalhe: detalhe }
  } catch (e) {
    const erroMsg = e && e.message ? e.message : String(e)
    registrar(false, erroMsg, null)
    __fiscalLog('ERRO: ' + erroMsg)
    return { sucesso: false, erro: erroMsg }
  }
}

routerAdd(
  'POST',
  '/backend/v1/fiscal/enviar-nota',
  (e) => {
    const info = e.requestInfo()
    const body = info.body || {}
    const db = $app.db()

    const resultado = globalThis.__fiscalEnviarNotaPdf(db, {
      invoiceId: String(body.invoice_id || ''),
      canal: String(body.canal || ''),
      destinatario: String(body.destinatario || ''),
      whatsappResultado:
        typeof body.whatsapp_resultado === 'object' && body.whatsapp_resultado !== null
          ? body.whatsapp_resultado
          : null,
      enviadoPor: 'usuario',
    })

    if (!resultado.sucesso) {
      e.json(400, { valido: false, erro: resultado.erro })
      return
    }
    e.json(200, { valido: true, detalhe: resultado.detalhe })
  },
  $apis.requireAuth(),
)
