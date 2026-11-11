migrate(
  (app) => {
    // 1741500510: Cancelar NFS-e Nacional ref REC0039_SRV_mwc3rhex (NF-e/DPS 1618, chave 3550308...385641)
    // no Focus NFe PRODUÇÃO e, só após aceite do provedor, apagar o registro REC-0039 (id v3br6zyeb4zo18y)
    // para liberar a reemissão do contrato CON-011 (Medcof Curitiba — monitoramento 11.02 com retenção ISS).
    // Autorização explícita do usuário: "cancele a nota emitida errado e apague a REC relativa a ela
    // pra poder fazer o processo de novo". Padrão da migration 1741500205 (precedente REC-0020).
    // REGRA: se o cancelamento no provedor FALHAR, NÃO apagar nada — apenas registrar e sair.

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
      const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
      let output = ''
      let chr1, chr2, chr3, enc1, enc2, enc3, enc4
      const input = String(str)
      let i = 0
      while (i < input.length) {
        chr1 = input.charCodeAt(i++)
        chr2 = input.charCodeAt(i++)
        chr3 = input.charCodeAt(i++)
        enc1 = chr1 >> 2
        enc2 = ((chr1 & 3) << 4) | (chr2 >> 4)
        enc3 = ((chr2 & 15) << 2) | (chr3 >> 6)
        enc4 = isNaN(chr2) || isNaN(chr3) ? 64 : chr3 & 63
        if (enc4 === 64) {
          output += '=='.slice(output.length % 4)
        }
        output +=
          chars.charAt(enc1) +
          chars.charAt(enc2) +
          chars.charAt(enc3) +
          (enc4 === 64 ? '' : chars.charAt(enc4))
        while (output.length % 4 !== 0) output += '='
        break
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

    let rec = null
    try {
      rec = app.findRecordById('invoices', 'v3br6zyeb4zo18y')
    } catch (_) {}
    if (!rec) {
      try {
        rec = app.findFirstRecordByData('invoices', 'numero', 'REC-0039')
      } catch (_) {}
    }
    if (!rec) {
      console.warn(
        '[1741500510] REC-0039 (v3br6zyeb4zo18y) não encontrada — nada a fazer (idempotente).',
      )
      return
    }

    const refFocus = rec.getString('numero_provedor') || 'REC0039_SRV_mwc3rhex'
    const justificativaCanc =
      'Nota emitida com retencao de ISSQN incorreta (sauiu como Nao Retido; regra correta LC 116 11.02 exige retencao - tomador PJ). Emissao sera refeita do zero.'

    console.log(
      '[1741500510] Cancelando NFS-e ref:',
      refFocus,
      'na Focus',
      isProducao ? 'PRODUÇÃO' : 'homologação',
      '...',
    )

    let cancelSuccess = false
    let statusProvedor = ''
    let provas = []

    // NFS-e Nacional na Focus: endpoint /v2/nfse/{ref} com DELETE (mesma raiz da emissão).
    // Fallback: se retornar "não encontrada" tenta /v2/nfe/{ref} (unificação legada).
    const endpoints = ['/v2/nfse/', '/v2/nfe/']
    for (let ep = 0; ep < endpoints.length && !cancelSuccess; ep++) {
      if (!token) break
      try {
        const resFocus = $http.send({
          url: baseUrl + endpoints[ep] + encodeURIComponent(refFocus),
          method: 'DELETE',
          body: JSON.stringify({ justificativa: justificativaCanc }),
          headers: {
            Authorization: authHeader,
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'User-Agent': 'RD-Gestao-ERP/1.0 (Cancelamento NFS-e CON-011 retencao ISS)',
          },
          timeout: 30,
        })

        let parsed = null
        try {
          parsed = JSON.parse(resFocus.raw)
        } catch (_) {
          parsed = resFocus.json || {}
        }
        const rawStr = String(resFocus.raw)
        provas.push('HTTP ' + resFocus.statusCode + ' ' + endpoints[ep] + ' => ' + rawStr)
        console.log('[1741500510] Retorno Focus', endpoints[ep], resFocus.statusCode, rawStr)

        if (resFocus.statusCode === 200 || resFocus.statusCode === 202) {
          cancelSuccess = true
          statusProvedor = (parsed && parsed.status) || 'cancelado'
        } else if (
          parsed &&
          (parsed.status === 'cancelado' ||
            (String(parsed.mensagem || '') + String(parsed.erro || ''))
              .toLowerCase()
              .includes('cancelad'))
        ) {
          // Já cancelada anteriormente no provedor — considerado sucesso
          cancelSuccess = true
          statusProvedor = (parsed && parsed.status) || 'cancelado'
        } else if (parsed && parsed.status === 'canc_dpsc_situacao_cancelada') {
          cancelSuccess = true
          statusProvedor = parsed.status
        }
      } catch (netErr) {
        console.error('[1741500510] Erro de rede ao cancelar em', endpoints[ep], ':', netErr)
        provas.push('ERRO ' + endpoints[ep] + ': ' + String(netErr))
      }
    }

    if (!token) {
      console.error('[1741500510] Sem token Focus configurado — ABORTANDO sem apagar REC-0039.')
      return
    }
    if (!cancelSuccess) {
      // REGRA DO USUÁRIO: provedor não confirmou → NÃO apagar o registro.
      console.error(
        '[1741500510] FALHA no cancelamento no provedor — REC-0039 MANTIDA intacta. Provas:',
        provas.join(' || '),
      )
      return
    }

    console.log(
      '[1741500510] Cancelamento ACEITO pelo provedor, status:',
      statusProvedor,
      '— apagando REC-0039 e dependentes.',
    )

    // Auditoria no contrato CON-011 (única escrita além da exclusão autorizada)
    let contrato = null
    try {
      const cid = rec.getString('contrato_id')
      if (cid) contrato = app.findRecordById('contracts', cid)
      if (!contrato) contrato = app.findFirstRecordByData('contracts', 'numero', 'CON-011')
    } catch (_) {}
    if (contrato) {
      const notaAgora = new Date().toISOString()
      const notaTxt =
        '\n[' +
        notaAgora +
        '] NFS-e ref ' +
        refFocus +
        ' (DPS 1618, R$ 310,00) CANCELADA na Focus NFe (' +
        (isProducao ? 'produção' : 'homologação') +
        ', status: ' +
        statusProvedor +
        ') por retenção de ISSQN incorreta; fatura REC-0039 excluída para nova emissão do zero com retenção (LC 116 11.02).'
      try {
        contrato.set('descricao', (contrato.getString('descricao') || '') + notaTxt)
        app.save(contrato)
      } catch (eHist) {
        console.error('[1741500510] Falha ao registrar auditoria no contrato:', eHist)
      }
    }

    // Dependentes diretos: itens da fatura
    try {
      const items = app.findRecordsByFilter(
        'invoice_items',
        'fatura = "' + rec.id + '"',
        'created',
        100,
        0,
      )
      for (let i = 0; i < items.length; i++) app.delete(items[i])
      if (items.length) console.log('[1741500510] Itens da REC-0039 apagados:', items.length)
    } catch (eIt) {
      console.error('[1741500510] Falha ao apagar itens da REC-0039:', eIt)
      return
    }

    // Exclusão autorizada explicitamente pelo usuário — SOMENTE este registro
    app.delete(rec)
    console.log(
      '[1741500510] REC-0039 (v3br6zyeb4zo18y) APAGADA. Provas do cancelamento:',
      provas.join(' || '),
    )
  },
  () => {},
)
