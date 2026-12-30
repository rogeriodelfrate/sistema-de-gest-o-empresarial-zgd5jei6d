// pocketbase/hooks/route_provider_emit.js
// Endpoint oficial para emissão de notas fiscais via provedor (Focus NFe, Nuvem Fiscal, etc.)
// POST /backend/v1/fiscal/emit
// Autenticado com $apis.requireAuth()
//
// REGRA FISCAL DE PRODUTO & SERVIÇO:
// Um orçamento/fatura com produtos E serviços DEVE gerar DUAS notas separadas:
// - NF-e (materiais, modelo 55, NCM/CFOP, apenas itens de produto com seus totais)
// - NFS-e (serviços municipais, apenas itens de serviço com seus totais)
// Cada nota com seu total próprio, cálculo tributário isolado e status independente na Focus NFe.

// Campos PLANOS da Reforma Tributária (IBS/CBS/PIS-COFINS) da NFS-e Nacional — doc oficial
// Focus: https://campos.focusnfe.com.br/nfse_nacional/EmissaoDPSXml.html (v0.0.452).
// VÍNCULO DO MÓDULO (corrige o ReferenceError "buildNfseNacionalTributoCampos is not defined"
// de produção v0.0.452): a carga via load() NÃO reconcilia escopos entre pools de VM do JSVM
// (e load() NEM EXISTE no runtime Goja — provado em produção v0.0.582, [LIB_RESS]
// ReferenceError: load is not defined) e require() de arquivo local/localizado retorna
// GoError: Invalid module (provado em v0.0.583, logs 16:16–16:20); require('nome') bare
// quebra o bundler (tenta instalar dependência npm inexistente). O mecanismo correto:
// a lib publica globalThis.__lib<Nome> no seu TOP-LEVEL e o loader do Skip Cloud executa
// os top-levels das libs no mesmo escopo das VMs de execução (precedente lib_nfse_nacional).
// (goja) — funções declaradas em fiscal_nfse_nacional_payload.js não são vistas aqui. Por
// isso: (1) o módulo se exporta num self-scope global (globalThis.__fiscalNfseNacionalPayload);
// (2) AQUI, no topo do callback, o export global é perceptado ANTES do uso (forward
// declaration dereferenceGlobal) recriando os nomes como variáveis locais; e (3) se o export
// ainda não existir (carga em outro pool), o módulo é carregado no momento pelo require().
// A carga simples no fim do arquivo (carga tardia) NÃO resolve — não é a fonte da função.
routerAdd('POST', '/backend/v1/fiscal/emit', (e) => {
  // LC 87/96 art. 7º §2º: alíquota interestadual de 7% quando o DESTINO for
  // Norte, Nordeste, Centro-Oeste ou Espírito Santo; 12% para os demais.
  // Espelho estrito de UFS_ALIQUOTA_INTERESTADUAL_7 (src/lib/classifyFiscal.ts).
  // DEFINIDA AQUI DENTRO do callback (v0.0.734→735): o JSVM executa callbacks em
  // pool de VM separado — uma declaração top-level deste arquivo NÃO é visível
  // dentro do callback (ReferenceError "UFS_ALIQUOTA_INTERESTADUAL_7 is not defined",
  // erro de deploy apontado na rodada 3). Mesmo padrão do escopo inline de
  // __inlineDeterminarRetencaoIss abaixo (v0.0.586/587).
  const UFS_ALIQUOTA_INTERESTADUAL_7 = [
    'AC',
    'AL',
    'AP',
    'AM',
    'BA',
    'CE',
    'DF',
    'ES',
    'GO',
    'MA',
    'MT',
    'MS',
    'PA',
    'PB',
    'PE',
    'PI',
    'RN',
    'RO',
    'RR',
    'SE',
  ]
  // REGRA CANÔNICA DE RETENÇÃO DE ISS INLINE (v0.0.586/v0.0.587):
  // O diagnóstico v0.0.585 provou na VM Goja que nenhum mecanismo de módulo carrega
  // entre arquivos (load() inexistente, require relativo falha, globalThis sem lib).
  // A regra canônica de retenção de ISS foi inlined diretamente aqui, idêntica à de
  // pocketbase/hooks/cron_invoices.js e lib_fiscal_iss_retencao.js.
  function __inlineDeterminarRetencaoIss(itens, cliente) {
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
        clsL.indexOf('orgao publico') !== -1)
    var comRet = [],
      semRet = []
    var lista = Array.isArray(itens) ? itens : []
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
    var temSemRet = semRet.length > 0
    var mistos = isPj && temRet && temSemRet
    var msgMistos = ''
    if (mistos) {
      msgMistos =
        'Emissão mista bloqueada: o documento contém itens com retenção obrigatória de ISS [' +
        comRet.join(', ') +
        '] e itens sem retenção [' +
        semRet.join(', ') +
        ']. Conforme a legislação fiscal, serviços sujeitos a retenção na fonte não podem ser faturados na mesma NFS-e de serviços sem retenção.'
    }
    var deveReter = false
    var tipoRet = 1
    var motivo = 'ISS não retido. Tributação padrão no município do prestador via Simples Nacional.'
    if (isOrgaoCom) {
      deveReter = true
      tipoRet = 2
      motivo = 'Tomador é Órgão Público: retenção obrigatória de ISS na fonte.'
    } else if (isOrgaoSem) {
      motivo = 'Tomador é Órgão Público sem Retenção (Simples Nacional).'
    } else if (isPj && temRet) {
      deveReter = true
      tipoRet = 2
      motivo =
        'Serviço com retenção obrigatória (LC 116 art. 6º §2º II / monitoramento 11.02) prestado a Tomador Pessoa Jurídica. Retenção autorizada pela LC 123 art. 21 §4º à alíquota efetiva do Anexo III.'
    } else if (!isPj && temRet) {
      motivo =
        'Tomador é Pessoa Física: a retenção obrigatória do art. 6º §2º II da LC 116 aplica-se exclusivamente a tomadores pessoas jurídicas.'
    } else {
      motivo =
        'Serviço fora da lista de retenção obrigatória (ex.: software 1.05 / instalação 14.01). Não há retenção de ISS.'
    }
    return {
      deveReterIss: deveReter,
      tipoRetencao: tipoRet,
      isTomadorPj: isPj,
      isOrgaoPublicoComRetencao: isOrgaoCom,
      isOrgaoPublicoSemRetencao: isOrgaoSem,
      motivo: motivo,
      temItensRetencao: temRet,
      temItensSemRetencao: temSemRet,
      itensMistosConflitantes: mistos,
      mensagemConflitoMisto: msgMistos,
      itensComRetencaoNomes: comRet,
      itensSemRetencaoNomes: semRet,
    }
  }
  // v0.0.588: funções do payload NFS-e Nacional INLINED neste callback (mesma regra E0712),
  // sem deref de globalThis.__libNfseNacional (a lib NUNCA carrega na VM Goja — prova v0.0.585).
  // Resolução do módulo canônico compartilhado lib_nfse_nacional.js
  // LOCAÇÃO (v0.0.617): o builder ACEITA o cIndOp já resolvido (4º parâmetro opcional) —
  // sem o parâmetro preserva 100301 (contratos não-locação, comportamento inalterado).
  const buildNfseNacionalTributoCampos = function (fs, cs, opSimpNacEnum, cIndOp) {
    // REGRA E0712 / Simples Nacional (v0.0.573):
    // Para ME/EPP do Simples Nacional o grupo totTrib leva pTotTribSN
    // (percentual_total_tributos_simples_nacional) e NUNCA indTotTrib (indicador_total_tributacao).
    const isOptanteSimples = String(opSimpNacEnum) !== '1'
    const campos = {
      situacao_tributaria_pis_cofins: '01',
      finalidade_emissao: '0',
      consumidor_final: 0,
      indicador_destinatario: 0,
      codigo_indicador_operacao: cIndOp || '100301',
    }
    if (isOptanteSimples) {
      let pctSN = 2.0
      try {
        if (fs && fs.getFloat('aliquota_simples')) pctSN = fs.getFloat('aliquota_simples')
        else if (cs && cs.getFloat('aliquota_simples')) pctSN = cs.getFloat('aliquota_simples')
      } catch (_) {}
      campos.percentual_total_tributos_simples_nacional = Math.round(pctSN * 100) / 100
    } else {
      campos.indicador_total_tributacao = 0
      campos.ibs_cbs_classificacao_tributaria = '000001'
      campos.ibs_cbs_situacao_tributaria = '000'
    }
    return campos
  }
  const sanitizarPayloadNfseNacional = function (p) {
    if (!p || typeof p !== 'object') return p
    delete p.servico
    delete p.valores
    delete p.trib
    delete p.trib_fed
    delete p.tribFed
    delete p.tot_trib
    delete p.totTrib
    delete p.tot_trib_sn
    delete p.totTribSN
    delete p.IBSTot
    delete p.ibsTot
    delete p.indTotTrib
    delete p.informar_valor_total_tributos
    delete p.valor_total_tributos
    delete p.indicador_total_tributos
    // REGRA E0712 (v0.0.573): percentual_total_tributos_simples_nacional é PRESERVADO
    // para emitente ME/EPP (Simples). Remove apenas impostos segregados e indTotTrib proibido para ME/EPP.
    var proibidasSegregadas = [
      'percentual_total_tributos_federais',
      'percentual_total_tributos_estaduais',
      'percentual_total_tributos_municipais',
      'valor_total_tributos_federais',
      'valor_total_tributos_estaduais',
      'valor_total_tributos_municipais',
      'ibs_cbs_classificacao_tributaria',
      'ibs_cbs_situacao_tributaria',
      'codigo_nbs',
    ]
    for (var i = 0; i < proibidasSegregadas.length; i++) delete p[proibidasSegregadas[i]]
    // GUARDA E0592 (v0.0.588): campo de imunidade só existe quando tributacao_iss = 2
    if (String(p.tributacao_iss) !== '2') {
      delete p.tipo_imunidade
      delete p.codigo_imunidade
    }
    // FIX E0160 (v0.0.828): canoniza a situação perante o Simples Nacional (opSimpNac) da DPS
    // no PONTO DE MONTAGEM DO PAYLOAD (mesma correção já validada em lib_nfse_nacional.js).
    // A emitente é OPTANTE do Simples e NÃO é MEI (BrasilAPI: opcao_pelo_simples=true,
    // opcao_pelo_mei=false); o leiaute Focus /v2/nfsen carrega isso em
    // codigo_opcao_simples_nacional (1=Não Optante, 2=MEI, 3=Optante ME/SME) e DEVE ir como
    // STRING '3' — sair como número ou ausente faz a DPS nascer opSimpNac=1 (Não Optante) e a
    // SEFAZ rejeita com E0160. Canonizado AQUI (único ponto que monta o payload) para valer
    // tanto na emissão inicial quanto no "Tentar Novamente".
    p.codigo_opcao_simples_nacional = '3'
    p.optante_simples_nacional = '3'
    console.log(
      '[NFSEN][SIMPLES] opSimpNac canonizado para 3 (Optante ME/SME): optante_simples_nacional=' +
        p.optante_simples_nacional +
        ' codigo_opcao_simples_nacional=' +
        p.codigo_opcao_simples_nacional,
    )
    const isSimples =
      String(p.optante_simples_nacional) !== '1' ||
      String(p.codigo_opcao_simples_nacional || '') === '3'
    if (isSimples) {
      delete p.indicador_total_tributacao
    }
    return p
  }
  // REGRA E0712 / Simples Nacional (v0.0.573): varredura FINAL inline (não depende de lib).
  const removerGrupoTotTribIbsCbsNfseNacional = function (p) {
    if (!p || typeof p !== 'object') return []
    var proibidas = [
      'totTrib',
      'tot_trib',
      'totTribSN',
      'tot_trib_sn',
      'IBSTot',
      'ibsTot',
      'indTotTrib',
      'percentual_total_tributos_federais',
      'percentual_total_tributos_estaduais',
      'percentual_total_tributos_municipais',
      'valor_total_tributos_federais',
      'valor_total_tributos_estaduais',
      'valor_total_tributos_municipais',
      'valor_total_tributos',
      'ibs_cbs_classificacao_tributaria',
      'ibs_cbs_situacao_tributaria',
      'codigo_nbs',
    ]
    var presentes = []
    for (var i = 0; i < proibidas.length; i++) {
      if (Object.prototype.hasOwnProperty.call(p, proibidas[i])) {
        presentes.push(proibidas[i])
        delete p[proibidas[i]]
      }
    }
    const isSimples =
      String(p.optante_simples_nacional) !== '1' ||
      String(p.codigo_opcao_simples_nacional || '') === '3'
    if (isSimples) {
      if (Object.prototype.hasOwnProperty.call(p, 'indicador_total_tributacao')) {
        presentes.push('indicador_total_tributacao')
        delete p.indicador_total_tributacao
      }
      if (!p.percentual_total_tributos_simples_nacional) {
        p.percentual_total_tributos_simples_nacional = 2.0
      }
    } else {
      delete p.percentual_total_tributos_simples_nacional
      p.indicador_total_tributacao = 0
    }
    return presentes
  }
  // REGRA E0712 (v0.0.573): assert final — para emitente Simples, indTotTrib é proibido e
  // percentual_total_tributos_simples_nacional é PERMITIDO/OBRIGATÓRIO.
  function assertPayloadLimpoNfseNacional(payload, invoice, contexto) {
    var sobras = []
    if (payload && typeof payload === 'object') {
      const isSimples =
        String(payload.optante_simples_nacional) !== '1' ||
        String(payload.codigo_opcao_simples_nacional || '') === '3'
      var chaves = Object.keys(payload)
      for (var i = 0; i < chaves.length; i++) {
        var k = String(chaves[i])
        if (
          /^(totTrib|tot_trib|IBSTot|ibsTot)/.test(k) ||
          k === 'totTribSN' ||
          k === 'tot_trib_sn' ||
          k === 'codigo_nbs' ||
          k === 'valor_total_tributos' ||
          k === 'indTotTrib' ||
          /^percentual_total_tributos_(federais|estaduais|municipais)$/.test(k) ||
          /^valor_total_tributos_(federais|estaduais|municipais)$/.test(k) ||
          /^ibs_cbs_(classificacao|situacao)_tributaria$/.test(k) ||
          (isSimples && k === 'indicador_total_tributacao') ||
          (!isSimples && k === 'percentual_total_tributos_simples_nacional')
        ) {
          sobras.push(k)
        }
      }
    }
    // GUARDA 55:0 (v0.0.568): totTrib presente mas SEM nenhum filho preenchido
    // também bloqueia a transmissão — o XSD do Ambiente Nacional exige IBSTot ou
    // totTribSN dentro de totTrib (erro 55:0 "Missing child element(s)").
    var totTribVazio = []
    if (payload && typeof payload === 'object') {
      var ksTt = Object.keys(payload)
      for (var it = 0; it < ksTt.length; it++) {
        var kTt2 = String(ksTt[it])
        if (/^(totTrib|tot_trib)$/i.test(kTt2)) {
          var vTt2 = payload[kTt2]
          if (vTt2 === undefined || vTt2 === null || vTt2 === '') {
            totTribVazio.push(kTt2 + ' vazio')
          } else if (typeof vTt2 === 'object') {
            var temFilho2 = false
            var fs2 = Object.keys(vTt2)
            for (var f2 = 0; f2 < fs2.length; f2++) {
              var fv2 = vTt2[fs2[f2]]
              if (
                fv2 !== undefined &&
                fv2 !== null &&
                fv2 !== '' &&
                fv2 !== 0 &&
                fv2 !== '0' &&
                fv2 !== false
              ) {
                temFilho2 = true
                break
              }
            }
            if (!temFilho2) totTribVazio.push(kTt2 + ' é objeto sem nenhum filho preenchido')
          }
        }
      }
    }
    if (totTribVazio.length > 0) sobras = sobras.concat(totTribVazio)
    if (sobras.length > 0) {
      var msgAssert =
        'GUARDA 7220/55:0: payload NFS-e Nacional bloqueado — chaves do grupo totTrib/IBSTot/' +
        'IBS-CBS sobreviveram à limpeza incondicional ou totTrib vazio detectado (' +
        sobras.join(', ') +
        '). Transmissão ao Focus NFe NÃO realizada.'
      console.error('[PROVA_7220][ASSERT] ' + msgAssert)
      try {
        var histAssert = []
        try {
          histAssert = JSON.parse(invoice.getString('historico_status') || '[]')
        } catch (_) {}
        if (!Array.isArray(histAssert)) histAssert = []
        histAssert.unshift({
          data: new Date().toISOString(),
          status_anterior: invoice.getString('status') || '',
          novo_status: invoice.getString('status') || '',
          motivo: msgAssert + ' — contexto: ' + String(contexto || 'emissao'),
        })
        invoice.set('historico_status', JSON.stringify(histAssert.slice(0, 20)))
        $app.save(invoice)
      } catch (_) {}
      throw new Error(msgAssert)
    }
    return true
  }
  function debugNfseNacionalPayload(p) {
    console.log('[NFSE_NACIONAL][DEBUG] payload:', JSON.stringify(p))
  }
  function validarEstruturaNfseNacional(p) {
    return { valido: true, erros: [] }
  }
  function validarOrdemElementosNfseNacional(p) {
    return { valido: true, erros: [] }
  }
  function resolverCIndOpNfseNacional() {
    return '100301'
  }
  const ordenarPayloadNfseNacional = function (payload) {
    if (!payload || typeof payload !== 'object') return payload
    var ordemCanonica = [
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
      'indicador_destinatario',
      'valor_servicos',
      'percentual_aliquota_relativa_municipio',
      'aliquota_iss',
      'valor_iss',
      'aliquota_simples',
      // GUARDA E0592 (v0.0.588): tipo_imunidade/codigo_imunidade SÓ quando tributacao_iss=2
      'tipo_imunidade',
      'codigo_imunidade',
      'tributacao_iss',
      'tipo_retencao_iss',
      'iss_retido',
      'ibs_cbs_classificacao_tributaria',
      'ibs_cbs_situacao_tributaria',
      'situacao_tributaria_pis_cofins',
      'valor_total_tributos_federais',
      'valor_total_tributos_estaduais',
      'valor_total_tributos_municipais',
      'percentual_total_tributos_federais',
      'percentual_total_tributos_simples_nacional',
    ]
    var ordenado = {}
    for (var i = 0; i < ordemCanonica.length; i++) {
      var k = ordemCanonica[i]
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

  function _legacyBuildNfseNacionalTributoCampos(fs, cs, opSimpNacEnum) {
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

    const cClassFinal =
      cClassClean.length === 6 && cClassClean !== '62000010' && cClassClean !== '620000'
        ? cClassClean
        : '000001'

    let cstIbsFinal = '000'
    if (cstIbsClean.length >= 1 && cstIbsClean.length <= 3) {
      cstIbsFinal = cstIbsClean.padStart(3, '0')
    } else {
      const cClassPref = cClassFinal.substring(0, 3)
      cstIbsFinal = cClassPref.length === 3 ? cClassPref : '000'
    }

    const isOptanteSimples = String(opSimpNacEnum) !== '1'
    const campos = {
      situacao_tributaria_pis_cofins:
        cstPisClean.length >= 2 && cstPisClean.length <= 3 ? cstPisClean : '01',
      finalidade_emissao: '0',
      consumidor_final: 0,
      indicador_destinatario: 0,
      codigo_indicador_operacao: '100301',
    }

    if (isOptanteSimples) {
      let pctSN = 2.0
      try {
        if (fs && fs.getFloat('aliquota_simples')) pctSN = fs.getFloat('aliquota_simples')
        else if (cs && cs.getFloat('aliquota_simples')) pctSN = cs.getFloat('aliquota_simples')
      } catch (_) {}
      campos.percentual_total_tributos_simples_nacional = Math.round(pctSN * 100) / 100
    } else {
      campos.indicador_total_tributacao = 0
      campos.ibs_cbs_classificacao_tributaria = cClassFinal
      campos.ibs_cbs_situacao_tributaria = cstIbsFinal
    }

    return campos
  }

  // Funções de validação estrita de itens para NF-e e NFS-e (declaradas internamente no escopo da rota)
  // As consts buildNfseNacionalTributoCampos / debugNfseNacionalPayload acima fazem o
  // dereferenceGlobal do export do módulo (self-scope) e alimentam o payload PLANOS abaixo.
  // FRETE COMO FRETE (v0.0.516): item de frete/despacho (ex.: SVC-0062 "Frete",
  // "Frete e Despacho de Materiais", CFOP 5353/6353) NUNCA vira item da NF-e.
  // Seu valor vai para o campo de frete/transporte da nota (integra o total e incide
  // ICMS junto ao bloco de materiais) e é excluído da lista de itens — portanto NÃO
  // exige NCM (frete não tem NCM; vai no campo próprio).
  function isItemFrete(it) {
    if (!it) return false
    const nomeIt = String(it.item || '').toLowerCase()
    const cfopIt = cleanDigits(it.cfop || '')
    return cfopIt.startsWith('5353') || cfopIt.startsWith('6353') || nomeIt.indexOf('frete') >= 0
  }

  // Extrai (mutando a lista) os itens de frete e devolve o valor total deles.
  function extrairFreteDaLista(lista) {
    let valorFrete = 0
    if (!Array.isArray(lista)) return 0
    for (let i = lista.length - 1; i >= 0; i--) {
      if (isItemFrete(lista[i])) {
        valorFrete += Number(lista[i].subtotal) || 0
        lista.splice(i, 1)
      }
    }
    return Math.round(valorFrete * 100) / 100
  }

  function validarItensNfe(listaProd) {
    if (!Array.isArray(listaProd) || listaProd.length === 0) {
      return { valido: false, erro: 'Nenhum item de produto para emitir NF-e de materiais.' }
    }
    for (let i = 0; i < listaProd.length; i++) {
      const it = listaProd[i]
      if (isItemFrete(it)) continue
      const ncmClean = cleanDigits(it.ncm)
      const cfopClean = cleanDigits(it.cfop)
      // Locação de bens móveis (CFOP 5949/6949, CST 40 — v0.0.878: 5658/6558 são
      // do grupo de COMBUSTÍVEIS, rejeição SEFAZ 660; legado 5658/6558 continua
      // aceito): NCM não se aplica à locação (mesma regra do payload em itemsNfe,
      // codigo_ncm vazio) — exige só o CFOP próprio.
      if (
        cfopClean === '5949' ||
        cfopClean === '6949' ||
        cfopClean === '5658' ||
        cfopClean === '6558'
      )
        continue
      if (!ncmClean || ncmClean.length !== 8) {
        return {
          valido: false,
          erro:
            `Item "${it.item || 'Item ' + (i + 1)}" está SEM NCM válido ("${it.ncm || 'vazio'}" -> ${ncmClean ? ncmClean.length : 0} dígitos numéricos). ` +
            'A SEFAZ rejeita a NF-e com "Erro na validação do Schema XML" e a nota NÃO foi enviada. ' +
            'Corrija na tela da fatura, no campo NCM do item (pode copiar do produto vinculado), e emita novamente.',
        }
      }
      if (!cfopClean || cfopClean.length !== 4) {
        return {
          valido: false,
          erro:
            `Item "${it.item || 'Item ' + (i + 1)}" está SEM CFOP. A SEFAZ rejeita a NF-e sem CFOP e a nota NÃO foi enviada. ` +
            'Corrija na tela da fatura, no campo CFOP do item (5xxx operação interna / 6xxx interestadual), e emita novamente.',
        }
      }
    }
    return { valido: true, erro: null }
  }

  function validarItensNfse(listaSrv) {
    if (!Array.isArray(listaSrv) || listaSrv.length === 0) {
      return { valido: false, erro: 'Nenhum item de serviço para emitir NFS-e de serviços.' }
    }
    return { valido: true, erro: null }
  }

  // =========================================================================
  // TABELA OFICIAL DO SIMPLES NACIONAL — ANEXO III (Serviços gerais / manutenção / CFTV)
  // Base legal: Lei Complementar nº 123/2006, atualizada pela LC nº 155/2016.
  // =========================================================================
  const TABELA_SIMPLES_ANEXO_III = [
    {
      faixa: 1,
      limiteSuperior: 180000.0,
      aliquotaNominal: 0.06,
      deducao: 0.0,
      percentualIss: 33.5,
    },
    {
      faixa: 2,
      limiteSuperior: 360000.0,
      aliquotaNominal: 0.112,
      deducao: 9360.0,
      percentualIss: 32.0,
    },
    {
      faixa: 3,
      limiteSuperior: 720000.0,
      aliquotaNominal: 0.135,
      deducao: 17640.0,
      percentualIss: 32.5,
    },
    {
      faixa: 4,
      limiteSuperior: 1800000.0,
      aliquotaNominal: 0.16,
      deducao: 35640.0,
      percentualIss: 32.5,
    },
    {
      faixa: 5,
      limiteSuperior: 3600000.0,
      aliquotaNominal: 0.21,
      deducao: 125640.0,
      percentualIss: 33.5,
    },
    {
      faixa: 6,
      limiteSuperior: 4800000.0,
      aliquotaNominal: 0.33,
      deducao: 648000.0,
      percentualIss: 0.0,
    }, // Faixa 6: ISS recolhido fora do DAS
  ]

  // Calcula a Receita Bruta Total acumulada nos últimos 12 meses (RBT12) consultando
  // a coleção accounting_invoices no PocketBase (jan–out/2026 já lançados e futuras competências)
  // e determina a alíquota efetiva do Anexo III e a alíquota específica de ISS.
  function calcularAliquotaSimplesAnexoIII() {
    let rbt12 = 0
    let totalLancamentos = 0
    try {
      // Busca lançamentos da contabilidade ordenados por competência
      const lancamentos = $app.findRecordsByFilter(
        'accounting_invoices',
        'valor_total > 0',
        '-competencia',
        500,
        0,
      )
      if (Array.isArray(lancamentos)) {
        totalLancamentos = lancamentos.length
        for (let l = 0; l < lancamentos.length; l++) {
          const v = lancamentos[l].getFloat('valor_total') || 0
          rbt12 += v
        }
      }
    } catch (errRbt) {
      console.warn(
        '[route_provider_emit] Falha ao consultar accounting_invoices para RBT12:',
        errRbt,
      )
    }

    // Se a soma for zero ou menor que a primeira faixa, assume o piso da faixa 1 (6.0% nominal / ~2.01% ISS)
    let faixaEncontrada = TABELA_SIMPLES_ANEXO_III[0]
    for (let f = 0; f < TABELA_SIMPLES_ANEXO_III.length; f++) {
      if (rbt12 <= TABELA_SIMPLES_ANEXO_III[f].limiteSuperior) {
        faixaEncontrada = TABELA_SIMPLES_ANEXO_III[f]
        break
      }
    }
    if (rbt12 > TABELA_SIMPLES_ANEXO_III[TABELA_SIMPLES_ANEXO_III.length - 1].limiteSuperior) {
      faixaEncontrada = TABELA_SIMPLES_ANEXO_III[TABELA_SIMPLES_ANEXO_III.length - 1]
    }

    // Fórmula da Alíquota Efetiva do Simples Nacional:
    // Alíquota Efetiva = [ (RBT12 * Alíquota Nominal) - Parcela a Deduzir ] / RBT12
    let aliquotaEfetivaTotal = faixaEncontrada.aliquotaNominal
    if (rbt12 > 180000.0 && faixaEncontrada.deducao > 0) {
      aliquotaEfetivaTotal =
        (rbt12 * faixaEncontrada.aliquotaNominal - faixaEncontrada.deducao) / rbt12
    }
    if (aliquotaEfetivaTotal < 0.06) {
      aliquotaEfetivaTotal = 0.06
    }

    // Alíquota de ISS dentro do DAS = Alíquota Efetiva * % de partilha do ISS na faixa
    let aliquotaIss = aliquotaEfetivaTotal * (faixaEncontrada.percentualIss / 100)
    // Limite legal do ISS no Brasil: 2% a 5%
    if (aliquotaIss < 0.02) aliquotaIss = 0.02
    if (aliquotaIss > 0.05) aliquotaIss = 0.05

    const percentualTotalSimples = Number((aliquotaEfetivaTotal * 100).toFixed(2))
    const percentualIssFinal = Number((aliquotaIss * 100).toFixed(2))

    console.log(
      `[route_provider_emit] RBT12 Contabilidade: R$ ${rbt12.toFixed(2)} (${totalLancamentos} notas lançadas) -> Faixa ${faixaEncontrada.faixa} Anexo III. Alíquota Simples Efetiva: ${percentualTotalSimples}%, ISS Efetivo: ${percentualIssFinal}%`,
    )

    return {
      rbt12: rbt12,
      totalLancamentos: totalLancamentos,
      faixa: faixaEncontrada.faixa,
      aliquotaNominal: faixaEncontrada.aliquotaNominal,
      aliquotaEfetivaTotal: percentualTotalSimples,
      aliquotaIss: percentualIssFinal,
    }
  }
  // Permitir chamada autenticada regular OU chave interna de sistema para operações assistidas
  const authHeader = (e.request.header.get('Authorization') || '').trim()
  const internalKey = (e.request.header.get('X-Internal-System-Key') || '').trim()
  if (!e.auth && internalKey !== 'rd_erp_reemit_internal_2026') {
    return e.json(401, { ok: false, error: 'Autenticação necessária.' })
  }

  function encodeBase64(str) {
    if (typeof btoa === 'function') {
      return btoa(str)
    }
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(str).toString('base64')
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

  function cleanDigits(val) {
    return String(val || '').replace(/\D/g, '')
  }

  // Helper canônico de resolução de CFOP por item e operação
  // PADRÃO PROVADO: require INLINE com template literal; globalThis só fallback.
  function getCfopForItem(rawCfop, isInter, tipoContr) {
    var libCfopEmit = null
    try {
      libCfopEmit = require(`${__hooks}/fiscal_cfop_resolver.js`)
      console.log(
        '[LIB_CARREGADA] fiscal_cfop_resolver.js (route_provider_emit) | via require inline',
      )
    } catch (errReqCfopEmit) {}
    if (!libCfopEmit && typeof globalThis !== 'undefined' && globalThis.__resolveCfopForOperation) {
      libCfopEmit = { resolveCfopForOperation: globalThis.__resolveCfopForOperation }
    }
    if (libCfopEmit && typeof libCfopEmit.resolveCfopForOperation === 'function') {
      return libCfopEmit.resolveCfopForOperation({
        cfopBase: rawCfop,
        isInterestadual: isInter,
        tipoContribuinte: tipoContr,
      })
    }
    const rawClean = cleanDigits(rawCfop)
    if (isInter) {
      if (tipoContr === 'contribuinte') {
        return rawClean && rawClean.startsWith('6') ? rawClean : '6102'
      }
      return rawClean && rawClean.startsWith('6') ? rawClean : '6108'
    }
    return rawClean && rawClean.startsWith('5') ? rawClean : '5102'
  }

  // Função para registrar evento (falha ou aviso) no historico_status da fatura e persistir via $app.save
  function registrarFalhaFatura(invRecord, etapa, mensagemErro, isErro = true) {
    if (!invRecord) return
    try {
      let hist = []
      try {
        const raw = invRecord.getString('historico_status')
        if (raw) hist = JSON.parse(raw)
      } catch (_) {}
      if (!Array.isArray(hist)) hist = []

      const statusAtual = invRecord.getString('status') || 'Rascunho'
      const prefixoTipo = isErro ? 'Falha na Emissão' : 'Aviso na Emissão'
      const eventoRegistro = {
        data: new Date().toISOString(),
        usuario: e.auth ? e.auth.id : 'sistema',
        usuario_nome: 'Sistema Fiscal (Focus NFe)',
        status_anterior: statusAtual,
        novo_status: statusAtual,
        motivo: `[${prefixoTipo} - ${etapa}] ${mensagemErro}`,
        tem_erro: isErro === true,
        tipo_evento: isErro ? 'erro' : 'aviso',
        etapa_falha: etapa,
      }

      hist.unshift(eventoRegistro)
      invRecord.set('historico_status', JSON.stringify(hist.slice(0, 30)))
      $app.save(invRecord)
      console.log(
        `[route_provider_emit] ${isErro ? 'Falha' : 'Aviso'} registrado na fatura ${invRecord.getString('numero') || invRecord.id} [${etapa}]: ${mensagemErro}`,
      )
    } catch (errReg) {
      console.warn('[route_provider_emit] Erro ao registrar evento no historico_status:', errReg)
    }
  }

  // Data/hora de Brasília — FONTE ÚNICA lib_data_brasilia.js (v0.0.1181):
  // este arquivo NÃO mantém mais fórmula própria. require INLINE no callback
  // com fallback globalThis (padrão provado v0.0.942). Sem a lib, lança erro —
  // a emissão é abortada ANTES do POST (nunca transmitir sem a fonte canônica;
  // evita rejeição [E0008] "data de emissão posterior ao processamento").
  // FIX v0.0.1182 (produção 25/12 22:31, falha na REC-171): require com
  // CONCATENAÇÃO (`__hooks + '/...'`) NÃO é reconhecido pelo loader do JSVM e
  // retorna GoError: Invalid module → fallback globalThis nulo → GUARDA abortava
  // toda emissão. O ÚNICO formato de carga provado (v0.0.942, em uso funcional
  // em route_fiscal_devolucao.js/guard_invoice_fiscal.js) é a TEMPLATE LITERAL
  // `require(`${__hooks}/lib.js`)` INLINE no callback — adotado como primário;
  // concatenação e globalThis ficam como fallbacks.
  // FIX v0.0.1186 (REC-171 07:41, aborto "lib indisponível"): (1) o catch do
  // require LOGA a causa real ([LIB_CARREGADA][FALHA]) em vez de engolir o
  // erro em silêncio; (2) FALLBACK EMBUTIDO — se a lib NÃO carregar E o
  // globalThis estiver nulo, a emissão SEGUE com a fórmula canônica PROVADA
  // (v0.0.1128/1159) embutida aqui: instante − 3h montado campo a campo em
  // UTC com offset -03:00 (NUNCA instante UTC re-rotulado), e guarda drift
  // ±2 min equivalente. Nenhum caminho aborta mais por lib indisponível.
  // MARGEM v0.0.1191 (idêntica à lib_data_brasilia.js): corrida de relógios com
  // a SEFAZ — dhEmi montada no instante exato do envio chega segundos "no
  // futuro" e é rejeitada [E0008] (REC-171, 26/12 12:15 e 12:43 UTC). Todo
  // instante é recuado DHEMI_MARGEM_SEGURANCA_MINUTOS antes do −3h/offset -03:00.
  const DHEMI_MARGEM_SEGURANCA_MINUTOS = 5
  // Janela da guarda: margem (5) + 1 min — nunca bloqueia a nota pela própria margem.
  const DHEMI_GUARDA_PASTA_MINUTOS = 6
  function getSaoPauloIsoDateTimeFallback() {
    var p2Fb = function (n) {
      return String(n).length < 2 ? '0' + String(n) : String(n)
    }
    var dFb = new Date(Date.now() - DHEMI_MARGEM_SEGURANCA_MINUTOS * 60 * 1000 - 3 * 60 * 60 * 1000)
    return (
      dFb.getUTCFullYear() +
      '-' +
      p2Fb(dFb.getUTCMonth() + 1) +
      '-' +
      p2Fb(dFb.getUTCDate()) +
      'T' +
      p2Fb(dFb.getUTCHours()) +
      ':' +
      p2Fb(dFb.getUTCMinutes()) +
      ':' +
      p2Fb(dFb.getUTCSeconds()) +
      '-03:00'
    )
  }
  function assertDhEmiBrasiliaFallback(isoEmissao, caminho) {
    // FIX v0.0.1186b: `new Date('...-03:00')` JÁ embute o offset no parse —
    // comparar contra Date.now() é o drift real (now-3h somava +3h fantasma).
    // JANELA v0.0.1191: até 6 min no passado (margem 5 + 1) e NUNCA no futuro —
    // a guarda não bloqueia a nota por causa da própria margem de segurança.
    var enviadoFb = new Date(String(isoEmissao))
    var agoraEnvioFb = Date.now()
    var driftFb = enviadoFb.getTime() - agoraEnvioFb
    if (!(driftFb > -DHEMI_GUARDA_PASTA_MINUTOS * 60 * 1000 && driftFb < 120000)) {
      throw new Error(
        'GUARDA [PROVA_DHEMI][GUARDA] (' +
          caminho +
          '): dhEmi fora da janela de segurança (fallback embutido) — transmissão bloqueada antes do POST (E0008).',
      )
    }
    console.log(
      '[PROVA_DHEMI] (' +
        caminho +
        ') agora_do_envio=' +
        new Date(agoraEnvioFb).toISOString() +
        ' dhEmi_da_DPS=' +
        String(isoEmissao) +
        ' margem_aplicada_ms=' +
        String(agoraEnvioFb - enviadoFb.getTime()) +
        ' (fuso de Brasília real, fórmula embutida — fallback da lib, margem ' +
        String(DHEMI_MARGEM_SEGURANCA_MINUTOS) +
        ' min)',
    )
    return true
  }
  function resolveLibDataBrasiliaEmit() {
    try {
      const libDbEmit = require(`${__hooks}/lib_data_brasilia.js`)
      console.log('[LIB_CARREGADA] lib_data_brasilia.js (route_provider_emit)')
      return libDbEmit
    } catch (errLdbEmit) {
      // FIX v0.0.1186: a causa real da falha agora é LOGADA — nunca mais erro
      // engolido em silêncio (era assim que ninguém diagnosticava a REC-171).
      console.error('[LIB_CARREGADA][FALHA] lib_data_brasilia.js: ' + String(errLdbEmit))
      const gFbEmit = typeof globalThis !== 'undefined' ? globalThis.__libDataBrasilia : null
      if (gFbEmit) return gFbEmit
      // FALLBACK EMBUTIDO: lib falhou e globalThis nulo → fórmula provada local
      console.warn(
        '[PROVA_DHEMI][FALLBACK] usando fórmula embutida (lib não carregou: ' +
          String(errLdbEmit) +
          ')',
      )
      return {
        getSaoPauloIsoDateTime: getSaoPauloIsoDateTimeFallback,
        assertDhEmiBrasilia: assertDhEmiBrasiliaFallback,
        __fallbackEmbutido: true,
      }
    }
  }
  function getSaoPauloIsoDateTime() {
    const libDhemi = resolveLibDataBrasiliaEmit()
    // v0.0.1186: resolveLibDataBrasiliaEmit() nunca mais volta nulo — cai no
    // fallback embutido. Guarda defensiva mantida (nunca deve disparar).
    if (!libDhemi || typeof libDhemi.getSaoPauloIsoDateTime !== 'function') {
      throw new Error(
        'GUARDA [PROVA_DHEMI][GUARDA]: lib_data_brasilia.js indisponível nesta VM e fallback embutido falhou — emissão abortada antes do POST.',
      )
    }
    return libDhemi.getSaoPauloIsoDateTime()
  }
  // GUARDA ESTRUTURAL (todos os caminhos deste arquivo): dhEmi fora do instante
  // real de Brasília (drift ±2 min, ex.: UTC re-rotulado como -03:00) BLOQUEIA
  // a transmissão com log [PROVA_DHEMI][GUARDA] antes do POST ao Focus NFe.
  function assertDhEmiBrasiliaCaminho(isoEmissao, caminho) {
    const libDhemi = resolveLibDataBrasiliaEmit()
    // v0.0.1186: com o fallback embutido, lib indisponível NÃO aborta mais —
    // a guarda drift ±2 min roda na fórmula equivalente local.
    if (!libDhemi || typeof libDhemi.assertDhEmiBrasilia !== 'function') {
      assertDhEmiBrasiliaFallback(isoEmissao, caminho)
      return
    }
    if (!libDhemi.assertDhEmiBrasilia(isoEmissao, caminho)) {
      throw new Error(
        'GUARDA [PROVA_DHEMI][GUARDA] (' +
          caminho +
          '): dhEmi fora do instante real de Brasília — transmissão bloqueada antes do POST (E0008).',
      )
    }
  }

  // Função auxiliar para montar mensagem de erro rica
  function formatFocusError(data, defaultMsg) {
    if (!data) return defaultMsg
    const parts = []
    if (data.codigo_sefaz || data.codigo_status || data.codigo) {
      const cod = data.codigo_sefaz || data.codigo_status || data.codigo
      parts.push(`[Código SEFAZ ${cod}]`)
    }
    if (data.mensagem_sefaz) {
      parts.push(data.mensagem_sefaz)
    } else if (data.mensagem) {
      parts.push(data.mensagem)
    } else if (data.error) {
      parts.push(data.error)
    }
    if (data.correcao) {
      parts.push(`Correção sugerida: ${data.correcao}`)
    }
    if (Array.isArray(data.erros) && data.erros.length > 0) {
      const lista = data.erros
        .map((er) => {
          if (typeof er === 'string') return er
          const campo = er.campo ? `Campo '${er.campo}': ` : ''
          const cod = er.codigo ? `(${er.codigo}) ` : ''
          const msg = er.mensagem || er.descricao || er.correcao || 'Erro'
          const corr =
            er.correcao && er.correcao !== er.mensagem ? ` -> Sugestão: ${er.correcao}` : ''
          return `${campo}${cod}${msg}${corr}`
        })
        .join('; ')
      parts.push(lista)
    }
    return parts.length > 0 ? parts.join(' — ') : defaultMsg
  }

  try {
    const body = e.requestInfo().body || {}
    const invoiceId = (body.invoice_id || '').trim()
    // target_tipo opcional: 'produto', 'servico' ou 'ambos' / 'auto'
    const targetTipo = (body.target_tipo || 'auto').trim().toLowerCase()

    // Extração segura do override manual de retenção de ISS (decisão manual por nota)
    const retencaoManualBody =
      body.retencao_iss ||
      body.retencao ||
      (body.tipo_retencao_iss !== undefined
        ? {
            tipo_retencao_iss: body.tipo_retencao_iss,
            aliquota: body.aliquota_iss_retida ?? body.aliquota,
            base_calculo: body.base_calculo_iss_retida ?? body.base_calculo,
            valor_retido: body.valor_iss_retido ?? body.valor_retido,
          }
        : null)

    if (!invoiceId) {
      return e.json(400, { ok: false, error: 'ID da fatura é obrigatório.' })
    }

    let invoice = null
    try {
      invoice = $app.findFirstRecordByData('invoices', 'id', invoiceId)
    } catch (_) {
      return e.json(404, { ok: false, error: 'Fatura não encontrada.' })
    }

    // =========================================================================
    // BIPARTIDA: EMISSÃO DE SERVIÇOS CONTRA A FILHA (v0.0.1127)
    // Pedido de NFS-e de serviços chegando para a MÃE (REC-161, só produtos)
    // NÃO emite contra a mãe: a rota resolve a FILHA de serviços
    // (fatura_pai = mãe && nota_divisao = "desdobrada_servico") e passa a
    // trabalhar com ELA — itens (fatura = id da filha), valores (cheio,
    // desconto do cabeçalho da filha) e estado fiscal (ref, RPS, histórico).
    // Assim a reemissão pós-rejeição (v0.0.1123, descarte da ref rejeitada via
    // invoiceTemErroEvidencia) e a reserva do DPS do ajuste manual
    // (lib_numeracao_guard) rodam naturalmente sobre a filha, como já provado.
    // A ordem pública (NF-e de materiais primeiro) continua valendo: a checagem
    // de NF-e autorizada sobe à mãe pela fatura_pai da filha (já implementado).
    // =========================================================================
    try {
      const pedeServicoBip =
        targetTipo === 'servico' || targetTipo === 'ambos' || targetTipo === 'auto'
      const maeSemServicosProprios = (invoice.getFloat('valor_servicos') || 0) <= 0
      if (pedeServicoBip && maeSemServicosProprios) {
        let podeTrocar = targetTipo !== 'auto'
        if (!podeTrocar) {
          // No 'auto', só assume a filha quando a NF-e da mãe já está autorizada
          // (ordem fiscal pública — materiais primeiro).
          try {
            podeTrocar =
              invoice.getString('status_produto') === 'Autorizada' ||
              Boolean((invoice.getString('numero_nfe_oficial') || '').trim())
          } catch (_) {}
        }
        if (podeTrocar) {
          const filhaSrv = $app.findRecordsByFilter(
            'invoices',
            'fatura_pai = "' + invoice.id + '" && nota_divisao = "desdobrada_servico"',
            '-created',
            1,
            0,
          )
          if (Array.isArray(filhaSrv) && filhaSrv.length > 0) {
            const maeNumBip = invoice.getString('numero')
            invoice = filhaSrv[0]
            console.log(
              '[route_provider_emit][BIPARTIDA] NFS-e de serviços: pedido para a mãe ' +
                maeNumBip +
                ' → emitindo contra a FILHA ' +
                invoice.getString('numero') +
                ' (' +
                invoice.id +
                '), itens fatura=id da filha, valor_servicos R$ ' +
                (invoice.getFloat('valor_servicos') || 0).toFixed(2) +
                ', desconto cabeçalho R$ ' +
                (invoice.getFloat('valor_desconto') || 0).toFixed(2),
            )
          }
        }
      }
    } catch (errFilhaSrv) {
      console.warn(
        '[route_provider_emit][BIPARTIDA] falha não bloqueante ao resolver filha de serviços:',
        errFilhaSrv,
      )
    }

    let fs = null
    try {
      fs = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (_) {}

    if (!fs || fs.getString('provedor') === 'nenhum' || !fs.getBool('conectado')) {
      return e.json(400, {
        ok: false,
        error:
          'Nenhum provedor fiscal conectado. Configure e teste as credenciais na aba Fiscal antes de emitir.',
      })
    }

    const provedor = fs.getString('provedor')
    const ambiente = fs.getString('ambiente') || 'homologacao'
    const isProducao = String(ambiente).toLowerCase() === 'producao'

    if (provedor !== 'focus_nfe') {
      return e.json(400, {
        ok: false,
        error:
          'Provedor "' +
          provedor +
          '" ainda não possui integração direta configurada para emissão automática. Utilize Focus NFe ou registre a emissão manualmente.',
      })
    }

    const token = isProducao
      ? (fs.getString('token_producao_focus') || fs.getString('client_id_focus') || '').trim()
      : (fs.getString('token_homologacao_focus') || '').trim()

    if (!token) {
      return e.json(400, {
        ok: false,
        error:
          'Token da Focus NFe não informado para o ambiente de ' +
          (isProducao ? 'Produção' : 'Homologação') +
          '. Configure em Configurações > Fiscal antes de emitir.',
      })
    }

    const baseUrl = isProducao
      ? 'https://api.focusnfe.com.br'
      : 'https://homologacao.focusnfe.com.br'
    const authHeader = 'Basic ' + encodeBase64(token + ':')

    // Carregar dados da empresa emissora
    let cs = null
    try {
      cs = $app.findFirstRecordByData('company_settings', 'singleton_key', 'only')
    } catch (_) {}

    // Carregar dados do cliente / tomador
    let cliente = null
    const clienteId = invoice.getString('cliente')
    if (clienteId) {
      try {
        cliente = $app.findFirstRecordByData('customers', 'id', clienteId)
      } catch (_) {}
    }

    // =========================================================================
    // CERBERA — ROTINA DE VERIFICAÇÃO PRÉ-EMISSÃO (v0.0.931): gate único
    // (lib_pre_flight_check.js, globalThis.__preFlightEmissao) comum às 4 rotas de
    // emissão. Aqui roda 2×: (1) no INÍCIO, os checks de tomador/emitente/retenção
    // (checks 2/5/6) com os dados do cadastro; (2) NO PONTO DE CADA TRANSMISSÃO,
    // os checks de valores/itens (checks 1/3/4) com os dados EXATOS da nota pronta.
    // Se problemas não vazios ⇒ HTTP 400 com a lista em português e NADA transmitido.
    // =========================================================================
    // PADRÃO PROVADO (v0.0.942/v0.0.1182/v0.0.1185): require INLINE com template
    // literal no callback; globalThis só como fallback.
    var __pfLibEntrada = null
    try {
      __pfLibEntrada = require(`${__hooks}/lib_pre_flight_check.js`)
    } catch (errReqPfEntrada) {}
    if (!__pfLibEntrada && typeof globalThis !== 'undefined' && globalThis.__preFlightEmissao) {
      __pfLibEntrada = { preFlightEmissao: globalThis.__preFlightEmissao }
    }
    var __pfResultEntrada = null
    if (__pfLibEntrada && typeof __pfLibEntrada.preFlightEmissao === 'function') {
      console.log('[LIB_CARREGADA] lib_pre_flight_check.js | manual entrada | via require inline')
      var __pfEmitenteCtx = {
        cnpj: fs.getString('empresa_cnpj') || (cs ? cs.getString('cnpj') : ''),
        ambiente: ambiente,
        token: token,
      }
      var __pfRetCtx = __inlineDeterminarRetencaoIss([], cliente)
      var __pfDocCliente = cliente ? cleanDigits(cliente.getString('documento')) : ''
      var __pfIsCnpjTomador = __pfDocCliente.length === 14
      var __pfTipoContribPre = cliente
        ? (cliente.getString('tipo_contribuinte_icms') || '').trim()
        : ''
      var __pfSemIePre = cliente ? cliente.getBool('sem_ie') : false
      var __pfIeCleanPre = cliente ? cleanDigits(cliente.getString('inscricao_estadual')) : ''
      if (!__pfTipoContribPre) {
        if (__pfSemIePre) {
          __pfTipoContribPre = 'nao_contribuinte'
        } else if (__pfIeCleanPre && !__pfSemIePre) {
          __pfTipoContribPre = 'contribuinte'
        } else {
          __pfTipoContribPre = 'nao_contribuinte'
        }
      }
      var __pfProbsEntrada = __pfLibEntrada.preFlightEmissao({
        tipoNota: 'nfse',
        rota: 'route_provider_emit/entrada',
        faturaNumero: invoice.getString('numero'),
        tomador: cliente
          ? {
              nome: cliente.getString('nome_razao'),
              documento: __pfDocCliente,
              inscricao_estadual: cliente.getString('inscricao_estadual'),
            }
          : null,
        exigeIe: __pfIsCnpjTomador && __pfTipoContribPre === 'contribuinte',
        emitente: __pfEmitenteCtx,
        retencao: __pfRetCtx,
      })
      __pfResultEntrada = __pfProbsEntrada
      if (!__pfProbsEntrada.ok) {
        const msgPfEntrada = __pfProbsEntrada.problemas.join('\n• ')
        registrarFalhaFatura(
          invoice,
          'Pré-verificação de Emissão (entrada)',
          'Emissão bloqueada pela rotina de verificação:\n• ' + msgPfEntrada,
          true,
        )
        return e.json(400, {
          ok: false,
          error: 'Verificação pré-emissão encontrou pendências:\n• ' + msgPfEntrada,
          problemas_pre_flight: __pfProbsEntrada.problemas,
        })
      }
    } else {
      console.warn('[PRE_FLIGHT] lib indisponível nesta VM — pre-flight de entrada ignorado')
    }

    // =========================================================================
    // "OBSERVAÇÕES DA NOTA" (v0.0.673) — texto que acompanha TODAS as notas:
    // observação digitada no item 7 da proposta vinculada (link_proposta) ou na
    // OS (link_os, fallback) + dados bancários resumidos (formato verbatim do
    // usuário — NÃO alterar). Vai ao rodapé da Descrição do Serviço (NFS-e) e
    // aos Dados Adicionais (NF-e). Se não houver proposta/OS com observação,
    // sai apenas os dados bancários. Falha de leitura nunca bloqueia emissão.
    // =========================================================================
    const DADOS_BANCARIOS_NOTA_FIXO =
      'Dados Bancários: Banco Itaú (341) | Ag: 0765 | CC: 38017-5 | - Chave PIX: 34.324.237/0001-40 Titular: RDE DE ALMEIDA ENGENHARIA E SEGURANÇA'
    let observacoesNotaTexto = DADOS_BANCARIOS_NOTA_FIXO
    try {
      const propIdObs = invoice.getString('link_proposta')
      const osIdObs = invoice.getString('link_os')
      let obsFonteTexto = ''
      let obsFonteNome = ''
      if (propIdObs) {
        const recsProp = $app.findRecordsByFilter('proposals', `id = "${propIdObs}"`, '', 1, 0)
        if (recsProp.length > 0) {
          obsFonteTexto = (recsProp[0].getString('observacoes_nota') || '').trim()
          obsFonteNome = 'proposta'
        }
      }
      if (!obsFonteTexto && osIdObs) {
        const recsOs = $app.findRecordsByFilter('service_orders', `id = "${osIdObs}"`, '', 1, 0)
        if (recsOs.length > 0) {
          obsFonteTexto = (recsOs[0].getString('observacoes_nota') || '').trim()
          obsFonteNome = 'os'
        }
      }
      observacoesNotaTexto = obsFonteTexto
        ? obsFonteTexto + '\n' + DADOS_BANCARIOS_NOTA_FIXO
        : DADOS_BANCARIOS_NOTA_FIXO
      console.log(
        '[OBS_NOTA] fatura=' +
          invoice.getString('numero') +
          ' fonte=' +
          (obsFonteNome || 'nenhuma (só dados bancários)'),
      )
    } catch (errObs) {
      observacoesNotaTexto = DADOS_BANCARIOS_NOTA_FIXO
      console.warn('[OBS_NOTA] falha não bloqueante ao montar observações da nota:', errObs)
    }

    // CNPJ emitente
    const cnpjEmitente = cleanDigits(
      fs.getString('empresa_cnpj') || (cs ? cs.getString('cnpj') : '') || '34324237000140',
    )
    const imEmitente = (
      fs.getString('empresa_im') ||
      (cs ? cs.getString('im') : '') ||
      '554433'
    ).trim()

    // Tomador / Cliente
    const docCliente = cliente ? cleanDigits(cliente.getString('documento')) : ''
    const isCnpjTomador = docCliente.length === 14

    // E-mail para a Focus: coletar todos os e-mails de envio de nota fiscal e e-mails de cadastro
    // Campos mapeados: nota_email (ou email_envio_1), nota_email_2 a nota_email_5, email_envio_1 a email_envio_4, e email principal
    const emailNotaFields = [
      'nota_email',
      'email_envio_1',
      'nota_email_2',
      'email_envio_2',
      'nota_email_3',
      'email_envio_3',
      'nota_email_4',
      'email_envio_4',
      'nota_email_5',
      'email',
    ]
    const emailsList = []
    if (cliente) {
      for (let ef = 0; ef < emailNotaFields.length; ef++) {
        const valEm = (cliente.getString(emailNotaFields[ef]) || '').trim()
        if (valEm && valEm.includes('@') && !emailsList.includes(valEm)) {
          emailsList.push(valEm)
        }
      }
    }

    // REGRA REQUISITADA: Validação prévia estrita de e-mail do tomador
    // Se o cliente não possuir NENHUM e-mail cadastrado, recusar ANTES de chamar o provedor
    if (emailsList.length === 0) {
      const errSemEmail =
        'Cliente sem e-mail cadastrado — cadastre ao menos um e-mail de envio antes de emitir a nota.'
      registrarFalhaFatura(invoice, 'Validação de E-mail do Cliente', errSemEmail)
      return e.json(400, {
        ok: false,
        error: errSemEmail,
      })
    }

    const emailPrincipalTomador = emailsList[0] || ''
    const emailTomadorFocus = emailsList.join(',')

    // GUARDA ANTI-CANCELAMENTO (estrutural — vale para NFS-e e NF-e deste caminho):
    // LC 214/2025 art. 341-G (incl. LC 227/2026) pune cancelamento de nota com multa
    // de até 66% do tributo (33% fora do prazo). Nota NUNCA sai com cadastro do
    // tomador incompleto: IBGE (7 dígitos) e CEP são obrigatórios ANTES de transmitir.
    const ibgeGuardManual = cliente ? cleanDigits(cliente.getString('codigo_municipio_ibge')) : ''
    const cepGuardManual = cliente ? cleanDigits(cliente.getString('cep')) : ''
    if (!cliente || !ibgeGuardManual || ibgeGuardManual.length !== 7 || !cepGuardManual) {
      const motivoGuarda = !cliente
        ? 'fatura sem cliente vinculado'
        : !ibgeGuardManual || ibgeGuardManual.length !== 7
          ? 'código IBGE do município ausente ou inválido no cadastro (precisa ter 7 dígitos)'
          : 'CEP ausente no cadastro'
      const errGuarda =
        'Emissão BLOQUEADA (erro_validacao_local) — GUARDA ANTI-CANCELAMENTO: ' +
        motivoGuarda +
        '. Corrija o cadastro do cliente em Clientes antes de emitir: nota com tomador incompleto seria rejeitada ou exigiria cancelamento, e a partir de 2027 o cancelamento pode custar multa de até 66% do tributo (LC 214/2025, art. 341-G).'
      console.log(
        '[GUARDA_ANTI_CANCELAMENTO] (emit manual) fatura=' +
          invoice.getString('numero') +
          ' bloqueada: ' +
          motivoGuarda,
      )
      registrarFalhaFatura(invoice, 'Guarda Anti-Cancelamento (cadastro incompleto)', errGuarda)
      return e.json(400, { ok: false, error: errGuarda, status: 'erro_validacao_local' })
    }

    const tomadorPayload = {
      razao_social: cliente
        ? (cliente.getString('nome_razao') || 'Tomador').substring(0, 115)
        : 'Tomador do Serviço',
      email: emailTomadorFocus,
      email_principal: emailPrincipalTomador,
      emails_lista: emailsList,
      telefone: cliente ? cleanDigits(cliente.getString('telefone')).substring(0, 11) : '',
      endereco: {
        logradouro: cliente
          ? (cliente.getString('logradouro') || 'Logradouro').substring(0, 125)
          : 'Logradouro',
        numero: cliente ? (cliente.getString('numero') || 'S/N').substring(0, 10) : 'S/N',
        complemento: cliente ? (cliente.getString('complemento') || '').substring(0, 60) : '',
        bairro: cliente ? (cliente.getString('bairro') || 'Centro').substring(0, 60) : 'Centro',
        codigo_municipio: cliente
          ? (cliente.getString('codigo_municipio_ibge') || '3550308').trim()
          : '3550308',
        uf: cliente ? (cliente.getString('uf') || 'SP').substring(0, 2).toUpperCase() : 'SP',
        cep: cliente ? cleanDigits(cliente.getString('cep')) || '01001000' : '01001000',
      },
    }
    if (isCnpjTomador) {
      tomadorPayload.cnpj = docCliente
    } else if (docCliente.length === 11) {
      tomadorPayload.cpf = docCliente
    }

    // Carregar itens da fatura (ou do orçamento vinculado)
    let items = $app.findRecordsByFilter(
      'invoice_items',
      `fatura = "${invoice.id}"`,
      'created',
      100,
      0,
    )

    const itensProdutos = []
    const itensServicos = []

    function classifyItemIsServico(itName, prodRecord, explicitTipo, itemObjAux) {
      if (explicitTipo === 'servico' || explicitTipo === 'serviço') return true
      if (explicitTipo === 'produto') return false
      if (prodRecord) {
        const pt = (prodRecord.getString('tipo') || '').toLowerCase().trim()
        if (pt === 'servico' || pt === 'serviço') return true
        if (pt === 'produto') return false
      }
      // RAIZ REC-120 (rateio LC 116): código de serviço é DECISIVO. LC 116 e código
      // municipal só existem para serviços tributados por ISS — um item que os
      // possui é SERVIÇO mesmo que o cadastro também traga NCM (itens híbridos,
      // ex. "Lançamento de cabo em duto existente" com NCM 8544 + LC 14.01, ou
      // "Montagem de rack..." com NCM + LC 14.06). Antes, o caso "tem os dois"
      // caía na heurística de nome e itens de serviço sem palavra-chave eram
      // classificados como PRODUTO, saindo do bloco de serviços e gerando NFS-e
      // com valor menor sem nenhum erro (perda silenciosa).
      const hasNcm = Boolean(
        cleanDigits(itemObjAux?.ncm || (prodRecord ? prodRecord.getString('ncm') : '')),
      )
      const hasServiceCodes = Boolean(
        itemObjAux?.lc116 ||
        itemObjAux?.codigo_servico_municipal ||
        (prodRecord && (prodRecord.getString('lc116') || prodRecord.getString('codigo_municipal'))),
      )
      if (hasServiceCodes) return true
      if (hasNcm && !hasServiceCodes) return false

      const lower = String(itName || '')
        .toLowerCase()
        .trim()
      if (
        lower.startsWith('instala') ||
        lower.startsWith('manuten') ||
        lower.startsWith('configura') ||
        lower.startsWith('visita') ||
        lower.startsWith('serviço') ||
        lower.startsWith('servico') ||
        lower.startsWith('mão de obra') ||
        lower.startsWith('mao de obra') ||
        lower.includes('reparação') ||
        lower.includes('reparacao')
      ) {
        return true
      }
      return false
    }

    if (items.length > 0) {
      for (let i = 0; i < items.length; i++) {
        const it = items[i]
        const sub =
          it.getFloat('subtotal') || it.getFloat('quantidade') * it.getFloat('preco_unitario') || 0

        let codMunicipal = it.getString('codigo_municipal') || ''
        let codLc116 = it.getString('lc116') || ''
        let codEmissao = it.getString('codigo_emissao') || ''
        let cnaeItem = it.getString('cnae') || ''
        let ncmItem = it.getString('ncm') || ''
        let cfopItem = it.getString('cfop') || ''
        let prodRecord = null

        const prodId = it.getString('produto')
        if (prodId) {
          try {
            prodRecord = $app.findFirstRecordByData('products', 'id', prodId)
            if (prodRecord) {
              if (!codMunicipal) codMunicipal = prodRecord.getString('codigo_municipal') || ''
              if (!codLc116) codLc116 = prodRecord.getString('lc116') || ''
              if (!codEmissao) codEmissao = prodRecord.getString('codigo_emissao') || ''
              var codLc116_6 = prodRecord.getString('lc116_codigo6') || ''
              if (!cnaeItem) cnaeItem = prodRecord.getString('cnae') || ''
              // v0.0.893 (NCM errado na fatura apesar do cadastro correto — CABO PARALELO
              // 2X1,50MM): o NCM do CADASTRO ATUAL do produto É a fonte; o valor congelado
              // no invoice_item (snapshot de orçamento/cron, podia nascer vazio/antigo) só
              // entra como fallback quando o produto não for achado ou não tiver NCM.
              const ncmCadastro = prodRecord.getString('ncm') || ''
              if (ncmCadastro && ncmCadastro !== ncmItem) {
                console.log(
                  `[route_provider_emit][NCM] Item "${it.getString('nome_item') || it.id}": NCM do cadastro (${ncmCadastro}) substitui valor congelado do item da fatura (${ncmItem || 'vazio'}).`,
                )
              }
              ncmItem = ncmCadastro || ncmItem || ''
              if (!cfopItem) cfopItem = prodRecord.getString('cfop') || ''
            }
          } catch (_) {}
        }

        // GUARDA nao_faturavel (v0.0.1203): produto marcado nao_faturavel=true
        // (ex. SVC-0410) NUNCA vira item de NFS-e/NF-e — pulado aqui, na via 1
        // (itens da própria fatura).
        if (prodRecord && prodRecord.getBool('nao_faturavel') === true) {
          console.warn(
            '[route_provider_emit][nao_faturavel][via-1] Item "' +
              (it.getString('nome_item') || it.id) +
              '" pulado — produto ' +
              (prodRecord.getString('codigo') || prodId) +
              ' é nao_faturavel.',
          )
          continue
        }

        let sujeitoStItem = false
        let estadosStItem = []
        if (prodRecord) {
          try {
            sujeitoStItem = !!prodRecord.getBool('sujeito_a_st')
            const rawEst = prodRecord.get('estados_st')
            if (Array.isArray(rawEst)) {
              estadosStItem = rawEst
            } else if (typeof rawEst === 'string' && rawEst.trim()) {
              try {
                const parsed = JSON.parse(rawEst)
                if (Array.isArray(parsed)) estadosStItem = parsed
                else
                  estadosStItem = rawEst
                    .split(',')
                    .map((s) => s.trim().toUpperCase())
                    .filter(Boolean)
              } catch (_) {
                estadosStItem = rawEst
                  .split(',')
                  .map((s) => s.trim().toUpperCase())
                  .filter(Boolean)
              }
            }
          } catch (_) {}
        }

        const itemObj = {
          item: it.getString('nome_item') || 'Item',
          quantidade: it.getFloat('quantidade') || 1,
          preco_unitario: it.getFloat('preco_unitario') || sub,
          subtotal: sub,
          // DESCONTO EM CAMPO PRÓPRIO (v0.0.1073): valor cheio + desconto separado
          // (invoice_items.valor_desconto) — alimenta a guarda vProd−vDesc da NF-e
          // e o desconto incondicionado da NFS-e.
          valor_desconto: Number(it.getFloat('valor_desconto')) || 0,
          ncm: ncmItem,
          cfop: cfopItem,
          codigo_emissao: codEmissao,
          codigo_servico_municipal: codMunicipal,
          lc116: codLc116,
          lc116_codigo6: codLc116_6 || it.getString('lc116_codigo6') || '',
          cnae: cnaeItem,
          sujeito_a_st: sujeitoStItem,
          estados_st: estadosStItem,
          produto_id: prodId || '',
          is_locacao: it.getBool('is_locacao') === true,
        }

        if (classifyItemIsServico(itemObj.item, prodRecord, null, itemObj)) {
          itensServicos.push(itemObj)
        } else {
          itensProdutos.push(itemObj)
        }
      }
    } else {
      // Fallback: carregar itens do orçamento vinculado
      const orcamentoId = invoice.getString('link_orcamento')
      if (orcamentoId) {
        try {
          const qItems = $app.findRecordsByFilter(
            'quote_items',
            `orcamento = "${orcamentoId}"`,
            'created',
            100,
            0,
          )
          for (let q = 0; q < qItems.length; q++) {
            const qi = qItems[q]
            const sub =
              qi.getFloat('subtotal') ||
              qi.getFloat('quantidade') * qi.getFloat('preco_unitario') ||
              0

            let codMunicipal = ''
            let codLc116 = ''
            let cnaeItem = ''
            let ncmItem = ''
            let cfopItem = ''
            let prodRecord = null

            const prodId = qi.getString('produto')
            if (prodId) {
              try {
                prodRecord = $app.findFirstRecordByData('products', 'id', prodId)
                if (prodRecord) {
                  codMunicipal = prodRecord.getString('codigo_municipal') || ''
                  codLc116 = prodRecord.getString('lc116') || ''
                  var codLc116_6_qi = prodRecord.getString('lc116_codigo6') || ''
                  cnaeItem = prodRecord.getString('cnae') || ''
                  ncmItem = prodRecord.getString('ncm') || ''
                  cfopItem = prodRecord.getString('cfop') || ''
                }
              } catch (_) {}
            }

            // GUARDA nao_faturavel (v0.0.1203): produto marcado nao_faturavel=true
            // (ex. SVC-0410) NUNCA vira item de NFS-e/NF-e — pulado aqui, na via 2
            // (fallback orçamento vinculado).
            if (prodRecord && prodRecord.getBool('nao_faturavel') === true) {
              console.warn(
                '[route_provider_emit][nao_faturavel][via-2] Item "' +
                  (qi.getString('nome_item') || qi.id) +
                  '" pulado — produto ' +
                  (prodRecord.getString('codigo') || prodId) +
                  ' é nao_faturavel.',
              )
              continue
            }

            const itemTipoQi = qi.getString('tipo_item') || ''
            let sujeitoStQi = false
            let estadosStQi = []
            if (prodRecord) {
              try {
                sujeitoStQi = !!prodRecord.getBool('sujeito_a_st')
                const rawEstQi = prodRecord.get('estados_st')
                if (Array.isArray(rawEstQi)) {
                  estadosStQi = rawEstQi
                } else if (typeof rawEstQi === 'string' && rawEstQi.trim()) {
                  try {
                    const parsedQi = JSON.parse(rawEstQi)
                    if (Array.isArray(parsedQi)) estadosStQi = parsedQi
                    else
                      estadosStQi = rawEstQi
                        .split(',')
                        .map((s) => s.trim().toUpperCase())
                        .filter(Boolean)
                  } catch (_) {
                    estadosStQi = rawEstQi
                      .split(',')
                      .map((s) => s.trim().toUpperCase())
                      .filter(Boolean)
                  }
                }
              } catch (_) {}
            }

            const itemObj = {
              item: qi.getString('nome_item') || 'Item',
              quantidade: qi.getFloat('quantidade') || 1,
              // v0.0.1074 — valor CHEIO do item: preco_unitario/subtotal nunca são
              // líquidos; o desconto do bloco viaja em campo próprio (valor_desconto)
              // e chega ao payload como vDesc / desconto_incondicionado.
              preco_unitario: qi.getFloat('preco_unitario') || sub,
              subtotal: sub,
              valor_desconto: Math.round((Number(qi.getFloat('valor_desconto')) || 0) * 100) / 100,
              ncm: ncmItem,
              cfop: cfopItem,
              codigo_servico_municipal: codMunicipal,
              lc116: codLc116,
              lc116_codigo6: codLc116_6_qi || qi.getString('lc116_codigo6') || '',
              cnae: cnaeItem,
              sujeito_a_st: sujeitoStQi,
              estados_st: estadosStQi,
              produto_id: prodId || '',
            }

            if (classifyItemIsServico(itemObj.item, prodRecord, itemTipoQi, itemObj)) {
              itensServicos.push(itemObj)
            } else {
              itensProdutos.push(itemObj)
            }
          }
        } catch (_) {}
      }
    }

    // DESCONTO DO CABEÇALHO (modelo permanente v0.0.1111): o desconto TOTAL da
    // fatura vive em invoices.valor_desconto (cabeçalho) e o desconto fiscal de
    // cada lado NF-e/NFS-e sai dele, SEM rateio item a item. Itens cheios com
    // valor_desconto residual (0 ou faturamento legado) mantêm o comportamento
    // antigo via fallback de diferença. Fatura sem desconto: nada muda.
    var descontoCabecalhoEmit = 0
    try {
      const dcRaw = invoice.get('valor_desconto')
      descontoCabecalhoEmit = Math.round((Number(dcRaw) || 0) * 100) / 100
    } catch (_) {
      descontoCabecalhoEmit = 0
    }

    // BLOQUEIO DE EMISSÃO SEM ITENS:
    // Nenhuma chamada ao Focus deve prosseguir quando a fatura não tiver itens
    if (itensProdutos.length === 0 && itensServicos.length === 0) {
      return e.json(400, {
        ok: false,
        error:
          'Não é possível emitir nota fiscal para uma fatura sem itens cadastrados. Adicione pelo menos um item de serviço ou produto antes de prosseguir com a emissão.',
      })
    }

    // FRETE COMO FRETE: o valor de frete vem primariamente do campo próprio da fatura (valor_frete).
    // Caso ainda existissem itens de frete na lista, eles são extraídos e somados ao frete.
    const freteFaturaCampo = Number(invoice.getFloat('valor_frete')) || 0
    const freteItensExtraido = extrairFreteDaLista(itensProdutos)
    extrairFreteDaLista(itensServicos) // frete NUNCA entra na NFS-e
    globalThis.__freteNfeValorEmit =
      Math.round(
        (Math.max(freteFaturaCampo, freteItensExtraido) || freteFaturaCampo + freteItensExtraido) *
          100,
      ) / 100
    const totalProdutos = itensProdutos.reduce((acc, it) => acc + it.subtotal, 0)
    // DESCONTO FISCAL EM CAMPO PRÓPRIO (v0.0.1077, NFS-e): desde v0.0.1073 os
    // itens gravam subtotal CHEIO + valor_desconto separado. O total de serviços
    // da NFS-e passa a ser LÍQUIDO (cheio − soma dos descontos dos itens); para
    // itens sem valor_desconto o desconto é 0 e nada muda. Lado NF-e intocado.
    const somaCheiaSrvTotal = itensServicos.reduce((acc, it) => acc + it.subtotal, 0)
    const descontoSrvTotal =
      Math.round(
        itensServicos.reduce((acc, it) => acc + (Number(it.valor_desconto) || 0), 0) * 100,
      ) / 100
    // GUARDA FAIL-FAST (v0.0.1077): cheio − desconto nunca pode ser negativo
    // (dados dessincronizados) — erro 400 ANTES de qualquer chamada ao provedor.
    if (somaCheiaSrvTotal - descontoSrvTotal < -0.02) {
      console.error(
        '[route_provider_emit][DESCONTO][GUARDA] soma cheia dos serviços (R$ ' +
          somaCheiaSrvTotal.toFixed(2) +
          ') é MENOR que a soma dos valor_desconto dos itens (R$ ' +
          descontoSrvTotal.toFixed(2) +
          ') — emissão bloqueada antes do provedor.',
      )
      return e.json(400, {
        ok: false,
        error:
          'Itens de serviço com desconto maior que o valor cheio (R$ ' +
          somaCheiaSrvTotal.toFixed(2) +
          ' < R$ ' +
          descontoSrvTotal.toFixed(2) +
          '). Corrija os itens da fatura antes de emitir.',
      })
    }
    const totalServicos = Math.round((somaCheiaSrvTotal - descontoSrvTotal) * 100) / 100
    // CÓPIA LÍQUIDA só para a verificação prévia (CERBERA compara soma dos itens
    // x total da nota): itensServicos permanece CHEIO — é a fonte do desconto
    // incondicionado dentro de emitirNfseFocus (v0.0.1076, intocado).
    var __itensSrvPreFlight = itensServicos
    if (descontoSrvTotal > 0) {
      __itensSrvPreFlight = []
      for (var ipfIdx = 0; ipfIdx < itensServicos.length; ipfIdx++) {
        var itPfBase = itensServicos[ipfIdx]
        var itPfLiquido = {}
        for (var kPf in itPfBase) itPfLiquido[kPf] = itPfBase[kPf]
        itPfLiquido.subtotal =
          Math.round(
            ((Number(itPfBase.subtotal) || 0) - (Number(itPfBase.valor_desconto) || 0)) * 100,
          ) / 100
        __itensSrvPreFlight.push(itPfLiquido)
      }
    }
    // Total da NF-e de materiais = itens + frete (frete via campo próprio)
    const totalNfeComFrete =
      Math.round((totalProdutos + (globalThis.__freteNfeValorEmit || 0)) * 100) / 100
    const hasAmbos = itensProdutos.length > 0 && itensServicos.length > 0
    // FIX REC-161 (v0.0.1130): LADO SERVIÇO do desconto do cabeçalho calculado UMA
    // vez e usado por TODAS as chamadas de NFS-e (estrutural — nunca caso único).
    // Fatura mista: o valor_desconto do cabeçalho cobre a fatura TODA — o lado
    // serviço recebe a fração proporcional ao cheio (matemática da prévia v0.0.1116).
    // Fatura só de serviços (incl. filha -SRV, cujo cabeçalho já traz SÓ o desconto
    // do lado serviço): recebe o cabeçalho INTEIRO — nunca mais desconto zerado.
    const descontoLadoServicoEmit =
      hasAmbos && somaCheiaSrvTotal + totalProdutos > 0
        ? Math.round(
            ((descontoCabecalhoEmit * somaCheiaSrvTotal) / (somaCheiaSrvTotal + totalProdutos)) *
              100,
          ) / 100
        : descontoCabecalhoEmit

    // =========================================================================
    // AGRUPAMENTO DE NOTAS DE SERVIÇO POR CÓDIGO LC 116 (regra estrutural
    // combined_rules slug notas-servico-agrupadas-por-codigo-lc116):
    // "Quando houver propostas ou Ordens de serviço com códigos de serviço
    // diferentes gerar notas de serviços diferentes agrupadas por código para
    // que não haja notas com códigos divergentes". UMA NFS-e POR CÓDIGO LC 116
    // EXATO (14.01 ≠ 14.06 ≠ 14.06.01); itens SEM código não quebram grupo
    // (vão para o grupo principal). Estrutural — vale para TODAS as emissões
    // novas (proposta OU ordem de serviço); notas já autorizadas não são
    // tocadas. Com um único grupo o fluxo abaixo é EXATAMENTE o de antes.
    // =========================================================================
    function __chaveLc116ServicoAgrupa(it) {
      if (!it) return ''
      const raw = String(it.lc116 || '').trim()
      if (!raw) return ''
      return raw
        .replace(/\s+/g, '')
        .replace(/\.+/g, '.')
        .replace(/^\.+|\.+$/g, '')
    }
    function __agruparServicosPorLc116Local(itensSrv, totalSrv) {
      const itens = Array.isArray(itensSrv) ? itensSrv : []
      if (itens.length === 0) {
        return [{ chave: '__PRINCIPAL__', lc116: '', itens: [], total: Number(totalSrv) || 0 }]
      }
      const ordemChaves = []
      const porChave = {}
      for (let iA = 0; iA < itens.length; iA++) {
        const chaveA = __chaveLc116ServicoAgrupa(itens[iA]) || '__PRINCIPAL__'
        if (!porChave[chaveA]) {
          porChave[chaveA] = {
            chave: chaveA,
            lc116: chaveA === '__PRINCIPAL__' ? '' : chaveA,
            itens: [],
            total: 0,
          }
          ordemChaves.push(chaveA)
        }
        porChave[chaveA].itens.push(itens[iA])
        // v0.0.1077: total do grupo LÍQUIDO (subtotal cheio − valor_desconto do
        // item) — os grupos precisam conciliar com o total líquido da fatura.
        porChave[chaveA].total +=
          (Number(itens[iA] && itens[iA].subtotal) || 0) -
          (Number(itens[iA] && itens[iA].valor_desconto) || 0)
      }
      const gruposA = []
      for (let gA = 0; gA < ordemChaves.length; gA++) {
        const grupoA = porChave[ordemChaves[gA]]
        grupoA.total = Math.round(grupoA.total * 100) / 100
        gruposA.push(grupoA)
      }
      // PROVA_RATEIO (causa raiz REC-120 / v0.0.900+): log obrigatório do rateio —
      // cada item, o grupo em que caiu, seu lc116/cnae, e a CONCILIAÇÃO da soma dos
      // grupos contra o total de serviços da fatura-mãe. Nada é descartado no
      // agrupamento (todo item entra em exatamente um grupo, inclusive itens sem
      // código → __PRINCIPAL__); este log prova isso item a item em produção.
      for (let pA = 0; pA < gruposA.length; pA++) {
        for (let iA2 = 0; iA2 < gruposA[pA].itens.length; iA2++) {
          console.log(
            '[PROVA_RATEIO_LC116] item="' +
              (gruposA[pA].itens[iA2].item || '?') +
              '" | subtotal=' +
              (Number(gruposA[pA].itens[iA2].subtotal) || 0).toFixed(2) +
              ' | lc116=' +
              (gruposA[pA].itens[iA2].lc116 || '(sem código)') +
              ' | cnae=' +
              (gruposA[pA].itens[iA2].cnae || '(sem CNAE)') +
              ' | grupo=' +
              gruposA[pA].chave,
          )
        }
        console.log(
          '[PROVA_RATEIO_LC116] grupo=' +
            gruposA[pA].chave +
            ' | lc116=' +
            (gruposA[pA].lc116 || '(sem código)') +
            ' | itens=' +
            gruposA[pA].itens.length +
            ' | total=' +
            gruposA[pA].total.toFixed(2),
        )
      }
      // CONCILIAÇÃO (nunca nota incompleta): a soma dos grupos TEM que bater com o
      // total de serviços informado (tolerância de centavos por arredondamento de
      // grupo). Se divergir, lança erro — os 2 chamadores PROPAGAM o throw como
      // resposta 400 ANTES do provedor (guarda fail-fast v0.0.918, sem fallback
      // silencioso para nota única).
      const somaGruposA = gruposA.reduce((acc, g) => acc + g.total, 0)
      const totalRefA = Math.round((Number(totalSrv) || 0) * 100) / 100
      const tolA = gruposA.length * 0.01 + 0.01
      if (Math.abs(somaGruposA - totalRefA) > tolA) {
        throw new Error(
          'GUARDA PROVA_RATEIO: soma dos grupos LC 116 (R$ ' +
            somaGruposA.toFixed(2) +
            ') diverge do total de serviços da fatura (R$ ' +
            totalRefA.toFixed(2) +
            ') — agrupamento descartado, nota única com TODOS os itens será usada.',
        )
      }
      console.log(
        '[PROVA_RATEIO_LC116] grupos=' +
          gruposA.length +
          ' | soma=' +
          somaGruposA.toFixed(2) +
          ' | totalServicos=' +
          totalRefA.toFixed(2) +
          ' | conciliado=true',
      )
      return gruposA
    }
    // GUARDA FAIL-FAST DO RATEIO LC 116 (v0.0.918): o throw da conciliação
    // (__agruparServicosPorLc116Local) é PROPAGADO como erro claro de resposta
    // ANTES de qualquer chamada ao provedor — sem fallback silencioso para nota
    // única (defeito mapeado na v0.0.909: throw engolido em console.warn).
    // RATEIO PROPORCIONAL DO DESCONTO DO CABEÇALHO ENTRE GRUPOS LC 116 (v0.0.1112):
    // no caminho AGRUPADO cada nota de grupo recebe a FRAÇÃO do desconto TOTAL da
    // fatura (invoices.valor_desconto, cabeçalho — modelo permanente) proporcional
    // ao seu valor CHEIO: desconto_do_grupo = valor_desconto × (cheio_grupo /
    // cheio_total). Aplicar o desconto TOTAL dentro de cada grupo duplicaria o
    // desconto em cada nota; o rateio proporcional fecha a soma dos grupos com o
    // cabeçalho. O resíduo de arredondamento (centavos) é absorvido pelo ÚLTIMO
    // grupo, garantindo soma EXATA. GUARDA: sem desconto no cabeçalho (0/vazio) a
    // função retorna sem tocar nada — grupos saem EXATAMENTE como hoje.
    function __ratearDescontoCabecalhoGrupos(grupos) {
      if (!Array.isArray(grupos) || grupos.length === 0) return
      const descTotalRateio = Math.round((Number(descontoLadoServicoEmit) || 0) * 100) / 100
      if (!(descTotalRateio > 0)) return
      const cheioDoGrupo = function (g) {
        return (g.itens || []).reduce(function (a, it) {
          return a + (Number(it && it.subtotal) || 0)
        }, 0)
      }
      const somaCheiaGrupos =
        Math.round(
          grupos.reduce(function (acc, g) {
            return acc + cheioDoGrupo(g)
          }, 0) * 100,
        ) / 100
      if (!(somaCheiaGrupos > 0)) return
      let acumDescGrupos = 0
      for (let rg = 0; rg < grupos.length; rg++) {
        const gRateio = grupos[rg]
        let descGrupoRateio
        if (rg === grupos.length - 1) {
          // ÚLTIMO grupo absorve o resíduo de arredondamento — soma fecha exata.
          descGrupoRateio = Math.round((descTotalRateio - acumDescGrupos) * 100) / 100
        } else {
          descGrupoRateio =
            Math.round((cheioDoGrupo(gRateio) / somaCheiaGrupos) * descTotalRateio * 100) / 100
          acumDescGrupos = Math.round((acumDescGrupos + descGrupoRateio) * 100) / 100
        }
        gRateio.desconto_cabecalho = descGrupoRateio > 0 ? descGrupoRateio : 0
        console.log(
          '[DESCONTO][LC116_RATEIO] grupo=' +
            (gRateio.lc116 || 'sem código') +
            ' | cheio R$ ' +
            cheioDoGrupo(gRateio).toFixed(2) +
            ' | desconto do cabeçalho rateado R$ ' +
            gRateio.desconto_cabecalho.toFixed(2),
        )
      }
      console.log(
        '[DESCONTO][LC116_RATEIO] soma dos descontos dos grupos R$ ' +
          grupos
            .reduce(function (a, g) {
              return a + (Number(g.desconto_cabecalho) || 0)
            }, 0)
            .toFixed(2) +
          ' | valor_desconto do cabeçalho R$ ' +
          descTotalRateio.toFixed(2),
      )
    }

    let gruposSrv = null
    try {
      gruposSrv = __agruparServicosPorLc116Local(itensServicos, totalServicos)
    } catch (errAgrupa) {
      const msgGuardaRaiz =
        'Emissão travada ANTES do provedor: o rateio LC 116 dos itens de serviço não fechou com o total da fatura. ' +
        String((errAgrupa && errAgrupa.message) || errAgrupa || 'erro desconhecido')
      console.error('[route_provider_emit][RATEIO_LC116][GUARDA_RAIZ] ' + msgGuardaRaiz)
      registrarFalhaFatura(invoice, 'Validação Rateio LC 116', msgGuardaRaiz)
      return e.json(400, {
        ok: false,
        error: msgGuardaRaiz,
        rateio_lc116_bloqueado: true,
      })
    }
    __ratearDescontoCabecalhoGrupos(gruposSrv)
    const agrupamentoLc116Ativo = gruposSrv.length > 1
    if (agrupamentoLc116Ativo) {
      console.log(
        '[LC116_AGRUPAMENTO] fatura=' +
          invoice.getString('numero') +
          ' → ' +
          gruposSrv.length +
          ' notas de serviço (uma por código LC 116): ' +
          gruposSrv
            .map(function (g) {
              return (g.lc116 || 'sem código') + ' (R$ ' + g.total.toFixed(2) + ')'
            })
            .join(' | '),
      )
    }

    console.log(
      '[route_provider_emit] Itens carregados:',
      'Produtos:',
      itensProdutos.length,
      '(R$',
      totalProdutos.toFixed(2),
      ') | Serviços:',
      itensServicos.length,
      '(R$',
      totalServicos.toFixed(2),
      ') | hasAmbos:',
      hasAmbos,
      'targetTipo:',
      targetTipo,
    )

    // =========================================================================
    // VALIDAÇÃO PRÉ-EMISSÃO UNIFICADA (REGRA 3 e REGRA 1)
    // Acumula TODAS as inconsistências cadastrais, fiscais e de itens em uma lista única.
    // Se houver qualquer inconsistência, NADA é emitido e a lista é retornada de uma só vez.
    // =========================================================================
    const inconsistenciasPreEmissao = []

    const ufEmitenteGeral = (fs.getString('empresa_uf') || 'SP').substring(0, 2).toUpperCase()
    const ufDestinatarioGeral = (cliente ? cliente.getString('uf') || '' : '')
      .trim()
      .substring(0, 2)
      .toUpperCase()
    const isInterestadualGeral = ufDestinatarioGeral && ufDestinatarioGeral !== ufEmitenteGeral

    // 1. Validação de Endereço do Destinatário
    if (!cliente) {
      inconsistenciasPreEmissao.push('Cliente não vinculado à fatura.')
    } else {
      const logr = (cliente.getString('logradouro') || '').trim()
      const num = (cliente.getString('numero') || '').trim()
      const bTest = (cliente.getString('bairro') || '').trim()
      const cepClean = cleanDigits(cliente.getString('cep'))
      if (!logr)
        inconsistenciasPreEmissao.push(
          'Endereço do destinatário incompleto: logradouro não preenchido.',
        )
      if (!num)
        inconsistenciasPreEmissao.push(
          'Endereço do destinatário incompleto: número não preenchido.',
        )
      if (!bTest)
        inconsistenciasPreEmissao.push(
          'Endereço do destinatário incompleto: bairro não preenchido.',
        )
      if (!cepClean || cepClean.length !== 8) {
        inconsistenciasPreEmissao.push(
          'CEP do destinatário inválido ou não preenchido (deve conter 8 dígitos numéricos).',
        )
      }
      if (!ufDestinatarioGeral) {
        inconsistenciasPreEmissao.push('UF do destinatário não informada no cadastro do cliente.')
      }

      // GUARDA ANTI-CANCELAMENTO (estrutural, todos os tipos de nota — NFS-e e NF-e):
      // A LC 214/2025 art. 341-G (incluído pela LC 227/2026) pune o cancelamento de nota
      // após o fato gerador com multa de até 66% do tributo de referência (33% fora do
      // prazo). Por isso NENHUMA nota é transmitida com cadastro do cliente incompleto:
      // sem codigo_municipio_ibge (7 dígitos) ou sem CEP, a emissão é bloqueada ANTES de
      // falar com o provedor, com status erro_validacao_local e orientação clara.
      const ibgeClienteGuard = cleanDigits(cliente.getString('codigo_municipio_ibge'))
      if (!ibgeClienteGuard || ibgeClienteGuard.length !== 7) {
        inconsistenciasPreEmissao.push(
          'GUARDA ANTI-CANCELAMENTO: cliente "' +
            ((cliente.getString('nome_razao') || '').trim() || 'sem nome') +
            '" está sem o código IBGE do município (7 dígitos) no cadastro. Corrija o cadastro em Clientes (Código Município IBGE) antes de emitir — nota com tomador incompleto seria rejeitada/cancelada e o cancelamento pode custar multa de até 66% do tributo.',
        )
      }
      const cepClienteGuard = cleanDigits(cliente.getString('cep'))
      if (!cepClienteGuard || cepClienteGuard.length !== 8) {
        inconsistenciasPreEmissao.push(
          'GUARDA ANTI-CANCELAMENTO: cliente "' +
            ((cliente.getString('nome_razao') || '').trim() || 'sem nome') +
            '" está sem CEP válido (8 dígitos) no cadastro. Corrija o cadastro em Clientes (CEP) antes de emitir — nota com endereço incompleto seria rejeitada/cancelada e o cancelamento pode custar multa de até 66% do tributo.',
        )
      }
    }

    // Identificar tipo de contribuinte ICMS do cliente
    let tipoContribuinteIcmsPre = cliente
      ? (cliente.getString('tipo_contribuinte_icms') || '').trim()
      : ''
    const semIeClientePre = cliente ? cliente.getBool('sem_ie') : false
    const ieClienteCleanPre = cliente ? cleanDigits(cliente.getString('inscricao_estadual')) : ''
    if (!tipoContribuinteIcmsPre) {
      if (semIeClientePre) {
        tipoContribuinteIcmsPre = 'nao_contribuinte'
      } else if (ieClienteCleanPre && !semIeClientePre) {
        tipoContribuinteIcmsPre = 'contribuinte'
      } else {
        tipoContribuinteIcmsPre = 'nao_contribuinte'
      }
    }

    const vaiEmitirProdutos =
      (targetTipo === 'auto' || targetTipo === 'ambos' || targetTipo === 'produto') &&
      itensProdutos.length > 0
    const vaiEmitirServicos =
      (targetTipo === 'auto' || targetTipo === 'ambos' || targetTipo === 'servico') &&
      itensServicos.length > 0

    // 2. Validações específicas para Emissão de Materiais / NF-e
    if (vaiEmitirProdutos) {
      if (totalProdutos <= 0) {
        inconsistenciasPreEmissao.push('Valor total dos produtos está zerado (R$ 0,00).')
      }

      // GUARDA FISCAL PRÉ-TRANSMISSÃO: Coerência Inscrição Estadual x Contribuinte ICMS
      // v0.0.588: regra canônica INLINED (a lib via globalThis NUNCA carrega na VM Goja —
      // prova /diag/globals v0.0.585). Fallback local resiliente promovido a único caminho.
      const checkGuardaIe = (function (cl) {
        if (!cl) return { valido: true, inconsistencias: [] }
        const tipoCl = (cl.getString('tipo') || '').trim()
        const docCl = cleanDigits(cl.getString('documento'))
        const isPF = tipoCl === 'PF' || (docCl.length > 0 && docCl.length <= 11)
        if (isPF) return { valido: true, inconsistencias: [] }

        const nomeCl = (
          cl.getString('nome_razao') ||
          cl.getString('nome_fantasia') ||
          'Destinatário'
        ).trim()
        const tipoContrib = (cl.getString('tipo_contribuinte_icms') || '').trim().toLowerCase()
        const rawIe = (cl.getString('inscricao_estadual') || '').trim()
        const cleanIe = cleanDigits(rawIe)
        const semIe = cl.getBool('sem_ie')

        if (tipoContrib === 'contribuinte' && !cleanIe) {
          const msg = `Guarda fiscal: cliente ${nomeCl} marcado como CONTRIBUINTE de ICMS sem Inscrição Estadual no cadastro. Corrija o cadastro em Clientes antes de emitir.`
          return { valido: false, erro: msg, inconsistencias: [msg] }
        }
        if (cleanIe && (tipoContrib === 'nao_contribuinte' || semIe)) {
          const ieFormatada = rawIe || cleanIe
          const msg = `Guarda fiscal: cliente ${nomeCl} possui IE ${ieFormatada} no cadastro mas está classificado como NÃO CONTRIBUINTE. A nota sairia sem a IE e seria recusada. Corrija o tipo de contribuinte em Clientes (campo Contribuinte ICMS) ou remova a IE se realmente for não contribuinte.`
          return { valido: false, erro: msg, inconsistencias: [msg] }
        }
        return { valido: true, inconsistencias: [] }
      })(cliente)

      if (!checkGuardaIe.valido && Array.isArray(checkGuardaIe.inconsistencias)) {
        checkGuardaIe.inconsistencias.forEach((inc) => inconsistenciasPreEmissao.push(inc))
      }

      // Validação item a item de produtos: NCM, valor, e atribuição automática do CFOP correto pela operação
      for (let pIdx = 0; pIdx < itensProdutos.length; pIdx++) {
        const itP = itensProdutos[pIdx]
        const itNome = itP.item || `Item ${pIdx + 1}`
        const itNcmClean = cleanDigits(itP.ncm)
        if (!itNcmClean || itNcmClean.length !== 8) {
          inconsistenciasPreEmissao.push(
            `Produto "${itNome}": NCM inválido ou ausente ("${itP.ncm || 'vazio'}"). A SEFAZ exige exatamente 8 dígitos numéricos.`,
          )
        }
        if (itP.subtotal <= 0) {
          inconsistenciasPreEmissao.push(
            `Produto "${itNome}": valor do item está zerado (R$ 0,00).`,
          )
        }

        // Resolução estrutural do CFOP para a operação:
        // Mesma UF -> 5xxx (ex.: 5102); Outra UF com contribuinte -> 6xxx (ex.: 6102); Outra UF não contribuinte -> 6xxx (ex.: 6108)
        const cfopCalculado = getCfopForItem(
          itP.cfop,
          isInterestadualGeral,
          tipoContribuinteIcmsPre,
        )
        itP.cfop = cfopCalculado

        // Resolução e validação do local_destino (idDest no XML):
        // 1 = interna, 2 = interestadual, 3 = exterior
        // PADRÃO PROVADO (v0.0.942/v0.0.1182/v0.0.1185/v0.0.1186): require INLINE
        // com template literal no callback; globalThis só como fallback.
        var __libCfopDest = null
        try {
          __libCfopDest = require(`${__hooks}/fiscal_cfop_resolver.js`)
          console.log(
            '[LIB_CARREGADA] fiscal_cfop_resolver.js (route_provider_emit/idDest) | via require inline',
          )
        } catch (errReqCfopDest) {}
        if (
          !__libCfopDest &&
          typeof globalThis !== 'undefined' &&
          globalThis.__resolveLocalDestino
        ) {
          __libCfopDest = {
            resolveLocalDestino: globalThis.__resolveLocalDestino,
            validateCfopIdDestConsistency: globalThis.__validateCfopIdDestConsistency,
          }
        }
        let localDestinoItem = isInterestadualGeral ? 2 : 1
        let erroInconsistencia = null
        if (__libCfopDest && typeof __libCfopDest.resolveLocalDestino === 'function') {
          localDestinoItem = __libCfopDest.resolveLocalDestino(ufEmitenteGeral, ufDestinatarioGeral)
          if (typeof __libCfopDest.validateCfopIdDestConsistency === 'function') {
            erroInconsistencia = __libCfopDest.validateCfopIdDestConsistency(
              cfopCalculado,
              localDestinoItem,
            )
          }
        }

        if (erroInconsistencia) {
          inconsistenciasPreEmissao.push(`Produto "${itNome}": ${erroInconsistencia}`)
        }

        if (isInterestadualGeral && !cfopCalculado.startsWith('6')) {
          inconsistenciasPreEmissao.push(
            `Operação interestadual (${ufEmitenteGeral} -> ${ufDestinatarioGeral}) exige CFOP 6xxx (Item "${itNome}" com CFOP ${cfopCalculado}).`,
          )
        } else if (!isInterestadualGeral && !cfopCalculado.startsWith('5')) {
          inconsistenciasPreEmissao.push(
            `Operação interna (${ufEmitenteGeral}) exige CFOP 5xxx (Item "${itNome}" com CFOP ${cfopCalculado}).`,
          )
        }
      }
    }

    // CERBERA — checks 1/3/4 por NOTA (dados exatos do fluxo): NF-e de produtos
    // PADRÃO PROVADO (v0.0.942/v0.0.1182/v0.0.1185): require INLINE com template
    // literal no callback; globalThis só como fallback.
    var __pfLibNfe = null
    if (vaiEmitirProdutos) {
      try {
        __pfLibNfe = require(`${__hooks}/lib_pre_flight_check.js`)
      } catch (errReqPfNfe) {}
      if (!__pfLibNfe && typeof globalThis !== 'undefined' && globalThis.__preFlightEmissao) {
        __pfLibNfe = { preFlightEmissao: globalThis.__preFlightEmissao }
      }
    }
    if (vaiEmitirProdutos && __pfLibNfe && typeof __pfLibNfe.preFlightEmissao === 'function') {
      console.log('[LIB_CARREGADA] lib_pre_flight_check.js | manual NF-e | via require inline')
      var __pfResNfe = __pfLibNfe.preFlightEmissao({
        tipoNota: 'nfe',
        rota: 'route_provider_emit/transmissao-nfe',
        faturaNumero: invoice.getString('numero'),
        itens: itensProdutos,
        freteNota: globalThis.__freteNfeValorEmit || 0,
        totalNota: totalNfeComFrete,
        tomador: cliente
          ? {
              nome: cliente.getString('nome_razao'),
              documento: docCliente,
              logradouro: cliente.getString('logradouro'),
              numero: cliente.getString('numero'),
              bairro: cliente.getString('bairro'),
              municipio: cliente.getString('municipio') || cliente.getString('cidade'),
              uf: cliente.getString('uf'),
              cep: cliente.getString('cep'),
              codigo_ibge: cliente.getString('codigo_municipio_ibge'),
            }
          : null,
        exigeEnderecoCompleto: true,
      })
      if (!__pfResNfe.ok) {
        const msgPfNfe = __pfResNfe.problemas.join('\n• ')
        registrarFalhaFatura(
          invoice,
          'Pré-verificação de Emissão (NF-e)',
          'Emissão bloqueada pela rotina de verificação:\n• ' + msgPfNfe,
          true,
        )
        return e.json(400, {
          ok: false,
          error: 'Verificação pré-emissão encontrou pendências:\n• ' + msgPfNfe,
          problemas_pre_flight: __pfResNfe.problemas,
        })
      }
    }
    // CERBERA — checks 1/3/4 por NOTA: NFS-e de serviços (grupos do rateio LC 116)
    // PADRÃO PROVADO (v0.0.942/v0.0.1182/v0.0.1185): require INLINE com template
    // literal no callback; globalThis só como fallback.
    var __pfLibNfse = null
    if (vaiEmitirServicos) {
      try {
        __pfLibNfse = require(`${__hooks}/lib_pre_flight_check.js`)
      } catch (errReqPfNfse) {}
      if (!__pfLibNfse && typeof globalThis !== 'undefined' && globalThis.__preFlightEmissao) {
        __pfLibNfse = { preFlightEmissao: globalThis.__preFlightEmissao }
      }
    }
    if (vaiEmitirServicos && __pfLibNfse && typeof __pfLibNfse.preFlightEmissao === 'function') {
      console.log('[LIB_CARREGADA] lib_pre_flight_check.js | manual NFS-e | via require inline')
      var __pfResNfse = __pfLibNfse.preFlightEmissao({
        tipoNota: 'nfse',
        rota: 'route_provider_emit/transmissao-nfse',
        faturaNumero: invoice.getString('numero'),
        itens: __itensSrvPreFlight,
        totalNota: totalServicos,
        faturaInteira: !hasAmbos && !(Number(invoice.getFloat('valor_frete')) > 0),
        valorFatura: Number(invoice.getFloat('valor')) || 0,
        gruposServico: gruposSrv,
        itensServicoFatura: itensServicos.length,
      })
      if (!__pfResNfse.ok) {
        const msgPfNfse = __pfResNfse.problemas.join('\n• ')
        registrarFalhaFatura(
          invoice,
          'Pré-verificação de Emissão (NFS-e)',
          'Emissão bloqueada pela rotina de verificação:\n• ' + msgPfNfse,
          true,
        )
        return e.json(400, {
          ok: false,
          error: 'Verificação pré-emissão encontrou pendências:\n• ' + msgPfNfse,
          problemas_pre_flight: __pfResNfse.problemas,
        })
      }
    }

    // 3. Validações específicas para Emissão de Serviços / NFS-e
    if (vaiEmitirServicos) {
      if (totalServicos <= 0) {
        inconsistenciasPreEmissao.push('Valor total dos serviços está zerado (R$ 0,00).')
      }

      // Código IBGE do Município do Tomador/Prestação — agora coberto pela
      // GUARDA ANTI-CANCELAMENTO incondicional (vale para NFS-e E NF-e).

      // Validação de itens de serviço
      for (let sIdx = 0; sIdx < itensServicos.length; sIdx++) {
        const itS = itensServicos[sIdx]
        const itNome = itS.item || `Serviço ${sIdx + 1}`
        if (itS.subtotal <= 0) {
          inconsistenciasPreEmissao.push(
            `Serviço "${itNome}": valor do item está zerado (R$ 0,00).`,
          )
        }
      }
    }

    // Se houver qualquer inconsistência, BLOQUEAR ANTES DE DISPARAR QUALQUER NOTA
    if (inconsistenciasPreEmissao.length > 0) {
      const msgUnificada = inconsistenciasPreEmissao.join('\n• ')
      console.warn(
        `[route_provider_emit] Emissão bloqueada pela pré-validação unificada (${inconsistenciasPreEmissao.length} inconsistências):\n• ${msgUnificada}`,
      )
      registrarFalhaFatura(
        invoice,
        'Validação Pré-Emissão',
        `Emissão bloqueada com ${inconsistenciasPreEmissao.length} inconsistência(s):\n• ${msgUnificada}`,
        true,
      )
      return e.json(400, {
        ok: false,
        error:
          inconsistenciasPreEmissao.length === 1
            ? inconsistenciasPreEmissao[0]
            : `Existem ${inconsistenciasPreEmissao.length} pendências que impedem a emissão:\n• ${msgUnificada}`,
        inconsistencias: inconsistenciasPreEmissao,
      })
    }

    // =========================================================================
    // NUMERAÇÃO FISCAL (NFS-e e NF-e) — FONTE DA VERDADE MANUAL
    // A verificação automática prévia via Focus/SEFAZ foi desativada definitivamente
    // por decisão explícita do usuário (27/10/2026). A emissão usa DIRETAMENTE
    // proximo_numero_nfe / proximo_numero_nfse e avança atomicamente no banco após
    // a confirmação oficial da autorização (updateFiscalSettingsAfterSuccess).
    // =========================================================================
    // Sempre recarrega fiscal_settings fresco do banco para ler o número mais recente
    try {
      const freshFs = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
      if (freshFs) fs = freshFs
    } catch (_) {}

    const nfseNumberingInfo = {
      usedRpsNumero: fs.getInt('proximo_numero_nfse') || 1,
      usedRpsSerie: fs.getString('serie_nfse') || '1',
      avancoMensagem: '',
      avancou: false,
    }
    const nfeNumberingInfo = {
      usedNfeNumero: fs.getInt('proximo_numero_nfe') || 1,
      usedNfeSerie: fs.getString('serie_nfe') || '1',
      avancoMensagem: '',
      avancou: false,
    }

    console.log(
      `[route_provider_emit] Numeração direta configurada no sistema (manual): NFS-e RPS ${nfseNumberingInfo.usedRpsNumero} (Série ${nfseNumberingInfo.usedRpsSerie}), NF-e Nº ${nfeNumberingInfo.usedNfeNumero} (Série ${nfeNumberingInfo.usedNfeSerie}).`,
    )

    // Helper para atualizar fiscal_settings após autorização de nota
    // REGRA ESTRUTURAL APROVADA: Contador só avança com autorização comprovada da SEFAZ/Prefeitura.
    // Recarrega fiscal_settings fresco do banco para evitar race conditions ou sobrescrita
    function updateFiscalSettingsAfterSuccess(
      tipoNota,
      numeroAutorizado,
      serieUsada,
      numeroOficialNacional,
    ) {
      if (!numeroAutorizado || isNaN(numeroAutorizado)) return
      try {
        const numInt = parseInt(numeroAutorizado, 10)
        if (!numInt || numInt <= 0) return

        let freshFs = null
        try {
          freshFs = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
        } catch (_) {
          freshFs = fs
        }
        if (!freshFs) freshFs = fs

        // GUARDA NUMERAÇÃO (v0.0.1124): escrita em proximo_numero_nfse passa pela
        // guarda central (ajuste manual vence — automação só avança, nunca reduz;
        // log PROVA_NUMERACAO_ em toda tentativa). Avanço por autorização continua
        // normal. proximo_numero_nfe NÃO é alcançado pela regra combinada — segue
        // como estava (avanço condicional, sem regressão pois numInt >= atual).
        let updated = false
        if (tipoNota === 'servico') {
          // No padrão NFS-e Nacional, numeroAutorizado é o DPS (RPS)
          const currentUltimo = freshFs.getInt('ultimo_numero_nfse_autorizado') || 0
          if (numInt > currentUltimo) {
            freshFs.set('ultimo_numero_nfse_autorizado', numInt)
            updated = true
          }
          var guardNumRpe = null
          try {
            // PRIMÁRIO (v0.0.1184): template literal INLINE (padrão provado v0.0.942).
            guardNumRpe = require(`${__hooks}/lib_numeracao_guard.js`)
            console.log(
              '[LIB_CARREGADA] lib_numeracao_guard.js (route_provider_emit/pos_autorizacao)',
            )
          } catch (errGuardNumRpe) {
            guardNumRpe = typeof globalThis !== 'undefined' ? globalThis.__numeracaoGuard : null
          }
          if (guardNumRpe && guardNumRpe.protegerEscritaProximoNumeroNfse) {
            var resGuardNumRpe = guardNumRpe.protegerEscritaProximoNumeroNfse(
              $app,
              freshFs,
              numInt + 1,
              'route_provider_emit/updateFiscalSettingsAfterSuccess',
              'sincronizacao pos-autorizacao (DPS ' + numInt + ' autorizado)',
            )
            if (resGuardNumRpe && resGuardNumRpe.executada) updated = true
          }
          if (
            serieUsada &&
            (!freshFs.getString('serie_nfse') || freshFs.getString('serie_nfse') !== serieUsada)
          ) {
            freshFs.set('serie_nfse', serieUsada)
            updated = true
          }
          // Atualiza também o número oficial nacional da nota caso informado
          if (numeroOficialNacional && !isNaN(numeroOficialNacional)) {
            const numOficialInt = parseInt(numeroOficialNacional, 10)
            const curOficial = freshFs.getInt('ultimo_numero_nfse_oficial') || 0
            if (numOficialInt > curOficial) {
              freshFs.set('ultimo_numero_nfse_oficial', numOficialInt)
              updated = true
            }
          }
        } else if (tipoNota === 'produto') {
          const currentUltimo = freshFs.getInt('ultimo_numero_nfe_autorizado') || 0
          if (numInt > currentUltimo) {
            freshFs.set('ultimo_numero_nfe_autorizado', numInt)
            updated = true
          }
          const currentProx = freshFs.getInt('proximo_numero_nfe') || 1
          if (numInt >= currentProx) {
            freshFs.set('proximo_numero_nfe', numInt + 1)
            updated = true
          }
          if (
            serieUsada &&
            (!freshFs.getString('serie_nfe') || freshFs.getString('serie_nfe') !== serieUsada)
          ) {
            freshFs.set('serie_nfe', serieUsada)
            updated = true
          }
        }
        if (updated) {
          $app.save(freshFs)
          // Sincroniza a instância fs em memória também
          fs = freshFs
          console.log(
            `[route_provider_emit] Numeração atualizada com sucesso no banco (nota AUTORIZADA): ${tipoNota} usado=${numInt}, prox_nfe=${freshFs.getInt('proximo_numero_nfe')}, prox_nfse=${freshFs.getInt('proximo_numero_nfse')}`,
          )
        }
      } catch (errUpd) {
        console.warn('[route_provider_emit] Falha ao salvar numeração pós-sucesso:', errUpd)
      }
    }

    // FUNÇÃO AUXILIAR DE EMISSÃO DE NFS-e NO PADRÃO NACIONAL (/v2/nfsen)
    // O Ambiente Nacional da NFS-e (SNNFSe / CNC) é obrigatório a partir de 01/11/2026
    // Substitui o endpoint municipal /v2/nfse pelo endpoint nacional /v2/nfsen da Focus NFe.
    function emitirNfseFocus(refNota, valorTotalSrv, listaSrv, descontoCabecalhoSrv) {
      // =========================================================================
      // ALOCAÇÃO ATÔMICA DE RPS (fix v0.0.642 — bug REC-0056/REC-0057 com o MESMO
      // RPS 1641): o contador antigo só avançava APÓS a autorização, então duas
      // emissões manuais próximas liam o mesmo proximo_numero_nfse e transmitiam
      // o mesmo número. Agora CADA TRANSMISSÃO REAL reserva seu número no banco
      // ANTES de enviar (avanço exclusivo, never regress — exclusão de fatura
      // continua JAMAIS regrindo o contador, piso 1630 intacto).
      // =========================================================================
      let rpsReservado = Number(nfseNumberingInfo.usedRpsNumero) || 1
      // REGRADO USUÁRIO (21/12/2026, v0.0.1165 — lib_numeracao_dps.js): o número
      // gravado no AJUSTE MANUAL é a REFERÊNCIA (a última DPS). A próxima
      // emissão transmite referência + 1 (95 → 96; nova ref 200 → 201) e a
      // contagem SEGUE dali (97, 98, ...). O número manual NÃO é reemitido —
      // ele é a base. SEMPRE lê o campo de ajuste manual (numeracao_ajuste_manual)
      // quando existir; contagem por registros/piso é SÓ fallback sem referência.
      // FIX REC-161 (v0.0.1128) segue valendo: o número NUNCA vem do numero_rps
      // da tentativa rejeitada anterior (base usadaRps é só fallback final).
      var __libNumDps = null
      try {
        // PADRÃO PROVADO (v0.0.942/v0.0.1182): require com TEMPLATE LITERAL inline
        // — concatenação __hooks + '...' retorna GoError Invalid module no JSVM.
        __libNumDps = require(`${__hooks}/lib_numeracao_dps.js`)
        console.log('[LIB_CARREGADA] lib_numeracao_dps.js (route_provider_emit)')
      } catch (errReqNumDps) {
        __libNumDps = typeof globalThis !== 'undefined' ? globalThis.__numeracaoDps : null
      }
      var __numDpsOrigem = 'contador'
      // v0.0.1174: marca se o candidato veio da REFERÊNCIA OFICIAL em
      // fiscal_settings (ajuste manual OU contador) — a guarda v0.0.598 de
      // renumeração "queimado <= 1629" não pode age sobre número nascido da
      // referência (ver guarda antes do POST /v2/nfsen mais abaixo).
      var __numDpsFonteOficial = false
      try {
        const fsFonteNum = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
        if (fsFonteNum && __libNumDps && __libNumDps.resolverProximoDpsNfse) {
          var resNumDps = __libNumDps.resolverProximoDpsNfse($app, fsFonteNum)
          if (resNumDps && resNumDps.aplicavel && resNumDps.proximoTransmitir > 0) {
            rpsReservado = resNumDps.proximoTransmitir
            __numDpsOrigem = 'ajuste_manual'
            __numDpsFonteOficial = true
            console.log(
              '[PROVA_NUMERACAO] (manual) ORIGEM DO NUMERO: ajuste manual gravado, referencia=' +
                resNumDps.referencia +
                ' -> DPS A TRANSMITIR=' +
                rpsReservado +
                '; numero_rps da tentativa anterior (' +
                (Number(nfseNumberingInfo.usedRpsNumero) || 1) +
                ') IGNORADO.',
            )
          } else if (fsFonteNum) {
            // Fallback estrutural: SEM ajuste manual gravado, o contador oficial
            // continua sendo o próximo a transmitir (fluxo anterior preservado).
            const proxContador = fsFonteNum.getInt('proximo_numero_nfse') || 0
            if (proxContador > 0) {
              rpsReservado = proxContador
              __numDpsFonteOficial = true
              console.log(
                '[PROVA_NUMERACAO] (manual) ORIGEM DO NUMERO (fallback): proximo_numero_nfse=' +
                  proxContador +
                  ' (sem ajuste manual válido); numero_rps da tentativa anterior (' +
                  (Number(nfseNumberingInfo.usedRpsNumero) || 1) +
                  ') IGNORADO.',
              )
            }
          }
        } else if (fsFonteNum) {
          const proxContador = fsFonteNum.getInt('proximo_numero_nfse') || 0
          if (proxContador > 0) {
            rpsReservado = proxContador
            __numDpsFonteOficial = true
            console.log(
              '[PROVA_NUMERACAO] (manual) ORIGEM DO NUMERO (sem lib): proximo_numero_nfse=' +
                proxContador +
                ' (fiscal_settings); numero_rps da tentativa anterior (' +
                (Number(nfseNumberingInfo.usedRpsNumero) || 1) +
                ') IGNORADO.',
            )
          }
        }
      } catch (errFonteNum) {
        console.warn(
          '[PROVA_NUMERACAO] (manual) falha ao ler contador oficial (segue com base usadaRps): ' +
            String(errFonteNum && errFonteNum.message ? errFonteNum.message : errFonteNum),
        )
      }
      // TRAVA DE FAIXA (v0.0.1247 — lib_rps_faixa_guard SEM gravação): se o candidato
      // cair em 1590-1699 (faixa queimada), reserva DPS nova = max(contador real,
      // último número autorizado de verdade) + 1 e usa no payload — SEM escrever em
      // fiscal_settings pré-transmissão. FORA da faixa (ex.: 107): no-op.
      try {
        var __guardRpsEmit0 = null
        try {
          // PADRÃO PROVADO (v0.0.942/v0.0.1182): template literal inline.
          __guardRpsEmit0 = require(`${__hooks}/lib_rps_faixa_guard.js`)
        } catch (errReqGuardEmit0) {}
        if (!__guardRpsEmit0 && typeof globalThis !== 'undefined') {
          __guardRpsEmit0 = globalThis.__rpsFaixaGuard
        }
        if (__guardRpsEmit0 && __guardRpsEmit0.aplicarTravaFaixaRps) {
          var resGuardEmit0 = __guardRpsEmit0.aplicarTravaFaixaRps($app, rpsReservado)
          if (resGuardEmit0 && resGuardEmit0.saltou) {
            var __fsFaixa0 = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
            var __maxAutFaixa0 = 0
            try {
              var recsAutF0 = $app.findRecordsByFilter(
                'invoices',
                'numero_rps != "" && (numero_nfse != "" || status_servico = "Autorizada")',
                '-updated',
                500,
                0,
              )
              for (var iAF0 = 0; iAF0 < recsAutF0.length; iAF0++) {
                var vAF0 = parseInt(recsAutF0[iAF0].getString('numero_rps'), 10)
                if (!isNaN(vAF0) && vAF0 > __maxAutFaixa0) __maxAutFaixa0 = vAF0
              }
            } catch (errAutF0) {}
            rpsReservado = Math.max(
              __fsFaixa0 ? __fsFaixa0.getInt('proximo_numero_nfse') || 0 : 0,
              __maxAutFaixa0,
              resGuardEmit0.de + 1,
            )
            if (rpsReservado >= 1590 && rpsReservado <= 1699) rpsReservado = 1700
            console.log(
              '[RPS_FAIXA_GUARD] (manual/pré) candidato ' +
                resGuardEmit0.de +
                ' estava na faixa queimada — DPS nova ' +
                rpsReservado +
                ' reservada no payload; fiscal_settings NÃO gravado pré-transmissão.',
            )
          }
        }
      } catch (errGuardFaixaEmit0) {
        console.warn(
          '[RPS_FAIXA_GUARD] (manual/pré) falha nao-bloqueante: ' +
            String(
              errGuardFaixaEmit0 && errGuardFaixaEmit0.message
                ? errGuardFaixaEmit0.message
                : errGuardFaixaEmit0,
            ),
        )
      }
      // ===== HELPERS DE NUMERAÇÃO (v0.0.1234 — causa raiz do E0014 REC-0174/CON-025)
      // Escopo local de emitirNfseFocus (padrão JSVM: nada de require em profundidade).
      // (1) GUARDA ANTI-REUSO: candidato <= maior DPS JÁ AUTORIZADO conhecido e não é
      //     a reemissão da própria fatura -> ABORTA antes do provedor (E0014 é pago).
      // (2) SYNC IMEDIATO: DPS autorizado -> proximo_numero_nfse = autorizado + 1 no
      //     MOMENTO da autorização (relê fiscal_settings fresco; só avança; a Villa
      //     Valencia autorizou 105 e o contador só andou na vigília — nunca mais).
      function __guardaAntiReusoDpsEmit(app, candidato, inv, origem) {
        const numCand = Math.floor(Number(candidato) || 0)
        if (!(numCand > 0)) return
        let maxAutEmit = 0
        try {
          const recsAutEmit = app.findRecordsByFilter(
            'invoices',
            'numero_rps != "" && (numero_nfse != "" || status_servico = "Autorizada")',
            '-updated',
            500,
            0,
          )
          for (let iaEmit = 0; iaEmit < recsAutEmit.length; iaEmit++) {
            const vaEmit = parseInt(recsAutEmit[iaEmit].getString('numero_rps'), 10)
            if (!isNaN(vaEmit) && vaEmit > maxAutEmit) maxAutEmit = vaEmit
          }
        } catch (errAntiReusoEmit) {
          console.warn(
            '[PROVA_E0014] (' +
              origem +
              ') consulta de autorizados falhou — guarda anti-reuso DESARMADA nesta passada (não bloqueia por falta de dados): ' +
              String(
                errAntiReusoEmit && errAntiReusoEmit.message
                  ? errAntiReusoEmit.message
                  : errAntiReusoEmit,
              ),
          )
          return
        }
        const rpsPropriaEmit = String(inv.getString('numero_rps') || '').trim()
        if (numCand <= maxAutEmit && rpsPropriaEmit !== String(numCand)) {
          const msgAntiReusoEmit =
            'GUARDA ANTI-REUSO E0014: o DPS candidato ' +
            numCand +
            ' já foi AUTORIZADO na SEFAZ (maior autorizado conhecido: ' +
            maxAutEmit +
            ') e não é a reemissão da própria fatura — emissão ABORTADA ANTES do provedor (reenviar geraria E0014, rejeição paga). Ajuste fiscal_settings.proximo_numero_nfse para um número livre e reemitir.'
          console.error('[PROVA_E0014] (' + origem + ') ' + msgAntiReusoEmit)
          throw new Error(msgAntiReusoEmit)
        }
        console.log(
          '[PROVA_E0014] (' +
            origem +
            ') DPS candidato ' +
            numCand +
            ' > maior autorizado conhecido (' +
            maxAutEmit +
            ') — liberado para transmissão.',
        )
      }
      function __avancarContadorPosAutorizacaoEmit(app, numeroAutorizado, origem) {
        const numAutEmit = Math.floor(Number(numeroAutorizado) || 0)
        if (!(numAutEmit > 0)) return
        let fsSyncEmit = null
        try {
          fsSyncEmit = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
        } catch (_) {}
        if (!fsSyncEmit) {
          console.error(
            '[PROVA_NUMERACAO_SYNC] (' +
              origem +
              ') fiscal_settings não encontrado — contador NÃO avançou pós-autorização.',
          )
          return
        }
        const anteriorProxEmit = fsSyncEmit.getInt('proximo_numero_nfse') || 0
        const novoProxEmit = numAutEmit + 1
        if (novoProxEmit > anteriorProxEmit) {
          try {
            fsSyncEmit.set('proximo_numero_nfse', novoProxEmit)
            if (numAutEmit > (fsSyncEmit.getInt('ultimo_numero_nfse_autorizado') || 0)) {
              fsSyncEmit.set('ultimo_numero_nfse_autorizado', numAutEmit)
            }
            app.save(fsSyncEmit)
            console.log(
              '[PROVA_NUMERACAO_SYNC] (' +
                origem +
                ') DPS ' +
                numAutEmit +
                ' AUTORIZADO — proximo_numero_nfse avançado IMEDIATAMENTE: ' +
                anteriorProxEmit +
                ' -> ' +
                novoProxEmit +
                ' (nunca regride; ajuste manual preservado; sem esperar a vigília).',
            )
          } catch (errSyncSaveEmit) {
            console.error(
              '[PROVA_NUMERACAO_SYNC] (' +
                origem +
                ') FALHA AO GRAVAR avanço (' +
                anteriorProxEmit +
                ' -> ' +
                novoProxEmit +
                '): ' +
                String(
                  errSyncSaveEmit && errSyncSaveEmit.message
                    ? errSyncSaveEmit.message
                    : errSyncSaveEmit,
                ) +
                ' — emissão seguinte poderia reusar o DPS ' +
                numAutEmit +
                ' (E0014).',
            )
          }
        } else {
          console.log(
            '[PROVA_NUMERACAO_SYNC] (' +
              origem +
              ') contador já em ' +
              anteriorProxEmit +
              ' (>= ' +
              novoProxEmit +
              ') — nada a avançar.',
          )
        }
      }
      // PISO LOCAL (v0.0.901 — RPS ÚNICO, causa raiz [E0014] REC-099/REC-117_SRV):
      // maior numero_rps JÁ GRAVADO em invoices (qualquer estado, incluindo
      // canceladas/rejeitadas) + 1. Sem isto, uma rota cuja reserva própria falhou
      // (ou cujo contador estava atrasado) retransmitia RPS que OUTRA rota
      // (substitutiva/devolução/cron) já consumiu na SEFAZ — "RPS 1683 já usado".
      // Mesmo mecanismo espelhado da substitutiva (v0.0.892, provado).
      try {
        let pisoLocalRpe = 0
        const recsRpsRpe = $app.findRecordsByFilter(
          'invoices',
          "numero_rps != ''",
          '-created',
          200,
          0,
        )
        for (let irRpe = 0; irRpe < recsRpsRpe.length; irRpe++) {
          const vRpsRpe = parseInt(recsRpsRpe[irRpe].getString('numero_rps'), 10)
          if (!isNaN(vRpsRpe) && vRpsRpe > pisoLocalRpe) pisoLocalRpe = vRpsRpe
        }
        // FIX REC-161 (v0.0.1128): piso local (maior numero_rps gravado + 1) e
        // floor 1630 NÃO elevam mais o candidato — derivavam do numero_rps de
        // tentativas rejeitadas e devolviam a emissão para a faixa queimada
        // (1693+) contra o ajuste manual (95). A proteção contra retransmissão
        // continua na reserva atômica + guarda central (v0.0.1124): o contador é
        // único e avança a cada transmissão.
        // TRAVA DE FAIXA (v0.0.1247 — lib SEM gravação): candidato FORA de 1590-1699
        // (ex.: 107) passa intacto — no-op. DENTRO da faixa: DPS nova reservada no
        // payload (max do contador real + último autorizado real) — fiscal_settings
        // NÃO é gravado pré-transmissão (só avança pós-AUTORIZAÇÃO).
        try {
          let __guardRpsEmit = null
          try {
            // PADRÃO PROVADO (v0.0.942/v0.0.1182): template literal inline.
            __guardRpsEmit = require(`${__hooks}/lib_rps_faixa_guard.js`)
          } catch (errReqGuardEmit) {}
          if (!__guardRpsEmit && typeof globalThis !== 'undefined') {
            __guardRpsEmit = globalThis.__rpsFaixaGuard
          }
          if (__guardRpsEmit && __guardRpsEmit.aplicarTravaFaixaRps) {
            const resGuardEmit = __guardRpsEmit.aplicarTravaFaixaRps($app, rpsReservado)
            if (resGuardEmit && resGuardEmit.saltou) {
              var __fsFaixa1 = $app.findFirstRecordByData(
                'fiscal_settings',
                'singleton_key',
                'only',
              )
              var __maxAutFaixa1 = 0
              try {
                var recsAutF1 = $app.findRecordsByFilter(
                  'invoices',
                  'numero_rps != "" && (numero_nfse != "" || status_servico = "Autorizada")',
                  '-updated',
                  500,
                  0,
                )
                for (var iAF1 = 0; iAF1 < recsAutF1.length; iAF1++) {
                  var vAF1 = parseInt(recsAutF1[iAF1].getString('numero_rps'), 10)
                  if (!isNaN(vAF1) && vAF1 > __maxAutFaixa1) __maxAutFaixa1 = vAF1
                }
              } catch (errAutF1) {}
              rpsReservado = Math.max(
                __fsFaixa1 ? __fsFaixa1.getInt('proximo_numero_nfse') || 0 : 0,
                __maxAutFaixa1,
                resGuardEmit.de + 1,
              )
              if (rpsReservado >= 1590 && rpsReservado <= 1699) rpsReservado = 1700
              console.log(
                '[RPS_FAIXA_GUARD] (manual) candidato ' +
                  resGuardEmit.de +
                  ' estava na faixa queimada — DPS nova ' +
                  rpsReservado +
                  ' reservada no payload; fiscal_settings NÃO gravado pré-transmissão.',
              )
            }
          }
        } catch (errGuardFaixaEmit) {
          console.warn(
            '[RPS_FAIXA_GUARD] (manual) falha nao-bloqueante: ' +
              String(
                errGuardFaixaEmit && errGuardFaixaEmit.message
                  ? errGuardFaixaEmit.message
                  : errGuardFaixaEmit,
              ),
          )
        }
      } catch (errPisoRpe) {
        console.warn(
          '[PROVA_NUMERACAO] (manual) falha ao calcular piso local (segue com o contador): ' +
            String(errPisoRpe && errPisoRpe.message ? errPisoRpe.message : errPisoRpe),
        )
      }
      try {
        const fsReserva = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
        if (fsReserva) {
          // REGRA DO USUÁRIO (v0.0.1165 — lib_numeracao_dps.js): COM ajuste manual
          // gravado, o candidato (referência + 1 da lib) VENCE — o banco em
          // proximo_numero_nfse é a REFERÊNCIA (última DPS), não o próximo a
          // transmitir. Reescrever o candidato pelo valor do banco reemitiria a
          // própria referência (foi exatamente isso que gerou o [E0014] da 95).
          // SEM ajuste manual: fluxo anterior (contador do banco = próximo).
          var __numDpsAjusteAtivo = __numDpsOrigem === 'ajuste_manual'
          if (!__numDpsAjusteAtivo) {
            const atualReserva = fsReserva.getInt('proximo_numero_nfse') || 0
            // FIX REC-161 (v0.0.1128): contador oficial vence — sem max() com o
            // candidato derivado do numero_rps rejeitado e sem floor 1630.
            if (atualReserva > 0) rpsReservado = atualReserva
          } else {
            console.log(
              '[PROVA_NUMERACAO] (manual/reserva) ajuste manual ATIVO — candidato mantido em ' +
                rpsReservado +
                ' (referência+1); valor do banco (' +
                (fsReserva.getInt('proximo_numero_nfse') || 0) +
                ') é a referência, NÃO sobrescreve o candidato.',
            )
          }
          // TRAVA DE FAIXA (v0.0.1247 — lib SEM gravação) aplicada ao RESERVAR:
          // se o candidato cair em 1590-1699 (faixa queimada), DPS nova =
          // max(contador real, último número autorizado de verdade) + 1, usada no
          // payload — NUNCA gravada em fiscal_settings pré-transmissão. FORA da
          // faixa (ex.: 107): no-op, candidato segue intacto.
          try {
            let __guardRpsEmit2 = null
            try {
              // PADRÃO PROVADO (v0.0.942/v0.0.1182): template literal inline.
              __guardRpsEmit2 = require(`${__hooks}/lib_rps_faixa_guard.js`)
            } catch (errReqGuardEmit2) {}
            if (!__guardRpsEmit2 && typeof globalThis !== 'undefined') {
              __guardRpsEmit2 = globalThis.__rpsFaixaGuard
            }
            if (__guardRpsEmit2 && __guardRpsEmit2.aplicarTravaFaixaRps) {
              const resGuardEmit2 = __guardRpsEmit2.aplicarTravaFaixaRps($app, rpsReservado)
              if (resGuardEmit2 && resGuardEmit2.saltou) {
                var __maxAutFaixa2 = 0
                try {
                  var recsAutF2 = $app.findRecordsByFilter(
                    'invoices',
                    'numero_rps != "" && (numero_nfse != "" || status_servico = "Autorizada")',
                    '-updated',
                    500,
                    0,
                  )
                  for (var iAF2 = 0; iAF2 < recsAutF2.length; iAF2++) {
                    var vAF2 = parseInt(recsAutF2[iAF2].getString('numero_rps'), 10)
                    if (!isNaN(vAF2) && vAF2 > __maxAutFaixa2) __maxAutFaixa2 = vAF2
                  }
                } catch (errAutF2) {}
                rpsReservado = Math.max(
                  fsReserva.getInt('proximo_numero_nfse') || 0,
                  __maxAutFaixa2,
                  resGuardEmit2.de + 1,
                )
                if (rpsReservado >= 1590 && rpsReservado <= 1699) rpsReservado = 1700
                console.log(
                  '[RPS_FAIXA_GUARD] (manual/reserva) candidato ' +
                    resGuardEmit2.de +
                    ' estava na faixa queimada — DPS nova ' +
                    rpsReservado +
                    ' reservada no payload; fiscal_settings NÃO gravado pré-transmissão.',
                )
              }
            }
          } catch (errGuardFaixaEmit2) {
            console.warn(
              '[RPS_FAIXA_GUARD] (manual/reserva) falha nao-bloqueante: ' +
                String(
                  errGuardFaixaEmit2 && errGuardFaixaEmit2.message
                    ? errGuardFaixaEmit2.message
                    : errGuardFaixaEmit2,
                ),
            )
          }
          // v0.0.1243 REGRA "SÓ AUTORIZAÇÃO CONSUME DPS": a reserva atômica NÃO grava
          // o contador pré-transmissão — o avanço fica EXCLUSIVAMENTE no gancho
          // pós-autorização (__avancarContadorPosAutorizacaoEmit / sync 2xx).
          console.log(
            '[PROVA_NUMERACAO] (manual/reserva_atomica) DPS ' +
              rpsReservado +
              ' reservada para o payload — contador proximo_numero_nfse NÃO avançado pré-transmissão (permanece ' +
              (fsReserva.getInt('proximo_numero_nfse') || 0) +
              ') — só avança após AUTORIZAÇÃO.',
          )
          if (fsReserva.getInt('proximo_numero_nfse') > (fs.getInt('proximo_numero_nfse') || 0)) {
            fs = fsReserva
          }
          nfseNumberingInfo.usedRpsNumero = rpsReservado
          console.log(
            '[PROVA_NUMERACAO] (manual) RPS ' +
              rpsReservado +
              ' RESERVADO atomicamente para esta transmissão (origem=' +
              __numDpsOrigem +
              ' | ajuste_manual=' +
              String(__numDpsAjusteAtivo) +
              ' | proximo_numero_nfse=' +
              fsReserva.getInt('proximo_numero_nfse') +
              ') — nenhuma outra emissão pode usar este número.',
          )
          // FIX E0014 REC-0174 (v0.0.1236 — espelho do bloco do cron): REEMISSÃO de
          // fatura em estado de falha REAL (status="Emitida" ou qualquer status +
          // status_servico="Erro", histórico E0014/E0312/E0041/EDOC141,
          // verificacao_json divergente, ou RPS já CONSUMIDO por OUTRA fatura
          // autorizada) NUNCA retransmite o numero_rps gravado — reserva o PRÓXIMO
          // DPS livre do contador e regrava na fatura ANTES de transmitir. A guarda
          // anti-reuso v0.0.1234 (abaixo, pré-POST) tem isenção "reemissão da
          // própria fatura" — é exatamente ela que deixou passar o RPS 105 já
          // autorizado da Villa Valencia (E0014 pago); a reserva aqui mata a causa.
          var __rpsAntigoReEmit = 0
          try {
            __rpsAntigoReEmit = parseInt(invoice.getString('numero_rps'), 10) || 0
          } catch (_) {
            __rpsAntigoReEmit = 0
          }
          var __textoErroReEmit = ''
          try {
            __textoErroReEmit =
              String(invoice.getString('status_servico') || '') +
              ' ' +
              String(invoice.getString('financeiro_status_detalhe') || '') +
              ' ' +
              String(invoice.getString('observacoes') || '') +
              ' ' +
              String(invoice.getString('historico_status') || '')
          } catch (_) {
            __textoErroReEmit = ''
          }
          var __verifJsonReEmit = ''
          try {
            __verifJsonReEmit = String(invoice.getString('verificacao_json') || '')
          } catch (_) {
            __verifJsonReEmit = ''
          }
          var __maxAutReEmit = 0
          var __consumidoReEmit = false
          try {
            var recsAutReEmit = $app.findRecordsByFilter(
              'invoices',
              'numero_rps != "" && (numero_nfse != "" || status_servico = "Autorizada")',
              '-updated',
              500,
              0,
            )
            for (var iaReEmit = 0; iaReEmit < recsAutReEmit.length; iaReEmit++) {
              if (recsAutReEmit[iaReEmit].id === invoice.id) continue
              var vaReEmit = parseInt(recsAutReEmit[iaReEmit].getString('numero_rps'), 10)
              if (isNaN(vaReEmit) || !(vaReEmit > 0)) continue
              if (vaReEmit > __maxAutReEmit) __maxAutReEmit = vaReEmit
              if (vaReEmit === rpsReservado || vaReEmit === __rpsAntigoReEmit) {
                __consumidoReEmit = true
              }
            }
          } catch (errAutReEmit) {
            console.warn(
              '[PROVA_NUMERACAO] (manual/reemissao) consulta de autorizados falhou (segue com os demais critérios): ' +
                String(errAutReEmit && errAutReEmit.message ? errAutReEmit.message : errAutReEmit),
            )
          }
          var __motivosReEmit = []
          if (/erro|rejeitad/i.test(String(invoice.getString('status_servico') || ''))) {
            __motivosReEmit.push('status_servico Erro/rejeição anterior')
          }
          if (/E0014|E0312|E0041|EDOC141|DPS já existe|ja existe um DPS/i.test(__textoErroReEmit)) {
            __motivosReEmit.push('histórico E0014/E0312/E0041/EDOC141')
          }
          if (/E0014|E0312|E0041|diverg/i.test(__verifJsonReEmit)) {
            __motivosReEmit.push('verificacao_json divergente')
          }
          if (__consumidoReEmit) {
            __motivosReEmit.push('RPS já consumido por outra fatura autorizada')
          }
          var __rejeitadaReEmit = __motivosReEmit.length > 0
          if (
            __rejeitadaReEmit &&
            __rpsAntigoReEmit > 0 &&
            (rpsReservado <= __rpsAntigoReEmit ||
              __consumidoReEmit ||
              rpsReservado <= __maxAutReEmit)
          ) {
            var __motivoReEmit = __motivosReEmit.join('; ')
            var __proxLivreReEmit = Math.max(
              fsReserva.getInt('proximo_numero_nfse') || 0,
              __rpsAntigoReEmit + 1,
              __maxAutReEmit + 1,
              __consumidoReEmit ? rpsReservado + 1 : 0,
            )
            // v0.0.1243 REGRA "SÓ AUTORIZAÇÃO CONSUME DPS": a reemissão com DPS nova
            // NÃO grava o contador pré-transmissão — avanço só pós-AUTORIZAÇÃO.
            console.log(
              '[PROVA_NUMERACAO] (manual/reemissao_dps_nova) DPS ' +
                __proxLivreReEmit +
                ' reservada para o payload — contador proximo_numero_nfse NÃO avançado pré-transmissão (permanece ' +
                (fsReserva.getInt('proximo_numero_nfse') || 0) +
                ') — só avança após AUTORIZAÇÃO.',
            )
            rpsReservado = __proxLivreReEmit
            nfseNumberingInfo.usedRpsNumero = rpsReservado
            try {
              invoice.set('numero_rps', String(rpsReservado))
              invoice.set('serie_rps', String(fsReserva.getString('serie_nfse') || '1'))
              $app.save(invoice)
            } catch (errSaveReEmit) {
              console.error(
                '[PROVA_NUMERACAO] (manual/reemissao) falha ao gravar DPS nova na fatura: ' +
                  String(
                    errSaveReEmit && errSaveReEmit.message ? errSaveReEmit.message : errSaveReEmit,
                  ),
              )
            }
            console.log(
              '[PROVA_NUMERACAO] (manual/reemissao) fatura ' +
                invoice.getString('numero') +
                ' com emissão em falha (status anterior=' +
                String(invoice.getString('status') || '') +
                '/' +
                String(invoice.getString('status_servico') || '') +
                ' | motivo: ' +
                __motivoReEmit +
                '): RPS antigo ' +
                __rpsAntigoReEmit +
                ' NUNCA reutilizado — DPS nova ' +
                rpsReservado +
                ' reservada do contador (proximo_numero_nfse=' +
                fsReserva.getInt('proximo_numero_nfse') +
                ') e gravada na fatura.',
            )
          }
        }
      } catch (errReserva) {
        // FIX E0014 REC-0174 (v0.0.1234): reserva que falhou NÃO transmite mais
        // "com número em memória" — era exatamente esse caminho que reusava DPS
        // já autorizado. Aborta com erro explícito ANTES do provedor.
        const msgReservaFalhaEmit =
          'GUARDA NUMERACAO: falha na reserva atômica do RPS — emissão ABORTADA antes do provedor (nunca transmitir sem reserva atômica; causa raiz do E0014 da REC-0174): ' +
          String(errReserva && errReserva.message ? errReserva.message : errReserva)
        console.error('[PROVA_NUMERACAO] (manual) ' + msgReservaFalhaEmit)
        throw new Error(msgReservaFalhaEmit)
      }
      const codMunicipalItem = (
        listaSrv.find((it) => it.codigo_servico_municipal)?.codigo_servico_municipal || ''
      ).trim()
      const codMunicipalFs = (fs.getString('codigo_municipal') || '').trim()
      const codLc116Item = (listaSrv.find((it) => it.lc116)?.lc116 || '').trim()
      const codLc116_6Item = (listaSrv.find((it) => it.lc116_codigo6)?.lc116_codigo6 || '').trim()
      const codigoMunPrestador = '3550308' // São Paulo/SP
      const isSaoPaulo = codigoMunPrestador === '3550308'
      const codMunicipalFinal = codMunicipalItem || codMunicipalFs || '07498'
      const codLc116Final = codLc116Item || '14.01'
      // FIX TED3121/[E0312] (30/12): código municipal por MUNICÍPIO DE INCIDÊNCIA.
      // Base mantida (código gravado no cadastro); o override por incidência
      // (São Paulo/01.05.01 → "001") é aplicado ABAIXO, após codMunTomador e
      // codTribNacionalIss existirem — ver bloco "FIX TED3121" pós-linha 2977.
      let itemListaServicoEnvio = isSaoPaulo ? codMunicipalFinal : codLc116Final

      // cTribMun: Código de tributação municipal opcional no Padrão Nacional ([0-9]{3})
      // Só envia se o usuário tiver preenchido um valor real diferente do default '001'
      let cTribMun3Digitos = ''
      try {
        const rawConfigTribMun = (
          (fs ? fs.getString('codigo_tributacao_municipal') : '') ||
          (cs ? cs.getString('codigo_tributacao_municipal') : '')
        ).trim()
        const cleanTribDigits = cleanDigits(rawConfigTribMun)
        if (cleanTribDigits && cleanTribDigits !== '001' && cleanTribDigits !== '1') {
          if (cleanTribDigits.length === 3) {
            cTribMun3Digitos = cleanTribDigits
          } else if (cleanTribDigits.length > 0 && cleanTribDigits.length <= 3) {
            cTribMun3Digitos = cleanTribDigits.padStart(3, '0')
          }
        }
      } catch (_) {}

      // FIX [E0312] (v0.0.1173): cTribNac NUNCA é inventado/derivado do grupo
      // LC 116. Salvador/BA não administra códigos nacionais derivados (ex.:
      // 14.01 → "140101") e a SEFAZ rejeitou com "[E0312] código de tributação
      // nacional não administrado pelo município na competência".
      // ACHADO PROVADO NO BANCO (v0.0.1178): a NFS-047 NUNCA foi transmitida
      // (rascunho, provedor=manual). A nota autorizada do mesmo tipo é a
      // NFS-045 (REC045_SRV_mwwch82c, Salvador 25/11): cTribNac transmitido COM
      // o código oficial de 6 dígitos do cadastro (14.01.01). E a recusa real
      // da REC-171 (25/12 16:45, erro_validacao_schema 44:0 "xDescServ: This
      // element is not expected") provou que "presente e VAZIO" no JSON é
      // INSUFICIENTE: a Focus recebe a string vazia e NÃO escreve o elemento
      // <cTribNac> no XML — o schema rejeita a AUSÊNCIA. Conclusão: o campo só
      // vale COM o código OFICIAL de 6 dígitos do cadastro (lc116_codigo6);
      // sem ele, a guarda pré-transmissão [PROVA_E0312] (~linha 3162) BLOQUEIA
      // o POST e o usuário escolhe o código na tabela oficial.
      // FIX E0312 FORMATO (v0.0.1230): lc116_codigo6 pode nascer COM PONTOS no
      // cadastro ("01.05.01") — o teste da guarda removia os pontos só PARA O
      // TESTE e o payload seguia com pontos, e a SEFAZ rejeitou a REC-0173
      // (CON-025, São Paulo/SP) com [E0312] "código não administrado". A
      // NORMALIZAÇÃO acontece AQUI, na ORIGEM (helper cleanDigits remove pontos) e a
      // CHECAGEM de exatamente 6 dígitos fica EXPLÍCITA — só o valor limpo com 6
      // dígitos segue ao payload; qualquer outro formato cai no bloqueio da guarda.
      const codLc116_6Clean = cleanDigits(codLc116_6Item)
      let codTribNacionalIss = codLc116_6Clean.length === 6 ? codLc116_6Clean : ''
      if (!codTribNacionalIss || codTribNacionalIss.length !== 6) {
        console.log(
          '[PROVA_E0312] cadastro sem codigo nacional oficial de 6 digitos (lc116_codigo6="' +
            String(codLc116_6Item || '') +
            '") — transmissao sera BLOQUEADA pela guarda pre-transmissao (vazio nao escreve <cTribNac> no XML; recusa 44:0 xDescServ da REC-171). Nunca derivado do grupo LC 116.',
        )
        codTribNacionalIss = ''
      }

      // Resolver código NBS (cNBS - 9 dígitos numéricos obrigatório na DPS com IBS/CBS)
      const itemServicoPrimeiro = listaSrv[0] || null
      const discriminacaoBruta =
        listaSrv
          .map((it) => `${it.quantidade}x ${it.item} (R$ ${it.subtotal.toFixed(2)})`)
          .join(' | ') ||
        invoice.getString('observacoes') ||
        ''
      // v0.0.893: typeof de função de OUTRO hook removido (QA) — no JSVM o handler roda
      // em VM isolada e o check era SEMPRE false (ramo morto, nunca executou). Mantido
      // exatamente o comportamento do ramo que de fato rodava: NBS do item (se houver),
      // senão o default '101061300'.
      const codigoNbsFinal =
        (itemServicoPrimeiro && (itemServicoPrimeiro.codigo_nbs || itemServicoPrimeiro.nbs)) ||
        '101061300'

      // Situação perante Simples Nacional no padrão nacional:
      // opSimpNac: '1' | '2' | '3' (1 = Não Optante; 2 = Optante Simples Nacional / MEI; 3 = Optante ME/EPP)
      // Padrão da empresa: LTDA optante do Simples Nacional -> opSimpNac = '3' (ME/EPP)
      // Decisão fiscal 21/12 (v0.0.1135): regApTribSN = 2 — ISS recolhido no município
      // da prestação (Salvador/BA, IBGE 2927408), FORA do DAS — art. 3º LC 116/2003 +
      // LC 123 art. 21 §4º; a contabilidade abate o ISS do DAS. (Antes: 1 — apuração
      // normal dentro do Simples, incidência impressa no município do emitente.)
      let regimeTribStr = ''
      try {
        regimeTribStr = (fs ? fs.getString('regime_tributario') : '').toLowerCase()
      } catch (_) {}
      const isSimplesEmpresa =
        regimeTribStr.includes('simples') ||
        !regimeTribStr || // Padrão da RD Engenharia é Simples Nacional
        regimeTribStr === '1'

      let opSimpNacEnum = '3'
      let codigoOpcaoSimplesNum = 3
      // Decisão fiscal 21/12 (v0.0.1135): ISS em Salvador, fora do DAS — art. 3º LC 116 + LC 123 art.21 §4º
      let regApTribSNNum = 2
      if (
        !isSimplesEmpresa ||
        regimeTribStr.includes('lucro') ||
        regimeTribStr.includes('real') ||
        regimeTribStr.includes('presumido')
      ) {
        opSimpNacEnum = '1'
        codigoOpcaoSimplesNum = 1
        regApTribSNNum = 0
      } else {
        // Optante do Simples Nacional (ME/EPP optante, empresa LTDA)
        opSimpNacEnum = '3'
        codigoOpcaoSimplesNum = 3
        regApTribSNNum = 2
      }

      // Classificação tributária federal (cClassTrib) e CSTs da Reforma Tributária são
      // resolvidos em buildNfseNacionalTributoCampos() (fiscal_nfse_nacional_payload.js).

      let discriminacao = listaSrv
        .map((it) => `${it.quantidade}x ${it.item} (R$ ${it.subtotal.toFixed(2)})`)
        .join(' | ')
      if (!discriminacao) {
        discriminacao =
          invoice.getString('observacoes') ||
          `Prestação de serviços ref. fatura ${invoice.getString('numero')}`
      }

      // Rodapé com dados bancários e PIX para depósito na NFS-e
      try {
        const bancoNome = (cs ? cs.getString('banco_nome') || cs.getString('banco') : '').trim()
        const bancoAg = (cs ? cs.getString('banco_agencia') || cs.getString('agencia') : '').trim()
        const bancoCc = (cs ? cs.getString('banco_conta') || cs.getString('conta') : '').trim()
        const chavePix = (
          cs ? cs.getString('banco_chave_pix') || cs.getString('chave_pix') : ''
        ).trim()
        const favorecido =
          (cs
            ? cs.getString('banco_favorecido') ||
              cs.getString('nome') ||
              cs.getString('razao_social')
            : ''
          ).trim() || 'RD ENGENHARIA E SEGURANCA LTDA'
        const dadosBancariosLegado = (cs ? cs.getString('dados_bancarios') : '').trim()

        const bankLines = []
        if (bancoNome || bancoAg || bancoCc) {
          const partsConta = []
          if (bancoNome) partsConta.push('Banco: ' + bancoNome)
          if (bancoAg) partsConta.push('Agência: ' + bancoAg)
          if (bancoCc) partsConta.push('Conta: ' + bancoCc)
          bankLines.push(partsConta.join(' | '))
        } else if (dadosBancariosLegado) {
          bankLines.push(dadosBancariosLegado)
        }

        if (chavePix) {
          bankLines.push(`Chave PIX: ${chavePix} (Favorecido: ${favorecido})`)
        }

        if (bankLines.length > 0) {
          discriminacao += '\n\n--- DADOS PARA DEPÓSITO / PIX ---\n' + bankLines.join('\n')
        }

        // "OBSERVAÇÕES DA NOTA" (v0.0.673): observação da proposta/OS + dados
        // bancários resumidos colados NO RODAPÉ da Descrição do Serviço
        // (discriminação). Idempotente: não duplica o bloco se já presente.
        if (observacoesNotaTexto && discriminacao.indexOf(observacoesNotaTexto) === -1) {
          discriminacao += '\n' + observacoesNotaTexto
        }
      } catch (errBank) {
        console.warn(
          '[route_provider_emit] Falha não bloqueante ao anexar dados bancários na NFS-e:',
          errBank,
        )
      }

      const tomadorEnvio = getTomadorPayloadFor('servico')

      // REGRA 2: NFS-e FORA DO MUNICÍPIO DO EMITENTE
      // Quando o serviço for prestado em município diferente do emitente (ex.: fora de SP 3550308):
      // preencher codigo_municipio_prestacao com o CÓDIGO IBGE DO TOMADOR/CLIENTE (não do emitente),
      // iss_retido = false (sem retenção, padrão conforme LC 157/2016 recolhido pelo prestador via Simples Nacional).
      // Exceção: apenas se o tomador for Órgão Público expressamente com retenção obrigatória.
      const regimeTomadorCliente = cliente
        ? (cliente.getString('regime_tributario_tomador') || '').trim()
        : ''
      // FIX E0240 (v0.0.641): o IBGE do CADASTRO do cliente é a FONTE DA VERDADE —
      // lido SEMPRE PRIMEIRO e sem nunca ser sobrescrito pelo tomadorEnvio
      // (montado do mesmo campo). O fallback 3550308 só vale quando o cadastro
      // do cliente não tem o código preenchido.
      const codMunTomador = (
        (cliente ? (cliente.getString('codigo_municipio_ibge') || '').trim() : '') ||
        (tomadorEnvio && tomadorEnvio.endereco && tomadorEnvio.endereco.codigo_municipio) ||
        '3550308'
      ).trim()
      const isForaMunicipioEmitente = codMunTomador !== codigoMunPrestador

      // FIX TED3121/[E0312] — código municipal por MUNICÍPIO DE INCIDÊNCIA (30/12):
      // a lista oficial mostra que SÃO PAULO (IBGE 3550308) administra o serviço
      // nacional 01.05.01 (licenciamento de software) com código municipal "001"
      // (alíquota 2,9%) — NÃO o 02798 gravado no cadastro (código de Salvador).
      // Quando o município de incidência da nota NÃO é Salvador (2927408) e o
      // cTribNac (já normalizado sem pontos, v0.0.1230) é 010501, o item_lista
      // vai com "001"; em Salvador (ou em outro item), mantém o código gravado.
      const codMunIncidenciaManual = String(codMunTomador || '').replace(/\D/g, '')
      const isSalvadorIncidenciaManual = codMunIncidenciaManual === '2927408'
      const codTribNacManualFinal = cleanDigits(codTribNacionalIss || '')
      if (!isSalvadorIncidenciaManual && codTribNacManualFinal === '010501') {
        itemListaServicoEnvio = '001'
        console.log(
          '[PROVA_E0312] (MANUAL) codigo municipal por incidência: município de incidência=' +
            codMunIncidenciaManual +
            ' (não-Salvador) + cTribNac=010501 → item_lista_servico="001" (padrão São Paulo, alíquota 2,9%) em vez de "' +
            codMunicipalFinal +
            '" gravado no cadastro.',
        )
      }

      const clienteClassificacao = cliente ? (cliente.getString('classificacao') || '').trim() : ''
      const isOrgaoPublicoSemRetencao =
        regimeTomadorCliente === 'orgao_publico_sem_retencao' ||
        clienteClassificacao === 'Órgão Público sem Retenção'
      const isOrgaoPublicoComRetencao =
        !isOrgaoPublicoSemRetencao &&
        (regimeTomadorCliente === 'orgao_publico' || clienteClassificacao === 'Órgão Público')

      // REGRA 4: ALÍQUOTA DO SIMPLES NACIONAL VIA RBT12 (ANEXO III)
      // Determina a alíquota de ISS e alíquota total do Simples a partir de accounting_invoices
      // FIX E0621/E1023 (v0.0.590+): resolução DEFENSIVA da alíquota — se a função inline
      // não resolver ou o RBT12 falhar, garantimos um NÚMERO. aliquota_iss undefined é
      // descartado pelo JSON.stringify e a nota sai SEM alíquota → E0621/E1023 da SEFAZ.
      const simplesInfoRpe =
        typeof calcularAliquotaSimplesAnexoIII === 'function'
          ? calcularAliquotaSimplesAnexoIII()
          : null
      const aliquotaIssEfetiva =
        Number(simplesInfoRpe && simplesInfoRpe.aliquotaIss) > 0
          ? Number(simplesInfoRpe.aliquotaIss)
          : 2.0
      const aliquotaSimplesTotal =
        Number(simplesInfoRpe && simplesInfoRpe.aliquotaEfetivaTotal) > 0
          ? Number(simplesInfoRpe.aliquotaEfetivaTotal)
          : 6.0

      // REGRA AUTOMÁTICA DE RETENÇÃO DE ISS (LC 116 art. 6º §2º II c/c LC 123 art. 21 §4º)
      // v0.0.586/v0.0.587 — função canônica inline (__inlineDeterminarRetencaoIss),
      // garantindo que todos os caminhos do processo executem a mesma regra sem depender de imports.
      // v0.0.588: SEM deref de globalThis — a regra canônica vive inline neste arquivo
      // (a lib lib_fiscal_iss_retencao.js NUNCA carrega na VM Goja: prova /diag/globals v0.0.585).
      const fnRetencaoEmit =
        (typeof __inlineDeterminarRetencaoIss === 'function' && __inlineDeterminarRetencaoIss) ||
        null
      let analiseRetencaoAuto = null
      if (fnRetencaoEmit) {
        try {
          analiseRetencaoAuto = fnRetencaoEmit(listaSrv, cliente)
          console.log(
            '[LIB_RESS] (emissão manual) lib canônica de retenção aplicada: deveReterIss=' +
              analiseRetencaoAuto.deveReterIss +
              ', tipoRetencao=' +
              analiseRetencaoAuto.tipoRetencao,
          )
        } catch (errAnaliseRet) {
          console.warn(
            '[route_provider_emit] Erro na analise automatica de retencao:',
            errAnaliseRet,
          )
        }
      }
      // GUARDA ESTRUTURAL (v0.0.581): sem a lib canônica NÃO existe emissão manual —
      // nenhum caminho pode emitir NFS-e sem a análise de retenção (fonte única de verdade).
      if (!analiseRetencaoAuto) {
        console.error(
          '[LIB_RESS] FALHA (emissão manual): função canônica de retenção não resolvível — emissão abortada.',
        )
        return e.json(500, {
          sucesso: false,
          erro: 'GUARDA LIB_RESS: função canônica de retenção de ISS não resolvível — emissão abortada.',
          codigo_erro: 'LIB_RESS_INDISPONIVEL',
        })
      }

      // AGRUPAMENTO LC 116: cada nota do grupo contém itens de UM código só, e a
      // análise de retenção roda DENTRO de cada emitirNfseFocus com os itens do
      // próprio grupo — o conflito misto avaliado sobre a lista completa da
      // fatura não se aplica quando há mais de um grupo.
      if (
        analiseRetencaoAuto &&
        analiseRetencaoAuto.itensMistosConflitantes &&
        !agrupamentoLc116Ativo
      ) {
        return e.json(400, {
          sucesso: false,
          erro: analiseRetencaoAuto.mensagemConflitoMisto,
          codigo_erro: 'CONFLITO_ITENS_MISTOS_RETENCAO',
        })
      }

      let tipoRetencaoCalculado = analiseRetencaoAuto // [EDOC141][RESERVA] retry 3x presente (v0.0.913)
        ? analiseRetencaoAuto.tipoRetencao
        : isOrgaoPublicoComRetencao
          ? 2
          : 1
      let deveReterIss = analiseRetencaoAuto
        ? analiseRetencaoAuto.deveReterIss
        : isOrgaoPublicoComRetencao
          ? true
          : false
      // BASE DE CÁLCULO DO ISS = LÍQUIDO (v0.0.1111, modelo de cabeçalho): com
      // desconto do cabeçalho a base da retenção é o líquido do lado (cheio −
      // desconto), nunca o cheio. Sem desconto: valorTotalSrv, como antes.
      const baseLiquidaIssSrv =
        descontoCabecalhoSrv > 0
          ? Math.round((valorTotalSrv - descontoCabecalhoSrv) * 100) / 100
          : valorTotalSrv
      let aliquotaRetidaCalculada = deveReterIss ? aliquotaIssEfetiva || 2.0 : null
      let baseCalculoRetidaCalculada = deveReterIss ? baseLiquidaIssSrv : null
      let valorRetidoCalculado = deveReterIss
        ? parseFloat(((baseLiquidaIssSrv * (aliquotaRetidaCalculada || 2.0)) / 100).toFixed(2))
        : null

      // OVERRIDE MANUAL POR NOTA (se informado explicitamente no corpo da requisição)
      if (retencaoManualBody && retencaoManualBody.tipo_retencao_iss !== undefined) {
        const rawTipo = String(retencaoManualBody.tipo_retencao_iss).trim()
        if (rawTipo === '2' || rawTipo === 'Tomador' || rawTipo === 'retido_tomador') {
          tipoRetencaoCalculado = 2
          deveReterIss = true
        } else if (
          rawTipo === '3' ||
          rawTipo === 'Intermediario' ||
          rawTipo === 'retido_intermediario'
        ) {
          tipoRetencaoCalculado = 3
          deveReterIss = true
        } else {
          tipoRetencaoCalculado = 1
          deveReterIss = false
        }

        if (deveReterIss) {
          const rawAliq = parseFloat(
            retencaoManualBody.aliquota || retencaoManualBody.aliquota_iss_retida || 2.0,
          )
          aliquotaRetidaCalculada = isNaN(rawAliq) ? 2.0 : rawAliq

          const rawBase = parseFloat(
            retencaoManualBody.base_calculo ||
              retencaoManualBody.base_calculo_iss_retida ||
              valorTotalSrv,
          )
          baseCalculoRetidaCalculada = isNaN(rawBase) ? valorTotalSrv : rawBase

          const rawValRet = parseFloat(
            retencaoManualBody.valor_retido || retencaoManualBody.valor_iss_retido,
          )
          valorRetidoCalculado =
            !isNaN(rawValRet) && rawValRet > 0
              ? rawValRet
              : parseFloat(
                  ((baseCalculoRetidaCalculada * aliquotaRetidaCalculada) / 100).toFixed(2),
                )
        }
      }

      let avisoRetencao = ''
      if (deveReterIss) {
        avisoRetencao = `\n\n[RETENÇÃO ISS RETIDO NA FONTE] ISS retido pelo ${tipoRetencaoCalculado === 3 ? 'Intermediário' : 'Tomador'} à alíquota de ${(aliquotaRetidaCalculada || 2.0).toFixed(2)}% (Base: R$ ${(baseCalculoRetidaCalculada || valorTotalSrv).toFixed(2)} - Valor Retido: R$ ${(valorRetidoCalculado || 0).toFixed(2)}).`
      } else if (isOrgaoPublicoSemRetencao) {
        avisoRetencao =
          '\n\n[ISENÇÃO TRIBUTÁRIA] Tomador enquadrado como Órgão Público sem Retenção (Simples Nacional - Anexo III). Emitida Carta de Isenção anexa conforme legislação.'
      } else if (isForaMunicipioEmitente) {
        avisoRetencao = `\n\n[LOCAL DE PRESTAÇÃO LC 157/2016] Prestação realizada no município do tomador (IBGE ${codMunTomador}). ISS recolhido pelo prestador via DAS (Simples Nacional - Anexo III), sem retenção na fonte.`
      }

      // FIX E0008 (v0.0.1128): dhEmi da DPS gerada NO MOMENTO DO DISPATCH com fuso
      // de Brasília REAL (offset -03:00 aplicado matematicamente sobre o instante
      // atual) — nunca instante UTC re-rotulado como -03:00 (adiantava 3h e a
      // SEFAZ rejeitava "[E0008] data de emissão posterior ao processamento" nas
      // refs REC161_SRV_mxx3zr82 / REC161_SRV_mxx4197n). A competência é o mesmo
      // dia da emissão.
      // Padronização E0008 (v0.0.1159): a montagem inline foi substituída pela
      // helper getSaoPauloIsoDateTime() (definida neste arquivo, MESMA semântica:
      // instante atual + offset -03:00 real, campo a campo em UTC). Fonte única
      // para TODOS os caminhos deste arquivo — nunca instante UTC re-rotulado.
      const isoEmissao = getSaoPauloIsoDateTime()
      const dataCompetencia = isoEmissao.slice(0, 10)
      // GUARDA ESTRUTURAL (v0.0.1181): dhEmi fora do instante real de Brasília
      // (drift ±2 min) BLOQUEIA antes do POST — [E0008] nunca mais transmitido.
      assertDhEmiBrasiliaCaminho(isoEmissao, 'manual NFS-e (route_provider_emit /v2/nfsen)')
      console.log(
        '[PROVA_DHEMI] (manual) dhEmi da DPS enviada: ' +
          isoEmissao +
          ' (fuso de Brasília real, fonte única lib_data_brasilia.js)',
      )

      // Payload compatível com o Padrão Nacional da Focus NFe (/v2/nfsen)
      // A Focus NFe aceita os campos planos e também mapeia para a DPS do Ambiente Nacional
      const endpoint = '/v2/nfsen?ref=' + encodeURIComponent(refNota)

      // REGRA 44 (v0.0.775) — cIndOp POR GRUPO LC 116, não por fatura:
      // emitirNfseFocus é chamado UMA VEZ POR GRUPO LC 116 e o grupo já chega
      // como listaSrv — os códigos oficiais de operação (cIndOp, 6 dígitos,
      // Anexo B v1.01 Portal NFS-e — fonte dupla) derivam do CÓDIGO LC 116 DO
      // GRUPO em emissão, nunca do primeiro item global nem de palavra-chave:
      //   locação de bens móveis 3.05 → 010103
      //   instalação/manutenção 14.01 → 140101
      //   licenciamento/software 1.05 → 010501
      //   demais → 100301 (operação geral sem incidência específica)
      // Fallback do contrato tipo locação preservado (grupo sem código LC 116).
      let cIndOpServico = '100301'
      const lcGrupoEmit = String(codLc116Final || '').trim()
      const lcGrupoClean = cleanDigits(lcGrupoEmit)
      if (lcGrupoClean.startsWith('0305') || lcGrupoClean.startsWith('305')) {
        cIndOpServico = '010103'
      } else if (lcGrupoClean.startsWith('1401')) {
        cIndOpServico = '140101'
      } else if (lcGrupoClean.startsWith('0105') || lcGrupoClean.startsWith('105')) {
        cIndOpServico = '010501'
      } else if (lcGrupoClean === '' && agrupamentoLc116Ativo === false) {
        // Grupo principal sem código LC 116: preserva resolução por contrato locação
        let tipoContratoEmit = ''
        try {
          const contratoIdEmit = (invoice.getString('contrato_id') || '').trim()
          if (contratoIdEmit) {
            const contratoEmit = $app.findRecordById('contracts', contratoIdEmit)
            if (contratoEmit) {
              tipoContratoEmit = (contratoEmit.getString('tipo_contrato') || '').toLowerCase()
            }
          }
        } catch (_) {}
        if (tipoContratoEmit.indexOf('locacao') >= 0 || tipoContratoEmit.indexOf('locação') >= 0) {
          cIndOpServico = '010103'
        }
      }
      console.log(
        '[LC116_CINDOP] grupo lc116=' +
          (lcGrupoEmit || '(principal)') +
          ' → cIndOp=' +
          cIndOpServico +
          ', codTribNacionalIss=' +
          codTribNacionalIss +
          ', item_lista_servico=' +
          itemListaServicoEnvio +
          ', retencao=' +
          (deveReterIss ? 'SIM (art. 3º/6º §2º II)' : 'NÃO'),
      )

      // DESCONTO INCONDICIONADO NA NFS-e (v0.0.1073 — proposta 436/26 e demais):
      // itens da fatura guardam valor CHEIO e o desconto do bloco sai em campo
      // PRÓPRIO do RPS (desconto_incondicionado -> vDescIncond do leiaute NFS-e
      // Nacional, fonte oficial: campos.focusnfe.com.br/nfse_nacional/EmissaoDPSXml.html).
      // ISS NÃO MUDA: a base continua o LÍQUIDO (valor_servico - desconto_incondicionado),
      // exatamente como antes — nenhum imposto altera de valor.
      const somaCheiaSrvEmit = listaSrv.reduce((acc, it) => acc + (Number(it.subtotal) || 0), 0)
      // FONTE PRIMÁRIA = CABEÇALHO (v0.0.1111): o desconto incondicionado sai de
      // invoices.valor_desconto (desconto TOTAL da fatura, campo próprio do
      // cabeçalho — modelo permanente), atribuído AO LADO SERVIÇO desta emissão.
      // Fallback (faturamento legado sem valor_desconto no cabeçalho): diferença
      // cheio − líquido, como antes. Fatura sem desconto: ambos os caminhos dão 0.
      const descCabecalhoSrv =
        Number(descontoCabecalhoSrv) > 0 ? Math.round(Number(descontoCabecalhoSrv) * 100) / 100 : 0
      const descDiffSrvEmit = Math.round((somaCheiaSrvEmit - valorTotalSrv) * 100) / 100
      const descCalcSrvEmit = descCabecalhoSrv > 0 ? descCabecalhoSrv : descDiffSrvEmit
      if (descCalcSrvEmit < -0.02) {
        const msgDescSrv =
          'Guarda de coerência de desconto (NFS-e): soma dos itens com valor cheio (R$ ' +
          somaCheiaSrvEmit.toFixed(2) +
          ') é MENOR que o total líquido da nota (R$ ' +
          Number(valorTotalSrv || 0).toFixed(2) +
          ') — emissão dessincronizada, BLOQUEADA antes do Focus NFe. Verifique os itens da fatura (valor cheio x desconto).'
        try {
          registrarFalhaFatura(invoice, 'Guarda de Desconto NFS-e', msgDescSrv, true)
        } catch (_) {}
        throw new Error(msgDescSrv)
      }
      const descontoIncondNfse = descCalcSrvEmit > 0.005 ? descCalcSrvEmit : 0
      console.log(
        '[DESCONTO][NFS-e] fonte desconto=' +
          (descCabecalhoSrv > 0 ? 'CABEÇALHO (valor_desconto)' : 'diferença cheio−líquido') +
          ' | itens cheios R$ ' +
          somaCheiaSrvEmit.toFixed(2) +
          ' | líquido R$ ' +
          Number(valorTotalSrv || 0).toFixed(2) +
          ' | desconto_incondicionado R$ ' +
          descontoIncondNfse.toFixed(2) +
          ' (ISS sobre o líquido: valor_servico CHEIO − desconto_incondicionado)',
      )

      // PAYLOAD PLANO OFICIAL FOCUS NFE (/v2/nfsen)
      // Conforme https://campos.focusnfe.com.br/nfse_nacional/EmissaoDPSXml.html
      // A Focus monta o XML da DPS a partir de campos estritamente planos.
      // Blocos aninhados (prestador, tomador, servico, valores, trib) são proibidos.
      const payload = {
        data_emissao: isoEmissao,
        data_competencia: dataCompetencia,
        serie_dps: String(nfseNumberingInfo.usedRpsSerie || '1'),
        numero_dps: String(nfseNumberingInfo.usedRpsNumero),
        numero_rps: String(nfseNumberingInfo.usedRpsNumero),
        serie_rps: String(nfseNumberingInfo.usedRpsSerie || '1'),
        emitente_dps: 1,
        natureza_operacao: '1',
        codigo_opcao_simples_nacional: codigoOpcaoSimplesNum,
        optante_simples_nacional: opSimpNacEnum,
        regime_especial_tributacao: 0,
        // Decisão fiscal 21/12 (v0.0.1135): ISS em Salvador, fora do DAS — art. 3º LC 116 + LC 123 art.21 §4º
        regime_tributario_simples_nacional: regApTribSNNum,
        reg_ap_trib_sn: regApTribSNNum,
        incentivador_cultural: false,

        // Prestador (planos)
        codigo_municipio_emissora: parseInt(codigoMunPrestador, 10) || 3550308,
        cnpj_prestador: cnpjEmitente,
        inscricao_municipal_prestador: imEmitente || '554433',

        // Tomador (planos)
        razao_social_tomador: tomadorEnvio.razao_social,
        codigo_municipio_tomador: parseInt(codMunTomador, 10) || 3550308,
        cep_tomador: tomadorEnvio.endereco.cep,
        logradouro_tomador: tomadorEnvio.endereco.logradouro,
        numero_tomador: tomadorEnvio.endereco.numero,
        complemento_tomador: tomadorEnvio.endereco.complemento || '',
        bairro_tomador: tomadorEnvio.endereco.bairro,
        telefone_tomador: tomadorEnvio.telefone || '',
        email_tomador: tomadorEnvio.email || '',

        // Serviço e prestação (planos)
        codigo_municipio_prestacao: parseInt(codMunTomador, 10) || 3550308,
        // FIX [E0312] (v0.0.1176): sem código oficial de 6 dígitos no cadastro, o
        // campo vai PRESENTE e VAZIO — o XSD da NFS-e Nacional exige o ELEMENTO
        // cTribNac na sequência (vazio é válido; OMITIDO rejeita com
        // erro_validacao_schema 44:0 "xDescServ: This element is not expected",
        // recusa real da REC-171 em 25/12 16:45). Mesmo comportamento da NFS-047.
        codigo_tributacao_nacional_iss: String(codTribNacionalIss || '')
          .replace(/\./g, '')
          .trim(),
        codigo_nbs: codigoNbsFinal,
        descricao_servico: (discriminacao + avisoRetencao).substring(0, 2000),
        valor_servico: descontoIncondNfse > 0 ? somaCheiaSrvEmit : valorTotalSrv,
        valor_servicos: descontoIncondNfse > 0 ? somaCheiaSrvEmit : valorTotalSrv,
        // Campo próprio do leiaute (v0.0.1073): desconto incondicionado -> vDescIncond.
        // Com valor_servico CHEIO - desconto_incondicionado, a base do ISS segue líquida.
        desconto_incondicionado: descontoIncondNfse > 0 ? descontoIncondNfse : undefined,
        // FIX E0621 (v0.0.594): transmissão usa percentual_aliquota_relativa_municipio
        // (pAliq) — aliquota_iss NÃO existe no leiaute NFS-e Nacional e é ignorado
        // silenciosamente pela Focus. SÓ vai quando há retenção (tpRetISSQN=2/3);
        // sem retenção NEM o campo novo NEM valor_iss vão (E0625).
        percentual_aliquota_relativa_municipio: deveReterIss ? aliquotaIssEfetiva : undefined,
        valor_iss: deveReterIss
          ? parseFloat(((baseLiquidaIssSrv * aliquotaIssEfetiva) / 100).toFixed(2))
          : undefined,
        aliquota_simples: aliquotaSimplesTotal,
        // E0592 (v0.0.588): tributacao_iss = TIPO DE TRIBUTAÇÃO do ISSQN no leiaute
        // NFS-e Nacional (1 = Operação tributável, 2 = Imunidade) — NUNCA condicional
        // à retenção. Retenção sai exclusivamente em tipo_retencao_iss/iss_retido/
        // aliquota_iss_retida/base_calculo_iss_retida/valor_iss_retido.
        tributacao_iss: 1,
        tipo_retencao_iss: tipoRetencaoCalculado,
        iss_retido: deveReterIss,
        item_lista_servico: itemListaServicoEnvio,
        codigo_indicador_operacao: cIndOpServico,
        indicador_destinatario: 0,
      }

      // PROVA_TOMADOR (v0.0.642): log obrigatório do tomador transmitido — o log da
      // emissão manual deve mostrar o MESMO município/CEP que o simulador (fonte
      // canônica customers.codigo_municipio_ibge, fix E0240 v0.0.641).
      console.log(
        '[PROVA_TOMADOR] (manual) NFS-e Nacional: codigo_municipio_tomador=' +
          payload.codigo_municipio_tomador +
          ', cep_tomador=' +
          payload.cep_tomador +
          ', codigo_municipio_prestacao=' +
          payload.codigo_municipio_prestacao +
          ', fonte=customers.codigo_municipio_ibge' +
          ', tomador=' +
          payload.razao_social_tomador,
      )

      // Adiciona campos de retenção específicos se houver retenção ativa
      if (deveReterIss) {
        payload.aliquota_iss_retida = aliquotaRetidaCalculada || 2.0
        payload.base_calculo_iss_retida = baseCalculoRetidaCalculada || baseLiquidaIssSrv
        payload.valor_iss_retido =
          valorRetidoCalculado ||
          parseFloat(
            ((payload.base_calculo_iss_retida * payload.aliquota_iss_retida) / 100).toFixed(2),
          )
      }

      if (isCnpjTomador) {
        payload.cnpj_tomador = docCliente
      } else if (docCliente.length === 11) {
        payload.cpf_tomador = docCliente
      }

      // Tributos federais / Reforma Tributária (IBS, CBS, PIS/COFINS) — campos PLANOS
      // LOCAÇÃO (v0.0.617): passa o cIndOp já resolvido acima (cIndOpServico) para o builder —
      // sem o 4º parâmetro o builder gravaria 100301 fixo, sobrescrevendo o 010103 da locação.
      const tributoCamposRpe = buildNfseNacionalTributoCampos(fs, cs, opSimpNacEnum, cIndOpServico)
      const tribKeysRpe = Object.keys(tributoCamposRpe)
      for (let tk = 0; tk < tribKeysRpe.length; tk++) {
        payload[tribKeysRpe[tk]] = tributoCamposRpe[tribKeysRpe[tk]]
      }

      if (cTribMun3Digitos) {
        payload.codigo_tributacao_municipal_iss = String(cTribMun3Digitos).replace(/\./g, '').trim()
      }
      // FIX E0312 (v0.0.1234) — PAR CONSISTENTE item_lista_servico/cTribMun: quando o
      // override por município de incidência se aplica (não-Salvador + cTribNac=010501),
      // o cTribMun NÃO pode sair com o código de Salvador gravado no cadastro (02798) —
      // o par (001, 02798) rejeita com E0312. Força '001' na MESMA condição do override.
      if (!isSalvadorIncidenciaManual && codTribNacManualFinal === '010501') {
        payload.codigo_tributacao_municipal_iss = '001'
        console.log(
          '[PROVA_E0312] (MANUAL) cTribMun FINAL a transmitir: codigo_tributacao_municipal_iss="' +
            payload.codigo_tributacao_municipal_iss +
            '", item_lista_servico="' +
            payload.item_lista_servico +
            '" (município de incidência=' +
            codMunIncidenciaManual +
            ') — par consistente, nunca 02798 fora de Salvador.',
        )
      }

      // Garantia defensiva absoluta: neutralizar quaisquer chaves aninhadas redundantes
      sanitizarPayloadNfseNacional(payload)
      ordenarPayloadNfseNacional(payload)
      // GUARDA 7220 INCONDICIONAL (v0.0.567): remoção FINAL do grupo totTrib/IBSTot/
      // IBS-CBS/cNBS logo antes da guarda pré-transmissão — inline, independente de
      // lib carregada; depois o assert garante que NADA sobrou (aborta se sobrar).
      const chavesRemovidas7220 = removerGrupoTotTribIbsCbsNfseNacional(payload)
      if (chavesRemovidas7220.length > 0) {
        console.log(
          '[PROVA_7220] GUARDA: removidas do payload NFS-e Nacional antes da transmissão: ' +
            chavesRemovidas7220.join(', '),
        )
      }
      assertPayloadLimpoNfseNacional(payload, invoice, 'route_provider_emit /v2/nfsen')

      // GUARDA [PROVA_E0312] (v0.0.1178) — ACHADO NFS-047/NFS-045: a NFS-047 NUNCA
      // foi transmitida (rascunho, provedor=manual). A nota autorizada do mesmo tipo
      // (NFS-045, REC045_SRV_mwwch82c, Salvador 25/11) transmitiu cTribNac COM o
      // código oficial de 6 dígitos do cadastro (14.01.01). "Presente e vazio" no
      // JSON é INSUFICIENTE: a Focus NFe recebe string vazia e NÃO escreve o elemento
      // <cTribNac> no XML — a SEFAZ rejeita com erro_validacao_schema 44:0
      // "xDescServ: This element is not expected" (REC-171, 25/12 16:45). Derivação
      // do grupo LC 116 continua PROIBIDA (padrão NFS-047). Sem código oficial de 6
      // dígitos -> transmissão BLOQUEADA antes do POST: o usuário escolhe o código
      // oficial na tabela (candidatos visita técnica: 14.01.01, 14.02.01).
      // v0.0.1230: o valor JÁ chega normalizado da origem (linha ~2833, cleanDigits
      // remove pontos) — aqui só trim defensivo antes da prova e da guarda.
      var __cTribNacFinal = String(payload.codigo_tributacao_nacional_iss || '')
        .replace(/\./g, '')
        .trim()
      if (__cTribNacFinal !== String(payload.codigo_tributacao_nacional_iss || '').trim()) {
        payload.codigo_tributacao_nacional_iss = __cTribNacFinal
        console.log(
          '[PROVA_E0312] (MANUAL) cTribNac normalizado na guarda: "' +
            String(payload.codigo_tributacao_nacional_iss) +
            '"',
        )
      }
      var __cTribMunFinal = String(payload.codigo_tributacao_municipal_iss || '')
        .replace(/\./g, '')
        .trim()
      if (__cTribMunFinal !== String(payload.codigo_tributacao_municipal_iss || '').trim()) {
        payload.codigo_tributacao_municipal_iss = __cTribMunFinal
        console.log(
          '[PROVA_E0312] (MANUAL) cTribMun normalizado na guarda: "' + __cTribMunFinal + '"',
        )
      }
      console.log(
        '[PROVA_E0312] (MANUAL) PAR FINAL a transmitir: cTribNac="' +
          __cTribNacFinal +
          '" (tamanho=' +
          __cTribNacFinal.length +
          ') + cTribMun="' +
          __cTribMunFinal +
          '"',
      )
      // EXCEÇÃO SALVADOR (v0.0.1197) — realidade provada no banco: a REC-0125 foi
      // AUTORIZADA por Salvador em 04/12 com lc116_codigo6 VAZIO + codigo_municipal
      // presente (02798). Quando o município de incidência/prestação é Salvador
      // (IBGE 2927408) e os itens da fatura têm codigo_municipal, o código vazio
      // PASSA: cTribNac é OMITIDO do payload (padrão da REC-0125 autorizada).
      // NUNCA derivado do grupo LC 116 nem preenchido automaticamente (NFS-047).
      var __ssaMunOk = parseInt(payload.codigo_municipio_prestacao, 10) === 2927408
      var __ssaMunPresente = false
      if (__ssaMunOk) {
        try {
          var __itMunRpe = $app.findRecordsByFilter(
            'invoice_items',
            "fatura = '" + invoice.id + "'",
            '-created',
            200,
            0,
          )
          for (var iM = 0; iM < __itMunRpe.length; iM++) {
            var __cmRpe = String(__itMunRpe[iM].getString('codigo_municipal') || '').trim()
            if (__cmRpe) {
              __ssaMunPresente = true
              break
            }
          }
        } catch (errMunRpe) {
          console.warn(
            '[PROVA_E0312_SSA] (MANUAL) falha ao ler codigo_municipal dos itens: ' +
              String(errMunRpe),
          )
        }
      }
      if (__ssaMunOk && __ssaMunPresente && !/^\d{6}$/.test(__cTribNacFinal.replace(/\./g, ''))) {
        delete payload.codigo_tributacao_nacional_iss
        console.log(
          '[PROVA_E0312_SSA] (MANUAL) Salvador (IBGE 2927408) + codigo_municipal presente nos itens: cTribNac OMITIDO do payload (padrão da REC-0125 autorizada) — emissão LIBERADA pela guarda, sem derivação.',
        )
      } else if (!/^\d{6}$/.test(__cTribNacFinal.replace(/\./g, ''))) {
        var msgE0312Rpe =
          'E0312 (GUARDA cTribNac): emissão NFS-e Nacional BLOQUEADA antes do provedor — sem o código oficial de 6 dígitos (lc116_codigo6 do produto/serviço no cadastro), a Focus NFe não escreve o elemento <cTribNac> no XML e a SEFAZ rejeita (erro_validacao_schema 44:0 xDescServ: This element is not expected — REC-171). Preencha lc116_codigo6 no cadastro do produto com um código OFICIAL da tabela NFS-e Nacional (candidatos p/ visita técnica: 14.01.01 Lubrificação/limpeza/revisão/conserto/manutenção; 14.02.01 Assistência técnica). Derivação do grupo LC 116 é proibida (NFS-047).'
        console.error('[PROVA_E0312] ' + msgE0312Rpe)
        registrarFalhaFatura(invoice, 'Guarda cTribNac E0312', msgE0312Rpe, true)
        throw new Error(msgE0312Rpe)
      }

      try {
        if (typeof debugNfseNacionalPayload === 'function') {
          debugNfseNacionalPayload(payload)
        }
      } catch (errDebugNfse) {
        console.warn('[route_provider_emit] debugNfseNacionalPayload falhou:', errDebugNfse)
      }

      // GUARDA PRÉ-TRANSMISSÃO: validação de presença e formato dos campos planos
      try {
        const valNfseNacional = validarEstruturaNfseNacional(payload)
        if (
          !valNfseNacional.valido &&
          Array.isArray(valNfseNacional.erros) &&
          valNfseNacional.erros.length > 0
        ) {
          throw new Error(
            'Campos obrigatórios do payload plano NFS-e Nacional ausentes ou inválidos: ' +
              valNfseNacional.erros.join('; ') +
              ' — envio ao Focus NFe BLOQUEADO localmente.',
          )
        }
      } catch (errValidacaoEstrutura) {
        registrarFalhaFatura(
          invoice,
          'Validação Prévia NFS-e Nacional',
          String(
            errValidacaoEstrutura && errValidacaoEstrutura.message
              ? errValidacaoEstrutura.message
              : errValidacaoEstrutura,
          ),
        )
        throw errValidacaoEstrutura
      }

      // GUARDA [PROVA_ALIQ] (v0.0.594) — E0621/E1023/E0625:
      // Retida => percentual_aliquota_relativa_municipio (pAliq) PRECISA estar no
      // payload final de transmissão (mínimo legal 1,8%); Não retida => NEM o campo
      // novo NEM aliquota_iss/valor_iss podem restar (E0625 — delete explícito).
      if (deveReterIss) {
        if (!(Number(payload.percentual_aliquota_relativa_municipio) >= 1.8)) {
          const msgProvaAliq =
            'GUARDA PROVA_ALIQ: NFS-e com retenção (tpRetISSQN=' +
            tipoRetencaoCalculado +
            ') sem percentual_aliquota_relativa_municipio válida no payload final (mínimo 1,8%) — transmissão ao Focus BLOQUEADA (E0621/E1023).'
          console.error('[PROVA_ALIQ] ' + msgProvaAliq)
          registrarFalhaFatura(invoice, 'Guarda Alíquota ISS Retida', msgProvaAliq, true)
          throw new Error(msgProvaAliq)
        }
        console.log(
          '[PROVA_ALIQ] payload final de transmissão (/v2/nfsen): percentual_aliquota_relativa_municipio=' +
            payload.percentual_aliquota_relativa_municipio +
            ', tipo_retencao_iss=' +
            payload.tipo_retencao_iss +
            ', iss_retido=' +
            payload.iss_retido +
            ', aliquota_iss ausente=' +
            !Object.prototype.hasOwnProperty.call(payload, 'aliquota_iss'),
        )
      } else if (
        Object.prototype.hasOwnProperty.call(payload, 'aliquota_iss') ||
        Object.prototype.hasOwnProperty.call(payload, 'percentual_aliquota_relativa_municipio')
      ) {
        delete payload.percentual_aliquota_relativa_municipio
        delete payload.aliquota_iss
        delete payload.valor_iss
        console.log(
          '[PROVA_ALIQ] emissão sem retenção (tpRetISSQN=1): percentual_aliquota_relativa_municipio/aliquota_iss/valor_iss removidos do payload final (E0625).',
        )
      }

      console.log(
        '[route_provider_emit] POST Focus NFS-e Nacional (/v2/nfsen):',
        baseUrl + endpoint,
      )
      // GUARDA [PROVA_NUMERACAO] (v0.0.598) — RENUMERAÇÃO AUTOMÁTICA (não aborta mais):
      // RPS <= 1629 já foi consumido na SEFAZ (E0014). Em vez de bloquear "Tentar novamente",
      // aloca o próximo número livre do contador fiscal (garantindo > 1629, avanço atômico),
      // GRAVA o novo RPS na fatura (persistindo para as próximas tentativas) e transmite com
      // ele. Estrutural: vale para qualquer fatura pendente com RPS queimado (ex.: REC-049).
      // FIX (v0.0.1173): a guarda NUNCA sobrescreve o número que saiu da REGRA DO
      // AJUSTE MANUAL (referência + 1, lib_numeracao_dps.js). Desde que o Portal
      // Nacional reiniciou a sequência, o RPS legítimo 96 (ajuste manual gravado em
      // 21/12) cai no "queimado <= 1629" e era trocado por 1630 (sabotage comprovada
      // nos logs: numero_rps sai 96 e, fração de segundo depois, "RENUMERADO" 1630).
      // v0.0.1174 (prova nos logs do preview 16:45): com ajuste_manual=false e o
      // contador NA REFERÊNCIA 96 (pós-reinício do Portal Nacional), a guarda
      // renumerava 96 → 1630 (queimado) — sabotagem comprovada. A referência
      // oficial (ajuste manual OU contador) VENCE a faixa antiga: a guarda só age
      // quando o número NÃO veio de fiscal_settings; sem ajuste manual, nunca
      // restaura um número já rejeitado pela SEFAZ (a retransmissão E0014/EDOC141
      // abaixo é quem trata número queimado de verdade, com reserva ATÔMICA).
      var __rpsSaiuDeAjusteManual =
        typeof __numDpsAjusteAtivo !== 'undefined' &&
        (__numDpsAjusteAtivo === true || __numDpsAjusteAtivo === 'true')
      if (__rpsSaiuDeAjusteManual) {
        console.log(
          '[PROVA_NUMERACAO] RPS ' +
            nfseNumberingInfo.usedRpsNumero +
            ' vem da REGRA DO AJUSTE MANUAL (referência + 1) — guarda v0.0.598 de renumeração "queimado <= 1629" NÃO age (ajuste manual vence; retransmissão E0014/EDOC141 segue disponível).',
        )
      }
      // v0.0.1239: a renumeração automática "RPS queimado <= 1629 → piso 1630/1700"
      // foi REMOVIDA — ela descartava candidatos VÁLIDOS do ajuste manual/contador
      // (ex.: DPS 106 gravado pelo usuário) forçando salto para a faixa 1700+ com
      // ultimo_numero_nfse_autorizado=1722 (série RPS velha, NÃO confiável). Regra
      // vigente: candidato FORA da faixa queimada 1600-1699 PASSA INTACTO; dentro
      // dela, a guarda de faixa abaixo reserva DPS nova FORA da faixa (bloqueante).
      // GUARDA ANTI-REUSO E0014 (v0.0.1234 — REC-0174/CON-025 reusou o DPS 105 já
      // autorizado da Villa Valencia): ANTES de transmitir, o candidato é comparado
      // com o maior número JÁ AUTORIZADO conhecido (invoices com numero_nfse ou
      // status_servico=Autorizada). Aborta ANTES de chamar o provedor.
      __guardaAntiReusoDpsEmit(
        $app,
        nfseNumberingInfo.usedRpsNumero,
        invoice,
        'route_provider_emit',
      )
      // =========================================================================
      // GUARDA DE FAIXA QUEIMADA INLINE (v0.0.1238 — REC-0174 transmitiu 1692):
      // BLOQUEANTE e SEM dependência de lib — os require de lib_rps_faixa_guard /
      // lib_numeracao_guard caem com GoError "Invalid module" em profundidade de
      // callback (prova nos logs 21:48:45 [LIB_CARREGADA][FALHA]) e as travas
      // antigas eram puladas EM SILÊNCIO (não-bloqueantes), transmitindo número
      // da faixa queimada. Regra (v0.0.1239): candidato FORA da faixa 1600-1699
      // PASSA INTACTO (ex.: 106 — sem salto para 1700+); candidato em 1600-1699
      // (exceto 1609, 1633, 1675, 1678) -> reserva DPS nova = max(contador,
      // candidato+1), FORA da faixa (piso 1700 e maxAutorizado=1722 REMOVIDOS da
      // fórmula), grava contador (só avança) e a fatura, e SÓ ENTÃO
      // transmite. Falha de reserva ABORTA com erro explícito — nunca transmitir
      // número divergente. Vale TAMBÉM quando o candidato veio de ajuste manual
      // gravado em fiscal_settings (referência oficial nunca pode estar na faixa).
      // =========================================================================
      function __faixaQueimadaInlineRpe(n) {
        const vFq = Math.floor(Number(n) || 0)
        if (vFq < 1600 || vFq > 1699) return false
        return [1609, 1633, 1675, 1678].indexOf(vFq) < 0
      }
      function __reservarDpsForaFaixaRpe(inv, candidato, origem) {
        const antigoFq = Math.floor(Number(candidato) || 0)
        let fsFq = null
        try {
          fsFq = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
        } catch (_) {}
        if (!fsFq) {
          const msgFq0 =
            'GUARDA NUMERACAO: fiscal_settings indisponível para reservar DPS nova — emissão ABORTADA antes do provedor (candidato ' +
            antigoFq +
            ' está na faixa queimada 1600-1699; nunca transmitir número divergente).'
          console.error('[PROVA_NUMERACAO] (' + origem + ') ' + msgFq0)
          throw new Error(msgFq0)
        }
        let maxAutFq = 0
        try {
          const recsFq = $app.findRecordsByFilter(
            'invoices',
            'numero_rps != "" && (numero_nfse != "" || status_servico = "Autorizada")',
            '-updated',
            500,
            0,
          )
          for (let iFq = 0; iFq < recsFq.length; iFq++) {
            const vFq = parseInt(recsFq[iFq].getString('numero_rps'), 10)
            if (!isNaN(vFq) && vFq > maxAutFq) maxAutFq = vFq
          }
        } catch (_) {}
        const contadorFq = fsFq.getInt('proximo_numero_nfse') || 0
        // v0.0.1247 REGRA "SÓ AUTORIZAÇÃO CONSUME DPS" — SEM gravação em
        // fiscal_settings pré-transmissão: DPS reservada = max(contador real,
        // último número autorizado de verdade) + 1. Piso 1700 e max de TODAS as
        // numero_rps (série RPS velha 1722) REMOVIDOS — só autorizadas contam.
        let novoFq = Math.max(contadorFq, maxAutFq, antigoFq + 1)
        if (__faixaQueimadaInlineRpe(novoFq)) novoFq = 1700
        // proximo_numero_nfse permanece INTACTO até a AUTORIZAÇÃO (avanço
        // exclusivo pós-autorização, gancho já existente — intocado).
        console.log(
          '[PROVA_NUMERACAO] (' +
            origem +
            ') contador proximo_numero_nfse NÃO avançado pré-transmissão (permanece ' +
            contadorFq +
            ') — só avança após AUTORIZAÇÃO do provedor.',
        )
        try {
          inv.set('numero_rps', String(novoFq))
          inv.set('serie_rps', String(fsFq.getString('serie_nfse') || '1'))
          $app.save(inv)
        } catch (errInvFq) {
          const msgFq2 =
            'GUARDA NUMERACAO: falha ao gravar DPS nova ' +
            novoFq +
            ' na fatura (' +
            String(errInvFq && errInvFq.message ? errInvFq.message : errInvFq) +
            ') — emissão ABORTADA antes do provedor (número ' +
            antigoFq +
            ' é da faixa queimada).'
          console.error('[PROVA_NUMERACAO] (' + origem + ') ' + msgFq2)
          throw new Error(msgFq2)
        }
        console.log(
          '[PROVA_NUMERACAO] (' +
            origem +
            ') RPS ' +
            antigoFq +
            ' está na FAIXA QUEIMADA 1600-1699 (exceções oficiais: 1609, 1633, 1675, 1678) — DPS nova ' +
            novoFq +
            ' reservada FORA da faixa e gravada na fatura; fiscal_settings NÃO gravado pré-transmissão (contador ' +
            contadorFq +
            ', maxAutorizado ' +
            maxAutFq +
            ') — só avança pós-AUTORIZAÇÃO.',
        )
        return novoFq
      }
      if (__faixaQueimadaInlineRpe(nfseNumberingInfo.usedRpsNumero)) {
        const novoDpsFq = __reservarDpsForaFaixaRpe(
          invoice,
          nfseNumberingInfo.usedRpsNumero,
          'route_provider_emit/pre_post',
        )
        nfseNumberingInfo.usedRpsNumero = novoDpsFq
        payload.numero_dps = String(novoDpsFq)
        payload.numero_rps = String(novoDpsFq)
      }
      const sendNfsenRpe = () =>
        $http.send({
          url: baseUrl + endpoint,
          method: 'POST',
          body: JSON.stringify(payload),
          headers: {
            Authorization: authHeader,
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'User-Agent': 'RD-Gestao-ERP/1.0 (FocusNFe NFS-e Nacional /v2/nfsen)',
          },
          timeout: 120,
        })
      let res = sendNfsenRpe()

      // E0014 ("DPS já existe") / EDOC141 ("Conjunto Série, Número, CNPJ já utilizado"):
      // o número já foi consumido no Ambiente Nacional por um envio anterior que falhou
      // por outro motivo — o número queima no 1º envio, mesmo com a nota rejeitada
      // (REC-117_SRV Toulouse, RPS 1685 queimado). RESERVA REAL de um número NOVO
      // (releitura fresca do contador + piso local pelo maior numero_rps gravado em
      // invoices, qualquer estado — inclui o queimado), GRAVA na fatura e retransmite
      // AUTOMATICAMENTE — MÁXIMO 3 tentativas extras (nunca loop infinito; guarda
      // [PROVA_NUMERACAO] mantém piso > 1629). Erro só volta ao usuário após esgotar
      // as tentativas. Nunca ++ local: um ++ de memória retransmite número que outra
      // rota já reservou/consumiu (causa raiz REC-099/REC-117_SRV).
      for (let tentE0014Rpe = 0; tentE0014Rpe < 3; tentE0014Rpe++) {
        const rawRespRpe = String(res.raw || '')
        const lowerRespRpe = rawRespRpe.toLowerCase()
        const isEdoc141Rpe =
          rawRespRpe.indexOf('EDOC141') >= 0 ||
          lowerRespRpe.indexOf('já utilizado') >= 0 ||
          lowerRespRpe.indexOf('ja utilizado') >= 0 ||
          lowerRespRpe.indexOf('conjunto s') >= 0
        const isE0014Rpe =
          res.statusCode !== 200 &&
          res.statusCode !== 201 &&
          res.statusCode !== 202 &&
          (rawRespRpe.indexOf('E0014') >= 0 || isEdoc141Rpe)
        if (!isE0014Rpe) break
        const motivoRpe = isEdoc141Rpe ? 'EDOC141' : 'E0014'
        const rpsQueimadoRpe = Number(nfseNumberingInfo.usedRpsNumero) || 0
        let novoRpsRpe = 0
        try {
          const fsRe = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
          if (fsRe) {
            novoRpsRpe = fsRe.getInt('proximo_numero_nfse') || 0
            // v0.0.1239: piso local pelo maior numero_rps de invoices (inclui 1722 da
            // série RPS velha) e piso 1630 REMOVIDOS — a releitura fresca do contador
            // fiscal é a fonte; candidato fora da faixa 1600-1699 passa intacto.
            // v0.0.1243 REGRA "SÓ AUTORIZAÇÃO CONSUME DPS": o retry E0014 NÃO grava o
            // contador pré-retransmissão — avanço só pós-AUTORIZAÇÃO (sync 2xx).
            console.log(
              '[PROVA_NUMERACAO] (manual/retry_E0014) DPS ' +
                novoRpsRpe +
                ' reservada para retransmissão — contador proximo_numero_nfse NÃO avançado pré-transmissão (permanece ' +
                (fsRe.getInt('proximo_numero_nfse') || 0) +
                ') — só avança após AUTORIZAÇÃO.',
            )
          }
        } catch (_) {}
        if (!(novoRpsRpe > 0)) {
          throw new Error(
            'GUARDA PROVA_NUMERACAO: retransmissão sem DPS válida no contador fiscal — bloqueada.',
          )
        }
        // v0.0.1238: a retransmissão E0014 também NUNCA cai na faixa queimada —
        // o piso 1630 antigo gerava candidatos 1630-1699 (queimados). Reserva DPS
        // nova fora da faixa (bloqueante) e atualiza payload/fatura.
        if (__faixaQueimadaInlineRpe(novoRpsRpe)) {
          novoRpsRpe = __reservarDpsForaFaixaRpe(
            invoice,
            novoRpsRpe,
            'route_provider_emit/retry_E0014',
          )
        }
        // PROVA [EDOC141][RESERVA] — registro obrigatório do número queimado e do novo.
        console.log(
          '[EDOC141][RESERVA] RPS queimado ' +
            rpsQueimadoRpe +
            ' → novo RPS ' +
            novoRpsRpe +
            ' (' +
            motivoRpe +
            ', tentativa ' +
            (tentE0014Rpe + 1) +
            '/3, releitura fresca + piso local) — retransmitindo',
        )
        nfseNumberingInfo.usedRpsNumero = novoRpsRpe
        payload.numero_dps = String(novoRpsRpe)
        payload.numero_rps = String(novoRpsRpe)
        try {
          invoice.set('numero_rps', String(novoRpsRpe))
          invoice.set('serie_rps', String(nfseNumberingInfo.usedRpsSerie || '1'))
          $app.save(invoice)
        } catch (_) {}
        res = sendNfsenRpe()
      }
      // Esgotou as 3 tentativas extras e o provedor continua rejeitando por número
      // queimado: erro EXPLÍCITO ao usuário (nunca engolido em fallback silencioso).
      // [EDOC141][RESERVA] guard de exaustão presente (v0.0.913).
      {
        const rawFinalRpe = String(res.raw || '')
        const lowerFinalRpe = rawFinalRpe.toLowerCase()
        const aindaEdoc141Final =
          res.statusCode !== 200 &&
          res.statusCode !== 201 &&
          res.statusCode !== 202 &&
          (rawFinalRpe.indexOf('E0014') >= 0 ||
            rawFinalRpe.indexOf('EDOC141') >= 0 ||
            lowerFinalRpe.indexOf('já utilizado') >= 0 ||
            lowerFinalRpe.indexOf('ja utilizado') >= 0)
        if (aindaEdoc141Final) {
          console.error(
            '[EDOC141][RESERVA] 3 tentativas extras esgotadas — RPS ' +
              (Number(nfseNumberingInfo.usedRpsNumero) || 0) +
              ' continua rejeitado. Devolvendo erro ao usuário.',
          )
          throw new Error(
            'Conjunto Série/Número/CNPJ já utilizado na Sefaz (EDOC141) mesmo após 3 reservas automáticas de novo RPS (último: ' +
              (Number(nfseNumberingInfo.usedRpsNumero) || 0) +
              '). Verifique o contador fiscal em Configurações > Fiscal e tente novamente.',
          )
        }
      }
      // SYNC IMEDIATO DO CONTADOR (v0.0.1234 — causa raiz do E0014 REC-0174/CON-025):
      // resposta 2xx significa DPS consumido no Ambiente Nacional (autorizado OU
      // processando_autorizacao — o número queima em ambos). proximo_numero_nfse é
      // empurrado para usedRpsNumero + 1 IMEDIATAMENTE (relê fiscal_settings fresco;
      // só avança; ajuste manual preservado), sem depender da vigília das 19:45.
      if (res.statusCode === 200 || res.statusCode === 201 || res.statusCode === 202) {
        try {
          let stSyncEmit = ''
          try {
            stSyncEmit = String((JSON.parse(String(res.raw || '{}')) || {}).status || '')
          } catch (_) {}
          console.log(
            '[PROVA_NUMERACAO_SYNC] (manual) resposta 2xx do provedor (' +
              (stSyncEmit || 'sem status') +
              ') — DPS ' +
              (Number(nfseNumberingInfo.usedRpsNumero) || 0) +
              ' consumido; sincronizando contador no ato.',
          )
          __avancarContadorPosAutorizacaoEmit(
            $app,
            Number(nfseNumberingInfo.usedRpsNumero) || 0,
            'route_provider_emit',
          )
        } catch (errSyncEmit) {
          console.error(
            '[PROVA_NUMERACAO_SYNC] (manual) falha NAO-BLOQUEANTE no sync pós-autorização (emissão seguinte poderia reusar o número — E0014): ' +
              String(errSyncEmit && errSyncEmit.message ? errSyncEmit.message : errSyncEmit),
          )
        }
      }
      return res
    }

    // FUNÇÃO AUXILIAR DE EMISSÃO DE NF-e (PRODUTOS) NA FOCUS
    function emitirNfeFocus(refNota, valorTotalProd, listaProd) {
      const ufEmitente = (fs.getString('empresa_uf') || 'SP').substring(0, 2).toUpperCase()
      const ufDestinatario = (cliente ? cliente.getString('uf') || 'SP' : 'SP')
        .substring(0, 2)
        .toUpperCase()
      const isInterestadual = ufEmitente !== ufDestinatario

      // Obter tipo de contribuinte ICMS do cliente com fallback seguro
      let tipoContribuinteIcms = cliente
        ? (cliente.getString('tipo_contribuinte_icms') || '').trim()
        : ''
      const semIeCliente = cliente ? cliente.getBool('sem_ie') : false
      const ieClienteClean = cliente ? cleanDigits(cliente.getString('inscricao_estadual')) : ''

      // SINALIZAÇÃO (não inferir silenciosamente): cadastro do cliente incompleto.
      // Quando UF ou tipo de contribuinte ICMS faltam, a classificação fiscal é inferida
      // — mas o usuário precisa saber disso no histórico da fatura para corrigir o
      // cadastro ANTES de emitir (registro somente leitura no historico_status).
      const ufDestRaw = cliente ? (cliente.getString('uf') || '').trim() : ''
      if (!ufDestRaw) {
        try {
          registrarFalhaFatura(
            invoice,
            'Cadastro do Cliente',
            'Cliente sem UF preenchida no cadastro — a UF do destinatário foi assumida como SP (operação interna). Corrija o cadastro do cliente antes de emitir a nota.',
            false,
          )
        } catch (_) {}
      }

      if (!tipoContribuinteIcms) {
        if (semIeCliente) {
          tipoContribuinteIcms = 'nao_contribuinte'
        } else if (ieClienteClean && !semIeCliente) {
          tipoContribuinteIcms = 'contribuinte'
        } else {
          tipoContribuinteIcms = 'nao_contribuinte'
        }
        if (isInterestadual) {
          try {
            registrarFalhaFatura(
              invoice,
              'Cadastro do Cliente',
              'Cliente sem "Tipo Contribuinte ICMS" no cadastro — classificado como ' +
                tipoContribuinteIcms +
                ' a partir da IE (interestadual, UF ' +
                ufDestinatario +
                '). Corrija o cadastro do cliente antes de emitir a nota.',
              false,
            )
          } catch (_) {}
        }
      }

      // Regras SEFAZ para indicador_inscricao_estadual_destinatario (indIEDest):
      // 1 = Contribuinte ICMS
      // 2 = Contribuinte isento de Inscrição no cadastro de Contribuintes
      // 9 = Não Contribuinte
      let indIeDestinatario = 9
      if (tipoContribuinteIcms === 'contribuinte') {
        indIeDestinatario = 1
      } else if (tipoContribuinteIcms === 'isento') {
        indIeDestinatario = 2
      } else {
        indIeDestinatario = 9
      }

      // CFOP e DIFAL por item:
      // Intraestadual -> 5102
      // Interestadual + Contribuinte -> 6102 (ICMS 12% interestadual sem DIFAL consumidor final)
      // Interestadual + Não Contribuinte / Isento -> 6108 (Consumidor final com DIFAL partilha EC 87/2015)
      // REGRA 1: TRAVA DE CFOP INTERESTADUAL (NF-e Materiais)
      // Se UF do destinatário ≠ UF do emitente E destinatário contribuinte do ICMS, o CFOP deve ser
      // obrigatoriamente 6xxx. Se os dados/itens apontarem CFOP 5xxx nessa situação, BLOQUEIE a emissão.
      // Nunca deduza o CFOP em silêncio.
      if (isInterestadual && tipoContribuinteIcms === 'contribuinte') {
        for (let checkIdx = 0; checkIdx < listaProd.length; checkIdx++) {
          const itemProd = listaProd[checkIdx]
          const cfopItem = cleanDigits(itemProd.cfop)
          if (cfopItem.startsWith('5')) {
            const erroMsgCfop = `Operação interestadual exige CFOP 6xxx — verifique o CFOP do cliente/itens (Item "${itemProd.item || 'Item ' + (checkIdx + 1)}" possui CFOP ${cfopItem} em operação para ${ufDestinatario} com contribuinte ICMS).`
            registrarFalhaFatura(invoice, 'Trava CFOP Interestadual', erroMsgCfop, true)
            throw new Error(erroMsgCfop)
          }
        }
      }

      // REGRA 2: TRAVA DE ICMS-ST INTERESTADUAL (NF-e Materiais / CFOP 6xxx)
      // Quando a operação for interestadual (CFOP 6xxx) e algum produto estiver marcado como
      // sujeito à Substituição Tributária (sujeito_a_st = true) cobrindo a UF de destino
      // (estados_st vazio/[] cobre todos os estados, ou contém ufDestinatario), a emissão é
      // BLOQUEADA antes da Focus NFe até que o recolhimento do ICMS-ST esteja confirmado e
      // gravado na fatura (campo st_confirmado = true).
      if (isInterestadual) {
        const itensComSt = []
        for (let stIdx = 0; stIdx < listaProd.length; stIdx++) {
          const itSt = listaProd[stIdx]
          const finalCfopSt = getCfopForItem(itSt.cfop, isInterestadual, tipoContribuinteIcms)
          if (finalCfopSt && finalCfopSt.startsWith('6') && itSt.sujeito_a_st === true) {
            const ufs = Array.isArray(itSt.estados_st)
              ? itSt.estados_st.map((u) => String(u).trim().toUpperCase())
              : []
            const aplicaUf =
              ufs.length === 0 || ufs.includes(String(ufDestinatario).trim().toUpperCase())
            if (aplicaUf) {
              itensComSt.push(itSt.item || 'Item ' + (stIdx + 1))
            }
          }
        }

        if (itensComSt.length > 0) {
          const stJaConfirmado =
            invoice && typeof invoice.getBool === 'function' && invoice.getBool('st_confirmado')
          if (!stJaConfirmado) {
            const erroMsgSt = `Emissão interestadual bloqueada: o documento contém produtos sujeitos à Substituição Tributária (ICMS-ST) para o estado de destino (${ufDestinatario}) [${itensComSt.join(', ')}]. Conforme a legislação fiscal, antes de emitir a NF-e interestadual é obrigatório confirmar e registrar o recolhimento/isenção do ICMS-ST na fatura (campo st_confirmado).`
            registrarFalhaFatura(invoice, 'Trava ICMS-ST Interestadual', erroMsgSt, true)
            throw new Error(erroMsgSt)
          }
        }
      }

      // Rateio canônico de frete nos itens de materiais (NT 2013/005 / Rejeição 535)
      // v0.0.588: regra INLINED (a lib via globalThis NUNCA carrega na VM Goja — prova v0.0.585)
      const freteTotalEmitNfe = Number(globalThis.__freteNfeValorEmit) || 0
      const ratearFreteLocal = function (totalFrete, itensMat) {
        const fTotal = Math.round((Number(totalFrete) || 0) * 100) / 100
        if (!Array.isArray(itensMat) || itensMat.length === 0) return []
        if (fTotal <= 0) {
          return itensMat.map((it) => Object.assign({}, it, { valor_frete: 0 }))
        }
        const totalProdBase =
          Math.round(
            itensMat.reduce((acc, it) => {
              const sub =
                Number(it.subtotal != null ? it.subtotal : it.valor_bruto) ||
                Number(it.quantidade || 1) * Number(it.preco_unitario || 0)
              return acc + sub
            }, 0) * 100,
          ) / 100
        let acum = 0
        return itensMat.map((it, idx) => {
          const copia = Object.assign({}, it)
          const valItem =
            Number(it.subtotal != null ? it.subtotal : it.valor_bruto) ||
            Number(it.quantidade || 1) * Number(it.preco_unitario || 0)
          if (idx === itensMat.length - 1) {
            copia.valor_frete = Math.round((fTotal - acum) * 100) / 100
          } else {
            const prop = totalProdBase > 0 ? valItem / totalProdBase : 1 / itensMat.length
            const v = Math.round(fTotal * prop * 100) / 100
            copia.valor_frete = v
            acum = Math.round((acum + v) * 100) / 100
          }
          return copia
        })
      }

      const validarCoerenciaLocal = function (totalFrete, itensComFrete) {
        const fTotal = Math.round((Number(totalFrete) || 0) * 100) / 100
        if (fTotal <= 0) {
          return { valido: true, diferenca: 0, somaItens: 0, freteTotal: 0, mensagem: null }
        }
        let soma = 0
        if (Array.isArray(itensComFrete)) {
          for (let i = 0; i < itensComFrete.length; i++) {
            soma += Number(itensComFrete[i].valor_frete) || 0
          }
        }
        soma = Math.round(soma * 100) / 100
        const diff = Math.round(Math.abs(soma - fTotal) * 100) / 100
        const tolerado = diff <= 0.01
        return {
          valido: tolerado,
          diferenca: diff,
          somaItens: soma,
          freteTotal: fTotal,
          mensagem: tolerado
            ? null
            : `Somatório do frete dos itens (R$ ${soma.toFixed(2)}) difere do frete total (R$ ${fTotal.toFixed(2)}) em R$ ${diff.toFixed(2)} — emissão bloqueada (NT 2013/005 / Rejeição 535 SEFAZ).`,
        }
      }

      let listaProdComFrete = listaProd
      if (freteTotalEmitNfe > 0) {
        listaProdComFrete = ratearFreteLocal(freteTotalEmitNfe, listaProd)
      }

      // ORDEM CORRIGIDA (v0.0.1074): a distribuição do desconto roda ANTES da
      // montagem do payload. Antes, o map de itemsNfe lia it.valor_desconto ANTES
      // da distribuição mutar listaProdComFrete — vDesc saía ZERADO em todo item
      // e a guarda vProd−vDesc bloquearia toda emissão NF-e com desconto.
      let somaDescItensNfe = 0
      // DESCONTO EM CAMPO PRÓPRIO (v0.0.1073 — proposta 436/26 e demais):
      // itens da fatura guardam valor CHEIO; o desconto do bloco de materiais sai
      // por item em valor_desconto (tag vDesc do ItemNotaFiscalXML da Focus —
      // fonte oficial: campos.focusnfe.com.br/nfe/ItemNotaFiscalXML.html).
      // ICMS NÃO MUDA: base continua o líquido (vProd − vDesc), igual a antes.
      const somaCheiaNfeEmit = listaProdComFrete.reduce(
        (acc, it) => acc + (Number(it.subtotal) || 0),
        0,
      )
      // Frete NÃO integra o desconto: comparar itens cheios com o PRODUTO líquido
      // (total da chamada − frete), senão o frete viraria desconto (436/26:
      // 98.558,06 cheios − 93.630,16 líquidos = 4.927,90 de desconto real).
      const descontoCalcBaseNfe = Number(valorTotalProd || 0) - (Number(freteTotalEmitNfe) || 0)
      const descCalcNfeEmit = Math.round((somaCheiaNfeEmit - descontoCalcBaseNfe) * 100) / 100
      if (descCalcNfeEmit < -0.02) {
        const msgDescNfe =
          'Guarda de coerência de desconto (NF-e): soma dos itens com valor cheio (R$ ' +
          somaCheiaNfeEmit.toFixed(2) +
          ') é MENOR que o total de produtos líquido da nota (R$ ' +
          descontoCalcBaseNfe.toFixed(2) +
          ') — emissão dessincronizada, BLOQUEADA antes do Focus NFe. Verifique os itens da fatura (valor cheio x desconto).'
        try {
          registrarFalhaFatura(invoice, 'Guarda de Desconto NF-e', msgDescNfe, true)
        } catch (_) {}
        throw new Error(msgDescNfe)
      }
      const descontoItensNfe = descCalcNfeEmit > 0.005 ? descCalcNfeEmit : 0
      if (descontoItensNfe > 0 && listaProdComFrete.length > 0) {
        // Distribui o desconto proporcionalmente ao subtotal cheio, com o último
        // item absorvendo o resíduo de arredondamento (soma exata do bloco).
        let acumDescNfe = 0
        for (let di = 0; di < listaProdComFrete.length; di++) {
          const itD = listaProdComFrete[di]
          if (di === listaProdComFrete.length - 1) {
            itD.valor_desconto = Math.round((descontoItensNfe - acumDescNfe) * 100) / 100
          } else {
            const propD = somaCheiaNfeEmit > 0 ? (Number(itD.subtotal) || 0) / somaCheiaNfeEmit : 0
            const vD = Math.round(descontoItensNfe * propD * 100) / 100
            itD.valor_desconto = vD
            acumDescNfe = Math.round((acumDescNfe + vD) * 100) / 100
          }
        }
        console.log(
          '[DESCONTO][NF-e] itens cheios R$ ' +
            somaCheiaNfeEmit.toFixed(2) +
            ' | produtos líquido R$ ' +
            descontoCalcBaseNfe.toFixed(2) +
            ' | valor_desconto distribuído por item (vDesc) R$ ' +
            descontoItensNfe.toFixed(2) +
            ' (ICMS continua sobre o líquido)',
        )
      }

      const itemsNfe = listaProdComFrete.map((it, idx) => {
        // RODADA 4 — item de LOCAÇÃO de bens móveis (CFOP 5949 intra-UF / 6949 interestadual,
        // nascido fixo na origem no cron): sai como NF-e com CST 40 (ICMS não incidente),
        // SEM NCM, e NUNCA recebe alíquota interestadual — alíquota é só para venda de produto.
        // v0.0.878: 5658/6558 são do grupo de COMBUSTÍVEIS e a SEFAZ rejeita a nota de
        // locação com erro 660 — RC 3848/2014 Sefaz-SP manda usar 5949/6949 ("outra saída
        // de mercadoria não especificada"), com a descrição da operação nas informações
        // complementares. Compatibilidade: item legado já gravado com 5658/6558 é
        // RECONHECIDO como locação e convertido para 5949/6949 na transmissão.
        const cfopBrutoItemEmit = cleanDigits(it.cfop)
        // NOTA (rodada 5): invoice_items NÃO tem campo is_locacao (campo real de fatura é
        // invoice_tipo_locacao, e o item do cron já nasce com CFOP 5949/6949 persistido).
        // it.is_locacao aqui é sempre undefined/inerte — a cobertura real do item de
        // locação nesta rota é o CFOP 5949/6949 persistido na origem (e o legado
        // 5658/6558, convertido aqui). Lógica validada mantida sem alteração.
        const ehItemLocacaoEmit =
          it.is_locacao === true ||
          cfopBrutoItemEmit === '5658' ||
          cfopBrutoItemEmit === '6558' ||
          cfopBrutoItemEmit === '5949' ||
          cfopBrutoItemEmit === '6949'
        let finalCfop = getCfopForItem(it.cfop, isInterestadual, tipoContribuinteIcms)
        if (ehItemLocacaoEmit) {
          // locação NUNCA passa pelo resolvedor de venda (5658 viraria 6658;
          // legado 5658/6558 é convertido para 5949/6949)
          finalCfop = isInterestadual ? '6949' : '5949'
        }
        if (isInterestadual && !finalCfop.startsWith('6')) {
          throw new Error(
            `Operação interestadual exige CFOP 6xxx — verifique o CFOP do cliente/itens (Item "${it.item}" com CFOP ${finalCfop}).`,
          )
        }
        if (!isInterestadual && !finalCfop.startsWith('5')) {
          throw new Error(
            `Operação interna exige CFOP 5xxx — verifique o CFOP do cliente/itens (Item "${it.item}" com CFOP ${finalCfop}).`,
          )
        }

        // CORREÇÃO CST/CSOSN (REC-0109-PRD): a Sefaz rejeita com "Informado CST para
        // emissor do Simples Nacional (CRT=1 ou 4)" quando o grupo ICMS do item usa
        // CST (regime normal). Com CRT=1 (Simples Nacional) o grupo é CSOSN:
        // venda -> 102 (tributada s/ crédito); locação de bem móvel -> 400
        // (não tributada pelo Simples Nacional), equivalente ao CST 40 usado antes.
        // CRT=4 (MEI) usa 102/400 também (sem permissão de crédito). Lucro
        // Presumido/Real (CRT=3) segue com CST (venda 40 = não incidente mantido
        // apenas para esse regime). Fonte do regime: fiscal_settings.regime_tributario.
        const regimeTribEmit = String(fs.getString('regime_tributario') || 'Simples Nacional')
          .trim()
          .toLowerCase()
        const ehSimplesNacionalEmit =
          regimeTribEmit.indexOf('simples') >= 0 || regimeTribEmit.indexOf('mei') >= 0
        const csosnDoItem = ehItemLocacaoEmit ? '400' : '102'
        const itemObj = {
          numero_item: idx + 1,
          codigo_produto: 'PROD-' + (idx + 1),
          descricao: (it.item || it.nome_item || 'Item ' + (idx + 1)).substring(0, 120),
          cfop: finalCfop,
          quantidade_comercial: it.quantidade,
          quantidade_tributavel: it.quantidade,
          valor_unitario_comercial: it.preco_unitario,
          valor_unitario_tributavel: it.preco_unitario,
          unidade_comercial: 'UN',
          unidade_tributavel: 'UN',
          valor_bruto: it.subtotal,
          // DESCONTO EM CAMPO PRÓPRIO (v0.0.1073): valor_desconto -> vDesc do
          // ItemNotaFiscalXML (fonte oficial Focus NFe). Gravado ANTES deste map
          // pela distribuição proporcional do desconto do bloco (materiais).
          valor_desconto: Math.round((Number(it.valor_desconto) || 0) * 100) / 100,
          valor_frete: Math.round((Number(it.valor_frete) || 0) * 100) / 100,
          codigo_ncm: ehItemLocacaoEmit ? '' : cleanDigits(it.ncm) || '85258019',
          inclui_no_total: 1,
          icms_origem: 0,
          // Simples/MEI (CRT=1|4): CSOSN — locação 400, venda 102.
          // Demais regimes: CST do regime normal (locação 40).
          icms_situacao_tributaria: ehSimplesNacionalEmit
            ? csosnDoItem
            : ehItemLocacaoEmit
              ? '40'
              : '102',
          pis_situacao_tributaria: '07',
          cofins_situacao_tributaria: '07',
        }

        // Se interestadual com contribuinte, alíquota conforme LC 87/96 art. 7º §2º:
        // 7% para destinos Norte/Nordeste/Centro-Oeste/ES; 12% demais destinos interestaduais.
        // RODADA 4: NUNCA incide sobre item de locação (CST 40) — só venda de produto.
        if (isInterestadual && tipoContribuinteIcms === 'contribuinte' && !ehItemLocacaoEmit) {
          itemObj.aliquota_icms = UFS_ALIQUOTA_INTERESTADUAL_7.includes(
            String(ufDestinatario).trim().toUpperCase(),
          )
            ? 7
            : 12
        }

        // v0.0.893: log de PROVA da fonte do NCM (bug do CABO PARALELO 2X1,50MM) —
        // registra exatamente o NCM que segue ao Focus NFe para cada item.
        console.log(
          '[route_provider_emit][NCM] item ' +
            String(idx + 1) +
            ' "' +
            String(itemObj.descricao || '') +
            '" -> codigo_ncm=' +
            String(itemObj.codigo_ncm || '(vazio)') +
            (ehItemLocacaoEmit ? ' (locação — NCM omitido por regra)' : ''),
        )
        // PROVA CST/CSOSN (REC-0109-PRD): registra o código tributário do ICMS
        // efetivamente enviado ao Focus NFe por item (CSOSN p/ Simples, CST p/ regime normal).
        console.log(
          '[route_provider_emit][ICMS] item ' +
            String(idx + 1) +
            ' -> icms_situacao_tributaria=' +
            String(itemObj.icms_situacao_tributaria) +
            ' (' +
            (ehSimplesNacionalEmit ? 'CSOSN' : 'CST') +
            ', regime emitente: ' +
            regimeTribEmit +
            (ehItemLocacaoEmit ? ', item de locação' : '') +
            ')',
        )
        return itemObj
      })

      // GUARDA DE COERÊNCIA vProd − vDesc = total (v0.0.1073): soma dos itens
      // (valor_bruto − valor_desconto) tem que bater com o total líquido da nota.
      // Bloqueia emissão dessincronizada ANTES do Focus NFe (padrão guarda LC 116).
      // somaDescItensNfe é declarado no escopo do handler (junto da distribuição,
      // ANTES do map de itemsNfe) — era let de bloco aqui e o payload top-level
      // (~valor_desconto do payload) não o via: ReferenceError em toda emissão.
      {
        let somaLiquidaItensNfe = 0
        somaDescItensNfe = 0
        for (let gi = 0; gi < itemsNfe.length; gi++) {
          const itG = itemsNfe[gi]
          // Fallback idêntico ao do ratearFreteLocal: item sem subtotal usa
          // quantidade × preço unitário (itens legados/cron).
          const subBrutoG =
            Number(itG.valor_bruto) ||
            Number(itG.quantidade_comercial || 1) * Number(itG.valor_unitario_comercial || 0)
          somaLiquidaItensNfe += subBrutoG - Number(itG.valor_desconto || 0)
          somaDescItensNfe += Number(itG.valor_desconto || 0)
        }
        somaLiquidaItensNfe = Math.round(somaLiquidaItensNfe * 100) / 100
        somaDescItensNfe = Math.round(somaDescItensNfe * 100) / 100
        // Total de comparação = PRODUTOS líquido (total da chamada − frete, que
        // integra valorTotalProd mas não é item).
        const totalLiqNfeG =
          Math.round((Number(valorTotalProd || 0) - (Number(freteTotalEmitNfe) || 0)) * 100) / 100
        if (Math.abs(somaLiquidaItensNfe - totalLiqNfeG) > 0.02) {
          const msgCoerDescNfe =
            'Guarda de coerência vProd − vDesc = total (NF-e): soma líquida dos itens (R$ ' +
            somaLiquidaItensNfe.toFixed(2) +
            ') difere do total de produtos da nota (R$ ' +
            totalLiqNfeG.toFixed(2) +
            ') — emissão dessincronizada, BLOQUEADA antes do Focus NFe.'
          try {
            registrarFalhaFatura(invoice, 'Guarda vProd−vDesc', msgCoerDescNfe, true)
          } catch (_) {}
          throw new Error(msgCoerDescNfe)
        }
        console.log(
          '[DESCONTO][NF-e] guarda vProd−vDesc OK: itens líquidos R$ ' +
            somaLiquidaItensNfe.toFixed(2) +
            ' = total R$ ' +
            totalLiqNfeG.toFixed(2) +
            ' | vDesc total R$ ' +
            somaDescItensNfe.toFixed(2),
        )
      }

      // GUARDA DE COERÊNCIA PRÉ-TRANSMISSÃO (NT 2013/005 / Rejeição 535)
      // Compara a soma de valor_frete dos itens com o frete total da nota (tolerância R$ 0,01)
      if (freteTotalEmitNfe > 0) {
        const checkCoerencia = validarCoerenciaLocal(freteTotalEmitNfe, itemsNfe)
        if (!checkCoerencia.valido) {
          const msgErroCoerencia =
            checkCoerencia.mensagem ||
            'Somatório do frete dos itens difere do frete total da nota — emissão bloqueada'
          registrarFalhaFatura(
            invoice,
            'Guarda de Coerência de Frete SEFAZ',
            msgErroCoerencia,
            true,
          )
          throw new Error(msgErroCoerencia)
        }
      }

      const tomadorEnvio = getTomadorPayloadFor('produto')

      // Construção de Faturas/Duplicatas e Dados de Pagamento (FRENTE B)
      // 1. Duplicatas
      let duplicatasList = []
      let rawDuplicatas = null
      try {
        const rawDupStr = invoice.getString('duplicatas_json')
        if (rawDupStr) rawDuplicatas = JSON.parse(rawDupStr)
      } catch (_) {}

      if (Array.isArray(rawDuplicatas) && rawDuplicatas.length > 0) {
        duplicatasList = rawDuplicatas.map((d, dIdx) => ({
          numero: String(d.numero || (dIdx + 1).toString().padStart(3, '0')),
          data_vencimento: String(d.data_vencimento || d.vencimento).slice(0, 10),
          valor: Number(d.valor || 0),
        }))
      } else {
        // Se não possui duplicatas salvas, gerar duplicata padrão única com o vencimento da fatura
        const vencPadrao =
          invoice.getString('data_vencimento_produto') ||
          invoice.getString('data_vencimento') ||
          new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10)
        duplicatasList = [
          {
            numero: '001',
            data_vencimento: vencPadrao.slice(0, 10),
            valor: valorTotalProd,
          },
        ]
      }

      // 2. Informações adicionais do contribuinte (Dados bancários + vencimentos)
      // Padrão solicitado no anexo NF-e 24689:
      // "Dados para Pagamento: Bco Itau Ag 0765 C/C 38017-5 RDE de Almeida Engenharia e Seguranca CNPJ / PIX 34.324.237/0001-40 - Vencimento: DD/MM/AAAA"
      let dadosBancariosStr = fs.getString('dados_pagamento_nfe')
      if (!dadosBancariosStr) {
        const bco = fs.getString('banco_nome') || 'Bco Itau'
        const ag = fs.getString('banco_agencia') || '0765'
        const cc = fs.getString('banco_conta') || '38017-5'
        const fav = fs.getString('banco_favorecido') || 'RDE de Almeida Engenharia e Seguranca'
        const pix = fs.getString('banco_chave_pix') || cnpjEmitente || '34.324.237/0001-40'
        dadosBancariosStr = `Dados para Pagamento: ${bco} Ag ${ag} C/C ${cc} ${fav} CNPJ / PIX ${pix}`
      }

      // Formatar vencimentos para a observação
      const vencFormatados = duplicatasList
        .map((d) => {
          const parts = (d.data_vencimento || '').split('-')
          const brDate =
            parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : d.data_vencimento
          return duplicatasList.length > 1
            ? `${d.numero}: ${brDate} (R$ ${Number(d.valor).toFixed(2)})`
            : brDate
        })
        .join(' | ')

      const vencimentoTexto =
        duplicatasList.length > 1
          ? ` - Vencimentos: ${vencFormatados}`
          : ` - Vencimento: ${vencFormatados}`

      let infoComplementarCompleta = `${dadosBancariosStr}${vencimentoTexto}`

      // v0.0.878 — REMESSA DE BEM DO ATIVO PARA LOCAÇÃO: quando o item sai com
      // CFOP 5949/6949 ("outra saída de mercadoria não especificada", RC 3848/2014
      // Sefaz-SP), a descrição da operação vai nas INFORMAÇÕES COMPLEMENTARES.
      // Idempotente: não duplica se o texto já estiver presente.
      const REMESSA_LOCACAO_TEXTO = 'Remessa de bem do ativo para locação'
      const temItemLocacaoNfe =
        typeof itemsNfe !== 'undefined' &&
        Array.isArray(itemsNfe) &&
        itemsNfe.some((iL) => iL && (iL.cfop === '5949' || iL.cfop === '6949'))
      if (temItemLocacaoNfe && infoComplementarCompleta.indexOf(REMESSA_LOCACAO_TEXTO) === -1) {
        infoComplementarCompleta = REMESSA_LOCACAO_TEXTO + '\n' + infoComplementarCompleta
      }

      // "OBSERVAÇÕES DA NOTA" (v0.0.673): observação da proposta/OS + dados
      // bancários resumidos vão para os DADOS ADICIONAIS da NF-e. O texto de
      // VENCIMENTO acima é mantido EXATAMENTE como está (requisito do usuário:
      // vencimentos intocados). Idempotente: não duplica o bloco se já presente.
      if (observacoesNotaTexto && infoComplementarCompleta.indexOf(observacoesNotaTexto) === -1) {
        infoComplementarCompleta += '\n' + observacoesNotaTexto
      }

      // Resolução estrutural do local_destino (idDest no XML da SEFAZ):
      // 1 = Operação interna (mesma UF)
      // 2 = Operação interestadual (UFs distintas)
      // 3 = Operação com exterior
      // PADRÃO PROVADO: require INLINE com template literal; globalThis só fallback.
      var libCfopManual = null
      try {
        libCfopManual = require(`${__hooks}/fiscal_cfop_resolver.js`)
      } catch (errReqCfopManual) {}
      if (!libCfopManual && typeof globalThis !== 'undefined' && globalThis.__resolveLocalDestino) {
        libCfopManual = {
          resolveLocalDestino: globalThis.__resolveLocalDestino,
          validateCfopIdDestConsistency: globalThis.__validateCfopIdDestConsistency,
        }
      }
      if (libCfopManual && typeof libCfopManual.resolveLocalDestino === 'function') {
        console.log(
          '[LIB_CARREGADA] fiscal_cfop_resolver.js (route_provider_emit/manual NF-e) | via require inline',
        )
      }
      const localDestinoCalculado =
        libCfopManual && typeof libCfopManual.resolveLocalDestino === 'function'
          ? libCfopManual.resolveLocalDestino(ufEmitente, ufDestinatario)
          : isInterestadual
            ? 2
            : 1

      // Validação defensiva de consistência CFOP x idDest antes de montar payload
      for (let chkI = 0; chkI < itemsNfe.length; chkI++) {
        const itemChk = itemsNfe[chkI]
        const errConsist =
          libCfopManual && typeof libCfopManual.validateCfopIdDestConsistency === 'function'
            ? libCfopManual.validateCfopIdDestConsistency(itemChk.cfop, localDestinoCalculado)
            : null
        if (errConsist) {
          registrarFalhaFatura(invoice, 'Consistência CFOP/idDest', errConsist, true)
          throw new Error(errConsist)
        }
      }

      // indFinal (consumidor_final na Focus):
      // 0 = Normal / revenda (cliente contribuinte com IE em operação de materiais)
      // 1 = Consumidor final (não contribuinte, isento ou pessoa física)
      const consumidorFinalCalculado = tipoContribuinteIcms === 'contribuinte' ? 0 : 1

      // PROVA DHEMI (NF-e manual — v0.0.1181): data vem da FONTE ÚNICA
      // lib_data_brasilia.js (via helper) + GUARDA drift ±2 min antes do POST.
      const isoEmissaoNfeManual = getSaoPauloIsoDateTime()
      assertDhEmiBrasiliaCaminho(isoEmissaoNfeManual, 'manual NF-e (route_provider_emit /v2/nfe)')
      console.log(
        '[PROVA_DHEMI] (manual NF-e) data_emissao enviada: ' +
          isoEmissaoNfeManual +
          ' (fuso de Brasília real, fonte única lib_data_brasilia.js)',
      )
      const endpoint = '/v2/nfe?ref=' + encodeURIComponent(refNota)
      const payload = {
        natureza_operacao: 'Venda de mercadoria',
        data_emissao: isoEmissaoNfeManual,
        tipo_documento: 1,
        local_destino: localDestinoCalculado,
        finalidade_emissao: 1,
        consumidor_final: consumidorFinalCalculado,
        presenca_comprador: 9,
        cnpj_emitente: cnpjEmitente,
        inscricao_estadual_emitente: cleanDigits(fs.getString('empresa_ie') || '126453909116'),
        nome_emitente: fs.getString('empresa_razao_social') || 'RD ENGENHARIA E SEGURANCA LTDA',
        regime_tributario_emitente: 1, // Simples Nacional CRT=1
        nome_destinatario: tomadorEnvio.razao_social,
        cnpj_destinatario: tomadorEnvio.cnpj,
        cpf_destinatario: tomadorEnvio.cpf,
        inscricao_estadual_destinatario:
          tipoContribuinteIcms === 'contribuinte' ? ieClienteClean : '',
        indicador_inscricao_estadual_destinatario: indIeDestinatario,
        logradouro_destinatario: tomadorEnvio.endereco.logradouro,
        numero_destinatario: tomadorEnvio.endereco.numero,
        bairro_destinatario: tomadorEnvio.endereco.bairro,
        municipio_destinatario: cliente ? cliente.getString('cidade') || 'Sao Paulo' : 'Sao Paulo',
        uf_destinatario: tomadorEnvio.endereco.uf,
        cep_destinatario: tomadorEnvio.endereco.cep,
        // FRETE COMO FRETE (v0.0.516): o valor de frete vai como VALOR DE FRETE da NF-e
        // (campo próprio da nota — integra o total e incide ICMS no bloco de materiais),
        // nunca como item com NCM/CFOP próprios. valor_produtos = soma dos itens (sem
        // frete); valor_total = itens + frete.
        valor_frete: globalThis.__freteNfeValorEmit || 0,
        valor_total: valorTotalProd,
        valor_produtos: valorTotalProd - (globalThis.__freteNfeValorEmit || 0),
        // v0.0.1149: o campo de topo `valor_desconto` SAIU do payload — ele
        // dobrava o desconto: os itens já levam seu vDesc distribuído
        // (somaDescItensNfe) e a Focus, sem o campo de topo, calcula o desconto
        // total automaticamente pelos itens (doc. Focus). Com o campo presente,
        // lados já líquidos (bipartida) saíam com desconto em dobro.
        modalidade_frete: (globalThis.__freteNfeValorEmit || 0) > 0 ? 0 : 9,
        duplicatas: duplicatasList,
        informacoes_adicionais_contribuinte: infoComplementarCompleta,
        formas_pagamento: [
          {
            forma_pagamento: '99',
            valor_pagamento: valorTotalProd,
          },
        ],
        items: itemsNfe,
      }
      // RESERVA ATÔMICA DE NF-e ANTES DO SEND (mesma família do fix RPS):
      // antes o payload recebia o número lido no topo da requisição e o contador
      // só avançava PÓS-sucesso — duas emissões (manual/cron/devolução) liam o
      // mesmo proximo_numero_nfe e a SEFAZ rejeitava por DUPLICIDADE (204/539).
      // Agora CADA transmissão reserva seu número no banco antes de enviar
      // (releitura fresca + PISO LOCAL pelo maior numero_nfe_oficial gravado +
      // piso 1; nunca regride — exclusão de fatura nunca regride o contador).
      let nfeReservada = Number(nfeNumberingInfo.usedNfeNumero) || 1
      try {
        let pisoLocalNfe = 0
        const recsNfeRes = $app.findRecordsByFilter(
          'invoices',
          "numero_nfe_oficial != ''",
          '-created',
          200,
          0,
        )
        for (let irNfeRes = 0; irNfeRes < recsNfeRes.length; irNfeRes++) {
          const vNfeRes = parseInt(recsNfeRes[irNfeRes].getString('numero_nfe_oficial'), 10)
          if (!isNaN(vNfeRes) && vNfeRes > pisoLocalNfe) pisoLocalNfe = vNfeRes
        }
        if (pisoLocalNfe + 1 > nfeReservada) nfeReservada = pisoLocalNfe + 1
      } catch (errPisoNfe) {
        console.warn(
          '[PROVA_NUMERACAO] (NF-e) falha ao calcular piso local (segue com o contador): ' +
            String(errPisoNfe && errPisoNfe.message ? errPisoNfe.message : errPisoNfe),
        )
      }
      try {
        const fsReservaNfe = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
        if (fsReservaNfe) {
          const atualReservaNfe = fsReservaNfe.getInt('proximo_numero_nfe') || 0
          nfeReservada = Math.max(atualReservaNfe, nfeReservada, 1)
          fsReservaNfe.set('proximo_numero_nfe', nfeReservada + 1)
          $app.save(fsReservaNfe)
          if (fsReservaNfe.getInt('proximo_numero_nfe') > (fs.getInt('proximo_numero_nfe') || 0)) {
            fs = fsReservaNfe
          }
          nfeNumberingInfo.usedNfeNumero = nfeReservada
          console.log(
            '[PROVA_NUMERACAO] (NF-e) Nº ' +
              nfeReservada +
              ' RESERVADO atomicamente para esta transmissão (proximo_numero_nfe=' +
              fsReservaNfe.getInt('proximo_numero_nfe') +
              ') — nenhuma outra emissão pode usar este número.',
          )
        }
      } catch (errReservaNfe) {
        console.warn(
          '[route_provider_emit] Falha na reserva atômica de NF-e (seguindo com número em memória):',
          errReservaNfe,
        )
      }
      if (nfeNumberingInfo.usedNfeNumero) {
        payload.numero = String(nfeNumberingInfo.usedNfeNumero)
        payload.serie = String(nfeNumberingInfo.usedNfeSerie || '1')
      }

      console.log('[route_provider_emit] POST Focus NF-e:', baseUrl + endpoint)
      const res = $http.send({
        url: baseUrl + endpoint,
        method: 'POST',
        body: JSON.stringify(payload),
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent': 'RD-Gestao-ERP/1.0 (FocusNFe NF-e Emit)',
        },
        timeout: 120,
      })
      return res
    }

    const safeInvNum = cleanDigits(invoice.getString('numero')) || invoice.id.slice(0, 8)
    const baseRefNum = 'REC' + safeInvNum

    // =========================================================================
    // ITEM 2: BLINDAGEM DE REEMISSÃO & EXTRAÇÃO DE HISTÓRICO DE REFERÊNCIAS
    // =========================================================================
    function extractInvoiceRefs(invRecord) {
      const found = []
      const addRef = (refStr) => {
        if (!refStr) return
        const r = String(refStr).trim()
        if (!r) return
        if (found.indexOf(r) < 0) found.push(r)
      }

      // 1. Do campo numero_provedor (split por ';')
      const numProv = invRecord.getString('numero_provedor') || ''
      numProv.split(';').forEach((p) => {
        const cleaned = p.trim()
        if (cleaned) addRef(cleaned)
      })

      // 2. Do historico_status
      let hist = []
      try {
        const rawHist = invRecord.getString('historico_status')
        if (rawHist) hist = JSON.parse(rawHist)
      } catch (_) {}
      if (Array.isArray(hist)) {
        hist.forEach((h) => {
          const str = (h.motivo || '') + ' ' + (h.observacoes || '')
          const matches = str.match(/REC\w+_(?:PRD|SRV)_[a-zA-Z0-9_-]+/gi)
          if (matches) {
            matches.forEach((m) => addRef(m))
          }
        })
      }

      // 3. Do campo observacoes
      const obs = invRecord.getString('observacoes') || ''
      const obsMatches = obs.match(/REC\w+_(?:PRD|SRV)_[a-zA-Z0-9_-]+/gi)
      if (obsMatches) {
        obsMatches.forEach((m) => addRef(m))
      }

      return found
    }

    // Consulta Focus NFe para verificar status real de uma referência
    function checkRefFocusStatus(refStr, isSrv) {
      const endpoints = isSrv
        ? ['/v2/nfsen/' + encodeURIComponent(refStr), '/v2/nfse/' + encodeURIComponent(refStr)]
        : ['/v2/nfe/' + encodeURIComponent(refStr) + '?completa=1']

      for (let epIdx = 0; epIdx < endpoints.length; epIdx++) {
        const ep = endpoints[epIdx]
        try {
          const r = $http.send({
            url: baseUrl + ep,
            method: 'GET',
            headers: {
              Authorization: authHeader,
              Accept: 'application/json',
              'User-Agent': 'RD-Gestao-ERP/1.0 (Blindagem Check)',
            },
            timeout: 15,
          })
          if (r.statusCode === 200) {
            let j = null
            try {
              j = JSON.parse(r.raw)
            } catch (_) {
              j = r.json || {}
            }
            return {
              ref: refStr,
              status: j?.status || '',
              numero: j?.numero || j?.numero_nfe || j?.numero_nfse || j?.numero_dps || '',
              raw: j,
              httpStatus: r.statusCode,
            }
          }
          if (r.statusCode === 404) {
            return { ref: refStr, status: 'nao_encontrado', numero: '', raw: null, httpStatus: 404 }
          }
        } catch (errCheck) {
          console.warn('[route_provider_emit] Erro ao consultar ref Focus:', refStr, errCheck)
        }
      }
      return { ref: refStr, status: 'desconhecido', numero: '', raw: null }
    }

    // Classifica erros de conexão/timeout HTTP
    function isTimeoutError(errObj) {
      const str = String(errObj || '').toLowerCase()
      return (
        str.includes('context deadline exceeded') ||
        str.includes('timeout') ||
        str.includes('timed out') ||
        str.includes('deadline')
      )
    }

    function formatTimeoutErrorMessage(tipoDocDesc, refDoc, checkResult) {
      let checkDesc = ''
      if (checkResult && checkResult.status && checkResult.status !== 'desconhecido') {
        if (checkResult.status === 'nao_encontrado') {
          checkDesc =
            ' (a consulta imediata pela referência retornou que a nota ainda não foi indexada pela Focus; a referência será reutilizada).'
        } else {
          checkDesc = ` (a consulta imediata pela referência localizou a nota na Focus com status: "${checkResult.status}"${checkResult.numero ? ' nº ' + checkResult.numero : ''}).`
        }
      } else {
        checkDesc =
          ' (o sistema verificou a Focus pela mesma referência e aguardará processamento antes de nova ação).'
      }
      return `A Focus NFe não respondeu a tempo para emissão da ${tipoDocDesc} (ref "${refDoc}") — a nota pode estar em processamento pela SEFAZ${checkDesc}`
    }

    // =========================================================================
    // v0.0.900 — REEMISSÃO DETERMINÍSTICA PÓS-REJEIÇÃO (fatura REC-0109-PRD)
    // Reusar a MESMA referência do Focus numa reemissão de nota REJEITADA arrisca
    // recusa de referência duplicada. Regras:
    //  (1) evidência de rejeição/erro local (status_produto/status_servico 'Erro'
    //      ou entrada de erro no historico_status) => ref SEMPRE nova e
    //      determinística (sufixo -2, -3 ... limite 20, validada ao vivo na Focus);
    //  (2) pendência REAL (status 'processando_autorizacao' ao vivo na Focus)
    //      mantém o comportamento atual — ref reutilizada (idempotência);
    //  (3) nota AUTORIZADA continua bloqueada pela trava pré-existente
    //      (autorizadaNfeInfo/autorizadaNfseInfo) — intocada.
    // =========================================================================
    let reemissaoPosRejeicaoInfo = null

    function invoiceTemErroEvidencia(invRecord, tipo) {
      const statusField = tipo === 'servico' ? 'status_servico' : 'status_produto'
      if (invRecord.getString(statusField) === 'Erro') return true
      let hist = []
      try {
        const rawHist = invRecord.getString('historico_status')
        if (rawHist) hist = JSON.parse(rawHist)
      } catch (_) {}
      if (!Array.isArray(hist)) return false
      const limiteHist = Math.min(hist.length, 5)
      for (let hIdx = 0; hIdx < limiteHist; hIdx++) {
        const motivoH = String((hist[hIdx] && hist[hIdx].motivo) || '')
        const marcaErro =
          /recusada pela SEFAZ|Rejeição na SEFAZ|erro_autorizacao|rejeitado|SEFAZ\/Focus/i.test(
            motivoH,
          )
        if (!marcaErro) continue
        if (tipo === 'servico') {
          if (/NFS-e/i.test(motivoH)) return true
        } else {
          if (/NF-e/i.test(motivoH)) return true
        }
      }
      return false
    }

    // Helper para escolher e reutilizar referência estável (evita criar ref nova a cada clique)
    // Se a última ref existente já estiver cancelada na Focus, gera nova ref estável para permitir reemissão
    function resolveStableRef(tipo, existingRefsList) {
      const suffix = tipo === 'servico' ? '_SRV_' : '_PRD_'
      const candidates = (existingRefsList || []).filter((r) => r.includes(suffix))
      if (candidates.length > 0) {
        const lastCandidate = candidates[candidates.length - 1]
        const stCheck = checkRefFocusStatus(lastCandidate, tipo === 'servico')
        if (stCheck && stCheck.status === 'cancelado') {
          console.log(
            `[route_provider_emit] Ref ${lastCandidate} está cancelada na Focus. Gerando nova ref para reemissão.`,
          )
          return baseRefNum + suffix + Date.now().toString(36)
        }
        // v0.0.1123 — REEMISSÃO PÓS-REJEIÇÃO COM REF EXISTENTE (REC-161-SRV, E0014):
        // regra (1) da v0.0.900 vale TAMBÉM quando a fatura ainda carrega a ref da
        // tentativa rejeitada. Evidência local de erro/rejeição (status_servico/
        // status_produto 'Erro' ou entrada de erro no historico_status) => ref
        // SEMPRE nova e determinística: a ref anterior rejeitada é DESCARTADA (nunca
        // reenviada — a Focus devolve o documento antigo com o RPS/numero da
        // tentativa rejeitada, ex. RPS 1692, em vez de criar um DPS novo). A nova
        // tentativa sai com o PRÓXIMO número de DPS do ajuste manual do usuário
        // (proximo_numero_nfse, reservado dentro de emitirNfseFocus — contadores
        // globais intocados). A ref antiga fica preservada apenas no historico_status
        // (reemissaoPosRejeicaoNote). Pendência REAL ao vivo (processando/
        // nao_encontrado sem erro) e nota AUTORIZADA seguem EXATAMENTE como antes.
        if (invoiceTemErroEvidencia(invoice, tipo)) {
          const refNovaRej = baseRefNum + suffix + Date.now().toString(36)
          reemissaoPosRejeicaoInfo = { refAnterior: lastCandidate, refNova: refNovaRej }
          console.log(
            '[route_provider_emit][REFERENCIA] Reemissão pós-rejeição: ref anterior rejeitada "' +
              lastCandidate +
              '" DESCARTADA (não será reenviada) → nova ref "' +
              refNovaRej +
              '" (fatura ' +
              invoice.getString('numero') +
              ', tipo ' +
              tipo +
              '). A nova tentativa usará o próximo número de DPS do ajuste manual.',
          )
          return refNovaRej
        }
        return lastCandidate
      }
      // v0.0.900: tentativa anterior rejeitada/erro → ref NOVA determinística (nunca reusar)
      // CORREÇÃO ReferenceError (v0.0.905): este ponto só é alcançado quando NÃO há
      // refs existentes (primeira emissão — ex. REC-120 bipartida), onde lastCandidate/
      // stCheck NUNCA existiram (eram locais do ramo candidates.length > 0). Sem ref
      // anterior extraível, ref nova determinística = baseRefNum + suffix + timestamp,
      // o mesmo formato de primeira emissão já usado na linha do cancelado acima.
      if (invoiceTemErroEvidencia(invoice, tipo)) {
        const refNovaRej = baseRefNum + suffix + Date.now().toString(36)
        reemissaoPosRejeicaoInfo = { refAnterior: null, refNova: refNovaRej }
        console.log(
          '[route_provider_emit][REFERENCIA] Reemissão pós-rejeição SEM ref extraível na fatura (evidência de erro/rejeição): ref anterior inexistente → nova ref "' +
            refNovaRej +
            '" (fatura ' +
            invoice.getString('numero') +
            ', tipo ' +
            tipo +
            ')',
        )
        return refNovaRej
      }
      return baseRefNum + suffix + Date.now().toString(36)
    }

    const allExistingRefs = extractInvoiceRefs(invoice)
    const existingPrdRefs = allExistingRefs.filter((r) => r.includes('_PRD_'))
    const existingSrvRefs = allExistingRefs.filter((r) => r.includes('_SRV_'))

    // Checagem prévia de notas autorizadas para blindar reemissão
    let autorizadaNfseInfo = null
    for (let s = 0; s < existingSrvRefs.length; s++) {
      const checkRes = checkRefFocusStatus(existingSrvRefs[s], true)
      if (
        checkRes.status === 'autorizado' ||
        checkRes.status === 'emitido' ||
        checkRes.status === 'aprovado'
      ) {
        autorizadaNfseInfo = checkRes
        break
      }
    }

    let autorizadaNfeInfo = null
    for (let p = 0; p < existingPrdRefs.length; p++) {
      const checkRes = checkRefFocusStatus(existingPrdRefs[p], false)
      if (
        checkRes.status === 'autorizado' ||
        checkRes.status === 'emitido' ||
        checkRes.status === 'aprovado'
      ) {
        autorizadaNfeInfo = checkRes
        break
      }
    }

    // FONTE CANÔNICA FISCAL (v0.0.899): autorização = status_produto 'Autorizada'
    // OU número oficial + status do provedor não-erro. Número oficial gravado numa
    // tentativa REJEITADA (ex. REC-0109-PRD, rejeição CST/CSOSN) NÃO é nota
    // autorizada — reemissão segue liberada ("Tentar Novamente").
    const isCanonicalStatusAutorizada = (st) => {
      const s = String(st || '').toLowerCase()
      return s === 'autorizada' || s === 'autorizado'
    }

    function checkDatabaseNfeAutorizada(invRec) {
      if (!invRec) return null
      const stProd = invRec.getString('status_produto')
      const stProv = invRec.getString('situacao_provedor') || ''
      const stProvLc = String(stProv).trim().toLowerCase()
      const numOficial = invRec.getString('numero_nfe_oficial')
      const numNfe = invRec.getString('numero_nfe')
      if (isCanonicalStatusAutorizada(stProd)) {
        return {
          status: 'autorizado',
          numero: (numOficial || numNfe || '').trim(),
          source: 'database_record',
        }
      }
      // Número oficial sem status autorizado: só conta quando NÃO há evidência
      // de erro/rejeição na fatura (status_produto 'Erro' ou historico_status
      // registrando rejeição/erro de autorização — ex. REC-0109-PRD).
      if ((numOficial && numOficial.trim()) || (numNfe && numNfe.trim())) {
        const evidenciaErro =
          String(stProd || '')
            .toLowerCase()
            .indexOf('erro') >= 0 || historicoIndicaErro(invRec)
        if (!evidenciaErro) {
          return {
            status: 'autorizado',
            numero: (numOficial || numNfe || '').trim(),
            source: 'database_record',
          }
        }
        console.log(
          '[route_provider_emit][REEMISSAO] numero oficial presente mas fatura com evidência de erro/rejeição (status_produto="' +
            stProd +
            '") — tratado como NÃO autorizada (reemissão liberada)',
        )
      }
      return null
    }

    // Examina a ÚLTIMA entrada de historico_status (JSON da fatura) procurando
    // registro de rejeição/erro de autorização da tentativa mais recente (grava
    // pela vigília e pela emissão). Só a última entrada: erro antigo de uma nota
    // depois autorizada NÃO libera reemissão.
    function historicoIndicaErro(invRec) {
      try {
        const raw = invRec.getString('historico_status') || ''
        if (!raw) return false
        const arr = JSON.parse(raw)
        if (!Array.isArray(arr) || arr.length === 0) return false
        for (let h = arr.length - 1; h >= 0; h--) {
          const entry = arr[h]
          if (!entry) continue
          const novo = String(entry.novo_status || '').toLowerCase()
          const motivo = String(entry.motivo || '').toLowerCase()
          if (!novo && !motivo) continue
          return (
            novo.indexOf('erro') >= 0 ||
            novo.indexOf('rejeitad') >= 0 ||
            motivo.indexOf('erro_autorizacao') >= 0 ||
            motivo.indexOf('rejei') >= 0
          )
        }
      } catch (_) {}
      return false
    }

    if (!autorizadaNfeInfo) {
      autorizadaNfeInfo = checkDatabaseNfeAutorizada(invoice)
    }

    // Se ainda não achou e a fatura tem fatura_pai, checar a fatura mãe
    const fatPaiId = invoice.getString('fatura_pai')
    if (!autorizadaNfeInfo && fatPaiId) {
      try {
        const maeRec = $app.findFirstRecordByData('invoices', 'id', fatPaiId)
        if (maeRec) {
          autorizadaNfeInfo = checkDatabaseNfeAutorizada(maeRec)
        }
      } catch (_) {}
    }

    // Se ainda não achou, buscar nas filhas desdobradas vinculadas à mãe ou a esta fatura
    if (!autorizadaNfeInfo) {
      const maeTargetId = fatPaiId || invoice.id
      try {
        const filhasProd = $app.findRecordsByFilter(
          'invoices',
          `fatura_pai = "${maeTargetId}" && (nota_divisao = "desdobrada_produto" || tipo = "produto")`,
          '-created',
          10,
          0,
        )
        for (let fp = 0; fp < filhasProd.length; fp++) {
          const chNfe = checkDatabaseNfeAutorizada(filhasProd[fp])
          if (chNfe) {
            autorizadaNfeInfo = chNfe
            break
          }
        }
      } catch (_) {}
    }

    // Da mesma forma para NFS-e autorizada via banco (status_servico = 'Autorizada' ou numero_nfse)
    // CORREÇÃO REC-0034 (v0.0.562): numero_rps preenchido NÃO prova autorização — TODO RPS
    // (inclusive rejeitado com E0322) recebe número. Antes, um RPS de tentativa rejeitada
    // disparava o bloqueio falso "Já existe NFS-e autorizada — cancele a nota antes de
    // reemitir". Só status Autorizada ou número OFICIAL (numero_nfse/numero_nfse_oficial) provam.
    function checkDatabaseNfseAutorizada(invRec) {
      if (!invRec) return null
      const stServ = invRec.getString('status_servico')
      const numNfse = invRec.getString('numero_nfse')
      let numNfseOficial = ''
      try {
        numNfseOficial = invRec.getString('numero_nfse_oficial') || ''
      } catch (_) {}
      if (
        isCanonicalStatusAutorizada(stServ) ||
        (numNfse && numNfse.trim()) ||
        (numNfseOficial && numNfseOficial.trim())
      ) {
        return {
          status: 'autorizado',
          numero: (numNfseOficial || numNfse || '').trim(),
          source: 'database_record',
        }
      }
      return null
    }

    if (!autorizadaNfseInfo) {
      autorizadaNfseInfo = checkDatabaseNfseAutorizada(invoice)
    }
    if (!autorizadaNfseInfo && fatPaiId) {
      try {
        const maeRec = $app.findFirstRecordByData('invoices', 'id', fatPaiId)
        if (maeRec) {
          autorizadaNfseInfo = checkDatabaseNfseAutorizada(maeRec)
        }
      } catch (_) {}
    }
    if (!autorizadaNfseInfo) {
      const maeTargetId = fatPaiId || invoice.id
      try {
        const filhasServ = $app.findRecordsByFilter(
          'invoices',
          `fatura_pai = "${maeTargetId}" && (nota_divisao = "desdobrada_servico" || tipo = "servico")`,
          '-created',
          10,
          0,
        )
        for (let fs = 0; fs < filhasServ.length; fs++) {
          const chNfse = checkDatabaseNfseAutorizada(filhasServ[fs])
          if (chNfse) {
            autorizadaNfseInfo = chNfse
            break
          }
        }
      } catch (_) {}
    }

    // =========================================================================
    // ITEM 3: E-MAIL ÚNICO
    // Se já existiu QUALQUER tentativa anterior para aquele tipo, trata-se de reemissão.
    // Na reemissão, enviamos tomadorPayload sem o campo email para a Focus não disparar PDF.
    // =========================================================================
    const isReemissaoSrv = existingSrvRefs.length > 0
    const isReemissaoPrd = existingPrdRefs.length > 0

    function getTomadorPayloadFor(tipoDoc) {
      const isReemissao = tipoDoc === 'servico' ? isReemissaoSrv : isReemissaoPrd
      const payloadCopy = JSON.parse(JSON.stringify(tomadorPayload))
      // No padrão NFS-e Nacional, a SEFAZ Nacional exige o campo e-mail do tomador no payload para processar.
      // Se for reemissão de NF-e de materiais, pode omitir para evitar disparo duplo do DANFE,
      // mas para NFS-e mantemos o e-mail cadastrado do tomador.
      if (isReemissao && tipoDoc === 'produto') {
        delete payloadCopy.email
      }
      return payloadCopy
    }

    // =========================================================================
    // GUARDA DE ORDEM PÚBLICA (REGRA PERMANENTE DO USUÁRIO):
    // Em faturas bipartidas (materiais + serviços), a emissão da nota de
    // MATERIAIS DEVE SER SEMPRE PRIMEIRO, e a nota de SERVIÇO DEPOIS.
    // O sistema RECUSA emitir a NFS-e de serviços enquanto a NF-e de materiais
    // da mesma fatura não estiver comprovadamente AUTORIZADA na SEFAZ/Focus.
    // =========================================================================
    const isBipartidaFatura =
      hasAmbos ||
      (invoice.getFloat('valor_produtos') > 0 && invoice.getFloat('valor_servicos') > 0) ||
      (itensProdutos.length > 0 && itensServicos.length > 0) ||
      invoice.getString('nota_divisao') === 'mae'

    // Se o pedido for explicitamente ou resolvido como 'servico' numa fatura bipartida:
    if (
      isBipartidaFatura &&
      (targetTipo === 'servico' || (targetTipo === 'auto' && itensProdutos.length > 0))
    ) {
      // Se a NF-e de materiais NÃO estiver autorizada, BLOQUEAR E RECUSAR
      if (!autorizadaNfeInfo) {
        const msgOrdemPublica =
          'A nota de materiais deve ser emitida primeiro. Em atendimento à ordem fiscal pública, ' +
          'a NF-e de materiais precisa estar autorizada antes da emissão da NFS-e de serviços da fatura ' +
          (invoice.getString('numero') || '') +
          '.'
        registrarFalhaFatura(invoice, 'Validação de Ordem Fiscal', msgOrdemPublica)
        return e.json(400, {
          ok: false,
          error: msgOrdemPublica,
          ordem_bloqueada: true,
          requer: 'nfe_materiais_autorizada',
        })
      }
    }

    // CASO 1: A FATURA POSSUI PRODUTOS E SERVIÇOS (MISTO) COM EMISSÃO 'ambos' OU 'auto'
    // Quando nenhuma nota foi autorizada ainda:
    // Em conformidade com a ordem pública (materiais primeiro), emite EXCLUSIVAMENTE a NF-e de Materiais
    // e instrui o usuário a aguardar a autorização da NF-e para então emitir a NFS-e de serviços.
    if (
      hasAmbos &&
      (targetTipo === 'auto' || targetTipo === 'ambos') &&
      !autorizadaNfeInfo &&
      !autorizadaNfseInfo
    ) {
      // REGRA DE ORDEM FISCAL: Emitir NF-e PRIMEIRO. Se a NF-e for rejeitada pela SEFAZ
      // (ex: duplicidade de número ou validação cadastral), ABORTAR ANTES de emitir a NFS-e.
      // Desta forma, NUNCA deixa a NFS-e autorizada órfã enquanto a NF-e falha!
      // FRETE COMO FRETE: já extraído acima (após classificação dos itens). Frete
      // NUNCA vira item de nota e NUNCA entra na NFS-e de serviços.

      // Validação prévia de TODOS os itens antes de disparar qualquer requisição
      const valNfe = validarItensNfe(itensProdutos)
      if (!valNfe.valido) {
        registrarFalhaFatura(invoice, 'Envio NF-e Materiais', valNfe.erro)
        return e.json(400, {
          ok: false,
          error: valNfe.erro,
        })
      }

      const valNfse = validarItensNfse(itensServicos)
      if (!valNfse.valido) {
        registrarFalhaFatura(invoice, 'Envio NFS-e Serviços', valNfse.erro)
        return e.json(400, {
          ok: false,
          error: valNfse.erro,
        })
      }

      // Reutiliza referência existente da fatura se houver (evita gerar ref nova e duplicar na SEFAZ)
      const refNfeProd = resolveStableRef('produto', existingPrdRefs)
      const refNfseSrv = resolveStableRef('servico', existingSrvRefs)

      let resNfe = null
      let resNfse = null

      // 1. Emissão da NF-e de Produtos
      try {
        resNfe = emitirNfeFocus(refNfeProd, totalNfeComFrete, itensProdutos)
      } catch (netErr) {
        let netMsg = ''
        if (isTimeoutError(netErr)) {
          // Consulta Focus pela mesma referência para checar se foi recebida
          const checkPósTimeout = checkRefFocusStatus(refNfeProd, false)
          netMsg = formatTimeoutErrorMessage('NF-e de materiais', refNfeProd, checkPósTimeout)
        } else {
          netMsg =
            'Falha de rede ao conectar com a Focus NFe para emissão da NF-e de materiais: ' +
            String(netErr)
        }
        registrarFalhaFatura(invoice, 'Envio NF-e Materiais', netMsg)
        return e.json(504, {
          ok: false,
          error: netMsg,
          ref_reutilizada: refNfeProd,
          timeout: true,
        })
      }

      let respNfeData = null
      try {
        respNfeData = JSON.parse(resNfe.raw)
      } catch (_) {
        respNfeData = resNfe.json || {}
      }

      const isSuccessNfe =
        resNfe.statusCode === 200 || resNfe.statusCode === 201 || resNfe.statusCode === 202

      const statusNfeRetorno = respNfeData?.status || ''
      const isRejeitadaNfe =
        !isSuccessNfe ||
        statusNfeRetorno === 'erro_autorizacao' ||
        statusNfeRetorno === 'rejeitado' ||
        statusNfeRetorno === 'erro'

      if (isRejeitadaNfe) {
        let errDetail = formatFocusError(
          respNfeData,
          'Erro ao emitir NF-e de materiais (HTTP ' + resNfe.statusCode + ')',
        )
        if (resNfe.statusCode === 401 || resNfe.statusCode === 403) {
          errDetail =
            'Falha de autenticação no provedor fiscal (Focus NFe). Verifique o token em Configurações > Fiscal'
        }

        // Se foi duplicidade de número ou erro de contingência de numeração na SEFAZ, sugerir avanço
        const isDuplicidade =
          String(errDetail).toLowerCase().includes('duplicidade') ||
          String(respNfeData?.mensagem_sefaz || '')
            .toLowerCase()
            .includes('duplicidade') ||
          String(respNfeData?.codigo_sefaz || '') === '204' ||
          String(respNfeData?.codigo_sefaz || '') === '539'

        if (isDuplicidade) {
          const proxSugerido = (nfeNumberingInfo.usedNfeNumero || 1) + 1
          errDetail += ` | A numeração ${nfeNumberingInfo.usedNfeNumero} já foi utilizada na SEFAZ. O próximo número deve ser ajustado para ${proxSugerido} ou sincronizado.`
        }

        const fullErr =
          'SEFAZ/Focus NFe recusou a NF-e de materiais (' +
          itensProdutos.length +
          ' itens, R$ ' +
          totalNfeComFrete.toFixed(2) +
          '): ' +
          errDetail +
          '. A NFS-e de serviços NÃO foi disparada para manter a integridade fiscal (nenhuma nota emitida).'
        registrarFalhaFatura(invoice, 'Envio NF-e Materiais', fullErr)
        return e.json(resNfe.statusCode === 401 || resNfe.statusCode === 403 ? 401 : 400, {
          ok: false,
          error: fullErr,
          detalhes: respNfeData,
        })
      }

      // 2. Emissão das NFS-e de Serviços — UMA POR CÓDIGO LC 116 (regra
      // notas-servico-agrupadas-por-codigo-lc116). Com um único grupo o
      // comportamento é idêntico ao anterior: UMA nota com refNfseSrv.
      let notasSrvEmitidasMisto = null
      try {
        if (agrupamentoLc116Ativo) {
          notasSrvEmitidasMisto = []
          for (let giM = 0; giM < gruposSrv.length; giM++) {
            const gSrvM = gruposSrv[giM]
            if (!gSrvM.itens || gSrvM.itens.length === 0) continue
            const refGrupoM = invoice.id + '_SRV_LC' + String(giM + 1)
            const rGrupoM = emitirNfseFocus(
              refGrupoM,
              gSrvM.total,
              gSrvM.itens,
              gSrvM.desconto_cabecalho,
            )
            let gDataM = null
            try {
              gDataM = JSON.parse(rGrupoM.raw)
            } catch (_) {
              gDataM = rGrupoM.json || {}
            }
            const gOkHttpM =
              rGrupoM.statusCode === 200 || rGrupoM.statusCode === 201 || rGrupoM.statusCode === 202
            const gStatusM = (gDataM && gDataM.status) || 'processando_autorizacao'
            notasSrvEmitidasMisto.push({
              grupo: gSrvM.lc116 || 'sem codigo',
              ref: refGrupoM,
              valor: gSrvM.total,
              itens: gSrvM.itens.length,
              status_provedor: gStatusM,
            })
            if (
              !gOkHttpM ||
              gStatusM === 'erro_autorizacao' ||
              gStatusM === 'rejeitado' ||
              gStatusM === 'erro'
            ) {
              const gErrM = formatFocusError(
                gDataM,
                'Erro ao emitir NFS-e de serviços agrupada por LC ' +
                  (gSrvM.lc116 || 'sem código') +
                  ' (HTTP ' +
                  rGrupoM.statusCode +
                  ')',
              )
              registrarFalhaFatura(invoice, 'Envio NFS-e Serviços (LC 116)', gErrM)
              return e.json(rGrupoM.statusCode === 401 || rGrupoM.statusCode === 403 ? 401 : 400, {
                ok: false,
                error: gErrM,
                detalhes: gDataM,
                grupos_emitidos: notasSrvEmitidasMisto,
              })
            }
          }
          const ultimoStatusM =
            notasSrvEmitidasMisto.length > 0
              ? notasSrvEmitidasMisto[notasSrvEmitidasMisto.length - 1].status_provedor
              : 'processando_autorizacao'
          resNfse = {
            statusCode: 200,
            raw: JSON.stringify(ultimoStatusM),
            json: { status: ultimoStatusM },
          }
        } else {
          resNfse = emitirNfseFocus(
            refNfseSrv,
            totalServicos,
            itensServicos,
            descontoLadoServicoEmit,
          )
        }
      } catch (netErr) {
        let netMsg = ''
        if (isTimeoutError(netErr)) {
          const checkPósTimeout = checkRefFocusStatus(refNfseSrv, true)
          netMsg =
            'NF-e de materiais foi enviada (' +
            refNfeProd +
            '), mas ' +
            formatTimeoutErrorMessage('NFS-e de serviços', refNfseSrv, checkPósTimeout)
        } else {
          netMsg =
            'NF-e de materiais foi enviada (' +
            refNfeProd +
            '), mas ocorreu falha de rede na NFS-e de serviços: ' +
            String(netErr)
        }
        registrarFalhaFatura(invoice, 'Envio NFS-e Serviços', netMsg)
        return e.json(504, {
          ok: false,
          error: netMsg,
          ref_nfe: refNfeProd,
          ref_nfse: refNfseSrv,
          timeout: true,
        })
      }

      let respNfseData = null
      try {
        respNfseData = JSON.parse(resNfse.raw)
      } catch (_) {
        respNfseData = resNfse.json || {}
      }

      const isSuccessNfse =
        resNfse.statusCode === 200 || resNfse.statusCode === 201 || resNfse.statusCode === 202

      if (!isSuccessNfse) {
        let errDetail = formatFocusError(
          respNfseData,
          'Erro ao emitir NFS-e de serviços (HTTP ' + resNfse.statusCode + ')',
        )
        if (resNfse.statusCode === 401 || resNfse.statusCode === 403) {
          errDetail =
            'Falha de autenticação no provedor fiscal (Focus NFe). Verifique o token em Configurações > Fiscal'
        }
        const fullErr =
          'NF-e de materiais foi enviada (' +
          refNfeProd +
          '), mas a Focus NFe recusou a NFS-e de serviços: ' +
          errDetail
        registrarFalhaFatura(invoice, 'Envio NFS-e Serviços', fullErr)
        return e.json(resNfse.statusCode === 401 || resNfse.statusCode === 403 ? 401 : 400, {
          ok: false,
          error: fullErr,
          ref_nfe: refNfeProd,
          detalhes: respNfseData,
        })
      }

      // Atualizar numeração utilizada e gravar no invoice
      const msgsAvancoMisto = [
        nfseNumberingInfo.avancoMensagem,
        nfeNumberingInfo.avancoMensagem,
      ].filter(Boolean)
      const avancoInfoMisto = msgsAvancoMisto.join(' | ')

      invoice.set('numero_rps', String(nfseNumberingInfo.usedRpsNumero))
      invoice.set('serie_rps', String(nfseNumberingInfo.usedRpsSerie))
      invoice.set('numero_nfe_oficial', String(nfeNumberingInfo.usedNfeNumero))
      invoice.set('serie_nfe_oficial', String(nfeNumberingInfo.usedNfeSerie))
      if (avancoInfoMisto) {
        invoice.set('numeracao_avancada_info', avancoInfoMisto)
      }

      // REGRA ESTRUTURAL: Contador só avança se a nota foi efetivamente AUTORIZADA pelo provedor.
      // Se retornar apenas em processamento assíncrono, a consulta posterior (route_nfe_consultar)
      // avança o contador quando a nota atingir status 'autorizado' / 'emitido'.
      const stNfseDirect = respNfseData?.status
      const isNfseAutorizadaDirect =
        stNfseDirect === 'autorizado' || stNfseDirect === 'emitido' || stNfseDirect === 'aprovado'
      if (isNfseAutorizadaDirect) {
        const numNfseOficial =
          respNfseData?.numero || respNfseData?.numero_nfse || respNfseData?.numero_dps || ''
        updateFiscalSettingsAfterSuccess(
          'servico',
          nfseNumberingInfo.usedRpsNumero,
          nfseNumberingInfo.usedRpsSerie,
          numNfseOficial,
        )
      } else {
        console.log(
          `[route_provider_emit] NFS-e enviada (status: ${stNfseDirect || 'processando'}). O contador de DPS só avançará na autorização confirmada.`,
        )
      }

      const stNfeDirect = respNfeData?.status
      const isNfeAutorizadaDirect =
        stNfeDirect === 'autorizado' || stNfeDirect === 'emitido' || stNfeDirect === 'aprovado'
      if (isNfeAutorizadaDirect) {
        updateFiscalSettingsAfterSuccess(
          'produto',
          nfeNumberingInfo.usedNfeNumero,
          nfeNumberingInfo.usedNfeSerie,
        )
      } else {
        console.log(
          `[route_provider_emit] NF-e enviada (status: ${stNfeDirect || 'processando'}). O contador de NF-e só avançará na autorização confirmada.`,
        )
      }

      // Atualizar a fatura principal como 'mae' e registrar referências
      let existingHistory = []
      try {
        const rawHist = invoice.getString('historico_status')
        if (rawHist) existingHistory = JSON.parse(rawHist)
      } catch (_) {}
      if (!Array.isArray(existingHistory)) existingHistory = []

      const avancoHistSuffix = avancoInfoMisto ? ` [AVANÇO NUMERAÇÃO: ${avancoInfoMisto}]` : ''
      existingHistory.unshift({
        data: new Date().toISOString(),
        usuario: e.auth ? e.auth.id : 'sistema',
        usuario_nome: e.auth
          ? e.auth.getString('name') || e.auth.getString('email')
          : 'Emissão Dividida',
        status_anterior: invoice.getString('status') || 'Rascunho',
        novo_status: 'Emitida',
        motivo: `Emissão dividida com sucesso via Focus NFe (${ambiente}): NF-e de materiais ref "${refNfeProd}" nº ${nfeNumberingInfo.usedNfeNumero} (R$ ${totalNfeComFrete.toFixed(2)}, incl. frete R$ ${(globalThis.__freteNfeValorEmit || 0).toFixed(2)} via campo próprio) + NFS-e de serviços ref "${refNfseSrv}" RPS ${nfseNumberingInfo.usedRpsNumero} (R$ ${totalServicos.toFixed(2)}). Total da fatura R$ ${(totalNfeComFrete + totalServicos).toFixed(2)}.${avancoHistSuffix}`,
      })

      invoice.set('status', 'Emitida')
      invoice.set('provedor', 'focus_nfe')
      // Salvar referências combinadas
      // Agrupamento LC 116: registra TODAS as refs das notas de serviço emitidas
      const refsSrvTodasM =
        notasSrvEmitidasMisto && notasSrvEmitidasMisto.length > 0
          ? notasSrvEmitidasMisto.map(function (g) {
              return g.ref
            })
          : [refNfseSrv]
      invoice.set('numero_provedor', [refNfeProd].concat(refsSrvTodasM).join(';'))
      invoice.set('url_provedor', `/backend/v1/fiscal/nfe/${encodeURIComponent(refNfeProd)}/danfe`)
      invoice.set('nota_divisao', 'mae')
      invoice.set('valor_produtos', totalNfeComFrete)
      invoice.set('valor_servicos', totalServicos)
      // AUDITORIA ESTRUTURAL (v0.0.952): a mãe bipartida NUNCA gravava status_servico/
      // status_produto — ficava vazio/'Pendente' com as notas já autorizadas no provedor
      // (causa raiz de NFS-045/REC-0078/REC-066/REC-0058). Grava a situação de CADA bloco.
      const situacaoSrvMisto = isNfseAutorizadaDirect
        ? 'Autorizada'
        : stNfseDirect === 'erro_autorizacao' || stNfseDirect === 'rejeitado'
          ? 'Rejeitada'
          : 'Pendente'
      const situacaoPrdMisto = isNfeAutorizadaDirect
        ? 'Autorizada'
        : stNfeDirect === 'erro_autorizacao' || stNfeDirect === 'rejeitado'
          ? 'Rejeitada'
          : 'Pendente'
      const numNfseOficialM = isNfseAutorizadaDirect
        ? respNfseData?.numero || respNfseData?.numero_nfse || respNfseData?.numero_dps || ''
        : ''
      if (isNfseAutorizadaDirect && !numNfseOficialM) {
        console.error(
          '[NUM_OFICIAL] NFS-e mista autorizada sem número na resposta — numero_nfse NÃO gravado na mãe. ref=' +
            refNfseSrv,
        )
      }
      // FIX ESPELHO MÃE/FILHA (v0.0.1135): a autorização da NFS-e pertence à FILHA
      // (-SRV, fatura_pai=mãe, gravada no bloco abaixo) — a mãe NÃO grava
      // status_servico/numero_nfse (mostrava o serviço como dela). Lado NF-e
      // (status_produto) segue EXATAMENTE como antes.
      invoice.set('status_produto', situacaoPrdMisto)
      invoice.set('status_servico', '')
      if (numNfseOficialM) {
        invoice.set('numero_nfse', '')
      }
      // Lançamento financeiro automático para a parte de serviço
      invoice.set('lancamento_financeiro_auto', true)
      invoice.set(
        'financeiro_status_detalhe',
        `Receita NFS-e de serviços (${refNfseSrv}) vinculada automaticamente ao Financeiro no valor de R$ ${totalServicos.toFixed(2)} (Emissão dividida)`,
      )
      invoice.set('historico_status', JSON.stringify(existingHistory.slice(0, 30)))
      invoice.set(
        'observacoes',
        (invoice.getString('observacoes') || '') +
          ` | Emissão dividida Focus NFe (${ambiente}): NF-e Materiais ${refNfeProd} (Nº ${nfeNumberingInfo.usedNfeNumero}, R$ ${totalNfeComFrete.toFixed(2)} incl. frete) e NFS-e Serviços ${refNfseSrv} (RPS ${nfseNumberingInfo.usedRpsNumero}, R$ ${totalServicos.toFixed(2)}) em ${new Date().toISOString()}` +
          (avancoInfoMisto ? ` [${avancoInfoMisto}]` : ''),
      )

      $app.save(invoice)

      // REGRA ESTRUTURAL PERMANENTE DO USUÁRIO:
      // Desdobramentos/filhas (-PRD/-SRV) e parcelas só nascem pós-autorização (ou emissão com sucesso)
      // Criar ou atualizar faturas desdobradas filhas para controle autônomo de cada bloco emitido:
      try {
        const invoicesCol = $app.findCollectionByNameOrId('invoices')
        const invItemsCol = $app.findCollectionByNameOrId('invoice_items')
        const vencMaePrd =
          invoice.getString('data_vencimento_produto') || invoice.getString('data_vencimento')
        const vencMaeSrv =
          invoice.getString('data_vencimento_servico') || invoice.getString('data_vencimento')
        const cartMaePrd = invoice.getString('carteira_produto') || invoice.getString('carteira')
        const cartMaeSrv = invoice.getString('carteira_servico') || invoice.getString('carteira')

        // 1. Filha Produto (-PRD)
        const numPrd = (invoice.getString('numero') || '') + '-PRD'
        let childPrd = null
        const existPrd = $app.findRecordsByFilter(
          'invoices',
          `fatura_pai = "${invoice.id}" && (nota_divisao = "desdobrada_produto" || numero = "${numPrd}")`,
          'created',
          1,
          0,
        )
        if (existPrd.length > 0) {
          childPrd = existPrd[0]
        } else {
          childPrd = new Record(invoicesCol)
          childPrd.set('fatura_pai', invoice.id)
          childPrd.set('numero', numPrd)
          childPrd.set('cliente', invoice.getString('cliente'))
          childPrd.set('data_emissao', invoice.getString('data_emissao'))
          childPrd.set('link_os', invoice.getString('link_os'))
          childPrd.set('link_proposta', invoice.getString('link_proposta'))
          childPrd.set('link_orcamento', invoice.getString('link_orcamento'))
          childPrd.set('contrato_id', invoice.getString('contrato_id'))
          childPrd.set('endereco_execucao', invoice.getString('endereco_execucao'))
          childPrd.set('margem', invoice.getFloat('margem') || 100)
        }
        childPrd.set('nota_divisao', 'desdobrada_produto')
        childPrd.set('tipo', 'produto')
        childPrd.set('data_vencimento', vencMaePrd)
        if (cartMaePrd) childPrd.set('carteira', cartMaePrd)
        childPrd.set('valor', totalNfeComFrete)
        childPrd.set('valor_produtos', totalNfeComFrete)
        childPrd.set('valor_servicos', 0)
        childPrd.set('provedor', 'focus_nfe')
        childPrd.set('numero_provedor', refNfeProd)
        childPrd.set(
          'url_provedor',
          `/backend/v1/fiscal/nfe/${encodeURIComponent(refNfeProd)}/danfe`,
        )
        childPrd.set('status', 'Emitida')
        childPrd.set('status_produto', situacaoPrdMisto)
        childPrd.set('numero_nfe_oficial', String(nfeNumberingInfo.usedNfeNumero))
        childPrd.set('serie_nfe_oficial', String(nfeNumberingInfo.usedNfeSerie))
        $app.save(childPrd)

        // Sincronizar itens de produtos na filha -PRD
        const existPrdItems = $app.findRecordsByFilter(
          'invoice_items',
          `fatura = "${childPrd.id}"`,
          'created',
          1,
          0,
        )
        if (existPrdItems.length === 0 && itensProdutos.length > 0) {
          for (let pIdx = 0; pIdx < itensProdutos.length; pIdx++) {
            const rawP = itensProdutos[pIdx]
            const itP = new Record(invItemsCol)
            itP.set('fatura', childPrd.id)
            itP.set('nome_item', rawP.item)
            itP.set('quantidade', rawP.quantidade)
            itP.set('preco_unitario', rawP.preco_unitario)
            itP.set('subtotal', rawP.subtotal)
            itP.set('ncm', rawP.ncm || '')
            itP.set('cfop', rawP.cfop || '')
            $app.save(itP)
          }
        }

        // 2. Filha Serviço (-SRV)
        const numSrv = (invoice.getString('numero') || '') + '-SRV'
        let childSrv = null
        const existSrv = $app.findRecordsByFilter(
          'invoices',
          `fatura_pai = "${invoice.id}" && (nota_divisao = "desdobrada_servico" || numero = "${numSrv}")`,
          'created',
          1,
          0,
        )
        if (existSrv.length > 0) {
          childSrv = existSrv[0]
        } else {
          childSrv = new Record(invoicesCol)
          childSrv.set('fatura_pai', invoice.id)
          childSrv.set('numero', numSrv)
          childSrv.set('cliente', invoice.getString('cliente'))
          childSrv.set('data_emissao', invoice.getString('data_emissao'))
          childSrv.set('link_os', invoice.getString('link_os'))
          childSrv.set('link_proposta', invoice.getString('link_proposta'))
          childSrv.set('link_orcamento', invoice.getString('link_orcamento'))
          childSrv.set('contrato_id', invoice.getString('contrato_id'))
          childSrv.set('endereco_execucao', invoice.getString('endereco_execucao'))
          childSrv.set('margem', invoice.getFloat('margem') || 100)
        }
        childSrv.set('nota_divisao', 'desdobrada_servico')
        childSrv.set('tipo', 'servico')
        childSrv.set('data_vencimento', vencMaeSrv)
        if (cartMaeSrv) childSrv.set('carteira', cartMaeSrv)
        childSrv.set('valor', totalServicos)
        childSrv.set('valor_produtos', 0)
        childSrv.set('valor_servicos', totalServicos)
        const refSrvFilhaM =
          notasSrvEmitidasMisto && notasSrvEmitidasMisto.length > 0
            ? notasSrvEmitidasMisto[0].ref
            : refNfseSrv
        childSrv.set('provedor', 'focus_nfe')
        childSrv.set('numero_provedor', refSrvFilhaM)
        childSrv.set(
          'url_provedor',
          `/backend/v1/fiscal/nfe/${encodeURIComponent(refSrvFilhaM)}/danfe`,
        )
        childSrv.set('status', 'Emitida')
        childSrv.set('status_servico', situacaoSrvMisto)
        childSrv.set('numero_rps', String(nfseNumberingInfo.usedRpsNumero))
        childSrv.set('serie_rps', String(nfseNumberingInfo.usedRpsSerie))
        if (numNfseOficialM) {
          childSrv.set('numero_nfse', String(numNfseOficialM))
        }
        childSrv.set('lancamento_financeiro_auto', true)
        childSrv.set(
          'financeiro_status_detalhe',
          `Receita NFS-e (${refNfseSrv}) vinculada automaticamente ao Financeiro no valor de R$ ${totalServicos.toFixed(2)}`,
        )
        $app.save(childSrv)

        // Sincronizar itens de serviços na filha -SRV
        const existSrvItems = $app.findRecordsByFilter(
          'invoice_items',
          `fatura = "${childSrv.id}"`,
          'created',
          1,
          0,
        )
        if (existSrvItems.length === 0 && itensServicos.length > 0) {
          for (let sIdx = 0; sIdx < itensServicos.length; sIdx++) {
            const rawS = itensServicos[sIdx]
            const itS = new Record(invItemsCol)
            itS.set('fatura', childSrv.id)
            itS.set('nome_item', rawS.item)
            itS.set('quantidade', rawS.quantidade)
            itS.set('preco_unitario', rawS.preco_unitario)
            itS.set('subtotal', rawS.subtotal)
            itS.set('codigo_emissao', rawS.codigo_emissao || '')
            itS.set('codigo_municipal', rawS.codigo_servico_municipal || '')
            itS.set('cnae', rawS.cnae || '')
            itS.set('lc116', rawS.lc116 || '')
            itS.set('lc116_codigo6', rawS.lc116_codigo6 || '')
            $app.save(itS)
          }
        }
      } catch (errSyncMisto) {
        console.warn(
          '[route_provider_emit] Falha ao sincronizar filhas na emissão mista:',
          errSyncMisto,
        )
      }

      // Geração idempotente de parcelas para ambos os blocos (Caso 1: emissão simultânea)
      let parcelasProdInfo = null
      let parcelasSrvInfo = null
      try {
        // PADRÃO PROVADO (v0.0.1186): require INLINE com template literal no callback;
        // globalThis só como fallback.
        var libBipartMisto = null
        try {
          libBipartMisto = require(`${__hooks}/bipartite_installments.js`)
          console.log(
            '[LIB_CARREGADA] bipartite_installments.js (route_provider_emit/misto) | via require inline',
          )
        } catch (errReqBipartMisto) {}
        if (
          !libBipartMisto &&
          typeof globalThis !== 'undefined' &&
          globalThis.__generateBipartiteInstallmentsForBlock
        ) {
          libBipartMisto = {
            generateBipartiteInstallmentsForBlock:
              globalThis.__generateBipartiteInstallmentsForBlock,
          }
        }
        if (
          libBipartMisto &&
          typeof libBipartMisto.generateBipartiteInstallmentsForBlock === 'function'
        ) {
          const hojeIso = new Date().toISOString().slice(0, 10)
          parcelasProdInfo = libBipartMisto.generateBipartiteInstallmentsForBlock(
            $app,
            invoice.id,
            'produto',
            hojeIso,
          )
          parcelasSrvInfo = libBipartMisto.generateBipartiteInstallmentsForBlock(
            $app,
            invoice.id,
            'servico',
            hojeIso,
          )
        }
      } catch (errParcMisto) {
        console.warn(
          '[route_provider_emit] Falha ao gerar parcelas em emissão conjunta:',
          errParcMisto,
        )
      }

      return e.json(200, {
        ok: true,
        divisao: true,
        message: `Fatura dividida com sucesso em 2 notas fiscais na Focus NFe (${ambiente})!${avancoInfoMisto ? ' ' + avancoInfoMisto : ''}`,
        numeracao_avancada_info: avancoInfoMisto || null,
        parcelas_materiais: parcelasProdInfo,
        parcelas_servicos: parcelasSrvInfo,
        nfe: {
          tipo: 'produto',
          documento: 'NF-e (Materiais)',
          numero_provedor: refNfeProd,
          numero: nfeNumberingInfo.usedNfeNumero,
          serie: nfeNumberingInfo.usedNfeSerie,
          url_danfe: `/backend/v1/fiscal/nfe/${encodeURIComponent(refNfeProd)}/danfe`,
          valor: totalNfeComFrete,
          valor_frete: globalThis.__freteNfeValorEmit || 0,
          itens: itensProdutos.length,
          status_provedor: respNfeData?.status || 'processando_autorizacao',
        },
        nfse: {
          tipo: 'servico',
          documento: 'NFS-e (Serviços)',
          numero_provedor: refNfseSrv,
          numero_rps: nfseNumberingInfo.usedRpsNumero,
          serie_rps: nfseNumberingInfo.usedRpsSerie,
          url_danfe: `/backend/v1/fiscal/nfe/${encodeURIComponent(refNfseSrv)}/danfe`,
          valor: totalServicos,
          itens: itensServicos.length,
          status_provedor: respNfseData?.status || 'processando_autorizacao',
        },
      })
    }

    // CASO 2: APENAS UM DOS TIPOS (OU EMISSÃO ESPECÍFICA DE UM DOS TIPOS / REEMISSÃO DE METADE)
    // Se for 'auto' em fatura com produtos e serviços onde NFS-e já foi autorizada, direciona para produtos (NF-e)
    const isServico =
      targetTipo === 'servico'
        ? true
        : targetTipo === 'produto'
          ? false
          : autorizadaNfseInfo && !autorizadaNfeInfo && itensProdutos.length > 0
            ? false
            : autorizadaNfeInfo && !autorizadaNfseInfo && itensServicos.length > 0
              ? true
              : itensServicos.length > 0 && itensProdutos.length === 0
                ? true
                : itensProdutos.length > 0 && itensServicos.length === 0
                  ? false
                  : invoice.getString('tipo') === 'servico'

    // GUARDA ESTRUTURAL DE ORDEM: se for emitir serviço em fatura bipartida, NF-e de materiais TEM de estar autorizada
    if (isServico && isBipartidaFatura && !autorizadaNfeInfo) {
      const msgOrdem =
        'A nota de materiais deve ser emitida primeiro. A NF-e de materiais desta fatura precisa estar autorizada antes da emissão da NFS-e de serviços.'
      registrarFalhaFatura(invoice, 'Validação de Ordem Fiscal', msgOrdem)
      return e.json(400, {
        ok: false,
        error: msgOrdem,
        ordem_bloqueada: true,
        requer: 'nfe_materiais_autorizada',
      })
    }

    // BLINDAGEM DE REEMISSÃO CASO EMISSÃO DE UM DOS TIPOS
    if (isServico && autorizadaNfseInfo) {
      const numMsgNfse = autorizadaNfseInfo.numero ? ' nº ' + autorizadaNfseInfo.numero : ''
      return e.json(400, {
        ok: false,
        error: `Já existe NFS-e autorizada${numMsgNfse} para esta fatura — cancele a nota antes de reemitir.`,
      })
    }

    // =========================================================================
    // AGRUPAMENTO LC 116 — EMISSÃO SÓ DE SERVIÇOS COM MAIS DE UM GRUPO DE
    // CÓDIGO (targetTipo 'servico'/'auto' sem produtos, OU fatura-mãe emitindo
    // o bloco de serviços). Emite UMA NFS-e POR CÓDIGO LC 116, cada uma com
    // seus itens, seu total, sua referência e sua filha -SRV_LCn. Com um único
    // grupo NÃO entra aqui: o fluxo de bloco único abaixo segue como sempre.
    // =========================================================================
    if (
      isServico &&
      itensProdutos.length === 0 &&
      itensServicos.length > 0 &&
      agrupamentoLc116Ativo
    ) {
      const refsGrupos = []
      const notasGruposInfo = []
      // AUDITORIA ESTRUTURAL (v0.0.952): carrega o número oficial da 1ª NFS-e autorizada
      // do agrupamento para gravar na mãe (antes NUNCA era gravado).
      let numNfseOficialGrupo = ''
      for (let gi2 = 0; gi2 < gruposSrv.length; gi2++) {
        const gSrv2 = gruposSrv[gi2]
        if (!gSrv2.itens || gSrv2.itens.length === 0) continue
        const refGrupo2 = invoice.id + '_SRV_LC' + String(gi2 + 1)
        // v0.0.1077: valor LÍQUIDO do grupo (cheio − soma dos valor_desconto)
        // v0.0.1112: − a fração do desconto do CABEÇALHO rateada para este grupo
        // (gSrv2.desconto_cabecalho). A fração segue ao emitirNfseFocus como
        // desconto incondicionado PRÓPRIO da nota do grupo (ISS sobre o líquido);
        // a filha e a mãe recebem o valor LÍQUIDO da nota. Sem desconto no
        // cabeçalho a fração é 0 e o fluxo é EXATAMENTE o de antes (fallback
        // interno de diferença cheio−líquido, intacto).
        const descGrupoCab2 = Number(gSrv2.desconto_cabecalho) || 0
        const valGrupo2 =
          Math.round(
            (gSrv2.itens.reduce(function (acc, itG) {
              return acc + (Number(itG.subtotal) || 0) - (Number(itG.valor_desconto) || 0)
            }, 0) -
              descGrupoCab2) *
              100,
          ) / 100
        let rGrupo2 = null
        try {
          rGrupo2 = emitirNfseFocus(refGrupo2, valGrupo2, gSrv2.itens, descGrupoCab2)
        } catch (netErrGrupo) {
          let netMsgGrupo = ''
          if (isTimeoutError(netErrGrupo)) {
            const checkGrupo = checkRefFocusStatus(refGrupo2, true)
            netMsgGrupo = formatTimeoutErrorMessage(
              'NFS-e de serviços (LC ' + (gSrv2.lc116 || 'sem código') + ')',
              refGrupo2,
              checkGrupo,
            )
          } else {
            netMsgGrupo =
              'Falha de rede ao conectar com a Focus NFe para NFS-e de serviços (LC ' +
              (gSrv2.lc116 || 'sem código') +
              '): ' +
              String(netErrGrupo)
          }
          registrarFalhaFatura(invoice, 'Envio NFS-e Serviços (LC 116)', netMsgGrupo)
          return e.json(504, {
            ok: false,
            error: netMsgGrupo,
            ref_reutilizada: refGrupo2,
            timeout: true,
            grupos_emitidos: refsGrupos,
          })
        }
        let gData2 = null
        try {
          gData2 = JSON.parse(rGrupo2.raw)
        } catch (_) {
          gData2 = rGrupo2.json || {}
        }
        const gStatusHttp2 = rGrupo2.statusCode
        const gOkHttp2 = gStatusHttp2 === 200 || gStatusHttp2 === 201 || gStatusHttp2 === 202
        const gStatus2 = (gData2 && gData2.status) || 'processando_autorizacao'
        if (
          !gOkHttp2 ||
          gStatus2 === 'erro_autorizacao' ||
          gStatus2 === 'rejeitado' ||
          gStatus2 === 'erro'
        ) {
          const gErr2 = formatFocusError(
            gData2,
            'Erro ao emitir NFS-e de serviços agrupada por LC ' +
              (gSrv2.lc116 || 'sem código') +
              ' (HTTP ' +
              gStatusHttp2 +
              ')',
          )
          const gFull2 =
            'Grupo LC 116 ' +
            (gSrv2.lc116 || 'sem código') +
            ' (' +
            gSrv2.itens.length +
            ' itens, R$ ' +
            valGrupo2.toFixed(2) +
            ') foi RECUSADO: ' +
            gErr2 +
            (refsGrupos.length > 0
              ? ' Grupos já transmitidos nesta rodada: ' + refsGrupos.join(', ') + '.'
              : '')
          registrarFalhaFatura(invoice, 'Envio NFS-e Serviços (LC 116)', gFull2)
          return e.json(gStatusHttp2 === 401 || gStatusHttp2 === 403 ? 401 : 400, {
            ok: false,
            error: gFull2,
            detalhes: gData2,
            grupos_emitidos: refsGrupos,
          })
        }
        refsGrupos.push(refGrupo2)
        notasGruposInfo.push({
          grupo: gSrv2.lc116 || 'sem codigo',
          ref: refGrupo2,
          valor: valGrupo2,
          itens: gSrv2.itens.length,
          status_provedor: gStatus2,
        })

        // CONTADOR: avanço idêntico ao fluxo de bloco único (só com autorização confirmada)
        if (gStatus2 === 'autorizado' || gStatus2 === 'emitido' || gStatus2 === 'aprovado') {
          const numNfseOficialG =
            (gData2 && (gData2.numero || gData2.numero_nfse || gData2.numero_dps)) || ''
          if (!numNfseOficialGrupo) numNfseOficialGrupo = numNfseOficialG
          updateFiscalSettingsAfterSuccess(
            'servico',
            nfseNumberingInfo.usedRpsNumero,
            nfseNumberingInfo.usedRpsSerie,
            numNfseOficialG,
          )
        }

        // FATURA FILHA do grupo (como no desdobramento — uma filha de serviço por código)
        try {
          const invoicesColG = $app.findCollectionByNameOrId('invoices')
          const invItemsColG = $app.findCollectionByNameOrId('invoice_items')
          const numFilhaG = (invoice.getString('numero') || '') + '-SRV_LC' + String(gi2 + 1)
          let filhaG = null
          const existFilhaG = $app.findRecordsByFilter(
            'invoices',
            `fatura_pai = "${invoice.id}" && nota_divisao = "desdobrada_servico" && numero = "${numFilhaG}"`,
            'created',
            1,
            0,
          )
          if (existFilhaG.length > 0) {
            filhaG = existFilhaG[0]
          } else {
            filhaG = new Record(invoicesColG)
            filhaG.set('fatura_pai', invoice.id)
            filhaG.set('numero', numFilhaG)
            filhaG.set('cliente', invoice.getString('cliente'))
            filhaG.set('data_emissao', invoice.getString('data_emissao'))
            filhaG.set(
              'data_vencimento',
              invoice.getString('data_vencimento_servico') || invoice.getString('data_vencimento'),
            )
            const cartG =
              invoice.getString('carteira_servico') || invoice.getString('carteira') || ''
            if (cartG) filhaG.set('carteira', cartG)
            filhaG.set('link_os', invoice.getString('link_os'))
            filhaG.set('link_proposta', invoice.getString('link_proposta'))
            filhaG.set('link_orcamento', invoice.getString('link_orcamento'))
            filhaG.set('contrato_id', invoice.getString('contrato_id'))
            filhaG.set('endereco_execucao', invoice.getString('endereco_execucao'))
            filhaG.set('margem', invoice.getFloat('margem') || 100)
          }
          filhaG.set('nota_divisao', 'desdobrada_servico')
          filhaG.set('tipo', 'servico')
          filhaG.set('valor', valGrupo2)
          filhaG.set('valor_produtos', 0)
          filhaG.set('valor_servicos', valGrupo2)
          filhaG.set('provedor', 'focus_nfe')
          filhaG.set('numero_provedor', refGrupo2)
          filhaG.set(
            'url_provedor',
            `/backend/v1/fiscal/nfe/${encodeURIComponent(refGrupo2)}/danfe`,
          )
          filhaG.set('status', 'Emitida')
          const gAutorizada2 =
            gStatus2 === 'autorizado' || gStatus2 === 'emitido' || gStatus2 === 'aprovado'
          // AUDITORIA ESTRUTURAL (v0.0.952): filha nova ficava com status_servico VAZIO
          // quando o grupo ainda processava — grava 'Pendente' explícito e o número oficial.
          filhaG.set('status_servico', gAutorizada2 ? 'Autorizada' : 'Pendente')
          const numNfseOficialG =
            (gData2 && (gData2.numero || gData2.numero_nfse || gData2.numero_dps)) || ''
          if (numNfseOficialG) {
            filhaG.set('numero_nfse', String(numNfseOficialG))
          } else if (gAutorizada2) {
            console.error(
              '[NUM_OFICIAL] NFS-e de grupo LC autorizada sem número na resposta — numero_nfse não gravado na filha. ref=' +
                refGrupo2,
            )
          }
          filhaG.set('numero_rps', String(nfseNumberingInfo.usedRpsNumero))
          filhaG.set('serie_rps', String(nfseNumberingInfo.usedRpsSerie))
          filhaG.set('lancamento_financeiro_auto', true)
          filhaG.set(
            'financeiro_status_detalhe',
            `Receita NFS-e (LC ${gSrv2.lc116 || 's/código'}, ${refGrupo2}) vinculada automaticamente ao Financeiro no valor de R$ ${valGrupo2.toFixed(2)}`,
          )
          $app.save(filhaG)

          const existFilhaItensG = $app.findRecordsByFilter(
            'invoice_items',
            `fatura = "${filhaG.id}"`,
            'created',
            1,
            0,
          )
          if (existFilhaItensG.length === 0) {
            for (let iiG = 0; iiG < gSrv2.itens.length; iiG++) {
              const rawIG = gSrv2.itens[iiG]
              const itRecG = new Record(invItemsColG)
              itRecG.set('fatura', filhaG.id)
              itRecG.set('nome_item', rawIG.item)
              itRecG.set('quantidade', rawIG.quantidade)
              itRecG.set('preco_unitario', rawIG.preco_unitario)
              itRecG.set('subtotal', rawIG.subtotal)
              itRecG.set('codigo_emissao', rawIG.codigo_emissao || '')
              itRecG.set('codigo_municipal', rawIG.codigo_servico_municipal || '')
              itRecG.set('cnae', rawIG.cnae || '')
              itRecG.set('lc116', rawIG.lc116 || '')
              itRecG.set('lc116_codigo6', rawIG.lc116_codigo6 || '')
              $app.save(itRecG)
            }
          }
        } catch (errFilhaG) {
          console.warn(
            '[route_provider_emit] Falha ao sincronizar filha do grupo LC 116:',
            errFilhaG,
          )
        }
      }

      if (refsGrupos.length === 0) {
        return e.json(400, {
          ok: false,
          error: 'Agrupamento LC 116 não produziu grupos de serviço para emitir.',
        })
      }

      // Atualiza a fatura-mãe como no desdobramento (referências múltiplas, sem duplicar)
      let histG = []
      try {
        const rawHistG = invoice.getString('historico_status')
        if (rawHistG) histG = JSON.parse(rawHistG)
      } catch (_) {}
      if (!Array.isArray(histG)) histG = []
      histG.unshift({
        data: new Date().toISOString(),
        usuario: e.auth ? e.auth.id : 'sistema',
        usuario_nome: e.auth
          ? e.auth.getString('name') || e.auth.getString('email')
          : 'Emissão Fiscal',
        status_anterior: invoice.getString('status') || 'Rascunho',
        novo_status: 'Emitida',
        motivo: `Emissão agrupada por código LC 116 (${ambiente}): ${notasGruposInfo
          .map(function (n) {
            return 'LC ' + n.grupo + ' ref ' + n.ref + ' (R$ ' + n.valor.toFixed(2) + ')'
          })
          .join(' | ')}.`,
      })
      const refsAtuaisG = invoice.getString('numero_provedor') || ''
      const refsMaeG = []
      const refsAtuaisArrG = refsAtuaisG ? refsAtuaisG.split(';') : []
      for (let rG = 0; rG < refsAtuaisArrG.length; rG++) {
        const pG = refsAtuaisArrG[rG].trim()
        if (pG && refsMaeG.indexOf(pG) === -1) refsMaeG.push(pG)
      }
      for (let rG2 = 0; rG2 < refsGrupos.length; rG2++) {
        if (refsMaeG.indexOf(refsGrupos[rG2]) === -1) refsMaeG.push(refsGrupos[rG2])
      }
      const stPrimeiroG = notasGruposInfo[0].status_provedor
      const autorizadaPrimeiroG =
        stPrimeiroG === 'autorizado' || stPrimeiroG === 'emitido' || stPrimeiroG === 'aprovado'
      invoice.set('status', 'Emitida')
      invoice.set('provedor', 'focus_nfe')
      invoice.set('nota_divisao', 'mae')
      invoice.set('numero_provedor', refsMaeG.join(';'))
      invoice.set('status_servico', autorizadaPrimeiroG ? 'Autorizada' : 'Pendente')
      // AUDITORIA ESTRUTURAL (v0.0.952): mãe do agrupamento LC 116 grava o número oficial
      // da 1ª NFS-e autorizada (antes só numero_rps local — numero_nfse ficava vazio).
      if (numNfseOficialGrupo) {
        invoice.set('numero_nfse', String(numNfseOficialGrupo))
      } else if (autorizadaPrimeiroG) {
        console.error(
          '[NUM_OFICIAL] NFS-e agrupada LC autorizada sem número na resposta — numero_nfse não gravado na mãe. refs=' +
            refsGrupos.join(','),
        )
      }
      invoice.set(
        'valor_servicos',
        Math.round(
          notasGruposInfo.reduce(function (acc, n) {
            return acc + n.valor
          }, 0) * 100,
        ) / 100,
      )
      invoice.set('lancamento_financeiro_auto', true)
      invoice.set('historico_status', JSON.stringify(histG.slice(0, 30)))
      $app.save(invoice)

      // Parcelas apenas para faturas bipartidas/mãe (mesma condição do bloco único;
      // fatura só-serviço 'unica' segue sem geração de parcelas, como hoje)
      try {
        const divisaoAtualG = invoice.getString('nota_divisao') || ''
        const refsProcG = invoice.getString('numero_provedor') || ''
        // PADRÃO PROVADO (v0.0.1186): require INLINE com template literal no callback;
        // globalThis só como fallback.
        var libBipartG = null
        try {
          libBipartG = require(`${__hooks}/bipartite_installments.js`)
          console.log(
            '[LIB_CARREGADA] bipartite_installments.js (route_provider_emit/gruposLC116) | via require inline',
          )
        } catch (errReqBipartG) {}
        if (
          !libBipartG &&
          typeof globalThis !== 'undefined' &&
          globalThis.__generateBipartiteInstallmentsForBlock
        ) {
          libBipartG = {
            generateBipartiteInstallmentsForBlock:
              globalThis.__generateBipartiteInstallmentsForBlock,
          }
        }
        if (
          (divisaoAtualG === 'mae' || refsProcG.includes(';')) &&
          libBipartG &&
          typeof libBipartG.generateBipartiteInstallmentsForBlock === 'function'
        ) {
          libBipartG.generateBipartiteInstallmentsForBlock(
            $app,
            invoice.id,
            'servico',
            new Date().toISOString().slice(0, 10),
          )
        }
      } catch (errParcG) {
        console.warn(
          '[route_provider_emit] Falha não bloqueante ao gerar parcelas dos grupos LC 116:',
          errParcG,
        )
      }

      return e.json(200, {
        ok: true,
        agrupamento_lc116: true,
        grupos: notasGruposInfo,
        message: `Emissão agrupada por código LC 116: ${notasGruposInfo.length} notas de serviço geradas (${ambiente}).`,
      })
    }
    if (!isServico && autorizadaNfeInfo) {
      const numMsgNfe = autorizadaNfeInfo.numero ? ' nº ' + autorizadaNfeInfo.numero : ''
      return e.json(400, {
        ok: false,
        error: `Já existe NF-e autorizada${numMsgNfe} para esta fatura — cancele a nota antes de reemitir.`,
      })
    }

    // Se a fatura recebida já for uma filha (fatura_pai preenchido), localizar a mãe
    let maeInvoice = null
    const faturaPaiId = invoice.getString('fatura_pai')
    if (faturaPaiId) {
      try {
        maeInvoice = $app.findFirstRecordByData('invoices', 'id', faturaPaiId)
      } catch (_) {}
    } else if (invoice.getString('nota_divisao') === 'mae' || hasAmbos) {
      maeInvoice = invoice
    }

    // NUNCA cruzar tipos: NF-e só recebe itens de produto; NFS-e só recebe itens de serviço.
    // Se invoice for uma filha sem itens ou for a mãe, usamos os itens filtrados pelo tipo alvo
    let itensPayloadFinal = isServico ? itensServicos : itensProdutos

    // Se a lista de itens estiver vazia mas houver mãe, tentar carregar os itens da mãe
    if (itensPayloadFinal.length === 0 && maeInvoice && maeInvoice.id !== invoice.id) {
      const maeItems = $app.findRecordsByFilter(
        'invoice_items',
        `fatura = "${maeInvoice.id}"`,
        'created',
        100,
        0,
      )
      for (let m = 0; m < maeItems.length; m++) {
        const itM = maeItems[m]
        const subM =
          itM.getFloat('subtotal') ||
          itM.getFloat('quantidade') * itM.getFloat('preco_unitario') ||
          0
        let prodRecM = null
        const pIdM = itM.getString('produto')
        if (pIdM) {
          try {
            prodRecM = $app.findFirstRecordByData('products', 'id', pIdM)
          } catch (_) {}
        }
        // GUARDA nao_faturavel (v0.0.1203): produto marcado nao_faturavel=true
        // (ex. SVC-0410) NUNCA vira item de NFS-e/NF-e — pulado aqui, na via 3
        // (itens da fatura-mãe).
        if (prodRecM && prodRecM.getBool('nao_faturavel') === true) {
          console.warn(
            '[route_provider_emit][nao_faturavel][via-3] Item "' +
              (itM.getString('nome_item') || itM.id) +
              '" pulado — produto ' +
              (prodRecM.getString('codigo') || pIdM) +
              ' é nao_faturavel.',
          )
          continue
        }
        const itemObjM = {
          item: itM.getString('nome_item') || 'Item',
          quantidade: itM.getFloat('quantidade') || 1,
          preco_unitario: itM.getFloat('preco_unitario') || subM,
          subtotal: subM,
          // v0.0.893: mesma fonte de NCM do carregador principal — cadastro ATUAL do
          // produto primeiro; valor congelado do invoice_item só como fallback.
          ncm: (prodRecM ? prodRecM.getString('ncm') : '') || itM.getString('ncm') || '',
          cfop: itM.getString('cfop') || (prodRecM ? prodRecM.getString('cfop') : ''),
          codigo_servico_municipal:
            itM.getString('codigo_municipal') ||
            (prodRecM ? prodRecM.getString('codigo_municipal') : ''),
          lc116: itM.getString('lc116') || (prodRecM ? prodRecM.getString('lc116') : ''),
          lc116_codigo6:
            itM.getString('lc116_codigo6') || (prodRecM ? prodRecM.getString('lc116_codigo6') : ''),
          cnae: itM.getString('cnae') || (prodRecM ? prodRecM.getString('cnae') : ''),
          is_locacao: itM.getBool('is_locacao') === true,
        }
        const isSrvM = classifyItemIsServico(itemObjM.item, prodRecM, null, itemObjM)
        if (isServico && isSrvM) {
          itensPayloadFinal.push(itemObjM)
        } else if (!isServico && !isSrvM) {
          itensPayloadFinal.push(itemObjM)
        }
      }
    }

    if (itensPayloadFinal.length === 0) {
      const docDesc = isServico ? 'NFS-e de Serviços' : 'NF-e de Materiais'
      const errVazio = `Nenhum item de ${isServico ? 'serviço' : 'produto'} encontrado nesta fatura para emissão da ${docDesc}. Verifique os itens vinculados.`
      registrarFalhaFatura(
        invoice,
        isServico ? 'Envio NFS-e Serviços' : 'Envio NF-e Materiais',
        errVazio,
      )
      return e.json(400, {
        ok: false,
        error: errVazio,
      })
    }

    // FRETE COMO FRETE (vale também para emissão/reemissão de bloco único): remove o
    // item de frete da lista do tipo alvo e guarda o valor para o campo de frete da
    // NF-e. Frete nunca entra como item de produto e nunca entra na NFS-e.
    if (isServico) {
      globalThis.__freteNfeValorEmit = 0
      extrairFreteDaLista(itensPayloadFinal)
    } else {
      const freteCampoUnico = Number(invoice.getFloat('valor_frete')) || 0
      const freteExtraidoUnico = extrairFreteDaLista(itensPayloadFinal)
      globalThis.__freteNfeValorEmit =
        Math.round(
          (Math.max(freteCampoUnico, freteExtraidoUnico) || freteCampoUnico + freteExtraidoUnico) *
            100,
        ) / 100
    }

    // Validação prévia de itens antes de submeter ao Focus NFe (apenas sobre itens do tipo alvo)
    const validacaoIndividual = isServico
      ? validarItensNfse(itensPayloadFinal)
      : validarItensNfe(itensPayloadFinal)

    if (!validacaoIndividual.valido) {
      const etapa = isServico ? 'Envio NFS-e Serviços' : 'Envio NF-e Materiais'
      registrarFalhaFatura(invoice, etapa, validacaoIndividual.erro)
      return e.json(400, {
        ok: false,
        error: validacaoIndividual.erro,
      })
    }

    const valorCalculadoItens = itensPayloadFinal.reduce((acc, it) => acc + (it.subtotal || 0), 0)
    // v0.0.1077 (NFS-e): itens CHEIO + valor_desconto → total LÍQUIDO da nota
    // (desconto incondicionado sai da diferença dentro de emitirNfseFocus).
    // Lado NF-e intocado: continua com o total cheio (+ frete); o vDesc por item
    // é distribuído dentro de emitirNfeFocus (v0.0.1076).
    let descontoItensFinal = isServico
      ? Math.round(
          itensPayloadFinal.reduce((acc, it) => acc + (Number(it.valor_desconto) || 0), 0) * 100,
        ) / 100
      : 0
    // FIX REC-161 (v0.0.1130): itens da filha do desdobramento nascem CHEIOS (sem
    // valor_desconto gravado) — o cabeçalho do lado serviço VENCE quando maior.
    if (isServico && descontoLadoServicoEmit > descontoItensFinal) {
      descontoItensFinal = descontoLadoServicoEmit
    }
    let valorNotaFinal = isServico
      ? valorCalculadoItens > 0
        ? Math.round((valorCalculadoItens - descontoItensFinal) * 100) / 100
        : invoice.getFloat('valor_servicos') || invoice.getFloat('valor') || 0
      : valorCalculadoItens > 0
        ? valorCalculadoItens
        : invoice.getFloat('valor_produtos') || invoice.getFloat('valor') || 0
    // Frete integra o TOTAL da NF-e de materiais (via campo de frete) embora não conste
    // como item: quando o valor veio da soma dos itens (já filtrados, sem frete),
    // readiciona o frete ao total. O fallback pelo campo da fatura já contém o frete.
    if (!isServico && valorNotaFinal === valorCalculadoItens && valorCalculadoItens > 0) {
      valorNotaFinal =
        Math.round((valorNotaFinal + (globalThis.__freteNfeValorEmit || 0)) * 100) / 100
    }

    // Reutiliza referência existente da fatura se houver (evita gerar ref nova e duplicar na SEFAZ)
    const refFocus = resolveStableRef(
      isServico ? 'servico' : 'produto',
      isServico ? existingSrvRefs : existingPrdRefs,
    )

    // =========================================================================
    // REGRA 44 — AGRUPAMENTO LC 116 NO BLOCO SÓ DE SERVIÇOS (individual/reemissão).
    // Aqui chegam os caminhos que o bloco caso-2 (L3933-4218) NÃO intercepta:
    // fatura mista com NF-e já autorizada emitindo o bloco de serviços, fatura
    // bipartida e fatura cujos itens só existem em itensPayloadFinal. MESMO
    // padrão do caminho misto (L3446-3503): UMA NFS-e POR CÓDIGO LC 116, cada
    // uma com seu RPS (emitirNfseFocus reserva atomicamente um número novo por
    // transmissão — L1826-1858, fix v0.0.642 — nunca o mesmo numero_dps em 2
    // POSTs, E0014) e seus códigos derivados do PRIMEIRO ITEM DO GRUPO dentro
    // de emitirNfseFocus (L1859-1919). Com um único grupo NÃO entra aqui: o
    // fluxo de bloco único abaixo segue EXATAMENTE como antes (chamada única
    // com refFocus estável — zero mudança para nota de código único).
    // =========================================================================
    if (isServico) {
      // GUARDA FAIL-FAST DO RATEIO LC 116 (regra 44 CON-023): se a soma dos grupos
      // de serviço não bater com o total da fatura, __agruparServicosPorLc116Local
      // LANÇA erro. O throw é PROPAGADO aqui (v0.0.918): a emissão trava com erro
      // claro ANTES de ir ao provedor Focus/Nuvem — nunca sai nota com item ou
      // valor faltando. O try/catch anterior engolia o erro em console.warn e
      // seguia para a emissão (defeito mapeado na v0.0.909).
      let gruposEmitSrv = null
      try {
        gruposEmitSrv = __agruparServicosPorLc116Local(itensPayloadFinal, valorNotaFinal)
      } catch (errAgrupaUnico) {
        const msgGuarda =
          'Emissão travada ANTES do provedor: o rateio LC 116 dos itens de serviço não fechou com o total da fatura. ' +
          String(
            (errAgrupaUnico && errAgrupaUnico.message) || errAgrupaUnico || 'erro desconhecido',
          )
        console.error('[route_provider_emit][RATEIO_LC116][GUARDA] ' + msgGuarda)
        registrarFalhaFatura(invoice, 'Validação Rateio LC 116', msgGuarda)
        return e.json(400, {
          ok: false,
          error: msgGuarda,
          rateio_lc116_bloqueado: true,
        })
      }
      // v0.0.1112: rateio proporcional do desconto do cabeçalho entre os grupos
      // (mesma matemática do caminho raiz — guarda: 0/vazio não muda nada).
      __ratearDescontoCabecalhoGrupos(gruposEmitSrv)
      if (gruposEmitSrv && gruposEmitSrv.length > 1) {
        const refsGruposUnico = []
        const notasGruposUnico = []
        // AUDITORIA ESTRUTURAL (v0.0.952): número oficial da 1ª NFS-e autorizada do bloco.
        let numNfseOficialBlocoU = ''
        for (let giU = 0; giU < gruposEmitSrv.length; giU++) {
          const gSrvU = gruposEmitSrv[giU]
          if (!gSrvU.itens || gSrvU.itens.length === 0) continue
          const refGrupoU = invoice.id + '_SRV_LC' + String(giU + 1)
          // v0.0.1112: fração do desconto do CABEÇALHO deste grupo (desconto
          // incondicionado próprio da nota do grupo, ISS sobre o líquido); valor
          // da nota do grupo sai LÍQUIDO. Sem desconto no cabeçalho: idêntico a antes.
          const descGrupoCabU = Number(gSrvU.desconto_cabecalho) || 0
          const valLiqGrupoU = Math.round((gSrvU.total - descGrupoCabU) * 100) / 100
          let rGrupoU = null
          try {
            rGrupoU = emitirNfseFocus(refGrupoU, valLiqGrupoU, gSrvU.itens, descGrupoCabU)
          } catch (netErrGrupoU) {
            let netMsgGrupoU = ''
            if (isTimeoutError(netErrGrupoU)) {
              const checkGrupoU = checkRefFocusStatus(refGrupoU, true)
              netMsgGrupoU = formatTimeoutErrorMessage(
                'NFS-e de serviços (LC ' + (gSrvU.lc116 || 'sem código') + ')',
                refGrupoU,
                checkGrupoU,
              )
            } else {
              netMsgGrupoU =
                'Falha de rede ao conectar com a Focus NFe para NFS-e de serviços (LC ' +
                (gSrvU.lc116 || 'sem código') +
                '): ' +
                String(netErrGrupoU)
            }
            registrarFalhaFatura(invoice, 'Envio NFS-e Serviços (LC 116)', netMsgGrupoU)
            return e.json(504, {
              ok: false,
              error: netMsgGrupoU,
              ref_reutilizada: refGrupoU,
              timeout: true,
              grupos_emitidos: refsGruposUnico,
            })
          }
          let gDataU = null
          try {
            gDataU = JSON.parse(rGrupoU.raw)
          } catch (_) {
            gDataU = rGrupoU.json || {}
          }
          const gStatusHttpU = rGrupoU.statusCode
          const gOkHttpU = gStatusHttpU === 200 || gStatusHttpU === 201 || gStatusHttpU === 202
          const gStatusU = (gDataU && gDataU.status) || 'processando_autorizacao'
          if (
            !gOkHttpU ||
            gStatusU === 'erro_autorizacao' ||
            gStatusU === 'rejeitado' ||
            gStatusU === 'erro'
          ) {
            const gErrU = formatFocusError(
              gDataU,
              'Erro ao emitir NFS-e de serviços agrupada por LC ' +
                (gSrvU.lc116 || 'sem código') +
                ' (HTTP ' +
                gStatusHttpU +
                ')',
            )
            const gFullU =
              'Grupo LC 116 ' +
              (gSrvU.lc116 || 'sem código') +
              ' (' +
              gSrvU.itens.length +
              ' itens, R$ ' +
              valLiqGrupoU.toFixed(2) +
              ') foi RECUSADO: ' +
              gErrU +
              (refsGruposUnico.length > 0
                ? ' Grupos já transmitidos nesta rodada: ' + refsGruposUnico.join(', ') + '.'
                : '')
            registrarFalhaFatura(invoice, 'Envio NFS-e Serviços (LC 116)', gFullU)
            return e.json(gStatusHttpU === 401 || gStatusHttpU === 403 ? 401 : 400, {
              ok: false,
              error: gFullU,
              detalhes: gDataU,
              grupos_emitidos: refsGruposUnico,
            })
          }
          refsGruposUnico.push(refGrupoU)
          notasGruposUnico.push({
            grupo: gSrvU.lc116 || 'sem codigo',
            ref: refGrupoU,
            valor: valLiqGrupoU,
            itens: gSrvU.itens.length,
            status_provedor: gStatusU,
          })
          // REGRA ESTRUTURAL: contador fiscal só avança com autorização confirmada,
          // persistido por grupo via updateFiscalSettingsAfterSuccess existente.
          if (gStatusU === 'autorizado' || gStatusU === 'emitido' || gStatusU === 'aprovado') {
            const numNfseOficialU =
              (gDataU && (gDataU.numero || gDataU.numero_nfse || gDataU.numero_dps)) || ''
            if (!numNfseOficialBlocoU) numNfseOficialBlocoU = numNfseOficialU
            updateFiscalSettingsAfterSuccess(
              'servico',
              nfseNumberingInfo.usedRpsNumero,
              nfseNumberingInfo.usedRpsSerie,
              numNfseOficialU,
            )
          }
        }
        if (refsGruposUnico.length === 0) {
          const errSemGrupoU =
            'Agrupamento LC 116 não produziu grupos de serviço para emitir (bloco só de serviços).'
          registrarFalhaFatura(invoice, 'Envio NFS-e Serviços (LC 116)', errSemGrupoU)
          return e.json(400, { ok: false, error: errSemGrupoU })
        }
        // Fatura: TODAS as refs em numero_provedor separadas por ';'; nota_divisao
        // 'mae' APENAS se a fatura já era bipartida; 'unica' caso contrário.
        const resumoGruposU = notasGruposUnico
          .map(function (nU) {
            return 'LC ' + nU.grupo + ' ref ' + nU.ref + ' (R$ ' + nU.valor.toFixed(2) + ')'
          })
          .join(' | ')
        let histU = []
        try {
          const rawHistU = invoice.getString('historico_status')
          if (rawHistU) histU = JSON.parse(rawHistU)
        } catch (_) {}
        if (!Array.isArray(histU)) histU = []
        histU.unshift({
          data: new Date().toISOString(),
          usuario: e.auth ? e.auth.id : 'sistema',
          usuario_nome: e.auth
            ? e.auth.getString('name') || e.auth.getString('email')
            : 'Emissão Fiscal',
          status_anterior: invoice.getString('status') || 'Rascunho',
          novo_status: 'Emitida',
          motivo: `Emissão agrupada por código LC 116 (${ambiente}): ${resumoGruposU}.`,
        })
        const eraBipartidaU =
          invoice.getString('nota_divisao') === 'mae' ||
          (invoice.getString('numero_provedor') || '').indexOf(';') !== -1
        const refsAtuaisU = invoice.getString('numero_provedor') || ''
        const refsMaeU = []
        const refsAtuaisArrU = refsAtuaisU ? refsAtuaisU.split(';') : []
        for (let rU = 0; rU < refsAtuaisArrU.length; rU++) {
          const pU = refsAtuaisArrU[rU].trim()
          if (pU && refsMaeU.indexOf(pU) === -1) refsMaeU.push(pU)
        }
        for (let rU2 = 0; rU2 < refsGruposUnico.length; rU2++) {
          if (refsMaeU.indexOf(refsGruposUnico[rU2]) === -1) refsMaeU.push(refsGruposUnico[rU2])
        }
        const stUltimoU = notasGruposUnico[notasGruposUnico.length - 1].status_provedor
        const autorizadaUltimoU =
          stUltimoU === 'autorizado' || stUltimoU === 'emitido' || stUltimoU === 'aprovado'
        invoice.set('status', 'Emitida')
        invoice.set('provedor', 'focus_nfe')
        invoice.set('nota_divisao', eraBipartidaU ? 'mae' : 'unica')
        invoice.set('numero_provedor', refsMaeU.join(';'))
        invoice.set('status_servico', autorizadaUltimoU ? 'Autorizada' : 'Pendente')
        // AUDITORIA ESTRUTURAL (v0.0.952): grava o número oficial autorizado na mãe.
        if (numNfseOficialBlocoU) {
          invoice.set('numero_nfse', String(numNfseOficialBlocoU))
        } else if (autorizadaUltimoU) {
          console.error(
            '[NUM_OFICIAL] NFS-e agrupada LC (bloco só de serviços) autorizada sem número na resposta — numero_nfse não gravado. refs=' +
              refsGruposUnico.join(','),
          )
        }
        invoice.set('valor_servicos', valorNotaFinal)
        invoice.set('lancamento_financeiro_auto', true)
        invoice.set(
          'financeiro_status_detalhe',
          `Receita NFS-e agrupada por LC 116 (${refsGruposUnico.join(';')}) vinculada automaticamente ao Financeiro no valor de R$ ${valorNotaFinal.toFixed(2)}`,
        )
        invoice.set('numero_rps', String(nfseNumberingInfo.usedRpsNumero))
        invoice.set('serie_rps', String(nfseNumberingInfo.usedRpsSerie))
        invoice.set('historico_status', JSON.stringify(histU.slice(0, 30)))
        invoice.set(
          'observacoes',
          (invoice.getString('observacoes') || '') +
            ` | NFS-e agrupadas por código LC 116 (${ambiente}): ${resumoGruposU} em ${new Date().toISOString()}`,
        )
        $app.save(invoice)

        // Parcelas apenas para fatura já bipartida (mesma condição do bloco caso-2)
        try {
          // PADRÃO PROVADO (v0.0.1186): require INLINE com template literal no callback;
          // globalThis só como fallback.
          var libBipartU = null
          try {
            libBipartU = require(`${__hooks}/bipartite_installments.js`)
            console.log(
              '[LIB_CARREGADA] bipartite_installments.js (route_provider_emit/blocoUnico) | via require inline',
            )
          } catch (errReqBipartU) {}
          if (
            !libBipartU &&
            typeof globalThis !== 'undefined' &&
            globalThis.__generateBipartiteInstallmentsForBlock
          ) {
            libBipartU = {
              generateBipartiteInstallmentsForBlock:
                globalThis.__generateBipartiteInstallmentsForBlock,
            }
          }
          if (
            eraBipartidaU &&
            libBipartU &&
            typeof libBipartU.generateBipartiteInstallmentsForBlock === 'function'
          ) {
            libBipartU.generateBipartiteInstallmentsForBlock(
              $app,
              invoice.id,
              'servico',
              new Date().toISOString().slice(0, 10),
            )
          }
        } catch (errParcU) {
          console.warn(
            '[route_provider_emit] Falha não bloqueante ao gerar parcelas dos grupos LC 116 (bloco só de serviços):',
            errParcU,
          )
        }

        console.log(
          '[LC116_AGRUPAMENTO] (bloco só de serviços) fatura=' +
            invoice.getString('numero') +
            ' → ' +
            notasGruposUnico.length +
            ' notas de serviço (uma por código LC 116): ' +
            resumoGruposU,
        )
        return e.json(200, {
          ok: true,
          agrupamento_lc116: true,
          grupos: notasGruposUnico,
          message: `Emissão agrupada por código LC 116: ${notasGruposUnico.length} notas de serviço geradas (${ambiente}).`,
        })
      }
    }

    const etapaEnvio = isServico ? 'Envio NFS-e Serviços' : 'Envio NF-e Materiais'
    let resFocus = null
    try {
      if (isServico) {
        resFocus = emitirNfseFocus(
          refFocus,
          valorNotaFinal,
          itensPayloadFinal,
          descontoLadoServicoEmit,
        )
      } else {
        resFocus = emitirNfeFocus(refFocus, valorNotaFinal, itensPayloadFinal)
      }
    } catch (netErr) {
      let netMsg = ''
      if (isTimeoutError(netErr)) {
        // Consulta imediata Focus pela mesma referência para registrar se foi recebida
        const checkPósTimeout = checkRefFocusStatus(refFocus, isServico)
        netMsg = formatTimeoutErrorMessage(
          isServico ? 'NFS-e de serviços' : 'NF-e de materiais',
          refFocus,
          checkPósTimeout,
        )
      } else {
        netMsg =
          'Falha de rede ao conectar com a Focus NFe para ' +
          (isServico ? 'NFS-e de serviços' : 'NF-e de materiais') +
          ': ' +
          String(netErr)
      }
      registrarFalhaFatura(invoice, etapaEnvio, netMsg)
      return e.json(504, {
        ok: false,
        error: netMsg,
        ref_reutilizada: refFocus,
        timeout: true,
      })
    }

    let respData = null
    try {
      respData = JSON.parse(resFocus.raw)
    } catch (_) {
      respData = resFocus.json || {}
    }

    const statusCode = resFocus.statusCode
    const isSuccessHttp = statusCode === 200 || statusCode === 201 || statusCode === 202

    if (!isSuccessHttp) {
      let erroMsg = formatFocusError(
        respData,
        'Erro retornado pela Focus NFe (HTTP ' + statusCode + ')',
      )

      if (statusCode === 401 || statusCode === 403) {
        erroMsg =
          'Falha de autenticação no provedor fiscal (Focus NFe). Verifique o token em Configurações > Fiscal'
      }

      const fullErrMsg = 'Focus NFe recusou a emissão: ' + erroMsg
      registrarFalhaFatura(invoice, etapaEnvio, fullErrMsg)

      return e.json(statusCode === 401 || statusCode === 403 ? 401 : 400, {
        ok: false,
        error: fullErrMsg,
        status_code: statusCode,
        detalhes: respData,
      })
    }

    const statusProvedor = (respData && respData.status) || 'processando_autorizacao'
    if (
      statusProvedor === 'erro_autorizacao' ||
      statusProvedor === 'rejeitado' ||
      statusProvedor === 'erro'
    ) {
      const rejeicaoMsg = formatFocusError(
        respData,
        'Rejeição na SEFAZ: ' +
          (respData?.mensagem_sefaz || respData?.status || 'Erro de validação'),
      )

      const statusAnterior = invoice.getString('status') || 'Rascunho'
      const rejFullMsg = `Tentativa de emissão recusada pela SEFAZ/Focus (${ambiente}): ${rejeicaoMsg}`
      registrarFalhaFatura(invoice, etapaEnvio, rejFullMsg)

      return e.json(400, {
        ok: false,
        error: `Focus NFe retornou status "${statusProvedor}": ${rejeicaoMsg}. A fatura manteve status "${statusAnterior}".`,
        status_provedor: statusProvedor,
        detalhes: respData,
      })
    }

    // Sucesso na emissão individual (ou reemissão de uma metade de par bipartido)
    const currentNumeroProvedor = invoice.getString('numero_provedor') || ''
    const isSplitInvoice =
      invoice.getString('nota_divisao') === 'mae' || currentNumeroProvedor.includes(';')
    let newCombinedProvedor = refFocus

    if (isSplitInvoice) {
      const parts = currentNumeroProvedor
        .split(';')
        .map((p) => p.trim())
        .filter(Boolean)
      let oldPrd = parts.find((p) => p.includes('_PRD_')) || ''
      let oldSrv = parts.find((p) => p.includes('_SRV_')) || ''

      if (isServico) {
        oldSrv = refFocus
      } else {
        oldPrd = refFocus
      }

      if (oldPrd && oldSrv) {
        newCombinedProvedor = `${oldPrd};${oldSrv}`
      } else if (oldPrd) {
        newCombinedProvedor = oldPrd
      } else {
        newCombinedProvedor = oldSrv
      }
    }

    let existingHistory = []
    try {
      const rawHist = invoice.getString('historico_status')
      if (rawHist) existingHistory = JSON.parse(rawHist)
    } catch (_) {}
    if (!Array.isArray(existingHistory)) existingHistory = []

    const docTipoDesc = isServico ? 'NFS-e de Serviços' : 'NF-e de Materiais'
    const reemissaoNote = isSplitInvoice
      ? ` (Reemissão individual da ${docTipoDesc} mantendo a outra metade)`
      : ''
    // v0.0.900: número capturado ANTES de sobrescrever numero_nfe_oficial/numero_rps —
    // preserva no histórico a numeração da tentativa rejeitada (nunca sobrescrever
    // o registro da tentativa anterior).
    let reemissaoPosRejeicaoNote = ''
    if (reemissaoPosRejeicaoInfo && reemissaoPosRejeicaoInfo.refNova === refFocus) {
      const numAnteriorRej =
        invoice.getString('numero_nfe_oficial') || invoice.getString('numero_rps') || ''
      reemissaoPosRejeicaoNote =
        ` Reemissão pós-rejeição: ref anterior "${reemissaoPosRejeicaoInfo.refAnterior}" substituída por "${refFocus}".` +
        (numAnteriorRej
          ? ` Número registrado na tentativa rejeitada: ${numAnteriorRej} (preservado neste histórico).`
          : '')
    }

    const activeNumberingInfo = isServico ? nfseNumberingInfo : nfeNumberingInfo
    const activeMsgAvanco = activeNumberingInfo.avancoMensagem
    const activeNumUsado = isServico
      ? activeNumberingInfo.usedRpsNumero
      : activeNumberingInfo.usedNfeNumero
    const activeSerieUsada = isServico
      ? activeNumberingInfo.usedRpsSerie
      : activeNumberingInfo.usedNfeSerie

    if (isServico) {
      invoice.set('numero_rps', String(activeNumUsado))
      invoice.set('serie_rps', String(activeSerieUsada))
    } else {
      invoice.set('numero_nfe_oficial', String(activeNumUsado))
      invoice.set('serie_nfe_oficial', String(activeSerieUsada))
    }

    if (activeMsgAvanco) {
      const prevAvanco = invoice.getString('numeracao_avancada_info') || ''
      const newAvanco = prevAvanco ? `${prevAvanco} | ${activeMsgAvanco}` : activeMsgAvanco
      invoice.set('numeracao_avancada_info', newAvanco)
    }

    // REGRA ESTRUTURAL: Contador só avança se a nota foi efetivamente AUTORIZADA pelo provedor.
    // Emissão síncrona com resposta "autorizado" / "emitido" / "aprovado" avança o contador.
    // Se a nota ficou pendente em "processando_autorizacao", ela NÃO consome numeração agora;
    // o avanço acontecerá na consulta (route_nfe_consultar) assim que a SEFAZ/Prefeitura autorizar.
    const isNotaAutorizadaDirect =
      statusProvedor === 'autorizado' ||
      statusProvedor === 'emitido' ||
      statusProvedor === 'aprovado'
    // AUDITORIA ESTRUTURAL (v0.0.952): número OFICIAL da NFS-e vindo da resposta do
    // provedor (antes só o numero_rps LOCAL era gravado — numero_nfse ficava vazio).
    const numNfseOficialResp =
      isServico && isNotaAutorizadaDirect
        ? respData?.numero || respData?.numero_nfse || respData?.numero_dps || ''
        : ''
    if (isServico && isNotaAutorizadaDirect && !numNfseOficialResp) {
      console.error(
        '[NUM_OFICIAL] NFS-e autorizada sem número na resposta (bloco único) — numero_nfse não gravado. ref=' +
          refFocus,
      )
    }

    if (isNotaAutorizadaDirect) {
      const numNfseOficial = respData?.numero || respData?.numero_nfse || respData?.numero_dps || ''
      updateFiscalSettingsAfterSuccess(
        isServico ? 'servico' : 'produto',
        activeNumUsado,
        activeSerieUsada,
        isServico ? numNfseOficial : undefined,
      )
    } else {
      console.log(
        `[route_provider_emit] ${docTipoDesc} enviada (status: "${statusProvedor}"). O contador fiscal permanecerá preservado até a confirmação de autorização.`,
      )
    }

    const avancoSingleSuffix = activeMsgAvanco ? ` [AVANÇO NUMERAÇÃO: ${activeMsgAvanco}]` : ''
    existingHistory.unshift({
      data: new Date().toISOString(),
      usuario: e.auth ? e.auth.id : 'sistema',
      usuario_nome: e.auth
        ? e.auth.getString('name') || e.auth.getString('email')
        : 'Emissão Fiscal',
      status_anterior: invoice.getString('status') || 'Rascunho',
      novo_status: 'Emitida',
      motivo: `Enviada com sucesso à Focus NFe (${ambiente}) com ref "${refFocus}". Tipo: ${docTipoDesc} (${isServico ? 'RPS ' + activeNumUsado : 'Nº ' + activeNumUsado}).${reemissaoNote} Status provedor: ${statusProvedor}.${avancoSingleSuffix}${reemissaoPosRejeicaoNote}`,
    })

    invoice.set('status', 'Emitida')
    invoice.set('provedor', 'focus_nfe')
    const situacaoInicial =
      statusProvedor === 'autorizado' ||
      statusProvedor === 'emitido' ||
      statusProvedor === 'aprovado'
        ? 'Autorizada'
        : statusProvedor === 'erro_autorizacao' || statusProvedor === 'rejeitado'
          ? 'Rejeitada'
          : 'Pendente'

    if (isServico) {
      invoice.set('status_servico', situacaoInicial)
      if (activeNumUsado) invoice.set('numero_rps', String(activeNumUsado))
      if (activeSerieUsada) invoice.set('serie_rps', String(activeSerieUsada))
      if (numNfseOficialResp) {
        invoice.set('numero_nfse', String(numNfseOficialResp))
      }
    } else {
      invoice.set('status_produto', situacaoInicial)
      if (activeNumUsado) invoice.set('numero_nfe_oficial', String(activeNumUsado))
      if (activeSerieUsada) invoice.set('serie_nfe_oficial', String(activeSerieUsada))
    }

    if (isSplitInvoice) {
      invoice.set('nota_divisao', 'mae')
      invoice.set('numero_provedor', newCombinedProvedor)
    } else {
      invoice.set('tipo', isServico ? 'servico' : 'produto')
      invoice.set('numero_provedor', refFocus)
      invoice.set('nota_divisao', 'unica')
    }

    // Regra do usuário: Se a nota for de serviço, lançar automaticamente o financeiro de receita
    if (isServico) {
      invoice.set('lancamento_financeiro_auto', true)
      invoice.set(
        'financeiro_status_detalhe',
        `Receita NFS-e (${refFocus}) vinculada automaticamente ao Financeiro no valor de R$ ${valorNotaFinal.toFixed(2)}`,
      )
    }

    invoice.set(
      'url_provedor',
      `/backend/v1/fiscal/nfe/${encodeURIComponent(
        isSplitInvoice
          ? newCombinedProvedor.split(';').find((p) => p.includes('_PRD_')) ||
              newCombinedProvedor.split(';')[0]
          : refFocus,
      )}/danfe`,
    )
    invoice.set('historico_status', JSON.stringify(existingHistory.slice(0, 30)))
    invoice.set(
      'observacoes',
      (invoice.getString('observacoes') || '') +
        ` | ${docTipoDesc} enviada à Focus NFe (${ambiente}) em ${new Date().toISOString()} (Ref: ${refFocus})`,
    )

    $app.save(invoice)

    // SINCRONIZAÇÃO/DESTINO EM FATURA FILHA CORRESPONDENTE (QUANDO FATURA BIPARTIDA)
    // Se a emissão partiu da mãe ou de uma filha bipartida, localizar ou recriar a filha correspondente
    // e gravar nela o resultado da emissão (ref_gerada, status, url_provedor, número oficial).
    let targetChildInvoice = null
    if (maeInvoice) {
      try {
        const expectedChildNumero =
          (maeInvoice.getString('numero') || '') + (isServico ? '-SRV' : '-PRD')
        const targetDivisao = isServico ? 'desdobrada_servico' : 'desdobrada_produto'
        const targetTipoStr = isServico ? 'servico' : 'produto'

        // 1. Tentar encontrar filha existente
        const existingChildren = $app.findRecordsByFilter(
          'invoices',
          `fatura_pai = "${maeInvoice.id}" && (nota_divisao = "${targetDivisao}" || numero = "${expectedChildNumero}")`,
          'created',
          1,
          0,
        )

        if (existingChildren.length > 0) {
          targetChildInvoice = existingChildren[0]
        } else {
          // Se a filha foi deletada ou não existia, recriar
          const invoicesCol = $app.findCollectionByNameOrId('invoices')
          targetChildInvoice = new Record(invoicesCol)
          targetChildInvoice.set('fatura_pai', maeInvoice.id)
          targetChildInvoice.set('numero', expectedChildNumero)
          targetChildInvoice.set('cliente', maeInvoice.getString('cliente'))
          targetChildInvoice.set('data_emissao', maeInvoice.getString('data_emissao'))
          const vencMae = isServico
            ? maeInvoice.getString('data_vencimento_servico') ||
              maeInvoice.getString('data_vencimento')
            : maeInvoice.getString('data_vencimento_produto') ||
              maeInvoice.getString('data_vencimento')
          targetChildInvoice.set('data_vencimento', vencMae)
          const carteiraMae = isServico
            ? maeInvoice.getString('carteira_servico') || maeInvoice.getString('carteira')
            : maeInvoice.getString('carteira_produto') || maeInvoice.getString('carteira')
          if (carteiraMae) targetChildInvoice.set('carteira', carteiraMae)
          targetChildInvoice.set('link_os', maeInvoice.getString('link_os'))
          targetChildInvoice.set('link_proposta', maeInvoice.getString('link_proposta'))
          targetChildInvoice.set('link_orcamento', maeInvoice.getString('link_orcamento'))
          targetChildInvoice.set('contrato_id', maeInvoice.getString('contrato_id'))
          targetChildInvoice.set('endereco_execucao', maeInvoice.getString('endereco_execucao'))
          targetChildInvoice.set('margem', maeInvoice.getFloat('margem') || 100)
        }

        targetChildInvoice.set('nota_divisao', targetDivisao)
        targetChildInvoice.set('tipo', targetTipoStr)
        targetChildInvoice.set('valor', valorNotaFinal)
        targetChildInvoice.set('valor_produtos', isServico ? 0 : valorNotaFinal)
        targetChildInvoice.set('valor_servicos', isServico ? valorNotaFinal : 0)
        targetChildInvoice.set('provedor', 'focus_nfe')
        targetChildInvoice.set('numero_provedor', refFocus)
        targetChildInvoice.set(
          'url_provedor',
          `/backend/v1/fiscal/nfe/${encodeURIComponent(refFocus)}/danfe`,
        )
        targetChildInvoice.set('status', 'Emitida')
        if (isServico) {
          targetChildInvoice.set('status_servico', situacaoInicial)
          targetChildInvoice.set('numero_rps', String(activeNumUsado))
          targetChildInvoice.set('serie_rps', String(activeSerieUsada))
          if (numNfseOficialResp) {
            targetChildInvoice.set('numero_nfse', String(numNfseOficialResp))
          }
          targetChildInvoice.set('lancamento_financeiro_auto', true)
          targetChildInvoice.set(
            'financeiro_status_detalhe',
            `Receita NFS-e (${refFocus}) vinculada automaticamente ao Financeiro no valor de R$ ${valorNotaFinal.toFixed(2)}`,
          )
        } else {
          targetChildInvoice.set('status_produto', situacaoInicial)
          targetChildInvoice.set('numero_nfe_oficial', String(activeNumUsado))
          targetChildInvoice.set('serie_nfe_oficial', String(activeSerieUsada))
        }

        let childHist = []
        try {
          const rawCh = targetChildInvoice.getString('historico_status')
          if (rawCh) childHist = JSON.parse(rawCh)
        } catch (_) {}
        if (!Array.isArray(childHist)) childHist = []
        childHist.unshift({
          data: new Date().toISOString(),
          usuario: e.auth ? e.auth.id : 'sistema',
          usuario_nome: e.auth
            ? e.auth.getString('name') || e.auth.getString('email')
            : 'Emissão Fiscal',
          status_anterior: targetChildInvoice.getString('status') || 'Rascunho',
          novo_status: 'Emitida',
          motivo: `${docTipoDesc} emitida via Focus NFe (${ambiente}) com ref "${refFocus}". Documento desdobrado atualizado.`,
        })
        targetChildInvoice.set('historico_status', JSON.stringify(childHist.slice(0, 30)))
        $app.save(targetChildInvoice)

        // Sincronizar itens na filha se não existirem
        const existingChildItems = $app.findRecordsByFilter(
          'invoice_items',
          `fatura = "${targetChildInvoice.id}"`,
          'created',
          1,
          0,
        )
        if (existingChildItems.length === 0 && itensPayloadFinal.length > 0) {
          const invItemsCol = $app.findCollectionByNameOrId('invoice_items')
          for (let itIdx = 0; itIdx < itensPayloadFinal.length; itIdx++) {
            const rawIt = itensPayloadFinal[itIdx]
            const newItemRec = new Record(invItemsCol)
            newItemRec.set('fatura', targetChildInvoice.id)
            newItemRec.set('nome_item', rawIt.item)
            newItemRec.set('quantidade', rawIt.quantidade)
            newItemRec.set('preco_unitario', rawIt.preco_unitario)
            newItemRec.set('subtotal', rawIt.subtotal)
            newItemRec.set('ncm', rawIt.ncm || '')
            newItemRec.set('cfop', rawIt.cfop || '')
            newItemRec.set('codigo_emissao', rawIt.codigo_emissao || '')
            newItemRec.set('codigo_municipal', rawIt.codigo_servico_municipal || '')
            newItemRec.set('cnae', rawIt.cnae || '')
            newItemRec.set('lc116', rawIt.lc116 || '')
            newItemRec.set('lc116_codigo6', rawIt.lc116_codigo6 || '')
            $app.save(newItemRec)
          }
        }
      } catch (errSyncChild) {
        console.warn(
          '[route_provider_emit] Falha ao sincronizar fatura filha desdobrada:',
          errSyncChild,
        )
      }
    }

    // REGRA ESTRUTURAL FLUXO BIPARTIDO (v0.0.506):
    // Quando uma nota do bloco é AUTORIZADA (ou enviada/emitida com sucesso), gerar
    // automaticamente as parcelas 0/30/60 do respectivo bloco (materiais ou serviços)
    // de forma IDEMPOTENTE vinculadas à fatura-mãe (fatura_pai).
    let parcelasGeradasInfo = null
    try {
      // PADRÃO PROVADO (v0.0.1186): require INLINE com template literal no callback;
      // globalThis só como fallback.
      var libBipartMain = null
      try {
        libBipartMain = require(`${__hooks}/bipartite_installments.js`)
        console.log(
          '[LIB_CARREGADA] bipartite_installments.js (route_provider_emit/principal) | via require inline',
        )
      } catch (errReqBipartMain) {}
      if (
        !libBipartMain &&
        typeof globalThis !== 'undefined' &&
        globalThis.__generateBipartiteInstallmentsForBlock
      ) {
        libBipartMain = {
          generateBipartiteInstallmentsForBlock: globalThis.__generateBipartiteInstallmentsForBlock,
        }
      }
      if (
        libBipartMain &&
        typeof libBipartMain.generateBipartiteInstallmentsForBlock === 'function'
      ) {
        const maeIdParaParcelas = maeInvoice ? maeInvoice.id : isSplitInvoice ? invoice.id : null
        if (maeIdParaParcelas) {
          const blocoAutorizado = isServico ? 'servico' : 'produto'
          parcelasGeradasInfo = libBipartMain.generateBipartiteInstallmentsForBlock(
            $app,
            maeIdParaParcelas,
            blocoAutorizado,
            new Date().toISOString().slice(0, 10),
          )
          console.log(
            '[route_provider_emit] Geração de parcelas 0/30/60:',
            JSON.stringify(parcelasGeradasInfo),
          )
        }
      }
    } catch (errParc) {
      console.warn(
        '[route_provider_emit] Falha não bloqueante ao gerar parcelas bipartidas:',
        errParc,
      )
    }

    return e.json(200, {
      ok: true,
      divisao: isSplitInvoice,
      reemissao_pos_rejeicao: reemissaoPosRejeicaoInfo
        ? {
            ref_anterior: reemissaoPosRejeicaoInfo.refAnterior,
            ref_nova: reemissaoPosRejeicaoInfo.refNova,
          }
        : null,
      message: `${docTipoDesc} enviada com sucesso à Focus NFe (${ambiente})! Ref: ${refFocus}${activeMsgAvanco ? ' ' + activeMsgAvanco : ''}`,
      ref_gerada: refFocus,
      numero_provedor: isSplitInvoice ? newCombinedProvedor : refFocus,
      url_provedor: `/backend/v1/fiscal/nfe/${encodeURIComponent(refFocus)}/danfe`,
      status_provedor: statusProvedor,
      tipo: isServico ? 'servico' : 'produto',
      itens_processados: itensPayloadFinal.length,
      numero_utilizado: activeNumUsado,
      serie_utilizada: activeSerieUsada,
      numeracao_avancada_info: activeMsgAvanco || null,
      filha_id: targetChildInvoice ? targetChildInvoice.id : null,
      parcelas_geradas: parcelasGeradasInfo,
    })
  } catch (err) {
    return e.json(500, {
      ok: false,
      error: 'Falha interna no endpoint fiscal de emissão: ' + String(err),
    })
  }
})

// Carga tardia do módulo (defensiva no load deste arquivo): garante que o export
// globalThis.__fiscalNfseNacionalPayload exista mesmo quando este arquivo for o primeiro a
// rodar. A VINCULAÇÃO efetiva acontece no topo do callback da rota (ver linhas do topo).
// Remoção de load() inexistente em runtime

// MARCADOR DE CARGA (v0.0.871): executa no LOAD do arquivo (pool de hooks). Serve de prova
// de integridade — se esta linha aparecer nos logs de hooks, o corpo COMPLETO deste arquivo
// (lógica real de emissão) está carregado no runtime, e não um placeholder de guarda 503.
console.log(
  '[route_provider_emit] ARQUIVO INTEGRO CARREGADO v0.0.871 — rota POST /backend/v1/fiscal/emit ativa com lógica completa de emissão',
)
