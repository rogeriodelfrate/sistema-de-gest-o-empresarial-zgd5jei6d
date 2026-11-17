/// <reference path="../pb_data/types.d.ts" />

// =====================================================================
// v0.0.670 — Correção estrutural do TIPO na Contabilidade + backfill
// complementar de novembro/2026.
//
// CONTEXTO: lançamentos importados da pasta Google Drive
// (origem_lancamento='drive_import') vieram TODOS com tipo='servico',
// inclusive notas fiscais de PRODUTO (NF-e). O Excel de Contabilidade
// (contabCanceladasXlsx) mostrava "Serviço" para tudo.
//
// REGRA ESTRUTURAL (vale para o sistema todo):
//   O tipo é inferido do DOCUMENTO DE ORIGEM: NF-e = produto, NFS-e = serviço.
//
// 1) CORREÇÃO: para CADA lançamento com origem_lancamento != 'sistema',
//    o tipo é reavaliado pelo documento de origem (drive_file_name e/ou
//    fatura vinculada):
//      - nome do arquivo começa com "NF-e"/"NFE"/"DANFE" → produto;
//      - começa com "NFS-e"/"NFSE" → serviço;
//      - sem nome: resolve a fatura real (invoices) pelo número e usa
//        numero_nfe_oficial (NF-e → produto) ou numero_rps (NFS-e → serviço).
//    NÃO altera valores, números de nota, clientes, datas nem status —
//    SOMENTE o campo tipo.
//
// 2) BACKFILL COMPLEMENTAR 2026-11: insere as 2 NF-e de produto autorizadas
//    que ficaram fora do backfill v0.0.667:
//      - NF-e 246701 (REC-020-PRD, id r1skcgnl3iv8box) — R$ 57.898,93, 08/11/2026;
//      - NF-e 246702 (REC-017-PRD, id abniiw5xdgb9dda) — R$ 620,00, 01/11/2026.
//    Grava com tipo='produto', competencia='2026-11', origem='sistema',
//    invoice_id vinculado (mesmo formato do backfill v0.0.667).
//    NÃO TOCA: nas 4 NFS-e de novembro já lançadas (soma R$ 7.030,23),
//    nas 3 canceladas (24691, REC-003, REC-004) e em valores/números já gravados.
//
// 3) IDEMPOTÊNCIA: correção só grava quando o tipo diverge do documento;
//    backfill reusa lançamento existente por (invoice_id + origem sistema).
//    Rodar 2x não duplica e não altera nada.
//
// 4) PROVA OBRIGATÓRIA — INLINE, contra o banco real (SEM auto-chamada HTTP,
//    regra fixa do projeto; host interno atual: shrd03). Confere:
//      (a) 24689 está tipo='produto';
//      (b) lista de TODOS os conflitos tipo × documento corrigidos;
//      (c) 246701 e 246702 existem como lançamentos 'produto' em 2026-11,
//          com os valores exatos em centavos;
//      (d) soma de novembro: serviço 7.030,23 + produto 58.518,93 = 65.549,16;
//      (e) nada fora dessas correções mudou (contagens e soma jan-out,
//          intocadas as 4 NFS-e e as 3 canceladas).
//    Qualquer check falho → exceção → migration não aplica.
//
// NOTA DE PLATAFORMA (shrd03): $app.findFirstRecordByFilter falha
// silenciosamente aqui (retorna null mesmo com registro existente —
// comprovado no 1º apply desta migration: check_a não achou a 24689 que
// ACABARA de corrigir). TODAS as buscas usam findRecordsByFilter + [0].
// =====================================================================

migrate((app) => {
  var passos = []
  var log = function (k, v) {
    passos.push({ k: k, v: v })
    console.log('[CONTAB_TIPO_670] ' + k + ': ' + JSON.stringify(v))
  }

  // Busca à prova de wrapper shrd03: findRecordsByFilter + primeiro item
  var buscaUm = function (colecao, filtro) {
    try {
      var res = app.findRecordsByFilter(colecao, filtro, '-created', 1, 0)
      if (res && res.length > 0) return res[0]
    } catch (_) {}
    return null
  }

  // ------------------------------------------------------------------
  // Estado ANTES (para provar que nada além do campo tipo mudou)
  // ------------------------------------------------------------------
  var totalAntes = 0
  var somaJanOutAntes = 0
  try {
    totalAntes = app.findRecordsByFilter(
      'accounting_invoices',
      'id != ""',
      '-created',
      1000,
      0,
    ).length
  } catch (_) {}
  try {
    var antesJanOut = app.findRecordsByFilter(
      'accounting_invoices',
      'competencia != "2026-11"',
      '-created',
      1000,
      0,
    )
    for (var a = 0; a < antesJanOut.length; a++)
      somaJanOutAntes += antesJanOut[a].getFloat('valor_total')
  } catch (_) {}
  log('estado_antes', { total: totalAntes, soma_jan_out: Math.round(somaJanOutAntes * 100) / 100 })

  // ------------------------------------------------------------------
  // 1) CORREÇÃO ESTRUTURAL DO TIPO (jan-out, origem drive_import/manual)
  // ------------------------------------------------------------------
  var registros = app.findRecordsByFilter(
    'accounting_invoices',
    'origem_lancamento != "sistema"',
    '-created',
    1000,
    0,
  )
  log('registros_avaliados', registros.length)

  var corrigidos = []
  var semDocumento = 0
  for (var i = 0; i < registros.length; i++) {
    var rec = registros[i]
    var tipoAtual = String(rec.getString('tipo') || '').trim()
    var numeroNota = String(rec.getString('numero_nota') || '').trim()
    var numeroDigitos = numeroNota.replace(/\D/g, '')
    var fileName = String(rec.getString('drive_file_name') || '').trim()
    var competencia = String(rec.getString('competencia') || '').trim()

    // -------- tipo inferido do DOCUMENTO DE ORIGEM --------
    var tipoDoc = ''

    // 1a. Pelo nome do arquivo do Drive (NF-e ... = produto; NFS-e ... = serviço)
    var lower = fileName.toLowerCase()
    if (/^nfs[-\s]?e|^nfse/.test(lower)) {
      tipoDoc = 'servico'
    } else if (/^(nf[-\s]?e|nfe|danfe)/.test(lower)) {
      tipoDoc = 'produto'
    }

    // 1b. Sem nome de arquivo (lançamento manual): resolve a fatura real
    //     pelo número da nota e usa o campo do documento oficial
    if (!tipoDoc && numeroDigitos) {
      var invRes = null
      try {
        invRes = app.findRecordsByFilter(
          'invoices',
          'numero_nfe_oficial = "' + numeroDigitos + '"',
          '-created',
          1,
          0,
        )
      } catch (_) {
        invRes = null
      }
      if (!invRes || invRes.length === 0) {
        try {
          invRes = app.findRecordsByFilter(
            'invoices',
            'numero_rps = "' + numeroDigitos + '"',
            '-created',
            1,
            0,
          )
        } catch (_) {
          invRes = null
        }
      }
      if (invRes && invRes.length > 0) {
        var invDoc = invRes[0]
        var nfeOficial = String(invDoc.getString('numero_nfe_oficial') || '').trim()
        var rpsOficial = String(invDoc.getString('numero_rps') || '').trim()
        if (nfeOficial && nfeOficial.replace(/\D/g, '') === numeroDigitos) {
          tipoDoc = 'produto'
        } else if (rpsOficial && rpsOficial.replace(/\D/g, '') === numeroDigitos) {
          tipoDoc = 'servico'
        }
      }
    }

    if (!tipoDoc) {
      semDocumento++
      continue
    }

    if (tipoAtual !== tipoDoc) {
      rec.set('tipo', tipoDoc)
      app.save(rec)
      corrigidos.push({
        id: rec.id,
        numero_nota: numeroNota,
        competencia: competencia,
        cliente: String(rec.getString('cliente') || '').substring(0, 50),
        tipo_antes: tipoAtual,
        tipo_depois: tipoDoc,
        valor_total: rec.getFloat('valor_total'),
      })
      log('corrigido_' + numeroNota + '_' + competencia, {
        antes: tipoAtual,
        depois: tipoDoc,
        valor: rec.getFloat('valor_total'),
      })
    }
  }
  log('conflitos_corrigidos', corrigidos)
  log('sem_documento_definido', { qtd: semDocumento })

  // ------------------------------------------------------------------
  // 2) BACKFILL COMPLEMENTAR 2026-11 — NF-e de PRODUTO autorizadas
  // ------------------------------------------------------------------
  var NFE_NOVEMBRO = [
    {
      invoiceId: 'r1skcgnl3iv8box',
      numeroEsperado: '246701',
      fatura: 'REC-020-PRD',
      valorEsperado: 57898.93,
      clienteEsperado: 'MEDCOF EDUCACAO S.A.',
    },
    {
      invoiceId: 'abniiw5xdgb9dda',
      numeroEsperado: '246702',
      fatura: 'REC-017-PRD',
      valorEsperado: 620.0,
      clienteEsperado: 'IRIA CONSTRUCOES E REFORMAS LTDA',
    },
  ]

  var colAcc = app.findCollectionByNameOrId('accounting_invoices')
  var backfillCriados = []
  for (var n = 0; n < NFE_NOVEMBRO.length; n++) {
    var cfg = NFE_NOVEMBRO[n]

    // Confere a fatura real (prova de origem dos dados)
    var inv = null
    try {
      inv = app.findRecordById('invoices', cfg.invoiceId)
    } catch (_) {}
    if (!inv)
      throw new Error('NF-e ' + cfg.numeroEsperado + ': fatura ' + cfg.fatura + ' não encontrada')

    var nfeOficialFatura = String(inv.getString('numero_nfe_oficial') || '').replace(/\D/g, '')
    var statusFatura = String(inv.getString('status') || '').trim()
    var autorizada =
      statusFatura === 'Emitida' && String(inv.getString('status_produto') || '') === 'Autorizada'
    if (nfeOficialFatura !== cfg.numeroEsperado) {
      throw new Error(
        'NF-e ' +
          cfg.numeroEsperado +
          ': fatura ' +
          cfg.fatura +
          ' tem numero_nfe_oficial="' +
          nfeOficialFatura +
          '" — backfill abortado',
      )
    }
    if (!autorizada) {
      throw new Error(
        'NF-e ' +
          cfg.numeroEsperado +
          ': fatura ' +
          cfg.fatura +
          ' não está autorizada (status=' +
          statusFatura +
          '/produto=' +
          String(inv.getString('status_produto') || '') +
          ') — backfill abortado',
      )
    }
    var valorFatura = inv.getFloat('valor')
    if (Math.abs(valorFatura - cfg.valorEsperado) > 0.005) {
      throw new Error(
        'NF-e ' +
          cfg.numeroEsperado +
          ': valor mudou no banco (R$ ' +
          valorFatura +
          ' ≠ R$ ' +
          cfg.valorEsperado +
          ') — backfill abortado',
      )
    }
    var dataFatura = String(inv.getString('data_emissao') || '').substring(0, 10)

    // Idempotência: mesma chave do hook (invoice_id + origem sistema)
    var existente = buscaUm(
      'accounting_invoices',
      'invoice_id = "' + cfg.invoiceId + '" && origem_lancamento = "sistema"',
    )
    if (existente) {
      log('idempotente_' + cfg.numeroEsperado, { id: existente.id, ja_existia: true })
      continue
    }

    var lanc = new Record(colAcc)
    lanc.set('invoice_id', cfg.invoiceId)
    lanc.set('origem_lancamento', 'sistema')
    lanc.set('competencia', '2026-11')
    lanc.set('data_emissao', dataFatura)
    lanc.set('tipo', 'produto')
    lanc.set('numero_nota', cfg.numeroEsperado)
    lanc.set('valor_total', valorFatura)
    lanc.set('cliente', cfg.clienteEsperado)
    lanc.set('observacao', 'Backfill 2026-11 (v0.0.670) — NF-e produto ' + cfg.numeroEsperado)
    lanc.set('status_lancamento', 'ativo')
    app.save(lanc)
    backfillCriados.push({
      numero_nota: cfg.numeroEsperado,
      id: lanc.id,
      valor: valorFatura,
      data: dataFatura,
    })
    log('backfill_criado_' + cfg.numeroEsperado, {
      id: lanc.id,
      valor: valorFatura,
      data: dataFatura,
      tipo: 'produto',
    })
  }

  // ==================================================================
  // 3) PROVA OBRIGATÓRIA — INLINE, contra o banco real
  // ==================================================================

  // (a) 24689 é produto (id real da coleção: 9ri8yrhu6zk88ke)
  var rec24689 = buscaUm('accounting_invoices', 'numero_nota = "24689" && competencia = "2026-10"')
  var tipo24689 = rec24689 ? String(rec24689.getString('tipo') || '') : '(não encontrado)'
  var ok24689 = tipo24689 === 'produto'
  log('check_a_24689', { tipo: tipo24689, ok: ok24689 })

  // (b) todo conflito corrigido virou 'produto' (conflito NF-e × tipo) —
  //     na re-execução idempotente a lista vem vazia e o check é a própria (a)
  var okCorrecoes = true
  for (var c = 0; c < corrigidos.length; c++) {
    if (corrigidos[c].tipo_depois !== 'produto') okCorrecoes = false
    if (Math.abs(corrigidos[c].valor_total) <= 0) okCorrecoes = false
  }
  log('check_b_correcoes', { qtd: corrigidos.length, todos_produto: okCorrecoes })

  // (c) 246701 e 246702: produto, 2026-11, ativos, valores exatos em centavos
  var checkC = {}
  var okCheckC = true
  var somaProdutoNov = 0
  for (var x = 0; x < NFE_NOVEMBRO.length; x++) {
    var numX = NFE_NOVEMBRO[x].numeroEsperado
    var valX = NFE_NOVEMBRO[x].valorEsperado
    var lancX = buscaUm(
      'accounting_invoices',
      'numero_nota = "' + numX + '" && competencia = "2026-11" && origem_lancamento = "sistema"',
    )
    var valorXC = lancX ? Math.round(lancX.getFloat('valor_total') * 100) : -1
    var esperadoXC = Math.round(valX * 100)
    var okX =
      !!lancX &&
      String(lancX.getString('tipo') || '') === 'produto' &&
      String(lancX.getString('status_lancamento') || '') === 'ativo' &&
      valorXC === esperadoXC
    checkC[numX] = {
      encontrado: !!lancX,
      tipo: lancX ? lancX.getString('tipo') : '',
      valor_centavos: valorXC,
      esperado_centavos: esperadoXC,
      ok: okX,
    }
    if (!okX) okCheckC = false
    if (okX) somaProdutoNov += lancX.getFloat('valor_total')
  }
  log('check_c_nfe_produto', checkC)

  // (d) soma de novembro: serviço 7.030,23 + produto 58.518,93 = 65.549,16
  var novAtivos = app.findRecordsByFilter(
    'accounting_invoices',
    'competencia = "2026-11" && status_lancamento != "cancelado"',
    '-created',
    100,
    0,
  )
  var somaServicoNov = 0
  var somaProdutoNov2 = 0
  var qtdServicoNov = 0
  var qtdProdutoNov = 0
  for (var y = 0; y < novAtivos.length; y++) {
    var regY = novAtivos[y]
    if (String(regY.getString('tipo') || '') === 'produto') {
      somaProdutoNov2 += regY.getFloat('valor_total')
      qtdProdutoNov++
    } else {
      somaServicoNov += regY.getFloat('valor_total')
      qtdServicoNov++
    }
  }
  var somaNovTotal = somaServicoNov + somaProdutoNov2
  var okSomas =
    Math.round(somaServicoNov * 100) === Math.round(7030.23 * 100) &&
    Math.round(somaProdutoNov2 * 100) === Math.round(58518.93 * 100) &&
    Math.round(somaNovTotal * 100) === Math.round(65549.16 * 100) &&
    qtdServicoNov === 4 &&
    qtdProdutoNov === 2
  log('check_d_somas_novembro', {
    servico: { qtd: qtdServicoNov, valor: Math.round(somaServicoNov * 100) / 100 },
    produto: { qtd: qtdProdutoNov, valor: Math.round(somaProdutoNov2 * 100) / 100 },
    total: Math.round(somaNovTotal * 100) / 100,
    ok: okSomas,
  })

  // (e) nada fora dessas correções mudou:
  //     - soma jan-out é a mesma de antes (só o campo tipo mudou);
  //     - total de lançamentos: antes + criados do backfill, nada além;
  //     - 4 NFS-e de serviço de novembro intactas (números 32/30/29/1650);
  //     - 3 canceladas intactas (24691, REC-003, REC-004).
  var somaJanOutDepois = 0
  try {
    var depoisJanOut = app.findRecordsByFilter(
      'accounting_invoices',
      'competencia != "2026-11"',
      '-created',
      1000,
      0,
    )
    for (var z = 0; z < depoisJanOut.length; z++)
      somaJanOutDepois += depoisJanOut[z].getFloat('valor_total')
  } catch (_) {}
  var okJanOut = Math.round(somaJanOutAntes * 100) === Math.round(somaJanOutDepois * 100)
  log('check_e_jan_out_soma_intacta', {
    antes: Math.round(somaJanOutAntes * 100) / 100,
    depois: Math.round(somaJanOutDepois * 100) / 100,
    ok: okJanOut,
  })

  var totalDepois = 0
  try {
    totalDepois = app.findRecordsByFilter(
      'accounting_invoices',
      'id != ""',
      '-created',
      1000,
      0,
    ).length
  } catch (_) {}
  var okTotal = totalDepois === totalAntes + backfillCriados.length
  log('check_e_total_registros', {
    antes: totalAntes,
    depois: totalDepois,
    backfill_criados: backfillCriados.length,
    ok: okTotal,
  })

  var nfseNovOk = true
  var nfseNumeros = ['32', '30', '29', '1650']
  for (var w = 0; w < nfseNumeros.length; w++) {
    var nfsW = buscaUm(
      'accounting_invoices',
      'numero_nota = "' +
        nfseNumeros[w] +
        '" && competencia = "2026-11" && origem_lancamento = "sistema"',
    )
    if (!nfsW || String(nfsW.getString('tipo') || '') !== 'servico') nfseNovOk = false
  }
  log('check_e_nfse_novembro_intactas', nfseNovOk)

  var canceladasOk = true
  var cancelNumeros = ['24691', 'REC-003', 'REC-004']
  for (var v = 0; v < cancelNumeros.length; v++) {
    var canV = buscaUm(
      'accounting_invoices',
      'numero_nota = "' + cancelNumeros[v] + '" && status_lancamento = "cancelado"',
    )
    if (!canV) canceladasOk = false
  }
  log('check_e_canceladas_intactas', canceladasOk)

  var veredicto = {
    nfe24689_produto: ok24689,
    conflitos_corrigidos_ok: okCorrecoes,
    nfe_produto_novembro_ok: okCheckC,
    somas_novembro_ok: okSomas,
    jan_out_soma_intacta: okJanOut,
    total_registros_ok: okTotal,
    nfse_novembro_intactas: nfseNovOk,
    canceladas_intactas: canceladasOk,
  }
  veredicto.valido =
    veredicto.nfe24689_produto &&
    veredicto.conflitos_corrigidos_ok &&
    veredicto.nfe_produto_novembro_ok &&
    veredicto.somas_novembro_ok &&
    veredicto.jan_out_soma_intacta &&
    veredicto.total_registros_ok &&
    veredicto.nfse_novembro_intactas &&
    veredicto.canceladas_intactas
  log('veredicto', veredicto)

  if (!veredicto.valido) {
    throw new Error(
      'CONTAB_TIPO_670 FALHOU: ' +
        JSON.stringify({
          veredicto: veredicto,
          corrigidos: corrigidos,
          backfill: backfillCriados,
          passos: passos,
        }),
    )
  }
  console.log(
    '[CONTAB_TIPO_670] RESULTADO: valido=true — ' +
      corrigidos.length +
      ' conflitos tipo×documento corrigidos em jan-out + ' +
      backfillCriados.length +
      ' NF-e de produto backfilladas em 2026-11 (soma novembro R$ 65.549,16)',
  )
})
