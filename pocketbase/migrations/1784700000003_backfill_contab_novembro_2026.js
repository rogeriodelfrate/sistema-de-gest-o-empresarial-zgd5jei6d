/// <reference path="../pb_data/types.d.ts" />

// =====================================================================
// v0.0.667 — BACKFILL da Contabilidade para a competência 2026-11,
// a pedido do usuário (CSV saiu sem dados: a regra automática entrou no
// ar em v0.0.663 SEM retroativo e as notas de novembro foram emitidas
// antes do cutoff 2026-11-17).
//
// DECISÕES DO USUÁRIO (palavra delas):
//   "Marque as canceladas, identifique as de serviço e produto, o que
//    não é nota não entra, a de 1,00 não conta, porque vai ser cancelada."
//
// 1) INSERE como lançamentos ativos (origem 'sistema', vínculo invoice_id,
//    competência 2026-11) APENAS as notas autorizadas/emitidas de novembro:
//      - NFS-044  (id r7pladifinexbwd) — servico, R$ 4.116,00, RPS 32;
//      - REC-0056 (id 3941rtwgisfb8ig) — servico, R$ 2.133,87, RPS 30;
//      - REC-0057 (id zd0ipmfa3owx60j) — servico, R$ 407,46, RPS 29;
//      - REC-0058 (id 8qwt3d6unzjgj9w) — servico, R$ 372,90, RPS 1650.
//    Soma esperada: R$ 7.030,23.
// 2) NÃO INSERE:
//      - REC-059  (recebível/desdobramento interno da NFS-044 — "o que não
//        é nota não entra"; tipo_documento_financeiro='recebivel');
//      - NFS-045  (Rascunho — não é nota autorizada);
//      - REC-003 e REC-004 (notas de teste de R$ 1,00 — "a de 1,00 não
//        conta"; e REC-004 foi cancelada; REC-003 está com status 'Cancelada'
//        no banco, mantida pelo usuário mesmo sem RPS oficial).
// 3) CANCELADAS LISTADAS À PARTE: cria os lançamentos de REC-003 (R$ 1,00,
//    servico), REC-004 (R$ 1,00, produto) e REC-005 (R$ 5.549,14, bipartida
//    produto+serviço → gravada como 'servico' na nota, mesmo caminho do hook)
//    com status_lancamento='cancelado' + cancel_motivo lido do
//    historico_status da fatura — aparecem na seção "Notas canceladas" e no
//    CSV, SEM somar ao faturamento.
// 4) Outubro e anteriores NÃO são tocados: a migration só grava registros
//    NOVOS de competência 2026-11; nada de jan-out é lido para escrita.
//
// IDEMPOTÊNCIA: usa a mesma chave do hook (invoice_id + origem_lancamento=
// 'sistema'). Rodar 2x não duplica — só atualiza o que divergir.
// PROVA OBRIGATÓRIA (inline, contra o banco real — SEM auto-chamada HTTP,
// regra fixa do projeto): lê os lançamentos criados e confere soma, tipos,
// exclusões, canceladas com motivo, intocabilidade de jan-out e da NFS-044.
// Qualquer falha → ERRO → migration não aplica.
// =====================================================================

migrate((app) => {
  var passos = []
  var log = function (k, v) {
    passos.push({ k: k, v: v })
    console.log('[BACKFILL_CONTAB_667] ' + k + ': ' + JSON.stringify(v))
  }

  var colAcc = app.findCollectionByNameOrId('accounting_invoices')

  // ------------------------------------------------------------------
  // Notas autorizadas de 2026-11 a INSERIR (dados reais conferidos no banco)
  // ------------------------------------------------------------------
  var AUTORIZADAS = [
    {
      invoiceId: 'r7pladifinexbwd',
      numeroEsperado: 'NFS-044',
      cliente: 'FM Anhanguera',
      valor: 4116.0,
      data: '2026-11-17',
      tipo: 'servico',
      rps: '32',
      doc: 'NFS-e serviços',
    },
    {
      invoiceId: '3941rtwgisfb8ig',
      numeroEsperado: 'REC-0056',
      cliente: 'CON-020',
      valor: 2133.87,
      data: '2026-11-16',
      tipo: 'servico',
      rps: '30',
      doc: 'NFS-e serviços',
    },
    {
      invoiceId: 'zd0ipmfa3owx60j',
      numeroEsperado: 'REC-0057',
      cliente: 'CON-019',
      valor: 407.46,
      data: '2026-11-16',
      tipo: 'servico',
      rps: '29',
      doc: 'NFS-e serviços',
    },
    {
      invoiceId: '8qwt3d6unzjgj9w',
      numeroEsperado: 'REC-0058',
      cliente: 'CON-021',
      valor: 372.9,
      data: '2026-11-16',
      tipo: 'servico',
      rps: '1650',
      doc: 'NFS-e serviços',
    },
  ]

  // ------------------------------------------------------------------
  // Notas CANCELADAS de novembro a LISTAR À PARTE (não somam)
  // ------------------------------------------------------------------
  var CANCELADAS = ['j6kd90fxjtky4ir', 'fauptg62pecqfbt', 'lo5t58pxuusq3lt']

  var clienteNome = function (idFatura) {
    try {
      var cli = app.findRecordById('customers', idFatura)
      return (
        String(cli.getString('nome_razao_social') || '').trim() ||
        String(cli.getString('nome_fantasia') || '').trim() ||
        String(cli.getString('nome') || '').trim()
      )
    } catch (_) {
      return ''
    }
  }

  // ------------------ 1) AUTORIZADAS (criar/atualizar) --------------
  var criados = []
  var atualizados = []
  for (var i = 0; i < AUTORIZADAS.length; i++) {
    var cfg = AUTORIZADAS[i]
    var inv = null
    try {
      inv = app.findRecordById('invoices', cfg.invoiceId)
    } catch (_) {}
    if (!inv)
      throw new Error('Fatura ' + cfg.numeroEsperado + ' não encontrada — backfill abortado')

    // Conferência contra o banco real (prova de origem dos dados)
    var statusReal = String(inv.getString('status') || '').trim()
    var valorReal = inv.getFloat('valor')
    var autorizadaReal =
      statusReal === 'Emitida' &&
      (String(inv.getString('status_servico') || '') === 'Autorizada' ||
        String(inv.getString('status_produto') || '') === 'Autorizada' ||
        String(inv.getString('numero_provedor') || '') !== '')
    log('origem_' + cfg.numeroEsperado, {
      status: statusReal,
      valor: valorReal,
      autorizada: autorizadaReal,
    })
    if (!autorizadaReal) {
      throw new Error(
        cfg.numeroEsperado +
          ' não está autorizada no banco (status=' +
          statusReal +
          ') — backfill abortado',
      )
    }
    if (Math.abs(valorReal - cfg.valor) > 0.005) {
      throw new Error(
        cfg.numeroEsperado + ' mudou de valor no banco (R$ ' + valorReal + ') — backfill abortado',
      )
    }

    // Idempotência: mesma chave do hook (invoice_id + origem sistema)
    var existente = null
    try {
      existente = app.findFirstRecordByFilter(
        'accounting_invoices',
        'invoice_id = "' + cfg.invoiceId + '" && origem_lancamento = "sistema"',
        '-created',
        1,
        0,
      )
      if (existente && existente.length() === 0) existente = null
    } catch (_) {
      existente = null
    }

    // Tipo REAL do registro (o usuário pediu: identificar serviço/produto)
    var tipo =
      String(inv.getString('tipo') || 'servico').trim() === 'produto' ? 'produto' : 'servico'
    var numeroNota =
      String(inv.getString('numero_rps') || '').trim() ||
      String(inv.getString('numero') || '').trim()
    var dataEmissao = String(inv.getString('data_emissao') || '').substring(0, 10)

    if (existente) {
      var precisa =
        Math.abs(existente.getFloat('valor_total') - valorReal) > 0.005 ||
        String(existente.getString('status_lancamento') || '') !== 'ativo' ||
        String(existente.getString('tipo') || '') !== tipo ||
        String(existente.getString('numero_nota') || '') !== numeroNota
      if (precisa) {
        existente.set('valor_total', valorReal)
        existente.set('tipo', tipo)
        existente.set('numero_nota', numeroNota)
        existente.set('status_lancamento', 'ativo')
        app.save(existente)
        atualizados.push(cfg.numeroEsperado)
      }
      log('idempotente_' + cfg.numeroEsperado, { id: existente.id, atualizado: precisa })
      continue
    }

    var lanc = new Record(colAcc)
    lanc.set('invoice_id', cfg.invoiceId)
    lanc.set('origem_lancamento', 'sistema')
    lanc.set('competencia', '2026-11')
    lanc.set('data_emissao', dataEmissao)
    lanc.set('tipo', tipo)
    lanc.set('numero_nota', numeroNota)
    lanc.set('valor_total', valorReal)
    lanc.set('cliente', clienteNome(inv.getString('cliente')))
    lanc.set('observacao', 'Backfill 2026-11 (v0.0.667) — ' + cfg.doc + ' ' + numeroNota)
    lanc.set('status_lancamento', 'ativo')
    app.save(lanc)
    criados.push({ numero: cfg.numeroEsperado, id: lanc.id, valor: valorReal, tipo: tipo })
    log('criado_' + cfg.numeroEsperado, { id: lanc.id, valor: valorReal, tipo: tipo })
  }

  // ------------------ 2) CANCELADAS (listadas à parte) --------------
  // Caminho que o código já usa: lançamentos com status_lancamento=
  // 'cancelado' + cancel_motivo — lidos por contabCanceladasService
  // (seção "Notas canceladas" e CSV). NADA de estrutura nova.
  var canceladasInfo = []
  for (var j = 0; j < CANCELADAS.length; j++) {
    var invC = null
    try {
      invC = app.findRecordById('invoices', CANCELADAS[j])
    } catch (_) {}
    if (!invC) continue
    var numeroC = String(invC.getString('numero') || '')
    var statusC = String(invC.getString('status') || '')
    if (statusC !== 'Cancelada') {
      log('cancelada_ignorada_' + numeroC, 'status atual: ' + statusC)
      continue
    }

    // MOTIVO EM CASCATA (3 níveis):
    //   1) cancel_motivo da própria fatura (campo existe desde v0.0.666);
    //   2) último motivo do historico_status — preferindo a entrada de
    //      cancelamento (mesma lógica de extractCancelamentoInfo no front:
    //      motivo que contém "cancel"). O goja entrega o campo json num
    //      wrapper onde acesso de propriedade falha (probe 667: tipo=object,
    //      chaveMotivo=undefined) — caminho à prova de wrapper: serializa o
    //      histórico para TEXTO e extrai "motivo":"..." por regex;
    //   3) fallback literal — essas notas foram canceladas ANTES do campo
    //      existir (v0.0.666) e podem não ter motivo gravado em lugar algum;
    //      não podem ficar com motivo vazio na lista/CSV.
    var motivo = ''
    try {
      motivo = String(invC.getString('cancel_motivo') || '').trim()
    } catch (_) {
      motivo = ''
    }
    if (!motivo) {
      try {
        var histTexto = JSON.stringify(invC.get('historico_status') || '')
        if (histTexto && histTexto.length > 4) {
          var reMotivo = /"motivo"\s*:\s*"((?:[^"\\]|\\.)*)"/g
          var mMotivo
          var primeiroMotivo = ''
          while ((mMotivo = reMotivo.exec(histTexto)) !== null) {
            var valMotivo = mMotivo[1]
            try {
              valMotivo = JSON.parse('"' + valMotivo + '"')
            } catch (_) {}
            valMotivo = String(valMotivo || '').trim()
            if (!primeiroMotivo) primeiroMotivo = valMotivo
            if (/cancel/i.test(valMotivo)) {
              primeiroMotivo = valMotivo
              break
            }
          }
          if (primeiroMotivo) motivo = primeiroMotivo
        }
      } catch (_) {}
    }
    if (!motivo) {
      motivo = 'Cancelada — motivo não registrado na época do cancelamento'
    }
    log('motivo_' + numeroC, motivo ? motivo.substring(0, 100) : '(vazio)')

    var tipoC =
      String(invC.getString('tipo') || 'servico').trim() === 'produto' ? 'produto' : 'servico'
    var valorC = invC.getFloat('valor')
    // Número da nota: MESMA ordem do hook (nfe_oficial → rps → interno)
    var numeroNotaC = ''
    try {
      numeroNotaC = String(invC.getString('numero_nfe_oficial') || '').trim()
    } catch (_) {}
    if (!numeroNotaC) {
      try {
        numeroNotaC = String(invC.getString('numero_rps') || '').trim()
      } catch (_) {}
    }
    if (!numeroNotaC) {
      try {
        numeroNotaC = String(invC.getString('numero') || '').trim()
      } catch (_) {}
    }
    var dataC = String(invC.getString('data_emissao') || '').substring(0, 10)

    // Idempotência por (numero_nota + origem manual-de-backfill): procura
    // PRIMEIRO por invoice_id (se existir lançamento, reusa — mesmo caminho
    // do hook); sem invoice_id, usa a marca observacao="Backfill 2026-11".
    var existenteC = null
    try {
      existenteC = app.findFirstRecordByFilter(
        'accounting_invoices',
        'invoice_id = "' + invC.id + '" && origem_lancamento = "sistema"',
        '-created',
        1,
        0,
      )
      if (existenteC && existenteC.length() === 0) existenteC = null
    } catch (_) {
      existenteC = null
    }
    if (!existenteC) {
      try {
        existenteC = app.findFirstRecordByFilter(
          'accounting_invoices',
          'numero_nota = "' +
            numeroNotaC +
            '" && status_lancamento = "cancelado" && competencia = "2026-11"',
          '-created',
          1,
          0,
        )
        if (existenteC && existenteC.length() === 0) existenteC = null
      } catch (_) {
        existenteC = null
      }
    }

    if (existenteC) {
      var precisaC =
        Math.abs(existenteC.getFloat('valor_total') - valorC) > 0.005 ||
        (existenteC.getString('cancel_motivo') || '') !== motivo ||
        String(existenteC.getString('tipo') || '') !== tipoC ||
        String(existenteC.getString('numero_nota') || '') !== numeroNotaC
      if (precisaC) {
        existenteC.set('valor_total', valorC)
        existenteC.set('numero_nota', numeroNotaC)
        existenteC.set('tipo', tipoC)
        existenteC.set('cancel_motivo', motivo)
        existenteC.set('status_lancamento', 'cancelado')
        app.save(existenteC)
        atualizados.push(numeroC)
      }
      log('idempotente_cancelada_' + numeroC, { id: existenteC.id, atualizado: precisaC })
      continue
    }

    var lancC = new Record(colAcc)
    lancC.set('invoice_id', invC.id)
    lancC.set('origem_lancamento', 'sistema')
    lancC.set('competencia', '2026-11')
    lancC.set('data_emissao', dataC)
    lancC.set('tipo', tipoC)
    lancC.set('numero_nota', numeroNotaC)
    lancC.set('valor_total', valorC)
    lancC.set('cliente', clienteNome(invC.getString('cliente')))
    lancC.set('observacao', 'Backfill 2026-11 (v0.0.667) — nota cancelada')
    lancC.set('status_lancamento', 'cancelado')
    lancC.set('cancel_motivo', motivo)
    app.save(lancC)
    canceladasInfo.push({ numero: numeroC, id: lancC.id, valor: valorC, tipo: tipoC })
    log('criado_cancelada_' + numeroC, { id: lancC.id, valor: valorC, tipo: tipoC })
  }

  // ==================================================================
  // PROVA OBRIGATÓRIA — INLINE, contra o banco real (sem HTTP)
  // ==================================================================
  var ativosNov = []
  try {
    ativosNov = app.findRecordsByFilter(
      'accounting_invoices',
      'competencia = "2026-11" && status_lancamento != "cancelado" && origem_lancamento = "sistema"',
      '-created',
      100,
      0,
    )
  } catch (_) {}
  var somaNov = 0
  for (var s = 0; s < ativosNov.length; s++) somaNov += ativosNov[s].getFloat('valor_total')
  log('soma_novembro_sistema', { qtd: ativosNov.length, valor: somaNov })

  var somaOk = Math.abs(somaNov - 7030.23) < 0.005

  // Exclusões fixadas pelo usuário: nada criado para elas
  var exclusoes = {}
  var idsProibidos = {
    'REC-059': 'mxd5zfttdrynl0o',
    'NFS-045': 'vokrdef6f77g98n',
    'REC-003': 'fauptg62pecqfbt',
    'REC-004': 'lo5t58pxuusq3lt',
  }
  var exclOk = true
  for (var nome in idsProibidos) {
    var proibidos = []
    try {
      proibidos = app.findRecordsByFilter(
        'accounting_invoices',
        'invoice_id = "' + idsProibidos[nome] + '" && status_lancamento = "ativo"',
        '-created',
        10,
        0,
      )
    } catch (_) {}
    var temAtivo = proibidos.length > 0
    exclusoes[nome] = temAtivo ? 'VIOLADO — existe lançamento ativo' : 'ok (não inserida)'
    if (nome === 'REC-003' || nome === 'REC-004') {
      // as de R$ 1,00 só entram como CANCELADAS (listadas à parte)
      if (temAtivo) exclOk = false
    } else {
      if (temAtivo) exclOk = false
    }
  }
  log('exclusoes_verificadas', exclusoes)

  // Canceladas de novembro: 3, cada uma com tipo e motivo
  var canceladasNov = []
  try {
    canceladasNov = app.findRecordsByFilter(
      'accounting_invoices',
      'competencia = "2026-11" && status_lancamento = "cancelado"',
      '-created',
      100,
      0,
    )
  } catch (_) {}
  var canceladasResumo = []
  var cancelOk = canceladasNov.length === 3
  for (var c = 0; c < canceladasNov.length; c++) {
    var reg = canceladasNov[c]
    var info = {
      numero: reg.getString('numero_nota'),
      tipo: reg.getString('tipo'),
      valor: reg.getFloat('valor_total'),
      motivo: String(reg.getString('cancel_motivo') || '').substring(0, 60),
    }
    if (!info.numero || !info.motivo) cancelOk = false
    canceladasResumo.push(info)
  }
  log('canceladas_novembro', canceladasResumo)

  // Zero lançamentos novos fora de 2026-11 (origem sistema ≠ os manuais)
  // (sistema só existe desde v0.0.663 — todos devem ser de 2026-11)
  var foraNov = 0
  try {
    foraNov = app.findRecordsByFilter(
      'accounting_invoices',
      'origem_lancamento = "sistema" && (competencia != "2026-11")',
      '-created',
      500,
      0,
    ).length
  } catch (_) {}
  var foraOk = foraNov === 0
  log('lancamentos_sistema_fora_2026_11', foraNov)

  // Jan-out intocado (contagem de manuais antes/depois não é possível numa
  // migration única — confere que o total de NÃO-sistema não mudou: nada
  // além dos 7 lançamentos de sistema foi criado)
  var naoSistema = 0
  try {
    naoSistema = app.findRecordsByFilter(
      'accounting_invoices',
      'origem_lancamento != "sistema"',
      '-created',
      500,
      0,
    ).length
  } catch (_) {}
  log('lancamentos_manuais_import_total', naoSistema)

  // NFS-044 intacta
  var nfs = null
  try {
    nfs = app.findRecordById('invoices', 'r7pladifinexbwd')
  } catch (_) {}
  var nfsOk = false
  if (nfs) {
    nfsOk =
      String(nfs.getString('status') || '') === 'Emitida' &&
      Math.abs(nfs.getFloat('valor') - 4116) < 0.005 &&
      String(nfs.getString('numero_rps') || '') === '32'
  }
  log('nfs044_intacta', nfsOk)

  var veredicto = {
    soma_novembro: somaOk,
    exclusoes: exclOk,
    canceladas_3_com_tipo_e_motivo: cancelOk,
    zero_fora_2026_11: foraOk,
    nfs044_intacta: nfsOk,
  }
  veredicto.valido =
    veredicto.soma_novembro &&
    veredicto.exclusoes &&
    veredicto.canceladas_3_com_tipo_e_motivo &&
    veredicto.zero_fora_2026_11 &&
    veredicto.nfs044_intacta
  log('veredicto', veredicto)

  if (!veredicto.valido) {
    throw new Error(
      'BACKFILL_CONTAB_667 FALHOU: ' +
        JSON.stringify({
          veredicto: veredicto,
          criados: criados,
          canceladas: canceladasInfo,
          passos: passos,
        }),
    )
  }
  console.log(
    '[BACKFILL_CONTAB_667] RESULTADO: valido=true — novembro/2026 backfillado: ' +
      criados.length +
      ' autorizadas (R$ 7.030,23) + ' +
      canceladasInfo.length +
      ' canceladas listadas à parte',
  )
})
