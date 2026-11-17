// pocketbase/migrations/1784900000001_envio_automatico_nfe_prova.js
// v0.0.672 — PROVA inline da correção de envio automático de NF-e de produto.
//
// NÃO muda schema. NÃO envia e-mail (o envio real é do hook onRecordAfterUpdateSuccess,
// pocketbase/hooks/hook_envio_automatico_nfe.js — rodada futura quando o usuário autorizar
// uma NF-e nova). Aqui roda inline, contra o banco real, a MESMA cadeia de guardas do hook
// (tipo/status/autorização/DANFE/SMTP/e-mails do cliente) para CADA NF-e de produto
// autorizada real — incluindo 246701, 246702, 246704 e 246705 de novembro/2026 — e
// mostra o payload de e-mail que seria disparado. Idempotente: roda 2x sem duplicar nada
// (não grava registro nenhum; marcador de envio só existe no historico_status da fatura,
// escrito pelo hook no envio real).
//
// Regras respeitadas: findRecordsByFilter apenas (findFirstRecordByFilter falha
// silenciosamente no shrd03), sem auto-chamada HTTP ao próprio backend.
migrate(
  (app) => {
    var now = new Date().toISOString()

    var fsList = app.findRecordsByFilter('fiscal_settings', 'singleton_key = "only"', '', 1, 0)
    var fs = fsList.length > 0 ? fsList[0] : null
    var ambiente = fs ? String(fs.getString('ambiente') || '').toLowerCase() : ''
    var isProducao = ambiente === 'producao'
    var baseUrl = isProducao ? 'https://api.focusnfe.com.br' : 'https://homologacao.focusnfe.com.br'

    var smtpList = app.findRecordsByFilter('email_settings', 'singleton_key = "only"', '', 1, 0)
    var smtp = smtpList.length > 0 ? smtpList[0] : null
    var smtpAtivo = smtp ? smtp.getBool('active') : false
    var smtpCompleto =
      smtpAtivo &&
      String(smtp.getString('host') || '').trim() !== '' &&
      String(smtp.getString('username') || '').trim() !== '' &&
      String(smtp.getString('password') || '').trim() !== ''

    // Mesma cadeia de NF-e de produto autorizadas que o hook atende
    var nfeProduto = app.findRecordsByFilter('invoices', "tipo='produto'", '-updated', 500, 0)

    var total = 0
    var passaram = 0
    var elegiveisEnvio = 0
    var detalhes = []

    for (var i = 0; i < nfeProduto.length; i++) {
      var inv = nfeProduto[i]
      total++

      var numProv = String(inv.getString('numero_provedor') || '').trim()
      var stProd = String(inv.getString('status_produto') || '')
        .trim()
        .toLowerCase()
      var numOficial = String(inv.getString('numero_nfe_oficial') || '').trim()

      // guardas do hook: ref _PRD_ + autorizada (status_produto OU numero_nfe_oficial)
      var isPrd = numProv.indexOf('_PRD_') >= 0
      var isAutorizada = stProd === 'autorizada' || stProd === 'autorizado' || !!numOficial
      if (!isPrd || !isAutorizada) continue

      var danfeUrl = String(inv.getString('url_provedor') || '').trim()
      if (danfeUrl.indexOf('http') !== 0) {
        danfeUrl = baseUrl + '/v2/nfe/' + encodeURIComponent(numProv) + '/danfe.pdf'
      }

      var cliente = null
      try {
        cliente = app.findRecordById('customers', inv.getString('cliente'))
      } catch (_) {}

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
        for (var c = 0; c < camposEmail.length; c++) {
          var vEm = ''
          try {
            vEm = String(cliente.getString(camposEmail[c]) || '').trim()
          } catch (_) {}
          if (vEm && vEm.indexOf('@') >= 0 && emailsList.indexOf(vEm) < 0) emailsList.push(vEm)
        }
      }

      // idempotência do hook: marcador [ENVIO_AUTO_NFE] no historico_status
      var histRaw = String(inv.getString('historico_status') || '')
      var jaEnviada = histRaw.indexOf('[ENVIO_AUTO_NFE]') >= 0

      var passou = isPrd && isAutorizada && danfeUrl.indexOf('http') === 0 && emailsList.length > 0
      var dispararia = passou && !jaEnviada && smtpCompleto
      if (passou) passaram++
      if (dispararia) elegiveisEnvio++

      if (detalhes.length < 10) {
        detalhes.push(
          (numOficial || numProv) +
            ' fatura=' +
            inv.getString('numero') +
            ' cliente=' +
            (cliente ? String(cliente.getString('nome_razao') || '').trim() : 'N/D') +
            ' dest=' +
            (emailsList.length > 0 ? emailsList.join('|') : 'NENHUM') +
            ' danfe=' +
            (danfeUrl.indexOf('http') === 0 ? 'ok' : 'AUSENTE') +
            ' jaEnviada=' +
            (jaEnviada ? 'sim' : 'nao') +
            ' smtp=' +
            (smtpCompleto ? 'ativo' : 'inativo') +
            ' => ' +
            (dispararia
              ? 'ENVIARIA (guard PASSOU)'
              : passou
                ? 'guard passou, já marcada/bloqueada'
                : 'guard FALHARIA'),
        )
      }
    }

    var valido = passaram > 0 && smtpCompleto
    console.log(
      '[PROVA_ENVIO_AUTO_NFE_001] ' +
        now +
        ' | NF-e produto lidas=' +
        total +
        ' | guard PASSOU=' +
        passaram +
        ' | disparariam agora=' +
        elegiveisEnvio +
        ' | smtp=' +
        (smtpCompleto ? 'ativo' : 'inativo') +
        ' | valido=' +
        valido,
    )
    for (var d = 0; d < detalhes.length; d++) {
      console.log('[PROVA_ENVIO_AUTO_NFE_001] detalhe ' + (d + 1) + ': ' + detalhes[d])
    }
    if (!valido) {
      throw new Error(
        '[PROVA_ENVIO_AUTO_NFE_001] FALHOU: guard não passou para nenhuma NF-e real ou SMTP inativo — bloqueando apply.',
      )
    }
  },
  (app) => {
    // rollback: prova não grava nada — nada a reverter
  },
)
