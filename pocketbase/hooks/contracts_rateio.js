// v0.0.761 — FATURA-MÃE DE RATEIO PROPORCIONAL no encerramento de contrato.
// Correção estrutural (vale para TODO contrato): o encerramento com período
// pendente de faturamento CRIA a fatura-mãe de rateio na hora — não delega mais
// à rotina/cron (que podia nunca rodar, caso CON-023). Reaproveita o cálculo
// proporcional validado na simulação: (valor_mensal / dias do mês) × dia final.
//
// IDEMPOTENTE: se já existir fatura de rateio do contrato com a observação do
// período, retorna a existente e NÃO duplica (prova da migration 1786695120001).
//
// Estrutura idêntica à REC-0074 (backfill 1786695120000): fatura-mãe
// recebível, Rascunho, observação de rateio com o período, itens proporcionais
// por dias sobre o valor mensal com os dados fiscais do contrato (LC 116,
// código municipal, CNAE).

var round2Rateio = function (v) {
  return Math.round((Number(v) || 0) * 100) / 100
}

// Observação canônica do rateio — MESMA string do POST /contracts/terminate
// (cron_invoices.js), para a idempotência e o gate do cron continuarem valendo.
var observacaoRateioEncerramento = function (anoF, mesF, diaF) {
  var pad = function (n) {
    return n < 10 ? '0' + n : '' + n
  }
  return (
    'Rateio referente ao período de 01/' +
    pad(mesF) +
    '/' +
    anoF +
    ' a ' +
    pad(diaF) +
    '/' +
    pad(mesF) +
    '/' +
    anoF +
    ' (encerramento do contrato)'
  )
}

// Verifica se já existe fatura de rateio do contrato para o período
// (contrato_id + observação canônica do rateio).
var buscarFaturaRateioExistente = function (app, contratoId, observacao) {
  var recs = app.findRecordsByFilter(
    'invoices',
    'contrato_id = "' + contratoId + '" && observacoes ~ "Rateio referente ao período"',
    'id',
    50,
    0,
  )
  if (recs && recs.length) {
    for (var i = 0; i < recs.length; i++) {
      var obs = recs[i].getString('observacoes') || ''
      if (obs.indexOf(observacao) !== -1) return recs[i]
    }
  }
  return null
}

// Cria a fatura-mãe de rateio proporcional do encerramento.
// Retorna { fatura, criada } — fatura pode ser a existente (idempotência).
var criarFaturaRateioEncerramento = function (app, contract, dataFim) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dataFim || '').trim())
  if (!m) {
    throw new Error('[rateio-encerramento] data_final inválida: ' + String(dataFim))
  }
  var anoF = parseInt(m[1], 10)
  var mesF = parseInt(m[2], 10)
  var diaF = parseInt(m[3], 10)
  var observacao = observacaoRateioEncerramento(anoF, mesF, diaF)

  // IDEMPOTÊNCIA: fatura de rateio deste período já existe → não duplica.
  var existente = buscarFaturaRateioExistente(app, contract.id, observacao)
  if (existente) return { fatura: existente, criada: false }

  var diasNoMes = new Date(Date.UTC(anoF, mesF, 0)).getUTCDate()
  var vLoc = round2Rateio(contract.getFloat('valor_locacao_mensal') || 0)
  var valorMensal = vLoc > 0 ? vLoc : round2Rateio(contract.getFloat('valor_mensal') || 0)
  if (valorMensal <= 0) {
    throw new Error(
      '[rateio-encerramento] Contrato ' +
        (contract.getString('numero') || contract.id) +
        ' sem valor mensal válido — fatura de rateio não criada.',
    )
  }
  // Fórmula validada na simulação (e no backfill CON-023): (mensal / dias) × dia
  var valorDiario = round2Rateio(valorMensal / diasNoMes)
  var valorRateio = round2Rateio(valorDiario * diaF)

  // Número na sequência NORMAL de REC — mesma mecânica do cron
  // (getNextRecInvoiceNumber).
  var maxSeq = 0
  var recs = app.findRecordsByFilter('invoices', 'numero ~ "REC"', '-created', 300, 0)
  for (var i = 0; i < recs.length; i++) {
    var mm = (recs[i].getString('numero') || '').match(/REC-?(\d+)/i)
    if (mm && mm[1]) {
      var v = parseInt(mm[1], 10)
      if (!isNaN(v) && v > maxSeq) maxSeq = v
    }
  }
  if (maxSeq < 19) maxSeq = 19
  var numeroFatura = 'REC-' + String(maxSeq + 1).padStart(4, '0')

  // Vencimento pelo dia do contrato — regra v0.0.616 (contratos NUNCA à vista).
  var diaVenc = contract.getInt('dia_vencimento') || 10
  var hoje = new Date()
  var vencDate = new Date(hoje.getFullYear(), hoje.getMonth(), diaVenc)
  if (vencDate <= hoje) {
    vencDate = new Date(hoje.getFullYear(), hoje.getMonth() + 1, diaVenc)
  }

  // Provedor fiscal do singleton (mesma origem do cron).
  var provedor = 'focus_nfe'
  try {
    var fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    if (fs && fs.getString('provedor')) provedor = fs.getString('provedor')
  } catch (_) {}

  var faturaCol = app.findCollectionByNameOrId('invoices')
  var fatura = new Record(faturaCol)
  fatura.set('numero', numeroFatura)
  fatura.set('cliente', contract.getString('cliente'))
  fatura.set('tipo', 'servico')
  fatura.set('tipo_documento_financeiro', 'recebivel')
  // Fatura pronta para emissão fica 'Rascunho' (mesmo fluxo do cron/rotina).
  fatura.set('status', 'Rascunho')
  fatura.set('data_emissao', hoje.toISOString().slice(0, 10))
  fatura.set('data_vencimento', vencDate.toISOString().slice(0, 10))
  fatura.set('valor', valorRateio)
  fatura.set('valor_servicos', valorRateio)
  fatura.set('valor_produtos', 0)
  fatura.set('custo_total', 0)
  fatura.set('margem', 100)
  fatura.set('provedor', provedor)
  fatura.set('contrato_id', contract.id)
  fatura.set('observacoes', observacao)
  fatura.set('historico_status', [
    {
      data: new Date().toISOString(),
      status_anterior: '',
      novo_status: 'Rascunho',
      motivo:
        'Fatura de rateio proporcional gerada automaticamente no encerramento do contrato ' +
        (contract.getString('numero') || contract.id) +
        ' (período 01/' +
        String(mesF).padStart(2, '0') +
        '/' +
        anoF +
        ' a ' +
        String(diaF).padStart(2, '0') +
        '/' +
        String(mesF).padStart(2, '0') +
        '/' +
        anoF +
        ').',
    },
  ])
  app.save(fatura)

  // Itens fiscais: espelho dos itens cobráveis do contrato com a PARCELA
  // proporcional de cada item (peso = subtotal mensal cobrável; o ÚLTIMO item
  // absorve o ajuste de centavos). REGRA 44 (estrutural): LC 116 vem SEMPRE
  // DO ITEM do contrato — o cabeçalho (contract.lc116_codigo, legado
  // '14.06'/'3.05') NUNCA sobrepõe o item; cnae/codigo_municipal vêm do item.
  var itensContrato = []
  try {
    var raw = contract.getString('itens_json') || '[]'
    var parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) itensContrato = parsed
  } catch (_) {
    itensContrato = []
  }
  itensContrato = itensContrato.filter(function (it) {
    return it && it.cobrar_mensalmente !== false && it.informativo !== true
  })
  if (itensContrato.length === 0) {
    itensContrato = [
      {
        nome: 'Serviços contratados - ' + observacao,
        quantidade: 1,
        preco: valorRateio,
        lc116: contract.getString('lc116_codigo') || '14.06',
        codigo_municipal: '07498',
        cnae: '43.21-5-00',
      },
    ]
  }

  var somaMensalCobravel = 0
  for (var k = 0; k < itensContrato.length; k++) {
    var q = Number(itensContrato[k].quantidade) || 1
    var p = Number(itensContrato[k].preco) || 0
    var sub = Number(itensContrato[k].subtotal)
    somaMensalCobravel += round2Rateio(isFinite(sub) && sub > 0 ? sub : q * p)
  }
  if (somaMensalCobravel <= 0) somaMensalCobravel = 1

  var itensCol = app.findCollectionByNameOrId('invoice_items')
  var acumuladoItens = 0
  for (var k2 = 0; k2 < itensContrato.length; k2++) {
    var it2 = itensContrato[k2]
    var q2 = Number(it2.quantidade) || 1
    var p2 = Number(it2.preco) || 0
    var subMensal = round2Rateio(
      isFinite(Number(it2.subtotal)) && Number(it2.subtotal) > 0 ? Number(it2.subtotal) : q2 * p2,
    )
    var parte =
      k2 === itensContrato.length - 1
        ? round2Rateio(valorRateio - acumuladoItens)
        : round2Rateio((subMensal / somaMensalCobravel) * valorRateio)
    if (parte < 0) parte = 0
    acumuladoItens = round2Rateio(acumuladoItens + parte)

    var item = new Record(itensCol)
    item.set('fatura', fatura.id)
    item.set('nome_item', String(it2.nome || 'Serviços contratados - ' + observacao))
    item.set('quantidade', q2)
    item.set('preco_unitario', parte)
    item.set('subtotal', parte)
    var lc116Item = String(it2.lc116 || '').trim()
    var lc116 = lc116Item || String(contract.getString('lc116_codigo') || '14.06').trim()
    item.set('lc116', lc116)
    if (it2.codigo_municipal) item.set('codigo_municipal', String(it2.codigo_municipal))
    if (it2.cnae) item.set('cnae', String(it2.cnae))
    if (it2.ncm) item.set('ncm', String(it2.ncm))
    if (it2.cfop) item.set('cfop', String(it2.cfop))
    item.set('aliquota_imposto', 0)
    item.set('valor_imposto', 0)
    app.save(item)
  }

  console.log(
    '[rateio-encerramento] Fatura de rateio ' +
      numeroFatura +
      ' (id=' +
      fatura.id +
      ') criada para o contrato ' +
      (contract.getString('numero') || contract.id) +
      ': valor=' +
      valorRateio.toFixed(2) +
      ' (' +
      diasNoMes +
      ' dias × ' +
      diaF +
      ' dias) itens=' +
      itensContrato.length +
      '.',
  )
  return { fatura: fatura, criada: true }
}

// v0.0.766 — BASE PROPORCIONAL DE EMISSÃO/VALIDAÇÃO (fonte única da fórmula).
// Mesma matemática de criarFaturaRateioEncerramento: (mensal / dias do mês) × dia
// da data_fim. Chamada pelos validadores ATIVOS do cron_invoices.js (rotas
// run-routine e validate-routine) para alinhar validação, diálogo do frontend e
// fatura de rateio em UM número só. Retorna null quando o contrato NÃO está
// encerrado com data_fim (o validador usa então o valor mensal integral).
var calcularBaseProporcionalEncerramento = function (contract) {
  try {
    if (!contract) return null
    var status = (contract.getString('status') || '').trim()
    var dataFimStr = String(contract.getString('data_fim') || '').trim()
    if (status !== 'Encerrado' || dataFimStr === '') return null
    var mBase = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dataFimStr.slice(0, 10))
    if (!mBase) return null
    var anoB = parseInt(mBase[1], 10)
    var mesB = parseInt(mBase[2], 10)
    var diaB = parseInt(mBase[3], 10)
    if (diaB < 1) diaB = 1
    var diasNoMesB = new Date(Date.UTC(anoB, mesB, 0)).getUTCDate()
    var vLocB = round2Rateio(contract.getFloat('valor_locacao_mensal') || 0)
    var vMensalB = vLocB > 0 ? vLocB : round2Rateio(contract.getFloat('valor_mensal') || 0)
    if (vMensalB <= 0 || diasNoMesB <= 0) return null
    var vDiarioB = round2Rateio(vMensalB / diasNoMesB)
    var vRateioB = round2Rateio(vDiarioB * diaB)
    return {
      dataFim: dataFimStr.slice(0, 10),
      dataInicio: mBase[1] + '-' + mBase[2] + '-01',
      valorMensal: vMensalB,
      diasPeriodo: diaB,
      diasMes: diasNoMesB,
      valorDiario: vDiarioB,
      baseProporcional: vRateioB,
    }
  } catch (errBaseProp) {
    console.warn(
      '[rateio-encerramento] calcularBaseProporcionalEncerramento falhou: ' + String(errBaseProp),
    )
    return null
  }
}

// EXPORTS (padrão JSVM validado — lib_rateio_frete.js): a lógica vive no
// top-level do arquivo e o loader do Skip Cloud executa os top-levels das
// libs no mesmo escopo das VMs; os callbacks (cron_invoices.js) leem o
// export via globalThis no momento da execução. Nada é exportado por
// variável solta — SEMPRE pelo namespace globalThis.
if (typeof globalThis !== 'undefined') {
  globalThis.__rateioEncerramento = {
    observacaoRateioEncerramento: observacaoRateioEncerramento,
    buscarFaturaRateioExistente: buscarFaturaRateioExistente,
    criarFaturaRateioEncerramento: criarFaturaRateioEncerramento,
    calcularBaseProporcionalEncerramento: calcularBaseProporcionalEncerramento,
  }
}
var __rateioEncerramentoExports = {
  observacaoRateioEncerramento: observacaoRateioEncerramento,
  buscarFaturaRateioExistente: buscarFaturaRateioExistente,
  criarFaturaRateioEncerramento: criarFaturaRateioEncerramento,
  calcularBaseProporcionalEncerramento: calcularBaseProporcionalEncerramento,
}
module.exports = __rateioEncerramentoExports
console.log('[LIB_CARREGADA] contracts_rateio.js | via require')
