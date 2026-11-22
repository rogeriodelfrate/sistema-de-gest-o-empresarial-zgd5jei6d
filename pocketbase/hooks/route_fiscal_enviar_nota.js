//
// route_fiscal_enviar_nota.js
// POST /backend/v1/fiscal/enviar-nota  { invoice_id, canal: 'email'|'whatsapp', destinatario }
//
// Envia o PDF REAL da nota fiscal (NF-e -> DANFE da Focus; NFS-e -> PDF do provedor/Focus)
// por E-MAIL (SMTP de email_settings, ANEXO = arquivo) ou por WHATSAPP (conector owner,
// upload de mídia + mensagem de documento via $connectors.executeAsOwner).
// Grava o resultado em fiscal_nota_envios. NUNCA altera estado fiscal da invoice.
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
function enviarPorEmail(db, invoice, pdf, destinatario) {
  const fs = db.findFirstRecordByData('email_settings', 'singleton_key', 'only')
  if (!fs) throw new Error('email_settings não configurado')

  const numNota = String(invoice.getString('numero') || 'sem número')
  const assunto = 'Nota Fiscal ' + numNota + ' - RD ENGENHARIA E SEGURANÇA'

  const body =
    'Olá,\n\n' +
    'Segue em anexo o arquivo PDF da Nota Fiscal ' +
    numNota +
    ' (RD ENGENHARIA E SEGURANÇA).\n\n' +
    'Qualquer dúvida, estamos à disposição.\n\n' +
    'Atenciosamente,\n' +
    'RD ENGENHARIA E SEGURANÇA DO TRABALHO LTDA'

  const msg = new MailerMessage({
    from: {
      address: fs.getString('sender_email'),
      name: fs.getString('sender_name') || 'RD Engenharia',
    },
    to: [{ address: destinatario }],
    subject: assunto,
    text: body,
  })
  msg.addAttachment({ filename: pdf.nome, content: pdf.bytes })

  const client = newMailClient()
  client.send(msg)

  return { assunto: assunto, nomeArquivo: pdf.nome, tamanho: String(pdf.bytes).length }
}

// ---------------------------------------------------------------- WHATSAPP
// Conector owner (toolkit "whatsapp"). Habilitado via enable_app_connectors
// (owner_toolkits: ['whatsapp']). Fluxo: baixar PDF -> upload de mídia (documento)
// -> enviar mensagem tipo document com caption.
function enviarPorWhatsapp(db, invoice, pdf, destinatario) {
  if (!db.findFirstRecordByData('email_settings', 'singleton_key', 'only')) {
    // (apenas garante que settings gerais existem; WhatsApp usa o conector owner)
  }
  const numero = String(destinatario || '').replace(/[^0-9]/g, '')
  if (numero.length < 10)
    throw new Error('Número WhatsApp inválido (use formato internacional sem +, ex: 5511999999999)')

  // 1) phone_number_id: listar os números da conta via conector (nunca hardcode)
  let phoneNumberId = ''
  const phonesRes = $connectors.executeAsOwner('whatsapp', 'WHATSAPP_LIST_PHONE_NUMBERS', {})
  const phonesList =
    phonesRes && phonesRes.data
      ? phonesRes.data
      : phonesRes && phonesRes.output
        ? phonesRes.output
        : phonesRes
  const phonesArr = Array.isArray(phonesList)
    ? phonesList
    : phonesList && Array.isArray(phonesList.data)
      ? phonesList.data
      : []
  if (phonesArr.length) {
    phoneNumberId = String(phonesArr[0].id || '')
  }
  if (!phoneNumberId) throw new Error('Nenhum phone_number_id retornado pelo conector WhatsApp')

  // 2) Upload do PDF como mídia (documento)
  const base64Pdf =
    typeof btoa === 'function' ? btoa(pdf.bytes) : Buffer.from(pdf.bytes).toString('base64')
  const uploadRes = $connectors.executeAsOwner('whatsapp', 'WHATSAPP_UPLOAD_MEDIA', {
    phone_number_id: phoneNumberId,
    file_to_upload: base64Pdf,
    mimetype: 'application/pdf',
    type: 'application/pdf',
    file_name: pdf.nome,
    filename: pdf.nome,
    name: pdf.nome,
  })
  const uploadData =
    uploadRes && uploadRes.data
      ? uploadRes.data
      : uploadRes && uploadRes.output
        ? uploadRes.output
        : uploadRes
  const mediaId = uploadData && uploadData.id ? String(uploadData.id) : ''
  if (!mediaId) {
    throw new Error(
      'Upload de mídia WhatsApp não retornou id: ' + JSON.stringify(uploadData).substring(0, 200),
    )
  }

  // 3) Mensagem de DOCUMENTO
  const caption =
    'Nota Fiscal ' + String(invoice.getString('numero') || '') + ' - RD ENGENHARIA E SEGURANÇA'
  const sendRes = $connectors.executeAsOwner('whatsapp', 'WHATSAPP_SEND_TEMPLATE', {
    phone_number_id: phoneNumberId,
    to: numero,
    type: 'document',
    document: { id: mediaId, caption: caption, filename: pdf.nome },
    messaging_product: 'whatsapp',
  })
  const sendData =
    sendRes && sendRes.data ? sendRes.data : sendRes && sendRes.output ? sendRes.output : sendRes
  const messageId =
    sendData && (sendData.messages ? sendData.messages[0].id : sendData.id)
      ? String(sendData.messages ? sendData.messages[0].id : sendData.id)
      : ''

  __fiscalLog(
    'WHATSAPP enviado: numero=' +
      numero +
      ' media_id=' +
      mediaId +
      ' wamid=' +
      messageId +
      ' arquivo=' +
      pdf.nome,
  )
  return { numero: numero, mediaId: mediaId, wamid: messageId, nomeArquivo: pdf.nome }
}

// ----------------------------------------------------- núcleo (rota + prova)
// globalThis.__fiscalEnviarNotaPdf(db, { invoiceId, canal, destinatario, pdfBytes?, pdfNome?, enviadoPor? })
// - rota chama SEM pdfBytes (baixa da Focus); prova chama COM pdfBytes já baixado.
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

    let detalhe = null
    if (canal === 'email') {
      detalhe = enviarPorEmail(db, invoice, pdf, destinatario)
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
    }

    detalhe = enviarPorWhatsapp(db, invoice, pdf, destinatario)
    registrar(true, '', detalhe)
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
