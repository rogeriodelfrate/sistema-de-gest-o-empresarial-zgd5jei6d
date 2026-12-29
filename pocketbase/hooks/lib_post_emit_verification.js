// pocketbase/hooks/lib_post_emit_verification.js
// =============================================================================
// VERIFICAÇÃO PÓS-EMISSÃO ESTRUTURAL (v0.0.605)
// =============================================================================
// PRINCÍPIO CANÔNICO (v0.0.605): a verificação pós-emissão SÓ aponta
// divergência aplicável à ÉPOCA DA EMISSÃO — o que estava correto na emissão
// não pode reaparecer como divergência; a correção é na fonte (regra canônica
// aqui), nunca remendo por nota. Duas consequências estruturais:
//   1. Regras temporais (ex.: piso de numeração RPS >= 1630) só valem a partir
//      da DATA_PISO_NUMERACAO em que foram instituídas na fonte (migração
//      1778000000/1778000001, v0.0.596). Documentos autorizados antes dessa
//      data com RPS <= 1629 estavam corretos na época.
//   2. O verificador julga SOMENTE dados realmente gravados no documento.
//      Campos que a coleção `invoices` NÃO persiste (iss_retido,
//      tipo_retencao_iss, tributacao_iss, tipo_imunidade,
//      percentual_aliquota_relativa_municipio, municipio_prestacao) nunca
//      geram divergência — lê-los retornava vazio e produzia falso positivo
//      (raiz dos falsos "retenção/alíquota ausente" em REC-0034..0049). Quando
//      a fonte passar a persistir o dado na emissão, a checagem se ativa
//      sozinha (temCampoValor detecta o campo gravado).
//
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
//     "aplicarVerificacao is not defined"; no gatilho, "getIntSafe is not
//     defined" (v0.0.604 — helper existia só na cópia da rota).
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
//     retenção e sem alíquota) — julgada somente com o dado persistido na
//     fatura; município de prestação x cliente (se persistido); RPS fora da
//     faixa queimada (<= 1629) SOMENTE para emissões a partir de
//     DATA_PISO_NUMERACAO.
//
// Resultado gravado ESTRUTURADO na própria fatura (idempotente/determinístico):
//   verificacao_status: 'Ok' | 'Divergências'
//   verificacao_json:   { documento, status, divergencias: [{ regra, campo,
//                         esperado, encontrado, item }] }
//
//   v0.0.1210 — FAIXA QUEIMADA 1600-1699: numero_rps dentro da faixa é
//   Divergência SEMPRE (exceto os autorizados oficiais 1609/1633/1675/1678);
//   numero_rps = 0 (reserva reparada) não gera alarme.
//
// API:
//   GET /backend/v1/fiscal/verificar-documentos            → varredura retroativa
//   GET /backend/v1/fiscal/verificar-documentos?invoice_id → um documento
// =============================================================================

console.log(
  '[VERIFICACAO_POS] hook carregado (v0.0.605 — regras canônicas na fonte, lógica inline)',
)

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
    function getIntSafe(rec, campos) {
      for (var i = 0; i < campos.length; i++) {
        try {
          var v = rec.getInt(campos[i])
          if (typeof v === 'number' && !isNaN(v) && v !== 0) return v
        } catch (_) {}
      }
      return 0
    }
    /** true só se o campo existe na coleção E está gravado com valor no registro. */
    function temCampoValor(rec, campo) {
      try {
        var v = rec.get(campo)
        return v !== null && v !== undefined && String(v) !== ''
      } catch (_) {
        return false // campo não existe na coleção — nunca gera divergência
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
      // DATA CANÔNICA DO PISO DE NUMERAÇÃO (v0.0.606): dia seguinte à instituição
      // do piso proximo_numero_nfse >= 1630 (migrações 1778000000/1778000001,
      // v0.0.596 — E0014: RPS 1629 já consumido na SEFAZ). As migrações foram
      // aplicadas DURANTE o dia 12/11 (prova real: REC-0045, emitida 10:21 de
      // 12/11, recebeu RPS 1625 do emissor; REC-0051, 16:06, já recebeu 1631),
      // e a fatura só persiste data_emissao com dia — emissões de 12/11 não
      // podem ser julgadas pelo piso. A partir de 13/11 o piso vale plenamente.
      var DATA_PISO_NUMERACAO = '2026-11-13'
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
      // v0.0.605 — REGRA CANÔNICA: julgar somente dados realmente gravados no
      // documento (temCampoValor). Campos que a coleção invoices não persiste
      // nunca geram divergência — lê-los retornava vazio e produzia falso
      // positivo (raiz dos falsos "retenção/alíquota ausente" históricos).
      var pAliqPresente = temCampoValor(invoice, 'percentual_aliquota_relativa_municipio')
      var pAliq = pAliqPresente
        ? getFloatSafe(invoice, ['percentual_aliquota_relativa_municipio'])
        : 0
      var issRetidoPresente = temCampoValor(invoice, 'iss_retido')
      var issRetido = issRetidoPresente ? getBoolSafe(invoice, 'iss_retido') : false
      var tpRetPresente = temCampoValor(invoice, 'tipo_retencao_iss')
      var tpRet = tpRetPresente ? getIntSafe(invoice, ['tipo_retencao_iss']) : 0
      var tribIssPresente = temCampoValor(invoice, 'tributacao_iss')
      var tribIss = tribIssPresente ? getIntSafe(invoice, ['tributacao_iss']) : 0
      var tipoImunPresente = temCampoValor(invoice, 'tipo_imunidade')
      var tipoImun = tipoImunPresente ? getIntSafe(invoice, ['tipo_imunidade']) : 0
      var textoDoc = (
        trim(invoice.getString('observacoes')) +
        ' ' +
        trim(invoice.getString('numeracao_avancada_info'))
      ).toUpperCase()
      var temImunidadeTexto = textoDoc.indexOf('IMUNIDADE') >= 0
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
        var isImunidade = (tribIssPresente && tribIss === 2) || temImunidadeTexto
        if (tribIssPresente && tribIss === 2) {
          temImunidade = true
          if (tipoImunPresente && tipoImun !== 1) {
            div(
              'IMUNIDADE',
              'tipo_imunidade',
              '1 (imunidade)',
              tipoImun ? String(tipoImun) : 'vazio',
            )
          }
        }
        var deveReter = isPJ && temServicoListaRetencao && !isImunidade
        if (deveReter) {
          // Retenção esperada pela regra do serviço: divergência SOMENTE se o
          // documento carrega o dado gravado (fonte persistida). Faturas cuja
          // emissão não gravou esses campos (históricas) não geram falso
          // positivo — a correção na fonte é persistir o dado na emissão
          // (a guarda PROVA_ALIQ em route_provider_emit já bloqueia emissão
          // com retenção sem pAliq válida).
          if ((issRetidoPresente || tpRetPresente) && !issRetido && tpRet !== 2) {
            div(
              'RETENCAO_ISS',
              'tipo_retencao_iss',
              '2 (ISS retido — tomador PJ + serviço 11.02)',
              issRetido ? 'retido sem tpRet' : 'não retido',
            )
          }
          if (pAliqPresente && !(pAliq >= 1.8 && pAliq <= 5)) {
            div(
              'ALIQUOTA',
              'percentual_aliquota_relativa_municipio',
              'alíquota efetiva Anexo III entre 1,8 e 5',
              pAliq ? String(pAliq) : 'vazio',
            )
          }
        } else if (pAliqPresente && pAliq > 0) {
          div(
            'ALIQUOTA',
            'percentual_aliquota_relativa_municipio',
            'ausente (sem retenção de ISS' + (temImunidade ? ' — imunidade' : '') + ')',
            String(pAliq),
          )
        }
        if (cidadeCli && temCampoValor(invoice, 'municipio_prestacao')) {
          var munPrest = trim(invoice.getString('municipio_prestacao')).toUpperCase()
          if (munPrest && munPrest !== cidadeCli) {
            div('MUNICIPIO_PRESTACAO', 'município de prestação', cidadeCli, munPrest)
          }
        }
        var rpsStr = trim(invoice.getString('numero_rps'))
        if (rpsStr) {
          var rps = parseInt(rpsStr, 10)
          // REGRA CANÔNICA (v0.0.606): o piso só vige a partir de
          // DATA_PISO_NUMERACAO — antes disso, RPS <= 1629 estava correto.
          var dataEmis = trim(invoice.getString('data_emissao')).substring(0, 10)
          var emitidaAntesDoPiso = !!dataEmis && dataEmis < DATA_PISO_NUMERACAO
          // DPS ajustado manualmente (ex.: 95): nota já autorizada com número oficial
          // da prefeitura não é divergência — a numeração usada é apenas reportada.
          var numOficialNfse = trim(invoice.getString('numero_nfse'))
          if (!isNaN(rps)) {
            // v0.0.1210 — FAIXA QUEIMADA 1600-1699: número dentro da faixa que o
            // provedor rejeita (E0041/DPS duplicada) é Divergência SEMPRE (o "Ok"
            // com número morto nunca mais aparece), EXCETO os já autorizados
            // oficiais (1609, 1633, 1675, 1678). numero_rps = 0 (reserva reparada,
            // ex.: REC-0174/REC-0176) NÃO gera alarme falso.
            var AUTORIZADOS_OFICIAIS_FAIXA = { 1609: true, 1633: true, 1675: true, 1678: true }
            if (rps === 0) {
              // reserva reparada — sem alarme
            } else if (rps >= 1600 && rps <= 1699 && !AUTORIZADOS_OFICIAIS_FAIXA[rps]) {
              div(
                'NUMERACAO',
                'numero_rps',
                'fora da faixa queimada 1600-1699 (exceções oficiais: 1609, 1633, 1675, 1678)',
                String(rps),
              )
            } else if (rps <= 1629 && !emitidaAntesDoPiso && !numOficialNfse) {
              div(
                'NUMERACAO',
                'numero_rps',
                '> 1629 (faixa queimada — piso vigente desde ' + DATA_PISO_NUMERACAO + ')',
                String(rps),
              )
            }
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
    /** true só se o campo existe na coleção E está gravado com valor no registro. */
    function temCampoValor(rec, campo) {
      try {
        var v = rec.get(campo)
        return v !== null && v !== undefined && String(v) !== ''
      } catch (_) {
        return false // campo não existe na coleção — nunca gera divergência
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
      // DATA CANÔNICA DO PISO DE NUMERAÇÃO (v0.0.606): dia seguinte à instituição
      // do piso proximo_numero_nfse >= 1630 (migrações 1778000000/1778000001,
      // v0.0.596 — E0014: RPS 1629 já consumido na SEFAZ). As migrações foram
      // aplicadas DURANTE o dia 12/11 (prova real: REC-0045, emitida 10:21 de
      // 12/11, recebeu RPS 1625 do emissor; REC-0051, 16:06, já recebeu 1631),
      // e a fatura só persiste data_emissao com dia — emissões de 12/11 não
      // podem ser julgadas pelo piso. A partir de 13/11 o piso vale plenamente.
      var DATA_PISO_NUMERACAO = '2026-11-13'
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
      // v0.0.605 — REGRA CANÔNICA: julgar somente dados realmente gravados no
      // documento (temCampoValor). Campos que a coleção invoices não persiste
      // nunca geram divergência — lê-los retornava vazio e produzia falso
      // positivo (raiz dos falsos "retenção/alíquota ausente" históricos).
      var pAliqPresente = temCampoValor(invoice, 'percentual_aliquota_relativa_municipio')
      var pAliq = pAliqPresente
        ? getFloatSafe(invoice, ['percentual_aliquota_relativa_municipio'])
        : 0
      var issRetidoPresente = temCampoValor(invoice, 'iss_retido')
      var issRetido = issRetidoPresente ? getBoolSafe(invoice, 'iss_retido') : false
      var tpRetPresente = temCampoValor(invoice, 'tipo_retencao_iss')
      var tpRet = tpRetPresente ? getIntSafe(invoice, ['tipo_retencao_iss']) : 0
      var tribIssPresente = temCampoValor(invoice, 'tributacao_iss')
      var tribIss = tribIssPresente ? getIntSafe(invoice, ['tributacao_iss']) : 0
      var tipoImunPresente = temCampoValor(invoice, 'tipo_imunidade')
      var tipoImun = tipoImunPresente ? getIntSafe(invoice, ['tipo_imunidade']) : 0
      var textoDoc = (
        trim(invoice.getString('observacoes')) +
        ' ' +
        trim(invoice.getString('numeracao_avancada_info'))
      ).toUpperCase()
      var temImunidadeTexto = textoDoc.indexOf('IMUNIDADE') >= 0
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
        var isImunidade = (tribIssPresente && tribIss === 2) || temImunidadeTexto
        if (tribIssPresente && tribIss === 2) {
          temImunidade = true
          if (tipoImunPresente && tipoImun !== 1) {
            div(
              'IMUNIDADE',
              'tipo_imunidade',
              '1 (imunidade)',
              tipoImun ? String(tipoImun) : 'vazio',
            )
          }
        }
        var deveReter = isPJ && temServicoListaRetencao && !isImunidade
        if (deveReter) {
          // Retenção esperada pela regra do serviço: divergência SOMENTE se o
          // documento carrega o dado gravado (fonte persistida). Faturas cuja
          // emissão não gravou esses campos (históricas) não geram falso
          // positivo — a correção na fonte é persistir o dado na emissão
          // (a guarda PROVA_ALIQ em route_provider_emit já bloqueia emissão
          // com retenção sem pAliq válida).
          if ((issRetidoPresente || tpRetPresente) && !issRetido && tpRet !== 2) {
            div(
              'RETENCAO_ISS',
              'tipo_retencao_iss',
              '2 (ISS retido — tomador PJ + serviço 11.02)',
              issRetido ? 'retido sem tpRet' : 'não retido',
            )
          }
          if (pAliqPresente && !(pAliq >= 1.8 && pAliq <= 5)) {
            div(
              'ALIQUOTA',
              'percentual_aliquota_relativa_municipio',
              'alíquota efetiva Anexo III entre 1,8 e 5',
              pAliq ? String(pAliq) : 'vazio',
            )
          }
        } else if (pAliqPresente && pAliq > 0) {
          div(
            'ALIQUOTA',
            'percentual_aliquota_relativa_municipio',
            'ausente (sem retenção de ISS' + (temImunidade ? ' — imunidade' : '') + ')',
            String(pAliq),
          )
        }
        if (cidadeCli && temCampoValor(invoice, 'municipio_prestacao')) {
          var munPrest = trim(invoice.getString('municipio_prestacao')).toUpperCase()
          if (munPrest && munPrest !== cidadeCli) {
            div('MUNICIPIO_PRESTACAO', 'município de prestação', cidadeCli, munPrest)
          }
        }
        var rpsStr = trim(invoice.getString('numero_rps'))
        if (rpsStr) {
          var rps = parseInt(rpsStr, 10)
          // REGRA CANÔNICA (v0.0.606): o piso só vige a partir de
          // DATA_PISO_NUMERACAO — antes disso, RPS <= 1629 estava correto.
          var dataEmis = trim(invoice.getString('data_emissao')).substring(0, 10)
          var emitidaAntesDoPiso = !!dataEmis && dataEmis < DATA_PISO_NUMERACAO
          if (!isNaN(rps)) {
            // v0.0.1210 — FAIXA QUEIMADA 1600-1699: número dentro da faixa que o
            // provedor rejeita (E0041/DPS duplicada) é Divergência SEMPRE (o "Ok"
            // com número morto nunca mais aparece), EXCETO os já autorizados
            // oficiais (1609, 1633, 1675, 1678). numero_rps = 0 (reserva reparada,
            // ex.: REC-0174/REC-0176) NÃO gera alarme falso.
            var AUTORIZADOS_OFICIAIS_FAIXA = { 1609: true, 1633: true, 1675: true, 1678: true }
            if (rps === 0) {
              // reserva reparada — sem alarme
            } else if (rps >= 1600 && rps <= 1699 && !AUTORIZADOS_OFICIAIS_FAIXA[rps]) {
              div(
                'NUMERACAO',
                'numero_rps',
                'fora da faixa queimada 1600-1699 (exceções oficiais: 1609, 1633, 1675, 1678)',
                String(rps),
              )
            } else if (rps <= 1629 && !emitidaAntesDoPiso) {
              div(
                'NUMERACAO',
                'numero_rps',
                '> 1629 (faixa queimada — piso vigente desde ' + DATA_PISO_NUMERACAO + ')',
                String(rps),
              )
            }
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
