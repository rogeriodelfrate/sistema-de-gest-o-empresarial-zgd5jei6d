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

    function formatCpfCnpjStr(v) {
      const clean = String(v || '').replace(/\D/g, '')
      if (clean.length === 14) {
        return (
          clean.slice(0, 2) +
          '.' +
          clean.slice(2, 5) +
          '.' +
          clean.slice(5, 8) +
          '/' +
          clean.slice(8, 12) +
          '-' +
          clean.slice(12, 14)
        )
      } else if (clean.length === 11) {
        return (
          clean.slice(0, 3) +
          '.' +
          clean.slice(3, 6) +
          '.' +
          clean.slice(6, 9) +
          '-' +
          clean.slice(9, 11)
        )
      }
      return clean || 'Não informado'
    }

    const startTime = new Date()
    console.log(
      '[1741500133_sync_dfe_inbound] Executando sincronização imediata contra Focus NFe...',
    )

    function getSaoPauloYmd(dateObj) {
      const spDate = new Date((dateObj || new Date()).getTime() - 3 * 60 * 60 * 1000)
      const y = spDate.getUTCFullYear()
      const m = String(spDate.getUTCMonth() + 1).padStart(2, '0')
      const d = String(spDate.getUTCDate()).padStart(2, '0')
      return `${y}-${m}-${d}`
    }

    let fs = null
    try {
      fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (err) {
      console.warn('[1741500133_sync_dfe_inbound] fiscal_settings não encontrado:', err)
      return
    }

    const ambiente = (fs.getString('ambiente') || 'homologacao').toLowerCase()
    const isProducao = ambiente === 'producao'
    const token = isProducao
      ? (fs.getString('token_producao_focus') || fs.getString('client_id_focus') || '').trim()
      : (fs.getString('token_homologacao_focus') || '').trim()

    if (!token) {
      console.warn('[1741500133_sync_dfe_inbound] Sem token Focus NFe configurado.')
      return
    }

    let rawCnpj = (fs.getString('empresa_cnpj') || '').replace(/\D/g, '')
    if (!rawCnpj) {
      try {
        const cs = app.findFirstRecordByData('company_settings', 'singleton_key', 'only')
        rawCnpj = (cs.getString('cnpj') || '').replace(/\D/g, '')
      } catch (_) {}
    }

    if (!rawCnpj) {
      console.warn('[1741500133_sync_dfe_inbound] Sem CNPJ configurado.')
      return
    }

    const baseUrl = isProducao
      ? 'https://api.focusnfe.com.br'
      : 'https://homologacao.focusnfe.com.br'
    const authHeader = 'Basic ' + encodeBase64(token + ':')
    const autoManifestar = fs.getBool('auto_manifestacao_nfe')
    const inboundCol = app.findCollectionByNameOrId('inbound_invoices')

    let nfeFound = 0
    let nfseFound = 0
    let novasImportadas = 0
    let atualizadas = 0
    let manifestadas = 0
    let xmlsBaixados = 0
    const erros = []
    const hojeSp = getSaoPauloYmd(startTime)

    // 1. Busca NF-e com paginação incremental por versão
    let nfesRecebidas = []
    const seenChaves = {}
    let currentNfeVersion = 0
    let keepPagingNfe = true
    let pageNfeCount = 0

    while (keepPagingNfe && pageNfeCount < 15) {
      pageNfeCount++
      const targetUrl =
        baseUrl +
        '/v2/nfes_recebidas?cnpj=' +
        encodeURIComponent(rawCnpj) +
        (currentNfeVersion > 0 ? '&versao=' + encodeURIComponent(currentNfeVersion) : '')

      try {
        const resNfe = $http.send({
          url: targetUrl,
          method: 'GET',
          headers: {
            Authorization: authHeader,
            Accept: 'application/json',
            'User-Agent': 'RD-Gestao-ERP/1.0 (Live Inbound Migration Sync)',
          },
          timeout: 30,
        })

        if (resNfe.statusCode === 200) {
          let pageItems = []
          try {
            pageItems = JSON.parse(resNfe.raw)
          } catch (_) {
            pageItems = resNfe.json || []
          }

          if (Array.isArray(pageItems) && pageItems.length > 0) {
            let maxVerInPage = currentNfeVersion
            for (let pi = 0; pi < pageItems.length; pi++) {
              const item = pageItems[pi]
              const itemChave = (item.chave_nfe || '').replace(/\D/g, '').trim()
              const ver = parseInt(item.versao, 10) || 0
              if (ver > maxVerInPage) {
                maxVerInPage = ver
              }
              if (itemChave && !seenChaves[itemChave]) {
                seenChaves[itemChave] = true
                nfesRecebidas.push(item)
              }
            }

            const headerMaxVer =
              resNfe.headers &&
              (resNfe.headers['X-Max-Version'] ||
                resNfe.headers['x-max-version'] ||
                (Array.isArray(resNfe.headers['X-Max-Version']) &&
                  resNfe.headers['X-Max-Version'][0]) ||
                (Array.isArray(resNfe.headers['x-max-version']) &&
                  resNfe.headers['x-max-version'][0]))
            if (headerMaxVer) {
              const parsedHMax =
                parseInt(Array.isArray(headerMaxVer) ? headerMaxVer[0] : headerMaxVer, 10) || 0
              if (parsedHMax > maxVerInPage) {
                maxVerInPage = parsedHMax
              }
            }

            if (pageItems.length < 100 || maxVerInPage <= currentNfeVersion) {
              keepPagingNfe = false
            } else {
              currentNfeVersion = maxVerInPage
            }
          } else {
            keepPagingNfe = false
          }
        } else {
          erros.push('Focus NFe retornou status HTTP ' + resNfe.statusCode + ' ao consultar NF-e.')
          keepPagingNfe = false
        }
      } catch (netErrNfe) {
        erros.push('Erro de rede na consulta Focus NF-e: ' + String(netErrNfe))
        keepPagingNfe = false
      }
    }

    nfeFound = nfesRecebidas.length
    console.log(
      '[1741500133_sync_dfe_inbound] Total de NF-e recebidas encontradas na Focus: ' + nfeFound,
    )

    for (let i = 0; i < nfesRecebidas.length; i++) {
      const n = nfesRecebidas[i]
      const chave = (n.chave_nfe || '').replace(/\D/g, '').trim()
      if (!chave) continue

      const emitCnpj = formatCpfCnpjStr(n.documento_emitente)
      const emitNome = (n.nome_emitente || 'Fornecedor').trim()
      const valTotal = parseFloat(n.valor_total || '0')
      const situacaoProvedor = (n.situacao || 'autorizada').toLowerCase()
      const manifestacaoStatus = (n.manifestacao_destinatario || 'nulo').toLowerCase()
      const dataEmissaoRaw = n.data_emissao ? String(n.data_emissao).slice(0, 10) : ''
      const dataCanc = n.data_cancelamento ? String(n.data_cancelamento) : ''
      const justCanc = n.justificativa_cancelamento ? String(n.justificativa_cancelamento) : ''

      let numNota = ''
      let serieNota = '1'
      if (chave.length === 44) {
        serieNota = String(parseInt(chave.substring(22, 25), 10) || 1)
        numNota = String(parseInt(chave.substring(25, 34), 10) || '')
      }

      let existingRec = null
      try {
        existingRec = app.findFirstRecordByData('inbound_invoices', 'chave_acesso', chave)
      } catch (_) {
        existingRec = null
      }

      if (existingRec) {
        let chg = false
        // Se a nota existente ainda não foi manifestada, manifestar agora se regra ativa
        if (
          autoManifestar &&
          situacaoProvedor !== 'cancelada' &&
          (!existingRec.getString('manifestacao_tipo') ||
            existingRec.getString('manifestacao_tipo') === 'nulo')
        ) {
          try {
            const manUrl =
              baseUrl + '/v2/nfes_recebidas/' + encodeURIComponent(chave) + '/manifesto'
            const manRes = $http.send({
              url: manUrl,
              method: 'POST',
              headers: {
                Authorization: authHeader,
                Accept: 'application/json',
                'Content-Type': 'application/json',
                'User-Agent': 'RD-Gestao-ERP/1.0 (Auto-Manifesto Update)',
              },
              body: JSON.stringify({ tipo: 'ciencia' }),
              timeout: 15,
            })

            let manJson = null
            try {
              manJson = JSON.parse(manRes.raw)
            } catch (_) {
              manJson = manRes.json || {}
            }

            const isManOk =
              manRes.statusCode === 200 ||
              manRes.statusCode === 201 ||
              manRes.statusCode === 202 ||
              (manJson &&
                (manJson.status === 'evento_registrado' ||
                  manJson.status_sefaz === '135' ||
                  manJson.status_sefaz === '136'))

            if (isManOk) {
              existingRec.set('manifestacao_tipo', 'ciencia')
              existingRec.set('manifestacao_status', 'Manifestada automaticamente (Ciência)')
              existingRec.set('manifestacao_data', new Date().toISOString())
              if (manJson && manJson.protocolo) {
                existingRec.set('manifestacao_protocolo', String(manJson.protocolo))
              }
              manifestadas++
              chg = true
            }
          } catch (manEx) {
            erros.push('Exceção ao manifestar existente ' + chave + ': ' + String(manEx))
          }
        }

        if (situacaoProvedor === 'cancelada' && existingRec.getString('status') !== 'Cancelada') {
          existingRec.set('status', 'Cancelada')
          existingRec.set('situacao_provedor', 'cancelada')
          if (dataCanc) existingRec.set('data_cancelamento_provedor', dataCanc)
          if (justCanc) {
            const obsAtual = existingRec.getString('observacoes') || ''
            existingRec.set(
              'observacoes',
              (obsAtual ? obsAtual + ' | ' : '') + 'Nota cancelada pelo emitente: ' + justCanc,
            )
          }
          chg = true
        }

        if (chg) {
          try {
            app.save(existingRec)
            atualizadas++
          } catch (updateErr) {
            erros.push('Erro ao atualizar nota existente ' + chave + ': ' + String(updateErr))
          }
        }
      } else {
        const newRec = new Record(inboundCol)
        newRec.set('chave_acesso', chave)
        newRec.set('numero_nota', numNota || chave.slice(-8))
        newRec.set('serie', serieNota)
        newRec.set('emitente_nome', emitNome)
        newRec.set('emitente_cnpj', emitCnpj)
        newRec.set('destinatario_cnpj', rawCnpj)
        if (dataEmissaoRaw) newRec.set('data_emissao', dataEmissaoRaw)
        newRec.set('data_entrada', hojeSp)
        newRec.set('valor_total', valTotal)
        newRec.set('valor_produtos', valTotal)
        newRec.set('status', situacaoProvedor === 'cancelada' ? 'Cancelada' : 'Importada')
        newRec.set('origem', 'DF-e Automático Contra Empresa')
        newRec.set('tipo_documento', 'nfe')
        newRec.set('situacao_provedor', situacaoProvedor)
        newRec.set('url_danfe', '/backend/v1/fiscal/dfe/pdf/' + encodeURIComponent(chave))
        newRec.set('status_automacao', 'Importada automaticamente pela sincronização')

        if (
          autoManifestar &&
          situacaoProvedor !== 'cancelada' &&
          (!manifestacaoStatus ||
            manifestacaoStatus === 'nulo' ||
            manifestacaoStatus === 'sem_manifestacao')
        ) {
          try {
            const manUrl =
              baseUrl + '/v2/nfes_recebidas/' + encodeURIComponent(chave) + '/manifesto'
            const manRes = $http.send({
              url: manUrl,
              method: 'POST',
              headers: {
                Authorization: authHeader,
                Accept: 'application/json',
                'Content-Type': 'application/json',
                'User-Agent': 'RD-Gestao-ERP/1.0 (Auto-Manifesto Sync)',
              },
              body: JSON.stringify({ tipo: 'ciencia' }),
              timeout: 15,
            })

            let manJson = null
            try {
              manJson = JSON.parse(manRes.raw)
            } catch (_) {
              manJson = manRes.json || {}
            }

            const isManOk =
              manRes.statusCode === 200 ||
              manRes.statusCode === 201 ||
              manRes.statusCode === 202 ||
              (manJson &&
                (manJson.status === 'evento_registrado' ||
                  manJson.status_sefaz === '135' ||
                  manJson.status_sefaz === '136'))

            if (isManOk) {
              newRec.set('manifestacao_tipo', 'ciencia')
              newRec.set('manifestacao_status', 'Manifestada automaticamente (Ciência)')
              newRec.set('manifestacao_data', new Date().toISOString())
              if (manJson && manJson.protocolo) {
                newRec.set('manifestacao_protocolo', String(manJson.protocolo))
              }
              manifestadas++
            } else {
              const manErroMsg =
                (manJson && (manJson.mensagem || manJson.error || manJson.mensagem_sefaz)) ||
                'HTTP ' + manRes.statusCode
              newRec.set('manifestacao_status', 'Falha na auto-manifestação: ' + manErroMsg)
              erros.push('Falha na auto-manifestação da nota ' + chave + ': ' + manErroMsg)
            }
          } catch (manEx) {
            newRec.set('manifestacao_status', 'Erro ao auto-manifestar: ' + String(manEx))
            erros.push('Exceção na auto-manifestação da nota ' + chave + ': ' + String(manEx))
          }
        }

        try {
          const xmlUrl = baseUrl + '/v2/nfes_recebidas/' + encodeURIComponent(chave) + '.xml'
          const xmlRes = $http.send({
            url: xmlUrl,
            method: 'GET',
            headers: {
              Authorization: authHeader,
              Accept: 'application/xml, text/xml',
              'User-Agent': 'RD-Gestao-ERP/1.0 (XML Fetch)',
            },
            timeout: 15,
          })
          if (xmlRes.statusCode === 200 && xmlRes.raw) {
            newRec.set('xml_raw', String(xmlRes.raw).slice(0, 500000))
            xmlsBaixados++
          }
        } catch (_) {}

        try {
          app.save(newRec)
          novasImportadas++
          console.log(
            '[1741500133_sync_dfe_inbound] Nova NF-e salva: ' + chave + ' (R$ ' + valTotal + ')',
          )
        } catch (insertErr) {
          erros.push('Erro ao salvar nova nota ' + chave + ': ' + String(insertErr))
        }
      }
    }

    // 2. Busca NFS-e com paginação por versão
    let nfsesRecebidas = []
    const seenChavesNfse = {}
    let currentNfseVersion = 0
    let keepPagingNfse = true
    let pageNfseCount = 0

    while (keepPagingNfse && pageNfseCount < 10) {
      pageNfseCount++
      const targetNfseUrl =
        baseUrl +
        '/v2/nfsens_recebidas?cnpj=' +
        encodeURIComponent(rawCnpj) +
        (currentNfseVersion > 0 ? '&versao=' + encodeURIComponent(currentNfseVersion) : '')

      try {
        const resNfse = $http.send({
          url: targetNfseUrl,
          method: 'GET',
          headers: {
            Authorization: authHeader,
            Accept: 'application/json',
            'User-Agent': 'RD-Gestao-ERP/1.0 (Inbound NFSe Sync)',
          },
          timeout: 30,
        })

        if (resNfse.statusCode === 200) {
          let pageNfseItems = []
          try {
            pageNfseItems = JSON.parse(resNfse.raw)
          } catch (_) {
            pageNfseItems = resNfse.json || []
          }

          if (Array.isArray(pageNfseItems) && pageNfseItems.length > 0) {
            let maxVerInPage = currentNfseVersion
            for (let pj = 0; pj < pageNfseItems.length; pj++) {
              const item = pageNfseItems[pj]
              const chave = (item.chave_nfse || '').replace(/\D/g, '').trim()
              const ver = parseInt(item.versao, 10) || 0
              if (ver > maxVerInPage) {
                maxVerInPage = ver
              }
              if (chave && !seenChavesNfse[chave]) {
                seenChavesNfse[chave] = true
                nfsesRecebidas.push(item)
              }
            }

            const headerMaxVer =
              resNfse.headers &&
              (resNfse.headers['X-Max-Version'] ||
                resNfse.headers['x-max-version'] ||
                (Array.isArray(resNfse.headers['X-Max-Version']) &&
                  resNfse.headers['X-Max-Version'][0]) ||
                (Array.isArray(resNfse.headers['x-max-version']) &&
                  resNfse.headers['x-max-version'][0]))
            if (headerMaxVer) {
              const parsedHMax =
                parseInt(Array.isArray(headerMaxVer) ? headerMaxVer[0] : headerMaxVer, 10) || 0
              if (parsedHMax > maxVerInPage) {
                maxVerInPage = parsedHMax
              }
            }

            if (pageNfseItems.length < 100 || maxVerInPage <= currentNfseVersion) {
              keepPagingNfse = false
            } else {
              currentNfseVersion = maxVerInPage
            }
          } else {
            keepPagingNfse = false
          }
        } else {
          keepPagingNfse = false
        }
      } catch (_) {
        keepPagingNfse = false
      }
    }

    nfseFound = nfsesRecebidas.length

    for (let j = 0; j < nfsesRecebidas.length; j++) {
      const s = nfsesRecebidas[j]
      const chaveNfse = (s.chave_nfse || '').replace(/\D/g, '').trim()
      if (!chaveNfse) continue

      let existingNfse = null
      try {
        existingNfse = app.findFirstRecordByData('inbound_invoices', 'chave_acesso', chaveNfse)
      } catch (_) {
        existingNfse = null
      }

      if (!existingNfse) {
        const newNfse = new Record(inboundCol)
        newNfse.set('chave_acesso', chaveNfse)
        newNfse.set('numero_nota', chaveNfse.slice(-8))
        newNfse.set('serie', '1')
        newNfse.set('emitente_nome', (s.nome_prestador || 'Prestador').trim())
        newNfse.set('emitente_cnpj', formatCpfCnpjStr(s.documento_prestador))
        newNfse.set('destinatario_cnpj', rawCnpj)
        if (s.data_emissao) newNfse.set('data_emissao', String(s.data_emissao).slice(0, 10))
        newNfse.set('data_entrada', hojeSp)
        newNfse.set('valor_total', parseFloat(s.valor_total || '0'))
        newNfse.set('valor_produtos', parseFloat(s.valor_total || '0'))
        newNfse.set(
          'status',
          (s.situacao || '').toLowerCase() === 'cancelado' ? 'Cancelada' : 'Importada',
        )
        newNfse.set('origem', 'DF-e Automático Contra Empresa')
        newNfse.set('tipo_documento', 'nfse')
        newNfse.set('situacao_provedor', s.situacao || 'autorizado')
        newNfse.set('url_danfe', '/backend/v1/fiscal/dfe/pdf/' + encodeURIComponent(chaveNfse))
        newNfse.set('status_automacao', 'NFS-e tomada importada automaticamente')

        try {
          app.save(newNfse)
          novasImportadas++
          console.log('[1741500133_sync_dfe_inbound] Nova NFS-e salva: ' + chaveNfse)
        } catch (_) {}
      }
    }

    const duracaoMs = new Date().getTime() - startTime.getTime()
    const summaryMsg =
      `Sincronização concluída em ${duracaoMs}ms: ` +
      `${nfeFound} NF-e e ${nfseFound} NFS-e localizadas. ` +
      `${novasImportadas} nova(s) importada(s), ${atualizadas} atualizada(s), ` +
      `${manifestadas} manifestada(s), ${erros.length} erro(s).`

    console.log('[1741500133_sync_dfe_inbound] ' + summaryMsg)

    const rep = {
      executed_at: startTime.toISOString(),
      duracao_ms: duracaoMs,
      origem: 'migracao_imediata',
      provedor: 'focus_nfe',
      ambiente: ambiente,
      cnpj_consultado: rawCnpj,
      nfe_encontradas: nfeFound,
      nfse_encontradas: nfseFound,
      novas_importadas: novasImportadas,
      atualizadas: atualizadas,
      manifestadas: manifestadas,
      xmls_baixados: xmlsBaixados,
      erros: erros,
      resumo: summaryMsg,
    }

    try {
      fs.set('ultimos_resultados_automacao_json', JSON.stringify(rep))
      app.save(fs)
    } catch (_) {}
  },
  () => {},
)
