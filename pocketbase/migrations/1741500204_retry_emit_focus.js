migrate(
  (app) => {
    // 1741500204: Testar envio de REC-0021 e REC-0020 com encodeBase64 puro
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

    const sanitizeCleanDigits = function (str) {
      if (!str) return ''
      return String(str).replace(/\D/g, '')
    }

    const getIsoDateTimeSp = function () {
      const now = new Date()
      const offset = -3 * 60
      const local = new Date(now.getTime() + (offset + now.getTimezoneOffset()) * 60000)
      return local.toISOString().replace(/\.\d{3}Z$/, '-03:00')
    }

    let fs = null
    try {
      fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (_) {}

    if (!fs || !fs.getBool('conectado')) return

    const isProducao = String(fs.getString('ambiente')).toLowerCase() === 'producao'
    const token = isProducao
      ? (fs.getString('token_producao_focus') || fs.getString('client_id_focus') || '').trim()
      : (fs.getString('token_homologacao_focus') || '').trim()
    const baseUrl = isProducao
      ? 'https://api.focusnfe.com.br'
      : 'https://homologacao.focusnfe.com.br'
    const authHeader = 'Basic ' + encodeBase64(token + ':')

    const cnpjEmitente = sanitizeCleanDigits(fs.getString('empresa_cnpj') || '34324237000140')
    const imEmitente = (fs.getString('empresa_im') || '554433').trim()

    // 1. REC-0021 (NFS-e de Software Condfy - Marisa Leticia)
    const rec021 = app.findFirstRecordByData('invoices', 'numero', 'REC-0021')
    if (rec021 && rec021.getString('status') === 'Rascunho') {
      const clienteMarisa = app.findRecordById('customers', rec021.getString('cliente'))
      const items021 = app.findRecordsByFilter(
        'invoice_items',
        `fatura = "${rec021.id}"`,
        'created',
        10,
        0,
      )

      const emailList = []
      const emailFields = [
        'nota_email',
        'nota_email_2',
        'nota_email_3',
        'nota_email_4',
        'nota_email_5',
        'email',
      ]
      for (let ef = 0; ef < emailFields.length; ef++) {
        const emVal = (clienteMarisa.getString(emailFields[ef]) || '').trim()
        if (emVal && emVal.includes('@') && emailList.indexOf(emVal) === -1) {
          emailList.push(emVal)
        }
      }

      const docCliente = sanitizeCleanDigits(clienteMarisa.getString('documento'))
      const tomadorPayload = {
        razao_social: (
          clienteMarisa.getString('nome_razao') || 'CONDOMINIO MARISA LETICIA'
        ).substring(0, 115),
        email: emailList.join(','),
        telefone: sanitizeCleanDigits(clienteMarisa.getString('telefone')).substring(0, 11),
        endereco: {
          logradouro: (
            clienteMarisa.getString('logradouro') || 'Antônio de Souza Campos'
          ).substring(0, 125),
          numero: (clienteMarisa.getString('numero') || '228').substring(0, 10),
          complemento: (clienteMarisa.getString('complemento') || '').substring(0, 60),
          bairro: (clienteMarisa.getString('bairro') || 'Vila Matilde').substring(0, 60),
          codigo_municipio: (clienteMarisa.getString('codigo_municipio_ibge') || '3550308').trim(),
          uf: (clienteMarisa.getString('uf') || 'SP').substring(0, 2).toUpperCase(),
          cep: sanitizeCleanDigits(clienteMarisa.getString('cep')) || '03003010',
        },
      }
      if (docCliente.length === 14) {
        tomadorPayload.cnpj = docCliente
      } else if (docCliente.length === 11) {
        tomadorPayload.cpf = docCliente
      }

      const usedRpsNum = fs.getInt('proximo_numero_nfse') || 1614
      const usedRpsSerie = fs.getString('serie_nfse') || '1'
      const refNota = 'REC0021_SRV_' + Date.now().toString(36)

      const item0 = items021[0]
      const codMunItem = (item0 ? item0.getString('codigo_municipal') : '02798') || '02798'
      const codTribNacionalIss = '010501'
      const codMunTomador = tomadorPayload.endereco.codigo_municipio
      const discriminacao = 'Software Condfy - Gestao Condominial (Assinatura Recorrente)'

      const isoEmissao = getIsoDateTimeSp()
      const payloadNfse = {
        data_emissao: isoEmissao,
        data_competencia: isoEmissao.slice(0, 10),
        natureza_operacao: '1',
        codigo_opcao_simples_nacional: 3,
        optante_simples_nacional: true,
        regime_especial_tributacao: 0,
        incentivador_cultural: false,
        codigo_municipio_emissora: 3550308,
        cnpj_prestador: cnpjEmitente,
        inscricao_municipal_prestador: imEmitente,
        prestador: {
          cnpj: cnpjEmitente,
          inscricao_municipal: imEmitente,
          codigo_municipio: '3550308',
        },
        razao_social_tomador: tomadorPayload.razao_social,
        codigo_municipio_tomador: parseInt(codMunTomador, 10) || 3550308,
        cep_tomador: tomadorPayload.endereco.cep,
        logradouro_tomador: tomadorPayload.endereco.logradouro,
        numero_tomador: tomadorPayload.endereco.numero,
        complemento_tomador: tomadorPayload.endereco.complemento || '',
        bairro_tomador: tomadorPayload.endereco.bairro,
        telefone_tomador: tomadorPayload.telefone || '',
        email_tomador: tomadorPayload.email || '',
        tomador: tomadorPayload,
        codigo_municipio_prestacao: parseInt(codMunTomador, 10) || 3550308,
        codigo_tributacao_nacional_iss: codTribNacionalIss,
        codigo_tributacao_municipal_iss: codMunItem,
        descricao_servico: discriminacao.substring(0, 2000),
        valor_servico: rec021.getFloat('valor'),
        valor_servicos: rec021.getFloat('valor'),
        tributacao_iss: 1,
        tipo_retencao_iss: 1,
        iss_retido: false,
        item_lista_servico: codMunItem,
        codigo_tributario_municipio: codMunItem,
        servico: {
          valor_servicos: rec021.getFloat('valor'),
          iss_retido: false,
          item_lista_servico: codMunItem,
          codigo_tributario_municipio: codMunItem,
          codigo_tributacao_nacional_iss: codTribNacionalIss,
          discriminacao: discriminacao.substring(0, 2000),
          codigo_municipio: codMunTomador,
        },
        numero_rps: String(usedRpsNum),
        serie_rps: String(usedRpsSerie),
        numero_dps: String(usedRpsNum),
        serie_dps: String(usedRpsSerie),
      }
      if (docCliente.length === 14) {
        payloadNfse.cnpj_tomador = docCliente
      } else if (docCliente.length === 11) {
        payloadNfse.cpf_tomador = docCliente
      }

      console.log('Emitindo REC-0021 com endpoint /v2/nfsen...')
      let resNfse = $http.send({
        url: baseUrl + '/v2/nfsen?ref=' + encodeURIComponent(refNota),
        method: 'POST',
        body: JSON.stringify(payloadNfse),
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent': 'RD-Gestao-ERP/1.0 (FocusNFe NFS-e Nacional /v2/nfsen)',
        },
        timeout: 30,
      })

      if (resNfse.statusCode === 404) {
        resNfse = $http.send({
          url: baseUrl + '/v2/nfse?ref=' + encodeURIComponent(refNota),
          method: 'POST',
          body: JSON.stringify(payloadNfse),
          headers: {
            Authorization: authHeader,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          timeout: 30,
        })
      }

      let respData = null
      try {
        respData = JSON.parse(resNfse.raw)
      } catch (_) {
        respData = resNfse.json || {}
      }

      const isSuccess =
        resNfse.statusCode === 200 || resNfse.statusCode === 201 || resNfse.statusCode === 202
      if (isSuccess) {
        fs.set('ultimo_numero_nfse_autorizado', usedRpsNum)
        fs.set('proximo_numero_nfse', usedRpsNum + 1)
        app.save(fs)

        rec021.set('status', 'Emitida')
        rec021.set('provedor', 'focus_nfe')
        rec021.set('numero_provedor', refNota)
        rec021.set('numero_rps', String(usedRpsNum))
        rec021.set('serie_rps', String(usedRpsSerie))
        rec021.set('url_provedor', `/backend/v1/fiscal/nfe/${encodeURIComponent(refNota)}/danfe`)
        rec021.set('lancamento_financeiro_auto', true)

        let hist = []
        try {
          hist = JSON.parse(rec021.getString('historico_status'))
        } catch (_) {}
        if (!Array.isArray(hist)) hist = []
        hist.unshift({
          data: new Date().toISOString(),
          status_anterior: 'Rascunho',
          novo_status: 'Emitida',
          motivo: `NFS-e transmitida com sucesso ref "${refNota}" (RPS ${usedRpsNum}) via Focus Nacional /v2/nfsen.`,
        })
        rec021.set('historico_status', JSON.stringify(hist.slice(0, 20)))
        app.save(rec021)
        console.log('REC-0021 EMITIDA COM SUCESSO! Ref:', refNota)
      } else {
        const errMsg =
          respData?.mensagem ||
          respData?.erros?.join('; ') ||
          `HTTP ${resNfse.statusCode} - ${resNfse.raw}`
        console.warn('REC-0021 não autorizada:', errMsg)
        let hist = []
        try {
          hist = JSON.parse(rec021.getString('historico_status'))
        } catch (_) {}
        if (!Array.isArray(hist)) hist = []
        hist.unshift({
          data: new Date().toISOString(),
          status_anterior: 'Rascunho',
          novo_status: 'Rascunho',
          motivo: `Tentativa de emissão Focus NFe rejeitada: ${errMsg}`,
        })
        rec021.set('historico_status', JSON.stringify(hist.slice(0, 20)))
        rec021.set(
          'observacoes',
          `Fatura recorrente (NFS-e) gerada pelo contrato CON-009 (MARISA LETICIA) | Pendência emissão: ${errMsg}`,
        )
        app.save(rec021)
      }
    }

    // 2. REC-0020 (NF-e de Materiais Toulousse)
    const rec020 = app.findFirstRecordByData('invoices', 'numero', 'REC-0020')
    if (rec020 && rec020.getString('status') === 'Rascunho') {
      const clienteToulousse = app.findRecordById('customers', rec020.getString('cliente'))
      const items020 = app.findRecordsByFilter(
        'invoice_items',
        `fatura = "${rec020.id}"`,
        'created',
        100,
        0,
      )

      const emailListT = []
      const emailFields = [
        'nota_email',
        'nota_email_2',
        'nota_email_3',
        'nota_email_4',
        'nota_email_5',
        'email',
      ]
      for (let ef = 0; ef < emailFields.length; ef++) {
        const emVal = (clienteToulousse.getString(emailFields[ef]) || '').trim()
        if (emVal && emVal.includes('@') && emailListT.indexOf(emVal) === -1) {
          emailListT.push(emVal)
        }
      }

      const docClienteT = sanitizeCleanDigits(clienteToulousse.getString('documento'))
      const tomadorPayloadT = {
        razao_social: (
          clienteToulousse.getString('nome_razao') || 'EDIFICIO RESIDENCIAL TOULOUSSE'
        ).substring(0, 115),
        email: emailListT.join(','),
        telefone: sanitizeCleanDigits(
          clienteToulousse.getString('telefone') ||
            clienteToulousse.getString('telefone_secundario'),
        ).substring(0, 11),
        endereco: {
          logradouro: (
            clienteToulousse.getString('logradouro') || 'MIGUEL ANTONIO FLANGINI'
          ).substring(0, 125),
          numero: (clienteToulousse.getString('numero') || '126').substring(0, 10),
          complemento: (clienteToulousse.getString('complemento') || '').substring(0, 60),
          bairro: (clienteToulousse.getString('bairro') || 'JD AVELINO').substring(0, 60),
          codigo_municipio: (
            clienteToulousse.getString('codigo_municipio_ibge') || '3550308'
          ).trim(),
          uf: (clienteToulousse.getString('uf') || 'SP').substring(0, 2).toUpperCase(),
          cep: sanitizeCleanDigits(clienteToulousse.getString('cep')) || '03227080',
        },
      }
      if (docClienteT.length === 14) {
        tomadorPayloadT.cnpj = docClienteT
      } else if (docClienteT.length === 11) {
        tomadorPayloadT.cpf = docClienteT
      }

      const usedNfeNum = fs.getInt('proximo_numero_nfe') || 24693
      const usedNfeSerie = fs.getString('serie_nfe') || '1'
      const refNotaNfe = 'REC0020_PRD_' + Date.now().toString(36)

      const itemsNfe = items020.map((it, idx) => ({
        numero_item: idx + 1,
        codigo_produto: 'PROD-' + (idx + 1),
        descricao: (it.getString('nome_item') || 'Item').substring(0, 120),
        cfop: sanitizeCleanDigits(it.getString('cfop')) || '5102',
        quantidade_comercial: it.getFloat('quantidade') || 1,
        quantidade_tributavel: it.getFloat('quantidade') || 1,
        valor_unitario_comercial: it.getFloat('preco_unitario') || it.getFloat('subtotal'),
        valor_unitario_tributavel: it.getFloat('preco_unitario') || it.getFloat('subtotal'),
        unidade_comercial: 'UN',
        unidade_tributavel: 'UN',
        valor_bruto: it.getFloat('subtotal'),
        codigo_ncm: sanitizeCleanDigits(it.getString('ncm')) || '85219090',
        inclui_no_total: 1,
        icms_origem: 0,
        icms_situacao_tributaria: '102',
        pis_situacao_tributaria: '07',
        cofins_situacao_tributaria: '07',
      }))

      const payloadNfe = {
        natureza_operacao: 'Remessa de locacao ou material',
        data_emissao: getIsoDateTimeSp(),
        tipo_documento: 1,
        local_destino: 1,
        finalidade_emissao: 1,
        consumidor_final: 1,
        presenca_comprador: 9,
        cnpj_emitente: cnpjEmitente,
        inscricao_estadual_emitente: sanitizeCleanDigits(
          fs.getString('empresa_ie') || '126453909116',
        ),
        nome_emitente: fs.getString('empresa_razao_social') || 'RD ENGENHARIA E SEGURANCA LTDA',
        regime_tributario_emitente: 1,
        nome_destinatario: tomadorPayloadT.razao_social,
        cnpj_destinatario: tomadorPayloadT.cnpj,
        cpf_destinatario: tomadorPayloadT.cpf,
        indicador_inscricao_estadual_destinatario: 9,
        logradouro_destinatario: tomadorPayloadT.endereco.logradouro,
        numero_destinatario: tomadorPayloadT.endereco.numero,
        bairro_destinatario: tomadorPayloadT.endereco.bairro,
        municipio_destinatario: clienteToulousse.getString('cidade') || 'Sao Paulo',
        uf_destinatario: tomadorPayloadT.endereco.uf,
        cep_destinatario: tomadorPayloadT.endereco.cep,
        valor_total: rec020.getFloat('valor'),
        valor_produtos: rec020.getFloat('valor'),
        modalidade_frete: 9,
        items: itemsNfe,
        numero: String(usedNfeNum),
        serie: String(usedNfeSerie),
      }

      console.log('Emitindo REC-0020 com endpoint /v2/nfe...')
      const resNfe = $http.send({
        url: baseUrl + '/v2/nfe?ref=' + encodeURIComponent(refNotaNfe),
        method: 'POST',
        body: JSON.stringify(payloadNfe),
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        timeout: 30,
      })

      let respDataNfe = null
      try {
        respDataNfe = JSON.parse(resNfe.raw)
      } catch (_) {
        respDataNfe = resNfe.json || {}
      }

      const isSuccessNfe =
        resNfe.statusCode === 200 || resNfe.statusCode === 201 || resNfe.statusCode === 202
      if (isSuccessNfe) {
        fs.set('ultimo_numero_nfe_autorizado', usedNfeNum)
        fs.set('proximo_numero_nfe', usedNfeNum + 1)
        app.save(fs)

        rec020.set('status', 'Emitida')
        rec020.set('provedor', 'focus_nfe')
        rec020.set('numero_provedor', refNotaNfe)
        rec020.set('numero_nfe_oficial', String(usedNfeNum))
        rec020.set('serie_nfe_oficial', String(usedNfeSerie))
        rec020.set('url_provedor', `/backend/v1/fiscal/nfe/${encodeURIComponent(refNotaNfe)}/danfe`)

        let hist = []
        try {
          hist = JSON.parse(rec020.getString('historico_status'))
        } catch (_) {}
        if (!Array.isArray(hist)) hist = []
        hist.unshift({
          data: new Date().toISOString(),
          status_anterior: 'Rascunho',
          novo_status: 'Emitida',
          motivo: `NF-e de materiais autorizada/transmitida com sucesso ref "${refNotaNfe}" (Nº ${usedNfeNum}).`,
        })
        rec020.set('historico_status', JSON.stringify(hist.slice(0, 20)))
        app.save(rec020)
        console.log('REC-0020 EMITIDA COM SUCESSO! Ref:', refNotaNfe, 'Nº:', usedNfeNum)
      } else {
        const errMsg =
          respDataNfe?.mensagem ||
          respDataNfe?.erros?.join('; ') ||
          `HTTP ${resNfe.statusCode} - ${resNfe.raw}`
        console.warn('REC-0020 não autorizada:', errMsg)
        let hist = []
        try {
          hist = JSON.parse(rec020.getString('historico_status'))
        } catch (_) {}
        if (!Array.isArray(hist)) hist = []
        hist.unshift({
          data: new Date().toISOString(),
          status_anterior: 'Rascunho',
          novo_status: 'Rascunho',
          motivo: `Tentativa de emissão Focus NFe rejeitada: ${errMsg}`,
        })
        rec020.set('historico_status', JSON.stringify(hist.slice(0, 20)))
        rec020.set(
          'observacoes',
          `Fatura recorrente (NF-e) gerada pelo contrato CON-007 (EDIFICIO RESIDENCIAL TOULOUSSE) | Pendência emissão: ${errMsg}`,
        )
        app.save(rec020)
      }
    }
  },
  () => {},
)
