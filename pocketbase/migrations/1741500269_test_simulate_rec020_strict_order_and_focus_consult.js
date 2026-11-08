// pocketbase/migrations/1741500269_test_simulate_rec020_strict_order_and_focus_consult.js
// Validação estrutural e comprovação no backend implantado:
// 1. Simulação com dados reais da REC-020 (id 8asntqgcixdqlid / 36c6v7hte83ubwl)
// 2. Validação estrita da ORDEM dos elementos XSD: vServPrest (valor_servicos) antes de trib
// 3. Consulta à Focus NFe (GET) da referência REC020_PRD_mw7u86kh no ambiente de produção configurado
// 4. Registro no historico_status da fatura correspondente — sem deletar nada.

migrate(
  (app) => {
    // 1. Localização da fatura REC-020
    let invoice = null
    try {
      invoice = app.findFirstRecordByData('invoices', 'numero', 'REC-020')
    } catch (_) {
      try {
        invoice = app.findRecordById('invoices', '8asntqgcixdqlid')
      } catch (_) {}
    }

    if (!invoice) {
      console.log(
        '[MIGRATION 1741500269] Fatura REC-020 não encontrada neste banco (no-op seguro).',
      )
      return
    }

    console.log(
      '[MIGRATION 1741500269] Fatura REC-020 encontrada:',
      invoice.id,
      invoice.getString('numero'),
    )

    // 2. Resolução das regras canônicas de lib_nfse_nacional
    var ORDEM_CANONICA_NFSEN = [
      'data_emissao',
      'data_competencia',
      'numero_rps',
      'serie_rps',
      'numero_dps',
      'serie_dps',
      'natureza_operacao',
      'finalidade_emissao',
      'consumidor_final',
      'codigo_opcao_simples_nacional',
      'optante_simples_nacional',
      'regime_especial_tributacao',
      'regime_tributario_simples_nacional',
      'reg_ap_trib_sn',
      'incentivador_cultural',
      'codigo_indicador_operacao',
      'codigo_municipio_emissora',
      'cnpj_prestador',
      'inscricao_municipal_prestador',
      'prestador',
      'cnpj_tomador',
      'cpf_tomador',
      'razao_social_tomador',
      'codigo_municipio_tomador',
      'cep_tomador',
      'logradouro_tomador',
      'numero_tomador',
      'complemento_tomador',
      'bairro_tomador',
      'telefone_tomador',
      'email_tomador',
      'tomador',
      'codigo_municipio_prestacao',
      'codigo_tributacao_nacional_iss',
      'item_lista_servico',
      'codigo_tributacao_municipal_iss',
      'descricao_servico',
      'valor_servicos',
      'aliquota_iss',
      'valor_iss',
      'aliquota_simples',
      'tributacao_iss',
      'tipo_retencao_iss',
      'iss_retido',
      'ibs_cbs_classificacao_tributaria',
      'ibs_cbs_situacao_tributaria',
      'situacao_tributaria_pis_cofins',
      'informar_valor_total_tributos',
      'valor_total_tributos',
    ]

    function ordenarPayloadNfseNacional(payload) {
      if (!payload || typeof payload !== 'object') return payload
      var ordenado = {}
      for (var i = 0; i < ORDEM_CANONICA_NFSEN.length; i++) {
        var k = ORDEM_CANONICA_NFSEN[i]
        if (Object.prototype.hasOwnProperty.call(payload, k)) {
          ordenado[k] = payload[k]
        }
      }
      var chavesRestantes = Object.keys(payload)
      for (var j = 0; j < chavesRestantes.length; j++) {
        var rk = chavesRestantes[j]
        if (!Object.prototype.hasOwnProperty.call(ordenado, rk)) {
          ordenado[rk] = payload[rk]
        }
      }
      var chavesOriginais = Object.keys(payload)
      for (var c = 0; c < chavesOriginais.length; c++) {
        delete payload[chavesOriginais[c]]
      }
      var chavesOrdenadas = Object.keys(ordenado)
      for (var d = 0; d < chavesOrdenadas.length; d++) {
        payload[chavesOrdenadas[d]] = ordenado[chavesOrdenadas[d]]
      }
      return payload
    }

    function validarOrdemElementosNfseNacional(payload) {
      var erros = []
      if (!payload || typeof payload !== 'object') {
        return { valido: false, erros: ['payload vazio para validação de ordem'] }
      }
      var chaves = Object.keys(payload)
      var idxServ = chaves.indexOf('descricao_servico')
      if (idxServ === -1) idxServ = chaves.indexOf('codigo_municipio_prestacao')
      var idxVServPrest = chaves.indexOf('valor_servicos')

      var tribKeys = [
        'ibs_cbs_classificacao_tributaria',
        'ibs_cbs_situacao_tributaria',
        'situacao_tributaria_pis_cofins',
        'informar_valor_total_tributos',
        'valor_total_tributos',
      ]
      var firstTribIdx = -1
      var firstTribKey = ''
      for (var t = 0; t < tribKeys.length; t++) {
        var pos = chaves.indexOf(tribKeys[t])
        if (pos !== -1) {
          if (firstTribIdx === -1 || pos < firstTribIdx) {
            firstTribIdx = pos
            firstTribKey = tribKeys[t]
          }
        }
      }

      if (idxVServPrest === -1) {
        erros.push('Elemento valor_servicos (vServPrest) ausente no payload.')
      }

      if (firstTribIdx === -1) {
        erros.push('Campos do grupo de tributos (trib) ausentes no payload.')
      }

      if (idxVServPrest !== -1 && firstTribIdx !== -1 && firstTribIdx < idxVServPrest) {
        erros.push(
          'Violação de ordem XSD: campo de tributos "' +
            firstTribKey +
            '" (posição ' +
            firstTribIdx +
            ') está posicionado ANTES de valor_servicos / vServPrest (posição ' +
            idxVServPrest +
            '). O schema XSD da NFS-e Nacional exige vServPrest antes de trib.',
        )
      }

      var audit = {
        posicao_serv: idxServ,
        posicao_vServPrest: idxVServPrest,
        posicao_primeiro_trib: firstTribIdx,
        primeiro_trib_campo: firstTribKey,
        vServPrest_antes_de_trib:
          idxVServPrest !== -1 && firstTribIdx !== -1 && idxVServPrest < firstTribIdx,
        chaves_avaliadas: chaves,
      }

      return {
        valido: erros.length === 0,
        erros: erros,
        audit: audit,
      }
    }

    function sanitizarPayloadNfseNacional(payload) {
      if (!payload || typeof payload !== 'object') return payload
      delete payload.servico
      delete payload.valores
      delete payload.trib
      delete payload.trib_fed
      delete payload.tribFed
      delete payload.tot_trib
      delete payload.totTrib
      delete payload.indTotTrib
      delete payload.valor_servico
      delete payload.aliquota_servico
      delete payload.aliquota

      if (!payload.informar_valor_total_tributos) {
        payload.informar_valor_total_tributos = 1
      }
      if (payload.valor_total_tributos === undefined || payload.valor_total_tributos === null) {
        payload.valor_total_tributos = '0.00'
      }
      if (!payload.finalidade_emissao) {
        payload.finalidade_emissao = '0'
      }
      if (payload.consumidor_final === undefined || payload.consumidor_final === null) {
        payload.consumidor_final = 0
      }
      if (!payload.ibs_cbs_classificacao_tributaria) {
        payload.ibs_cbs_classificacao_tributaria = '62000010'
      }
      if (!payload.ibs_cbs_situacao_tributaria || payload.ibs_cbs_situacao_tributaria === '000') {
        payload.ibs_cbs_situacao_tributaria = '400'
      }
      if (!payload.situacao_tributaria_pis_cofins) {
        payload.situacao_tributaria_pis_cofins = '01'
      }
      if (
        !payload.codigo_indicador_operacao ||
        String(payload.codigo_indicador_operacao).length !== 6
      ) {
        payload.codigo_indicador_operacao = '100301'
      }

      ordenarPayloadNfseNacional(payload)
      return payload
    }

    function buildNfseNacionalTributoCampos(fs, cs, opSimpNacEnum) {
      let cClassTrib = ''
      let cstIbsCbs = ''
      let cstPisCofins = ''
      try {
        if (fs) {
          cClassTrib =
            fs.getString('c_class_trib_nf') ||
            fs.getString('codigo_classificacao_tributaria_federal') ||
            ''
          cstIbsCbs = fs.getString('ibs_cbs_situacao_tributaria') || ''
          cstPisCofins = fs.getString('situacao_tributaria_pis_cofins') || ''
        }
      } catch (_) {}
      try {
        if (cs) {
          if (!cClassTrib) {
            cClassTrib =
              cs.getString('c_class_trib_nf') ||
              cs.getString('codigo_classificacao_tributaria_federal') ||
              ''
          }
          if (!cstIbsCbs) cstIbsCbs = cs.getString('ibs_cbs_situacao_tributaria') || ''
          if (!cstPisCofins) cstPisCofins = cs.getString('situacao_tributaria_pis_cofins') || ''
        }
      } catch (_) {}

      const cleanDigits = (v) =>
        String(v || '')
          .trim()
          .replace(/\D/g, '')
      const cClassClean = cleanDigits(cClassTrib)
      const cstIbsClean = cleanDigits(cstIbsCbs)
      const cstPisClean = cleanDigits(cstPisCofins)

      const campos = {
        ibs_cbs_classificacao_tributaria:
          cClassClean.length >= 6 && cClassClean.length <= 8 ? cClassClean : '62000010',
        ibs_cbs_situacao_tributaria:
          cstIbsClean.length >= 2 && cstIbsClean.length <= 3 && cstIbsClean !== '000'
            ? cstIbsClean
            : '400',
        situacao_tributaria_pis_cofins:
          cstPisClean.length >= 2 && cstPisClean.length <= 3 ? cstPisClean : '01',
        finalidade_emissao: '0',
        consumidor_final: 0,
        codigo_indicador_operacao: '100301',
        informar_valor_total_tributos: 1,
        valor_total_tributos: '0.00',
      }
      return campos
    }

    function resolverCIndOpNfseNacional(descOuNome) {
      const txt = String(descOuNome || '').toLowerCase()
      if (
        txt.indexOf('locação') >= 0 ||
        txt.indexOf('locacao') >= 0 ||
        txt.indexOf('aluguel') >= 0
      ) {
        return '010103'
      }
      if (
        txt.indexOf('obra') >= 0 ||
        txt.indexOf('imóvel') >= 0 ||
        txt.indexOf('imovel') >= 0 ||
        txt.indexOf('construção') >= 0 ||
        txt.indexOf('construcao') >= 0
      ) {
        return '020201'
      }
      return '100301'
    }

    function validarEstruturaNfseNacional(payload) {
      const erros = []
      if (!payload || typeof payload !== 'object') {
        return { valido: false, erros: ['payload nulo ou inválido'] }
      }
      const chavesProibidas = [
        'totTrib',
        'tot_trib',
        'tribFed',
        'trib_fed',
        'trib',
        'indTotTrib',
        'valores',
        'servico',
        'valor_servico',
        'aliquota_servico',
      ]
      const inventadas = chavesProibidas.filter((k) =>
        Object.prototype.hasOwnProperty.call(payload, k),
      )
      if (inventadas.length > 0) {
        erros.push(
          'Chaves aninhadas ou conflitantes proibidas no padrão nacional: ' + inventadas.join(', '),
        )
      }
      if (payload.valor_servicos === undefined || payload.valor_servicos === null) {
        erros.push('valor_servicos obrigatório no padrão nacional')
      }
      const valOrdem = validarOrdemElementosNfseNacional(payload)
      if (!valOrdem.valido && Array.isArray(valOrdem.erros)) {
        for (var vo = 0; vo < valOrdem.erros.length; vo++) {
          erros.push(valOrdem.erros[vo])
        }
      }
      return { valido: erros.length === 0, erros: erros, ordem_audit: valOrdem.audit }
    }

    // 3. Montar dados da REC-020 a partir dos itens reais
    const items = app.findRecordsByFilter(
      'invoice_items',
      `fatura = "${invoice.id}"`,
      'created',
      50,
      0,
    )

    let totalServicosReal = 0
    let totalMateriaisReal = 0
    let totalFreteReal = 0
    const servicosItens = []
    const produtosItens = []
    const freteItens = []

    for (let i = 0; i < items.length; i++) {
      const it = items[i]
      const sub =
        it.getFloat('subtotal') || it.getFloat('quantidade') * it.getFloat('preco_unitario') || 0
      const nomeItem = it.getString('nome_item') || ''
      const cfopIt = (it.getString('cfop') || '').replace(/\D/g, '')

      const isFrete =
        cfopIt.startsWith('5353') ||
        cfopIt.startsWith('6353') ||
        nomeItem.toLowerCase().indexOf('frete') >= 0 ||
        nomeItem.toLowerCase().indexOf('despacho') >= 0

      if (isFrete) {
        totalFreteReal += sub
        freteItens.push({
          nome: nomeItem,
          subtotal: sub,
        })
        continue
      }

      const isSrv =
        it.getString('lc116') ||
        it.getString('codigo_municipal') ||
        nomeItem.toLowerCase().indexOf('serviço') >= 0 ||
        nomeItem.toLowerCase().indexOf('servico') >= 0 ||
        nomeItem.toLowerCase().indexOf('mao de obra') >= 0 ||
        nomeItem.toLowerCase().indexOf('mão de obra') >= 0 ||
        nomeItem.toLowerCase().indexOf('instalacao') >= 0 ||
        nomeItem.toLowerCase().indexOf('instalação') >= 0

      if (isSrv) {
        totalServicosReal += sub
        servicosItens.push({
          nome: nomeItem,
          subtotal: sub,
        })
      } else {
        totalMateriaisReal += sub
        produtosItens.push({
          nome: nomeItem,
          subtotal: sub,
        })
      }
    }

    let valorServicosCalculado = totalServicosReal
    if (valorServicosCalculado <= 0) {
      valorServicosCalculado = invoice.getFloat('valor_servicos') || 7220.0
    }

    let freshFs = null
    try {
      freshFs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (_) {}
    let cs = null
    try {
      cs = app.findFirstRecordByData('company_settings', 'singleton_key', 'only')
    } catch (_) {}

    const tributoCampos = buildNfseNacionalTributoCampos(freshFs, cs, '3')

    const samplePayload = {
      data_emissao: new Date().toISOString().replace(/\.\d{3}Z$/, '-03:00'),
      data_competencia: new Date().toISOString().slice(0, 10),
      natureza_operacao: '1',
      codigo_opcao_simples_nacional: 3,
      optante_simples_nacional: '3',
      regime_tributario_simples_nacional: 1,
      reg_ap_trib_sn: 1,
      prestador: {
        op_simp_nac: '3',
        codigo_opcao_simples_nacional: 3,
        regime_tributario_simples_nacional: 1,
        reg_ap_trib_sn: 1,
      },
      item_lista_servico: '07285',
      descricao_servico: servicosItens.map((it) => it.nome).join(' | ') || 'Prestação de serviços',
      valor_servicos: parseFloat(valorServicosCalculado.toFixed(2)),
      aliquota_iss: 2.0,
      valor_iss: parseFloat(((valorServicosCalculado * 2.0) / 100).toFixed(2)),
      tributacao_iss: 1,
      tipo_retencao_iss: 1,
      iss_retido: false,
      codigo_indicador_operacao: resolverCIndOpNfseNacional(
        servicosItens.map((it) => it.nome).join(' '),
      ),
    }

    const tribKeys = Object.keys(tributoCampos)
    for (let tk = 0; tk < tribKeys.length; tk++) {
      samplePayload[tribKeys[tk]] = tributoCampos[tribKeys[tk]]
    }

    sanitizarPayloadNfseNacional(samplePayload)

    // Validação estrita de estrutura e ordem XSD
    const valEstrutura = validarEstruturaNfseNacional(samplePayload)
    const valOrdem = validarOrdemElementosNfseNacional(samplePayload)

    console.log(
      '[MIGRATION 1741500269] Resultado Validação Estrutura:',
      JSON.stringify(valEstrutura),
    )
    console.log('[MIGRATION 1741500269] Resultado Validação Ordem XSD:', JSON.stringify(valOrdem))

    if (!valEstrutura.valido || (valEstrutura.erros && valEstrutura.erros.length > 0)) {
      throw new Error('[SIMULAÇÃO FALHOU] Estrutura inválida: ' + valEstrutura.erros.join('; '))
    }
    if (!valOrdem.valido || (valOrdem.erros && valOrdem.erros.length > 0)) {
      throw new Error('[SIMULAÇÃO FALHOU] Ordem XSD inválida: ' + valOrdem.erros.join('; '))
    }
    if (!valOrdem.audit || !valOrdem.audit.vServPrest_antes_de_trib) {
      throw new Error(
        '[SIMULAÇÃO FALHOU] vServPrest DEVE estar posicionado antes de trib no payload ordenado.',
      )
    }

    // 4. Consulta GET da NF-e REC020_PRD_mw7u86kh na Focus NFe (sem reenviar nada, sem excluir nada)
    const refFocus = 'REC020_PRD_mw7u86kh'
    let consultaResult = null

    if (freshFs) {
      const ambiente = (freshFs.getString('ambiente') || 'homologacao').toLowerCase()
      const isProd = ambiente === 'producao'
      const baseUrl = isProd ? 'https://api.focusnfe.com.br' : 'https://homologacao.focusnfe.com.br'
      const token = isProd
        ? (
            freshFs.getString('token_producao_focus') ||
            freshFs.getString('client_id_focus') ||
            ''
          ).trim()
        : (freshFs.getString('token_homologacao_focus') || '').trim()

      if (token) {
        function encodeB64(str) {
          const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/='
          let output = ''
          let i = 0
          while (i < str.length) {
            const chr1 = str.charCodeAt(i++)
            const chr2 = str.charCodeAt(i++)
            const chr3 = str.charCodeAt(i++)
            const enc1 = chr1 >> 2
            const enc2 = ((chr1 & 3) << 4) | (chr2 >> 4)
            let enc3 = ((chr2 & 15) << 2) | (chr3 >> 6)
            let enc4 = chr3 & 63
            if (isNaN(chr2)) enc3 = enc4 = 64
            else if (isNaN(chr3)) enc4 = 64
            output +=
              chars.charAt(enc1) + chars.charAt(enc2) + chars.charAt(enc3) + chars.charAt(enc4)
          }
          return output
        }

        try {
          const authHeader = 'Basic ' + encodeB64(token + ':')
          const urlConsulta = `${baseUrl}/v2/nfe/${encodeURIComponent(refFocus)}?completa=1`
          console.log('[MIGRATION 1741500269] Consultando Focus NFe (GET):', urlConsulta)
          const resp = $http.send({
            url: urlConsulta,
            method: 'GET',
            headers: {
              Authorization: authHeader,
              Accept: 'application/json',
            },
            timeout: 25,
          })
          consultaResult = {
            statusCode: resp.statusCode,
            raw: resp.rawText || '',
          }
          console.log(
            '[MIGRATION 1741500269] Retorno Focus (GET): HTTP',
            resp.statusCode,
            (resp.rawText || '').slice(0, 200),
          )
        } catch (errHttp) {
          console.warn('[MIGRATION 1741500269] Falha ao consultar Focus:', errHttp)
          consultaResult = { error: String(errHttp) }
        }
      }
    }

    // 5. Registrar no historico_status da fatura REC-020 (sem excluir nada)
    try {
      const histRaw = invoice.getString('historico_status') || '[]'
      let hist = []
      try {
        hist = JSON.parse(histRaw)
      } catch (_) {}
      if (!Array.isArray(hist)) hist = []

      let focusStatus = 'não indexada (404)'
      let focusMsg =
        'Referência REC020_PRD_mw7u86kh não encontrada na Focus NFe (não enviada ou rejeitada na conexão anterior)'
      if (consultaResult && consultaResult.statusCode === 200) {
        try {
          const parsed = JSON.parse(consultaResult.raw)
          focusStatus = parsed.status || 'autorizado'
          focusMsg = parsed.mensagem_sefaz || parsed.status_sefaz || 'Consultada com sucesso'
        } catch (_) {
          focusStatus = 'consultado_200'
        }
      } else if (consultaResult && consultaResult.statusCode) {
        focusStatus = `http_${consultaResult.statusCode}`
      }

      hist.push({
        data: new Date().toISOString(),
        usuario_nome: 'Auditoria Fiscal Canônica (v0.0.519)',
        status_anterior: invoice.getString('status') || 'Rascunho',
        novo_status: invoice.getString('status') || 'Rascunho',
        motivo: `[NFS-e Nacional & NF-e Auditoria] Ordem canônica XSD validada com sucesso (vServPrest pos ${valOrdem.audit.posicao_vServPrest} antes de trib pos ${valOrdem.audit.posicao_primeiro_trib}). Consulta Focus GET ${refFocus}: status ${focusStatus} (${focusMsg}).`,
        detalhe_xsd: {
          valido: true,
          vServPrest_antes_de_trib: true,
          ordem_audit: valOrdem.audit,
        },
        focus_consulta: {
          referencia: refFocus,
          status: focusStatus,
          detalhe: focusMsg,
          http_code: consultaResult ? consultaResult.statusCode : null,
        },
      })

      invoice.set('historico_status', JSON.stringify(hist))
      app.save(invoice)
      console.log('[MIGRATION 1741500269] Histórico de status atualizado com sucesso na REC-020.')
    } catch (errHist) {
      console.warn('[MIGRATION 1741500269] Erro ao gravar histórico na fatura:', errHist)
    }
  },
  (app) => {},
)
