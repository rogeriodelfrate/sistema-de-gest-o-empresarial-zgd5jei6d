// pocketbase/hooks/hook_envio_automatico_nfe.js
// v0.0.671 — ENVIO AUTOMÁTICO DE NF-e DE PRODUTO AO CLIENTE (correção estrutural)
//
// v0.0.802 — DESATIVAÇÃO PERMANENTE DO ENVIO AUTOMÁTICO (decisão do usuário, 25/11):
// ENVIO_AUTOMATICO_DESATIVADO = true corta o fluxo ANTES de qualquer leitura de
// destinatários/montagem de e-mail — nenhuma atualização de nota (rotina DF-e, cascata,
// gravação manual) dispara mais e-mail automático. Envio do DANFE passa a ser MANUAL
// (botão na tela, rota de reenvio validada — intocada). Para reativar: virar a flag
// para false; a lógica de reserva de concorrência (v0.0.802) continua valendo.
// Ajuste v0.0.672: SMTP próprio (email_settings) + url_provedor (DANFE oficial gravado
// na autorização) em vez de consulta extra à Focus; padrão do reenvio manual validado
// (route_fiscal_operations.js) — mesma fila, mesmo from, mesmo registro de histórico.
//
// DIAGNÓSTICO (relato do usuário: "notas de produto não são enviadas"):
// NFS-e de serviço já sai automaticamente porque o payload /v2/nfsen (route_provider_emit)
// leva email_tomador e a Focus NFe envia a DANFS-e sozinha. A NF-e de produto (/v2/nfe)
// NÃO tem campo de e-mail no payload e NENHUM hook pós-autorização disparava envio —
// logo notas de produto autorizadas nunca chegavam ao cliente.
//
// CORREÇÃO: gatilho onRecordAfterUpdateSuccess em 'invoices' que, ao detectar NF-e de
// produto AUTORIZADA (numero_provedor contém "_PRD_" + status_produto autorizada OU
// numero_nfe_oficial preenchido), envia o DANFE (link oficial Focus NFe) por e-mail
// ao cliente via SMTP (mesma fila de e-mails transacionais da plataforma), registra o
// resultado no historico_status e é idempotente (marcador único [ENVIO_AUTO_NFE]).
// NADA no fluxo validado das NFS-e é alterado (NFS-e segue saindo pela Focus — aqui
// apenas NF-e de produto dispara envio; refs _SRV_ são ignoradas).
//
// Tudo INLINE no callback (padrão do projeto: top-level/globalThis não carrega na VM
// Goja — provas v0.0.585 e FIX REC-0057). findRecordsByFilter apenas (findFirstRecordByFilter
// falha silenciosamente no shrd03).

onRecordAfterUpdateSuccess((e) => {
  try {
    var inv = e.record
    if (!inv) return

    // ---- TAREFA 1: flag mestra do envio automático (decisão do usuário, 25/11) ----
    // true = NUNCA envia por nenhum gatilho (atualização, cron ou cascata que toque
    // a nota). Corta o fluxo ANTES de qualquer leitura de destinatários/montagem de
    // e-mail. Para reativar: virar para false — a reserva de concorrência continua
    // valendo. DENTRO do callback (top-level não carrega na VM Goja).
    var ENVIO_AUTOMATICO_DESATIVADO = true
    if (ENVIO_AUTOMATICO_DESATIVADO) {
      console.log('[ENVIO_AUTO_NFE] desativado — envio manual apenas')
      return
    }

    // ---- guardas de entrada ----
    var statusGeral = String(inv.getString('status') || '').trim()
    if (statusGeral === 'Cancelada') return

    var numProv = String(inv.getString('numero_provedor') || '').trim()
    if (!numProv) return
    if (numProv.indexOf('_PRD_') < 0) return // só NF-e de produto; _SRV_ (NFS-e) segue pela Focus

    var stProd = String(inv.getString('status_produto') || '')
      .trim()
      .toLowerCase()
    var numOficial = String(inv.getString('numero_nfe_oficial') || '').trim()
    var isAutorizada = stProd === 'autorizada' || stProd === 'autorizado' || !!numOficial
    if (!isAutorizada) return

    // ---- idempotência: um único envio por nota (marcador no histórico) ----
    // ATENÇÃO: '[ENVIO_AUTO_NFE_RESERVA]' contém '[ENVIO_AUTO_NFE]' como substring —
    // checagem EXATA (parse + exclusão das entradas de reserva), senão a reserva
    // própria seria lida como "já enviada" e bloquearia a nota para sempre.
    var histRaw = ''
    try {
      histRaw = String(inv.getString('historico_status') || '')
    } catch (_) {}
    var jaEnviadaDefinitivo = false
    try {
      var histPre = JSON.parse(histRaw || '[]')
      if (Array.isArray(histPre)) {
        for (var hp = 0; hp < histPre.length; hp++) {
          var motHp = histPre[hp] && histPre[hp].motivo ? String(histPre[hp].motivo) : ''
          if (motHp.indexOf('[ENVIO_AUTO_NFE_RESERVA]') >= 0) continue // reserva não é envio
          if (motHp.indexOf('[ENVIO_AUTO_NFE_BLOQUEADO]') >= 0) continue // bloqueio não é envio
          if (motHp.indexOf('[ENVIO_AUTO_NFE]') >= 0) jaEnviadaDefinitivo = true
        }
      }
    } catch (_) {}
    if (jaEnviadaDefinitivo) return

    // ============================================================
    // TAREFA 2 — RESERVA ANTES DE ENVIAR (corrida de concorrência)
    // Diagnóstico fechado: o hook enviava o e-mail e SÓ DEPOIS gravava o marcador
    // [ENVIO_AUTO_NFE] no historico_status. Atualizações simultâneas da rotina DF-e
    // liam o histórico antes de qualquer uma gravar → ambas enviavam (mesmo e-mail 3×,
    // duplicatas ~23s no mesmo lote). Padrão agora: checar + RESERVAR no banco antes
    // do disparo; só quem gravar a reserva envia. Se o envio falhar, a reserva é
    // LIBERADA para a próxima atualização tentar de novo. Tentativas bloqueadas ficam
    // registradas no historico_status como "envio duplicado evitado" (auditoria).
    // ============================================================

    // Reserva o direito de enviar: grava marcador [ENVIO_AUTO_NFE_RESERVA] no banco
    // ANTES do disparo, re-lendo o registro do banco no momento da reserva (o mais
    // atômico possível no JSVM). TTL de 15 min cobre crash entre reserva e marcador.
    function reservarEnvioNfe(rec) {
      var agora = Date.now()
      var TTL_RESERVA = 15 * 60 * 1000
      function leHist(r) {
        var arr = []
        try {
          arr = JSON.parse(String(r.getString('historico_status') || '') || '[]')
        } catch (_) {}
        if (!Array.isArray(arr)) arr = []
        return arr
      }
      function temMarca(arr, marca) {
        for (var i = 0; i < arr.length; i++) {
          var m = arr[i] && arr[i].motivo ? String(arr[i].motivo) : ''
          if (m.indexOf(marca) >= 0) {
            if (marca !== '[ENVIO_AUTO_NFE_RESERVA]') {
              // marcador final nunca casa com a entrada de reserva (substring)
              if (m.indexOf('[ENVIO_AUTO_NFE_RESERVA]') >= 0) continue
              return true
            }
            var ts = arr[i] && arr[i].reserva_ts ? Number(arr[i].reserva_ts) : NaN
            if (!isNaN(ts) && agora - ts < TTL_RESERVA) return true // reserva ativa (TTL)
          }
        }
        return false
      }
      // re-lê o registro do banco no momento da reserva — não confia no objeto do evento
      var fresco = null
      try {
        fresco = $app.findRecordById('invoices', rec.id)
      } catch (_) {}
      if (!fresco) return { ok: false, motivo: 'nota_nao_encontrada' }
      var histFresco = leHist(fresco)
      if (temMarca(histFresco, '[ENVIO_AUTO_NFE]')) return { ok: false, motivo: 'ja_enviada' }
      if (temMarca(histFresco, '[ENVIO_AUTO_NFE_RESERVA]'))
        return { ok: false, motivo: 'reserva_ativa' }
      histFresco.unshift({
        data: new Date().toISOString(),
        reserva_ts: agora,
        usuario_nome: 'Sistema Fiscal (Envio Automático NF-e)',
        status_anterior: String(fresco.getString('status') || ''),
        novo_status: String(fresco.getString('status') || ''),
        motivo:
          '[ENVIO_AUTO_NFE_RESERVA] reserva gravada ANTES do disparo do e-mail (padrão reserva-antes-de-enviar, v0.0.802)',
        tipo_evento: 'aviso',
      })
      fresco.set('historico_status', JSON.stringify(histFresco.slice(0, 30)))
      $app.save(fresco)
      return { ok: true }
    }

    // Libera a reserva (envio falhou): remove a entrada [ENVIO_AUTO_NFE_RESERVA]
    // do banco para a próxima atualização da nota poder tentar de novo.
    function liberarReservaEnvio(rec) {
      var fresco = null
      try {
        fresco = $app.findRecordById('invoices', rec.id)
      } catch (_) {}
      if (!fresco) return
      var hist = []
      try {
        hist = JSON.parse(String(fresco.getString('historico_status') || '') || '[]')
      } catch (_) {}
      if (!Array.isArray(hist)) hist = []
      var limpo = []
      for (var i = 0; i < hist.length; i++) {
        var m = hist[i] && hist[i].motivo ? String(hist[i].motivo) : ''
        if (m.indexOf('[ENVIO_AUTO_NFE_RESERVA]') >= 0) continue // reserva removida
        limpo.push(hist[i])
      }
      if (limpo.length === hist.length) return // nada a liberar
      fresco.set('historico_status', JSON.stringify(limpo))
      $app.save(fresco)
      console.log(
        '[ENVIO_AUTO_NFE] reserva liberada após falha de envio — próxima atualização tenta de novo',
      )
    }

    // Auditoria: registra no historico_status que uma tentativa de envio duplicado
    // foi bloqueada pela reserva (não enviou, apenas registrou).
    function registrarEnvioDuplicadoEvitado(rec, refNota, numNota) {
      var fresco = null
      try {
        fresco = $app.findRecordById('invoices', rec.id)
      } catch (_) {}
      if (!fresco) return
      var hist = []
      try {
        hist = JSON.parse(String(fresco.getString('historico_status') || '') || '[]')
      } catch (_) {}
      if (!Array.isArray(hist)) hist = []
      hist.unshift({
        data: new Date().toISOString(),
        usuario_nome: 'Sistema Fiscal (Envio Automático NF-e)',
        status_anterior: String(fresco.getString('status') || ''),
        novo_status: String(fresco.getString('status') || ''),
        // tag [ENVIO_AUTO_NFE_BLOQUEADO]: NÃO contém '[ENVIO_AUTO_NFE]' como substring
        // (senão a auditoria bloquearia a nota como "já enviada" para sempre)
        motivo:
          '[ENVIO_AUTO_NFE_BLOQUEADO] envio duplicado evitado — reserva ativa de outro processo (ref ' +
          (numNota || refNota) +
          '); apenas 1 envio por nota',
        tipo_evento: 'aviso',
      })
      fresco.set('historico_status', JSON.stringify(hist.slice(0, 30)))
      $app.save(fresco)
      console.log(
        '[ENVIO_AUTO_NFE] envio duplicado evitado para NF-e ' +
          (numNota || refNota) +
          ' — reserva ativa de outro processo',
      )
    }

    // ---- cliente e e-mails de envio ----
    var cliente = null
    var clienteId = String(inv.getString('cliente') || '').trim()
    if (clienteId) {
      try {
        cliente = $app.findRecordById('customers', clienteId)
      } catch (_) {}
    }
    var emailsList = []
    if (cliente) {
      var camposEmail = [
        'nota_email',
        'nota_email_2',
        'nota_email_3',
        'nota_email_4',
        'nota_email_5',
        'email',
      ]
      for (var i = 0; i < camposEmail.length; i++) {
        var vEm = ''
        try {
          vEm = String(cliente.getString(camposEmail[i]) || '').trim()
        } catch (_) {}
        if (vEm && vEm.indexOf('@') >= 0 && emailsList.indexOf(vEm) < 0) emailsList.push(vEm)
      }
    }
    if (emailsList.length === 0) {
      console.warn(
        '[ENVIO_AUTO_NFE] NF-e autorizada (' +
          (numOficial || numProv) +
          ') sem e-mail de envio no cadastro do cliente — envio automático não realizado. Cadastre ao menos um e-mail em Clientes.',
      )
      return // sem registrar marcador: quando o e-mail for cadastrado a próxima gravação envia
    }
    // (reserva de concorrência é gravada mais abaixo, imediatamente antes do disparo)

    // ---- token/config fiscal (apenas leitura; NÃO altera o fluxo de emissão) ----
    var fs = null
    try {
      var fsList = $app.findRecordsByFilter('fiscal_settings', 'singleton_key = "only"', '', 1, 0)
      if (fsList && fsList.length > 0) fs = fsList[0]
    } catch (_) {}
    if (!fs) return
    var ambiente = String(fs.getString('ambiente') || 'homologacao').toLowerCase()
    var isProducao = ambiente === 'producao'
    var token = isProducao
      ? String(fs.getString('token_producao_focus') || fs.getString('client_id_focus') || '').trim()
      : String(fs.getString('token_homologacao_focus') || '').trim()
    if (!token) return
    var baseUrl = isProducao ? 'https://api.focusnfe.com.br' : 'https://homologacao.focusnfe.com.br'

    // ---- resolver DANFE: prioriza o PDF oficial já gravado na autorização (url_provedor) ----
    var danfeUrl = ''
    var focusStatus = ''
    var refsNfe = numProv.split(';')
    var refNota = ''
    for (var r = 0; r < refsNfe.length; r++) {
      var refCand = String(refsNfe[r] || '').trim()
      if (refCand && refCand.indexOf('_PRD_') >= 0) {
        refNota = refCand
        break
      }
    }
    if (!refNota) refNota = numProv
    var urlProv = String(inv.getString('url_provedor') || '').trim()
    if (urlProv.indexOf('http') === 0) {
      danfeUrl = urlProv // PDF DANFE oficial já retornado pela Focus na autorização/consulta
    } else {
      // fallback: endpoint de PDF direto da Focus NFe (mesma ref, mesma autoridade)
      danfeUrl = baseUrl + '/v2/nfe/' + encodeURIComponent(refNota) + '/danfe.pdf'
    }

    // ---- montar e-mail ----
    var nomeCliente = cliente ? String(cliente.getString('nome_razao') || '').trim() : ''
    var numNota = numOficial || ''
    var valorNota = 0
    try {
      valorNota = inv.getFloat('valor') || 0
    } catch (_) {}
    var subj =
      'NF-e ' +
      (numNota ? 'nº ' + numNota + ' ' : '') +
      'autorizada — RD ENGENHARIA E SEGURANCA LTDA'
    var html =
      '<p>Olá' +
      (nomeCliente ? ', <strong>' + nomeCliente + '</strong>' : '') +
      ',</p>' +
      '<p>A Nota Fiscal Eletrônica (NF-e) de produtos' +
      (numNota ? ' nº <strong>' + numNota + '</strong>' : '') +
      (valorNota > 0 ? ' — R$ ' + valorNota.toFixed(2).replace('.', ',') : '') +
      ' foi <strong>autorizada</strong> pela SEFAZ.</p>' +
      '<p>O DANFE (PDF) da nota está disponível neste link:<br/>' +
      '<a href="' +
      danfeUrl +
      '">Baixar DANFE da NF-e (PDF)</a></p>' +
      '<p style="color:#64748b;font-size:12px;">E-mail automático do sistema RD Gestão. Em caso de dúvidas, responda esta mensagem.</p>'

    // SMTP próprio do sistema (Configurações > E-mail), mesmo padrão do reenvio manual validado
    var smtpRec = null
    try {
      var smtpList = $app.findRecordsByFilter('email_settings', 'singleton_key = "only"', '', 1, 0)
      if (smtpList && smtpList.length > 0) smtpRec = smtpList[0]
    } catch (_) {}
    if (!smtpRec || !smtpRec.getBool('active')) {
      console.warn(
        '[ENVIO_AUTO_NFE] SMTP desativado ou não configurado (Configurações > E-mail) — envio automático não realizado para NF-e ' +
          (numOficial || refNota),
      )
      return // sem registrar marcador: quando o SMTP for ativado a próxima gravação envia
    }
    var smtpHost = String(smtpRec.getString('host') || '').trim()
    var smtpPort = smtpRec.getInt('port') || 587
    var smtpUser = String(smtpRec.getString('username') || '').trim()
    var smtpPass = String(smtpRec.getString('password') || '').trim()
    var smtpSec = String(smtpRec.getString('security') || 'TLS').toUpperCase()
    var senderEmail = String(smtpRec.getString('sender_email') || smtpUser).trim()
    var senderName = String(smtpRec.getString('sender_name') || 'RD ENGENHARIA E SEGURANÇA').trim()
    if (!smtpHost || !smtpUser || !smtpPass) {
      console.warn(
        '[ENVIO_AUTO_NFE] Configurações de SMTP incompletas — envio automático não realizado para NF-e ' +
          (numOficial || refNota),
      )
      return
    }

    // ---- RESERVA ANTES DE ENVIAR: grava a reserva AGORA, imediatamente antes do
    // disparo — qualquer outro processo simultâneo que chegar aqui re-lê o banco,
    // vê a reserva e aborta (auditoria "envio duplicado evitado"). ----
    var reserva = reservarEnvioNfe(inv)
    if (!reserva.ok) {
      try {
        registrarEnvioDuplicadoEvitado(inv, refNota, numNota)
      } catch (_) {}
      return
    }

    var resultadoEnvio = 'falha'
    var detalheEnvio = ''
    try {
      var originalSettings = $app.settings().clone()
      var settings = $app.settings()
      settings.smtp.enabled = true
      settings.smtp.host = smtpHost
      settings.smtp.port = smtpPort
      settings.smtp.username = smtpUser
      settings.smtp.password = smtpPass
      settings.smtp.authMethod = 'PLAIN'
      settings.smtp.tls = smtpSec === 'SSL' || smtpPort === 465
      if (senderEmail) settings.meta.senderAddress = senderEmail
      if (senderName) settings.meta.senderName = senderName

      var message = new MailerMessage({
        from: { address: senderEmail || smtpUser, name: senderName },
        to: [{ address: emailsList[0] }],
        cc:
          emailsList.length > 1
            ? emailsList.slice(1).map(function (em) {
                return { address: em }
              })
            : [],
        subject: subj,
        html: html,
      })
      $app.newMailClient().send(message)
      $app.settings().merge(originalSettings)
      resultadoEnvio = 'enviado'
      detalheEnvio = 'para ' + emailsList.join(', ')
      console.log(
        '[ENVIO_AUTO_NFE] OK — NF-e ' +
          (numNota || refNota) +
          ' enviada automaticamente ao cliente: ' +
          emailsList.join(', ') +
          ' (DANFE: ' +
          danfeUrl +
          ')',
      )
    } catch (errMail) {
      try {
        $app.settings().merge(originalSettings)
      } catch (_) {}
      resultadoEnvio = 'falha'
      detalheEnvio = String(errMail)
      console.error(
        '[ENVIO_AUTO_NFE] FALHA no envio da NF-e ' +
          (numNota || refNota) +
          ' para ' +
          emailsList.join(', ') +
          ': ' +
          errMail,
      )
      // reserva LIBERADA: a próxima atualização da nota tenta de novo
      try {
        liberarReservaEnvio(inv)
      } catch (errLib) {
        console.error('[ENVIO_AUTO_NFE] falha ao liberar reserva: ' + errLib)
      }
    }

    // ---- registrar resultado no historico_status (idempotência futura) ----
    // lê o estado FRESCO do banco: a reserva (e a liberação, se houve falha)
    // alteraram o historico_status DEPOIS da leitura inicial — usar histRaw
    // antigo aqui apagaria a entrada de reserva do histórico
    try {
      var hist = []
      try {
        var invFrescoHist = $app.findRecordById('invoices', inv.id)
        hist = JSON.parse(String(invFrescoHist.getString('historico_status') || '') || '[]')
      } catch (_) {}
      if (!Array.isArray(hist)) hist = []
      hist.unshift({
        data: new Date().toISOString(),
        usuario_nome: 'Sistema Fiscal (Envio Automático NF-e)',
        status_anterior: statusGeral,
        novo_status: statusGeral,
        motivo:
          '[ENVIO_AUTO_NFE] Envio automático do DANFE ao cliente: ' +
          resultadoEnvio +
          (detalheEnvio ? ' — ' + detalheEnvio : '') +
          ' — DANFE: ' +
          danfeUrl +
          (focusStatus ? ' (status Focus na consulta: ' + focusStatus + ')' : ''),
        tipo_evento: resultadoEnvio === 'enviado' ? 'aviso' : 'erro',
      })
      inv.set('historico_status', JSON.stringify(hist.slice(0, 30)))
      $app.save(inv)
    } catch (errHist) {
      console.error('[ENVIO_AUTO_NFE] Falha ao registrar histórico: ' + errHist)
    }
  } catch (errGeral) {
    console.error('[ENVIO_AUTO_NFE] erro no gatilho de envio automático: ' + errGeral)
  } finally {
    e.next()
  }
}, 'invoices')
