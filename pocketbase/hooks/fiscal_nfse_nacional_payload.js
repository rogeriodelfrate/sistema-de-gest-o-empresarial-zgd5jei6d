// pocketbase/hooks/fiscal_nfse_nacional_payload.js
// Montagem do payload da NFS-e Nacional (Ambiente Nacional / SNNFSe) via Focus NFe /v2/nfsen.
// Fonte: documentação oficial de campos da Focus para NFS-e Nacional (EmissaoDPSXml):
// https://campos.focusnfe.com.br/nfse_nacional/EmissaoDPSXml.html
//
// REFORMA TRIBUTÁRIA (DPS 2.0) — campos PLANOS, com estes nomes EXATOS:
//   ibs_cbs_classificacao_tributaria  (cClassTrib)      — obrigatório, 8 dígitos
//   ibs_cbs_situacao_tributaria       (CST IBS/CBS)     — obrigatório
//   situacao_tributaria_pis_cofins    (CST PIS/COFINS)  — obrigatório
//
// ERRO QUE NÃO SE REPETE: blocos aninhados trib/tribFed/totTrib montados à mão. A Focus
// descarta chaves desconhecidas ao montar o XML, o elemento <trib> nasce VAZIO e a SEFAZ
// rejeita SEMPRE com "[erro_validacao_schema] — Element 'trib': Missing child element(s).
// Expected is one of (tribFed, totTrib)" (v0.0.448–v0.0.451).
//
// REGRA E0712 (SEFIN/Ambiente Nacional): para ME/EPP optante do Simples (opSimpNac='3') o
// indicador de valor total de tributos (totTrib) NÃO pode ser informado — omitido por
// enquadramento. Para não-optante (opSimpNac='1') pode ser informado (campo PLANO
// informar_valor_total_tributos).
//
// GOTCHA (não regredir): campos JSON em hooks voltam de record.get() como bytes brutos
// (JSONRaw) — sempre getString() + JSON.parse.
//
// VÍNCULO ENTRE MÓDULOS (correção do ReferenceError de produção v0.0.452): no JSVM
// (goja) do PocketBase/Skip Cloud a carga tardia via load() de módulo script NÃO reconcilia
// escopos entre pools de VM — funções declaradas neste arquivo não ficam visíveis para os
// callbacks de rota/cron, que lançavam "ReferenceError: buildNfseNacionalTributoCampos is
// not defined" na emissão real. Correção em duas partes:
//   1. ESTE módulo se exporta num self-scope global (globalThis.__fiscalNfseNacionalPayload);
//   2. cada consumidor (route_provider_emit.js, cron_invoices.js) faz FORWARD DECLARATION
//      dereferenceGlobal no topo do próprio callback antes de espalhar os campos PLANOS.
// As funções exportadas usam declaração içada (hoisting) — exportar no topo é seguro.

var DEFAULT_C_CLASS_TRIB_FED = '62000010' // 62000010 — Tributação regular (IBS/CBS)
var DEFAULT_CST_IBS_CBS = '000' // 000 — Tributação integral (CST IBS/CBS)
var DEFAULT_CST_PIS_COFINS = '01' // 01 — Tributação integral (CST PIS/COFINS)

// Export em self-scope global (ponto 1 acima). O objeto é recriado limpo a cada carga para
// não manter referência de uma carga anterior com funções de outro pool de VM.
var __nfseNacionalScope =
  typeof globalThis !== 'undefined' ? globalThis : typeof this !== 'undefined' ? this : null
try {
  if (__nfseNacionalScope) {
    __nfseNacionalScope.__fiscalNfseNacionalPayload = {
      buildNfseNacionalTributoCampos: buildNfseNacionalTributoCampos,
      debugNfseNacionalPayload: debugNfseNacionalPayload,
      exported_at: new Date().toISOString(),
    }
    console.log('[NFSE_NACIONAL][EXPORT] Módulo exportado em globalThis.__fiscalNfseNacionalPayload')
  }
} catch (errExport) {
  console.warn('[NFSE_NACIONAL][EXPORT] Falha ao exportar no self-scope globalThis:', errExport)
}

function sanitizeNfseNacionalConfigValue(value, minDigits, maxDigits) {
  var digits = String(value || '')
    .trim()
    .replace(/\D/g, '')
  if (digits.length >= minDigits && digits.length <= maxDigits) {
    return digits
  }
  return ''
}

// Resolve os três campos PLANOS da Reforma Tributária a partir das configurações
// (fiscal_settings com fallback company_settings). Sem hardcode quando houver config.
function resolveTributosFiscaisNfseNacional(fs, cs) {
  var cClassTrib = ''
  var cstIbsCbs = ''
  var cstPisCofins = ''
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

  return {
    ibs_cbs_classificacao_tributaria:
      sanitizeNfseNacionalConfigValue(cClassTrib, 6, 8) || DEFAULT_C_CLASS_TRIB_FED,
    ibs_cbs_situacao_tributaria:
      sanitizeNfseNacionalConfigValue(cstIbsCbs, 2, 3) || DEFAULT_CST_IBS_CBS,
    situacao_tributaria_pis_cofins:
      sanitizeNfseNacionalConfigValue(cstPisCofins, 2, 3) || DEFAULT_CST_PIS_COFINS,
  }
}

// opSimpNac ('1' não optante; '3' ME/EPP optante do Simples) + regApTribSN (1 = apuração
// normal). Regra do projeto: RD Engenharia é LTDA optante do Simples Nacional (opSimpNac='3').
function resolveOpSimpNacNfseNacional(fs) {
  var regimeTribStr = ''
  try {
    regimeTribStr = (fs ? fs.getString('regime_tributario') : '').toLowerCase()
  } catch (_) {}
  var isSimplesEmpresa =
    regimeTribStr.indexOf('simples') >= 0 || !regimeTribStr || regimeTribStr === '1'
  if (
    !isSimplesEmpresa ||
    regimeTribStr.indexOf('lucro') >= 0 ||
    regimeTribStr.indexOf('real') >= 0 ||
    regimeTribStr.indexOf('presumido') >= 0
  ) {
    return { op_simp_nac: '1', codigo_opcao_simples: 1, regime_tributario_simples: 0 }
  }
  return { op_simp_nac: '3', codigo_opcao_simples: 3, regime_tributario_simples: 1 }
}

// cTribMun: Código de tributação municipal opcional no Padrão Nacional ([0-9]{3}).
// Regra E0313: ME/EPP do Simples NÃO informa — só envia se configurado valor real (≠ '001').
function resolveCtribMunNfseNacional(fs, cs) {
  var rawConfigTribMun = ''
  try {
    rawConfigTribMun = (
      (fs ? fs.getString('codigo_tributacao_municipal') : '') ||
      (cs ? cs.getString('codigo_tributacao_municipal') : '')
    )
      .trim()
      .replace(/\D/g, '')
  } catch (_) {}
  if (rawConfigTribMun && rawConfigTribMun !== '001' && rawConfigTribMun !== '1') {
    if (rawConfigTribMun.length === 3) return rawConfigTribMun
    if (rawConfigTribMun.length > 0 && rawConfigTribMun.length <= 3) {
      return String('00' + rawConfigTribMun).slice(-3)
    }
  }
  return ''
}

// Campos PLANOS do bloco de tributação federal/IBS-CBS, prontos para espalhar no payload.
// E0712: só o não-optante (opSimpNac='1') informa o indicador de valor total de tributos.
function buildNfseNacionalTributoCampos(fs, cs, opSimpNacEnum) {
  var tributos = resolveTributosFiscaisNfseNacional(fs, cs)
  var campos = {
    ibs_cbs_classificacao_tributaria: tributos.ibs_cbs_classificacao_tributaria,
    ibs_cbs_situacao_tributaria: tributos.ibs_cbs_situacao_tributaria,
    situacao_tributaria_pis_cofins: tributos.situacao_tributaria_pis_cofins,
  }
  if (String(opSimpNacEnum) === '1') {
    campos.informar_valor_total_tributos = 1
  }
  return campos
}

// Prova de auditoria: loga o bloco tributário do payload e confirma que NENHUMA chave
// aninhada inventada (trib/tribFed/totTrib) sobreviveu.
function debugNfseNacionalPayload(payload) {
  try {
    var bloco = {
      ibs_cbs_classificacao_tributaria: payload.ibs_cbs_classificacao_tributaria,
      ibs_cbs_situacao_tributaria: payload.ibs_cbs_situacao_tributaria,
      situacao_tributaria_pis_cofins: payload.situacao_tributaria_pis_cofins,
      informar_valor_total_tributos: payload.informar_valor_total_tributos,
      codigo_tributacao_municipal_iss: payload.codigo_tributacao_municipal_iss,
    }
    var chavesProibidas = ['trib', 'trib_fed', 'tribFed', 'tot_trib', 'totTrib', 'indTotTrib']
    var inventados = []
    for (var i = 0; i < chavesProibidas.length; i++) {
      if (Object.prototype.hasOwnProperty.call(payload, chavesProibidas[i])) {
        inventados.push(chavesProibidas[i])
      }
    }
    if (payload.servico && typeof payload.servico === 'object') {
      for (var j = 0; j < chavesProibidas.length; j++) {
        if (Object.prototype.hasOwnProperty.call(payload.servico, chavesProibidas[j])) {
          inventados.push('servico.' + chavesProibidas[j])
        }
      }
    }
    console.log(
      '[NFSE_NACIONAL][DEBUG] Bloco tributação federal (campos PLANOS, doc Focus): ' +
        JSON.stringify(bloco),
    )
    console.log(
      '[NFSE_NACIONAL][DEBUG] Chaves aninhadas inventadas (trib/tribFed/totTrib): ' +
        (inventados.length ? JSON.stringify(inventados) : 'NENHUMA — payload limpo'),
    )
    return { bloco_tributacao_federal: bloco, chaves_inventadas: inventados }
  } catch (errDebug) {
    console.warn('[NFSE_NACIONAL][DEBUG] Falha ao montar debug do payload:', errDebug)
    return null
  }
}

// AUTO-TESTE no load do módulo (logado a cada deploy/restart do backend): prova que os
// campos PLANOS saem corretos e que o bloqueio E0712 funciona sem depender de banco.
// ME/EPP optante ('3') NÃO recebe o indicador de valor total de tributos;
// não-optante ('1') recebe informar_valor_total_tributos = 1 (totTrib na doc Focus).
try {
  var selftestSimples = buildNfseNacionalTributoCampos(null, null, '3')
  var selftestNaoOptante = buildNfseNacionalTributoCampos(null, null, '1')
  console.log(
    '[NFSE_NACIONAL][SELFTEST] opSimpNac=3 (ME/EPP, totTrib omitido): ' +
      JSON.stringify(selftestSimples),
  )
  console.log(
    '[NFSE_NACIONAL][SELFTEST] opSimpNac=1 (não-optante, totTrib=informar_valor_total_tributos=1): ' +
      JSON.stringify(selftestNaoOptante),
  )
} catch (errSelftest) {
  console.warn('[NFSE_NACIONAL][SELFTEST] Falha no auto-teste:', errSelftest)
}

// Export RE executado por último: garante que o self-scope recebe as referências finais das
// funções (redundante com o export do topo, mas protege contra ambientes sem hoisting).
try {
  if (__nfseNacionalScope && __nfseNacionalScope.__fiscalNfseNacionalPayload) {
    __nfseNacionalScope.__fiscalNfseNacionalPayload.buildNfseNacionalTributoCampos =
      buildNfseNacionalTributoCampos
    __nfseNacionalScope.__fiscalNfseNacionalPayload.debugNfseNacionalPayload =
      debugNfseNacionalPayload
  }
} catch (errExport2) {
  console.warn('[NFSE_NACIONAL][EXPORT] Falha no export final:', errExport2)
}
