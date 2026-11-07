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

  if (erros.length > 0) {
    console.error('[NFSE_NACIONAL][VALIDACAO] ESTRUTURA INVÁLIDA: ' + erros.join('; '))
    return { valido: false, erros: erros }
  }
  console.log('[NFSE_NACIONAL][VALIDACAO] Estrutura OK — payload aprovado para envio.')
  return { valido: true, erros: [] }
}

// Exportação global para consumo seguro em todos os callbacks dos hooks do PocketBase JSVM
var __libNfseNacional = {
  cleanDigits: cleanDigitsNfse,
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
