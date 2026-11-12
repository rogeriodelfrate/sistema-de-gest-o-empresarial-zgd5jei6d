// pocketbase/hooks/lib_post_emit_verification.js
// =============================================================================
// VERIFICAÇÃO PÓS-EMISSÃO ESTRUTURAL (v0.0.604)
// =============================================================================
// Processo automático que roda logo após a autorização de QUALQUER documento
// fiscal (NFS-e de serviço e NF-e de produto), nos dois caminhos de emissão
// (rotina automática cron_invoices.js e emissão manual route_provider_emit.js),
// sem clique extra — extensão por novos módulos, NENHUMA rotina validada alterada.
//
// REGRA DE ESCOPO PROVADA NESTA VM (Goja/PocketBase, Skip Cloud):
//   - globalThis NÃO é compartilhado entre arquivos de hook (prova v0.0.603,
//     rota /backend/v1/diag/globals: nenhuma lib __lib* visível);
//   - callbacks (rota e onRecordAfterUpdateSuccess) executam em pool de VM
//     separado e NÃO enxergam declarações top-level do arquivo — o deployer
//     rejeita e, na versão anterior com IIFE, a rota dava 500
//     "aplicarVerificacao is not defined".
// PADRÃO OBRIGATÓRIO: TODA a lógica INLINE dentro de cada callback (o que o
// deployer exige explicitamente), sem IIFE e sem helper top-level.
//
// Mecanismo: hook onRecordAfterUpdateSuccess em `invoices` — os dois caminhos
// de emissão gravam status='Emitida' + número oficial ao autorizar; o hook
// dispara nesse ponto e reverifica após correção/reemissão/conciliação.
//
// Regras verificadas (cada divergência aparece UMA vez, com regra, campo,
// esperado, encontrado e item afetado):
//   NF-e (produto): CFOP x UF do destino (5xxx mesma UF / 6xxx interestadual),
//     NCM com 8 dígitos (após normalização — cadastros usam 8479.89.99),
//     ICMS-ST interestadual exige st_confirmado, frete nunca como item,
//     totais (itens + frete — próprio ou registrado na fatura MÃE do
//     desdobramento — = total da nota), número/série coerentes.
//   NFS-e (serviço): retenção de ISS conforme regra canônica (PJ + serviço da
//     lista ex. 11.02 → retido com pAliq efetiva; fora da lista/PF → sem
//     retenção e sem alíquota), município de prestação x cliente, RPS fora da
//     faixa queimada (<= 1629, v0.0.596).
//
// Resultado gravado ESTRUTURADO na própria fatura (idempotente/determinístico):
//   verificacao_status: 'Ok' | 'Divergências'
//   verificacao_json:   { documento, status, divergencias: [{ regra, campo,
//                         esperado, encontrado, item }] }
//
// API:
//   GET /backend/v1/fiscal/verificar-documentos            → varredura retroativa
//   GET /backend/v1/fiscal/verificar-documentos?invoice_id → um documento
// =============================================================================

console.log('[VERIFICACAO_POS] hook carregado (v0.0.604 — lógica inline nos callbacks)')

// -----------------------------------------------------------------------------
// GATILHO AUTOMÁTICO — toda gravação de fatura já autorizada é reverificada.
// A lógica de avaliação está inline (exigência do runtime da VM).
// -----------------------------------------------------------------------------
onRecordAfterUpdateSuccess(function (e) {
  e.next()
  try {
    // ---- helpers locais (escopo do callback) ----
    function trim(v) {
      return v == null ? '' : String(v).trim()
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
    function ufPorIbge(ibge) {
      var MAPA = {
        11: 'RO',
        12: 'AC',
        13: 'AM',
        14: 'AP',
        15: 'PA',
        16: 'RR',
        17: 'TO',
        21: 'MA',
        22: 'PI',
        23: 'CE',
        24: 'RN',
        25: 'PB',
        26: 'PE',
        27: 'AL',
        28: 'SE',
        29: 'BA',
        31: 'MG',
        32: 'ES',
        33: 'RJ',
        35: 'SP',
        41: 'PR',
        42: 'SC',
        43: 'RS',
        50: 'MS',
        51: 'MT',
        52: 'GO',
        53: 'DF',
      }
      var s = trim(ibge)
      if (s.length >= 2 && MAPA[s.substring(0, 2)]) return MAPA[s.substring(0, 2)]
      return ''
    }
    function resolverUfDestino(invoice, cliente) {
      try {
        var endId = trim(invoice.getString('endereco_execucao'))
        if (endId) {
          var end = $app.findRecordById('client_addresses', endId)
          var ufEnd = trim(end.getString('uf')).toUpperCase()
          if (ufEnd) return ufEnd
        }
      } catch (_) {}
      if (cliente) {
        try {
          var ufIbge = ufPorIbge(cliente.getString('codigo_municipio_ibge'))
          if (ufIbge) return ufIbge
        } catch (_) {}
        var ufCli = trim(cliente.getString('uf') || cliente.getString('estado')).toUpperCase()
        if (ufCli) return ufCli
      }
      return 'SP' // UF da emitente (RD Engenharia e Segurança — São Paulo)
    }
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
    /** Núcleo determinístico: avalia a fatura e retorna o resultado estruturado. */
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
      // Desdobramento: a fatura MÃE não é documento fiscal por si — as notas reais
      // são as filhas (-PRD NF-e / -SRV NFS-e). Verifica cada filha AUTORIZADA
      // (status 'Emitida' + numero_provedor) e agrega o resultado, sem avaliar os
      // itens residuais da mãe (que gerariam falso positivo de CFOP/totais).
      var divisao = trim(invoice.getString('nota_divisao'))
      if (divisao === 'mae') {
        res.documento = 'desdobramento'
        var filhas = []
        try {
          filhas = $app.findRecordsByFilter(
            'invoices',
            'fatura_pai = "' + invoice.id + '"',
            'created',
            20,
            0,
          )
        } catch (_) {}
        var algumaTransmitida = false
        for (var f = 0; f < filhas.length; f++) {
          var filha = filhas[f]
          if (trim(filha.getString('status')) !== 'Emitida') continue
          if (!trim(filha.getString('numero_provedor'))) continue
          algumaTransmitida = true
          var rF = verificarDocumento(filha)
          for (var g = 0; g < rF.divergencias.length; g++) {
            var dv = rF.divergencias[g]
            if (dv.item && dv.item.indexOf('[') !== 0) {
              dv.item = '[' + trim(filha.getString('numero')) + '] ' + dv.item
            }
            res.divergencias.push(dv)
          }
        }
        if (!algumaTransmitida) {
          div(
            'DESDOBRAMENTO',
            'faturas filhas',
            'ao menos uma filha autorizada',
            'nenhuma transmitida',
          )
        }
        res.status = res.divergencias.length > 0 ? 'Divergências' : 'Ok'
        return res
      }
      var numeroNfe = trim(invoice.getString('numero_nfe_oficial'))
      var tipo = numeroNfe ? 'nfe' : 'nfse'
      res.documento = tipo
      var cliente = null
      try {
        var cid = trim(invoice.getString('cliente'))
        if (cid) cliente = $app.findRecordById('customers', cid)
      } catch (_) {}
      if (!cliente) {
        div('TOMADOR', 'cliente', 'Cliente vinculado à fatura', 'não encontrado')
      }
      var cidadeCli = ''
      var docCli = ''
      if (cliente) {
        cidadeCli = trim(cliente.getString('cidade')).toUpperCase()
        docCli = trim(
          cliente.getString('documento') ||
            cliente.getString('cpf_cnpj') ||
            cliente.getString('cnpj') ||
            cliente.getString('cpf'),
        ).replace(/\D/g, '')
      }
      var ufDest = resolverUfDestino(invoice, cliente)
      var isInterestadual = ufDest !== 'SP'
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
        var ncmClean = ncm.replace(/\D/g, '') // cadastros reais usam 8479.89.99
        var lc116 = trim(it.getString('lc116'))
        var cfop = trim(it.getString('cfop'))
        var subtotal = it.getFloat('subtotal') || 0
        var prodId = trim(it.getString('produto'))
        somaItens = Math.round((somaItens + subtotal) * 100) / 100
        var isServico = !!lc116 || !ncm
        if (/frete/i.test(nome)) {
          div(
            'FRETE_ITEM',
            'itens da nota',
            'frete como campo próprio da nota',
            'item "' + nome + '"',
            nome,
          )
        }
        if (tipo === 'nfe' && !isServico) {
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
          if (!/^\d{8}$/.test(ncmClean)) {
            div('NCM', 'ncm', 'NCM com 8 dígitos', ncm || 'vazio', nome)
          }
          var st = dadosStProduto(prodId)
          if (
            isInterestadual &&
            st.sujeito &&
            cfop.charAt(0) === '6' &&
            !invoice.getBool('st_confirmado')
          ) {
            var ufs = (st.estados || []).map(function (u) {
              return String(u).trim().toUpperCase()
            })
            var aplicaUf = ufs.length === 0 || ufs.indexOf(ufDest) >= 0
            if (aplicaUf) {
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
          if (lc116 === '11.02') temServicoListaRetencao = true
        }
      }
      if (tipo === 'nfe') {
        var valorTotal = getFloatSafe(invoice, ['valor', 'valor_total', 'total_nota'])
        var frete = getFloatSafe(invoice, ['valor_frete'])
        if (valorTotal > 0 && somaItens > 0) {
          var candidatos = [somaItens, Math.round((somaItens + frete) * 100) / 100]
          var paiId = trim(invoice.getString('fatura_pai'))
          if (paiId) {
            try {
              var pai = $app.findRecordById('invoices', paiId)
              if (pai) {
                var fretePai = pai.getFloat('valor_frete') || 0
                candidatos.push(Math.round((somaItens + frete + fretePai) * 100) / 100)
              }
            } catch (_) {}
          }
          var temCandidato = false
          for (var c = 0; c < candidatos.length; c++) {
            if (Math.abs(candidatos[c] - valorTotal) <= 0.05) {
              temCandidato = true
              break
            }
          }
          if (!temCandidato) {
            div(
              'TOTAIS',
              'valor total da nota',
              Math.round((somaItens + frete) * 100) / 100 + ' (itens + frete)',
              valorTotal.toFixed(2),
            )
          }
        }
        if (numeroNfe) {
          var nfeNum = parseInt(numeroNfe, 10)
          if (isNaN(nfeNum) || nfeNum <= 0) {
            div('NUMERACAO', 'numero_nfe_oficial', 'número inteiro > 0', numeroNfe)
          }
        }
      } else {
        var deveReter = isPJ && temServicoListaRetencao && tribIss !== 2
        if (tribIss === 2) {
          temImunidade = true
          if (tipoImun !== 1) {
            div(
              'IMUNIDADE',
              'tipo_imunidade',
              '1 (imunidade)',
              tipoImun ? String(tipoImun) : 'vazio',
            )
          }
        }
        if (deveReter) {
          if (!issRetido && tpRet !== 2) {
            div(
              'RETENCAO_ISS',
              'tipo_retencao_iss',
              '2 (ISS retido — tomador PJ + serviço 11.02)',
              issRetido ? 'retido sem tpRet' : 'não retido',
            )
          }
          if (!(pAliq >= 1.8 && pAliq <= 5)) {
            div(
              'ALIQUOTA',
              'percentual_aliquota_relativa_municipio',
              'alíquota efetiva Anexo III entre 1,8 e 5',
              pAliq ? String(pAliq) : 'vazio',
            )
          }
        } else if (pAliq > 0) {
          div(
            'ALIQUOTA',
            'percentual_aliquota_relativa_municipio',
            'ausente (sem retenção de ISS' + (temImunidade ? ' — imunidade' : '') + ')',
            String(pAliq),
          )
        }
        if (cidadeCli) {
          var munPrest = trim(invoice.getString('municipio_prestacao')).toUpperCase()
          if (munPrest && munPrest !== cidadeCli) {
            div('MUNICIPIO_PRESTACAO', 'município de prestação', cidadeCli, munPrest)
          }
        }
        var rpsStr = trim(invoice.getString('numero_rps'))
        if (rpsStr) {
          var rps = parseInt(rpsStr, 10)
          if (!isNaN(rps) && rps <= 1629) {
            div('NUMERACAO', 'numero_rps', '> 1629 (faixa queimada)', String(rps))
          }
        }
      }
      res.status = res.divergencias.length > 0 ? 'Divergências' : 'Ok'
      return res
    }
    /** Gravação idempotente (não altera dados fiscais; evita reentrância). */
    function aplicarVerificacao(invoice) {
      var res = verificarDocumento(invoice)
      var novaJson = JSON.stringify(res)
      var statusAtual = ''
      var jsonAtual = ''
      try {
        statusAtual = trim(invoice.getString('verificacao_status'))
        jsonAtual = trim(invoice.getString('verificacao_json'))
      } catch (_) {}
      if (statusAtual === res.status && jsonAtual === novaJson) return res
      try {
        invoice.set('verificacao_status', res.status)
        invoice.set('verificacao_json', novaJson)
        $app.save(invoice)
      } catch (err) {
        console.error('[VERIFICACAO_POS] falha ao gravar resultado em ' + invoice.id + ': ' + err)
      }
      return res
    }

    // ---- corpo do gatilho ----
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
    // ---- helpers locais (escopo do callback) — MESMAS regras do gatilho ----
    function trim(v) {
      return v == null ? '' : String(v).trim()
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
    function ufPorIbge(ibge) {
      var MAPA = {
        11: 'RO',
        12: 'AC',
        13: 'AM',
        14: 'AP',
        15: 'PA',
        16: 'RR',
        17: 'TO',
        21: 'MA',
        22: 'PI',
        23: 'CE',
        24: 'RN',
        25: 'PB',
        26: 'PE',
        27: 'AL',
        28: 'SE',
        29: 'BA',
        31: 'MG',
        32: 'ES',
        33: 'RJ',
        35: 'SP',
        41: 'PR',
        42: 'SC',
        43: 'RS',
        50: 'MS',
        51: 'MT',
        52: 'GO',
        53: 'DF',
      }
      var s = trim(ibge)
      if (s.length >= 2 && MAPA[s.substring(0, 2)]) return MAPA[s.substring(0, 2)]
      return ''
    }
    function resolverUfDestino(invoice, cliente) {
      try {
        var endId = trim(invoice.getString('endereco_execucao'))
        if (endId) {
          var end = $app.findRecordById('client_addresses', endId)
          var ufEnd = trim(end.getString('uf')).toUpperCase()
          if (ufEnd) return ufEnd
        }
      } catch (_) {}
      if (cliente) {
        try {
          var ufIbge = ufPorIbge(cliente.getString('codigo_municipio_ibge'))
          if (ufIbge) return ufIbge
        } catch (_) {}
      }
      return 'SP'
    }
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
    /** Núcleo determinístico: avalia a fatura e retorna o resultado estruturado. */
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
      // Desdobramento: a fatura MÃE não é documento fiscal por si — as notas reais
      // são as filhas (-PRD NF-e / -SRV NFS-e). Agrega o resultado das filhas
      // autorizadas, sem avaliar os itens residuais da mãe (falso positivo).
      var divisao = trim(invoice.getString('nota_divisao'))
      if (divisao === 'mae') {
        res.documento = 'desdobramento'
        var filhas = []
        try {
          filhas = $app.findRecordsByFilter(
            'invoices',
            'fatura_pai = "' + invoice.id + '"',
            'created',
            20,
            0,
          )
        } catch (_) {}
        var algumaTransmitida = false
        for (var f = 0; f < filhas.length; f++) {
          var filha = filhas[f]
          if (trim(filha.getString('status')) !== 'Emitida') continue
          if (!trim(filha.getString('numero_provedor'))) continue
          algumaTransmitida = true
          var rF = verificarDocumento(filha)
          for (var g = 0; g < rF.divergencias.length; g++) {
            var dv = rF.divergencias[g]
            if (dv.item && dv.item.indexOf('[') !== 0) {
              dv.item = '[' + trim(filha.getString('numero')) + '] ' + dv.item
            }
            res.divergencias.push(dv)
          }
        }
        if (!algumaTransmitida) {
          div(
            'DESDOBRAMENTO',
            'faturas filhas',
            'ao menos uma filha autorizada',
            'nenhuma transmitida',
          )
        }
        res.status = res.divergencias.length > 0 ? 'Divergências' : 'Ok'
        return res
      }
      var numeroNfe = trim(invoice.getString('numero_nfe_oficial'))
      var tipo = numeroNfe ? 'nfe' : 'nfse'
      res.documento = tipo
      var cliente = null
      try {
        var cid = trim(invoice.getString('cliente'))
        if (cid) cliente = $app.findRecordById('customers', cid)
      } catch (_) {}
      if (!cliente) {
        div('TOMADOR', 'cliente', 'Cliente vinculado à fatura', 'não encontrado')
      }
      var cidadeCli = ''
      var docCli = ''
      if (cliente) {
        cidadeCli = trim(cliente.getString('cidade')).toUpperCase()
        docCli = trim(
          cliente.getString('documento') ||
            cliente.getString('cpf_cnpj') ||
            cliente.getString('cnpj') ||
            cliente.getString('cpf'),
        ).replace(/\D/g, '')
      }
      var ufDest = resolverUfDestino(invoice, cliente)
      var isInterestadual = ufDest !== 'SP'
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
        var ncmClean = ncm.replace(/\D/g, '')
        var lc116 = trim(it.getString('lc116'))
        var cfop = trim(it.getString('cfop'))
        var subtotal = it.getFloat('subtotal') || 0
        var prodId = trim(it.getString('produto'))
        somaItens = Math.round((somaItens + subtotal) * 100) / 100
        var isServico = !!lc116 || !ncm
        if (/frete/i.test(nome)) {
          div(
            'FRETE_ITEM',
            'itens da nota',
            'frete campo próprio da nota',
            'item "' + nome + '"',
            nome,
          )
        }
        if (tipo === 'nfe' && !isServico) {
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
          if (!/^\d{8}$/.test(ncmClean)) {
            div('NCM', 'ncm', 'NCM com 8 dígitos', ncm || 'vazio', nome)
          }
          var st = dadosStProduto(prodId)
          if (
            isInterestadual &&
            st.sujeito &&
            cfop.charAt(0) === '6' &&
            !invoice.getBool('st_confirmado')
          ) {
            var ufs = (st.estados || []).map(function (u) {
              return String(u).trim().toUpperCase()
            })
            var aplicaUf = ufs.length === 0 || ufs.indexOf(ufDest) >= 0
            if (aplicaUf) {
              div(
                'ICMS_ST',
                'st_confirmado=false',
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
          if (lc116 === '11.02') temServicoListaRetencao = true
        }
      }
      if (tipo === 'nfe') {
        var valorTotal = getFloatSafe(invoice, ['valor', 'valor_total', 'total_nota'])
        var frete = getFloatSafe(invoice, ['valor_frete'])
        if (valorTotal > 0 && somaItens > 0) {
          var candidatos = [somaItens, Math.round((somaItens + frete) * 100) / 100]
          var paiId = trim(invoice.getString('fatura_pai'))
          if (paiId) {
            try {
              var pai = $app.findRecordById('invoices', paiId)
              if (pai) {
                var fretePai = pai.getFloat('valor_frete') || 0
                candidatos.push(Math.round((somaItens + frete + fretePai) * 100) / 100)
              }
            } catch (_) {}
          }
          var temCandidato = false
          for (var c2 = 0; c2 < candidatos.length; c2++) {
            if (Math.abs(candidatos[c2] - valorTotal) <= 0.05) {
              temCandidato = true
              break
            }
          }
          if (!temCandidato) {
            div(
              'TOTAIS',
              'valor total da nota',
              Math.round((somaItens + frete) * 100) / 100 + ' (itens + frete)',
              valorTotal.toFixed(2),
            )
          }
        }
        if (numeroNfe) {
          var nfeNum = parseInt(numeroNfe, 10)
          if (isNaN(nfeNum) || nfeNum <= 0) {
            div('NUMERACAO', 'numero_nfe_oficial', 'número inteiro > 0', numeroNfe)
          }
        }
      } else {
        var deveReter = isPJ && temServicoListaRetencao && tribIss !== 2
        if (tribIss === 2) {
          temImunidade = true
          if (tipoImun !== 1) {
            div(
              'IMUNIDADE',
              'tipo_imunidade',
              '1 (imunidade)',
              tipoImun ? String(tipoImun) : 'vazio',
            )
          }
        }
        if (deveReter) {
          if (!issRetido && tpRet !== 2) {
            div(
              'RETENCAO_ISS',
              'tipo_retencao_iss',
              '2 (ISS retido — tomador PJ + serviço 11.02)',
              issRetido ? 'retido sem tpRet' : 'não retido',
            )
          }
          if (!(pAliq >= 1.8 && pAliq <= 5)) {
            div(
              'ALIQUOTA',
              'percentual_aliquota_relativa_municipio',
              'alíquota efetiva Anexo III entre 1,8 e 5',
              pAliq ? String(pAliq) : 'vazio',
            )
          }
        } else if (pAliq > 0) {
          div(
            'ALIQUOTA',
            'percentual_aliquota_relativa_municipio',
            'ausente (sem retenção de ISS' + (temImunidade ? ' — imunidade' : '') + ')',
            String(pAliq),
          )
        }
        if (cidadeCli) {
          var munPrest = trim(invoice.getString('municipio_prestacao')).toUpperCase()
          if (munPrest && munPrest !== cidadeCli) {
            div('MUNICIPIO_PRESTACAO', 'município de prestação', cidadeCli, munPrest)
          }
        }
        var rpsStr = trim(invoice.getString('numero_rps'))
        if (rpsStr) {
          var rps = parseInt(rpsStr, 10)
          if (!isNaN(rps) && rps <= 1629) {
            div('NUMERACAO', 'numero_rps', '> 1629 (faixa queimada)', String(rps))
          }
        }
      }
      res.status = res.divergencias.length > 0 ? 'Divergências' : 'Ok'
      return res
    }
    /** Gravação idempotente (não altera dados fiscais; evita reentrância). */
    function aplicarVerificacao(invoice) {
      var res = verificarDocumento(invoice)
      var novaJson = JSON.stringify(res)
      var statusAtual = ''
      var jsonAtual = ''
      try {
        statusAtual = trim(invoice.getString('verificacao_status'))
        jsonAtual = trim(invoice.getString('verificacao_json'))
      } catch (_) {}
      if (statusAtual === res.status && jsonAtual === novaJson) return res
      try {
        invoice.set('verificacao_status', res.status)
        invoice.set('verificacao_json', novaJson)
        $app.save(invoice)
      } catch (err) {
        console.error('[VERIFICACAO_POS] falha ao gravar resultado em ' + invoice.id + ': ' + err)
      }
      return res
    }

    // ---- corpo da rota ----
    var invId = e.requestInfo().query.invoice_id
    if (invId) {
      var inv = null
      try {
        inv = $app.findRecordById('invoices', invId)
      } catch (_) {}
      if (!inv) return e.json(404, { ok: false, error: 'Fatura não encontrada: ' + invId })
      var resUnico = aplicarVerificacao(inv)
      return e.json(200, {
        ok: true,
        invoice_id: inv.id,
        numero: inv.getString('numero'),
        resultado: resUnico,
      })
    }

    var docs = []
    try {
      docs = $app.findRecordsByFilter('invoices', "status = 'Emitida'", '-created', 500, 0)
      try {
        // inclui faturas com divergência corrigida que tenham saído de 'Emitida'? não — varredura é sobre emitidas
      } catch (_) {}
      try {
        var autorizadas = $app.findRecordsByFilter(
          'invoices',
          "status = 'Autorizada'",
          '-created',
          500,
          0,
        )
        docs = docs.concat(autorizadas)
      } catch (_) {}
    } catch (_) {}
    var verificadas = 0
    var totalOk = 0
    var comDivergencia = 0
    var resultados = []
    for (var i = 0; i < docs.length; i++) {
      var d = docs[i]
      var r = aplicarVerificacao(d)
      verificadas++
      if (r.status === 'Ok') totalOk++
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
      total_ok: totalOk,
      total_divergencia: comDivergencia,
      resultados: resultados,
    })
  } catch (err) {
    return e.json(500, { ok: false, error: String(err) })
  }
})
