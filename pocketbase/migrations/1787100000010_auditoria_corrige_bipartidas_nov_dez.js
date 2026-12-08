// pocketbase/migrations/1787100000010_auditoria_corrige_bipartidas_nov_dez.js
// =============================================================================
// PEÇA 2 — VARREDURA nov/dez de lançamentos contábeis × faturas bipartidas
// =============================================================================
// Defeito (causa-raiz já corrigida no hook lib_accounting_rule.js, v0.0.960,
// e pontualmente na REC-120 pela migração 1787100000009 — Peça 1):
// para fatura-mãe bipartida (nota_divisao='mae') do tipo 'servico', o
// lançamento automático nascia com o valor TOTAL da mãe (que inclui
// materiais) em vez do valor de SERVIÇOS — a NF-e de materiais já tem
// lançamento próprio (filha -PRD), então o material ficava contado em dobro.
//
// Esta migração (Peça 2):
//   1) VARRER Todas as faturas com nota_divisao='mae' && tipo='servico' &&
//      valor_servicos>0 e, para cada uma, TODOS os lançamentos de origem
//      'sistema' — SEM usar campo suspeito (status_servico) como filtro.
//   2) IDENTIFICAR o padrão: lançamento tipo 'servico' cujo valor_total é
//      IGUAL ao TOTAL da mãe (≠ valor_servicos).
//   3) CORRIGIR apenas os casos de competência 2026-11/2026-12 (escopo
//      desta peça), por condição explícita: origem 'sistema' + tipo
//      'servico' + valor ainda igual ao total da mãe. Valor →
//      valor_servicos da fatura; observação → cita a NFS-e de serviços
//      (numero_nfse). Casos fora de nov/dez são apenas REPORTADOS (nada é
//      generalizado sem pedido).
//   4) PROVA: comparativo mês a mês (nov e dez) — item a item e somas:
//      lançamentos de serviço × NFS-e de serviço da fatura de origem;
//      lançamentos de material × NF-e (valor da fatura de origem).
//
// Idempotente: em banco vazio ou já corrigido (valor já = valor_servicos),
// nenhuma alteração. Migration de dado puro — não toca em emissão fiscal,
// Focus, cron, financeiro ou frontend.
// =============================================================================

migrate(
  (app) => {
    var ESCOPO = ['2026-11', '2026-12']
    function r2(v) {
      return Math.round((Number(v) || 0) * 100) / 100
    }
    function fmt(v) {
      return r2(v).toFixed(2)
    }

    // ---------- 1) VARREDURA — mães bipartidas tipo serviço ----------
    var maes = []
    try {
      maes = app.findRecordsByFilter(
        'invoices',
        "nota_divisao = 'mae' && tipo = 'servico' && valor_servicos > 0",
        '-data_emissao',
        500,
        0,
      )
    } catch (errM) {
      console.error('[AUDIT_BIP] falha ao buscar faturas-mãe bipartidas: ' + errM)
      maes = []
    }

    var casos = [] // lançamento serviço com valor = TOTAL da mãe (padrão do defeito)
    var confOk = [] // lançamento serviço já com valor = valor_servicos
    var outros = [] // lançamento serviço com valor diferente de ambos (divergência a olhar)
    var varridas = 0

    for (var i = 0; i < maes.length; i++) {
      var m = maes[i]
      var total = m.getFloat('valor') || 0
      var vs = m.getFloat('valor_servicos') || 0
      if (Math.abs(vs - total) <= 0.005) continue // bipartida de nome apenas — nada a fazer
      varridas++

      var lans = []
      try {
        lans = app.findRecordsByFilter(
          'accounting_invoices',
          'invoice_id = "' + m.id + '" && origem_lancamento = "sistema"',
          '-created',
          20,
          0,
        )
      } catch (_) {
        lans = []
      }

      var temLancServico = false
      for (var j = 0; j < lans.length; j++) {
        var l = lans[j]
        if (String(l.getString('tipo') || '') !== 'servico') continue // lançamento da parte MATERIAL — correto, não toca
        temLancServico = true
        var vl = l.getFloat('valor_total') || 0
        var reg = {
          fatura: String(m.getString('numero') || ''),
          invoice_id: m.id,
          competencia: String(l.getString('competencia') || ''),
          status_lancamento: String(l.getString('status_lancamento') || ''),
          valor_mae: r2(total),
          valor_servicos: r2(vs),
          numero_nfse: String(m.getString('numero_nfse') || ''),
          lanc_id: l.id,
          numero_nota_lanc: String(l.getString('numero_nota') || ''),
          valor_lanc: r2(vl),
          observacao_atual: String(l.getString('observacao') || '').substring(0, 140),
        }
        if (Math.abs(vl - total) <= 0.005) casos.push(reg)
        else if (Math.abs(vl - vs) <= 0.005) confOk.push(reg)
        else outros.push(reg)
      }
      if (!temLancServico) {
        console.log(
          '[AUDIT_BIP] mãe bipartida SEM lançamento de serviço: ' +
            String(m.getString('numero') || m.id) +
            ' (valor_servicos ' +
            fmt(vs) +
            ', total ' +
            fmt(total) +
            ')',
        )
      }
    }

    console.log(
      '[AUDIT_BIP] varredura: ' +
        maes.length +
        ' fatura(s) nota_divisao=mae tipo=servico avaliadas; ' +
        varridas +
        ' realmente bipartida(s); casos do padrão (lanç=total da mãe): ' +
        casos.length +
        '; já corretos: ' +
        confOk.length +
        '; divergentes de ambos: ' +
        outros.length,
    )

    for (var a = 0; a < casos.length; a++) {
      var ca = casos[a]
      console.log(
        '[AUDIT_BIP][CASO] fatura ' +
          ca.fatura +
          ' | competência ' +
          ca.competencia +
          ' | status_lancamento ' +
          ca.status_lancamento +
          ' | lançamento ' +
          ca.lanc_id +
          ' (numero_nota ' +
          ca.numero_nota_lanc +
          ') valor ' +
          fmt(ca.valor_lanc) +
          ' = TOTAL da mãe (deveria ser ' +
          fmt(ca.valor_servicos) +
          ' = valor_servicos, NFS-e ' +
          ca.numero_nfse +
          ') | obs: ' +
          ca.observacao_atual,
      )
    }
    for (var b = 0; b < outros.length; b++) {
      var od = outros[b]
      console.log(
        '[AUDIT_BIP][DIVERGENTE] fatura ' +
          od.fatura +
          ' | competência ' +
          od.competencia +
          ' | lançamento ' +
          od.lanc_id +
          ' (numero_nota ' +
          od.numero_nota_lanc +
          ') valor ' +
          fmt(od.valor_lanc) +
          ' ≠ total da mãe (' +
          fmt(od.valor_mae) +
          ') e ≠ valor_servicos (' +
          fmt(od.valor_servicos) +
          ') — REVISAR',
      )
    }

    // ---------- 2) CORREÇÃO — só competências 2026-11/2026-12 ----------
    var corrigidos = 0
    var foraEscopo = 0
    for (var c = 0; c < casos.length; c++) {
      var caso = casos[c]
      if (ESCOPO.indexOf(caso.competencia) === -1) {
        foraEscopo++
        console.log(
          '[AUDIT_BIP] caso da fatura ' +
            caso.fatura +
            ' é da competência ' +
            caso.competencia +
            ' — FORA DO ESCOPO nov/dez, apenas reportado.',
        )
        continue
      }
      var lanc = null
      try {
        lanc = app.findRecordById('accounting_invoices', caso.lanc_id)
      } catch (_) {
        lanc = null
      }
      if (!lanc) {
        console.error('[AUDIT_BIP] lançamento ' + caso.lanc_id + ' não encontrado — pulado.')
        continue
      }
      // Condição explícita de segurança (recheca no dado atual):
      if (String(lanc.getString('origem_lancamento') || '') !== 'sistema') continue
      if (String(lanc.getString('tipo') || '') !== 'servico') continue
      var valorAtual = lanc.getFloat('valor_total') || 0
      if (Math.abs(valorAtual - caso.valor_mae) > 0.005) {
        console.log(
          '[AUDIT_BIP] lançamento ' +
            lanc.id +
            ' (fatura ' +
            caso.fatura +
            ') já não está mais com o total da mãe — idempotente, sem alteração.',
        )
        continue
      }
      var nfseObs = caso.numero_nfse || caso.numero_nota_lanc
      var obsCorreta =
        'Lançamento automático — NFS-e serviços ' + nfseObs + ' (fatura ' + caso.fatura + ')'
      lanc.set('valor_total', caso.valor_servicos)
      lanc.set('observacao', obsCorreta)
      try {
        app.save(lanc)
        corrigidos++
        console.log(
          '[AUDIT_BIP][FIX] fatura ' +
            caso.fatura +
            ' | lançamento ' +
            lanc.id +
            ' (numero_nota ' +
            String(lanc.getString('numero_nota') || '') +
            ') corrigido: valor ' +
            fmt(valorAtual) +
            ' → ' +
            fmt(caso.valor_servicos) +
            ' (valor_servicos, NFS-e ' +
            nfseObs +
            '); observação → "' +
            obsCorreta +
            '"',
        )
      } catch (errS) {
        console.error('[AUDIT_BIP] falha ao salvar correção do lançamento ' + lanc.id + ': ' + errS)
      }
    }
    console.log(
      '[AUDIT_BIP] correções aplicadas: ' +
        corrigidos +
        ' | fora do escopo (só reportados): ' +
        foraEscopo,
    )

    // ---------- 3) PROVA — comparativo nov/dez item a item e somas ----------
    var periodos = ESCOPO
    for (var p = 0; p < periodos.length; p++) {
      var comp = periodos[p]
      var lins = []
      try {
        lins = app.findRecordsByFilter(
          'accounting_invoices',
          'competencia = "' + comp + '"',
          'created',
          500,
          0,
        )
      } catch (errL) {
        console.error('[AUDIT_PROVA] falha ao buscar lançamentos de ' + comp + ': ' + errL)
        continue
      }

      var somaServ = 0
      var somaServNota = 0
      var somaMat = 0
      var somaMatNota = 0
      var linhasServ = []
      var linhasMat = []
      var diverg = 0

      for (var k = 0; k < lins.length; k++) {
        var lin = lins[k]
        if (String(lin.getString('status_lancamento') || 'ativo') === 'cancelado') continue // sai da somatória (regra do usuário)
        var tipoLin = String(lin.getString('tipo') || '')
        var vLin = lin.getFloat('valor_total') || 0
        var invRef = null
        try {
          invRef = app.findRecordById('invoices', lin.getString('invoice_id'))
        } catch (_) {
          invRef = null
        }
        var fatNum = invRef ? String(invRef.getString('numero') || '') : ''
        var notaRef = ''
        var vNota = 0
        var confere = false
        var origem = invRef ? 'fatura' : String(lin.getString('origem_lancamento') || 'manual')

        if (tipoLin === 'servico') {
          notaRef = invRef ? String(invRef.getString('numero_nfse') || '') : ''
          vNota = invRef ? invRef.getFloat('valor_servicos') || 0 : 0
          if (!vNota && invRef) vNota = invRef.getFloat('valor') || 0 // fatura unipartida de serviço
          confere = invRef ? Math.abs(vLin - vNota) <= 0.005 : null
          somaServ += vLin
          somaServNota += invRef ? vNota : 0
          linhasServ.push(
            lin.getString('numero_nota') +
              ' | ' +
              fmt(vLin) +
              ' × ' +
              (invRef
                ? fatNum + ' NFS-e ' + (notaRef || '?') + ' valor_servicos ' + fmt(vNota)
                : origem) +
              (confere === false ? '  <<<< DIVERGE' : ''),
          )
        } else if (tipoLin === 'produto') {
          vNota = invRef ? invRef.getFloat('valor') || 0 : 0
          notaRef = invRef ? String(invRef.getString('numero_nfe_oficial') || '') : ''
          confere = invRef ? Math.abs(vLin - vNota) <= 0.005 : null
          somaMat += vLin
          somaMatNota += invRef ? vNota : 0
          linhasMat.push(
            lin.getString('numero_nota') +
              ' | ' +
              fmt(vLin) +
              ' × ' +
              (invRef ? fatNum + ' NF-e ' + (notaRef || '?') + ' valor ' + fmt(vNota) : origem) +
              (confere === false ? '  <<<< DIVERGE' : ''),
          )
        }
        if (confere === false) diverg++
      }

      // Ordena por número da nota (numérico quando possível)
      function porNumero(x, y) {
        var nx = parseFloat(x.split(' | ')[0])
        var ny = parseFloat(y.split(' | ')[0])
        if (!isNaN(nx) && !isNaN(ny)) return nx - ny
        return x < y ? -1 : x > y ? 1 : 0
      }
      linhasServ.sort(porNumero)
      linhasMat.sort(porNumero)

      console.log(
        '[AUDIT_PROVA] ' +
          comp +
          ' — lançamentos considerados: ' +
          linhasServ.length +
          ' serviço + ' +
          linhasMat.length +
          ' material (cancelados fora); divergências item a item: ' +
          diverg,
      )
      for (var s = 0; s < linhasServ.length; s += 12) {
        console.log(
          '[AUDIT_PROVA][' +
            comp +
            ' SERVIÇO ' +
            (s + 1) +
            '..' +
            Math.min(s + 12, linhasServ.length) +
            ']\n  ' +
            linhasServ.slice(s, s + 12).join('\n  '),
        )
      }
      for (var t = 0; t < linhasMat.length; t += 12) {
        console.log(
          '[AUDIT_PROVA][' +
            comp +
            ' MATERIAL ' +
            (t + 1) +
            '..' +
            Math.min(t + 12, linhasMat.length) +
            ']\n  ' +
            linhasMat.slice(t, t + 12).join('\n  '),
        )
      }
      console.log(
        '[AUDIT_PROVA][' +
          comp +
          '] SOMA serviços lançados: R$ ' +
          fmt(somaServ) +
          ' | SOMA valor_servicos das faturas com NFS-e: R$ ' +
          fmt(somaServNota) +
          ' | SOMA material lançado: R$ ' +
          fmt(somaMat) +
          ' | SOMA valor das faturas de NF-e: R$ ' +
          fmt(somaMatNota),
      )
    }

    console.log('[AUDIT_BIP] fim — Peça 2 concluída.')
  },
  (app) => {
    // down: nada reversível — correção pontual de dado (idempotente)
  },
)
