// pocketbase/hooks/lib_nfse_conciliation_guard.js
// GUARDA ESTRUTURAL DE CONCILIAÇÃO (correção REC-0052 / v0.0.599):
// Antes de gravar dados de uma nota consultada na Focus (nº/chave/URL/status) em uma
// fatura, verifica se a nota CONFERE com ela. O acidente real: a fatura REC-0052
// (Medcof Salvador) recebeu a nota 26 da Medcof Recife porque a conciliação copiava
// o que o provedor devolveu sem conferir RPS/tomador.
//
// Fonte de verdade da fatura: observacoes (contém "Ref: <ref>"), que é onde o fluxo
// de emissão registra a referência usada no envio. O RPS da resposta (numero_rps)
// deve bater com a ref da fatura; quando há tomador na resposta, o CNPJ também é
// conferido. Respostas sem ref nem numero_rps são tratadas como NÃO conferem.

function conciliacaoGuardGerarMensagem(inv, fd) {
  var rpsResp = fd.numero_rps ? String(fd.numero_rps) : ''
  var refResp = fd.ref ? String(fd.ref) : ''
  var cnpjResp = fd.cnpj_prestador ? String(fd.cnpj_prestador) : ''
  return (
    'DIVERGÊNCIA DE CONCILIAÇÃO: a nota consultada na Focus NFe (nº ' +
    (fd.numero || fd.numero_nfse || 'n/a') +
    ', RPS ' +
    (rpsResp || 'n/a') +
    ', ref ' +
    (refResp || 'n/a') +
    (cnpjResp ? ', prestador ' + cnpjResp : '') +
    ') NÃO corresponde a esta fatura (' +
    inv.getString('numero') +
    '). Nenhum dado da nota foi copiado para a fatura. Investigar ref duplicada/errada no provedor.'
  )
}

/**
 * Verifica se a resposta da Focus confere com a fatura (ref registrada + RPS + tomador).
 * @param {Record} inv fatura
 * @param {Object} fd resposta da Focus (focusData)
 * @returns {{conferem: boolean, motivo: string, refFatura: string, rpsResp: string}}
 */
function conciliacaoNotaConfere(inv, fd) {
  var motivo = ''
  if (!fd || typeof fd !== 'object') {
    return { conferem: false, motivo: 'Resposta vazia do provedor.', refFatura: '', rpsResp: '' }
  }

  // Ref esperada da fatura (fonte de verdade: observacoes, registrada na emissão)
  var refFatura = ''
  try {
    var obs = inv.getString('observacoes') || ''
    var m = obs.match(/Ref:\s*([A-Za-z0-9_\-]+)/)
    if (m && m[1]) refFatura = m[1]
  } catch (_) {}

  var rpsResp = fd.numero_rps !== undefined && fd.numero_rps !== null ? String(fd.numero_rps) : ''
  var refResp = fd.ref ? String(fd.ref) : ''

  if (!rpsResp && !refResp) {
    motivo = 'Resposta do provedor sem numero_rps e sem ref — não é possível confirmar a nota.'
  } else if (refFatura && refResp && refResp !== refFatura) {
    motivo = 'ref da nota (' + refResp + ') difere da ref registrada na fatura (' + refFatura + ').'
  } else if (rpsResp && refFatura && refResp && rpsResp.indexOf(refFatura) !== 0) {
    motivo = 'RPS da nota (' + rpsResp + ') não corresponde à ref da fatura (' + refFatura + ').'
  }

  if (motivo) {
    return { conferem: false, motivo: motivo, refFatura: refFatura, rpsResp: rpsResp }
  }

  // Quando a resposta traz tomador/prestador, conferir CNPJ com o cliente da fatura
  var cnpjResp = ''
  if (fd.tomador && fd.tomador.cnpj) cnpjResp = String(fd.tomador.cnpj)
  else if (fd.cnpj_tomador) cnpjResp = String(fd.cnpj_tomador)
  if (cnpjResp) {
    var esperado = ''
    try {
      var cli = $app.findRecordById('customers', inv.getString('cliente'))
      if (cli) {
        esperado = String(cli.getString('documento') || '').replace(/\D/g, '')
      }
    } catch (_) {}
    var vindo = cnpjResp.replace(/\D/g, '')
    if (esperado && vindo && esperado !== vindo) {
      motivo =
        'CNPJ do tomador da nota (' + vindo + ') difere do cliente da fatura (' + esperado + ').'
      return { conferem: false, motivo: motivo, refFatura: refFatura, rpsResp: rpsResp }
    }
  }

  return { conferem: true, motivo: '', refFatura: refFatura, rpsResp: rpsResp }
}

/**
 * Marca divergência visível na fatura (sem copiar nenhum dado da nota).
 * @param {Record} inv fatura
 * @param {Object} fd resposta da Focus
 */
function conciliacaoMarcarDivergencia(inv, fd) {
  var msg = conciliacaoGuardGerarMensagem(inv, fd)
  console.warn('[GUARDA_CONCILIA] ' + msg)

  try {
    // Alerta visível em numeracao_avancada_info (campo de texto livre da fatura)
    var avisoAtual = inv.getString('numeracao_avancada_info') || ''
    if (avisoAtual.indexOf('[GUARDA_CONCILIA]') !== 0) {
      inv.set('numeracao_avancada_info', '[GUARDA_CONCILIA] ' + msg)
    }
    // Histórico com status preservado
    var hist = []
    try {
      var raw = inv.getString('historico_status')
      if (raw) hist = JSON.parse(raw)
    } catch (_) {}
    if (!Array.isArray(hist)) hist = []
    var st = inv.getString('status') || 'Emitida'
    hist.unshift({
      data: new Date().toISOString(),
      usuario: 'sistema',
      usuario_nome: 'Guarda de Conciliação',
      status_anterior: st,
      novo_status: st,
      situacao_provedor: (fd && fd.status) || 'desconhecido',
      motivo: msg,
    })
    inv.set('historico_status', JSON.stringify(hist.slice(0, 30)))
    $app.save(inv)
  } catch (eSave) {
    console.warn('[GUARDA_CONCILIA] Falha ao marcar divergência na fatura:', eSave)
  }
}
