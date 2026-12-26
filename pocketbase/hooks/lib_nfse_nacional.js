// pocketbase/hooks/lib_nfse_nacional.js
// =============================================================================
// MÓDULO CANÔNICO NFS-e NACIONAL (PADRÃO DPS / FOCUS NFe /v2/nfsen)
// =============================================================================
// A API Focus NFe /v2/nfsen recebe estritamente CAMPOS PLANOS em JSON
// (conforme documentação oficial https://campos.focusnfe.com.br/nfse_nacional/EmissaoDPSXml.html)
// e a própria Focus monta o XML da DPS Nacional.
// Blocos aninhados como 'prestador', 'tomador', 'servico', 'valores', 'trib', 'tribFed', 'totTrib'
// são ignorados ou provocam montagem defeituosa do XML na SEFAZ.
//
// Este módulo centraliza:
// 1. Sanitização estrita para campos planos (removendo blocos aninhados);
// 2. Validação rigorosa de PRESENÇA E FORMATO dos campos obrigatórios planos;
// 3. Montagem dos campos planos de tributação federal (IBS, CBS, PIS/COFINS, cIndOp, totTrib);
// 4. Ordenação canônica amigável para debug e inspeção;
// 5. Guarda pré-transmissão.
// =============================================================================

function cleanDigitsNfse(val) {
  if (!val) return ''
  return String(val).replace(/\D/g, '')
}

/**
 * Lista canônica de campos planos da NFS-e Nacional para inspeção/ordenação
 */
var CAMPOS_PLANOS_NFSEN = [
  // 1. Identificação / DPS
  'data_emissao',
  'data_competencia',
  'serie_dps',
  'numero_dps',
  'numero_rps',
  'serie_rps',
  'emitente_dps',
  'natureza_operacao',
  'codigo_opcao_simples_nacional',
  'optante_simples_nacional',
  'regime_especial_tributacao',
  'regime_tributario_simples_nacional',
  'reg_ap_trib_sn',
  'incentivador_cultural',

  // 2. Prestador (Planos)
  'codigo_municipio_emissora',
  'cnpj_prestador',
  'inscricao_municipal_prestador',

  // 3. Tomador (Planos)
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

  // 4. Serviço e Prestação (Planos)
  'codigo_municipio_prestacao',
  'codigo_tributacao_nacional_iss',
  'codigo_nbs',
  'item_lista_servico',
  'codigo_tributacao_municipal_iss',
  'descricao_servico',
  'codigo_indicador_operacao',
  'finalidade_emissao',
  'consumidor_final',
  'indicador_destinatario',

  // 5. Valores e ISS (Planos)
  'valor_servico',
  'valor_servicos',
  'aliquota_iss',
  'valor_iss',
  'aliquota_simples',
  // GUARDA E0592 (v0.0.588): tipo_imunidade/codigo_imunidade SÓ quando tributacao_iss=2
  'tipo_imunidade',
  'codigo_imunidade',
  'tributacao_iss',
  'tipo_retencao_iss',
  'iss_retido',
  // Retenção de ISS (aplicação MANUAL por nota — decisão do usuário):
  // iss_retido: 1 = Não Retido (padrão/atual), 2 = Retido pelo Tomador
  'aliquota_iss_retida',
  'base_calculo_iss_retida',
  'valor_iss_retido',

  // 6. Tributação Federal e Reforma Tributária (Planos)
  'ibs_cbs_classificacao_tributaria',
  'ibs_cbs_situacao_tributaria',
  'situacao_tributaria_pis_cofins',
  'valor_total_tributos_federais',
  'valor_total_tributos_estaduais',
  'valor_total_tributos_municipais',
  'percentual_total_tributos_federais',
  // totTrib (XSD: CHOICE com EXATAMENTE UM filho). Para ME/EPP do Simples Nacional o
  // filho OBRIGATÓRIO é pTotTribSN (campo plano percentual_total_tributos_simples_nacional,
  // percentual único da alíquota do Simples). indTotTrib NUNCA pode ser informado
  // para ME/EPP (rejeição E0712 do Ambiente Nacional).
  'indicador_total_tributacao',
]

/**
 * Organiza amigavelmente as chaves do payload plano
 */
function ordenarPayloadNfseNacional(payload) {
  if (!payload || typeof payload !== 'object') return payload
  var ordenado = {}
  for (var i = 0; i < CAMPOS_PLANOS_NFSEN.length; i++) {
    var k = CAMPOS_PLANOS_NFSEN[i]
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

/**
 * Validador de compatibilidade: em JSON plano a ordem física de chaves não afeta o XSD SEFAZ
 * (a Focus monta o XML). Mantido para não quebrar chamadores legados.
 */
function validarOrdemElementosNfseNacional(payload) {
  return {
    valido: true,
    erros: [],
    audit: {
      modo: 'campos_planos_focus',
      chaves: payload && typeof payload === 'object' ? Object.keys(payload) : [],
    },
  }
}

/**
 * Fonte única da estrutura do grupo totTrib (E0712, v0.0.572):
 * totTrib PRESENTE com filho ÚNICO pTotTribSN = percentual da alíquota efetiva do
 * Simples Nacional (campo plano percentual_total_tributos_simples_nacional).
 * indTotTrib NUNCA é informado para ME/EPP (rejeição E0712: "Para ME/EPP o indicador
 * de informação de valor total de tributos não pode ser informado").
 * Fontes: TOTVS 38323511043223, NDD rejeicao-e0712, Tecnospeed 43191199309591.
 */
function aplicarTotTribPctSimplesNfseNacional(payload, aliquotaSimplesPct) {
  var pct = Number(aliquotaSimplesPct)
  if (payload && typeof payload === 'object' && !isNaN(pct) && pct > 0) {
    payload.percentual_total_tributos_simples_nacional = Math.round(pct * 100) / 100
  }
  return payload
}

/**
 * Sanitiza o payload garantindo 100% de campos planos e eliminando
 * blocos aninhados que causam perda de dados ou recusa no Focus NFe.
 */
function sanitizarPayloadNfseNacional(payload) {
  if (!payload || typeof payload !== 'object') return payload
  delete payload.servico
  delete payload.valores
  delete payload.trib
  delete payload.trib_fed
  delete payload.tribFed
  delete payload.tot_trib
  delete payload.totTrib
  delete payload.totTribSN
  delete payload.tot_trib_sn
  delete payload.indTotTrib
  delete payload.informar_valor_total_tributos
  delete payload.valor_total_tributos
  delete payload.indicador_total_tributos
  delete payload.prestador
  delete payload.tomador
  // REGRA E0712: para emitente Simples Nacional (opSimpNac=3), totTrib leva pTotTribSN
  // (percentual_total_tributos_simples_nacional) e indTotTrib (indicador_total_tributacao)
  // é PROIBIDO. Removemos tributos federais e IBS/CBS não aplicáveis, mantendo percentual_total_tributos_simples_nacional.
  // FIX E0160 (v0.0.828): canoniza a situação perante o Simples Nacional (opSimpNac) da DPS.
  // A emitente (RD ENGENHARIA E SEGURANÇA, CNPJ 34.324.237/0001-40) é OPTANTE do Simples
  // Nacional e NÃO é MEI segundo o cadastro oficial da Receita (BrasilAPI:
  // opcao_pelo_simples=true, opcao_pelo_mei=false). No leiaute Focus /v2/nfsen o campo que
  // carrega o opSimpNac da DPS é codigo_opcao_simples_nacional (1=Não Optante, 2=MEI,
  // 3=Optante ME/SME); o nome legado optante_simples_nacional (padrão ABRASF) não é
  // suficiente. Quando o campo oficial falta, a DPS sai com opSimpNac=1 (Não Optante) e a
  // SEFAZ rejeita com E0160 ("situação perante o Simples Nacional... não está de acordo com
  // o cadastro"). Canonizado AQUI — ponto único por onde passam a emissão inicial e o
  // "Tentar Novamente" — para valer para toda competência.
  payload.optante_simples_nacional = '3'
  payload.codigo_opcao_simples_nacional = '3'
  console.log(
    '[NFSEN][SIMPLES] opSimpNac canonizado para 3 (Optante ME/SME): optante_simples_nacional=' +
      payload.optante_simples_nacional +
      ' codigo_opcao_simples_nacional=' +
      payload.codigo_opcao_simples_nacional,
  )
  var isOptanteSimplesSanitize = true
  if (isOptanteSimplesSanitize) {
    delete payload.indicador_total_tributacao
    if (!payload.percentual_total_tributos_simples_nacional) {
      payload.percentual_total_tributos_simples_nacional = 2.0
    }
  } else {
    delete payload.percentual_total_tributos_simples_nacional
  }
  delete payload.percentual_total_tributos_federais
  delete payload.percentual_total_tributos_estaduais
  delete payload.percentual_total_tributos_municipais
  delete payload.valor_total_tributos_federais
  delete payload.valor_total_tributos_estaduais
  delete payload.valor_total_tributos_municipais
  delete payload.ibs_cbs_classificacao_tributaria
  delete payload.ibs_cbs_situacao_tributaria
  delete payload.codigo_nbs
  // FIX cTribNac (v0.0.1178): o XSD da NFS-e Nacional EXIGE o ELEMENTO cTribNac
  // PRESENTE no XML (pode ir VAZIO — NFS-047 mesma natureza autorizada assim).
  // Recusa real da REC-171 (erro_validacao_schema 44:0 "xDescServ: This element
  // is not expected. Expected is cTribNac"): sem o campo no payload a Focus NÃO
  // monta o elemento. Garantido aqui — ponto único por onde passam a emissão
  // inicial e o "Tentar Novamente". NUNCA derivado/inventado do grupo LC 116.
  payload.codigo_tributacao_nacional_iss =
    typeof payload.codigo_tributacao_nacional_iss === 'string'
      ? payload.codigo_tributacao_nacional_iss
      : String(payload.codigo_tributacao_nacional_iss || '')
  // GUARDA E0592 (v0.0.588): campo de imunidade só existe quando tributacao_iss = 2
  if (String(payload.tributacao_iss) !== '2') {
    delete payload.tipo_imunidade
    delete payload.codigo_imunidade
  }

  // 2. Sincroniza campos essenciais de valor (valor_servico e valor_servicos)
  var valNum = 0
  if (payload.valor_servico !== undefined && payload.valor_servico !== null) {
    valNum = parseFloat(payload.valor_servico) || 0
  } else if (payload.valor_servicos !== undefined && payload.valor_servicos !== null) {
    valNum = parseFloat(payload.valor_servicos) || 0
  }
  if (valNum > 0) {
    payload.valor_servico = parseFloat(valNum.toFixed(2))
    payload.valor_servicos = parseFloat(valNum.toFixed(2))
  }

  // 3. Garantir identificação da DPS
  if (!payload.emitente_dps) {
    payload.emitente_dps = 1
  }
  if (!payload.natureza_operacao) {
    payload.natureza_operacao = '1'
  }
  if (
    payload.regime_especial_tributacao === undefined ||
    payload.regime_especial_tributacao === null
  ) {
    payload.regime_especial_tributacao = 0
  }

  // 4. Garantir presença e formato dos campos planos obrigatórios de tributos federais
  if (payload.indicador_destinatario === undefined || payload.indicador_destinatario === null) {
    // indDest: 0 = O destinatário é o próprio tomador/adquirente (tomador=adquirente=destinatário).
    // Se indDest=1 for enviado sem um grupo separado de destinatário (<Destinatario>), a SEFAZ rejeita com E0910:
    // "É obrigatório informar o destinatário quando o indicador do destinatário for igual a um (indDest = 1)".
    payload.indicador_destinatario = 0
  }
  // GUARDA 7220 INCONDICIONAL (v0.0.567): os campos valor_total_tributos_* NÃO são
  // re-adicionados aqui. A Focus monta <totTrib>/IBSTot/totTribSN a partir deles e o
  // XSD oficial rejeita totTribSN com erro 7220 para emitente Simples Nacional —
  // o grupo inteiro permanece removido (deletado no início desta função), SEMPRE.

  if (!payload.finalidade_emissao) {
    payload.finalidade_emissao = '0'
  }
  if (payload.consumidor_final === undefined || payload.consumidor_final === null) {
    payload.consumidor_final = 0
  }
  // 4.1 Simples Nacional e Reforma Tributária (IBS/CBS):
  // Para optantes pelo Simples Nacional (opSimpNac !== '1'), o grupo IBS/CBS é opcional no regime de transição.
  // Declarar qualquer informação de IBS/CBS exige código NBS válido na DPS (SEFAZ E0322).
  // Quando o emitente é Simples Nacional, NENHUMA tag do grupo IBS/CBS pode permanecer no XML
  // (nem vazia, nem zerada): a Focus monta totTrib/IBSTot/totTribSN a partir de
  // percentual_total_tributos_simples_nacional (pTotTribSN), e o XSD oficial rejeita o elemento
  // totTribSN com o erro 7220 (error_validacao_schema) "Element totTribSN: This element is not
  // expected" — v0.0.563. Por isso o grupo inteiro totTrib/IBSTot é removido (campos
  // percentual_total_tributos_* também são excluídos: sem IBS/CBS o grupo totTrib é opcional).
  // GUARDA 7220 INCONDICIONAL (v0.0.566): a limpeza do grupo totTrib/IBSTot/IBS-CBS/
  // cNBS já rodou no INÍCIO desta função, para TODO payload, SEM depender da
  // detecção do regime do emitente (o emitente do sistema é Simples Nacional,
  // opSimpNac=3; a Focus monta totTribSN a partir destes campos planos e o XSD
  // rejeita com erro 7220 — nenhum deles pode permanecer, nem para detecção
  // falha de regime nem para variação de montagem).
  // Para NÃO optantes do Simples (Lucro Real/Presumido), os campos IBS/CBS são
  // re-adicionados adiante a partir de fiscal_settings (bloco `else` abaixo).
  var isOptanteSimples = true

  if (isOptanteSimples) {
    // (GUARDA 7220 v0.0.566) o grupo já foi removido inteiro no início desta função —
    // nada a fazer aqui além de NÃO re-adicionar nada do grupo IBS/CBS/totTrib.
  } else if (payload.ibs_cbs_classificacao_tributaria) {
    // Apenas para não optantes do Simples Nacional (Lucro Real / Presumido)
    var cClassAtual = cleanDigitsNfse(payload.ibs_cbs_classificacao_tributaria)
    if (cClassAtual.length !== 6 || cClassAtual === '62000010' || cClassAtual === '620000') {
      payload.ibs_cbs_classificacao_tributaria = '000001'
    } else {
      payload.ibs_cbs_classificacao_tributaria = cClassAtual
    }

    if (!payload.ibs_cbs_situacao_tributaria) {
      // Para cClassTrib='000001' (tributação integral IBS/CBS), o CST correspondente é '000'.
      // A regra da LC 214 / SEFAZ E0959 exige que os 3 primeiros dígitos do cClassTrib sejam iguais ao CST.
      var cClass3 = String(payload.ibs_cbs_classificacao_tributaria || '').substring(0, 3)
      payload.ibs_cbs_situacao_tributaria = cClass3 && cClass3.length === 3 ? cClass3 : '000'
    } else {
      payload.ibs_cbs_situacao_tributaria = cleanDigitsNfse(payload.ibs_cbs_situacao_tributaria)
        .padStart(3, '0')
        .slice(-3)
    }
  }
  if (!payload.situacao_tributaria_pis_cofins) {
    payload.situacao_tributaria_pis_cofins = '01'
  }
  if (!payload.codigo_indicador_operacao) {
    payload.codigo_indicador_operacao = '100301'
  }
  if (
    !payload.codigo_indicador_operacao ||
    String(payload.codigo_indicador_operacao).length !== 6
  ) {
    payload.codigo_indicador_operacao = '100301'
  }
  if (!payload.tributacao_iss) {
    payload.tributacao_iss = 1
  }

  // REGRA E0712: última varredura antes de devolver.
  // Para ME/EPP do Simples Nacional, percentual_total_tributos_simples_nacional é
  // PRESERVADO e indicador_total_tributacao é REMOVIDO.
  var proibidas7220 = [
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
  if (isOptanteSimplesSanitize) {
    proibidas7220.push('indicador_total_tributacao')
  } else {
    proibidas7220.push('percentual_total_tributos_simples_nacional')
  }
  for (var g = 0; g < proibidas7220.length; g++) delete payload[proibidas7220[g]]

  ordenarPayloadNfseNacional(payload)
  return payload
}

/**
 * REGRA E0712 / Simples Nacional (v0.0.573): varredura FINAL do payload, logo antes da
 * transmissão. Remove sempre chaves aninhadas e tributos não aplicáveis.
 * Para ME/EPP do Simples Nacional (opSimpNac=3):
 * O grupo totTrib exige o filho ÚNICO pTotTribSN (percentual_total_tributos_simples_nacional).
 * indTotTrib (indicador_total_tributacao) NUNCA pode ser informado (rejeição E0712).
 * Retorna a lista de chaves proibidas que estavam presentes ANTES da limpeza.
 */
function removerGrupoTotTribIbsCbsNfseNacional(payload) {
  if (!payload || typeof payload !== 'object') return []
  var proibidas7220 = [
    'totTrib',
    'tot_trib',
    'totTribSN',
    'tot_trib_sn',
    'IBSTot',
    'ibsTot',
    'indTotTrib',
    'indicador_total_tributacao',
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
  // GUARDA E0592 (v0.0.588): campo de imunidade só existe quando tributacao_iss = 2.
  if (String(payload.tributacao_iss) !== '2') {
    delete payload.codigo_imunidade
    delete payload.tipo_imunidade
  }
  var presentes = []
  for (var i = 0; i < proibidas7220.length; i++) {
    if (Object.prototype.hasOwnProperty.call(payload, proibidas7220[i])) {
      presentes.push(proibidas7220[i])
      delete payload[proibidas7220[i]]
    }
  }
  var isSimples =
    String(payload.optante_simples_nacional) !== '1' ||
    String(payload.codigo_opcao_simples_nacional || '') === '3'
  if (isSimples) {
    delete payload.indicador_total_tributacao
    if (!payload.percentual_total_tributos_simples_nacional) {
      payload.percentual_total_tributos_simples_nacional = 2.0
    }
  } else {
    delete payload.percentual_total_tributos_simples_nacional
    payload.indicador_total_tributacao = 0
  }
  return presentes
}

/**
 * Monta os campos PLANOS de tributos federais e Reforma Tributária (IBS, CBS, PIS/COFINS)
 */
function buildNfseNacionalTributoCampos(fs, cs, opSimpNacEnum) {
  var isOptanteSimples = String(opSimpNacEnum) !== '1'
  var cstPisCofins = ''
  try {
    if (fs) cstPisCofins = fs.getString('situacao_tributaria_pis_cofins') || ''
    if (cs && !cstPisCofins) cstPisCofins = cs.getString('situacao_tributaria_pis_cofins') || ''
  } catch (_) {}

  var cstPisClean = cleanDigitsNfse(cstPisCofins)

  var camposTrib = {
    situacao_tributaria_pis_cofins:
      cstPisClean.length >= 2 && cstPisClean.length <= 3 ? cstPisClean : '01',
    finalidade_emissao: '0',
    consumidor_final: 0,
    indicador_destinatario: 0,
    codigo_indicador_operacao: '100301',
    // REGRA E0712: Para ME/EPP do Simples Nacional, totTrib leva pTotTribSN (percentual_total_tributos_simples_nacional)
    // e NUNCA indTotTrib (indicador_total_tributacao).
  }

  if (isOptanteSimples) {
    // Para ME/EPP optante pelo Simples Nacional (RD Engenharia e Segurança):
    // totTrib PRESENTE com filho ÚNICO pTotTribSN (percentual_total_tributos_simples_nacional = 2.0).
    // indTotTrib NUNCA é informado (E0712).
    camposTrib.percentual_total_tributos_simples_nacional = 2.0
  } else {
    // Apenas para NÃO optantes (Lucro Presumido / Lucro Real):
    camposTrib.indicador_total_tributacao = 0
    var cClassTrib = ''
    var cstIbsCbs = ''
    try {
      if (fs) {
        cClassTrib =
          fs.getString('c_class_trib_nf') ||
          fs.getString('codigo_classificacao_tributaria_federal') ||
          ''
        cstIbsCbs = fs.getString('ibs_cbs_situacao_tributaria') || ''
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
      }
    } catch (_) {}

    var cClassClean = cleanDigitsNfse(cClassTrib)
    var cstIbsClean = cleanDigitsNfse(cstIbsCbs)

    var cClassFinal = '000001'
    if (cClassClean.length === 6 && cClassClean !== '62000010' && cClassClean !== '620000') {
      cClassFinal = cClassClean
    }

    var cstIbsFinal = '000'
    if (cstIbsClean.length >= 1 && cstIbsClean.length <= 3) {
      cstIbsFinal = cstIbsClean.padStart(3, '0')
    } else {
      var cClassPref = cClassFinal.substring(0, 3)
      cstIbsFinal = cClassPref.length === 3 ? cClassPref : '000'
    }

    camposTrib.ibs_cbs_classificacao_tributaria = cClassFinal
    camposTrib.ibs_cbs_situacao_tributaria = cstIbsFinal
    camposTrib.codigo_nbs = resolverCodigoNbsNfseNacional('', '', '100301')
  }

  return camposTrib
}

/**
 * REGRA E0712 / Simples Nacional (v0.0.573): valida o grupo totTrib no payload plano.
 * O XSD oficial (leiaute ADN gov.br, NFS-e Nacional v1.01) exige dentro de
 * DPS/infDPS/valores/trib o grupo totTrib OBRIGATÓRIO, CHOICE com EXATAMENTE UM filho.
 * Para ME/EPP do Simples Nacional (opSimpNac=3):
 * - Filho OBRIGATÓRIO: pTotTribSN (campo plano percentual_total_tributos_simples_nacional > 0).
 * - Filho PROIBIDO: indTotTrib (indicador_total_tributacao não pode ser informado — SEFAZ E0712).
 * Retorna a lista de problemas encontrados (vazia = payload ok).
 */
function detectarTotTribVazioNfseNacional(payload) {
  var problemas = []
  if (!payload || typeof payload !== 'object') return problemas

  var isSimples =
    String(payload.optante_simples_nacional) !== '1' ||
    String(payload.codigo_opcao_simples_nacional || '') === '3'

  if (isSimples) {
    // 1. totTrib deve existir com filho único pTotTribSN (número > 0)
    var pctSN = Number(payload.percentual_total_tributos_simples_nacional)
    if (isNaN(pctSN) || pctSN <= 0) {
      problemas.push(
        'totTrib ausente: percentual_total_tributos_simples_nacional (pTotTribSN) não informado — o XSD exige totTrib com exatamente um filho (erro 5103)',
      )
    }
    // 2. indTotTrib é PROIBIDO para ME/EPP (rejeição E0712)
    if (
      payload.indicador_total_tributacao !== undefined &&
      payload.indicador_total_tributacao !== null &&
      payload.indicador_total_tributacao !== ''
    ) {
      problemas.push('totTrib inválido: para ME/EPP indTotTrib NUNCA pode ser informado (E0712)')
    }
  } else {
    var ind = payload.indicador_total_tributacao
    if (ind === undefined || ind === null || ind === '') {
      problemas.push(
        'totTrib ausente: indicador_total_tributacao (indTotTrib) não informado — o XSD exige totTrib com exatamente um filho (erro 5103)',
      )
    } else if (Number(ind) !== 0) {
      problemas.push(
        'totTrib inválido: indicador_total_tributacao (indTotTrib) deve ser 0 (número), recebido: ' +
          JSON.stringify(ind),
      )
    }
  }

  // 3. NENHUM outro filho do grupo totTrib pode existir (CHOICE: exatamente UM filho)
  var outrosFilhos = [
    'totTrib',
    'tot_trib',
    'totTribSN',
    'tot_trib_sn',
    'IBSTot',
    'ibsTot',
    'valor_total_tributos',
    'valor_total_tributos_federais',
    'valor_total_tributos_estaduais',
    'valor_total_tributos_municipais',
    'percentual_total_tributos_federais',
    'percentual_total_tributos_estaduais',
    'percentual_total_tributos_municipais',
    'informar_valor_total_tributos',
    'indicador_total_tributos',
  ]
  if (!isSimples) {
    outrosFilhos.push('percentual_total_tributos_simples_nacional')
  }
  for (var i = 0; i < outrosFilhos.length; i++) {
    if (Object.prototype.hasOwnProperty.call(payload, outrosFilhos[i])) {
      problemas.push(
        'totTrib com filho extra proibido: ' +
          outrosFilhos[i] +
          ' (a CHOICE do XSD aceita somente exatamente um filho)',
      )
    }
  }
  return problemas
}

/**
 * Resolução do código de indicador da operação (cIndOp) com 6 dígitos da tabela oficial
 */
function resolverCIndOpNfseNacional(discriminacao) {
  var cIndOpServico = '100301'
  var descrLower = String(discriminacao || '').toLowerCase()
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
 * Inspetor / debug do payload plano da NFS-e Nacional
 */
function debugNfseNacionalPayload(payload) {
  try {
    if (!payload || typeof payload !== 'object') return null
    var chavesProibidas = [
      'trib',
      'trib_fed',
      'tribFed',
      'tot_trib',
      'totTrib',
      'indTotTrib',
      'valores',
      'servico',
      'prestador',
      'tomador',
      'informar_valor_total_tributos',
      'valor_total_tributos',
      'indicador_total_tributos',
    ]
    var isSimplesDebug =
      String(payload.optante_simples_nacional) !== '1' ||
      String(payload.codigo_opcao_simples_nacional || '') === '3'
    if (isSimplesDebug) {
      chavesProibidas.push('indicador_total_tributacao')
    }
    var inventados = chavesProibidas.filter(function (k) {
      return Object.prototype.hasOwnProperty.call(payload, k)
    })
    console.log(
      '[NFSE_NACIONAL][DEBUG] Payload plano: ' +
        JSON.stringify({
          data_emissao: payload.data_emissao,
          serie_dps: payload.serie_dps,
          numero_dps: payload.numero_dps,
          valor_servico: payload.valor_servico,
          codigo_tributacao_nacional_iss: payload.codigo_tributacao_nacional_iss,
          tributacao_iss: payload.tributacao_iss,
          cnpj_prestador: payload.cnpj_prestador,
          cnpj_tomador: payload.cnpj_tomador || payload.cpf_tomador,
          codigo_municipio_prestacao: payload.codigo_municipio_prestacao,
        }),
    )
    console.log(
      '[NFSE_NACIONAL][DEBUG] Chaves aninhadas proibidas: ' +
        (inventados.length ? JSON.stringify(inventados) : 'NENHUMA — payload 100% plano'),
    )
    return { chaves_proibidas: inventados, chaves_presentes: Object.keys(payload) }
  } catch (errDebug) {
    console.warn('[NFSE_NACIONAL][DEBUG] Falha no debug:', errDebug)
    return null
  }
}

/**
 * VALIDAÇÃO ESTRITA DE PRESENÇA E FORMATO DOS CAMPOS PLANOS OBRIGATÓRIOS
 * Conforme https://campos.focusnfe.com.br/nfse_nacional/EmissaoDPSXml.html
 */
function validarEstruturaNfseNacional(payload) {
  var erros = []
  if (!payload || typeof payload !== 'object') {
    return { valido: false, erros: ['Payload vazio'] }
  }

  // 1. Identificação / DPS
  if (!payload.data_emissao) {
    erros.push('data_emissao obrigatória')
  }
  if (!payload.data_competencia) {
    erros.push('data_competencia obrigatória')
  }
  if (!payload.serie_dps && !payload.serie_rps) {
    erros.push('serie_dps obrigatória')
  }
  if (!payload.numero_dps && !payload.numero_rps) {
    erros.push('numero_dps obrigatória')
  }
  if (!payload.codigo_municipio_emissora) {
    erros.push('codigo_municipio_emissora obrigatório (7 dígitos IBGE)')
  } else {
    var cEmi = cleanDigitsNfse(payload.codigo_municipio_emissora)
    if (cEmi.length !== 7) {
      erros.push('codigo_municipio_emissora inválido: deve ter 7 dígitos IBGE')
    }
  }

  // 2. Prestador
  var cnpjPrest = cleanDigitsNfse(payload.cnpj_prestador)
  if (!cnpjPrest || cnpjPrest.length !== 14) {
    erros.push('cnpj_prestador obrigatório com 14 dígitos numéricos')
  }
  if (
    payload.codigo_opcao_simples_nacional === undefined ||
    payload.codigo_opcao_simples_nacional === null
  ) {
    erros.push(
      'codigo_opcao_simples_nacional obrigatório (1=Não Optante, 2=Optante MEI, 3=Optante ME/EPP)',
    )
  }

  // 3. Tomador
  var cnpjTom = cleanDigitsNfse(payload.cnpj_tomador)
  var cpfTom = cleanDigitsNfse(payload.cpf_tomador)
  if (!cnpjTom && !cpfTom) {
    erros.push('Documento do tomador obrigatório (cnpj_tomador ou cpf_tomador)')
  } else if (cnpjTom && cnpjTom.length !== 14) {
    erros.push('cnpj_tomador inválido: deve ter 14 dígitos')
  } else if (cpfTom && cpfTom.length !== 11) {
    erros.push('cpf_tomador inválido: deve ter 11 dígitos')
  }

  if (!payload.razao_social_tomador || !String(payload.razao_social_tomador).trim()) {
    erros.push('razao_social_tomador obrigatória')
  }

  var codMunTom = cleanDigitsNfse(payload.codigo_municipio_tomador)
  if (!codMunTom || codMunTom.length !== 7) {
    erros.push('codigo_municipio_tomador obrigatório com 7 dígitos IBGE')
  }
  var cepTom = cleanDigitsNfse(payload.cep_tomador)
  if (!cepTom || cepTom.length !== 8) {
    erros.push('cep_tomador obrigatório com 8 dígitos numéricos')
  }
  if (!payload.logradouro_tomador || !String(payload.logradouro_tomador).trim()) {
    erros.push('logradouro_tomador obrigatório')
  }
  if (!payload.numero_tomador || !String(payload.numero_tomador).trim()) {
    erros.push('numero_tomador obrigatório')
  }
  if (!payload.bairro_tomador || !String(payload.bairro_tomador).trim()) {
    erros.push('bairro_tomador obrigatório')
  }

  // 4. Serviço e Prestação
  var codMunPrestacao = cleanDigitsNfse(payload.codigo_municipio_prestacao)
  if (!codMunPrestacao || codMunPrestacao.length !== 7) {
    erros.push('codigo_municipio_prestacao obrigatório com 7 dígitos IBGE')
  }
  // GUARDA [PROVA_E0312] (v0.0.1178) — ACHADO NFS-047/NFS-045: a NFS-047 NUNCA foi
  // transmitida (rascunho, provedor=manual). A nota autorizada do mesmo tipo
  // (NFS-045, REC045_SRV_mwwch82c, Salvador 25/11) transmitiu cTribNac COM o código
  // oficial de 6 dígitos do cadastro (14.01.01). "Presente e vazio" no JSON é
  // INSUFICIENTE: a Focus NFe recebe string vazia e NÃO escreve o elemento <cTribNac>
  // no XML — a SEFAZ rejeita com erro_validacao_schema 44:0 "xDescServ: This element
  // is not expected" (REC-171, 25/12 16:45). Derivação do grupo LC 116 é PROIBIDA
  // (padrão NFS-047): o código tem que ser OFICIAL, do cadastro do produto/serviço.
  var cTribNacRaw =
    payload.codigo_tributacao_nacional_iss !== undefined &&
    payload.codigo_tributacao_nacional_iss !== null
      ? String(payload.codigo_tributacao_nacional_iss)
      : ''
  var cTribNacDigits = cleanDigitsNfse(cTribNacRaw)
  if (!cTribNacDigits) {
    erros.push(
      'codigo_tributacao_nacional_iss (cTribNac) vazio — o XSD da NFS-e Nacional exige o ELEMENTO com código oficial de 6 dígitos: a Focus recebe string vazia e NÃO escreve <cTribNac> no XML, e a SEFAZ rejeita (erro_validacao_schema 44:0 xDescServ: This element is not expected — REC-171). Preencha lc116_codigo6 no cadastro do produto com código OFICIAL da tabela (derivação do grupo LC 116 proibida — NFS-047). Candidatos visita técnica: 14.01.01 Lubrificação/limpeza/revisão/conserto/manutenção; 14.02.01 Assistência técnica.',
    )
  } else if (cTribNacDigits.length !== 6 || !/^\d{6}$/.test(cTribNacDigits)) {
    erros.push(
      'codigo_tributacao_nacional_iss (cTribNac) inválido: deve ter 6 dígitos numéricos oficiais (informado: "' +
        cTribNacRaw +
        '")',
    )
  }
  if (!payload.descricao_servico || !String(payload.descricao_servico).trim()) {
    erros.push('descricao_servico obrigatória')
  }

  // 4.1 Indicador do Destinatário (indDest)
  if (payload.indicador_destinatario === undefined || payload.indicador_destinatario === null) {
    erros.push('indicador_destinatario obrigatório no padrão nacional (indDest)')
  } else if (payload.indicador_destinatario !== 0 && payload.indicador_destinatario !== '0') {
    // Alerta / guarda pré-transmissão E0910: se indicador_destinatario === 1 sem cnpj_destinatario/cpf_destinatario
    var hasDestinatarioProprio =
      Boolean(payload.cnpj_destinatario) || Boolean(payload.cpf_destinatario)
    if (!hasDestinatarioProprio) {
      erros.push(
        'indicador_destinatario inválido: se indDest=1, é obrigatório informar cnpj_destinatario ou cpf_destinatario (SEFAZ E0910). Para operações onde o tomador é o próprio destinatário, utilize indicador_destinatario = 0.',
      )
    }
  }

  // 5. Valores
  var valorNum = parseFloat(payload.valor_servico || payload.valor_servicos || 0)
  if (!valorNum || valorNum <= 0) {
    erros.push('valor_servico obrigatório e deve ser maior que zero (R$ 0,00)')
  }
  if (payload.tributacao_iss === undefined || payload.tributacao_iss === null) {
    erros.push('tributacao_iss obrigatória (ex: 1=Tributável no município, 2=Tributável fora)')
  }
  // GUARDA E0592 (v0.0.588): tributacao_iss é o TIPO DE TRIBUTAÇÃO do ISSQN
  // (1 = Operação tributável, 2 = Imunidade) — NUNCA flag de retenção (essa vai em
  // tipo_retencao_iss: 1=não retido, 2=retido pelo tomador, 3=retido pelo intermediário).
  // Casos normais desta empresa: SEMPRE 1. Bloqueia 2 condicional à retenção (E0592).
  if (Number(payload.tributacao_iss) === 2) {
    erros.push(
      'GUARDA E0592: tributacao_iss=2 (Imunidade) enviado em operação tributável — deve ser 1; retenção vai em tipo_retencao_iss',
    )
  }

  // GUARDA E0592 (v0.0.588): o campo de imunidade só pode ser informado quando
  // tributacao_iss = 2 (Imunidade). Em operação tributável (1) nenhum caminho de
  // emissão/simulação pode enviar codigo_imunidade/tipo_imunidade.
  if (
    String(payload.tributacao_iss) !== '2' &&
    (Object.prototype.hasOwnProperty.call(payload, 'codigo_imunidade') ||
      Object.prototype.hasOwnProperty.call(payload, 'tipo_imunidade'))
  ) {
    erros.push(
      'GUARDA E0592: campo de imunidade (codigo_imunidade/tipo_imunidade) enviado com tributacao_iss != 2 — remova-o do payload',
    )
  }

  // 6. Indicador da operação (cIndOp)
  var cIndOpStr = String(payload.codigo_indicador_operacao || '').trim()
  if (!cIndOpStr || cIndOpStr.length !== 6 || !/^\d{6}$/.test(cIndOpStr)) {
    erros.push(
      'codigo_indicador_operacao (cIndOp) ausente ou inválido ("' +
        cIndOpStr +
        '") — obrigatório 6 dígitos numéricos da tabela oficial',
    )
  }

  // 6.1 Código NBS (cNBS) - Exigência obrigatória SEFAZ E0322 quando IBS/CBS são informados
  var declaraIbsCbs =
    Boolean(payload.ibs_cbs_classificacao_tributaria) ||
    Boolean(payload.ibs_cbs_situacao_tributaria)
  if (declaraIbsCbs) {
    var cNbsRaw =
      payload.codigo_nbs !== undefined && payload.codigo_nbs !== null
        ? String(payload.codigo_nbs)
        : ''
    var cNbsDigits = cleanDigitsNfse(cNbsRaw)
    if (!cNbsDigits || cNbsDigits.length !== 9) {
      erros.push(
        'codigo_nbs obrigatório com 9 dígitos numéricos quando há informação de IBS/CBS na DPS (SEFAZ E0322). Informado: "' +
          cNbsRaw +
          '"',
      )
    }
  }

  // 7. Reforma Tributária e totTrib (IBS/CBS e Tributos Totais)
  // 7.1 Classificação Tributária: só valida se IBS/CBS tiver sido declarado (opcional para Simples Nacional)
  if (declaraIbsCbs) {
    var cClassTribStr = String(payload.ibs_cbs_classificacao_tributaria || '').trim()
    if (!cClassTribStr || !/^[0-9]{6}$/.test(cClassTribStr)) {
      erros.push(
        'ibs_cbs_classificacao_tributaria inválida ("' +
          cClassTribStr +
          '") — obrigatório exatamente 6 dígitos numéricos (pattern [0-9]{6}, ex: "000001")',
      )
    } else if (cClassTribStr === '62000010') {
      erros.push(
        'ibs_cbs_classificacao_tributaria não pode ser 62000010 (código legado de 8 dígitos rejeitado pela SEFAZ)',
      )
    }

    // 7.1.1 GUARDA PRÉ-TRANSMISSÃO E0959:
    // "cClassTrib não pertence ao grupo CST indicado" (Reforma Tributária / LC 214)
    // Os 3 PRIMEIROS dígitos do cClassTrib DEVEM ser estritamente iguais ao CST do IBS/CBS (ibs_cbs_situacao_tributaria).
    if (
      payload.ibs_cbs_classificacao_tributaria &&
      payload.ibs_cbs_situacao_tributaria !== undefined &&
      payload.ibs_cbs_situacao_tributaria !== null
    ) {
      var cClassGrupo = cleanDigitsNfse(payload.ibs_cbs_classificacao_tributaria).substring(0, 3)
      var cstIbsNorm = cleanDigitsNfse(payload.ibs_cbs_situacao_tributaria)
        .padStart(3, '0')
        .slice(-3)
      if (cClassGrupo && cstIbsNorm && cClassGrupo !== cstIbsNorm) {
        erros.push(
          'cClassTrib não pertence ao grupo CST indicado (E0959): cClassTrib=' +
            payload.ibs_cbs_classificacao_tributaria +
            ', CST=' +
            payload.ibs_cbs_situacao_tributaria +
            ' (grupo esperado: ' +
            cClassGrupo +
            ', grupo informado: ' +
            cstIbsNorm +
            ')',
        )
      }
    }
  }

  // 7.2 Campos oficiais de totTrib da Focus NFe
  // GUARDA 7220 (v0.0.563): para emitente Simples NENHUM campo do grupo totTrib/IBSTot
  // pode ser enviado (a Focus monta totTribSN -> rejeição 7220 do XSD). Para não optantes,
  // os três campos de valor são aceitos mas nunca obrigatórios (grupo totTrib opcional sem
  // informação de IBS/CBS declarada pelo contribuinte).
  if (declaraIbsCbs) {
    var camposTotTribNum = [
      'valor_total_tributos_federais',
      'valor_total_tributos_estaduais',
      'valor_total_tributos_municipais',
    ]
    for (var tIdx = 0; tIdx < camposTotTribNum.length; tIdx++) {
      var vTot = payload[camposTotTribNum[tIdx]]
      if (vTot !== undefined && vTot !== null && isNaN(Number(vTot))) {
        erros.push(
          camposTotTribNum[tIdx] + ' inválido: deve ser numérico quando informado (grupo totTrib)',
        )
      }
    }
  }

  // 8. Chaves proibidas (aninhadas ou nomes legados não mapeados pela Focus)
  var chavesProibidas = [
    'trib',
    'trib_fed',
    'tribFed',
    'tot_trib',
    'totTrib',
    'indTotTrib',
    'valores',
    'servico',
    'prestador',
    'tomador',
    'informar_valor_total_tributos',
    'valor_total_tributos',
    'indicador_total_tributos',
  ]
  var isOptanteSimplesValidacao =
    String(payload.optante_simples_nacional) !== '1' ||
    String(payload.codigo_opcao_simples_nacional || '') === '3'
  if (isOptanteSimplesValidacao) {
    chavesProibidas.push('indicador_total_tributacao')
  }
  var presentesProibidas = chavesProibidas.filter(function (k) {
    return Object.prototype.hasOwnProperty.call(payload, k)
  })
  if (presentesProibidas.length > 0) {
    erros.push(
      'Payload contém blocos aninhados proibidos na Focus DPS: ' + presentesProibidas.join(', '),
    )
  }

  // 9. GUARDA 55:0 (v0.0.568): totTrib presente mas SEM filho preenchido nunca
  // pode ser transmitido — o XSD do Ambiente Nacional exige IBSTot ou totTribSN
  // dentro de totTrib (erro 55:0 "Missing child element(s)").
  var problemasTotTrib = detectarTotTribVazioNfseNacional(payload)
  for (var pIdx = 0; pIdx < problemasTotTrib.length; pIdx++) {
    erros.push('GUARDA totTrib (55:0/5103): ' + problemasTotTrib[pIdx])
  }

  if (erros.length > 0) {
    console.error('[NFSE_NACIONAL][VALIDACAO] CAMPOS PLANOS INVÁLIDOS: ' + erros.join('; '))
    return { valido: false, erros: erros }
  }

  console.log('[NFSE_NACIONAL][VALIDACAO] Campos planos aprovados com sucesso.')
  return { valido: true, erros: [] }
}

/**
 * Resolve o código NBS (cNBS - 9 dígitos numéricos) a partir do item ou descrição/código do serviço.
 * Tabela oficial NBS 2.0 / Correlação LC 116 / Reforma Tributária:
 * - 14.06 / Instalação de equipamentos / controle de acesso / alarmes / catracas -> 101061300 (1.0106.13.00)
 * - 14.01 / Manutenção de equipamentos de segurança / CFTV / controle de acesso -> 101061300 ou 118023000
 * - 07.02 / Obras de instalação elétrica -> 101061100
 * - 01.07 / Suporte / TI / Software -> 101076000
 * - Padrão para instalação / montagem de equipamentos eletroeletrônicos (catracas/acesso): 101061300
 */
function resolverCodigoNbsNfseNacional(item, discriminacao, codTribNac) {
  if (item && typeof item === 'object') {
    var rawItemNbs =
      item.codigo_nbs ||
      item.nbs ||
      (typeof item.getString === 'function'
        ? item.getString('codigo_nbs') || item.getString('nbs')
        : '')
    var cleanedItem = cleanDigitsNfse(rawItemNbs)
    if (cleanedItem && cleanedItem.length === 9) {
      return cleanedItem
    }
  }

  var dStr = String(discriminacao || '').toLowerCase()
  var cTrib = cleanDigitsNfse(codTribNac || '')

  // Se for código 14.06.01 ou descrição de instalação/catraca/controle de acesso/CFTV
  if (
    cTrib.indexOf('1406') === 0 ||
    dStr.includes('catraca') ||
    dStr.includes('controle de acesso') ||
    dStr.includes('alarme') ||
    dStr.includes('cftv') ||
    dStr.includes('instalação') ||
    dStr.includes('instalacao') ||
    dStr.includes('montagem')
  ) {
    return '101061300' // NBS 1.0106.13.00 (Serviços de instalação de sistemas de segurança/acesso/alarmes)
  }

  // Locação
  if (cTrib.indexOf('0301') === 0 || dStr.includes('locação') || dStr.includes('locacao')) {
    return '101010100'
  }

  // TI / Software / Licenciamento
  if (cTrib.indexOf('0107') === 0 || dStr.includes('software') || dStr.includes('licença')) {
    return '101076000'
  }

  // Fallback padrão homologado para instalação técnica e equipamentos de controle
  return '101061300'
}

var __libNfseNacional = {
  cleanDigits: cleanDigitsNfse,
  CAMPOS_PLANOS_NFSEN: CAMPOS_PLANOS_NFSEN,
  ORDEM_CANONICA_NFSEN: CAMPOS_PLANOS_NFSEN,
  ordenarPayloadNfseNacional: ordenarPayloadNfseNacional,
  validarOrdemElementosNfseNacional: validarOrdemElementosNfseNacional,
  sanitizarPayloadNfseNacional: sanitizarPayloadNfseNacional,
  buildNfseNacionalTributoCampos: buildNfseNacionalTributoCampos,
  resolverCIndOpNfseNacional: resolverCIndOpNfseNacional,
  resolverCodigoNbsNfseNacional: resolverCodigoNbsNfseNacional,
  validarEstruturaNfseNacional: validarEstruturaNfseNacional,
  debugNfseNacionalPayload: debugNfseNacionalPayload,
  removerGrupoTotTribIbsCbsNfseNacional: removerGrupoTotTribIbsCbsNfseNacional,
  detectarTotTribVazioNfseNacional: detectarTotTribVazioNfseNacional,
}
if (typeof globalThis !== 'undefined') {
  globalThis.__libNfseNacional = __libNfseNacional
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = __libNfseNacional
}
