// pocketbase/hooks/lib_nfse_guarda_7220.js
// =============================================================================
// LIMPEZA INCONDICIONAL DO GRUPO totTrib/IBSTot/totTribSN — REJEIÇÕES SEFAZ
// 7220 (Elemento totTribSN não é esperado) e 55:0 (totTrib: Missing child
// element — <totTrib> VAZIO no XML sem nenhum filho IBSTot/totTribSN).
// =============================================================================
// A Focus NFe monta o XML da DPS Nacional a partir de campos PLANOS. Para
// emitente OPTANTE do Simples Nacional (opSimpNac !== '1'), NENHUM campo do
// grupo totTrib/IBSTot (nem o grupo IBS/CBS, nem cNBS) pode chegar ao payload:
//   - percentual_total_tributos_simples_nacional -> <totTribSN> rejeitado pelo
//     XSD com erro 7220 — v0.0.563;
//   - valor_total_tributos_federais/estaduais/municipais -> geram <totTrib>;
//   - codigo_nbs só existe para declarar item NBS de IBS/CBS (E0322);
//   - v0.0.568: mesmo com o JSON limpo, a Focus/SEFAZ recebeu <totTrib> VAZIO
//     (erro 55:0). REGRA ESTRUTURAL FINAL: o payload transmitido NUNCA pode
//     conter totTrib sem filho preenchido. totTrib vazio (objeto sem filhos,
//     string vazia, null) é REMOVIDO na limpeza; se sobreviver, o assert
//     bloqueia a transmissão e registra o histórico com a causa.
//     Um totTrib só é mantido se tiver filho preenchido (IBSTot/totTribSN).
//
// ESTA LIMPEZA É INCONDICIONAL: NÃO depende de globalThis.__libNfseNacional
// nem de nenhum import/carregamento de lib que possa falhar silenciosamente.
// Qualquer arquivo que faça load() desta lib recebe as funções no escopo
// global do JSVM.
// =============================================================================
function totTribTemFilhoPreenchido(valorTotTrib) {
  if (!valorTotTrib || typeof valorTotTrib !== 'object') return false
  var filhos = Object.keys(valorTotTrib)
  for (var i = 0; i < filhos.length; i++) {
    var v = valorTotTrib[filhos[i]]
    if (v === null || v === undefined) continue
    if (typeof v === 'object') {
      if (Object.keys(v).length > 0) return true
      continue
    }
    if (String(v).trim() !== '') return true
  }
  return false
}

function limparCamposProibidosSimplesNfseNacional(payload) {
  if (!payload || typeof payload !== 'object') return payload
  var chavesProibidas = [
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
  // GUARDA 55:0 (v0.0.568): totTrib/tot_trib NÃO são removidos às cegas — são
  // removidos quando VAZIOS (objeto sem filho preenchido, string vazia, null)
  // e mantidos SOMENTE se chegarem com filho IBSTot/totTribSN preenchido.
  var chavesTotTrib = ['totTrib', 'tot_trib']
  for (var j = 0; j < chavesTotTrib.length; j++) {
    var k = chavesTotTrib[j]
    if (Object.prototype.hasOwnProperty.call(payload, k)) {
      if (!totTribTemFilhoPreenchido(payload[k])) {
        delete payload[k]
      }
    }
  }
  return payload
}

// GUARDA 55:0 (v0.0.568): assert estrutural — devolve a lista de violações.
// Regra: totTrib presente mas SEM filho preenchido (IBSTot/totTribSN com valor)
// => violação; transmissão deve ser BLOQUEADA e o histórico registrado.
function assertTotTribNfseNacional(payload) {
  var violacoes = []
  if (!payload || typeof payload !== 'object') return violacoes
  var chavesTotTrib = ['totTrib', 'tot_trib']
  for (var i = 0; i < chavesTotTrib.length; i++) {
    var k = chavesTotTrib[i]
    if (Object.prototype.hasOwnProperty.call(payload, k)) {
      var v = payload[k]
      var tipoOk = v && typeof v === 'object' && !Array.isArray(v)
      if (!tipoOk || !totTribTemFilhoPreenchido(v)) {
        violacoes.push(
          k +
            ' presente SEM filho preenchido (exige IBSTot ou totTribSN com valor) — causaria erro SEFAZ 55:0',
        )
      }
    }
  }
  return violacoes
}

// Aplicação incondicional em TODOS os payloads de NFS-e Nacional da instância:
// emitente Simples (RD Engenharia) => grupo totTrib/IBSTot/IBS-CBS/cNBS é removido
// SEMPRE, independentemente de qualquer lib estar carregada.
function aplicarLimpezaNfseNacional(payload) {
  if (!payload || typeof payload !== 'object') return payload
  return limparCamposProibidosSimplesNfseNacional(payload)
}
