// pocketbase/hooks/lib_nfse_guarda_7220.js
// =============================================================================
// LIMPEZA INCONDICIONAL DO GRUPO totTrib/IBSTot/totTribSN — REJEIÇÃO SEFAZ 7220
// =============================================================================
// A Focus NFe monta o XML da DPS Nacional a partir de campos PLANOS. Para emitente
// OPTANTE do Simples Nacional (opSimpNac !== '1'), NENHUM campo do grupo
// totTrib/IBSTot (nem o grupo IBS/CBS, nem cNBS) pode chegar ao payload:
//   - percentual_total_tributos_simples_nacional -> <totTribSN> rejeitado pelo XSD
//     com erro 7220 ("Element totTribSN: This element is not expected") — v0.0.563;
//   - valor_total_tributos_federais/estaduais/municipais -> geram <totTrib>/IBSTot;
//   - codigo_nbs só existe para declarar item NBS de IBS/CBS (E0322) — sem IBS/CBS
//     declarado não há o que informar.
//
// ESTA LIMPEZA É INCONDICIONAL: NÃO depende de globalThis.__libNfseNacional nem de
// nenhum import/carregamento de lib que possa falhar silenciosamente. Qualquer
// arquivo que faça load() desta lib recebe a função no escopo global do JSVM.
// =============================================================================
function limparCamposProibidosSimplesNfseNacional(payload) {
  if (!payload || typeof payload !== 'object') return payload
  var chavesProibidas = [
    'totTrib',
    'tot_trib',
    'totTribSN',
    'tot_trib_sn',
    'totTribFederal',
    'IBSTot',
    'ibsTot',
    'percentual_total_tributos_simples_nacional',
    'percentual_total_tributos_federais',
    'percentual_total_tributos_estaduais',
    'percentual_total_tributos_municipais',
    'valor_total_tributos_federais',
    'valor_total_tributos_estaduais',
    'valor_total_tributos_municipais',
    'valor_total_tributos',
    'ibs_cbs_classificacao_tributaria',
    'ibs_cbs_situacao_tributaria',
    'ibs_cbs_valor',
    'cbs_valor',
    'codigo_nbs',
  ]
  for (var i = 0; i < chavesProibidas.length; i++) {
    if (Object.prototype.hasOwnProperty.call(payload, chavesProibidas[i])) {
      delete payload[chavesProibidas[i]]
    }
  }
  return payload
}

// Aplicação incondicional em TODOS os payloads de NFS-e Nacional da instância:
// emitente Simples (RD Engenharia) => grupo totTrib/IBSTot/IBS-CBS/cNBS é removido
// SEMPRE, independentemente de qualquer lib estar carregada.
function aplicarLimpezaNfseNacional(payload) {
  if (!payload || typeof payload !== 'object') return payload
  return limparCamposProibidosSimplesNfseNacional(payload)
}
