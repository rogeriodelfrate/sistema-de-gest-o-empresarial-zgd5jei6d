// ============================================================
// HOOK TEMPORÁRIO DE PROVA (remover após a prova)
// Envia de verdade o e-mail de compartilhamento de documento —
// MESMO código de envio SMTP da rota real (email_settings Google
// Workspace) — com o documento real "Certidão Registro CREA.pdf".
// Roda 1x ~90s após o deploy, grava o RESULTADO em
// email_settings.last_test_* (visível via db_query) e não roda mais.
// ============================================================
cronAdd('prova_share_email_uma_vez', '* * * * *', () => {
  try {
    cronRemove('prova_share_email_uma_vez')
  } catch (_) {}

  var HOSTS_DRIVE_PERMITIDOS = ['drive.google.com', 'docs.google.com']
  function fnHostPermitido(url) {
    var m = String(url || '')
      .trim()
      .match(/^https:\/\/([^\/?#]+)/i)
    if (!m) return false
    var host = m[1].toLowerCase()
    for (var i = 0; i < HOSTS_DRIVE_PERMITIDOS.length; i++) {
      if (
        host === HOSTS_DRIVE_PERMITIDOS[i] ||
        host.indexOf('.' + HOSTS_DRIVE_PERMITIDOS[i]) >= 0
      ) {
        return true
      }
    }
    return false
  }
  function fnEscapeHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')
  }

  var titulo = 'Certidão Registro CREA.pdf'
  var link = 'https://drive.google.com/file/d/1GcSifF4eQnPnUEPyGSZEucDsHAWvEaap/view?usp=drivesdk'
  var destinatario = 'rogerio.delfrate@rd-engseg.com'
  var mensagem = 'Prova real do compartilhamento de documentos (Administrativo > Documentos).'
  var assuntoFinal = 'Documento: ' + titulo

  var marcaResultado = function (ok, detalhe) {
    try {
      var rec = $app.findFirstRecordByData('email_settings', 'singleton_key', 'only')
      if (!rec) return
      rec.set('last_test_at', new Date().toISOString())
      rec.set('last_test_status', ok ? 'sucesso' : 'erro')
      rec.set(
        'last_test_message',
        '[PROVA share-email] ' + (ok ? 'ENVIADO' : 'FALHOU') + ' — ' + detalhe,
      )
      $app.save(rec)
    } catch (errMarca) {
      console.error('[prova_share_email] Falha ao marcar resultado: ' + String(errMarca))
    }
  }

  console.log('[prova_share_email] Iniciando envio real de ' + titulo + ' para ' + destinatario)

  try {
    var smtp = null
    try {
      var emailRec = $app.findFirstRecordByData('email_settings', 'singleton_key', 'only')
      if (
        emailRec &&
        emailRec.getString('host') &&
        emailRec.getString('username') &&
        emailRec.getString('password') &&
        emailRec.getBool('active')
      ) {
        smtp = {
          host: emailRec.getString('host').trim(),
          port: emailRec.getInt('port') || 587,
          username: emailRec.getString('username').trim(),
          password: emailRec.getString('password').replace(/\s+/g, ''),
          security: (emailRec.getString('security') || 'TLS').toUpperCase(),
          senderName: (emailRec.getString('sender_name') || '').trim(),
          senderEmail: (emailRec.getString('sender_email') || '').trim(),
        }
      }
    } catch (_) {}

    if (!smtp) {
      marcaResultado(false, 'SMTP não configurado em email_settings.')
      return
    }
    if (!fnHostPermitido(link)) {
      marcaResultado(false, 'Link fora da allowlist do Drive: ' + link)
      return
    }

    var html =
      '<div style="font-family: -apple-system, BlinkMacSystemFont, \'Segoe UI\', Roboto, Helvetica, Arial, sans-serif; max-width: 600px; margin: 0 auto; color: #1e293b; padding: 24px; border: 1px solid #e2e8f0; border-radius: 8px; background-color: #ffffff;">' +
      '<div style="border-bottom: 2px solid #0f766e; padding-bottom: 12px; margin-bottom: 18px;">' +
      '<h2 style="color: #0f172a; margin: 0; font-size: 18px;">Documento Corporativo</h2>' +
      '<p style="font-size: 13px; color: #64748b; margin: 4px 0 0;">Encaminhado pelo Sistema de Gestão da RD ENGENHARIA E SEGURANÇA</p>' +
      '</div>' +
      '<p style="font-size: 14px; margin: 0 0 12px;">Olá,</p>' +
      '<div style="background-color: #f1f5f9; border-left: 4px solid #0284c7; padding: 12px 14px; margin: 16px 0; border-radius: 4px; font-size: 13px; line-height: 1.6; color: #334155;">' +
      fnEscapeHtml(mensagem).replace(/\n/g, '<br/>') +
      '</div>' +
      '<p style="font-size: 13px; line-height: 1.6; color: #475569; margin: 0 0 16px;">Segue o documento <strong>' +
      fnEscapeHtml(titulo) +
      '</strong> para visualização:</p>' +
      '<div style="background-color: #f8fafc; border: 1px solid #e2e8f0; padding: 12px 14px; margin: 12px 0; border-radius: 6px; font-size: 13px; color: #334155;">' +
      '<p style="margin: 0 0 4px;"><strong>Documento:</strong> ' +
      fnEscapeHtml(titulo) +
      '</p>' +
      '<p style="margin: 0;"><strong>Link para visualização no Google Drive:</strong><br/>' +
      '<a href="' +
      fnEscapeHtml(link) +
      '" style="color: #0f766e; word-break: break-all;">' +
      fnEscapeHtml(link) +
      '</a></p>' +
      '</div>' +
      '<hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 24px 0 16px;" />' +
      '<p style="font-size: 11px; color: #94a3b8; margin: 0; line-height: 1.5;">Esta mensagem foi gerada automaticamente pelo sistema de gestão empresarial.</p>' +
      '</div>'

    var originalSettings = $app.settings().clone()
    try {
      var appSet = $app.settings()
      appSet.smtp.enabled = true
      appSet.smtp.host = smtp.host
      appSet.smtp.port = smtp.port
      appSet.smtp.username = smtp.username
      appSet.smtp.password = smtp.password
      appSet.smtp.authMethod = 'PLAIN'
      appSet.smtp.tls = smtp.security === 'SSL' || smtp.port === 465
      if (smtp.senderEmail) appSet.meta.senderAddress = smtp.senderEmail
      if (smtp.senderName) appSet.meta.senderName = smtp.senderName

      var mailClient = $app.newMailClient()
      var message = new MailerMessage({
        from: {
          address: smtp.senderEmail || smtp.username,
          name: smtp.senderName || 'RD ENGENHARIA E SEGURANÇA',
        },
        to: [{ address: destinatario }],
        subject: assuntoFinal,
        html: html,
      })
      mailClient.send(message)
      marcaResultado(true, 'subject="' + assuntoFinal + '" destinatario=' + destinatario)
      console.log(
        '[prova_share_email] OK — subject="' + assuntoFinal + '" destinatario=' + destinatario,
      )
    } catch (sendErr) {
      marcaResultado(false, String(sendErr).slice(0, 300))
      console.error('[prova_share_email] FALHA no envio SMTP: ' + String(sendErr))
    } finally {
      $app.settings().merge(originalSettings)
    }
  } catch (err) {
    marcaResultado(false, 'Erro geral: ' + String(err).slice(0, 200))
    console.error('[prova_share_email] Erro geral: ' + String(err))
  }
})
