/// <reference path="../pb_data/types.d.ts" />
// 1787100000018 — Contabilidade: corrige duplicidade das manuais incluídas HOJE
// (novembro), diagnóstico já provado no banco (v0.0.972 foi no-op porque as
// manuais de hoje nasceram com origem_lancamento/status_lancamento VAZIOS).
//
// Alvo restrito — lançamentos MANUAIS criados a partir de 2026-12-07
// (invoice_id vazio + campos do ciclo vazios; automática sempre tem invoice_id):
//   • Nota 33 (MEDCOF CURITIBA, R$ 4.970,00): DUPLICA a automática ATIVA da
//     mesma nota 33 (REC-060-SRV, mesmo valor) com competência OUTUBRO →
//     CANCELADA com motivo textual (histórico preservado, nunca delete).
//   • Notas 001–006 (Rio Tocantins, Solar dos Nunes, Toulouse, Marisa Letícia,
//     Alto da Lapa II...): sem automática ativa da mesma nota em QUALQUER
//     competência → MANUTIDAS ativas, apenas com origem/status completados.
//
// Regra decidida pelo usuário: cancelar SOMENTE as em duplicidade com
// automática da mesma nota (número normalizado + valor ±1 centavo); manuais
// únicas permanecem. Idempotente: campos do ciclo vazios = ainda não tratada.
// Não altera NENHUM lançamento automático (somente lê) nem linhas de rodadas
// anteriores (REC-087/090/103/110/120 — já canceladas/corrigidas de propósito).
migrate((app) => {
  var TAG = 'CONTAB-DUP-18'
  var MOTIVO_BASE =
    'Cancelada — duplicidade com lançamento automático da conciliação para a mesma nota.'

  function chaveNumero(txt) {
    var m = String(txt || '')
      .trim()
      .match(/(\d+)\s*$/)
    return m ? parseInt(m[1], 10) : null
  }

  // ---------- 1) Manuais de hoje ainda sem origem/status (varredura ampla) ----------
  var manuaisDeHoje = []
  var pg = 1
  while (true) {
    var lote = app.findRecordsByFilter(
      'accounting_invoices',
      'invoice_id = "" && created >= "2026-12-07 00:00:00"',
      '-created',
      200,
      (pg - 1) * 200,
    )
    if (!Array.isArray(lote) || lote.length === 0) break
    for (var i = 0; i < lote.length; i++) {
      var r = lote[i]
      // Filtro fino NO JS: campos do ciclo vazios (não confiar em filtro
      // composto por campo possivelmente vazio — padrão v0.0.725/739/743).
      var origem = String(r.getString('origem_lancamento') || '').trim()
      var status = String(r.getString('status_lancamento') || '').trim()
      if (origem !== '' || status !== '') continue // já tratada (idempotência)
      manuaisDeHoje.push(r)
    }
    if (lote.length < 200) break
    pg++
    if (pg > 40) break
  }
  console.log(TAG + ' manuais de hoje pendentes (campos do ciclo vazios): ' + manuaisDeHoje.length)

  // ---------- 2) Índice de automáticas ATIVAS por nota normalizada (qualquer competência) ----------
  var porNota = {}
  var pgA = 1
  while (true) {
    var loteA = app.findRecordsByFilter(
      'accounting_invoices',
      'invoice_id != ""',
      '-created',
      500,
      (pgA - 1) * 500,
    )
    if (!Array.isArray(loteA) || loteA.length === 0) break
    for (var ja = 0; ja < loteA.length; ja++) {
      var ra = loteA[ja]
      var statusA = String(ra.getString('status_lancamento') || '').trim()
      if (statusA === 'cancelado') continue // automática já cancelada não gera duplicidade
      var nA = chaveNumero(ra.getString('numero_nota'))
      if (nA === null) continue
      if (!porNota[nA]) porNota[nA] = []
      porNota[nA].push(ra)
    }
    if (loteA.length < 500) break
    pgA++
    if (pgA > 20) break
  }

  // ---------- 3) Confronto individual: cancela duplicadas, mantém únicas ----------
  var stats = { canceladas: 0, mantidas: 0, erros: 0 }
  for (var im = 0; im < manuaisDeHoje.length; im++) {
    var manual = manuaisDeHoje[im]
    var nM = chaveNumero(manual.getString('numero_nota'))
    var valorM = Number(manual.getString('valor_total') || 0)
    var rotulo =
      'manual ' +
      manual.id +
      ' (nota ' +
      String(manual.getString('numero_nota') || 'S/N') +
      ', R$ ' +
      valorM.toFixed(2) +
      ', competência ' +
      String(manual.getString('competencia') || '?') +
      ')'

    var duplicata = null
    if (nM !== null && porNota[nM]) {
      for (var ia = 0; ia < porNota[nM].length; ia++) {
        var auto = porNota[nM][ia]
        var valorA = Number(auto.getString('valor_total') || 0)
        if (Math.abs(valorA - valorM) <= 0.01) {
          duplicata = auto
          break
        }
      }
    }

    try {
      if (duplicata) {
        var refDesc =
          'nota ' +
          String(duplicata.getString('numero_nota') || 'S/N') +
          ' (fatura ' +
          String(duplicata.getString('invoice_id') || '') +
          ', competência ' +
          String(duplicata.getString('competencia') || '?') +
          ')'
        manual.set('status_lancamento', 'cancelado')
        manual.set('origem_lancamento', 'manual')
        manual.set(
          'cancel_motivo',
          MOTIVO_BASE +
            ' Lançamento manual incluído em duplicidade na pasta mensal; referência: lançamento automático da ' +
            refDesc +
            '.',
        )
        app.save(manual)
        stats.canceladas++
        console.log(
          TAG + ' [CANCELADA] ' + rotulo + ' — duplicidade com automática ' + refDesc + '.',
        )
      } else {
        manual.set('origem_lancamento', 'manual')
        manual.set('status_lancamento', 'ativo')
        app.save(manual)
        stats.mantidas++
        console.log(
          TAG +
            ' [MANTIDA] ' +
            rotulo +
            ' — sem duplicata automática da mesma nota; permanece ativa (origem/status completados).',
        )
      }
    } catch (errC) {
      stats.erros++
      console.error(TAG + ' falha ao gravar ' + rotulo + ': ' + errC)
    }
  }

  // ---------- 4) PROVA inline: nota 33 uma única vez ATIVA NO TOTAL ----------
  // A automática ativa da nota 33 está em OUTUBRO (REC-060-SRV); a manual de
  // novembro fica cancelada. Varredura global (status vazio = ativo, linhas
  // antigas não têm o campo preenchido — nunca filtrar por campo possivelmente
  // vazio): exatamente 1 ativa da nota 33 no acervo, e ela é automática.
  try {
    var todas = app.findRecordsByFilter('accounting_invoices', '', '-created', 500, 0)
    var ativas33 = []
    var canceladas33 = []
    for (var iv = 0; iv < todas.length; iv++) {
      var rv = todas[iv]
      if (chaveNumero(rv.getString('numero_nota')) !== 33) continue
      var stV = String(rv.getString('status_lancamento') || '').trim()
      if (stV === 'cancelado') {
        canceladas33.push(rv)
      } else {
        ativas33.push(rv)
      }
    }
    var descAtivas = []
    for (var ia2 = 0; ia2 < ativas33.length; ia2++) {
      descAtivas.push(
        ativas33[ia2].getString('competencia') +
          '/' +
          (ativas33[ia2].getString('invoice_id') ? 'automática' : 'manual'),
      )
    }
    console.log(
      TAG +
        ' PROVA nota 33 no acervo: ' +
        ativas33.length +
        ' ativa(s) (esperado 1 — a automática de outubro) [' +
        descAtivas.join(', ') +
        '] e ' +
        canceladas33.length +
        ' cancelada(s) com motivo. RESUMO: canceladas ' +
        stats.canceladas +
        ' | mantidas ' +
        stats.mantidas +
        ' | erros ' +
        stats.erros,
    )
    if (ativas33.length !== 1 || !String(ativas33[0].getString('invoice_id') || '').trim()) {
      throw new Error(
        TAG +
          ' PROVA FALHOU: nota 33 deveria ter exatamente 1 lançamento ativo no total (a automática), tem ' +
          ativas33.length +
          '.',
      )
    }
  } catch (errP) {
    console.error(TAG + ' erro na prova inline: ' + errP)
    throw errP
  }

  console.log(TAG + ' concluído (idempotente).')
})
