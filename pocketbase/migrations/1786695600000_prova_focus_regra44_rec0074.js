// v0.0.783 — MIGRATION DE PROVA (regra 44, caminho FOCUS NFe "só de serviços",
// caso real REC-0074): simula INLINE (só no apply, contra o banco real, sem HTTP
// auto-chamada) a emissão Focus NFe da fatura REC-0074 (id lgv6wzzq6v4pdp2,
// fatura-mãe unipartida de aceite do contrato CON-023, cliente Cond Lapa 2) e
// verifica que o caminho implantado (route_provider_emit.js v0.0.782 — agrupamento
// por código LC 116 ANTES de chamar emitirNfseFocus) produz, com os ITENS REAIS
// lidos do banco (invoice_items.fatura = lgv6wzzq6v4pdp2):
//   ASSERT 1. exatamente 2 grupos por código LC 116 (14.01 e 1.05);
//   ASSERT 2. grupo manutenção deriva cTribNacional/cIndOp 140101 e
//             codigo_municipal 07498;
//   ASSERT 3. grupo software deriva 010501 e codigo_municipal 02798;
//   ASSERT 4. NENHUM grupo com retenção de ISS (prestador Simples Nacional, LC 123
//             art. 21 §4º — só art. 3º da LC 116 admite retenção; 14.01 e 1.05 não são);
//   ASSERT 5. cada payload simulado responde valido=true contra a validação real
//             de estrutura usada na emissão (validarEstruturaNfseNacional portada
//             em linha — a VM Goja não carrega módulos entre arquivos, prova v0.0.585).
// Itens reais verificados no banco (2026-11-24):
//   6vzqzrs8127mgxn — Manutenção Preventiva: lc116 14.01, codigo_municipal 07498,
//     CNAE "43.21-5-00" (formato do cadastro), R$ 666,67; lc116_codigo6 VAZIO no
//     registro → o código de 6 dígitos é derivado do grupo (como o hook faz).
//   5v81i6tpzh7a96n — Software Condfy: lc116 1.05, codigo_municipal 02798,
//     CNAE "62.01-5-01", R$ 203,33; lc116_codigo6 VAZIO → idem.
// A prova NUNCA chama emitirNfseFocus real (não transmite à API da Focus) e NUNCA
// grava/altera registro (não toca na fatura real pymoia3csqc2fla/lgv6wzzq6v4pdp2 —
// leitura only).
// PROVA SÓ NO APPLY: re-apply nunca re-executa (PocketBase registra a versão).
// IDEMPOTENTE/NO-OP em banco vazio: sem a fatura REC-0074, apenas registra e
// retorna sem erro. Com a fatura presente, TODOS os asserts são obrigatórios —
// qualquer falha ABORTA o apply/deploy.
// JSVM: para multi-select/array usar record.get() + Array.isArray; filtros via
// findRecordsByFilter + .length (nunca app.countRecords). JSON do Go tem ordem de
// chaves não determinística entre leituras — comparação de payload CANONICALIZA as
// chaves antes de serializar. CNAE comparado por DÍGITOS (normCnae): o cadastro
// grava "43.21-5-00" e o formato oficial é "4321-5/00".

migrate(
  (app) => {
    const INVOICE_ID = 'lgv6wzzq6v4pdp2'
    const INVOICE_NUMERO = 'REC-0074'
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
    // 1. Ancoragem nos dados REAIS (fatura REC-0074, id lgv6wzzq6v4pdp2)
    // ---------------------------------------------------------------
    var fatura = null
    try {
      fatura = app.findRecordById('invoices', INVOICE_ID)
    } catch (_) {
      fatura = null
    }
    if (!fatura) {
      console.log(
        '[prova-focus-regra44-rec0074] Fatura ' +
          INVOICE_NUMERO +
          ' (' +
          INVOICE_ID +
          ') não encontrada no ambiente — prova no-op (banco vazio/idempotente).',
      )
      return
    }
    if (String(fatura.getString('contrato_id') || '') !== CONTRATO_ID) {
      throw new Error(
        '[prova-focus-regra44-rec0074] PROVA FALHOU: fatura ' +
          INVOICE_ID +
          ' pertence ao contrato ' +
          String(fatura.getString('contrato_id') || '(vazio)') +
          ' — esperado ' +
          CONTRATO_ID +
          ' (' +
          CONTRATO_NUMERO +
          ').',
      )
    }

    // Itens REAIS da fatura (leitura only — nunca altera registro)
    var itensReais = []
    try {
      itensReais = app.findRecordsByFilter(
        'invoice_items',
        'fatura = "' + INVOICE_ID + '"',
        'created',
        50,
        0,
      )
    } catch (e) {
      throw new Error(
        '[prova-focus-regra44-rec0074] PROVA FALHOU: leitura dos itens da fatura ' +
          INVOICE_ID +
          ' falhou — ' +
          (e && e.message ? e.message : String(e)),
      )
    }
    if (!Array.isArray(itensReais) || itensReais.length < 2) {
      throw new Error(
        '[prova-focus-regra44-rec0074] PROVA FALHOU: fatura ' +
          INVOICE_NUMERO +
          ' tem ' +
          (itensReais || []).length +
          ' item(ns) — esperados os 2 itens reais (14.01 e 1.05).',
      )
    }
    var itensSim = itensReais.map(function (it) {
      var itensJsonRaw = null
      try {
        itensJsonRaw = it.get('itens')
      } catch (_) {
        itensJsonRaw = null
      }
      var lc116 = String(it.getString('lc116') || '').trim()
      var codMun = String(it.getString('codigo_municipal') || '').trim()
      var cod6 = String(it.getString('lc116_codigo6') || '').trim()
      var nome =
        String(it.getString('nome_item') || '').trim() ||
        String(it.getString('nome') || '').trim() ||
        'Item de Serviço'
      var subtotal = it.getFloat('subtotal') || 0
      if (!lc116 || !codMun) {
        throw new Error(
          '[prova-focus-regra44-rec0074] PROVA FALHOU: item "' +
            nome +
            '" sem lc116/codigo_municipal no banco (lc116="' +
            lc116 +
            '", codigo_municipal="' +
            codMun +
            '").',
        )
      }
      return {
        item: nome,
        quantidade: it.getFloat('quantidade') || 1,
        preco_unitario: it.getFloat('preco_unitario') || 0,
        subtotal: subtotal,
        codigo_servico_municipal: codMun,
        lc116: lc116,
        lc116_codigo6: cod6,
        cnae: String(it.getString('cnae') || '').trim(),
        is_locacao: false,
        _raw: itensJsonRaw,
      }
    })

    // ---------------------------------------------------------------
    // 2. Port INLINE das funções do emissor (route_provider_emit) — cópias
    //    LINHA A LINHA do hook implantado (v0.0.782), mantidas em sincronia.
    // ---------------------------------------------------------------

    // Copia de __inlineDeterminarRetencaoIss (retenção por grupo, Simples LC 123 art. 21 §4º)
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

    // Copia de __chaveLc116ServicoAgrupa + __agruparServicosPorLc116Local
    // (o patch v0.0.782 do caminho "só de serviços": agrupa ANTES de emitir)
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

    // Copia da resolução de cIndOp por grupo (REGRA 44, mapa oficial 6 dígitos)
    function resolverCIndOpPorGrupo(codLc116Final, agrupamentoAtivo) {
      var lcGrupoClean = cleanDigits(String(codLc116Final || '').trim())
      if (lcGrupoClean.startsWith('0305') || lcGrupoClean.startsWith('305')) return '010103'
      if (lcGrupoClean.startsWith('1401')) return '140101'
      if (lcGrupoClean.startsWith('0105') || lcGrupoClean.startsWith('105')) return '010501'
      if (lcGrupoClean === '' && agrupamentoAtivo === false) return '100301'
      return '100301'
    }

    // ---------------------------------------------------------------
    // 3. SIMULAÇÃO DO CAMINHO FOCUS NFe (só de serviços): agrupa, resolve
    //    códigos POR GRUPO, monta payload plano NFS-e Nacional e valida
    //    (NUNCA chama a API da Focus, NUNCA grava registro).
    // ---------------------------------------------------------------
    var gruposSim = agruparServicosPorLc116(itensSim)

    // ASSERT 1 — exatamente 2 grupos por código LC 116
    if (gruposSim.length !== 2) {
      var resumo = gruposSim
        .map(function (g) {
          return (g.lc116 || '(principal)') + ' [' + g.itens.length + ' item(ns)]'
        })
        .join(', ')
      throw new Error(
        '[prova-focus-regra44-rec0074] ASSERT 1 FALHOU: agrupamento gerou ' +
          gruposSim.length +
          ' grupo(s) (' +
          resumo +
          ') — esperados EXATAMENTE 2 por código LC 116 (14.01 e 1.05), regra 44.',
      )
    }

    // Cliente real da fatura (tomador: Cond Lapa 2, PJ)
    var clienteRec = null
    var clienteId = String(fatura.getString('cliente') || '')
    if (clienteId) {
      try {
        clienteRec = app.findRecordById('customers', clienteId)
      } catch (_) {
        clienteRec = null
      }
    }
    if (!clienteRec) {
      try {
        var contr = app.findRecordById('contracts', CONTRATO_ID)
        if (contr)
          clienteRec = app.findRecordById('customers', String(contr.getString('cliente') || ''))
      } catch (_) {
        clienteRec = null
      }
    }
    if (!clienteRec) {
      throw new Error(
        '[prova-focus-regra44-rec0074] PROVA FALHOU: cliente da fatura ' +
          INVOICE_NUMERO +
          ' não localizado no banco.',
      )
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
      '[prova-focus-regra44-rec0074] Âncora: fatura ' +
        fatura.getString('numero') +
        ' (' +
        fatura.id +
        ') do ' +
        CONTRATO_NUMERO +
        ', cliente ' +
        clienteRec.getString('nome_razao') +
        ' (PJ=' +
        isTomadorPj +
        ', órgão=' +
        isOrgaoCom +
        ') — ' +
        itensSim.length +
        ' itens REAIS lidos do banco.',
    )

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
    // 4. ASSERTS 2–4: códigos oficiais POR GRUPO, sem retenção
    // ---------------------------------------------------------------
    var achou14 = null
    var achou105 = null
    for (var ni = 0; ni < notas.length; ni++) {
      var n = notas[ni]
      if (n.grupo.lc116 === '14.01') achou14 = n
      if (n.grupo.lc116 === '1.05') achou105 = n
    }
    if (!achou14)
      throw new Error(
        '[prova-focus-regra44-rec0074] ASSERT 2 FALHOU: nota do grupo manutenção (LC 14.01) não gerada a partir dos itens reais.',
      )
    if (!achou105)
      throw new Error(
        '[prova-focus-regra44-rec0074] ASSERT 3 FALHOU: nota do grupo software (LC 1.05) não gerada a partir dos itens reais.',
      )

    if (
      achou14.cIndOp !== '140101' ||
      achou14.codTrib !== '140101' ||
      achou14.itemLista !== '07498'
    ) {
      throw new Error(
        '[prova-focus-regra44-rec0074] ASSERT 2 FALHOU: nota 14.01 com cIndOp=' +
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
        '[prova-focus-regra44-rec0074] ASSERT 3 FALHOU: nota 1.05 com cIndOp=' +
          achou105.cIndOp +
          ' codTrib=' +
          achou105.codTrib +
          ' item_lista=' +
          achou105.itemLista +
          ' (esperado 010501/010501/02798 — dados fiscais do ITEM, não do cabeçalho).',
      )
    }
    // ASSERT 4 — retenção de ISS = NÃO nos dois grupos (Simples Nacional, LC 123 art. 21 §4º)
    if (achou14.retencao.deveReterIss || achou105.retencao.deveReterIss) {
      throw new Error(
        '[prova-focus-regra44-rec0074] ASSERT 4 FALHOU: retenção indevida — 14.01=' +
          achou14.retencao.deveReterIss +
          ', 1.05=' +
          achou105.retencao.deveReterIss +
          ' (Simples Nacional, tomador PJ não órgão público: só art. 3º LC 116 retém).',
      )
    }
    // Consistência com os valores reais da REC-0074
    if (Math.abs(achou14.total - 666.67) > 0.01 || Math.abs(achou105.total - 203.33) > 0.01) {
      throw new Error(
        '[prova-focus-regra44-rec0074] PROVA FALHOU: totais por grupo divergentes dos itens reais — 14.01=R$ ' +
          achou14.total.toFixed(2) +
          ' (esperado 666,67), 1.05=R$ ' +
          achou105.total.toFixed(2) +
          ' (esperado 203,33).',
      )
    }
    if (isTomadorPj === false || isOrgaoCom === true) {
      throw new Error(
        '[prova-focus-regra44-rec0074] PROVA FALHOU: tomador real inesperado (PJ=' +
          isTomadorPj +
          ', órgão=' +
          isOrgaoCom +
          ') — prova vale para o tomador PJ não órgão público.',
      )
    }
    // CNAE dos itens reais conferido por DÍGITOS (cadastro grava "43.21-5-00")
    var cnae14 = itensSim.find(function (it) {
      return it.lc116 === '14.01'
    })
    var cnae105 = itensSim.find(function (it) {
      return it.lc116 === '1.05'
    })
    if (normCnae(cnae14.cnae) !== '4321500' || normCnae(cnae105.cnae) !== '6201501') {
      throw new Error(
        '[prova-focus-regra44-rec0074] PROVA FALHOU: CNAE dos itens reais divergente — 14.01="' +
          cnae14.cnae +
          '" (dígitos ' +
          normCnae(cnae14.cnae) +
          '), 1.05="' +
          cnae105.cnae +
          '" (dígitos ' +
          normCnae(cnae105.cnae) +
          ') — esperado 4321500 / 6201501.',
      )
    }

    // ---------------------------------------------------------------
    // 5. ASSERT 5 — valido=true contra a validação real de estrutura
    //    (validarEstruturaNfseNacional portada em linha)
    // ---------------------------------------------------------------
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
          '[prova-focus-regra44-rec0074] ASSERT 5 FALHOU: payload do grupo ' +
            (notaV.grupo.lc116 || '(principal)') +
            ' valido=false — ' +
            valV.erros.join('; '),
        )
      }
      canonicalizados.push(canonPayload(notaV.payload))
    }

    console.log(
      '[prova-focus-regra44-rec0074] PROVA OK (valido=true nos 2 payloads simulados, caminho FOCUS NFe só de serviços): ' +
        'ASSERT 1 = 2 grupos por LC 116; ' +
        'ASSERT 2 = manutenção LC 14.01 → cIndOp=140101, codTribNac=140101, item_lista=07498, R$ ' +
        achou14.total.toFixed(2) +
        ', sem retenção; ' +
        'ASSERT 3 = software LC 1.05 → cIndOp=010501, codTribNac=010501, item_lista=02798, R$ ' +
        achou105.total.toFixed(2) +
        ', sem retenção; ' +
        'ASSERT 4 = retenção NÃO nos 2 grupos (Simples Nacional, LC 123 art. 21 §4º); ' +
        'ASSERT 5 = valido=true (validarEstruturaNfseNacional). ' +
        'Fonte: itens REAIS da fatura ' +
        fatura.getString('numero') +
        ' (' +
        fatura.id +
        '), cliente ' +
        clienteRec.getString('nome_razao') +
        '. Payloads canonicalizados: ' +
        canonicalizados.length +
        '.',
    )
  },
  (app) => {
    // Revert: prova-only — nenhuma alteração de dados a desfazer.
  },
)
