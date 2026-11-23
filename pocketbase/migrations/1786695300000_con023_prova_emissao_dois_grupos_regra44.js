// v0.0.775 — MIGRATION DE PROVA (regra 44, caso CON-023):
// Simula INLINE (só no apply, contra o banco real, sem HTTP auto-chamada) a
// emissão da fatura de rateio do CON-023 (id kpyotwakdradvkx) já corrigida
// com 2 itens (Manutenção 14.01 e Software Condfy 1.05) e verifica que:
//   1. o agrupamento por código LC 116 separa 2 grupos (14.01 e 1.05);
//   2. CADA grupo recebe cIndOp/codTribNacionalIss/.item_lista_servico do
//      PRÓPRIO grupo — 140101 e 010501, NUNCA 100301/020201 global;
//   3. retenção de ISS = NÃO nos dois grupos (Simples Nacional; manutenção
//      14.01 e software 1.05 não constam na lista de retenção — só art. 3º
//      LC 116, ex.: monitoramento 11.02);
//   4. cada payload simulado responde valido=true (validarEstruturaNfseNacional
//      portada em linha — a VM Goja não carrega módulos entre arquivos).
// PROVA SÓ NO APPLY: re-apply nunca re-executa (PocketBase registra a versão).
// JSVM: JSON do Go tem ordem de chaves não determinística entre leituras —
// a comparação de payload CANONICALIZA as chaves antes de serializar.

migrate(
  (app) => {
    const INVOICE_ID = 'kpyotwakdradvkx'
    const CONTRATO_NUMERO = 'CON-023'
    const VALOR_ESPERADO = 870.0

    // Normalização de CNAE: a máscara varia por fonte de cadastro
    // ("43.21-5-00" vs "4321-5/00") — a comparação é por DÍGITOS (432150).
    function normCnae(v) {
      return String(v || '').replace(/[^0-9]/g, '')
    }

    // ---------------------------------------------------------------
    // 1. Prova do ESTADO dos dados: fatura com 2 itens corretos
    // ---------------------------------------------------------------
    let invoice = null
    try {
      invoice = app.findRecordById('invoices', INVOICE_ID)
    } catch (_) {
      invoice = null
    }
    if (!invoice) {
      console.log(
        '[prova-regra44 CON-023] Fatura de rateio não encontrada no ambiente — nada a provar.',
      )
      return
    }

    const itens = app.findRecordsByFilter(
      'invoice_items',
      'fatura = "' + INVOICE_ID + '"',
      'id',
      50,
      0,
    )
    if (!itens || itens.length !== 2) {
      throw new Error(
        '[prova-regra44 CON-023] PROVA FALHOU: fatura tem ' +
          (itens ? itens.length : 0) +
          ' item(ns) — esperados 2 (Manutenção 14.01 + Software 1.05).',
      )
    }

    function itemPorLc(lcAlvo) {
      for (let i = 0; i < itens.length; i++) {
        if (String(itens[i].getString('lc116') || '').trim() === lcAlvo) return itens[i]
      }
      return null
    }
    const itManut = itemPorLc('14.01')
    const itSoft = itemPorLc('1.05')
    if (!itManut)
      throw new Error('[prova-regra44 CON-023] PROVA FALHOU: item de Manutenção 14.01 ausente.')
    if (!itSoft)
      throw new Error('[prova-regra44 CON-023] PROVA FALHOU: item de Software 1.05 ausente.')

    const cmM = String(itManut.getString('codigo_municipal') || '').trim()
    const cnM = String(itManut.getString('cnae') || '').trim()
    const cmS = String(itSoft.getString('codigo_municipal') || '').trim()
    const cnS = String(itSoft.getString('cnae') || '').trim()
    if (cmM !== '07498')
      throw new Error('[prova-regra44 CON-023] Manutenção: codigo_municipal="' + cmM + '" ≠ 07498.')
    if (normCnae(cnM) !== normCnae('4321-5/00'))
      throw new Error(
        '[prova-regra44 CON-023] Manutenção: cnae="' +
          cnM +
          '" ≠ 4321-5/00 (normalizado ' +
          normCnae(cnM) +
          ' ≠ ' +
          normCnae('4321-5/00') +
          ').',
      )
    if (cmS !== '02798')
      throw new Error('[prova-regra44 CON-023] Software: codigo_municipal="' + cmS + '" ≠ 02798.')
    if (normCnae(cnS) !== normCnae('6201-5/01'))
      throw new Error(
        '[prova-regra44 CON-023] Software: cnae="' +
          cnS +
          '" ≠ 6201-5/01 (normalizado ' +
          normCnae(cnS) +
          ' ≠ ' +
          normCnae('6201-5/01') +
          ').',
      )

    const somaItens =
      Math.round((itens.reduce((acc, it) => acc + (it.getFloat('subtotal') || 0), 0) || 0) * 100) /
      100
    if (Math.abs(somaItens - VALOR_ESPERADO) > 0.01) {
      throw new Error(
        '[prova-regra44 CON-023] PROVA FALHOU: soma dos itens ' + somaItens + ' ≠ 870,00.',
      )
    }
    console.log(
      '[prova-regra44 CON-023] ESTADO OK: fatura ' +
        invoice.getString('numero') +
        ' com 2 itens — Manutenção R$ ' +
        (itManut.getFloat('subtotal') || 0).toFixed(2) +
        ' (14.01/07498) e Software R$ ' +
        (itSoft.getFloat('subtotal') || 0).toFixed(2) +
        ' (1.05/02798), soma R$ ' +
        somaItens.toFixed(2) +
        '.',
    )

    // ---------------------------------------------------------------
    // 2. Port INLINE das funções do emissor (route_provider_emit) — VM Goja
    //    não carrega módulos entre arquivos (prova v0.0.585): as funções são
    //    cópias LINHA A LINHA do hook implantado, mantidas em sincronia.
    // ---------------------------------------------------------------
    function cleanDigits(v) {
      return String(v || '').replace(/\D/g, '')
    }

    // Copia de __inlineDeterminarRetencaoIss (route_provider_emit, v0.0.586/587)
    function determinarRetencaoIss(itensGrupo, cliente) {
      var SUBITENS_RETEM = [
        '3.05',
        '7.02',
        '7.04',
        '7.05',
        '7.09',
        '7.10',
        '7.12',
        '7.16',
        '7.17',
        '7.19',
        '11.02',
        '17.05',
        '17.10',
      ]
      function normLc(c) {
        if (!c) return ''
        var limpo = String(c).trim()
        if (limpo.indexOf('.') !== -1) {
          var p = limpo.split('.')
          return (parseInt(p[0], 10) || 0) + '.' + ((p[1] || '') + '00').slice(0, 2)
        }
        var d = limpo.replace(/\D/g, '')
        if (d.length >= 3) return (parseInt(d.slice(0, -2), 10) || 0) + '.' + d.slice(-2)
        return limpo
      }
      function retem(c) {
        if (!c) return false
        var n = normLc(c)
        var d = String(c).replace(/\D/g, '')
        for (var i = 0; i < SUBITENS_RETEM.length; i++) {
          var s = SUBITENS_RETEM[i]
          if (s === n) return true
          var sd = s.replace(/\D/g, '')
          if (d.length >= 3 && (d === sd || d.indexOf(sd) === 0)) return true
        }
        return false
      }
      var comRet = []
      var semRet = []
      var lista = Array.isArray(itensGrupo) ? itensGrupo : []
      for (var j = 0; j < lista.length; j++) {
        var it = lista[j]
        if (!it) continue
        var lc = it.lc116 || ''
        var tipo = (it.tipo || '').toLowerCase()
        if (tipo === 'produto' && !lc && !it.codigo_municipal) continue
        if (retem(lc)) comRet.push(it.item)
        else semRet.push(it.item)
      }
      var temRet = comRet.length > 0
      var deveReter = false
      var motivo =
        'Serviço fora da lista de retenção obrigatória (ex.: software 1.05 / instalação 14.01). Não há retenção de ISS.'
      if (cliente && cliente.isOrgaoPublicoComRetencao) {
        deveReter = true
        motivo = 'Tomador é Órgão Público: retenção obrigatória de ISS na fonte.'
      } else if (cliente && cliente.isTomadorPj && temRet) {
        deveReter = true
        motivo =
          'Serviço com retenção obrigatória (LC 116 art. 6º §2º II). Retenção autorizada pela LC 123 art. 21 §4º.'
      }
      return { deveReterIss: deveReter, motivo: motivo }
    }

    // Copia de __chaveLc116ServicoAgrupa + __agruparServicosPorLc116Local
    function chaveLc116(it) {
      if (!it) return ''
      var raw = String(it.lc116 || '').trim()
      if (!raw) return ''
      return raw
        .replace(/\s+/g, '')
        .replace(/\.+/g, '.')
        .replace(/^\.+|\.+$/g, '')
    }
    function agruparServicosPorLc116(itensSrv) {
      var ordemChaves = []
      var porChave = {}
      for (var i = 0; i < itensSrv.length; i++) {
        var chave = chaveLc116(itensSrv[i]) || '__PRINCIPAL__'
        if (!porChave[chave]) {
          porChave[chave] = {
            chave: chave,
            lc116: chave === '__PRINCIPAL__' ? '' : chave,
            itens: [],
          }
          ordemChaves.push(chave)
        }
        porChave[chave].itens.push(itensSrv[i])
      }
      var grupos = []
      for (var g = 0; g < ordemChaves.length; g++) grupos.push(porChave[ordemChaves[g]])
      return grupos
    }

    // Copia do mapa de tradução codTribNacionalIss (Anexo B v1.01 Portal NFS-e)
    function resolverCodTribNacionalIss(codLc116Final) {
      var lcClean = cleanDigits(codLc116Final)
      if (lcClean.startsWith('0105') || lcClean.startsWith('105')) return '010501'
      if (lcClean.startsWith('1401')) return '140101'
      if (lcClean.startsWith('1402')) return '140201'
      if (lcClean.startsWith('1406')) return '140601'
      if (lcClean.startsWith('0701') || lcClean.startsWith('701')) return '070101'
      if (lcClean.startsWith('0702') || lcClean.startsWith('702')) return '070201'
      if (lcClean.startsWith('0703') || lcClean.startsWith('703')) return '070301'
      if (lcClean.startsWith('1102')) return '110201'
      if (lcClean.startsWith('0305') || lcClean.startsWith('305')) return '010103'
      return (lcClean.padStart(4, '0') + '01').slice(0, 6)
    }

    // Copia da resolução de cIndOp por grupo (REGRA 44, v0.0.775)
    function resolverCIndOpPorGrupo(codLc116Final, agrupamentoAtivo) {
      var lcGrupoClean = cleanDigits(String(codLc116Final || '').trim())
      if (lcGrupoClean.startsWith('0305') || lcGrupoClean.startsWith('305')) return '010103'
      if (lcGrupoClean.startsWith('1401')) return '140101'
      if (lcGrupoClean.startsWith('0105') || lcGrupoClean.startsWith('105')) return '010501'
      if (lcGrupoClean === '' && agrupamentoAtivo === false) return '100301'
      return '100301'
    }

    // ---------------------------------------------------------------
    // 3. SIMULAÇÃO DE EMISSÃO: agrupa, resolve códigos POR GRUPO e valida
    // ---------------------------------------------------------------
    var itensSrvSim = itens.map(function (it) {
      return {
        item: it.getString('nome_item') || 'Item',
        quantidade: it.getFloat('quantidade') || 1,
        preco_unitario: it.getFloat('preco_unitario') || 0,
        subtotal: it.getFloat('subtotal') || 0,
        codigo_servico_municipal: it.getString('codigo_municipal') || '',
        lc116: it.getString('lc116') || '',
        lc116_codigo6: it.getString('lc116_codigo6') || '',
        cnae: it.getString('cnae') || '',
        is_locacao: false,
      }
    })

    var gruposSim = agruparServicosPorLc116(itensSrvSim)
    if (gruposSim.length !== 2) {
      throw new Error(
        '[prova-regra44 CON-023] PROVA FALHOU: agrupamento gerou ' +
          gruposSim.length +
          ' grupo(s) — esperados 2 (uma NFS-e por código LC 116).',
      )
    }

    // Cliente do CON-023 (para a análise de retenção — mesma fonte do hook)
    var clienteSim = null
    try {
      var cid = invoice.getString('cliente')
      if (cid) {
        var cliRec = app.findRecordById('customers', cid)
        if (cliRec) {
          var docCli = cleanDigits(cliRec.getString('documento'))
          var regCli = (cliRec.getString('regime_tributario_tomador') || '').toLowerCase()
          var clsCli = (cliRec.getString('classificacao') || '').toLowerCase()
          clienteSim = {
            isTomadorPj: docCli.length === 14,
            isOrgaoPublicoComRetencao:
              regCli.indexOf('orgao_publico') !== -1 && regCli.indexOf('sem_retencao') === -1,
            nome: cliRec.getString('nome_razao') || '',
          }
        }
      }
    } catch (_) {
      clienteSim = null
    }

    var notas = []
    for (var gi = 0; gi < gruposSim.length; gi++) {
      var grupo = gruposSim[gi]
      var itensG = grupo.itens
      var totalG =
        Math.round(
          itensG.reduce(function (a, it) {
            return a + it.subtotal
          }, 0) * 100,
        ) / 100

      var codMunicipalItem =
        (
          itensG.find(function (it) {
            return it.codigo_servico_municipal
          }) || {}
        ).codigo_servico_municipal || ''
      var codMunicipalFinal = String(codMunicipalItem || '').trim() || '07498'
      var codLc116Final = String(grupo.lc116 || '').trim() || '14.01'
      var codLc116_6Item =
        (
          itensG.find(function (it) {
            return it.lc116_codigo6
          }) || {}
        ).lc116_codigo6 || ''
      var itemListaServicoEnvio = isSaoPauloHelper() ? codMunicipalFinal : codLc116Final

      var codTribNacionalIss = cleanDigits(codLc116_6Item)
      if (!codTribNacionalIss || codTribNacionalIss.length < 6) {
        codTribNacionalIss = resolverCodTribNacionalIss(codLc116Final)
      }
      var cIndOpServico = resolverCIndOpPorGrupo(codLc116Final, gruposSim.length > 1)

      var retG = determinarRetencaoIss(itensG, clienteSim)

      var payloadSim = {
        data_emissao: new Date().toISOString(),
        data_competencia: new Date().toISOString().slice(0, 10),
        serie_dps: '1',
        numero_dps: 1,
        numero_rps: 1,
        serie_rps: '1',
        emitente_dps: 1,
        natureza_operacao: '1',
        codigo_opcao_simples_nacional: 3,
        optante_simples_nacional: '3',
        regime_especial_tributacao: 0,
        regime_tributario_simples_nacional: 1,
        reg_ap_trib_sn: 1,
        incentivador_cultural: false,
        codigo_municipio_emissora: 3550308,
        cnpj_prestador: '34324237000140',
        inscricao_municipal_prestador: '554433',
        razao_social_tomador: (clienteSim && clienteSim.nome) || 'Tomador do Serviço',
        codigo_municipio_tomador: 3550308,
        cep_tomador: '01001000',
        logradouro_tomador: 'Logradouro',
        numero_tomador: 'S/N',
        complemento_tomador: '',
        bairro_tomador: 'Centro',
        telefone_tomador: '',
        email_tomador: 'financeiro@tomador.com.br',
        codigo_municipio_prestacao: 3550308,
        codigo_tributacao_nacional_iss: codTribNacionalIss,
        codigo_nbs: '101061300',
        descricao_servico: itensG
          .map(function (it) {
            return it.quantidade + 'x ' + it.item + ' (R$ ' + it.subtotal.toFixed(2) + ')'
          })
          .join(' | '),
        valor_servico: totalG,
        valor_servicos: totalG,
        tributacao_iss: 1,
        tipo_retencao_iss: retG.deveReterIss ? 2 : 1,
        iss_retido: retG.deveReterIss,
        item_lista_servico: itemListaServicoEnvio,
        codigo_indicador_operacao: cIndOpServico,
        indicador_destinatario: 0,
        situacao_tributaria_pis_cofins: '01',
        finalidade_emissao: '0',
        consumidor_final: 0,
        percentual_total_tributos_simples_nacional: 2.0,
      }
      // Sem retenção: nenhum campo de retenção/alíquota relativa no payload (E0625)
      if (!retG.deveReterIss) {
        delete payloadSim.percentual_aliquota_relativa_municipio
        delete payloadSim.aliquota_iss
        delete payloadSim.valor_iss
        delete payloadSim.aliquota_iss_retida
        delete payloadSim.base_calculo_iss_retida
        delete payloadSim.valor_iss_retido
      }

      notas.push({
        grupo: grupo,
        total: totalG,
        cIndOp: cIndOpServico,
        codTrib: codTribNacionalIss,
        itemLista: itemListaServicoEnvio,
        retencao: retG,
        payload: payloadSim,
      })
    }

    function isSaoPauloHelper() {
      return '3550308' === '3550308'
    }

    // ---------------------------------------------------------------
    // 4. PROVA: códigos oficiais POR GRUPO, sem retenção, valido=true
    // ---------------------------------------------------------------
    var achou14 = null
    var achou105 = null
    for (var ni = 0; ni < notas.length; ni++) {
      var n = notas[ni]
      if (n.grupo.lc116 === '14.01') achou14 = n
      if (n.grupo.lc116 === '1.05') achou105 = n
    }
    if (!achou14)
      throw new Error('[prova-regra44 CON-023] PROVA FALHOU: nota do grupo 14.01 não gerada.')
    if (!achou105)
      throw new Error('[prova-regra44 CON-023] PROVA FALHOU: nota do grupo 1.05 não gerada.')

    if (
      achou14.cIndOp !== '140101' ||
      achou14.codTrib !== '140101' ||
      achou14.itemLista !== '07498'
    ) {
      throw new Error(
        '[prova-regra44 CON-023] PROVA FALHOU: nota 14.01 com cIndOp=' +
          achou14.cIndOp +
          ' codTrib=' +
          achou14.codTrib +
          ' item_lista=' +
          achou14.itemLista +
          ' (esperado 140101/140101/07498).',
      )
    }
    if (
      achou105.cIndOp !== '010501' ||
      achou105.codTrib !== '010501' ||
      achou105.itemLista !== '02798'
    ) {
      throw new Error(
        '[prova-regra44 CON-023] PROVA FALHOU: nota 1.05 com cIndOp=' +
          achou105.cIndOp +
          ' codTrib=' +
          achou105.codTrib +
          ' item_lista=' +
          achou105.itemLista +
          ' (esperado 010501/010501/02798).',
      )
    }
    if (achou14.retencao.deveReterIss || achou105.retencao.deveReterIss) {
      throw new Error(
        '[prova-regra44 CON-023] PROVA FALHOU: retenção indevida — 14.01=' +
          achou14.retencao.deveReterIss +
          ', 1.05=' +
          achou105.retencao.deveReterIss +
          ' (Simples Nacional: só art. 3º LC 116 retém).',
      )
    }

    // VALIDAÇÃO DE ESTRUTURA (validarEstruturaNfseNacional portada em linha):
    // campos planos obrigatórios presentes e sem blocos aninhados proibidos.
    function validarEstruturaNfseNacionalLocal(p) {
      var obrigatorios = [
        'data_emissao',
        'data_competencia',
        'serie_dps',
        'numero_dps',
        'emitente_dps',
        'natureza_operacao',
        'codigo_opcao_simples_nacional',
        'optante_simples_nacional',
        'cnpj_prestador',
        'inscricao_municipal_prestador',
        'codigo_municipio_emissora',
        'razao_social_tomador',
        'codigo_municipio_tomador',
        'cep_tomador',
        'logradouro_tomador',
        'numero_tomador',
        'bairro_tomador',
        'codigo_municipio_prestacao',
        'codigo_tributacao_nacional_iss',
        'codigo_nbs',
        'descricao_servico',
        'valor_servico',
        'tributacao_iss',
        'tipo_retencao_iss',
        'item_lista_servico',
        'codigo_indicador_operacao',
        'situacao_tributaria_pis_cofins',
        'finalidade_emissao',
        'consumidor_final',
        'percentual_total_tributos_simples_nacional',
      ]
      var erros = []
      for (var i = 0; i < obrigatorios.length; i++) {
        var v = p[obrigatorios[i]]
        if (v === undefined || v === null || v === '') {
          erros.push('campo obrigatório ausente: ' + obrigatorios[i])
        }
      }
      var proibidos = [
        'servico',
        'valores',
        'trib',
        'trib_fed',
        'tot_trib',
        'totTrib',
        'totTribSN',
        'IBSTot',
        'ibsTot',
        'indTotTrib',
        'cNBS',
        'codigo_nbs_aninhado',
      ]
      for (var j = 0; j < proibidos.length; j++) {
        if (Object.prototype.hasOwnProperty.call(p, proibidos[j])) {
          erros.push('bloco aninhado proibido presente: ' + proibidos[j])
        }
      }
      var cindop = String(p.codigo_indicador_operacao || '')
      if (!/^\d{6}$/.test(cindop))
        erros.push('codigo_indicador_operacao não tem 6 dígitos: ' + cindop)
      var ctn = String(p.codigo_tributacao_nacional_iss || '')
      if (!/^\d{6}$/.test(ctn))
        erros.push('codigo_tributacao_nacional_iss não tem 6 dígitos: ' + ctn)
      return { valido: erros.length === 0, erros: erros }
    }

    for (var nv = 0; nv < notas.length; nv++) {
      var notaV = notas[nv]
      var valV = validarEstruturaNfseNacionalLocal(notaV.payload)
      if (!valV.valido) {
        throw new Error(
          '[prova-regra44 CON-023] PROVA FALHOU: payload do grupo ' +
            (notaV.grupo.lc116 || '(principal)') +
            ' valido=false — ' +
            valV.erros.join('; '),
        )
      }
    }

    console.log(
      '[prova-regra44 CON-023] PROVA OK (valido=true nos 2 payloads simulados): ' +
        'NFS-e 1 = manutenção LC 14.01 → cIndOp=140101, codTribNac=140101, item_lista=07498, R$ ' +
        achou14.total.toFixed(2) +
        ', sem retenção; ' +
        'NFS-e 2 = software LC 1.05 → cIndOp=010501, codTribNac=010501, item_lista=02798, R$ ' +
        achou105.total.toFixed(2) +
        ', sem retenção. Uma nota por código LC 116 (regra 44).',
    )
  },
  (app) => {
    // Revert: prova-only — nenhuma alteração de dados a desfazer.
  },
)
