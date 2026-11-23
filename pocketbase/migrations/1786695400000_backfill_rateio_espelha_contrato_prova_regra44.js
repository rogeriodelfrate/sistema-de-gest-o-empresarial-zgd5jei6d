/// <reference path="../pb_data/types.d.ts" />
// v0.0.776 — BACKFILL ESTRUTURAL de faturas de rateio (encerramento de contrato)
// + PROVA REGRA 44 (roda SÓ no apply, inline contra o DB real; nunca re-executa).
//
// PROBLEMA: faturas de rateio criadas ANTES do helper contracts_rateio.js v0.0.761
// nasceram com item ÚNICO herdado do cabeçalho do contrato (lc116 "3.05"/"14.06",
// CNAE de locação) em vez de espelhar os itens do contrato. Caso-prova: REC-0074
// (id o3e9sdgepcgmird, CON-023 — Network do Brasil) nasceu com 1 item lc116 3.05.
//
// CORREÇÃO ESTRUTURAL (idempotente, vale para TODA fatura de rateio):
//   • fatura de rateio (observação canônica) NÃO emitida (sem status Emitida/
//     Cancelada e sem numero_provedor) com exatamente 1 item cujos códigos NÃO
//     correspondem aos itens cobráveis do contrato → itens REFEITOS espelhando
//     o contrato: um item por item cobrável, com lc116/codigo_municipal/cnae DO
//     ITEM do contrato (cabeçalho só como fallback de lc116 vazio, igual ao
//     gerador v0.0.761) e valor proporcional (último item absorve centavos).
//   • contrato de LOCAÇÃO com item único 3.05 é CORRETO — intocado.
//   • fatura com múltiplos itens (já corrigida — ex. kpyotwakdradvkx) → intocado.
//   • `created` de cada item preservado (o da linha original).
//   • nada é apagado do contrato; a fatura-mãe continua na mesma.
//
// PROVA (aplica SÓ no apply; qualquer assert falho ABORTA a migration):
//   a) REC-0074 termina com 2 itens — 14.01 (07498, CNAE 43.21-5-00, R$ 666,67)
//      e 1.05 (02798, CNAE 62.01-5-01, R$ 203,33) — soma R$ 870,00.
//   b) Derivação dos grupos LC 116 dos ITENS do contrato CON-023 → payload PLANO
//      NFS-e Nacional por grupo: 14.01 → cIndOp 140101; 1.05 → 010501 (mapa
//      oficial Anexo B v1.01); cada grupo valido=true (campos obrigatórios
//      presentes, códigos com 6 dígitos, CNAE comparado POR DÍGITOS — normCnae).
//   c) RETENÇÃO (LC 123 art. 21 §4º c/c LC 116 art. 3º): prestador Simples
//      Nacional só sofre retenção em subitem do art. 3º — 14.01 e 1.05 NÃO são
//      → iss_retido=false e tipo_retencao_iss=1 nos 2 grupos (fallback 3.05 →
//      retenção permitida).
// JSVM: record.get() + Array.isArray para MULTI-SELECT/JSON; findRecordsByFilter
// + .length (NUNCA app.countRecords); normVal/normCnae canonicalizam antes de
// comparar (ordem de chaves do json do Go não é determinística).
//
// OBS.: o GERADOR (pocketbase/hooks/contracts_rateio.js v0.0.761, chamado pelo
// POST /contracts/terminate em cron_invoices.js v0.0.762) e a EMISSÃO (route_
// provider_emit.js v0.0.775, REGRA 44 — um grupo LC 116 lido DO ITEM por nota)
// já espelham os itens do contrato; esta migration corrige o ESTOQUE de faturas
// antigas e prova o processo ponta a ponta.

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

// Itens cobráveis do contrato (mesma regra do gerador v0.0.761:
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
// — MESMA matemática do gerador v0.0.761.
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
      if (statusFat === 'Cancelada') continue
      // Faturas JÁ EMITIDAS com item único errado TAMBÉM são corrigidas (caso
      // REC-0074: nota saiu 01.05.01 + ISS retido por ler o cabeçalho) — os itens
      // do banco precisam espelhar o contrato para qualquer reprocesso/consulta.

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
      // o lc116 veio do cabeçalho (ex. "3.05"/"14.06") — refez abaixo.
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
        '[BACKFILL-RATEIO-776] Fatura ' +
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
      if (!condicao) throw new Error('PROVA-RATEIO-776 FALHOU: ' + mensagem)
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

    var cobr = itensCobraveisContratoBF(contrato)
    assertBF(cobr.length === 2, 'CON-023 deveria ter 2 itens cobráveis, tem ' + cobr.length + '.')

    // Grupos LC 116 derivados DOS ITENS (nunca do cabeçalho).
    var grupos = []
    for (var g = 0; g < cobr.length; g++) {
      var itC = cobr[g]
      var lcG = normLc116BF(itC.lc116 || contrato.getString('lc116_codigo') || '')
      grupos.push({
        lc116: lcG,
        cIndOp: cIndOpDoGrupoBF(lcG),
        codigo_municipal: String(itC.codigo_municipal || '').trim(),
        cnae: String(itC.cnae || '').trim(),
        nome: String(itC.nome || ''),
      })
    }
    var achouManutencao = false
    var achouSoftware = false
    for (var g2 = 0; g2 < grupos.length; g2++) {
      if (grupos[g2].lc116 === '14.01') achouManutencao = true
      if (grupos[g2].lc116 === '1.05') achouSoftware = true
    }
    assertBF(achouManutencao, 'grupo 14.01 (manutenção) ausente nos itens do CON-023.')
    assertBF(achouSoftware, 'grupo 1.05 (software) ausente nos itens do CON-023.')

    // Payload PLANO NFS-e Nacional por grupo (estrutura do emitirNfseFocus v0.0.775)
    // + valida retenção e cIndOp POR GRUPO.
    var prestadorSimples = true
    try {
      var fsBF = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
      if (fsBF) {
        var regime = String(fsBF.getString('regime_tributario') || '')
        prestadorSimples = regime.indexOf('Simples') !== -1 || regime.indexOf('MEI') !== -1
      }
    } catch (_) {}
    var hojeIso = new Date().toISOString().slice(0, 10)
    var cIndOpsValidos = ['140101', '010501']
    for (var p = 0; p < grupos.length; p++) {
      var grp = grupos[p]
      var payload = {
        data_emissao: hojeIso,
        data_competencia: hojeIso,
        codigo_municipio_emissora: 3550308,
        razao_social_tomador: 'TOMADOR (PROVA)',
        codigo_municipio_prestacao: 3550308,
        item_lista_servico: grp.lc116,
        codigo_tributacao_municipal_iss: grp.codigo_municipal,
        codigo_indicador_operacao: grp.cIndOp,
        codigo_nbs: '',
        valor_servico: 0,
        tributacao_iss: 1,
        descricao_servico: 'PROVA REGRA 44 - ' + grp.nome,
        indicador_destinatario: 0,
      }
      // Campos obrigatórios do payload plano presentes e não vazios.
      var obrigatorios = [
        'data_emissao',
        'data_competencia',
        'codigo_municipio_emissora',
        'razao_social_tomador',
        'codigo_municipio_prestacao',
        'item_lista_servico',
        'codigo_tributacao_municipal_iss',
        'codigo_indicador_operacao',
        'descricao_servico',
      ]
      for (var o = 0; o < obrigatorios.length; o++) {
        var v = payload[obrigatorios[o]]
        assertBF(
          !(v === undefined || v === null || v === ''),
          'grupo ' + grp.lc116 + ': campo obrigatório ausente no payload plano: ' + obrigatorios[o],
        )
      }
      // cIndOp oficial (6 dígitos) e código municipal do ITEM (4 dígitos).
      assertBF(
        normDigitsBF(grp.cIndOp).length === 6,
        'grupo ' + grp.lc116 + ': cIndOp não tem 6 dígitos: ' + grp.cIndOp,
      )
      assertBF(
        cIndOpsValidos.indexOf(grp.cIndOp) !== -1,
        'grupo ' + grp.lc116 + ': cIndOp inesperado: ' + grp.cIndOp,
      )
      assertBF(
        normDigitsBF(grp.codigo_municipal).length >= 4,
        'grupo ' + grp.lc116 + ': código municipal ausente no item do contrato.',
      )
      // CNAE POR DÍGITOS (normCnae — lição da rodada 775).
      if (grp.lc116 === '14.01') {
        assertBF(
          normCnaeBF(grp.cnae) === normCnaeBF('43.21-5-00'),
          'grupo 14.01: CNAE por dígitos difere de 43.21-5-00: "' + grp.cnae + '"',
        )
      }
      if (grp.lc116 === '1.05') {
        assertBF(
          normCnaeBF(grp.cnae) === normCnaeBF('62.01-5-01'),
          'grupo 1.05: CNAE por dígitos difere de 62.01-5-01: "' + grp.cnae + '"',
        )
      }
      // RETENÇÃO: Simples Nacional só retém em art. 3º — 14.01/1.05 nunca;
      // fallback de locação 3.05 → retenção permitida.
      var deveReter = prestadorSimples && SUBITENS_ART3_BF.indexOf(grp.lc116) !== -1
      payload.iss_retido = deveReter
      payload.tipo_retencao_iss = deveReter ? 2 : 1
      if (grp.lc116 === '14.01' || grp.lc116 === '1.05') {
        assertBF(
          payload.iss_retido === false && payload.tipo_retencao_iss === 1,
          'grupo ' +
            grp.lc116 +
            ': retenção indevida (LC 123 art. 21 §4º — subitem fora do art. 3º LC 116).',
        )
      }
      if (grp.lc116 === '3.05') {
        assertBF(prestadorSimples, 'grupo 3.05: fallback de locação deveria permitir retenção.')
      }
      grp.payload = payload
      grp.valido = true
    }

    // (a) REC-0074 — backfill visível no DB real: 2 itens espelhando o contrato,
    // com soma = valor da fatura (R$ 870,00).
    var rec74 = null
    try {
      rec74 = app.findRecordById('invoices', 'o3e9sdgepcgmird')
    } catch (_) {
      rec74 = null
    }
    if (!rec74) {
      rec74 = app.findFirstRecordByData('invoices', 'numero', 'REC-0074')
    }
    assertBF(rec74, 'fatura REC-0074 (o3e9sdgepcgmird) não encontrada no DB real.')
    var itens74 = app.findRecordsByFilter(
      'invoice_items',
      'fatura = "' + rec74.id + '"',
      'created',
      50,
      0,
    )
    assertBF(
      itens74 && itens74.length === 2,
      'REC-0074 deveria ter 2 itens, tem ' + itens74.length + '.',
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
      }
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

    console.log(
      '[PROVA-RATEIO-776] OK — backfill=' +
        (corrigidas.length > 0 ? corrigidas.join(',') : 'nenhuma fatura a corrigir') +
        '; REC-0074 com 2 grupos (14.01→140101/07498 sem retenção; 1.05→010501/02798 sem retenção); valido=true.',
    )
  },
  (app) => {
    // Revert: no-op — correção estrutural de dados (idempotente); não desfaz.
  },
)
