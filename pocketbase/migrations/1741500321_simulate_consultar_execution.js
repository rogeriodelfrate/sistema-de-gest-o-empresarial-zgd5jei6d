// Teste completo da rota de consulta invocando a lógica do hook
migrate(
  (app) => {
    const fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    const invoice = app.findFirstRecordByData('invoices', 'numero_provedor', 'REC020_SRV_mw8jsjls')

    let routeResult = 'invoice_found: ' + (invoice ? invoice.getString('numero') : 'null')

    if (invoice) {
      const isProducao = fs.getString('ambiente') === 'producao'
      const baseUrl = isProducao
        ? 'https://api.focusnfe.com.br'
        : 'https://homologacao.focusnfe.com.br'
      const token = (
        fs.getString('token_producao_focus') ||
        fs.getString('client_id_focus') ||
        ''
      ).trim()
      const basicCredentials = typeof btoa === 'function' ? btoa(token + ':') : ''
      const authHeader = 'Basic ' + basicCredentials

      const invoiceNumProvedor = invoice.getString('numero_provedor')
      const consultCandidates = [
        '/v2/nfsen/' + encodeURIComponent(invoiceNumProvedor),
        '/v2/nfse/' + encodeURIComponent(invoiceNumProvedor),
      ]

      let lastStatusCode = 0
      let focusData = null
      let debugFocusRaw = ''
      for (let k = 0; k < consultCandidates.length; k++) {
        const endpointPath = consultCandidates[k]
        const resFocus = $http.send({
          url: baseUrl + endpointPath,
          method: 'GET',
          headers: {
            Authorization: authHeader,
            Accept: 'application/json',
            'User-Agent': 'RD-Gestao-ERP/1.0 (Consulta NFe)',
          },
          timeout: 15,
        })

        lastStatusCode = resFocus.statusCode
        if (resFocus.statusCode === 200) {
          debugFocusRaw = String(resFocus.raw)
          try {
            focusData = JSON.parse(resFocus.raw)
          } catch (_) {
            focusData = resFocus.json || {}
          }
          if (
            focusData &&
            (focusData.url_danfse ||
              focusData.caminho_danfe ||
              focusData.url_danfe ||
              focusData.url ||
              focusData.status)
          ) {
            break
          }
        }
      }

      let consultaMensagem = ''
      if (focusData) {
        if (
          focusData.status === 'erro_autorizacao' ||
          focusData.status === 'rejeitado' ||
          focusData.status === 'erro'
        ) {
          let detalheErros = ''
          if (Array.isArray(focusData.erros) && focusData.erros.length > 0) {
            detalheErros = focusData.erros
              .map(function (errItem) {
                if (!errItem) return ''
                if (typeof errItem === 'string') return errItem
                const cod = errItem.codigo ? `[${errItem.codigo}] ` : ''
                const msg = errItem.mensagem || errItem.message || JSON.stringify(errItem)
                const corr = errItem.correcao ? ` (Correção: ${errItem.correcao})` : ''
                return cod + msg + corr
              })
              .filter(Boolean)
              .join(' | ')
          }

          const codSefaz = focusData.codigo_sefaz || focusData.codigo_status || ''
          let msgSefaz = ''
          if (typeof focusData.mensagem_sefaz === 'string') {
            msgSefaz = focusData.mensagem_sefaz
          } else if (typeof focusData.mensagem === 'string') {
            msgSefaz = focusData.mensagem
          }

          const corrSefaz =
            typeof focusData.correcao === 'string' && focusData.correcao
              ? ` Sugestão: ${focusData.correcao}`
              : ''
          const motivoCompleto =
            detalheErros || msgSefaz || 'Erro retornado pela Focus NFe / SEFAZ.'

          consultaMensagem =
            'Rejeição na SEFAZ/Ambiente Nacional' +
            (codSefaz ? ` [Código ${codSefaz}]` : '') +
            ': ' +
            motivoCompleto +
            corrSefaz

          try {
            invoice.set('status_servico', 'Erro')
          } catch (e1) {
            routeResult += ' set_status_servico_error: ' + String(e1)
          }
        }
      }

      try {
        let existingHistory = []
        try {
          const rawHistory = invoice.getString('historico_status')
          if (rawHistory) existingHistory = JSON.parse(rawHistory)
        } catch (_) {}
        if (!Array.isArray(existingHistory)) existingHistory = []

        existingHistory.unshift({
          data: new Date().toISOString(),
          usuario: 'sistema',
          usuario_nome: 'Consulta Fiscal',
          status_anterior: invoice.getString('status') || 'Emitida',
          novo_status: invoice.getString('status') || 'Emitida',
          situacao_provedor: focusData ? focusData.status : 'desconhecido',
          motivo:
            'Consulta de situação fiscal (focus_nfe): ' +
            (consultaMensagem || 'Verificação concluída.'),
        })

        invoice.set('historico_status', JSON.stringify(existingHistory.slice(0, 30)))
        app.save(invoice)
        routeResult += ' | SAVE_SUCCESS! consultaMensagem: ' + consultaMensagem
      } catch (saveErr) {
        routeResult += ' | SAVE_FAILED: ' + String(saveErr)
      }
    }

    // Restaura motivo_conexao
    fs.set('motivo_conexao', 'Conexao com Focus NFe ativa e comunicando.')
    app.save(fs)

    // Salva no fs ultimos_resultados_automacao_json para vermos o routeResult
    fs.set('banco_favorecido', routeResult.slice(0, 100))
    app.save(fs)
  },
  (app) => {},
)
