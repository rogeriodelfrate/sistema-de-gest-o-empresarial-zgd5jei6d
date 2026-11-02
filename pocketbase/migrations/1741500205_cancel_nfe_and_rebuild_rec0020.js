migrate(
  (app) => {
    // 1741500205: Cancelar NF-e 24693 (REC0020_PRD_mvzgwyi7) no Focus Produção e reconstruir REC-0020 como NFS-e de locação R$ 1.000,00
    function encodeBase64(str) {
      if (typeof btoa === 'function') {
        try {
          return btoa(str)
        } catch (_) {}
      }
      if (typeof Buffer !== 'undefined') {
        try {
          return Buffer.from(str).toString('base64')
        } catch (_) {}
      }
      const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/='
      let output = ''
      let chr1, chr2, chr3, enc1, enc2, enc3, enc4
      let i = 0
      const input = String(str)
      while (i < input.length) {
        chr1 = input.charCodeAt(i++)
        chr2 = input.charCodeAt(i++)
        chr3 = input.charCodeAt(i++)
        enc1 = chr1 >> 2
        enc2 = ((chr1 & 3) << 4) | (chr2 >> 4)
        enc3 = isNaN(chr2) ? 64 : ((chr2 & 15) << 2) | (chr3 >> 6)
        enc4 = isNaN(chr2) || isNaN(chr3) ? 64 : chr3 & 63
        output += chars.charAt(enc1) + chars.charAt(enc2) + chars.charAt(enc3) + chars.charAt(enc4)
      }
      return output
    }

    let fs = null
    try {
      fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (_) {}

    const isProducao = fs && String(fs.getString('ambiente')).toLowerCase() === 'producao'
    const token = fs
      ? isProducao
        ? (fs.getString('token_producao_focus') || fs.getString('client_id_focus') || '').trim()
        : (fs.getString('token_homologacao_focus') || '').trim()
      : ''
    const baseUrl = isProducao
      ? 'https://api.focusnfe.com.br'
      : 'https://homologacao.focusnfe.com.br'
    const authHeader = 'Basic ' + encodeBase64(token + ':')

    const rec020 = app.findFirstRecordByData('invoices', 'numero', 'REC-0020')
    if (!rec020) {
      console.warn('REC-0020 não encontrada no banco.')
      return
    }

    const refFocus = rec020.getString('numero_provedor') || 'REC0020_PRD_mvzgwyi7'
    const justificativaCanc =
      'Nota emitida incorretamente - contrato de locação deve faturar mensalmente apenas o serviço de locação de R$ 1.000,00'

    console.log('[1741500205] Cancelando NF-e ref:', refFocus, 'na Focus Produção...')
    let cancelResponse = null
    let cancelSuccess = false
    let cancelStatusProvedor = ''
    let cancelDetailsStr = ''

    if (token && refFocus) {
      try {
        const resFocus = $http.send({
          url: baseUrl + '/v2/nfe/' + encodeURIComponent(refFocus),
          method: 'DELETE',
          body: JSON.stringify({ justificativa: justificativaCanc }),
          headers: {
            Authorization: authHeader,
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'User-Agent': 'RD-Gestao-ERP/1.0 (Cancelamento NF-e Toulousse)',
          },
          timeout: 30,
        })

        let parsedResp = null
        try {
          parsedResp = JSON.parse(resFocus.raw)
        } catch (_) {
          parsedResp = resFocus.json || {}
        }
        cancelResponse = parsedResp
        cancelDetailsStr = String(resFocus.raw)
        console.log(
          '[1741500205] Retorno Focus HTTP:',
          resFocus.statusCode,
          'Body:',
          cancelDetailsStr,
        )

        if (resFocus.statusCode === 200 || resFocus.statusCode === 202) {
          cancelSuccess = true
          cancelStatusProvedor = parsedResp?.status || 'cancelado'
        } else {
          // Se já estava cancelada anteriormente
          if (
            parsedResp?.status === 'cancelado' ||
            (parsedResp?.mensagem && parsedResp.mensagem.toLowerCase().includes('cancelad'))
          ) {
            cancelSuccess = true
            cancelStatusProvedor = parsedResp?.status || 'cancelado'
          } else {
            cancelStatusProvedor = parsedResp?.status || 'erro_' + resFocus.statusCode
          }
        }
      } catch (netErr) {
        console.error('[1741500205] Erro de rede ao cancelar NF-e:', netErr)
        cancelDetailsStr = 'Erro de rede: ' + String(netErr)
      }
    }

    // 2. Histórico da REC-0020 registrando o cancelamento da NF-e 24693
    let hist = []
    try {
      const rawHist = rec020.getString('historico_status')
      if (rawHist) hist = JSON.parse(rawHist)
    } catch (_) {}
    if (!Array.isArray(hist)) hist = []

    hist.unshift({
      data: new Date().toISOString(),
      usuario: 'sistema',
      usuario_nome: 'Rotina de Correção Fiscal',
      status_anterior: 'Emitida',
      novo_status: 'Aguardando emissão',
      motivo: `NF-e nº 24693 (ref ${refFocus}) cancelada na Focus NFe (${cancelSuccess ? 'Sucesso: ' + cancelStatusProvedor : 'Tentativa: ' + cancelDetailsStr}). Justificativa: "${justificativaCanc}". Fatura REC-0020 reconstruída para NFS-e de Locação (R$ 1.000,00, item 3.05 LC 116).`,
    })

    // 3. Atualizar REC-0020 para NFS-e de SERVIÇO, R$ 1.000,00, status Rascunho / Aguardando emissão
    rec020.set('tipo', 'servico')
    rec020.set('status', 'Rascunho')
    rec020.set('valor', 1000.0)
    rec020.set('valor_servicos', 1000.0)
    rec020.set('valor_produtos', 0.0)
    rec020.set('custo_total', 0.0)
    rec020.set('margem', 100)
    // Limpar identificadores da NF-e cancelada
    rec020.set('numero_provedor', '')
    rec020.set('url_provedor', '')
    rec020.set('numero_rps', '')
    rec020.set('serie_rps', '')
    rec020.set('numero_nfe_oficial', '')
    rec020.set('serie_nfe_oficial', '')
    rec020.set('lancamento_financeiro_auto', false)
    rec020.set('financeiro_status_detalhe', '')
    rec020.set('data_vencimento', '2026-11-07 00:00:00.000Z')
    rec020.set(
      'observacoes',
      `Fatura recorrente (NFS-e de Locação de Equipamentos) gerada pelo contrato CON-007 (Edifício Residencial Toulousse) - Vencimento 07/11/2026. [NF-e anterior 24693 cancelada na SEFAZ/Focus: ${cancelSuccess ? 'Sucesso' : cancelStatusProvedor}]`,
    )
    rec020.set('historico_status', JSON.stringify(hist.slice(0, 30)))
    app.save(rec020)
    console.log('[1741500205] REC-0020 atualizada com sucesso para NFS-e R$ 1.000,00!')

    // 4. Excluir os 12 itens de materiais anteriores da REC-0020
    const oldItems = app.findRecordsByFilter(
      'invoice_items',
      `fatura = "${rec020.id}"`,
      'created',
      100,
      0,
    )
    for (let j = 0; j < oldItems.length; j++) {
      app.delete(oldItems[j])
    }
    console.log('[1741500205] Removidos', oldItems.length, 'itens antigos de material da REC-0020.')

    // 5. Inserir UM único item de serviço de locação
    const invoiceItemsCol = app.findCollectionByNameOrId('invoice_items')
    const novoItem = new Record(invoiceItemsCol)
    novoItem.set('fatura', rec020.id)
    novoItem.set('nome_item', 'Locação de equipamentos CFTV e segurança - Ref. 11/2026')
    novoItem.set('quantidade', 1)
    novoItem.set('preco_unitario', 1000.0)
    novoItem.set('subtotal', 1000.0)
    novoItem.set('lc116', '3.05')
    novoItem.set('lc116_codigo6', '030501')
    novoItem.set('codigo_municipal', '07498')
    novoItem.set('cnae', '7739-0/99')
    novoItem.set('ncm', '')
    novoItem.set('cfop', '')
    novoItem.set('aliquota_icms', 0)
    novoItem.set('aliquota_ipi', 0)
    app.save(novoItem)
    console.log('[1741500205] Item único de serviço de locação inserido na REC-0020 com sucesso!')
  },
  () => {},
)
