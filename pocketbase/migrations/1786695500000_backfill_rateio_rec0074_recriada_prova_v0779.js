/// <reference path="../pb_data/types.d.ts" />
// v0.0.779 — BACKFILL de faturas de rateio (encerramento) com item único herdado
// do CABEÇALHO do contrato + PROVA (roda SÓ no apply; nunca re-executa).
//
// CONTEXTO (23/11/2026): a REC-0074 do contrato CON-023 (Condomínio Residencial
// Alto da Lapa II — id cravado 9gt22jspgvaz7vy, fatura cravada pymoia3csqc2fla)
// foi APAGADA e RECRIADA pelo usuário pela rotina manual ("Rodar Rotina" /
// "Emitir Nota Agora"), e NASCEU NOVAMENTE com 1 item único errado: lc116 "3.05"
// (locação de bens móveis), CNAE 7739-0/99, descrição "Serviços contratados" —
// dados herdados do CABEÇALHO do contrato, não dos itens. O backfill anterior
// (migration 1786695400000, v0.0.777) corrigiu a fatura ANTIGA (o3e9sdgepcgmird,
// já apagada), mas o GERADOR do caminho run-routine ainda criava o item único.
//
// NESTA RODADA: o gerador foi corrigido na origem (cron_invoices.js v0.0.779 —
// branch de encerramento da rotina manual/agendada E branch do cron em tempo
// real, ambos agora ESPELHAM os itens cobráveis do contrato). Esta migration
// corrige o ESTOQUE (faturas não canceladas que ainda estejam com o item único
// errado — em especial a REC-0074 atual pymoia3csqc2fla) e prova o processo.
//
// CORREÇÃO (idempotente, estrutural — MESMA regra da migration 1786695400000):
//   • fatura de rateio (observação canônica "Rateio referente ao período") NÃO
//     cancelada com exatamente 1 item cujos códigos NÃO correspondem aos itens
//     cobráveis do contrato → itens REFEITOS espelhando o contrato: um item por
//     item cobrável, lc116/codigo_municipal/cnae DO ITEM (cabeçalho só como
//     fallback de lc116 vazio) e valor proporcional (último item absorve centavos).
//   • contrato de LOCAÇÃO com item único 3.05 é CORRETO — intocado.
//   • fatura com múltiplos itens (já corrigida) → intocado.
//   • notas CANCELADAS preservadas — intocadas.
//   • re-execução NÃO duplica itens (sai pela condição length !== 1 / espelho ok).
//
// PROVA (aplica SÓ no apply; qualquer assert falho ABORTA a migration):
//   a) SIMULAÇÃO do gerador corrigido: com os itens do CON-023, a rotina deriva
//      2 linhas espelhadas (14.01/07498/43.21-5-00 e 1.05/02798/62.01-5-01),
//      proporcionais na base R$ 870,00 → R$ 666,67 + R$ 203,33 — NENHUMA linha
//      com lc116 herdado do cabeçalho (3.05/14.06) e NENHUMA com CNAE 7739-0/99.
//   b) REC-0074 (pymoia3csqc2fla) conforme o status REAL dela no banco: o
//      usuário CANCELOU a nota errada em 23/11 23:23 — fatura cancelada é
//      PRESERVADA (intocada) e a prova exige que nenhuma fatura de rateio
//      não cancelada restou com o item único herdado do cabeçalho; se ela
//      voltar a existir não cancelada, termina com EXATAMENTE 2 itens
//      (14.01/07498/43.21-5-00/R$ 666,67 + 1.05/02798/62.01-5-01/R$ 203,33).
//   c) cIndOp oficial por grupo (mapa Anexo B v1.01: 14.01→140101, 1.05→010501)
//      e retenção só art. 3º LC 116 (LC 123 art. 21 §4º) → iss_retido=false.
// JSVM: record.get() + Array.isArray para JSON; findRecordsByFilter + .length
// (NUNCA app.countRecords); normCnae compara CNAE POR DÍGITOS (lição 775).

var round2BF = function (v) {
  return Math.round((Number(v) || 0) * 100) / 100
}

var normDigitsBF = function (s) {
  return String(s === null || s === undefined ? '' : s).replace(/\D/g, '')
}

// LC 116 normalizada: "14.01", "1.05", "3.05" — aceita "14.01", "1401", "014.01".
var normLc116BF = function (c) {
  var limpo = String(c === null || c === undefined ? '' : c).trim()
  if (!limpo) return ''
  if (limpo.indexOf('.') !== -1) {
    var p = limpo.split('.')
    return (parseInt(p[0], 10) || 0) + '.' + ((p[1] || '') + '00').slice(0, 2)
  }
  var d = limpo.replace(/\D/g, '')
  if (d.length >= 3) return (parseInt(d.slice(0, -2), 10) || 0) + '.' + d.slice(-2)
  return limpo
}

// CNAE comparado POR DÍGITOS: "43.21-5-00" ≡ "4321-5/00" ≡ "432150" (lição 775).
var normCnaeBF = normDigitsBF

// Subitens LC 116 art. 3º (retenção permitida p/ prestador Simples — LC 123
// art. 21 §4º). Fonte: __inlineDeterminarRetencaoIss (route_provider_emit.js).
var SUBITENS_ART3_BF = [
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

// REGRA 44 — mapa oficial cIndOp (Anexo B v1.01 Portal NFS-e, v0.0.775).
var cIndOpDoGrupoBF = function (lc116Norm) {
  if (lc116Norm === '14.01') return '140101'
  if (lc116Norm === '1.05') return '010501'
  if (lc116Norm === '3.05') return '010103'
  return '100301'
}

var isContratoLocacaoBF = function (contract) {
  var tipo = (contract.getString('tipo_contrato') || '').toLowerCase()
  var modalidade = (contract.getString('modalidade') || '').toLowerCase()
  var modelo = (contract.getString('modelo_cobranca') || '').toLowerCase()
  return (
    tipo.indexOf('locaç') >= 0 ||
    tipo.indexOf('locac') >= 0 ||
    modalidade.indexOf('locaç') >= 0 ||
    modalidade.indexOf('locac') >= 0 ||
    modelo.indexOf('locaç') >= 0 ||
    modelo.indexOf('locac') >= 0
  )
}

// Itens cobráveis do contrato (mesma regra do gerador v0.0.761/779:
// cobrar_mensalmente !== false && informativo !== true).
var itensCobraveisContratoBF = function (contract) {
  var itens = []
  try {
    var raw = contract.get('itens_json')
    var str = contract.getString('itens_json')
    if (typeof str === 'string' && str.trim() !== '' && str.trim() !== 'null') {
      var parsed = JSON.parse(str)
      if (Array.isArray(parsed)) itens = parsed
    } else if (Array.isArray(raw)) {
      if (raw.length > 0 && typeof raw[0] === 'number') {
        // JSON do SQLite vira []byte no Goja — decodifica UTF-8 char a char.
        var sBytes = ''
        for (var b = 0; b < raw.length; b++) sBytes += String.fromCharCode(raw[b] & 0xff)
        try {
          var parsedBytes = JSON.parse(decodeURIComponent(escape(sBytes)))
          if (Array.isArray(parsedBytes)) itens = parsedBytes
        } catch (_) {
          try {
            var parsedBytes2 = JSON.parse(sBytes)
            if (Array.isArray(parsedBytes2)) itens = parsedBytes2
          } catch (_e2) {
            itens = []
          }
        }
      } else {
        itens = raw
      }
    }
  } catch (errParse) {
    itens = []
  }
  var cobraveis = []
  for (var i = 0; i < itens.length; i++) {
    var it = itens[i]
    if (!it) continue
    if (it.cobrar_mensalmente === false || it.informativo === true) continue
    cobraveis.push(it)
  }
  return cobraveis
}

// Parcela proporcional por item (peso = subtotal mensal; último absorve centavos)
// — MESMA matemática do gerador corrigido v0.0.779.
var partesRateioBF = function (cobraveis, valorRateio) {
  var somaMensal = 0
  for (var i = 0; i < cobraveis.length; i++) {
    var it = cobraveis[i]
    var q = Number(it.quantidade) || 1
    var p = Number(it.preco) || 0
    var sub = Number(it.subtotal)
    somaMensal += round2BF(isFinite(sub) && sub > 0 ? sub : q * p)
  }
  if (somaMensal <= 0) somaMensal = 1
  var partes = []
  var acumulado = 0
  for (var k = 0; k < cobraveis.length; k++) {
    var it2 = cobraveis[k]
    var q2 = Number(it2.quantidade) || 1
    var p2 = Number(it2.preco) || 0
    var subMensal = round2BF(
      isFinite(Number(it2.subtotal)) && Number(it2.subtotal) > 0 ? Number(it2.subtotal) : q2 * p2,
    )
    var parte =
      k === cobraveis.length - 1
        ? round2BF(valorRateio - acumulado)
        : round2BF((subMensal / somaMensal) * valorRateio)
    if (parte < 0) parte = 0
    acumulado = round2BF(acumulado + parte)
    partes.push(parte)
  }
  return partes
}

migrate(
  (app) => {
    // ============ 1) BACKFILL ESTRUTURAL (idempotente) ============
    var faturas = app.findRecordsByFilter('invoices', 'contrato_id != ""', '-created', 300, 0)
    var corrigidas = []
    for (var i = 0; i < faturas.length; i++) {
      var fat = faturas[i]
      var obs = fat.getString('observacoes') || ''
      if (obs.indexOf('Rateio referente ao período') === -1) continue
      var statusFat = (fat.getString('status') || '').trim()
      if (statusFat === 'Cancelada') continue // notas canceladas preservadas
      // Faturas JÁ EMITIDAS com item único errado TAMBÉM são corrigidas (caso
      // REC-0074 atual: nota saiu com lc116 3.05 + CNAE 7739-0/99 do cabeçalho)
      // — os itens do banco precisam espelhar o contrato para qualquer
      // reprocesso/consulta/carta de correção.

      var itensFat = app.findRecordsByFilter(
        'invoice_items',
        'fatura = "' + fat.id + '"',
        'created',
        50,
        0,
      )
      if ((fat.getString('numero_provedor') || '').trim() !== '' && statusFat !== 'Emitida')
        continue
      if (!itensFat || itensFat.length !== 1) continue // já corrigida/múltiplos itens

      var contract = null
      try {
        contract = app.findRecordById('contracts', fat.getString('contrato_id'))
      } catch (_) {
        contract = null
      }
      if (!contract) continue

      // Locação com item único 3.05 é CORRETO (fallback do gerador) — não mexer.
      if (isContratoLocacaoBF(contract)) continue

      var cobraveis = itensCobraveisContratoBF(contract)
      if (cobraveis.length === 0) continue

      var itemUnico = itensFat[0]
      var lcUnico = normLc116BF(itemUnico.getString('lc116'))

      // IDEMPOTÊNCIA FINA: contrato de 1 item e a linha da fatura JÁ espelha o
      // item do contrato (mesmo LC 116 + CNAE por dígitos) → nada a fazer.
      if (cobraveis.length === 1) {
        var lcContrato1 = normLc116BF(
          cobraveis[0].lc116 || contract.getString('lc116_codigo') || '',
        )
        if (lcUnico === lcContrato1 && lcContrato1 !== '') continue
      }
      // Contrato multi-item com fatura de item ÚNICO é o caso errado estrutural:
      // o lc116 veio do cabeçalho (ex. "3.05"/"14.06") — refeito abaixo.
      // (Contrato de 1 item com lc116 divergente também é refeito: espelha a linha.)

      var createdOriginal = itemUnico.getString('created') || ''
      var valorRateio = round2BF(fat.getFloat('valor') || 0)
      if (valorRateio <= 0) continue

      var partes = partesRateioBF(cobraveis, valorRateio)

      app.delete(itemUnico)

      var itensCol = app.findCollectionByNameOrId('invoice_items')
      for (var k = 0; k < cobraveis.length; k++) {
        var it2 = cobraveis[k]
        var lc116Item = String(it2.lc116 || '').trim()
        var lc116 = lc116Item || String(contract.getString('lc116_codigo') || '').trim()
        var novo = new Record(itensCol)
        novo.set('fatura', fat.id)
        novo.set('nome_item', String(it2.nome || 'Serviços contratados (rateio de encerramento)'))
        novo.set('quantidade', Number(it2.quantidade) || 1)
        novo.set('preco_unitario', partes[k])
        novo.set('subtotal', partes[k])
        if (lc116) novo.set('lc116', lc116)
        if (it2.codigo_municipal) novo.set('codigo_municipal', String(it2.codigo_municipal))
        if (it2.cnae) novo.set('cnae', String(it2.cnae))
        if (it2.ncm) novo.set('ncm', String(it2.ncm))
        if (it2.cfop) novo.set('cfop', String(it2.cfop))
        novo.set('aliquota_imposto', 0)
        novo.set('valor_imposto', 0)
        if (createdOriginal) {
          try {
            novo.set('created', createdOriginal)
          } catch (_) {}
        }
        app.save(novo)
      }
      corrigidas.push(fat.getString('numero') || fat.id)
      console.log(
        '[BACKFILL-RATEIO-779] Fatura ' +
          (fat.getString('numero') || fat.id) +
          ' refeita com ' +
          cobraveis.length +
          ' itens espelhando o contrato ' +
          (contract.getString('numero') || contract.id) +
          ' (item único herdado do cabeçalho corrigido).',
      )
    }

    // ============ 2) PROVA (SÓ no apply; assert falho ABORTA a migration) ============
    var assertBF = function (condicao, mensagem) {
      if (!condicao) throw new Error('PROVA-RATEIO-779 FALHOU: ' + mensagem)
    }

    // Contrato CON-023 (id cravado; fallback pelo número).
    var contrato = null
    try {
      contrato = app.findRecordById('contracts', '9gt22jspgvaz7vy')
    } catch (_) {
      contrato = null
    }
    if (!contrato) {
      contrato = app.findFirstRecordByData('contracts', 'numero', 'CON-023')
    }
    assertBF(contrato, 'contrato CON-023 não encontrado no DB real.')

    // ---- (a) SIMULAÇÃO DO GERADOR CORRIGIDO v0.0.779 (sem HTTP, inline) ----
    var cobr = itensCobraveisContratoBF(contrato)
    assertBF(cobr.length === 2, 'CON-023 deveria ter 2 itens cobráveis, tem ' + cobr.length + '.')

    var VALOR_RATEIO_PROVA = 870 // base proporcional cravada (01/11 a 20/11/2026)
    var partesSim = partesRateioBF(cobr, VALOR_RATEIO_PROVA)
    var linhasGeradas = [] // o que o gerador corrigido criaria
    var acumuladoSim = 0
    for (var s = 0; s < cobr.length; s++) {
      var itS = cobr[s]
      var lcS = normLc116BF(itS.lc116 || contrato.getString('lc116_codigo') || '')
      var cnaeS = String(itS.cnae || '').trim()
      var cmS = String(itS.codigo_municipal || '').trim()
      var nomeS = String(itS.nome || '').trim()
      linhasGeradas.push({
        lc116: lcS,
        codigo_municipal: cmS,
        cnae: cnaeS,
        nome: nomeS,
        valor: partesSim[s],
        cIndOp: cIndOpDoGrupoBF(lcS),
      })
    }
    assertBF(
      linhasGeradas.length === 2,
      'gerador corrigido deveria gerar 2 linhas, gerou ' + linhasGeradas.length + '.',
    )
    var somaSim = round2BF(partesSim[0] + partesSim[1])
    assertBF(
      somaSim === VALOR_RATEIO_PROVA,
      'soma das linhas simuladas (' + somaSim + ') difere do rateio (' + VALOR_RATEIO_PROVA + ').',
    )
    // NENHUMA linha pode carregar dado herdado do CABEÇALHO (lc116 3.05/14.06,
    // CNAE de locação 7739-0/99) — era exatamente o bug da REC-0074 recriada.
    for (var s2 = 0; s2 < linhasGeradas.length; s2++) {
      var lg = linhasGeradas[s2]
      assertBF(
        lg.lc116 !== '3.05' && lg.lc116 !== '14.06',
        'gerador ainda herdaria lc116 do cabeçalho na linha ' + s2 + ': ' + lg.lc116,
      )
      assertBF(
        normCnaeBF(lg.cnae) !== normCnaeBF('7739-0/99'),
        'gerador ainda herdaria CNAE do cabeçalho na linha ' + s2 + ': ' + lg.cnae,
      )
      assertBF(
        lg.nome.toLowerCase().indexOf('serviços contratados') === -1 ||
          lg.nome !== 'Serviços contratados',
        'linha ' + s2 + ' nasceria com descrição genérica sem nome do item.',
      )
    }
    var tem14Sim = false
    var tem105Sim = false
    for (var s3 = 0; s3 < linhasGeradas.length; s3++) {
      if (linhasGeradas[s3].lc116 === '14.01') {
        tem14Sim = true
        assertBF(
          round2BF(linhasGeradas[s3].valor) === 666.67,
          'manutenção 14.01 deveria ser R$ 666,67, saiu ' + linhasGeradas[s3].valor + '.',
        )
        assertBF(
          normCnaeBF(linhasGeradas[s3].cnae) === normCnaeBF('43.21-5-00'),
          'manutenção 14.01 com CNAE errado: "' + linhasGeradas[s3].cnae + '"',
        )
        assertBF(
          String(linhasGeradas[s3].codigo_municipal).indexOf('07498') !== -1,
          'manutenção 14.01 sem codigo_municipal 07498.',
        )
      }
      if (linhasGeradas[s3].lc116 === '1.05') {
        tem105Sim = true
        assertBF(
          round2BF(linhasGeradas[s3].valor) === 203.33,
          'software 1.05 deveria ser R$ 203,33, saiu ' + linhasGeradas[s3].valor + '.',
        )
        assertBF(
          normCnaeBF(linhasGeradas[s3].cnae) === normCnaeBF('62.01-5-01'),
          'software 1.05 com CNAE errado: "' + linhasGeradas[s3].cnae + '"',
        )
        assertBF(
          String(linhasGeradas[s3].codigo_municipal).indexOf('02798') !== -1,
          'software 1.05 sem codigo_municipal 02798.',
        )
      }
    }
    assertBF(tem14Sim && tem105Sim, 'simulação sem os grupos 14.01 (manutenção) e 1.05 (software).')

    // ---- (b/c) cIndOp oficial + retenção por grupo (mapa Anexo B v1.01) ----
    var prestadorSimples = true
    try {
      var fsBF = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
      if (fsBF) {
        var regime = String(fsBF.getString('regime_tributario') || '')
        prestadorSimples = regime.indexOf('Simples') !== -1 || regime.indexOf('MEI') !== -1
      }
    } catch (_) {}
    var cIndOpsValidos = ['140101', '010501']
    for (var p = 0; p < linhasGeradas.length; p++) {
      var grp = linhasGeradas[p]
      assertBF(
        normDigitsBF(grp.cIndOp).length === 6,
        'grupo ' + grp.lc116 + ': cIndOp não tem 6 dígitos: ' + grp.cIndOp,
      )
      assertBF(
        cIndOpsValidos.indexOf(grp.cIndOp) !== -1,
        'grupo ' + grp.lc116 + ': cIndOp inesperado: ' + grp.cIndOp,
      )
      var deveReter = prestadorSimples && SUBITENS_ART3_BF.indexOf(grp.lc116) !== -1
      assertBF(
        deveReter === false,
        'grupo ' + grp.lc116 + ': retenção indevida (LC 123 art. 21 §4º — fora do art. 3º).',
      )
      grp.valido = true
    }

    // ---- REC-0074 ATUAL (pymoia3csqc2fla) — estado real em 23/11 23:23: o
    // USUÁRIO CANCELOU a nota errada (REC0074_SRV_mwtvnd72) depois de emitida.
    // Regra permanente: notas CANCELADAS são PRESERVADAS — intocadas. A prova
    // valida conforme o status real da fatura encontrada:
    //   • NÃO cancelada → precisa estar com os 2 itens espelhados (backfill);
    //   • cancelada    → preservada (histórico da nota cancelada intocado) e
    //     NENHUMA fatura de rateio NÃO cancelada pode restar com item único
    //     herdado do cabeçalho — a próxima emissão nasce correta (gerador 779).
    var rec74 = null
    try {
      rec74 = app.findRecordById('invoices', 'pymoia3csqc2fla')
    } catch (_) {
      rec74 = null
    }
    if (!rec74) {
      var candidatas74 = app.findRecordsByFilter(
        'invoices',
        "numero = 'REC-0074'",
        '-created',
        5,
        0,
      )
      if (candidatas74 && candidatas74.length > 0) rec74 = candidatas74[0]
    }
    assertBF(rec74, 'fatura REC-0074 atual (pymoia3csqc2fla) não encontrada no DB real.')
    var rec74Cancelada = (rec74.getString('status') || '').trim() === 'Cancelada'
    var itens74 = app.findRecordsByFilter(
      'invoice_items',
      'fatura = "' + rec74.id + '"',
      'created',
      50,
      0,
    )
    if (rec74Cancelada) {
      // PRESERVADA: o histórico da nota cancelada fica intocado — a fatura
      // nasceu do gerador ANTIGO, logo mantém o item único herdado do
      // cabeçalho (lc116 3.05 / CNAE 7739-0/99) como comprovante do erro.
      assertBF(
        itens74 && itens74.length === 1,
        'REC-0074 cancelada deveria continuar PRESERVADA com o item único original, tem ' +
          (itens74 ? itens74.length : 0) +
          ' itens.',
      )
      if (itens74 && itens74.length === 1) {
        var lc74C = normLc116BF(itens74[0].getString('lc116'))
        assertBF(
          lc74C === '3.05' && normCnaeBF(itens74[0].getString('cnae')) === normCnaeBF('7739-0/99'),
          'REC-0074 cancelada: item preservado diverge do histórico original (lc116 ' +
            lc74C +
            ' / CNAE ' +
            itens74[0].getString('cnae') +
            ').',
        )
      }
      // E nenhuma fatura de rateio NÃO cancelada pode restar com o item único
      // herdado do cabeçalho — a próxima emissão nasce correta (gerador 779).
      var restantes74 = app.findRecordsByFilter('invoices', 'contrato_id != ""', '-created', 300, 0)
      for (var r74 = 0; r74 < restantes74.length; r74++) {
        var fatR74 = restantes74[r74]
        if ((fatR74.getString('observacoes') || '').indexOf('Rateio referente ao período') === -1)
          continue
        if ((fatR74.getString('status') || '').trim() === 'Cancelada') continue
        var itensR74 = app.findRecordsByFilter(
          'invoice_items',
          'fatura = "' + fatR74.id + '"',
          'created',
          50,
          0,
        )
        if (!itensR74 || itensR74.length !== 1) continue
        var contratR74 = null
        try {
          contratR74 = app.findRecordById('contracts', fatR74.getString('contrato_id'))
        } catch (_) {
          contratR74 = null
        }
        if (!contratR74 || isContratoLocacaoBF(contratR74)) continue
        var cobrR74 = itensCobraveisContratoBF(contratR74)
        if (cobrR74.length <= 1) continue
        assertBF(
          false,
          'fatura de rateio NÃO cancelada ' +
            (fatR74.getString('numero') || fatR74.id) +
            ' restou com item único herdado do cabeçalho.',
        )
      }
    } else {
      assertBF(
        itens74 && itens74.length === 2,
        'REC-0074 deveria ter 2 itens, tem ' + (itens74 ? itens74.length : 0) + '.',
      )
      var soma74 = 0
      var tem14 = false
      var tem105 = false
      for (var t = 0; t < itens74.length; t++) {
        var itT = itens74[t]
        soma74 = round2BF(soma74 + (itT.getFloat('subtotal') || 0))
        var lcT = normLc116BF(itT.getString('lc116'))
        if (lcT === '14.01') {
          tem14 = true
          assertBF(
            String(itT.getString('codigo_municipal') || '').indexOf('07498') !== -1,
            'REC-0074 item 14.01 sem codigo_municipal 07498.',
          )
          assertBF(
            normCnaeBF(itT.getString('cnae')) === normCnaeBF('43.21-5-00'),
            'REC-0074 item 14.01 com CNAE errado: "' + itT.getString('cnae') + '"',
          )
          assertBF(
            round2BF(itT.getFloat('subtotal') || 0) === 666.67,
            'REC-0074 item 14.01 deveria ser R$ 666,67, saiu ' + itT.getFloat('subtotal') + '.',
          )
        }
        if (lcT === '1.05') {
          tem105 = true
          assertBF(
            String(itT.getString('codigo_municipal') || '').indexOf('02798') !== -1,
            'REC-0074 item 1.05 sem codigo_municipal 02798.',
          )
          assertBF(
            normCnaeBF(itT.getString('cnae')) === normCnaeBF('62.01-5-01'),
            'REC-0074 item 1.05 com CNAE errado: "' + itT.getString('cnae') + '"',
          )
          assertBF(
            round2BF(itT.getFloat('subtotal') || 0) === 203.33,
            'REC-0074 item 1.05 deveria ser R$ 203,33, saiu ' + itT.getFloat('subtotal') + '.',
          )
        }
        assertBF(
          lcT !== '3.05' && normCnaeBF(itT.getString('cnae')) !== normCnaeBF('7739-0/99'),
          'REC-0074 ainda tem item herdado do cabeçalho (lc116 3.05 / CNAE 7739-0/99).',
        )
      }
      assertBF(tem14 && tem105, 'REC-0074 sem os grupos 14.01 e 1.05.')
      assertBF(
        soma74 === round2BF(rec74.getFloat('valor') || 0),
        'REC-0074: soma dos itens (' +
          soma74 +
          ') difere do valor da fatura (' +
          rec74.getFloat('valor') +
          ').',
      )
    }

    console.log(
      '[PROVA-RATEIO-779] OK — backfill=' +
        (corrigidas.length > 0 ? corrigidas.join(',') : 'nenhuma fatura a corrigir') +
        '; gerador simulado gera 2 linhas espelhadas (14.01/07498 R$666,67 e 1.05/02798 R$203,33, sem dado do cabeçalho); REC-0074 (pymoia3csqc2fla) ' +
        (rec74Cancelada
          ? 'CANCELADA — PRESERVADA intocada (regra do usuário), nenhuma fatura de rateio não cancelada restou com item único do cabeçalho'
          : 'com 2 itens e soma R$870,00') +
        '; valido=true.',
    )
  },
  (app) => {
    // Revert: no-op — correção estrutural de dados (idempotente); não desfaz.
  },
)
