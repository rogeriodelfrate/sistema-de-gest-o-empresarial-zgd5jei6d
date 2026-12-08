// pocketbase/migrations/1787100000012_conciliacao_retroativa_contab.js
// =============================================================================
// CONCILIAÇÃO RETROATIVA COMPLETA DA CONTABILIDADE (v0.0.964) — todo o histórico
// =============================================================================
// Causa-raiz do buraco (prova no banco: fatura REC-0034, emitida 10/11/2026,
// cliente CONDOMINIO BRAS F2, R$ 331,76, NFS-e 10 / DPS 1612, autorizada, SEM
// lançamento em accounting_invoices): o gatilho automático da Contabilidade
// (lib_accounting_rule.js) só vale a partir do corte DEMANDA_CUTOFF
// (2026-11-17). Toda nota autorizada ANTES desse dia e nunca mais re-editada
// ficou sem lançamento (NFS-e 10, 11, 12, 13, 14... de novembro).
//
// REGRA 28 DOS COMBINADOS (usuário): a Contabilidade contém TODAS as notas
// emitidas — autorizadas, rejeitadas e canceladas. Rejeitada/cancelada entra
// com representação própria (status_lancamento='cancelado' + cancel_motivo),
// sem somar ao faturamento.
//
// O QUE ESTA MIGRAÇÃO FAZ (idempotente — no-op em banco vazio/já conciliado):
//   1) VARRER todas as faturas com documento transmitido (numero_provedor != '',
//      status != 'Rascunho', tipo_documento_financeiro != 'recebivel' — MESMO
//      critério da pasta mensal e do gatilho), desde o início do sistema.
//   2) NÃO RE-TOCAR faturas que já têm lançamento origem='sistema' — preserva
//     íntegro o que as migrações 1787100000010/11 corrigiram (REC-087/090/103/
//     110/120: mães canceladas, filhas ativas).
//   3) CRIAR o lançamento faltante seguindo EXATAMENTE as regras do hook
//      lib_accounting_rule.js (v0.0.963):
//        - mãe bipartida (nota_divisao='mae', tipo='servico') COM filha
//          desdobrada_servico NÃO lança (o serviço sai da filha);
//        - mãe bipartida SEM filha lança por valor_servicos;
//        - numero_nota na precedência numero_nfse → numero_nfe_oficial →
//          numero (REC) → numero_rps (o hook grava o número cru; a pasta
//          mensal formata com zeros à esquerda — 10 → 010);
//        - competência = mês da data_emissao.
//   4) Nota CANCELADA (status ou status_servico/status_produto) ou REJEITADA
//      (status_servico/status_produto de rejeição, ou status 'Erro') sem
//      lançamento → lançamento com status_lancamento='cancelado' e
//      cancel_motivo textual citando data/motivo ("Nota cancelada em DD/MM/
//      YYYY...", "Nota rejeitada pelo provedor (status ...)").
//   5) DEDUPE contra lançamentos MANUAIS já existentes: se o mês/numero_nota
//      já tem lançamento manual (era pré-automática), não cria — evita contar
//      a mesma nota duas vezes.
//   6) PROVA: contagem de criados por mês + comparativo soma dos lançamentos
//      ATIVOS × soma das notas autorizadas de cada mês, nos logs.
//
// NUNCA usa campo suspeito como filtro de seleção (status_servico vazio
// escondeu defeitos): a seleção é por numero_provedor; o status só classifica
// o lançamento. Não toca em emissão fiscal, Focus, cron, financeiro ou telas.
// =============================================================================

migrate(
  (app) => {
    function r2(v) {
      return Math.round((Number(v) || 0) * 100) / 100
    }
    function fmt(v) {
      return r2(v).toFixed(2)
    }
    // "0010"/"10 " → "10" (dedupe numérico contra manuais, sem inventar número)
    function chaveNumero(txt) {
      var s = String(txt || '').trim()
      var m = s.match(/(\d+)\s*$/)
      return m ? String(parseInt(m[1], 10)) : s
    }
    function dataBR(ymd) {
      var s = String(ymd || '').substring(0, 10)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return s
      var p = s.split('-')
      return p[2] + '/' + p[1] + '/' + p[0]
    }

    // ---------- índice de lançamentos MANUAIS (competencia|numero) ----------
    var manuaisIdx = {}
    try {
      var pgM = 0
      while (true) {
        var mans = app.findRecordsByFilter(
          'accounting_invoices',
          'origem_lancamento = "manual"',
          'created',
          500,
          pgM * 500,
        )
        if (!mans || mans.length === 0) break
        for (var im = 0; im < mans.length; im++) {
          var km =
            String(mans[im].getString('competencia') || '') +
            '|' +
            chaveNumero(mans[im].getString('numero_nota'))
          manuaisIdx[km] = true
        }
        if (mans.length < 500) break
        pgM++
        if (pgM > 40) break
      }
    } catch (errM) {
      console.error('[CONCIL] falha ao indexar lançamentos manuais: ' + errM)
    }

    // ---------- classificação fiscal da fatura ----------
    function classifica(f) {
      var st = String(f.getString('status') || '').trim()
      var stFiscal =
        String(f.getString('status_servico') || '').trim() +
        ' ' +
        String(f.getString('status_produto') || '').trim()
      if (/cancelad|inutilizad/i.test(st) || /cancelad|inutilizad/i.test(stFiscal)) {
        return { kind: 'cancelada', detalhe: stFiscal.trim() || st }
      }
      if (/rejeitad|recusad|denegad/i.test(stFiscal) || st === 'Erro') {
        return { kind: 'rejeitada', detalhe: stFiscal.trim() || st }
      }
      return { kind: 'ativa', detalhe: st || stFiscal.trim() }
    }

    function historico(rec) {
      var hist = []
      try {
        var raw = rec.getString('historico_status')
        if (raw) hist = JSON.parse(raw)
      } catch (_) {}
      if (!Array.isArray(hist)) hist = []
      return hist
    }

    function dataCancelamento(rec) {
      var hist = historico(rec)
      for (var i = 0; i < hist.length; i++) {
        var h = hist[i] || {}
        var novo = String(h.novo_status || '')
        var sit = String(h.situacao_provedor || '')
        var mot = String(h.motivo || '')
        if (/cancelad/i.test(novo) || /cancelad/i.test(sit) || /cancelad/i.test(mot)) {
          var d = String(h.data || '').substring(0, 10)
          if (/^\d{4}-\d{2}-\d{2}$/.test(d)) return dataBR(d)
        }
      }
      try {
        return dataBR(String(rec.getString('updated') || ''))
      } catch (_) {
        return ''
      }
    }

    function motivoHistorico(rec) {
      var hist = historico(rec)
      for (var i = 0; i < hist.length; i++) {
        var mot = String((hist[i] || {}).motivo || '').trim()
        if (mot) return mot
      }
      return ''
    }

    // ---------- PASSO 1: varredura das faturas + criação dos faltantes ----------
    var stats = {
      varridas: 0,
      jaTemLancamento: 0,
      maesComFilha: 0,
      semValor: 0,
      dedupeManual: 0,
      criadosAtivos: 0,
      criadosCancelados: 0,
      erros: 0,
    }
    var criadosPorMes = {} // competencia → qtd criada
    // comparativo por mês (lado NOTAS — faturas elegíveis a lançamento ativo)
    var somaNotasMes = {}
    var qtdNotasMes = {}

    var FILTRO =
      'status != "Rascunho" && numero_provedor != "" && tipo_documento_financeiro != "recebivel"'
    var PAGE = 200
    var pg = 0
    var colLanc = null
    try {
      colLanc = app.findCollectionByNameOrId('accounting_invoices')
    } catch (errC) {
      console.error('[CONCIL] coleção accounting_invoices indisponível: ' + errC)
      return
    }

    while (true) {
      var faturas
      try {
        faturas = app.findRecordsByFilter('invoices', FILTRO, 'data_emissao', PAGE, pg * PAGE)
      } catch (errF) {
        console.error('[CONCIL] falha na varredura de faturas (pág ' + pg + '): ' + errF)
        break
      }
      if (!faturas || faturas.length === 0) break

      for (var i = 0; i < faturas.length; i++) {
        var f = faturas[i]
        stats.varridas++
        var numeroFatura = String(f.getString('numero') || f.id)
        var tipo =
          String(f.getString('tipo') || 'servico').trim() === 'produto' ? 'produto' : 'servico'
        var divisao = String(f.getString('nota_divisao') || '').trim()

        var dataEmissao = String(f.getString('data_emissao') || '').trim()
        if (!dataEmissao) {
          try {
            dataEmissao = f.getDateTime('created').string()
          } catch (_) {}
        }
        var competencia = String(dataEmissao).substring(0, 10).substring(0, 7)

        // REGRA v0.0.963: mãe bipartida com filha de serviço NÃO lança
        if (tipo === 'servico' && divisao === 'mae') {
          var temFilhaSrv = false
          try {
            temFilhaSrv = !!app.findFirstRecordByFilter(
              'invoices',
              'fatura_pai = "' +
                f.id +
                '" && nota_divisao = "desdobrada_servico" && tipo = "servico"',
            )
          } catch (_) {}
          if (temFilhaSrv) {
            stats.maesComFilha++
            continue
          }
        }

        // valor — MESMA regra do hook (mãe bipartida sem filha → valor_servicos)
        var valor = 0
        try {
          valor = f.getFloat('valor')
        } catch (_) {}
        try {
          if (
            tipo === 'servico' &&
            divisao === 'mae' &&
            f.getFloat('valor_servicos') > 0 &&
            Math.abs(f.getFloat('valor_servicos') - valor) > 0.005
          ) {
            valor = f.getFloat('valor_servicos')
          }
        } catch (_) {}
        if (!valor || isNaN(valor) || valor <= 0) {
          stats.semValor++
          continue
        }

        // numero_nota — precedência do hook (v0.0.955)
        var numeroNota = ''
        try {
          numeroNota = String(f.getString('numero_nfse') || '').trim()
        } catch (_) {}
        if (!numeroNota) {
          try {
            numeroNota = String(f.getString('numero_nfe_oficial') || '').trim()
          } catch (_) {}
        }
        if (!numeroNota) {
          try {
            numeroNota = String(f.getString('numero') || '').trim()
          } catch (_) {}
        }
        if (!numeroNota) {
          try {
            numeroNota = String(f.getString('numero_rps') || '').trim()
          } catch (_) {}
        }

        // cliente
        var clienteNome = ''
        try {
          var cli = app.findRecordById('customers', f.getString('cliente'))
          clienteNome =
            String(cli.getString('nome_razao_social') || '').trim() ||
            String(cli.getString('nome_fantasia') || '').trim() ||
            String(cli.getString('nome') || '').trim()
        } catch (_) {}
        if (!clienteNome) {
          try {
            clienteNome = String(f.getString('cliente') || '').trim()
          } catch (_) {}
        }

        var cla = classifica(f)

        // IDEMPOTÊNCIA: já tem lançamento-sistema desta fatura → NÃO re-toca
        // (preserva REC-087/090/103/110/120 e filhas como as migrações 10/11
        // deixaram; também não reativa cancelados).
        var existente = null
        try {
          existente = app.findFirstRecordByFilter(
            'accounting_invoices',
            'invoice_id = "' + f.id + '" && origem_lancamento = "sistema"',
          )
        } catch (_) {}
        if (existente) {
          stats.jaTemLancamento++
          if (cla.kind === 'ativa') {
            // lado NOTAS do comparativo (lançamentos ativos deste mês)
            if (!somaNotasMes[competencia]) {
              somaNotasMes[competencia] = 0
              qtdNotasMes[competencia] = 0
            }
            somaNotasMes[competencia] += valor
            qtdNotasMes[competencia]++
          }
          continue
        }

        // DEDUPE manual: nota já lançada à mão no mesmo mês (era pré-automática)
        if (cla.kind === 'ativa' && manuaisIdx[competencia + '|' + chaveNumero(numeroNota)]) {
          stats.dedupeManual++
          console.log(
            '[CONCIL][DEDUPE] ' +
              numeroFatura +
              ' (nota ' +
              numeroNota +
              ', ' +
              competencia +
              '): já existe lançamento MANUAL deste número — não cria.',
          )
          continue
        }

        // ---------- criação do lançamento faltante ----------
        var obs =
          'Lançamento automático — ' +
          (tipo === 'produto' ? 'NF-e materiais' : 'NFS-e serviços') +
          ' ' +
          numeroNota +
          ' (fatura ' +
          numeroFatura +
          ') — conciliação retroativa v0.0.964'

        var lanc = new Record(colLanc)
        lanc.set('data_emissao', String(dataEmissao).substring(0, 10))
        lanc.set('competencia', competencia)
        lanc.set('tipo', tipo)
        lanc.set('numero_nota', numeroNota)
        lanc.set('valor_total', valor)
        lanc.set('cliente', clienteNome)
        lanc.set('observacao', obs.substring(0, 500))
        lanc.set('origem_lancamento', 'sistema')
        lanc.set('invoice_id', f.id)
        if (cla.kind === 'ativa') {
          lanc.set('status_lancamento', 'ativo')
        } else {
          lanc.set('status_lancamento', 'cancelado')
          var motivo =
            cla.kind === 'cancelada'
              ? 'Nota cancelada em ' +
                (dataCancelamento(f) || 'data não registrada') +
                ' (fatura ' +
                numeroFatura +
                ')'
              : 'Nota rejeitada pelo provedor (status ' +
                (cla.detalhe || 'erro') +
                '; fatura ' +
                numeroFatura +
                ')'
          var mh = motivoHistorico(f)
          if (mh) motivo += ' — ' + mh
          lanc.set('cancel_motivo', motivo.substring(0, 300))
        }
        try {
          app.save(lanc)
          if (cla.kind === 'ativa') {
            stats.criadosAtivos++
            if (!criadosPorMes[competencia]) criadosPorMes[competencia] = 0
            criadosPorMes[competencia]++
            if (!somaNotasMes[competencia]) {
              somaNotasMes[competencia] = 0
              qtdNotasMes[competencia] = 0
            }
            somaNotasMes[competencia] += valor
            qtdNotasMes[competencia]++
          } else {
            stats.criadosCancelados++
          }
          console.log(
            '[CONCIL][CRIADO] ' +
              numeroFatura +
              ' | ' +
              competencia +
              ' | nota ' +
              numeroNota +
              ' (' +
              tipo +
              ') | R$ ' +
              fmt(valor) +
              ' | ' +
              (cla.kind === 'ativa' ? 'ATIVO' : 'CANCELADO — ' + cla.kind) +
              ' | cliente ' +
              (clienteNome || '?'),
          )
        } catch (errS) {
          stats.erros++
          console.error('[CONCIL] falha ao criar lançamento de ' + numeroFatura + ': ' + errS)
        }
      }

      if (faturas.length < PAGE) break
      pg++
      if (pg > 100) break // segurança
    }

    // ---------- PASSO 2: comparativo soma LANÇAMENTOS × NOTAS por mês ----------
    var somaLancMes = {}
    var qtdLancMes = {}
    try {
      var pgL = 0
      while (true) {
        var lins = app.findRecordsByFilter(
          'accounting_invoices',
          'origem_lancamento = "sistema" && status_lancamento = "ativo"',
          'competencia',
          500,
          pgL * 500,
        )
        if (!lins || lins.length === 0) break
        for (var il = 0; il < lins.length; il++) {
          var nn = String(lins[il].getString('numero_nota') || '').trim()
          if (/^REC/i.test(nn)) continue // fatura comercial, não nota (regra da tela)
          var comp2 = String(lins[il].getString('competencia') || '')
          if (!somaLancMes[comp2]) {
            somaLancMes[comp2] = 0
            qtdLancMes[comp2] = 0
          }
          somaLancMes[comp2] += lins[il].getFloat('valor_total') || 0
          qtdLancMes[comp2]++
        }
        if (lins.length < 500) break
        pgL++
        if (pgL > 40) break
      }
    } catch (errL) {
      console.error('[CONCIL] falha no comparativo de lançamentos: ' + errL)
    }

    var meses = []
    for (var mk in somaNotasMes)
      if (Object.prototype.hasOwnProperty.call(somaNotasMes, mk)) meses.push(mk)
    for (var mk2 in somaLancMes) {
      if (Object.prototype.hasOwnProperty.call(somaLancMes, mk2) && !somaNotasMes[mk2])
        meses.push(mk2)
    }
    meses.sort()

    console.log(
      '[CONCIL] RESUMO: faturas varridas ' +
        stats.varridas +
        ' | já com lançamento (preservadas) ' +
        stats.jaTemLancamento +
        ' | mães bipartidas com filha (não lançam) ' +
        stats.maesComFilha +
        ' | sem valor ' +
        stats.semValor +
        ' | dedupe manual ' +
        stats.dedupeManual +
        ' | CRIADOS ativos ' +
        stats.criadosAtivos +
        ' | CRIADOS cancelados/rejeitados ' +
        stats.criadosCancelados +
        ' | erros ' +
        stats.erros,
    )
    for (var cm in criadosPorMes) {
      if (Object.prototype.hasOwnProperty.call(criadosPorMes, cm)) {
        console.log(
          '[CONCIL][POR MES] ' + cm + ': ' + criadosPorMes[cm] + ' lançamento(s) criado(s)',
        )
      }
    }
    for (var m = 0; m < meses.length; m++) {
      var mm = meses[m]
      var sn = r2(somaNotasMes[mm] || 0)
      var sl = r2(somaLancMes[mm] || 0)
      var ok = Math.abs(sn - sl) <= 0.01
      console.log(
        '[CONCIL][COMPARATIVO] ' +
          mm +
          ' — NOTAS: ' +
          (qtdNotasMes[mm] || 0) +
          ' doc(s), R$ ' +
          fmt(sn) +
          ' × LANÇAMENTOS ativos: ' +
          (qtdLancMes[mm] || 0) +
          ', R$ ' +
          fmt(sl) +
          ' → ' +
          (ok ? 'OK' : '<< DIVERGE em R$ ' + fmt(sn - sl)),
      )
    }
    console.log('[CONCIL] conciliação retroativa concluída (idempotente).')
  },
  (app) => {
    // down: nada reversível — conciliação de dado puro (idempotente)
  },
)
