// pocketbase/migrations/1787100000017_cancela_manuais_duplicadas_novembro.js
// =============================================================================
// CANCELA LANÇAMENTOS MANUAIS DUPLICADOS — CONTABILIDADE, competência 2026-11
// =============================================================================
// CONTEXTO PROVADO NO BANCO: a conciliação retroativa (1787100000012) criou os
// lançamentos automáticos (origem_lancamento='sistema', com invoice_id) das
// notas de serviço de novembro. O usuário também criou hoje LANÇAMENTOS
// MANUAIS (origem_lancamento='manual', SEM invoice_id) das MESMAS notas —
// números "001".."006", "33" — que passaram a DUPLICAR as automáticas.
// Exemplo provado: nota 33 (CTR CTRC Campinas, R$ 4.970,00) existe em linha
// manual (competência 2026-11) e em linha automática (a automática ficou com
// competência 2026-10 — PEGADINHA: a comparação de duplicidade é pelo NÚMERO
// da nota/fatura de origem, NUNCA pela competência).
//
// REGRA DO USUÁRIO (literal): "excluir somente se estiver em duplicidade".
//   - linha manual + existe lançamento AUTOMÁTICO ATIVO da MESMA nota
//     (mesmo número numérico e mesmo valor, ou mesma fatura de origem) →
//     CANCELAR a manual (status_lancamento='cancelado' + cancel_motivo
//     textual; NUNCA apagar — preserva histórico);
//   - linha manual SEM automática equivalente → é ÚNICA e fica INTOCADA.
//
// NÃO TOCA: linhas automáticas, lançamentos já cancelados (inclui os das mães
// REC-087/090/103/110 cancelados pela 1787100000011), competências != 2026-11
// (nada de dezembro) e faturas.
//
// IDEMPOTENTE: um manual já cancelado com este motivo não é re-tocado; em banco
// vazio ou sem duplicidade a migração é no-op.
// =============================================================================

migrate(
  (app) => {
    function r2(v) {
      return Math.round((Number(v) || 0) * 100) / 100
    }
    // "0010"/"33 " → "33" (mesma normalização da 1787100000012)
    function chaveNumero(txt) {
      var s = String(txt || '').trim()
      var m = s.match(/(\d+)\s*$/)
      return m ? String(parseInt(m[1], 10)) : s
    }

    var COMP_ALVO = '2026-11'
    var MOTIVO =
      'Cancelada — duplicidade com lançamento automático da conciliação para a mesma nota'

    // ---------- 1) índice dos lançamentos AUTOMÁTICOS ATIVOS por número ----------
    // (qualquer competência — a duplicidade é pelo número da nota, não pela
    // competência: a automática da nota 33 está em 2026-10)
    var autoPorNumero = {} // numero normalizado → { ids: [], invoiceIds: [], valores: [] }
    var pgA = 0
    while (true) {
      var autos = []
      try {
        autos = app.findRecordsByFilter(
          'accounting_invoices',
          'origem_lancamento = "sistema" && status_lancamento = "ativo"',
          'created',
          500,
          pgA * 500,
        )
      } catch (errA) {
        console.error('[DEDUPE-NOV] falha ao indexar automáticos: ' + errA)
        break
      }
      if (!autos || autos.length === 0) break
      for (var ia = 0; ia < autos.length; ia++) {
        var num = chaveNumero(autos[ia].getString('numero_nota'))
        if (!num) continue
        var chave = num
        if (!autoPorNumero[chave]) autoPorNumero[chave] = { ids: [], invoiceIds: [], valores: [] }
        autoPorNumero[chave].ids.push(autos[ia].id)
        try {
          autoPorNumero[chave].invoiceIds.push(String(autos[ia].getString('invoice_id') || ''))
        } catch (_) {}
        autoPorNumero[chave].valores.push(r2(autos[ia].getFloat('valor_total') || 0))
      }
      if (autos.length < 500) break
      pgA++
      if (pgA > 40) break
    }

    // ---------- 2) varredura dos MANUAIS ATIVOS da competência 2026-11 ----------
    var stats = { manuaisVarridos: 0, canceladasPorDuplicidade: 0, unicasIntactas: 0, erros: 0 }
    var pgM = 0
    while (true) {
      var manuais = []
      try {
        manuais = app.findRecordsByFilter(
          'accounting_invoices',
          'origem_lancamento = "manual" && status_lancamento = "ativo" && competencia = "2026-11"',
          'created',
          200,
          pgM * 200,
        )
      } catch (errM) {
        console.error('[DEDUPE-NOV] falha ao varrer manuais: ' + errM)
        break
      }
      if (!manuais || manuais.length === 0) break

      for (var im = 0; im < manuais.length; im++) {
        var manual = manuais[im]
        stats.manuaisVarridos++
        var numeroManual = chaveNumero(manual.getString('numero_nota'))
        var valorManual = r2(manual.getFloat('valor_total') || 0)
        var candidato = autoPorNumero[numeroManual]

        // Sem automática ativa com o mesmo número → manual é ÚNICA: fica.
        if (!candidato) {
          stats.unicasIntactas++
          console.log(
            '[DEDUPE-NOV][MANTIDA] manual ' +
              manual.id +
              ' (nota ' +
              numeroManual +
              ', R$ ' +
              valorManual.toFixed(2) +
              '): sem automática ativa equivalente — permanece ativa.',
          )
          continue
        }

        // Duplicidade = mesma nota E mesmo valor (tolerância de centavos),
        // OU mesma nota E mesma fatura de origem (via invoice_id observado no
        // manual quando existir — manuais de usuário normalmente não têm).
        var igualValor = false
        for (var iv = 0; iv < candidato.valores.length; iv++) {
          if (Math.abs(candidato.valores[iv] - valorManual) <= 0.01) {
            igualValor = true
            break
          }
        }
        var invoiceManual = ''
        try {
          invoiceManual = String(manual.getString('invoice_id') || '').trim()
        } catch (_) {}
        var mesmoOrigem = false
        if (invoiceManual && candidato.invoiceIds.indexOf(invoiceManual) !== -1) mesmoOrigem = true

        if (!igualValor && !mesmoOrigem) {
          stats.unicasIntactas++
          console.log(
            '[DEDUPE-NOV][MANTIDA] manual ' +
              manual.id +
              ' (nota ' +
              numeroManual +
              ', R$ ' +
              valorManual.toFixed(2) +
              '): automática de mesmo número tem valor/origem diferente — permanece ativa.',
          )
          continue
        }

        // DUPLICIDADE CONFIRMADA → cancelar a manual (nunca apagar)
        try {
          manual.set('status_lancamento', 'cancelado')
          manual.set('cancel_motivo', MOTIVO)
          app.save(manual)
          stats.canceladasPorDuplicidade++
          console.log(
            '[DEDUPE-NOV][CANCELADA] manual ' +
              manual.id +
              ' (nota ' +
              numeroManual +
              ', R$ ' +
              valorManual.toFixed(2) +
              ') — duplicidade com automática(s) ' +
              candidato.ids.join(', ') +
              '.',
          )
        } catch (errC) {
          stats.erros++
          console.error('[DEDUPE-NOV] falha ao cancelar manual ' + manual.id + ': ' + errC)
        }
      }

      if (manuais.length < 200) break
      pgM++
      if (pgM > 40) break
    }

    // ---------- 3) PROVA: nota 33 exatamente uma vez ativa em 2026-11 ----------
    try {
      var ativas33 = app.findRecordsByFilter(
        'accounting_invoices',
        'status_lancamento = "ativo" && competencia = "2026-11" && numero_nota ~ "33"',
        '',
        100,
        0,
      )
      var conta33 = 0
      for (var i3 = 0; i3 < ativas33.length; i3++) {
        if (chaveNumero(ativas33[i3].getString('numero_nota')) === '33') conta33++
      }
      console.log(
        '[DEDUPE-NOV] RESUMO: manuais de 2026-11 varridos ' +
          stats.manuaisVarridos +
          ' | cancelados por duplicidade ' +
          stats.canceladasPorDuplicidade +
          ' | únicos intactos ' +
          stats.unicasIntactas +
          ' | erros ' +
          stats.erros +
          ' | PROVA nota 33 ativa em 2026-11: ' +
          conta33 +
          ' linha(s) (esperado 1).',
      )
    } catch (errP) {
      console.error('[DEDUPE-NOV] falha na prova da nota 33: ' + errP)
    }
    console.log('[DEDUPE-NOV] concluído (idempotente).')
  },
  (app) => {
    // down: nada reversível — correção de dado puro (idempotente)
  },
)
