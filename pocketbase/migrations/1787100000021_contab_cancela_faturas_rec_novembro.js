/// <reference path="../pb_data/types.d.ts" />
// 1787100000021 — Contabilidade: pasta de novembro deve mostrar APENAS NOTAS
// FISCAIS (pedido do usuário ao ver lançamentos REC na listagem do mês).
//
// Diagnóstico provado no banco (leitura, v0.0.983):
//   • Os únicos lançamentos com "REC" no numero_nota são REC-003, REC-004,
//     REC-099-SUBST e REC-099-SUBST-3 — TODOS já com status_lancamento='cancelado'.
//   • REC-020 e REC-053 não têm NENHUM lançamento contábil (ativo ou cancelado)
//     via invoice_id — suas faturas (invoices) têm notas reais ativas
//     (NF-e 246701/NFS-e 9 e NF-e 246704/NFS-e 28), que permanecem.
//   • Lançamentos das notas 17, 55, 56, 59, 63 (faturas REC-0042/087/090/103/110)
//     já cancelados em rodadas anteriores (1787100000011/12/17/18).
//
// Ação desta migration (defensiva, idempotente — blindagem do estado final):
//   cancela (NUNCA apaga) qualquer lançamento de competência 2026-11 que seja
//   fatura REC sem nota (invoice_id → invoices.numero começa com "REC" e sem
//   numero_nfse/numero_nfe_oficial) ou cujo numero_nota próprio comece com
//   "REC", se ainda estiver ativo. Para cada um grava cancel_motivo textual com
//   a fatura e o motivo do usuário ("deixar apenas notas fiscais"). Já
//   cancelados: no-op.
//
// NÃO mexe nas manuais 001–006, 33 (já cancelada), 35 e 37 de novembro (notas
// fiscais, permanecem) nem em qualquer lançamento de outra competência.
migrate((app) => {
  var TAG = 'CONTAB-REC-21'
  var COMPETENCIA = '2026-11'
  var FATURAS_ALVO = ['REC-0042', 'REC-020', 'REC-053', 'REC-087', 'REC-090', 'REC-103', 'REC-110']

  function ehFaturaRecSemNota(inv) {
    if (!inv) return false
    var numero = String(inv.getString('numero') || '')
      .trim()
      .toUpperCase()
    if (numero.indexOf('REC') !== 0) return false
    // Se tem nota fiscal emitida (NFS-e ou NF-e oficial), NÃO é alvo — é nota.
    if (String(inv.getString('numero_nfse') || '').trim() !== '') return false
    if (String(inv.getString('numero_nfe_oficial') || '').trim() !== '') return false
    return true
  }

  // ---------- 1) Índice de faturas-alvo por id (invoices) ----------
  var alvoPorInvoiceId = {}
  for (var f = 0; f < FATURAS_ALVO.length; f++) {
    var rec = FATURAS_ALVO[f]
    var achadas = app.findRecordsByFilter('invoices', 'numero = "' + rec + '"', '-created', 10, 0)
    for (var fa = 0; fa < (Array.isArray(achadas) ? achadas.length : 0); fa++) {
      var inv = achadas[fa]
      alvoPorInvoiceId[inv.id] = {
        rec: rec,
        ehFaturaSemNota: ehFaturaRecSemNota(inv),
        numeroOficial:
          String(inv.getString('numero_nfse') || '').trim() ||
          String(inv.getString('numero_nfe_oficial') || '').trim(),
      }
    }
  }
  console.log(
    TAG +
      ' faturas-alvo localizadas na coleção invoices: ' +
      Object.keys(alvoPorInvoiceId).length +
      ' de ' +
      FATURAS_ALVO.length +
      '.',
  )

  // ---------- 2) Varre lançamentos de 2026-11 ----------
  var stats = { cancelados: 0, jaCancelados: 0, mantidos: 0, erros: 0 }
  var pg = 1
  while (true) {
    var lote = app.findRecordsByFilter(
      'accounting_invoices',
      'competencia = "' + COMPETENCIA + '"',
      '-created',
      500,
      (pg - 1) * 500,
    )
    if (!Array.isArray(lote) || lote.length === 0) break
    for (var i = 0; i < lote.length; i++) {
      var r = lote[i]
      var status = String(r.getString('status_lancamento') || '').trim()
      var numeroNota = String(r.getString('numero_nota') || '').trim()
      var invoiceId = String(r.getString('invoice_id') || '').trim()
      var rotulo =
        'lançamento ' +
        r.id +
        ' (numero_nota ' +
        (numeroNota || 'S/N') +
        ', invoice_id ' +
        (invoiceId || 'vazio') +
        ')'

      // a) Lançamento cujo próprio numero_nota é fatura REC (sistema).
      var ehRecProprio = /^REC/i.test(numeroNota)
      // b) Lançamento apontando para fatura-alvo via invoice_id.
      var alvo = alvoPorInvoiceId[invoiceId]
      var ehAlvo = (alvo && (alvo.ehFaturaSemNota || status === 'cancelado')) || false

      if (status === 'cancelado') {
        stats.jaCancelados++
        console.log(TAG + ' [JÁ CANCELADO] ' + rotulo + ' — no-op (idempotência).')
        continue
      }

      if (!ehRecProprio && !ehAlvo) {
        stats.mantidos++
        continue
      }

      try {
        var refFatura = alvo ? alvo.rec : numeroNota
        var notaOficial = alvo && alvo.numeroOficial ? alvo.numeroOficial : ''
        var motivo =
          'Cancelado a pedido do usuário em ' +
          new Date().toISOString().slice(0, 10) +
          ' — competência 2026-11 deve conter APENAS NOTAS FISCAIS. Referência: fatura ' +
          refFatura +
          (notaOficial ? ' (nota oficial ' + notaOficial + ')' : ' sem nota fiscal emitida') +
          '; lançamento mantido no banco apenas marcado como cancelado (nada é apagado).'
        r.set('status_lancamento', 'cancelado')
        r.set('cancel_motivo', motivo)
        app.save(r)
        stats.cancelados++
        console.log(TAG + ' [CANCELADO] ' + rotulo + ' — fatura ' + refFatura + '.')
      } catch (errC) {
        stats.erros++
        console.error(TAG + ' falha ao cancelar ' + rotulo + ': ' + errC)
      }
    }
    if (lote.length < 500) break
    pg++
    if (pg > 20) break
  }

  // ---------- 3) PROVA inline: nenhum lançamento ATIVO de 2026-11 com REC ----------
  try {
    var restantes = 0
    var pgP = 1
    while (true) {
      var loteP = app.findRecordsByFilter(
        'accounting_invoices',
        'competencia = "' + COMPETENCIA + '"',
        '-created',
        500,
        (pgP - 1) * 500,
      )
      if (!Array.isArray(loteP) || loteP.length === 0) break
      for (var ip = 0; ip < loteP.length; ip++) {
        var rp = loteP[ip]
        var stP = String(rp.getString('status_lancamento') || '').trim()
        if (stP === 'cancelado') continue
        var nnP = String(rp.getString('numero_nota') || '').trim()
        var invP = String(rp.getString('invoice_id') || '').trim()
        var recP =
          /^REC/i.test(nnP) || (alvoPorInvoiceId[invP] && alvoPorInvoiceId[invP].ehFaturaSemNota)
        if (recP) restantes++
      }
      if (loteP.length < 500) break
      pgP++
      if (pgP > 20) break
    }
    console.log(
      TAG +
        ' PROVA: lançamentos ATIVOS de 2026-11 referentes a fatura REC (sem nota): ' +
        restantes +
        ' (esperado 0). RESUMO: cancelados agora ' +
        stats.cancelados +
        ' | já cancelados ' +
        stats.jaCancelados +
        ' | mantidos ' +
        stats.mantidos +
        ' | erros ' +
        stats.erros,
    )
    if (restantes !== 0) {
      throw new Error(
        TAG + ' PROVA FALHOU: ainda existem ' + restantes + ' lançamentos REC ativos em 2026-11.',
      )
    }
  } catch (errP) {
    console.error(TAG + ' erro na prova inline: ' + errP)
    throw errP
  }

  console.log(TAG + ' concluído (idempotente; nenhum registro apagado).')
})
