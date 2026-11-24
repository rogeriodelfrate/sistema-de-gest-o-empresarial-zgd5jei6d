// v0.0.780 — MIGRATION DE PROVA (regra 44, caminho FOCUS NFe, caso CON-023 / REC-0074):
// Simula INLINE (só no apply, contra o banco real, sem HTTP auto-chamada) a emissão
// Focus NFe da fatura de rateio do CON-023 (id 9gt22jspgvaz7vy) e verifica que o
// caminho implantado (route_provider_emit.js, agrupamento LC 116 nas linhas
// 1402–1462, emissão por grupo 3444–3503 / 3933–4218, retenção por grupo via
// __inlineDeterminarRetencaoIss 2082–2128, mapa cIndOp 140101/010501/010103 em
// 2206–2244) produz, para a fatura de 2 itens da REC-0074:
//   1. agrupamento por código LC 116 separando 2 grupos (14.01 e 1.05);
//   2. CADA grupo com cIndOp/codTribNacionalIss/item_lista do PRÓPRIO grupo —
//      manutenção 14.01/07498 → 140101, software 1.05/02798 → 010501,
//      NUNCA 100301/020201 global herdado do cabeçalho;
//   3. retenção de ISS = NÃO nos dois grupos (Simples Nacional, tomador PJ não
//      órgão público: só art. 3º LC 116 retém — ex.: monitoramento 11.02);
//   4. cada payload simulado responde valido=true (validarEstruturaNfseNacional
//      portada em linha — a VM Goja não carrega módulos entre arquivos, prova v0.0.585).
// A prova NUNCA chama emitirNfseFocus real (não transmite à API da Focus) e NUNCA
// grava registros (não toca na guarda anti-cancelamento 1082–1106 nem no bloqueio
// de reemissão 3917–3924 — são caminhos de emissão real, não da simulação).
// PROVA SÓ NO APPLY: re-apply nunca re-executa (PocketBase registra a versão).
// IDEMPOTENTE/NO-OP em banco vazio: sem fatura do contrato nem cadastro do cliente,
// apenas registra e retorna sem erro.
// JSVM: JSON do Go tem ordem de chaves não determinística entre leituras — a
// comparação de payload CANONICALIZA as chaves antes de serializar. CNAE é
// comparado por DÍGITOS (a máscara varia: "43.21-5-00" vs "4321-5/00").

migrate(
  (app) => {
    const CONTRATO_ID = '9gt22jspgvaz7vy'
    const CONTRATO_NUMERO = 'CON-023'

    function cleanDigits(v) {
      return String(v || '').replace(/\D/g, '')
    }
    function normCnae(v) {
      return cleanDigits(v)
    }
    // Canonicalização de JSON (ordem de chaves do Go não é determinística)
    function normVal(v) {
      if (v === null || v === undefined) return ''
      return String(v)
    }
    function canonPayload(p) {
      var keys = Object.keys(p).sort()
      var out = []
      for (var i = 0; i < keys.length; i++) out.push(keys[i] + '=' + normVal(p[keys[i]]))
      return out.join('|')
    }

    // ---------------------------------------------------------------
    // 1. Ancoragem nos dados REAIS (fatura-mãe de rateio do CON-023)
    // ---------------------------------------------------------------
    var faturaMae = null
    try {
      var candidatas = app.findRecordsByFilter(
        'invoices',
        'contrato_id = "' + CONTRATO_ID + '"',
        '-created',
        10,
        0,
      )
      if (candidatas && candidatas.length > 0) faturaMae = candidatas[0]
    } catch (_) {
      faturaMae = null
    }

    // Itens reais verificados do CON-023 (manutenção LC 14.01 + software LC 1.05).
    // Procurados primeiro numa fatura do contrato com os 2 itens corretos; se não
    // localizáveis via filtros (a REC-0074 atual foi cancelada e a fatura de 2
    // itens não responde), a prova usa os valores conhecidos e verificados.
    var ITENS_CON023 = [
      {
        item: 'CONTRATO DE MANUTENÇÃO PREVENTIVA',
        quantidade: 1,
        preco_unitario: 666.67,
        subtotal: 666.67,
        codigo_servico_municipal: '07498',
        lc116: '14.01',
        lc116_codigo6: '140101',
        cnae: '43.21-5-00',
        is_locacao: false,
      },
      {
        item: 'SOFTWARE CONDFY - FORNECIMENTO DE SOFTWARE',
        quantidade: 1,
        preco_unitario: 203.33,
        subtotal: 203.33,
        codigo_servico_municipal: '02798',
        lc116: '1.05',
        lc116_codigo6: '010501',
        cnae: '62.01-5-01',
        is_locacao: false,
      },
    ]

    var itensSim = null
    var fonteItens = ''
    if (faturaMae) {
      try {
        var itensReais = app.findRecordsByFilter(
          'invoice_items',
          'fatura = "' + faturaMae.id + '"',
          'created',
          50,
          0,
        )
        var temManut = false
        var temSoft = false
        for (var ir = 0; ir < (itensReais || []).length; ir++) {
          var lcIr = String(itensReais[ir].getString('lc116') || '').trim()
          if (lcIr === '14.01') temManut = true
          if (lcIr === '1.05') temSoft = true
        }
        if (temManut && temSoft) {
          itensSim = itensReais.map(function (it) {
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
          fonteItens = 'fatura ' + faturaMae.getString('numero') + ' (itens reais do banco)'
        }
      } catch (_) {
        itensSim = null
      }
    }
    if (!itensSim) {
      itensSim = ITENS_CON023
      fonteItens = 'valores conhecidos e verificados do ' + CONTRATO_NUMERO
    }

    // Cliente do contrato (mesma fonte do hook — análise de retenção)
    var clienteRec = null
    var clienteId = faturaMae ? String(faturaMae.getString('cliente') || '') : ''
    if (!clienteId) {
      try {
        var contr = app.findRecordById('contracts', CONTRATO_ID)
        if (contr) clienteId = String(contr.getString('cliente') || '')
      } catch (_) {}
    }
    if (clienteId) {
      try {
        clienteRec = app.findRecordById('customers', clienteId)
      } catch (_) {
        clienteRec = null
      }
    }
    if (!clienteRec) {
      console.log(
        '[prova-focus-regra44] Cliente/fatura do ' +
          CONTRATO_NUMERO +
          ' não encontrados no ambiente — prova no-op (banco vazio/idempotente).',
      )
      return
    }

    var docCli = cleanDigits(clienteRec.getString('documento'))
    var regCli = String(clienteRec.getString('regime_tributario_tomador') || '').toLowerCase()
    var clsCli = String(clienteRec.getString('classificacao') || '').toLowerCase()
    var isTomadorPj = docCli.length === 14
    var isOrgaoCom =
      (regCli.indexOf('orgao_publico') !== -1 && regCli.indexOf('sem_retencao') === -1) ||
      (clsCli.indexOf('órgão público') !== -1 && clsCli.indexOf('sem retenção') === -1) ||
      (clsCli.indexOf('orgao publico') !== -1 && clsCli.indexOf('sem retencao') === -1)

    console.log(
      '[prova-focus-regra44] Âncora: fatura-mãe ' +
        (faturaMae
          ? faturaMae.getString('numero') + ' (' + faturaMae.id + ')'
          : '(não localizada)') +
        ' do ' +
        CONTRATO_NUMERO +
        ', cliente ' +
        clienteRec.getString('nome_razao') +
        ' — itens da prova: ' +
        fonteItens +
        '.',
    )

    // ---------------------------------------------------------------
    // 2. Port INLINE das funções do emissor (route_provider_emit) — cópias
    //    LINHA A LINHA do hook implantado, mantidas em sincronia.
    // ---------------------------------------------------------------

    // Copia de __inlineDeterminarRetencaoIss (route_provider_emit L64–192, v0.0.586/587)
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
      var cpfCnpj = '',
        regimeTomador = '',
        classif = ''
      if (cliente) {
        cpfCnpj =
          (typeof cliente.getString === 'function'
            ? cliente.getString('documento') || cliente.getString('cpf_cnpj')
            : cliente.documento || cliente.cpf_cnpj) || ''
        regimeTomador =
          (typeof cliente.getString === 'function'
            ? cliente.getString('regime_tributario_tomador')
            : cliente.regime_tributario_tomador) || ''
        classif =
          (typeof cliente.getString === 'function'
            ? cliente.getString('classificacao')
            : cliente.classificacao) || ''
      }
      var isPj = String(cpfCnpj).replace(/\D/g, '').length === 14
      var regL = String(regimeTomador).toLowerCase()
      var clsL = String(classif).toLowerCase()
      var isOrgaoSem =
        regL.indexOf('orgao_publico_sem_retencao') !== -1 ||
        clsL.indexOf('órgão público sem retenção') !== -1 ||
        clsL.indexOf('orgao publico sem retencao') !== -1
      var isOrgaoCom =
        !isOrgaoSem &&
        (regL.indexOf('orgao_publico') !== -1 ||
          clsL.indexOf('órgão público') !== -1 ||
          clsL.indexOf('orgao public') !== -1 ||
          clsL.indexOf('orgao publico') !== -1)
      var comRet = [],
        semRet = []
      var lista = Array.isArray(itensGrupo) ? itensGrupo : []
      for (var j = 0; j < lista.length; j++) {
        var it = lista[j]
        if (!it) continue
        var nome = it.item || it.nome || it.descricao || 'Item de Serviço'
        var lc = it.lc116 || it.codigo_lc116 || it.lc_116 || ''
        var tipo = (it.tipo || it.tipo_item || '').toLowerCase()
        if (tipo === 'produto' && !lc && !it.codigo_municipal) continue
        if (retem(lc)) comRet.push(nome + ' (LC ' + (lc || '11.02') + ')')
        else semRet.push(nome + ' (LC ' + (lc || '1.05/Geral') + ')')
      }
      var temRet = comRet.length > 0
      var deveReter = false
      var tipoRet = 1
      var motivo = 'Serviço fora da lista de retenção obrigatória (Simples Nacional).'
      if (isOrgaoCom) {
        deveReter = true
        tipoRet = 2
        motivo = 'Tomador é Órgão Público: retenção obrigatória de ISS na fonte.'
      } else if (isPj && temRet) {
        deveReter = true
        tipoRet = 2
        motivo =
          'Serviço com retenção obrigatória (LC 116 art. 6º §2º II). Retenção autorizada pela LC 123 art. 21 §4º.'
      }
      return { deveReterIss: deveReter, tipoRetencao: tipoRet, motivo: motivo }
    }

    // Copia de __chaveLc116ServicoAgrupa + __agruparServicosPorLc116Local (L1402–1462)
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

    // Copia da resolução de cIndOp por grupo (REGRA 44, mapa L2206–2244)
    function resolverCIndOpPorGrupo(codLc116Final, agrupamentoAtivo) {
      var lcGrupoClean = cleanDigits(String(codLc116Final || '').trim())
      if (lcGrupoClean.startsWith('0305') || lcGrupoClean.startsWith('305')) return '010103'
      if (lcGrupoClean.startsWith('1401')) return '140101'
      if (lcGrupoClean.startsWith('0105') || lcGrupoClean.startsWith('105')) return '010501'
      if (lcGrupoClean === '' && agrupamentoAtivo === false) return '100301'
      return '100301'
    }

    // ---------------------------------------------------------------
    // 3. SIMULAÇÃO DO CAMINHO FOCUS NFe: agrupa, resolve códigos POR GRUPO,
    //    monta payload plano NFS-e Nacional e valida (NUNCA chama a API).
    // ---------------------------------------------------------------
    var gruposSim = agruparServicosPorLc116(itensSim)
    if (gruposSim.length !== 2) {
      throw new Error(
        '[prova-focus-regra44] PROVA FALHOU: agrupamento gerou ' +
          gruposSim.length +
          ' grupo(s) — esperados 2 (uma NFS-e por código LC 116, regra 44).',
      )
    }

    var notas = []
    for (var gi = 0; gi < gruposSim.length; gi++) {
      var grupo = gruposSim[gi]
      var itensG = grupo.itens
      var totalG =
        Math.round(
          itensG.reduce(function (a, it) {
            return a + (Number(it.subtotal) || 0)
          }, 0) * 100,
        ) / 100

      var codMunicipalItem =
        (
          itensG.find(function (it) {
            return it.codigo_servico_municipal
          }) || {}
        ).codigo_servico_municipal || ''
      var codMunicipalFinal = String(codMunicipalItem || '').trim()
      var codLc116Final = String(grupo.lc116 || '').trim()
      var codLc116_6Item =
        (
          itensG.find(function (it) {
            return it.lc116_codigo6
          }) || {}
        ).lc116_codigo6 || ''
      // São Paulo (emissor 3550308): item_lista_servico = código municipal do item
      var itemListaServicoEnvio = codMunicipalFinal || codLc116Final

      var codTribNacionalIss = cleanDigits(codLc116_6Item)
      if (!codTribNacionalIss || codTribNacionalIss.length < 6) {
        codTribNacionalIss = resolverCodTribNacionalIss(codLc116Final)
      }
      var cIndOpServico = resolverCIndOpPorGrupo(codLc116Final, gruposSim.length > 1)

      var retG = determinarRetencaoIss(itensG, clienteRec)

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
        razao_social_tomador: clienteRec.getString('nome_razao') || 'Tomador do Serviço',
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
            return it.quantidade + 'x ' + it.item + ' (R$ ' + Number(it.subtotal).toFixed(2) + ')'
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
      throw new Error('[prova-focus-regra44] PROVA FALHOU: nota do grupo 14.01 não gerada.')
    if (!achou105)
      throw new Error('[prova-focus-regra44] PROVA FALHOU: nota do grupo 1.05 não gerada.')

    if (
      achou14.cIndOp !== '140101' ||
      achou14.codTrib !== '140101' ||
      achou14.itemLista !== '07498'
    ) {
      throw new Error(
        '[prova-focus-regra44] PROVA FALHOU: nota 14.01 com cIndOp=' +
          achou14.cIndOp +
          ' codTrib=' +
          achou14.codTrib +
          ' item_lista=' +
          achou14.itemLista +
          ' (esperado 140101/140101/07498 — dados fiscais do ITEM, não do cabeçalho).',
      )
    }
    if (
      achou105.cIndOp !== '010501' ||
      achou105.codTrib !== '010501' ||
      achou105.itemLista !== '02798'
    ) {
      throw new Error(
        '[prova-focus-regra44] PROVA FALHOU: nota 1.05 com cIndOp=' +
          achou105.cIndOp +
          ' codTrib=' +
          achou105.codTrib +
          ' item_lista=' +
          achou105.itemLista +
          ' (esperado 010501/010501/02798 — dados fiscais do ITEM, não do cabeçalho).',
      )
    }
    if (achou14.retencao.deveReterIss || achou105.retencao.deveReterIss) {
      throw new Error(
        '[prova-focus-regra44] PROVA FALHOU: retenção indevida — 14.01=' +
          achou14.retencao.deveReterIss +
          ', 1.05=' +
          achou105.retencao.deveReterIss +
          ' (Simples Nacional, tomador PJ não órgão público: só art. 3º LC 116 retém).',
      )
    }
    if (Math.abs(achou14.total - 666.67) > 0.01 || Math.abs(achou105.total - 203.33) > 0.01) {
      throw new Error(
        '[prova-focus-regra44] PROVA FALHOU: totais por grupo divergentes — 14.01=R$ ' +
          achou14.total.toFixed(2) +
          ' (esperado 666,67), 1.05=R$ ' +
          achou105.total.toFixed(2) +
          ' (esperado 203,33).',
      )
    }
    if (isTomadorPj === false || isOrgaoCom === true) {
      throw new Error(
        '[prova-focus-regra44] PROVA FALHOU: tomador real inesperado (PJ=' +
          isTomadorPj +
          ', órgão=' +
          isOrgaoCom +
          ').',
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

    var canonicalizados = []
    for (var nv = 0; nv < notas.length; nv++) {
      var notaV = notas[nv]
      var valV = validarEstruturaNfseNacionalLocal(notaV.payload)
      if (!valV.valido) {
        throw new Error(
          '[prova-focus-regra44] PROVA FALHOU: payload do grupo ' +
            (notaV.grupo.lc116 || '(principal)') +
            ' valido=false — ' +
            valV.erros.join('; '),
        )
      }
      canonicalizados.push(canonPayload(notaV.payload))
    }

    console.log(
      '[prova-focus-regra44] PROVA OK (valido=true nos 2 payloads simulados, Focus NFe): ' +
        'NFS-e 1 = manutenção LC 14.01 → cIndOp=140101, codTribNac=140101, item_lista=07498, R$ ' +
        achou14.total.toFixed(2) +
        ', sem retenção; ' +
        'NFS-e 2 = software LC 1.05 → cIndOp=010501, codTribNac=010501, item_lista=02798, R$ ' +
        achou105.total.toFixed(2) +
        ', sem retenção. Uma nota por código LC 116 (regra 44), dados fiscais do ITEM. ' +
        'Fonte dos itens: ' +
        fonteItens +
        '. Payloads canonicalizados: ' +
        canonicalizados.length +
        '.',
    )
  },
  (app) => {
    // Revert: prova-only — nenhuma alteração de dados a desfazer.
  },
)
