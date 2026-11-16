// pocketbase/hooks/route_diag_e0240.js
// =============================================================================
// ROTA DE DIAGNÓSTICO E0240 — SOMENTE LEITURA (não altera dados)
// =============================================================================
// Contexto (v0.0.650): NFS-e do tomador ASSOCIACAO DOS PROPRIETARIOS EM VILLA
// RICA (cliente cuj4zah7l6fgotk) rejeitada com [E0240] "O CEP informado para o
// endereço nacional do tomador do serviço não existe ou não pertence ao
// município do endereço do tomador" — ref REC0057_SRV_mwj95u3i — enquanto uma
// nota da MESMA tomadora (REC0056_SRV_mwj95bpq) foi AUTORIZADA.
//
// Esta rota baixa da Focus NFe (produção) o XML da nota rejeitada e o XML da
// nota autorizada, e compara o bloco do TOMADOR campo a campo (CEP, município,
// logradouro, número, bairro, complemento, telefone, e-mail, CNPJ/CPF, IM e o
// grupo de município de prestação).
//
// GET /backend/v1/fiscal/diag-e0240?ref_rejeitada=...&ref_autorizada=...
// (pública, como as demais rotas de diagnóstico fiscal; devolve apenas os
// blocos fiscais do XML — nenhum dado além disso)
// =============================================================================
routerAdd('GET', '/backend/v1/fiscal/diag-e0240', (e) => {
  const refRejeitada = (e.request.url.query().get('ref_rejeitada') || 'REC0057_SRV_mwj95u3i').trim()
  const refAutorizada = (
    e.request.url.query().get('ref_autorizada') || 'REC0056_SRV_mwj95bpq'
  ).trim()

  let fs = null
  try {
    fs = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
  } catch (_) {}
  const ambiente = fs ? fs.getString('ambiente') || 'homologacao' : 'homologacao'
  const isProducao = String(ambiente).toLowerCase() === 'producao'
  const token = fs
    ? isProducao
      ? (fs.getString('token_producao_focus') || fs.getString('client_id_focus') || '').trim()
      : (fs.getString('token_homologacao_focus') || '').trim()
    : ''
  if (!token) {
    return e.json(400, { ok: false, error: 'Token Focus NFe não configurado em fiscal_settings.' })
  }
  const baseUrl = isProducao ? 'https://api.focusnfe.com.br' : 'https://homologacao.focusnfe.com.br'

  try {
    // btoa/Buffer INLINADOS — funções top-level de outros hooks NÃO são visíveis
    // dentro do callback (pool de VM separado, causa do 400 na primeira rodada).
    let basic = ''
    const authStr = token + ':'
    if (typeof btoa === 'function') basic = btoa(authStr)
    else basic = Buffer.from(authStr).toString('base64')
    const authHeader = 'Basic ' + basic
    // ---- helpers INLINADOS (obrigatório: callbacks rodam em pool separado) ----
    const xmlGet = function (ref) {
      const candidates = [
        baseUrl + '/v2/nfsen/' + encodeURIComponent(ref) + '.xml?completa=1',
        baseUrl + '/v2/nfsen/' + encodeURIComponent(ref) + '.xml',
        baseUrl + '/v2/nfse/' + encodeURIComponent(ref) + '.xml?completa=1',
        baseUrl + '/v2/nfse/' + encodeURIComponent(ref) + '.xml',
        baseUrl + '/v2/nfe/' + encodeURIComponent(ref) + '.xml',
      ]
      for (let c = 0; c < candidates.length; c++) {
        try {
          const r = $http.send({
            url: candidates[c],
            method: 'GET',
            headers: { Authorization: authHeader, Accept: 'application/xml, text/xml, */*' },
            timeout: 20,
          })
          if (r.statusCode === 200 && r.raw && String(r.raw).indexOf('<') >= 0) {
            return { xml: String(r.raw), via: candidates[c] }
          }
        } catch (_) {}
      }
      return { xml: '', via: '' }
    }

    const consultJson = function (ref) {
      const eps = [
        baseUrl + '/v2/nfsen/' + encodeURIComponent(ref) + '?completa=1',
        baseUrl + '/v2/nfse/' + encodeURIComponent(ref) + '?completa=1',
      ]
      for (let c = 0; c < eps.length; c++) {
        try {
          const r = $http.send({
            url: eps[c],
            method: 'GET',
            headers: { Authorization: authHeader, Accept: 'application/json' },
            timeout: 20,
          })
          if (r.statusCode === 200) {
            try {
              return JSON.parse(r.raw)
            } catch (_) {
              return r.json || null
            }
          }
        } catch (_) {}
      }
      return null
    }

    const extractBlock = function (xml, tag) {
      if (!xml) return ''
      const openRe = new RegExp('<' + tag + '(\\s[^>]*)?>')
      const openM = xml.match(openRe)
      if (!openM) return ''
      const start = xml.indexOf(openM[0])
      const afterOpen = start + openM[0].length
      const rest = xml.substring(afterOpen)
      const closeM = rest.match(new RegExp('</' + tag + '\\s*>'))
      if (!closeM) return ''
      return rest.substring(0, closeM.index)
    }

    const tagMap = function (xml) {
      const map = {}
      if (!xml) return map
      const re = /<([A-Za-z_][\w\-.]*)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/g
      let m
      while ((m = re.exec(xml)) !== null) {
        const tag = m[1]
        let val = m[2]
        if (val.indexOf('<') >= 0) continue
        val = val.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim()
        if (map[tag] === undefined) map[tag] = val
      }
      return map
    }

    // ---- baixa os dois XMLs ----
    const rej = xmlGet(refRejeitada)
    const aut = xmlGet(refAutorizada)
    const res = {
      ok: true,
      descricao:
        'Diagnóstico E0240 — comparação campo a campo do bloco do TOMADOR entre o XML da nota rejeitada e o XML da nota autorizada (ambiente=' +
        (isProducao ? 'producao' : 'homologacao') +
        '). Somente leitura.',
      ambiente: isProducao ? 'producao' : 'homologacao',
      ref_rejeitada: refRejeitada,
      ref_autorizada: refAutorizada,
      xml_rejeitada_encontrado: !!rej.xml,
      xml_rejeitada_via: rej.via,
      xml_autorizada_encontrado: !!aut.xml,
      xml_autorizada_via: aut.via,
    }

    if (!rej.xml || !aut.xml) {
      const dataRej = !rej.xml ? consultJson(refRejeitada) : null
      const dataAut = !aut.xml ? consultJson(refAutorizada) : null
      res.json_rejeitada = dataRej
      res.json_autorizada = dataAut
      console.log(
        '[PROVA_E0240] XML indisponível na Focus — fallback JSON consultado ref_rejeitada=' +
          refRejeitada +
          ' (' +
          (!!dataRej ? 'ok' : 'falhou') +
          ') ref_autorizada=' +
          refAutorizada +
          ' (' +
          (!!dataAut ? 'ok' : 'falhou') +
          ')',
      )
      return e.json(200, res)
    }

    const xmlRej = rej.xml
    const xmlAut = aut.xml

    const tomadorRejRaw = extractBlock(xmlRej, 'tomador')
    const tomadorAutRaw = extractBlock(xmlAut, 'tomador')
    const endRej = extractBlock(tomadorRejRaw || xmlRej, 'endereco')
    const endAut = extractBlock(tomadorAutRaw || xmlAut, 'endereco')
    const prestRej = extractBlock(xmlRej, 'prestacao')
    const prestAut = extractBlock(xmlAut, 'prestacao')

    const mapRej = Object.assign(
      {},
      tagMap(xmlRej),
      tagMap(endRej),
      tagMap(tomadorRejRaw),
      tagMap(prestRej),
    )
    const mapAut = Object.assign(
      {},
      tagMap(xmlAut),
      tagMap(endAut),
      tagMap(tomadorAutRaw),
      tagMap(prestAut),
    )

    const todos = {}
    const tagsInteresse = [
      'CNPJ',
      'CPF',
      'xNome',
      'xRazao',
      'razao_social',
      'xLgr',
      'logradouro',
      'nro',
      'numero',
      'xCpl',
      'complemento',
      'xBairro',
      'bairro',
      'xCep',
      'CEP',
      'cep',
      'xMun',
      'cMun',
      'codigo_municipio',
      'codigo_municipio_tomador',
      'codigo_municipio_prestacao',
      'cMunPrestacao',
      'UF',
      'uf',
      'fone',
      'telefone',
      'email',
      'IM',
      'inscricao_municipal',
    ]
    tagsInteresse.forEach(function (t) {
      todos[t] = true
    })
    Object.keys(mapRej).forEach(function (t) {
      todos[t] = true
    })
    Object.keys(mapAut).forEach(function (t) {
      todos[t] = true
    })

    const comparacao = []
    Object.keys(todos).forEach(function (t) {
      const vr = mapRej[t] !== undefined ? mapRej[t] : '(ausente)'
      const va = mapAut[t] !== undefined ? mapAut[t] : '(ausente)'
      if (vr === '(ausente)' && va === '(ausente)') return
      comparacao.push({ campo: t, rejeitada: vr, autorizada: va, igual: vr === va })
    })

    const divergencias = comparacao.filter(function (c) {
      return !c.igual
    })

    res.tomador_rejeitada = tagMap(tomadorRejRaw || endRej)
    res.tomador_autorizada = tagMap(tomadorAutRaw || endAut)
    res.comparacao = comparacao
    res.divergencias = divergencias
    res.total_divergencias = divergencias.length

    console.log(
      '[PROVA_E0240] Comparação tomador XML campo a campo ref_rejeitada=' +
        refRejeitada +
        ' ref_autorizada=' +
        refAutorizada +
        ' total_divergencias=' +
        divergencias.length +
        (divergencias.length > 0
          ? ' campos: ' +
            divergencias
              .map(function (d) {
                return d.campo + " [rej='" + d.rejeitada + "' aut='" + d.autorizada + "']"
              })
              .join(' | ')
          : ' — blocos idênticos'),
    )

    return e.json(200, res)
  } catch (errDiag) {
    console.error('[PROVA_E0240] FALHA: ' + String(errDiag))
    return e.json(500, { ok: false, error: String(errDiag) })
  }
})
