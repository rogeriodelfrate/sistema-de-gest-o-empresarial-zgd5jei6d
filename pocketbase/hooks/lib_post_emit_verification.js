/**
 * lib_post_emit_verification.js — VERIFICAÇÃO PÓS-EMISSÃO ESTRUTURAL (v0.0.601+)
 *
 * Processo automático que roda logo após a autorização de QUALQUER documento fiscal
 * (NFS-e de serviço e NF-e de produto), nos dois caminhos de emissão (rotina automática
 * cron_invoices.js e emissão manual route_provider_emit.js), sem clique extra.
 *
 * Mecanismo: hook onRecordAfterUpdateSuccess em `invoices` — os dois caminhos de emissão
 * gravam status='Emitida' + número oficial ao autorizar; este hook dispara nesse ponto
 * (extensão por novos módulos — NENHUMA rotina validada foi alterada).
 *
 * Regras verificadas (cada divergência aparece UMA vez, apontando campo, esperado,
 * encontrado e item afetado):
 *   NF-e (produto): CFOP x UF (5xxx mesma UF / 6xxx interestadual), NCM 8 dígitos,
 *     ICMS-ST interestadual exige st_confirmado, frete nunca como item,
 *     totais (itens + frete = total da nota), número/série coerentes.
 *   NFS-e (serviço): retenção de ISS conforme regra canônica (PJ + serviço da lista
 *     ex. 11.02 → retido com pAliq efetiva; fora da lista/PF/imunidade → sem retenção
 *     e sem alíquota), município de prestação x cliente, RPS fora da faixa queimada.
 *
 * Resultado gravado ESTRUTURADO na própria fatura:
 *   verificacao_status: 'Ok' | 'Divergências'
 *   verificacao_json:   { documento, status, divergencias: [{ regra, campo, esperado,
 *                         encontrado, item }] }
 *
 * Reverificação: qualquer atualização posterior da fatura autorizada (correção,
 * reemissão, conciliação) reavalia e atualiza o status — o que foi corrigido deixa de
 * aparecer como erro (o resultado é determinístico e a gravação é idempotente).
 */
;(function () {
  'use strict'
  if (typeof globalThis.__libVerificacaoPosEmissao !== 'undefined') return

  var UF_EMITENTE = 'SP' // RD Engenharia e Segurança — São Paulo
  var PISO_RPS_QUEIMADO = 1629 // RPS <= 1629 é faixa queimada (v0.0.596)
  var SERVICOS_RETENCAO_OBRIGATORIA = ['11.02'] // monitoramento (LC 116) p/ tomador PJ
  var FAIXA_ALIQUOTA_MIN = 1.8 // piso legal pAliq (E0621 exige >= 1,8)
  var FAIXA_ALIQUOTA_MAX = 5 // teto de defesa (alíquota efetiva Anexo III <= 5)

  function trim(v) {
    return v == null ? '' : String(v).trim()
  }

  function getStrSafe(rec, campos) {
    for (var i = 0; i < campos.length; i++) {
      try {
        var v = rec.getString(campos[i])
        if (v && String(v).trim()) return String(v).trim()
      } catch (_) {}
    }
    return ''
  }

  function getFloatSafe(rec, campos) {
    for (var i = 0; i < campos.length; i++) {
      try {
        var v = rec.getFloat(campos[i])
        if (typeof v === 'number' && !isNaN(v) && v !== 0) return v
      } catch (_) {}
    }
    return 0
  }

  function getBoolSafe(rec, campo) {
    try {
      return !!rec.getBool(campo)
    } catch (_) {
      return false
    }
  }

  function getIntSafe(rec, campos) {
    for (var i = 0; i < campos.length; i++) {
      try {
        var v = rec.getInt(campos[i])
        if (typeof v === 'number' && !isNaN(v) && v !== 0) return v
      } catch (_) {}
    }
    return 0
  }

  function carregarItens(invoice) {
    var itens = []
    try {
      itens = $app.findRecordsByFilter(
        'invoice_items',
        'fatura = "' + invoice.id + '"',
        'created',
        200,
        0,
      )
    } catch (_) {}
    return itens || []
  }

  /** Sujeito à ST do produto + UFs de ST (mesma resolução da trava pré-emissão). */
  function dadosStProduto(prodId) {
    var out = { sujeito: false, estados: [] }
    if (!prodId) return out
    try {
      var p = $app.findFirstRecordByData('products', 'id', prodId)
      if (!p) return out
      out.sujeito = !!p.getBool('sujeito_a_st')
      var raw = p.get('estados_st')
      if (Array.isArray(raw)) {
        out.estados = raw
      } else if (typeof raw === 'string' && raw.trim()) {
        try {
          var parsed = JSON.parse(raw)
          if (Array.isArray(parsed)) out.estados = parsed
          else
            out.estados = raw
              .split(',')
              .map(function (s) {
                return s.trim().toUpperCase()
              })
              .filter(Boolean)
        } catch (_e) {
          out.estados = raw
            .split(',')
            .map(function (s) {
              return s.trim().toUpperCase()
            })
            .filter(Boolean)
        }
      }
    } catch (_) {}
    return out
  }

  /** Núcleo: avalia o documento e retorna { documento, status, divergencias[] } determinístico. */
  function verificarDocumento(invoice) {
    var res = { documento: 'nfse', status: 'Ok', divergencias: [] }
    function div(regra, campo, esperado, encontrado, item) {
      res.divergencias.push({
        regra: regra,
        campo: campo,
        esperado: String(esperado),
        encontrado: String(encontrado === '' ? 'vazio' : encontrado),
        item: item || '',
      })
    }

    var numeroNfe = trim(invoice.getString('numero_nfe_oficial'))
    var tipo = numeroNfe ? 'nfe' : 'nfse'
    res.documento = tipo

    // TOMADOR vinculado à fatura
    var cliente = null
    try {
      var cid = trim(invoice.getString('cliente'))
      if (cid) cliente = $app.findRecordById('customers', cid)
    } catch (_) {}
    if (!cliente) {
      div('TOMADOR', 'cliente', 'Cliente vinculado à fatura', 'não encontrado')
    }
    var ufDest = ''
    var cidadeCli = ''
    var docCli = ''
    if (cliente) {
      ufDest = trim(cliente.getString('uf') || cliente.getString('estado')).toUpperCase()
      cidadeCli = trim(cliente.getString('cidade')).toUpperCase()
      docCli = trim(
        cliente.getString('cpf_cnpj') || cliente.getString('cnpj') || cliente.getString('cpf'),
      ).replace(/\D/g, '')
    }
    if (!ufDest) ufDest = UF_EMITENTE
    var isInterestadual = ufDest !== UF_EMITENTE

    var itens = carregarItens(invoice)
    var somaItens = 0
    var temServicoListaRetencao = false
    var temImunidade = false

    var isPJ = docCli.length === 14
    var pAliq = getFloatSafe(invoice, ['percentual_aliquota_relativa_municipio'])
    var issRetido = getBoolSafe(invoice, 'iss_retido')
    var tpRet = getIntSafe(invoice, ['tipo_retencao_iss'])
    var tribIss = getIntSafe(invoice, ['tributacao_iss'])
    var tipoImun = getIntSafe(invoice, ['tipo_imunidade'])

    for (var i = 0; i < itens.length; i++) {
      var it = itens[i]
      var nome = trim(it.getString('nome_item')) || 'Item ' + (i + 1)
      var ncm = trim(it.getString('ncm'))
      var lc116 = trim(it.getString('lc116'))
      var cfop = trim(it.getString('cfop'))
      var subtotal = it.getFloat('subtotal') || 0
      var prodId = trim(it.getString('produto'))
      somaItens = Math.round((somaItens + subtotal) * 100) / 100

      var isServico = !!lc116 || !ncm

      if (/frete/i.test(nome)) {
        // Frete é campo da NF-e (incide ICMS), nunca item de nota
        div(
          'FRETE_ITEM',
          'itens da nota',
          'frete como campo próprio da nota',
          'item "' + nome + '"',
          nome,
        )
      }

      if (tipo === 'nfe' && !isServico) {
        // (1) CFOP coerente com a UF do destinatário
        var esperadoPrimeiro = isInterestadual ? '6' : '5'
        if (!cfop) {
          div(
            'CFOP_UF',
            'cfop',
            esperadoPrimeiro + 'xxx (UF destino ' + ufDest + ')',
            'vazio',
            nome,
          )
        } else if (cfop.charAt(0) !== esperadoPrimeiro) {
          div(
            'CFOP_UF',
            'cfop',
            esperadoPrimeiro +
              'xxx (UF destino ' +
              ufDest +
              (isInterestadual ? ' ≠ SP' : ' = SP') +
              ')',
            cfop,
            nome,
          )
        }
        // (3) NCM com 8 dígitos
        if (!/^\d{8}$/.test(ncm)) {
          div('NCM', 'ncm', 'NCM com 8 dígitos', ncm || 'vazio', nome)
        }
        // (4) ICMS-ST: sujeito à ST na UF de destino exige st_confirmado na fatura
        var st = dadosStProduto(prodId)
        if (isInterestadual && st.sujeito && cfop.charAt(0) === '6') {
          var ufs = st.estados.map(function (u) {
            return String(u).trim().toUpperCase()
          })
          var aplicaUf = ufs.length === 0 || ufs.indexOf(ufDest) >= 0
          if (aplicaUf && !invoice.getBool('st_confirmado')) {
            div(
              'ICMS_ST',
              'st_confirmado',
              'true — recolhimento/isenção de ICMS-ST confirmado antes da emissão interestadual (' +
                ufDest +
                ')',
              'false',
              nome,
            )
          }
        }
      }

      if (tipo === 'nfse' && isServico) {
        if (SERVICOS_RETENCAO_OBRIGATORIA.indexOf(lc116) >= 0) temServicoListaRetencao = true
      }
    }

    if (tipo === 'nfe') {
      // (5) totais: soma dos itens + frete = valor total da nota
      var valorTotal = getFloatSafe(invoice, ['valor', 'valor_total', 'total_nota'])
      var frete = getFloatSafe(invoice, ['valor_frete'])
      if (valorTotal > 0 && somaItens > 0) {
        var esperadoTotal = Math.round((somaItens + frete) * 100) / 100
        if (Math.abs(esperadoTotal - valorTotal) > 0.05) {
          div(
            'TOTAIS',
            'valor total da nota',
            esperadoTotal.toFixed(2) + ' (itens + frete)',
            valorTotal.toFixed(2),
          )
        }
      }
      // (6) número/série coerentes
      if (numeroNfe) {
        var nfeNum = parseInt(numeroNfe, 10)
        if (isNaN(nfeNum) || nfeNum <= 0) {
          div('NUMERACAO', 'numero_nfe_oficial', 'número inteiro > 0', numeroNfe)
        }
      }
    } else {
      // ===== NFS-e (serviço) =====
      var deveReter = isPJ && temServicoListaRetencao && tribIss !== 2
      if (tribIss === 2) {
        temImunidade = true
        if (tipoImun !== 1) {
          div('IMUNIDADE', 'tipo_imunidade', '1 (imunidade)', tipoImun ? String(tipoImun) : 'vazio')
        }
      }
      if (deveReter) {
        // (2) PJ + serviço da lista → retido (tpRet 2) com pAliq efetiva gravada
        if (!issRetido && tpRet !== 2) {
          div(
            'RETENCAO_ISS',
            'tipo_retencao_iss',
            '2 (ISS retido — tomador PJ + serviço 11.02)',
            issRetido ? 'retido sem tpRet' : 'não retido',
          )
        }
        if (!(pAliq >= FAIXA_ALIQUOTA_MIN && pAliq <= FAIXA_ALIQUOTA_MAX)) {
          div(
            'ALIQUOTA',
            'percentual_aliquota_relativa_municipio',
            'alíquota efetiva Anexo III entre 1,8 e 5',
            pAliq ? String(pAliq) : 'vazio',
          )
        }
      } else {
        // (3) sem retenção / imunidade → SEM alíquota e SEM ISS
        if (pAliq > 0) {
          div(
            'ALIQUOTA',
            'percentual_aliquota_relativa_municipio',
            'ausente (sem retenção de ISS' + (temImunidade ? ' — imunidade' : '') + ')',
            String(pAliq),
          )
        }
      }
      // (4) município de prestação conferindo com o cliente (ISS no município dos bens)
      if (cidadeCli) {
        var munPrest = trim(invoice.getString('municipio_prestacao')).toUpperCase()
        if (munPrest && munPrest !== cidadeCli) {
          div('MUNICIPIO_PRESTACAO', 'município de prestação', cidadeCli, munPrest)
        }
      }
      // (6) RPS coerente com o contador (fora da faixa queimada)
      var rpsStr = trim(invoice.getString('numero_rps'))
      if (rpsStr) {
        var rps = parseInt(rpsStr, 10)
        if (!isNaN(rps) && rps <= PISO_RPS_QUEIMADO) {
          div(
            'NUMERACAO',
            'numero_rps',
            '> ' + PISO_RPS_QUEIMADO + ' (faixa queimada)',
            String(rps),
          )
        }
      }
    }
    res.status = res.divergencias.length > 0 ? 'Divergências' : 'Ok'
    return res
  }

  /** Gravação idempotente do resultado na fatura (não altera dados fiscais). */
  function aplicarVerificacao(invoice) {
    var res = verificarDocumento(invoice)
    var novaJson = JSON.stringify(res)
    var statusAtual = ''
    var jsonAtual = ''
    try {
      statusAtual = trim(invoice.getString('verificacao_status'))
      jsonAtual = trim(invoice.getString('verificacao_json'))
    } catch (_) {}
    if (statusAtual === res.status && jsonAtual === novaJson) return res // nada mudou — não salva
    try {
      invoice.set('verificacao_status', res.status)
      invoice.set('verificacao_json', novaJson)
      $app.save(invoice)
    } catch (err) {
      console.error('[VERIFICACAO_POS] falha ao gravar resultado em ' + invoice.id + ': ' + err)
    }
    return res
  }

  // API canônica (mesmo padrão das libs globais do projeto)
  globalThis.__libVerificacaoPosEmissao = {
    verificar: verificarDocumento,
    aplicar: aplicarVerificacao,
  }

  // Gatilho automático: roda em toda atualização de fatura JÁ autorizada — cobre os dois
  // caminhos de emissão (ambos gravam status='Emitida' + número oficial) e a reverificação
  // após correção/reemissão/conciliação. Gravação idempotente evita reentrância infinita.
  onRecordAfterUpdateSuccess(function (e) {
    e.next()
    try {
      var inv = e.record
      if (trim(inv.getString('status')) !== 'Emitida') return
      if (!trim(inv.getString('numero_provedor'))) return // só documentos realmente transmitidos
      aplicarVerificacao(inv)
    } catch (err) {
      console.error('[VERIFICACAO_POS] erro no gatilho pós-emissão: ' + err)
    }
  }, 'invoices')

  /**
   * GET /backend/v1/fiscal/verificar-documentos
   *   ?invoice_id=... → verifica UM documento (retorna o resultado detalhado)
   *   sem parâmetro   → VARREDURA RETROATIVA de todas as faturas autorizadas
   * Idempotente: nunca altera dados fiscais, apenas popula/atualiza o resultado.
   */
  routerAdd('GET', '/backend/v1/fiscal/verificar-documentos', function (e) {
    try {
      var invId = e.requestInfo().query.invoice_id
      if (invId) {
        var inv = null
        try {
          inv = $app.findRecordById('invoices', invId)
        } catch (_) {}
        if (!inv) return e.json(404, { ok: false, error: 'Fatura não encontrada: ' + invId })
        var res = aplicarVerificacao(inv)
        return e.json(200, {
          ok: true,
          invoice_id: inv.id,
          numero: inv.getString('numero'),
          resultado: res,
        })
      }

      var docs = []
      try {
        docs = $app.findRecordsByFilter('invoices', "status = 'Emitida'", '-created', 500, 0)
      } catch (_) {}
      var verificadas = 0
      var ok = 0
      var comDivergencia = 0
      var resultados = []
      for (var i = 0; i < docs.length; i++) {
        var d = docs[i]
        var r = aplicarVerificacao(d)
        verificadas++
        if (r.status === 'Ok') ok++
        else comDivergencia++
        resultados.push({
          invoice_id: d.id,
          numero: d.getString('numero'),
          documento: r.documento,
          status: r.status,
          divergencias: r.divergencias,
        })
      }
      return e.json(200, {
        ok: true,
        verificadas: verificadas,
        ok: ok,
        com_divergencia: comDivergencia,
        resultados: resultados,
      })
    } catch (err) {
      return e.json(500, { ok: false, error: String(err) })
    }
  })
})()
