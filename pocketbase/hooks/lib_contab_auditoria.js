// pocketbase/hooks/lib_contab_auditoria.js
// =============================================================================
// LÓGICA DA AUDITORIA CONTÁBIL (Peça 2) — executar() → objeto com:
//   casos: faturas-mãe bipartidas tipo serviço cujo lançamento ATIVO nasceu
//          com o TOTAL (≠ valor_servicos) — a assinatura do erro da REC-120.
//   lancamentos_nov_dez: TODOS os lançamentos de nov/dez × fatura de origem.
//   comparativo: por mês, soma dos lançamentos × soma das notas emitidas
//                (serviço × NFS-e; material × NF-e), item a item.
// Somente LEITURA — nada persiste. NÃO usa campo suspeito como filtro
// (status_servico etc.): audita pelo cruzamento real lançamento → fatura.
// =============================================================================
module.exports = { executar: executar }
console.log('[LIB_CARREGADA] lib_contab_auditoria.js | via require')

function executar() {
  var res = {
    ok: false,
    casos: [],
    lancamentos_nov_dez: [],
    comparativo: { '2026-11': {}, '2026-12': {} },
    maes_bipartidas: [],
  }

  try {
    // ---------- faturas do período (nov + dez/2026, por data_emissao) ----------
    var faturas = []
    try {
      faturas = $app.findRecordsByFilter(
        'invoices',
        'data_emissao >= "2026-11-01 00:00:00.000Z" && data_emissao < "2027-01-01 00:00:00.000Z"',
        'data_emissao',
        500,
        0,
      )
    } catch (err1) {
      res.erro_faturas = String(err1)
    }

    // índice por id
    var porId = {}
    for (var i = 0; i < faturas.length; i++) porId[faturas[i].id] = faturas[i]

    // ---------- lançamentos (todas origens) das competências nov/dez ----------
    var lans = []
    try {
      lans = $app.findRecordsByFilter(
        'accounting_invoices',
        'competencia = "2026-11" || competencia = "2026-12"',
        'competencia',
        500,
        0,
      )
    } catch (err2) {
      res.erro_lancamentos = String(err2)
    }

    // ---------- TODAS as faturas-mãe bipartidas tipo serviço (qualquer data) ----------
    var maes = []
    try {
      maes = $app.findRecordsByFilter(
        'invoices',
        "nota_divisao = 'mae' && tipo = 'servico' && valor_servicos > 0",
        'data_emissao',
        500,
        0,
      )
    } catch (err3) {
      res.erro_maes = String(err3)
    }

    // ---------- lançamento por invoice (nov/dez; fallback global p/ mães de outro mês) ----------
    function lansDe(invoiceId) {
      var out = []
      for (var j = 0; j < lans.length; j++) {
        if (String(lans[j].getString('invoice_id') || '') === invoiceId) out.push(lans[j])
      }
      return out
    }
    function lansDeGlobal(invoiceId) {
      var out = lansDe(invoiceId)
      if (out.length > 0) return out
      try {
        return $app.findRecordsByFilter(
          'accounting_invoices',
          'invoice_id = "' + invoiceId + '"',
          'created',
          50,
          0,
        )
      } catch (_) {
        return out
      }
    }

    function resumoFatura(f) {
      return {
        id: f.id,
        numero: String(f.getString('numero') || ''),
        tipo: String(f.getString('tipo') || ''),
        status: String(f.getString('status') || ''),
        nota_divisao: String(f.getString('nota_divisao') || ''),
        valor: f.getFloat('valor'),
        valor_servicos: f.getFloat('valor_servicos'),
        valor_produtos: f.getFloat('valor_produtos'),
        numero_nfse: String(f.getString('numero_nfse') || ''),
        numero_nfe_oficial: String(f.getString('numero_nfe_oficial') || ''),
        numero_rps: String(f.getString('numero_rps') || ''),
      }
    }

    function resumoLanc(l) {
      return {
        id: l.id,
        numero_nota: String(l.getString('numero_nota') || ''),
        tipo: String(l.getString('tipo') || ''),
        valor_total: l.getFloat('valor_total'),
        competencia: String(l.getString('competencia') || ''),
        status_lancamento: String(l.getString('status_lancamento') || ''),
        observacao: String(l.getString('observacao') || ''),
      }
    }

    // ---------- 1) TODOS os lançamentos nov/dez cruzados com a fatura ----------
    for (var a = 0; a < lans.length; a++) {
      var lan = lans[a]
      var invId = String(lan.getString('invoice_id') || '')
      var fat = porId[invId] || null
      var item = { lancamento: resumoLanc(lan), fatura: null, filhas: [] }
      if (fat) {
        item.fatura = resumoFatura(fat)
        for (var b = 0; b < faturas.length; b++) {
          if (String(faturas[b].getString('fatura_pai') || '') === fat.id) {
            var lFilha = lansDeGlobal(faturas[b].id)
            var lfs = []
            for (var c = 0; c < lFilha.length; c++) lfs.push(resumoLanc(lFilha[c]))
            item.filhas.push({ fatura: resumoFatura(faturas[b]), lancamentos: lfs })
          }
        }
      } else {
        try {
          item.fatura = resumoFatura($app.findRecordById('invoices', invId))
        } catch (_) {}
      }
      res.lancamentos_nov_dez.push(item)
    }

    // ---------- 2) CASOS da assinatura: mãe bipartida lançada pelo TOTAL ----------
    for (var m = 0; m < maes.length; m++) {
      var mae = maes[m]
      var vs = mae.getFloat('valor_servicos')
      var vt = mae.getFloat('valor')
      if (Math.abs(vs - vt) <= 0.005) continue // não é bipartida
      var lms = []
      var lm = lansDeGlobal(mae.id)
      for (var d = 0; d < lm.length; d++) lms.push(resumoLanc(lm[d]))
      var filhasInfo = []
      for (var g = 0; g < faturas.length; g++) {
        if (String(faturas[g].getString('fatura_pai') || '') === mae.id) {
          var lf2 = lansDeGlobal(faturas[g].id)
          var lfs2 = []
          for (var h = 0; h < lf2.length; h++) lfs2.push(resumoLanc(lf2[h]))
          filhasInfo.push({ fatura: resumoFatura(faturas[g]), lancamentos: lfs2 })
        }
      }
      // CASO = algum lançamento ATIVO da mãe com valor ≠ valor_servicos
      var caso = false
      for (var k = 0; k < lms.length; k++) {
        if (lms[k].status_lancamento !== 'cancelado' && Math.abs(lms[k].valor_total - vs) > 0.005) {
          caso = true
        }
      }
      var maeInfo = resumoFatura(mae)
      res.maes_bipartidas.push({
        fatura: maeInfo,
        caso: caso,
        lancamentos_mae: lms,
        filhas: filhasInfo,
      })
      if (caso) res.casos.push(maeInfo.numero + ' (NFS-e ' + maeInfo.numero_nfse + ')')
    }

    // ---------- 3) comparativo mês a mês ----------
    var meses = ['2026-11', '2026-12']
    for (var mi = 0; mi < meses.length; mi++) {
      var mm = meses[mi]
      var cmp = {
        servico: { lancamentos: [], soma_lancamentos: 0, notas: [], soma_notas: 0 },
        material: { lancamentos: [], soma_lancamentos: 0, notas: [], soma_notas: 0 },
      }
      for (var p = 0; p < lans.length; p++) {
        if (String(lans[p].getString('competencia') || '') !== mm) continue
        if (String(lans[p].getString('status_lancamento') || '') === 'cancelado') continue
        var tp = String(lans[p].getString('tipo') || '')
        var chave = tp === 'produto' ? 'material' : 'servico'
        var invDono = porId[String(lans[p].getString('invoice_id') || '')] || null
        cmp[chave].lancamentos.push({
          numero_nota: String(lans[p].getString('numero_nota') || ''),
          valor: lans[p].getFloat('valor_total'),
          fatura: invDono ? String(invDono.getString('numero') || '') : '',
        })
        cmp[chave].soma_lancamentos += lans[p].getFloat('valor_total')
      }
      for (var q = 0; q < faturas.length; q++) {
        var fq = faturas[q]
        if (String(fq.getString('fatura_pai') || '') !== '') continue // só documentos próprios
        if (String(fq.getString('status') || '') !== 'Emitida') continue
        var nfse = String(fq.getString('numero_nfse') || '')
        var nfe = String(fq.getString('numero_nfe_oficial') || '')
        if (String(fq.getString('tipo') || '') === 'servico' && nfse) {
          var vsq = fq.getFloat('valor_servicos')
          if (vsq <= 0) vsq = fq.getFloat('valor')
          cmp.servico.notas.push({ numero: fq.getString('numero'), nfse: nfse, valor: vsq })
          cmp.servico.soma_notas += vsq
        }
        if (String(fq.getString('tipo') || '') === 'produto' && nfe) {
          cmp.material.notas.push({
            numero: fq.getString('numero'),
            nfe: nfe,
            valor: fq.getFloat('valor'),
          })
          cmp.material.soma_notas += fq.getFloat('valor')
        }
      }
      res.comparativo[mm] = cmp
    }

    res.ok = true
  } catch (err) {
    res.ok = false
    res.erro = String(err)
  }

  return res
}
