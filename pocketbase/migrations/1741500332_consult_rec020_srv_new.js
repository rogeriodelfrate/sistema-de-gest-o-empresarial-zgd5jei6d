// pocketbase/migrations/1741500332_consult_rec020_srv_new.js
// Consulta status da nova ref REC020_SRV_retmw9xaww8 na Focus NFe e atualiza fatura

migrate(
  (app) => {
    function encodeBase64(str) {
      if (typeof btoa === 'function') return btoa(str)
      if (typeof Buffer !== 'undefined') return Buffer.from(str).toString('base64')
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

    const fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    const token = (fs.getString('token_producao_focus') || '').trim()
    const baseUrl = 'https://api.focusnfe.com.br'
    const authHeader = 'Basic ' + encodeBase64(token + ':')

    const inv = app.findFirstRecordByData('invoices', 'id', '5x7qbrgdw69oatm')
    const ref = inv.getString('numero_provedor')

    const res = $http.send({
      url: baseUrl + '/v2/nfsen/' + encodeURIComponent(ref) + '?completa=1',
      method: 'GET',
      headers: {
        Authorization: authHeader,
        Accept: 'application/json',
      },
      timeout: 15,
    })

    console.log('[1741500332] Status Focus para', ref, res.statusCode, res.raw)

    let data = {}
    try {
      data = JSON.parse(res.raw)
    } catch (_) {}

    const statusFocus = data?.status || ''
    const numOficial = data?.numero || data?.numero_nfse || data?.numero_dps || ''
    const caminhoDanfe = data?.caminho_danfe || data?.caminho_xml_nota_fiscal || ''

    if (statusFocus === 'autorizado' || statusFocus === 'emitido' || statusFocus === 'aprovado') {
      inv.set('status', 'Emitida')
      inv.set('status_servico', 'Autorizada')
      if (numOficial) inv.set('numero_nfe_oficial', String(numOficial))
      if (caminhoDanfe) inv.set('url_provedor', caminhoDanfe)
    } else if (statusFocus === 'cancelado') {
      inv.set('status', 'Cancelada')
      inv.set('status_servico', 'Cancelada')
    } else if (statusFocus === 'erro_autorizacao' || statusFocus === 'rejeitado') {
      // O campo status só aceita: Rascunho, Emitida, Parcialmente Paga, Paga, Vencida, Cancelada
      // O campo status_servico aceita: Pendente, Autorizada, Pago, Vencido, Cancelado, Erro, NaoEmitida
      inv.set('status', 'Emitida')
      inv.set('status_servico', 'Erro')
    }

    let detalheErros = ''
    if (Array.isArray(data?.erros) && data.erros.length > 0) {
      detalheErros = data.erros
        .map((e) =>
          typeof e === 'string'
            ? e
            : (e.codigo ? `[${e.codigo}] ` : '') + (e.mensagem || e.message || JSON.stringify(e)),
        )
        .join(' | ')
    } else if (data?.erros) {
      detalheErros = typeof data.erros === 'string' ? data.erros : JSON.stringify(data.erros)
    }
    const msgSefaz = data?.mensagem_sefaz || data?.mensagem || ''

    let hist = []
    try {
      hist = JSON.parse(inv.getString('historico_status') || '[]')
    } catch (_) {}
    hist.unshift({
      data: new Date().toISOString(),
      usuario: 'sistema',
      usuario_nome: 'Consulta Focus NFe',
      status_anterior: inv.getString('status_servico') || 'Pendente',
      novo_status: inv.getString('status_servico') || 'Pendente',
      motivo: `Consulta Focus /v2/nfsen/${ref} (HTTP ${res.statusCode}): status "${statusFocus}", número "${numOficial}". ${detalheErros ? 'Erros: ' + detalheErros + '. ' : ''}${msgSefaz ? 'Msg: ' + msgSefaz + '. ' : ''}${caminhoDanfe ? 'DANFE disponível: ' + caminhoDanfe : ''}`,
      raw_focus: data,
    })
    inv.set('historico_status', JSON.stringify(hist.slice(0, 30)))
    app.save(inv)

    // Espelha o resumo do erro também em financeiro_status_detalhe para auditoria legível
    const resumoErro = `Focus /v2/nfsen/${ref} [${statusFocus}]: ${detalheErros || msgSefaz || 'sem detalhes'}`
    inv.set('financeiro_status_detalhe', resumoErro.slice(0, 250))
    app.save(inv)

    const cs = app.findFirstRecordByData('company_settings', 'singleton_key', 'only')
    cs.set('razao_social', cs.getString('razao_social'))
    app.save(cs)
  },
  (app) => {},
)
