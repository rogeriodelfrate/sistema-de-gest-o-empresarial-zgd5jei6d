// pocketbase/hooks/lib_nfse_nacional.js
// Módulo compartilhado canônico para montagem, sanitização e validação de payload da NFS-e Nacional (/v2/nfsen)
// Padrão Focus NFe / Ambiente Nacional (doc EmissaoDPSXml da Focus NFe):
// - Campos PLANOS da Reforma Tributária (IBS/CBS/PIS-COFINS)
// - Elemento <totTrib> OBRIGATÓRIO (informar_valor_total_tributos = 1, valor_total_tributos = '0.00')
// - NUNCA enviar nós raiz ou aninhados redundantes: servico, valores, trib, tribFed, trib_fed, totTrib, tot_trib, indTotTrib
// - cIndOp (codigo_indicador_operacao) com 6 dígitos da tabela oficial nacional (010103, 020201, 100301)

function cleanDigitsNfse(v) {
  return String(v || '')
    .trim()
    .replace(/\D/g, '')
}

/**
 * Sanitiza o payload da NFS-e Nacional eliminando quaisquer nós raiz ou aninhados proibidos
 * e garantindo campos planos estritos da Reforma Tributária e totTrib.
 */
// Ordem canônica estrita dos elementos conforme o Schema XSD oficial da NFS-e Nacional:
// Fontes normativas oficiais:
// - DPS_v1.01.xsd (elemento raiz DPS -> infDPS com complexType TCInfDPS)
// - tiposComplexos_v1.01.xsd (complexType TCInfDPS / TCRTCInfoIBSCBS / TCServ / TCValores)
// Extraído de: repositório de esquemas oficiais da NFS-e Nacional / NT 004 RTC (Reforma Tributária do Consumo).
//
// Sequência canônica dos filhos diretos e campos serializados em infDPS:
// 1. Identificação / DPS / Cabeçalho:
//    tpAmb, dhEmi, verAplic, serie, nDPS, dCompet, tpEmit, cLocEmi, cMotivoEmisTI, finNFSe, chNFSeRej, subst
// 2. Prestador (prest):
//    CNPJ, CPF, NIF, cNaoNIF, CAEPF, IM, xNome, end, fone, email, regTrib (opSimpNac, regApTribSN, regApIBSCBSSN, regEspTrib)
// 3. Tomador (toma):
//    CNPJ, CPF, NIF, cNaoNIF, CAEPF, IM, xNome, end, fone, email
// 4. Intermediário (interm)
// 5. Serviço (serv):
//    locPrest (cLocPrestacao, cPaisPrestacao), cServ (cTribNac, cTribMun, cNBS, cAtvSN, cIntContrib, xDescServ),
//    comExt, obra, atvEvento, infoCompl
// 6. Grupo Reforma Tributária / Operação (IBSCBS / NT 004) — NO SCHEMA FICA ANTES DE valores/trib:
//    finNFSe (finalidade_emissao),
//    indFinal (consumidor_final),
//    cIndOp (codigo_indicador_operacao),
//    tpOper (tipo_operacao),
//    gRefNFSe (chaves_nfse_referenciadas),
//    tpEnteGov (tipo_ente_governamental),
//    indDest (indicador_destinatario),
//    dest, imovel, gReeRepRes
// 7. Valores (valores -> vServPrest: vReceb, vServ):
//    valor_servicos, aliquota_iss, valor_iss, aliquota_simples, tributacao_iss, tipo_retencao_iss, iss_retido
// 8. Tributos (valores -> trib: tribMun, tribFed, totTrib):
//    ibs_cbs_classificacao_tributaria, ibs_cbs_situacao_tributaria, situacao_tributaria_pis_cofins,
//    informar_valor_total_tributos, valor_total_tributos
//
// REGRA CRÍTICA XSD SEFAZ/FOCUS (rejeição 540 "Element 'trib': this element is not expected"):
// indFinal / tpOper / gRefNFSe / tpEnteGov / indDest / codigo_indicador_operacao DEVEM vir ANTES de valores/vServPrest,
// e trib DEVE vir DEPOIS de valores/vServPrest.
var ORDEM_CANONICA_NFSEN = [
  // 1. Identificação / DPS / Cabeçalho
  'data_emissao',
  'data_competencia',
  'numero_rps',
  'serie_rps',
  'numero_dps',
  'serie_dps',
  'natureza_operacao',
  'optante_simples_nacional',
  'codigo_opcao_simples_nacional',
  'regime_especial_tributacao',
  'regime_tributario_simples_nacional',
  'reg_ap_trib_sn',
  'incentivador_cultural',

  // 2. Prestador
  'codigo_municipio_emissora',
  'cnpj_prestador',
  'inscricao_municipal_prestador',
  'prestador',

  // 3. Tomador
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

  // 4. Serviço (serv no XSD: locPrest, cServ, descricao)
  'codigo_municipio_prestacao',
  'codigo_tributacao_nacional_iss',
  'item_lista_servico',
  'codigo_tributacao_municipal_iss',
  'descricao_servico',

  // 5. Bloco de Operação / IBS-CBS (indFinal, tpOper, gRefNFSe, tpEnteGov, indDest, cIndOp)
  // Conforme TCInfDPS / TCRTCInfoIBSCBS: estes elementos antecedem valores e trib!
  'finalidade_emissao',
  'consumidor_final',
  'codigo_indicador_operacao',
  'tipo_operacao',
  'chaves_nfse_referenciadas',
  'tipo_ente_governamental',
  'indicador_destinatario',

  // 6. Valores (vServPrest no XSD: OBRIGATORIAMENTE antes de trib)
  'valor_servicos',
  'aliquota_iss',
  'valor_iss',
  'aliquota_simples',
  'tributacao_iss',
  'tipo_retencao_iss',
  'iss_retido',

  // 7. Tributos (trib no XSD: tribMun, tribFed, totTrib — OBRIGATORIAMENTE após vServPrest)
  'ibs_cbs_classificacao_tributaria',
  'ibs_cbs_situacao_tributaria',
  'situacao_tributaria_pis_cofins',
  'informar_valor_total_tributos',
  'valor_total_tributos',
]

/**
 * Ordena as chaves do payload conforme o schema XSD do padrão nacional
 * (serv -> valores/vServPrest -> trib)
 */
function ordenarPayloadNfseNacional(payload) {
  if (!payload || typeof payload !== 'object') return payload
  var ordenado = {}
  for (var i = 0; i < ORDEM_CANONICA_NFSEN.length; i++) {
    var k = ORDEM_CANONICA_NFSEN[i]
    if (Object.prototype.hasOwnProperty.call(payload, k)) {
      ordenado[k] = payload[k]
    }
  }
  // Preserva eventuais chaves adicionais ao final
  var chavesRestantes = Object.keys(payload)
  for (var j = 0; j < chavesRestantes.length; j++) {
    var rk = chavesRestantes[j]
    if (!Object.prototype.hasOwnProperty.call(ordenado, rk)) {
      ordenado[rk] = payload[rk]
    }
  }
  // Reescreve as chaves do payload original na ordem canônica estrita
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

/**
 * Validação estrita da ORDEM dos elementos no payload conforme o schema XSD nacional.
 * Exige vServPrest (valor_servicos) antes do bloco de tributos (trib).
 */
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

  if (idxServ !== -1 && idxVServPrest !== -1 && idxVServPrest < idxServ) {
    erros.push(
      'Violação de ordem XSD: valores (vServPrest na posição ' +
        idxVServPrest +
        ') está posicionado ANTES de serv (posição ' +
        idxServ +
        ').',
    )
  }

  // Validação estrita da posição dos elementos de operação (indFinal, cIndOp, finalidade_emissao)
  // Devem OBRIGATORIAMENTE estar ANTES de valor_servicos (vServPrest) e trib, conforme TCInfDPS no XSD oficial
  var opKeys = [
    'finalidade_emissao',
    'consumidor_final',
    'codigo_indicador_operacao',
    'tipo_operacao',
    'chaves_nfse_referenciadas',
    'tipo_ente_governamental',
    'indicador_destinatario',
  ]
  var lastOpIdx = -1
  var lastOpKey = ''
  for (var op = 0; op < opKeys.length; op++) {
    var pOp = chaves.indexOf(opKeys[op])
    if (pOp !== -1 && pOp > lastOpIdx) {
      lastOpIdx = pOp
      lastOpKey = opKeys[op]
    }
  }

  if (lastOpIdx !== -1 && idxVServPrest !== -1 && lastOpIdx > idxVServPrest) {
    erros.push(
      'Violação de ordem XSD: elemento de operação "' +
        lastOpKey +
        '" (posição ' +
        lastOpIdx +
        ') está posicionado DEPOIS de valor_servicos / vServPrest (posição ' +
        idxVServPrest +
        '). O schema oficial TCInfDPS exige indFinal/cIndOp/tpOper antes de valores.',
    )
  }

  var audit = {
    posicao_serv: idxServ,
    posicao_ultimo_op: lastOpIdx,
    ultimo_op_campo: lastOpKey,
    posicao_vServPrest: idxVServPrest,
    posicao_primeiro_trib: firstTribIdx,
    primeiro_trib_campo: firstTribKey,
    op_antes_de_vServPrest: lastOpIdx === -1 || idxVServPrest === -1 || lastOpIdx < idxVServPrest,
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

/**
 * Sanitiza o payload da NFS-e Nacional eliminando quaisquer nós raiz ou aninhados proibidos,
 * garantindo campos planos estritos da Reforma Tributária/totTrib e reordenando as chaves
 * na ordem canônica do Schema XSD (serv -> valores/vServPrest -> trib).
 */
function sanitizarPayloadNfseNacional(payload) {
  if (!payload || typeof payload !== 'object') return payload
  // Remoção de nós raiz/aninhados proibidos no schema DPS Nacional (/v2/nfsen)
  delete payload.servico
  delete payload.valores
  delete payload.trib
  delete payload.trib_fed
  delete payload.tribFed
  delete payload.tot_trib
  delete payload.totTrib
  delete payload.indTotTrib
  // Campos legados municipais que acionam injeção de <valores> indevido no Focus NFe
  delete payload.valor_servico
  delete payload.aliquota_servico
  delete payload.aliquota

  // Garantir presença dos campos planos obrigatórios de tributos e totTrib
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

  // Reordenação estrita conforme XSD do padrão nacional
  ordenarPayloadNfseNacional(payload)

  return payload
}

/**
 * Monta os campos PLANOS de tributos federais e Reforma Tributária (IBS, CBS, PIS/COFINS)
 * para a NFS-e Nacional conforme a doc oficial EmissaoDPSXml da Focus NFe.
 */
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

  const cClassClean = cleanDigitsNfse(cClassTrib)
  const cstIbsClean = cleanDigitsNfse(cstIbsCbs)
  const cstPisClean = cleanDigitsNfse(cstPisCofins)

  const campos = {
    ibs_cbs_classificacao_tributaria:
      cClassClean.length >= 6 && cClassClean.length <= 8 ? cClassClean : '62000010',
    // '000' NÃO existe na tabela oficial do padrão nacional para tributação integral;
    // valor válido default é '400'.
    ibs_cbs_situacao_tributaria:
      cstIbsClean.length >= 2 && cstIbsClean.length <= 3 && cstIbsClean !== '000'
        ? cstIbsClean
        : '400',
    situacao_tributaria_pis_cofins:
      cstPisClean.length >= 2 && cstPisClean.length <= 3 ? cstPisClean : '01',
    // finNFSe (0 = NFS-e regular) e indFinal (0 = não é consumo pessoal) — campos
    // OBRIGATÓRIOS do grupo IBS/CBS do layout nacional (NT 004).
    finalidade_emissao: '0',
    consumidor_final: 0,
    // cIndOp (Código Indicador da Operação) — campo OBRIGATÓRIO do infDPS no layout
    // nacional: a Focus rejeita '1' (erro de pattern). Exige 6 dígitos da tabela oficial:
    // Locação bens móveis: 010103 | Serviço sobre imóvel: 020201 | Demais serviços: 100301
    codigo_indicador_operacao: '100301',
  }

  // totTrib: o XSD da DPS Nacional EXIGE o elemento <totTrib> dentro de <trib>
  // (55:0 "Expected is ( totTrib )"). A regra E0712 vale para o VALOR, não para a presença:
  // optante do Simples (3) não decompõe o total (envia vTotTrib 0.00); não optante (1) informa o total.
  campos.informar_valor_total_tributos = 1
  campos.valor_total_tributos = '0.00'
  return campos
}

/**
 * Resolução do código de indicador da operação (cIndOp) com 6 dígitos da tabela oficial
 */
function resolverCIndOpNfseNacional(discriminacao) {
  let cIndOpServico = '100301'
  const descrLower = String(discriminacao || '').toLowerCase()
  if (descrLower.includes('locação') || descrLower.includes('locacao')) {
    cIndOpServico = '010103'
  } else if (
    descrLower.includes('manutenção') ||
    descrLower.includes('manutencao') ||
    descrLower.includes('instalação') ||
    descrLower.includes('instalacao') ||
    descrLower.includes('portaria') ||
    descrLower.includes('cftv') ||
    descrLower.includes('predial') ||
    descrLower.includes('imóvel') ||
    descrLower.includes('imovel')
  ) {
    cIndOpServico = '020201'
  }
  return cIndOpServico
}

/**
 * Inspetor / debug defensivo de payload da NFS-e Nacional
 */
function debugNfseNacionalPayload(payload) {
  try {
    if (!payload || typeof payload !== 'object') return null
    const bloco = {
      ibs_cbs_classificacao_tributaria: payload.ibs_cbs_classificacao_tributaria,
      ibs_cbs_situacao_tributaria: payload.ibs_cbs_situacao_tributaria,
      situacao_tributaria_pis_cofins: payload.situacao_tributaria_pis_cofins,
      informar_valor_total_tributos: payload.informar_valor_total_tributos,
      valor_total_tributos: payload.valor_total_tributos,
      finalidade_emissao: payload.finalidade_emissao,
      consumidor_final: payload.consumidor_final,
      codigo_indicador_operacao: payload.codigo_indicador_operacao,
      codigo_tributacao_municipal_iss: payload.codigo_tributacao_municipal_iss,
    }
    const chavesProibidas = [
      'trib',
      'trib_fed',
      'tribFed',
      'tot_trib',
      'totTrib',
      'indTotTrib',
      'valores',
      'servico',
    ]
    const inventados = chavesProibidas.filter((k) =>
      Object.prototype.hasOwnProperty.call(payload, k),
    )
    if (payload.servico && typeof payload.servico === 'object') {
      chavesProibidas.forEach((k) => {
        if (Object.prototype.hasOwnProperty.call(payload.servico, k))
          inventados.push('servico.' + k)
      })
    }
    console.log(
      '[NFSE_NACIONAL][DEBUG] Bloco tributação federal (campos PLANOS): ' + JSON.stringify(bloco),
    )
    console.log(
      '[NFSE_NACIONAL][DEBUG] Chaves aninhadas inventadas: ' +
        (inventados.length ? JSON.stringify(inventados) : 'NENHUMA — payload limpo'),
    )
    return { bloco_tributacao_federal: bloco, chaves_inventadas: inventados }
  } catch (errDebug) {
    console.warn('[NFSE_NACIONAL][DEBUG] Falha no debug do payload:', errDebug)
    return null
  }
}

/**
 * Validação prévia da estrutura do payload da NFS-e Nacional antes do envio
 */
function validarEstruturaNfseNacional(payload) {
  const erros = []
  if (!payload || typeof payload !== 'object') {
    return { valido: false, erros: ['payload vazio'] }
  }

  // cIndOp: obrigatório no infDPS e DEVE ter 6 dígitos da tabela oficial do padrão nacional
  const cIndOpStr = String(payload.codigo_indicador_operacao || '').trim()
  const validCIndOp = ['010103', '020201', '100301', '030101', '040101']
  if (
    !cIndOpStr ||
    cIndOpStr.length !== 6 ||
    (!validCIndOp.includes(cIndOpStr) && !/^\d{6}$/.test(cIndOpStr))
  ) {
    erros.push(
      'codigo_indicador_operacao (cIndOp) ausente ou inválido ("' +
        cIndOpStr +
        '") — obrigatório 6 dígitos da tabela oficial nacional (010103, 020201 ou 100301)',
    )
  }

  // Filhos obrigatórios do bloco <trib> (IBS/CBS + PIS/COFINS)
  if (!payload.ibs_cbs_situacao_tributaria || payload.ibs_cbs_situacao_tributaria === '000') {
    erros.push('ibs_cbs_situacao_tributaria ausente ou "000" (usar "400")')
  }
  if (!payload.ibs_cbs_classificacao_tributaria) {
    erros.push('ibs_cbs_classificacao_tributaria (cClassTrib) ausente')
  }
  if (!payload.situacao_tributaria_pis_cofins) {
    erros.push('situacao_tributaria_pis_cofins ausente')
  }
  if (payload.finalidade_emissao === undefined || payload.finalidade_emissao === null) {
    erros.push('finalidade_emissao (finNFSe) ausente')
  }
  if (payload.consumidor_final === undefined || payload.consumidor_final === null) {
    erros.push('consumidor_final (indFinal) ausente')
  }

  // totTrib é OBRIGATÓRIO dentro de <trib>
  if (!payload.informar_valor_total_tributos) {
    erros.push('informar_valor_total_tributos (totTrib) ausente — o bloco <trib> exige <totTrib>')
  }
  if (payload.valor_total_tributos === undefined || payload.valor_total_tributos === null) {
    erros.push('valor_total_tributos (vTotTrib) ausente')
  }

  // Chaves aninhadas proibidas/redundantes ou legadas municipais que quebram o schema da Focus
  const chavesProibidas = [
    'trib',
    'trib_fed',
    'tribFed',
    'tot_trib',
    'totTrib',
    'indTotTrib',
    'valores',
    'servico',
    'valor_servico',
    'aliquota_servico',
  ]
  const inventadas = chavesProibidas.filter((k) => Object.prototype.hasOwnProperty.call(payload, k))
  if (payload.servico && typeof payload.servico === 'object') {
    chavesProibidas.forEach((k) => {
      if (Object.prototype.hasOwnProperty.call(payload.servico, k)) inventadas.push('servico.' + k)
    })
  }
  if (payload.valores && typeof payload.valores === 'object') {
    inventadas.push('valores')
  }
  if (inventadas.length > 0) {
    erros.push(
      'Chaves aninhadas ou conflitantes proibidas no padrão nacional: ' + inventadas.join(', '),
    )
  }

  // Garantir que valor_servicos está presente
  if (payload.valor_servicos === undefined || payload.valor_servicos === null) {
    erros.push('valor_servicos obrigatório no padrão nacional')
  }

  // Validação estrita da ORDEM dos elementos XSD (vServPrest antes de trib)
  const valOrdem = validarOrdemElementosNfseNacional(payload)
  if (!valOrdem.valido && Array.isArray(valOrdem.erros)) {
    for (var vo = 0; vo < valOrdem.erros.length; vo++) {
      erros.push(valOrdem.erros[vo])
    }
  }

  if (erros.length > 0) {
    console.error('[NFSE_NACIONAL][VALIDACAO] ESTRUTURA INVÁLIDA: ' + erros.join('; '))
    return { valido: false, erros: erros, ordem_audit: valOrdem.audit }
  }
  console.log('[NFSE_NACIONAL][VALIDACAO] Estrutura OK — payload aprovado para envio.')
  return { valido: true, erros: [], ordem_audit: valOrdem.audit }
}

// Exportação global para consumo seguro em todos os callbacks dos hooks do PocketBase JSVM
var __libNfseNacional = {
  cleanDigits: cleanDigitsNfse,
  ORDEM_CANONICA_NFSEN: ORDEM_CANONICA_NFSEN,
  ordenarPayloadNfseNacional: ordenarPayloadNfseNacional,
  validarOrdemElementosNfseNacional: validarOrdemElementosNfseNacional,
  sanitizarPayloadNfseNacional: sanitizarPayloadNfseNacional,
  buildNfseNacionalTributoCampos: buildNfseNacionalTributoCampos,
  resolverCIndOpNfseNacional: resolverCIndOpNfseNacional,
  debugNfseNacionalPayload: debugNfseNacionalPayload,
  validarEstruturaNfseNacional: validarEstruturaNfseNacional,
}

if (typeof globalThis !== 'undefined') {
  globalThis.__libNfseNacional = __libNfseNacional
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = __libNfseNacional
}
