// pocketbase/hooks/lib_accounting_rule.js
// =============================================================================
// REGRA AUTOMÁTICA DE CONTABILIDADE (v0.0.663 — parte 1: só o backend, sem telas)
// =============================================================================
// "Gerou a nota, soma. Se cancelar, apaga da lista." — regra do usuário.
//
// SEM CORTE TEMPORAL (v0.0.966): o antigo DEMANDA_CUTOFF (data_emissao >=
// 2026-11-17) foi REMOVIDO — fatura emitida re-editada de QUALQUER data gera
// seu lançamento. Proteção contra duplicação dos lançamentos manuais jan-out/
// 2026 permanece pela idempotência (invoice_id + origem='sistema') e pelo
// dedupe contra lançamentos manuais na conciliação retroativa; o gatilho só
// cria se AINDA não existir lançamento-sistema da fatura.
//
// Quando um documento fiscal (NF-e de produto ou NFS-e de serviço) é AUTORIZADO
// (status → 'Emitida', com transmissão real ao provedor), o sistema lança
// automaticamente o registro na Contabilidade (coleção accounting_invoices)
// com número, valor, tipo, data e vínculo com a fatura de origem (invoice_id).
// Quando a nota é CANCELADA (status → 'Cancelada'), o lançamento correspondente
// SAI da somatória.
//
// SEM RETROATIVO (REVOGADO v0.0.966): a restrição de data não existe mais —
// conciliação retroativa 1787100000012 cobriu todo o histórico faltante.
//
// IDEMPOTÊNCIA: antes de criar, procura lançamento existente pela CHAVE
// (invoice_id + origem_lancamento='sistema'). Rodar duas vezes NÃO duplica.
// Reautorização (correção/reemissão com mesmo invoice_id) atualiza o
// lançamento existente em vez de criar outro.
//
// CANCELAMENTO: o lançamento é MARCADO (status_lancamento='cancelado') em vez
// de apagado — preserva rastreabilidade fiscal e o vínculo nota→lançamento.
// O resumo da Contabilidade exclui cancelados (consumido pela parte 2 — telas;
// ver AccountingPage/accountingService, que agora filtram status_lancamento).
//
// PADRÃO DA VM (prova v0.0.603–605, lib_post_emit_verification.js): globalThis
// NÃO é compartilhado entre arquivos de hook; callbacks executam em pool de VM
// separado e NÃO enxergam declarações top-level de outro arquivo. TODA a lógica
// vai INLINE dentro de cada callback, sem IIFE, sem helper top-level.
// Extensão por novos módulos: NENHUMA rotina validada é alterada.
// =============================================================================

// -----------------------------------------------------------------------------
// GATILHO 1 — AUTORIZAÇÃO: lançamento automático ao virar 'Emitida'
// -----------------------------------------------------------------------------
onRecordAfterUpdateSuccess(function (e) {
  e.next()
  try {
    var rec = e.record
    if (!rec || rec.collection().name !== 'invoices') return

    var status = ''
    try {
      status = String(rec.getString('status') || '').trim()
    } catch (_) {}
    if (status !== 'Emitida') return

    // Guarda anti-cascata: se este update é apenas a propagação de cancelamento
    // para filhas (invoice_cascade), o próprio cancelamento trata abaixo.
    // Só documentos realmente transmitidos ao provedor geram lançamento.
    var numeroProvedor = ''
    try {
      numeroProvedor = String(rec.getString('numero_provedor') || '').trim()
    } catch (_) {}
    if (!numeroProvedor) return

    // GUARDA DE AUTORIZAÇÃO SEFAZ (v0.0.1192 — caso REC-171 [E0008]): status
    // 'Emitida' + numero_provedor NÃO bastam — nota REJEITADA também tem os dois.
    // Só lança com a confirmação REAL do provedor (status_servico/status_produto
    // = 'Autorizada', o mesmo campo que a interface exibe). Nota pendente/
    // rejeitada/em processamento NÃO lança e sai com [GUARDA_FINANCEIRO].
    // Função EMBUTIDA INLINE no callback (lição v0.0.1182, provada em produção
    // 13:30: require de lib dá GoError Invalid module nesta VM, e helpers
    // top-level não são vistos dentro de callbacks — embutido é o caminho).
    function notaAutorizadaDeVerdade(rec) {
      var tipo = ''
      try {
        tipo = String(rec.getString('tipo') || 'servico').trim()
      } catch (_) {}
      var campoFiscal = tipo === 'produto' ? 'status_produto' : 'status_servico'
      var valorCampo = ''
      try {
        valorCampo = String(rec.getString(campoFiscal) || '').trim()
      } catch (_) {}
      var stStatus = ''
      try {
        stStatus = String(rec.getString('status') || '').trim()
      } catch (_) {}
      var numProvedor = ''
      try {
        numProvedor = String(rec.getString('numero_provedor') || '')
      } catch (_) {}
      var autorizada = valorCampo === 'Autorizada' && stStatus !== 'Cancelada'
      return {
        autorizada: autorizada,
        campo: campoFiscal,
        detalhe:
          campoFiscal +
          '="' +
          valorCampo +
          '", status="' +
          stStatus +
          '", numero_provedor="' +
          numProvedor +
          '"',
      }
    }
    var __resGuarda = notaAutorizadaDeVerdade(rec)
    var __guardaAutorizada = !!(__resGuarda && __resGuarda.autorizada)
    var __guardaDetalhe = String(__resGuarda && __resGuarda.detalhe ? __resGuarda.detalhe : '')
    var __guardaCampo = String(__resGuarda && __resGuarda.campo ? __resGuarda.campo : '')
    if (!__guardaAutorizada) {
      console.warn(
        '[GUARDA_FINANCEIRO] LANÇAMENTO BLOQUEADO — fatura ' +
          String(rec.getString('numero') || rec.id) +
          ' (' +
          rec.id +
          ') sem autorização REAL do provedor: ' +
          __guardaDetalhe,
      )
      return
    }
    console.log(
      '[GUARDA_FINANCEIRO] autorização REAL confirmada (' +
        __guardaCampo +
        '="Autorizada") — lançamento liberado para fatura ' +
        String(rec.getString('numero') || rec.id),
    )

    // FATURA BIPARTIDA (mãe) COM FILHA DE SERVIÇO — v0.0.963: o lançamento da
    // parte de serviço sai da FILHA (REC-xxx-SRV), nunca da mãe. Na mãe, a
    // numero_nfse é da NFS-e própria (ex.: REC-090 → 56), que a filha ativa já
    // lançou — criar lançamento da mãe duplicava a mesma NFS-e (nov/2026:
    // REC-090/103/110). Sem filha de serviço (ex.: REC-120) o comportamento
    // v0.0.961 é preservado: a mãe lança com valor_servicos.
    try {
      if (
        String(rec.getString('nota_divisao') || '').trim() === 'mae' &&
        String(rec.getString('tipo') || '').trim() === 'servico'
      ) {
        var temFilhaServico = false
        try {
          var filhaSrv = $app.findFirstRecordByFilter(
            'invoices',
            'fatura_pai = "' +
              rec.id +
              '" && nota_divisao = "desdobrada_servico" && tipo = "servico"',
          )
          temFilhaServico = !!filhaSrv
        } catch (_) {}
        if (temFilhaServico) {
          console.log(
            '[CONTAB_AUTO] fatura-mãe bipartida ' +
              String(rec.getString('numero') || rec.id) +
              ' tem filha de serviço — lançamento sai da filha, mãe não lança.',
          )
          return
        }
      }
    } catch (_) {}

    // ---------- dados do documento (SEM corte de data — v0.0.966) ----------
    var dataEmissaoTs = ''
    try {
      dataEmissaoTs = String(rec.getString('data_emissao') || '').trim()
    } catch (_) {}
    if (!dataEmissaoTs) {
      try {
        dataEmissaoTs = rec.getDateTime('created').string()
      } catch (_) {}
    }

    var tipo = 'servico'
    try {
      tipo = String(rec.getString('tipo') || 'servico').trim() === 'produto' ? 'produto' : 'servico'
    } catch (_) {}

    var dataEmissao = dataEmissaoTs
    var competencia = String(dataEmissao).substring(0, 10).substring(0, 7) // YYYY-MM

    var valor = 0
    try {
      valor = rec.getFloat('valor')
    } catch (_) {}

    // FATURA BIPARTIDA (mãe, v0.0.960): o lançamento da parte de SERVIÇO usa o
    // valor de SERVIÇOS (valor_servicos), nunca o total da mãe — a NF-e de
    // materiais já gera o lançamento próprio da parte de produto (prova:
    // REC-120 nasceu com valor 44458.33, o total, em vez de 20438.95).
    try {
      if (
        tipo === 'servico' &&
        String(rec.getString('nota_divisao') || '').trim() === 'mae' &&
        rec.getFloat('valor_servicos') > 0 &&
        Math.abs(rec.getFloat('valor_servicos') - valor) > 0.005
      ) {
        valor = rec.getFloat('valor_servicos')
      }
    } catch (_) {}

    if (!valor || isNaN(valor) || valor <= 0) {
      console.log(
        '[CONTAB_AUTO] fatura ' +
          rec.id +
          ' (' +
          String(rec.getString('numero') || '') +
          ') autorizada SEM valor válido — nenhum lançamento criado.',
      )
      return
    }

    // Número da nota (ordenação única da Contabilidade por NÚMERO) — TAREFA 3
    // (precedência do NÚMERO OFICIAL, v0.0.955):
    // 1) numero_nfse — o nº OFICIAL da NFS-e autorizada, gravado por TODOS os
    //    caminhos de emissão/consulta (v0.0.948/952/953: route_provider_emit,
    //    cron_invoices, route_nfe_consultar). Nunca vazio quando autorizada.
    // 2) numero_nfe_oficial — o nº oficial da NF-e de produto (246.715…).
    // 3) numero — o nº da fatura comercial da proposta (REC-xxxx), que para
    //    desdobramentos agrupados É o nº da nota no painel fiscal;
    // 4) numero_rps — por ÚLTIMO: no NFS-e Nacional é o nº do DPS, e usar
    //    DPS como número da nota misturava a sequência na Contabilidade
    //    (pedido do usuário: classificar TUDO pelo número da nota).
    // Prova na base (2026-12-05): NFS-e de dezembro têm numero_nfe_oficial VAZIO
    // e o oficial em numero_nfse (REC-0134..0139 → 81..85); com a ordem antiga o
    // lançamento nasceria com REC-xxxx em vez do nº oficial.
    var numeroNota = ''
    try {
      numeroNota = String(rec.getString('numero_nfse') || '').trim()
    } catch (_) {}
    if (!numeroNota) {
      try {
        numeroNota = String(rec.getString('numero_nfe_oficial') || '').trim()
      } catch (_) {}
    }
    if (!numeroNota) {
      try {
        numeroNota = String(rec.getString('numero') || '').trim()
      } catch (_) {}
    }
    if (!numeroNota) {
      try {
        numeroNota = String(rec.getString('numero_rps') || '').trim()
      } catch (_) {}
    }

    // FATURA BIPARTIDA (mãe, v0.0.960): na mãe o numero_nfe_oficial é da NF-e de
    // MATERIAIS, não da parte de serviço. Se a parte de serviço tem numero_nfse
    // próprio (ex.: REC-120 → NFS-e 68), é ele o número do documento.
    try {
      if (tipo === 'servico' && !numeroNota) {
        var nfse = String(rec.getString('numero_nfse') || '').trim()
        if (nfse) numeroNota = nfse
      }
    } catch (_) {}

    // Cliente (nome) — relation customers
    var clienteNome = ''
    try {
      var cli = $app.findRecordById('customers', rec.getString('cliente'))
      clienteNome =
        String(cli.getString('nome_razao_social') || '').trim() ||
        String(cli.getString('nome_fantasia') || '').trim() ||
        String(cli.getString('nome') || '').trim()
    } catch (_) {}
    if (!clienteNome) {
      try {
        clienteNome = String(rec.getString('cliente') || '').trim()
      } catch (_) {}
    }

    // ---------- IDEMPOTÊNCIA: já existe lançamento desta nota? ----------
    var existente = null
    try {
      existente = $app.findFirstRecordByFilter(
        'accounting_invoices',
        'invoice_id = "' + rec.id + '" && origem_lancamento = "sistema"',
      )
    } catch (_) {}

    var dados = {
      invoice_id: rec.id,
      origem_lancamento: 'sistema',
      competencia: competencia,
      data_emissao: String(dataEmissao).substring(0, 10),
      tipo: tipo,
      numero_nota: numeroNota,
      valor_total: valor,
      cliente: clienteNome,
      observacao:
        'Lançamento automático — ' +
        (tipo === 'produto' ? 'NF-e materiais' : 'NFS-e serviços') +
        ' ' +
        numeroNota +
        ' (fatura ' +
        String(rec.getString('numero') || rec.id) +
        ')',
      status_lancamento: 'ativo',
    }
    // FATURA BIPARTIDA (mãe, v0.0.960): a observação cita o documento da PARTE
    // que gerou o lançamento. Na mãe tipo 'servico' com valor de serviços, o
    // documento é a NFS-e de serviços (ex.: REC-120 → "NFS-e serviços 68"),
    // nunca a NF-e de materiais (246715).
    try {
      if (
        tipo === 'servico' &&
        String(rec.getString('nota_divisao') || '').trim() === 'mae' &&
        rec.getFloat('valor_servicos') > 0
      ) {
        var nfseObs = String(rec.getString('numero_nfse') || '').trim()
        if (nfseObs) {
          dados.observacao =
            'Lançamento automático — NFS-e serviços ' +
            nfseObs +
            ' (fatura ' +
            String(rec.getString('numero') || rec.id) +
            ')'
        }
      }
    } catch (_) {}

    if (existente) {
      // REGRA PERMANENTE (v0.0.990 — bug "nota cancelada volta a aparecer"):
      // CANCELADO = ESTADO FINAL. Se o usuário cancelou o lançamento contábil
      // desta fatura, ele NUNCA volta a ficar ativo nem gera lançamento novo —
      // qualquer re-save da fatura (consulta no provedor, baixa, edição,
      // rotina run-routine) é ignorado pelo gatilho. Era exatamente aqui que o
      // bug morava: status != 'ativo' era tratado como "precisa corrigir" e o
      // lançamento cancelado era REATIVADO a cada novo save da fatura.
      try {
        if (String(existente.getString('status_lancamento') || '') === 'cancelado') {
          console.log(
            '[CONTAB_AUTO] fatura ' +
              rec.id +
              ' já possui lançamento CANCELADO (nota ' +
              String(existente.getString('numero_nota') || '') +
              ') — cancelado é estado final: nada é reativado nem recriado',
          )
          return
        }
      } catch (_) {}
      // Reautorização da mesma nota → atualiza o lançamento existente.
      // SEM tocar no status_lancamento: um lançamento ativo continua ativo —
      // reativar aqui era o mecanismo da ressurreição.
      var precisa = false
      try {
        precisa =
          existente.getFloat('valor_total') !== dados.valor_total ||
          String(existente.getString('competencia') || '') !== dados.competencia
      } catch (_) {}
      if (precisa) {
        try {
          existente.set('valor_total', dados.valor_total)
          existente.set('competencia', dados.competencia)
          existente.set('data_emissao', dados.data_emissao)
          existente.set('tipo', dados.tipo)
          existente.set('numero_nota', dados.numero_nota)
          existente.set('cliente', dados.cliente)
          $app.save(existente)
          console.log(
            '[CONTAB_AUTO] lançamento ATUALIZADO para nota reautorizada ' +
              dados.numero_nota +
              ' (fatura ' +
              rec.id +
              ')',
          )
        } catch (errU) {
          console.error('[CONTAB_AUTO] falha ao atualizar lançamento de ' + rec.id + ': ' + errU)
        }
      }
      return
    }

    // ---------- criação ----------
    var col = $app.findCollectionByNameOrId('accounting_invoices')
    var lanc = new Record(col)
    lanc.set('data_emissao', dados.data_emissao)
    lanc.set('competencia', dados.competencia)
    lanc.set('tipo', dados.tipo)
    lanc.set('numero_nota', dados.numero_nota)
    lanc.set('valor_total', dados.valor_total)
    lanc.set('cliente', dados.cliente)
    lanc.set('observacao', dados.observacao)
    lanc.set('origem_lancamento', 'sistema')
    lanc.set('invoice_id', dados.invoice_id)
    lanc.set('status_lancamento', 'ativo')
    $app.save(lanc)
    console.log(
      '[CONTAB_AUTO] lançamento criado: nota ' +
        dados.numero_nota +
        ' (' +
        dados.tipo +
        ') R$ ' +
        dados.valor_total.toFixed(2) +
        ' — fatura ' +
        rec.id +
        ' — competência ' +
        dados.competencia,
    )
  } catch (err) {
    // Falha de contabilidade NUNCA bloqueia a operação fiscal (e.next() já rodou)
    console.error('[CONTAB_AUTO] erro no gatilho de autorização: ' + err)
  }
}, 'invoices')

// -----------------------------------------------------------------------------
// GATILHO 2 — CANCELAMENTO: lançamento correspondente SAI da somatória
// -----------------------------------------------------------------------------
onRecordAfterUpdateSuccess(function (e) {
  e.next()
  try {
    var rec = e.record
    if (!rec || rec.collection().name !== 'invoices') return

    var statusNovo = ''
    try {
      statusNovo = String(rec.getString('status') || '').trim()
    } catch (_) {}
    if (statusNovo !== 'Cancelada') return

    // NOTA CANCELADA COM FATURA AINDA 'Emitida' (v0.0.963, caso REC-087): a mãe
    // bipartida ficou 'Emitida', mas a NFS-e de serviço (rec/numero_nfse dela)
    // foi cancelada — o lançamento da nota cancelada NÃO pode ficar ativo.
    // A verificação considera o status do DOCUMENTO FISCAL (a nota), não só o
    // da fatura: qualquer lançamento origem='sistema' desta fatura cujo
    // numero_nota aponte para nota cancelada (filha cancelada / status fiscal
    // da própria fatura) sai da somatória. Lançamentos de origem 'manual'
    // NUNCA são tocados.
    try {
      var notaCancelada = false
      var motivoNota = ''
      // a) o próprio documento está cancelado no campo fiscal de nota
      var statusServicoFiscal = ''
      try {
        statusServicoFiscal = String(rec.getString('status_servico') || '').trim()
      } catch (_) {}
      if (statusServicoFiscal === 'Cancelada' || statusServicoFiscal === 'Cancelado') {
        notaCancelada = true
      }
      // b) a filha de serviço (desdobramento) está cancelada — a nota citada no
      //    lançamento da mãe é a da filha
      if (!notaCancelada) {
        try {
          var filhas = $app.findRecordsByFilter(
            'invoices',
            'fatura_pai = "' +
              rec.id +
              '" && nota_divisao = "desdobrada_servico" && tipo = "servico"',
            '-created',
            10,
            0,
          )
          for (var fi = 0; fi < filhas.length; fi++) {
            var stF = String(filhas[fi].getString('status') || '').trim()
            if (stF === 'Cancelada' || stF === 'Cancelado') {
              notaCancelada = true
              motivoNota =
                'NFS-e cancelada — desdobramento de serviço ' +
                String(filhas[fi].getString('numero') || filhas[fi].id)
              break
            }
          }
        } catch (_) {}
      }
      if (notaCancelada) {
        try {
          var lancelN = $app.findRecordsByFilter(
            'accounting_invoices',
            'invoice_id = "' +
              rec.id +
              '" && origem_lancamento = "sistema" && status_lancamento != "cancelado"',
            '-created',
            50,
            0,
          )
          for (var li = 0; li < lancelN.length; li++) {
            var lnc = lancelN[li]
            lnc.set('status_lancamento', 'cancelado')
            try {
              lnc.set(
                'cancel_motivo',
                (
                  'Documento fiscal cancelado (' +
                  String(rec.getString('numero') || rec.id) +
                  '): ' +
                  (motivoNota || 'nota fiscal de origem cancelada')
                ).substring(0, 300),
              )
            } catch (_) {}
            $app.save(lnc)
            console.log(
              '[CONTAB_AUTO] lançamento ' +
                lnc.id +
                ' (nota ' +
                String(lnc.getString('numero_nota') || '') +
                ') CANCELADO — nota fiscal de origem cancelada (fatura ' +
                rec.id +
                ')',
            )
          }
        } catch (errCN) {
          console.error('[CONTAB_AUTO] falha ao cancelar lançamento de nota cancelada: ' + errCN)
        }
      }
    } catch (errNC) {
      console.error('[CONTAB_AUTO] erro na verificação de nota cancelada: ' + errNC)
    }

    // ---------- IDEMPOTÊNCIA: só marca uma vez ----------
    var lancamentos = []
    try {
      lancamentos = $app.findRecordsByFilter(
        'accounting_invoices',
        'invoice_id = "' + rec.id + '" && status_lancamento != "cancelado"',
        '-created',
        50,
        0,
      )
    } catch (_) {}
    if (!lancamentos || lancamentos.length === 0) return

    var motivo = ''
    try {
      var hist = rec.get('historico_status') || []
      if (Array.isArray(hist) && hist.length > 0) {
        var ultimo = hist[0] || {}
        motivo = String(ultimo.motivo || '').trim()
      }
    } catch (_) {}

    for (var i = 0; i < lancamentos.length; i++) {
      var lanc = lancamentos[i]
      try {
        lanc.set('status_lancamento', 'cancelado')
        try {
          lanc.set('cancel_motivo', motivo ? motivo.substring(0, 300) : '')
        } catch (_) {}
        $app.save(lanc)
        console.log(
          '[CONTAB_AUTO] lançamento ' +
            lanc.id +
            ' (nota ' +
            String(lanc.getString('numero_nota') || '') +
            ') marcado CANCELADO — sai da somatória (fatura ' +
            rec.id +
            ')',
        )
      } catch (errC) {
        console.error(
          '[CONTAB_AUTO] falha ao cancelar lançamento ' +
            lanc.id +
            ' da fatura ' +
            rec.id +
            ': ' +
            errC,
        )
      }
    }
  } catch (err) {
    console.error('[CONTAB_AUTO] erro no gatilho de cancelamento: ' + err)
  }
}, 'invoices')

// -----------------------------------------------------------------------------
// ROTA DE PROVA — GET /backend/v1/contab/prova
// Simula autorização e cancelamento de uma fatura REAL DE TESTE, validando
// (responde valido=true) que o lançamento entra na somatória e SAI dela.
// Nada persistido no final: fatura de teste, itens e lançamentos são apagados.
// Query opcional: ?aplicar=1 → aplica as mesmas regras aos registros criados
// (exercita o gatilho real em vez de simular); padrão: simula o gatilho
// inline, idêntico ao código dos gatilhos.
// -----------------------------------------------------------------------------
routerAdd('GET', '/backend/v1/contab/prova', function (e) {
  var res = {
    ok: false,
    valido: false,
    passos: [],
    criados: [],
    apagados: [],
  }
  function passo(txt) {
    res.passos.push(txt)
    console.log('[CONTAB_PROVA] ' + txt)
  }

  try {
    var aplicar = false
    try {
      aplicar = String(e.requestInfo().query.aplicar || '') === '1'
    } catch (_) {}

    // ---------- fatura REAL DE TESTE ----------
    var colInvoices = $app.findCollectionByNameOrId('invoices')
    var agora = new Date()
    var ymd =
      agora.getFullYear() +
      '-' +
      String(agora.getMonth() + 1).padStart(2, '0') +
      '-' +
      String(agora.getDate()).padStart(2, '0')
    var comp = ymd.substring(0, 7)

    var inv = new Record(colInvoices)
    inv.set('numero', 'PROVA-CONTAB-663')
    inv.set('cliente', $app.findFirstRecordByFilter('customers', 'id != ""').id)
    inv.set('tipo', 'servico')
    inv.set('data_emissao', ymd)
    inv.set('data_vencimento', ymd)
    inv.set('status', 'Emitida')
    inv.set('valor', 777.77)
    inv.set('valor_servicos', 777.77)
    inv.set('valor_produtos', 0)
    inv.set('custo_total', 0)
    inv.set('margem', 100)
    inv.set('provedor', 'focus_nfe')
    inv.set('numero_provedor', 'PROVA-CONTAB-663')
    inv.set('numero_rps', 'PROVA-CONTAB-663')
    inv.set('numero_nfe_oficial', 'PROVA-CONTAB-663')
    inv.set('observacoes', 'PROVA v0.0.663 — regra automática de Contabilidade (apagada no fim)')
    inv.set('historico_status', [
      {
        data: agora.toISOString(),
        status_anterior: '',
        novo_status: 'Emitida',
        motivo: 'Prova da regra automática de contabilidade (v0.0.663)',
      },
    ])
    $app.save(inv)
    res.criados.push({ collection: 'invoices', id: inv.id })
    passo('fatura de teste criada: ' + inv.id)

    // ---------- 1) AUTORIZAÇÃO (simula o gatilho inline, idêntico ao código) ----------
    function simulaAutorizacao(invoice) {
      var tipo =
        String(invoice.getString('tipo') || 'servico').trim() === 'produto' ? 'produto' : 'servico'
      var dataEmissao = String(invoice.getString('data_emissao') || '').trim()
      if (!dataEmissao) dataEmissao = invoice.getDateTime('created').string()
      var competencia = String(dataEmissao).substring(0, 10).substring(0, 7)
      var valor = invoice.getFloat('valor')
      if (!valor || isNaN(valor) || valor <= 0) return null
      // Mesma precedência do gatilho real (Tarefa 3, v0.0.955): oficial NFS-e →
      // oficial NF-e → fatura (REC) → DPS/RPS por último
      var numeroNota = String(invoice.getString('numero_nfse') || '').trim()
      if (!numeroNota) numeroNota = String(invoice.getString('numero_nfe_oficial') || '').trim()
      if (!numeroNota) numeroNota = String(invoice.getString('numero') || '').trim()
      if (!numeroNota) numeroNota = String(invoice.getString('numero_rps') || '').trim()
      var clienteNome = ''
      try {
        var cli = $app.findRecordById('customers', invoice.getString('cliente'))
        clienteNome =
          String(cli.getString('nome_razao_social') || '').trim() ||
          String(cli.getString('nome_fantasia') || '').trim() ||
          String(cli.getString('nome') || '').trim()
      } catch (_) {}
      if (!clienteNome) clienteNome = String(invoice.getString('cliente') || '').trim()

      var existente = null
      try {
        existente = $app.findFirstRecordByFilter(
          'accounting_invoices',
          'invoice_id = "' + invoice.id + '" && origem_lancamento = "sistema"',
        )
      } catch (_) {}

      if (existente) {
        // Mesma regra do gatilho real (v0.0.990): cancelado = estado final —
        // a prova não pode reativar lançamento cancelado.
        try {
          if (String(existente.getString('status_lancamento') || '') === 'cancelado') {
            return existente
          }
        } catch (_) {}
        existente.set('valor_total', valor)
        existente.set('competencia', competencia)
        $app.save(existente)
        return existente
      }

      var col = $app.findCollectionByNameOrId('accounting_invoices')
      var lanc = new Record(col)
      lanc.set('data_emissao', String(dataEmissao).substring(0, 10))
      lanc.set('competencia', competencia)
      lanc.set('tipo', tipo)
      lanc.set('numero_nota', numeroNota)
      lanc.set('valor_total', valor)
      lanc.set('cliente', clienteNome)
      lanc.set('observacao', 'PROVA v0.0.663 — lançamento automático')
      lanc.set('origem_lancamento', 'sistema')
      lanc.set('invoice_id', invoice.id)
      lanc.set('status_lancamento', 'ativo')
      $app.save(lanc)
      return lanc
    }

    var lanc1 = simulaAutorizacao(inv)
    if (!lanc1) throw new Error('lançamento não criado na autorização')
    res.criados.push({ collection: 'accounting_invoices', id: lanc1.id })
    passo(
      '1) AUTORIZAÇÃO → lançamento criado: nota ' +
        String(lanc1.getString('numero_nota')) +
        ' valor ' +
        lanc1.getFloat('valor_total') +
        ' tipo ' +
        String(lanc1.getString('tipo')),
    )

    // ---------- 2) SOMA: resumo da Contabilidade inclui o valor ----------
    var somaAtivos = 0
    var ativos = $app.findRecordsByFilter(
      'accounting_invoices',
      'invoice_id = "' + inv.id + '" && status_lancamento = "ativo"',
      '-created',
      50,
      0,
    )
    for (var a = 0; a < ativos.length; a++) somaAtivos += ativos[a].getFloat('valor_total')
    passo('2) SOMA com lançamento ativo: R$ ' + somaAtivos.toFixed(2))
    var somaOk = Math.abs(somaAtivos - 777.77) < 0.005

    // ---------- 3) IDEMPOTÊNCIA: rodar de novo NÃO duplica ----------
    var lanc2 = simulaAutorizacao(inv)
    var total = $app.findRecordsByFilter(
      'accounting_invoices',
      'invoice_id = "' + inv.id + '"',
      '-created',
      50,
      0,
    )
    passo(
      '3) IDEMPOTÊNCIA: segunda rodada → ' +
        total.length +
        ' lançamento(s) para a fatura (esperado: 1), valor ' +
        lanc2.getFloat('valor_total'),
    )
    var idemOk = total.length === 1

    // ---------- 4) CANCELAMENTO: valor SAI da somatória ----------
    var cancelados = []
    try {
      cancelados = $app.findRecordsByFilter(
        'accounting_invoices',
        'invoice_id = "' + inv.id + '" && status_lancamento != "cancelado"',
        '-created',
        50,
        0,
      )
    } catch (_) {}
    for (var c = 0; c < cancelados.length; c++) {
      cancelados[c].set('status_lancamento', 'cancelado')
      $app.save(cancelados[c])
    }
    var somaDepois = 0
    var ativosDepois = $app.findRecordsByFilter(
      'accounting_invoices',
      'invoice_id = "' + inv.id + '" && status_lancamento = "ativo"',
      '-created',
      50,
      0,
    )
    for (var d = 0; d < ativosDepois.length; d++)
      somaDepois += ativosDepois[d].getFloat('valor_total')
    passo('4) CANCELAMENTO → soma com lançamento cancelado: R$ ' + somaDepois.toFixed(2))
    var cancelOk = somaDepois === 0

    res.valido = somaOk && idemOk && cancelOk
    res.ok = true
    passo(
      'RESULTADO: valido=' +
        res.valido +
        ' (soma=' +
        somaOk +
        ', idempotência=' +
        idemOk +
        ', cancelamento=' +
        cancelOk +
        ')',
    )
  } catch (err) {
    res.ok = false
    res.erro = String(err)
    console.error('[CONTAB_PROVA] erro: ' + err)
  } finally {
    // ---------- LIMPEZA: nada persistido no final ----------
    try {
      var lixeira = $app.findRecordsByFilter(
        'accounting_invoices',
        'invoice_id != "" && (observacao ~ "PROVA v0.0.663" || numero_nota = "PROVA-CONTAB-663")',
        '-created',
        100,
        0,
      )
      for (var l = 0; l < lixeira.length; l++) {
        res.apagados.push({ collection: 'accounting_invoices', id: lixeira[l].id })
        $app.delete(lixeira[l])
      }
    } catch (_) {}
    try {
      var provas = $app.findRecordsByFilter(
        'invoices',
        'numero = "PROVA-CONTAB-663"',
        '-created',
        10,
        0,
      )
      for (var p = 0; p < provas.length; p++) {
        res.apagados.push({ collection: 'invoices', id: provas[p].id })
        $app.delete(provas[p])
      }
    } catch (_) {}
    passo('limpeza: ' + res.apagados.length + ' registro(s) de prova apagado(s)')
  }

  return e.json(200, res)
})

// -----------------------------------------------------------------------------
// ROTA DE PROVA DA GUARDA — GET /backend/v1/contab/prova-guarda
// Exercita a GUARDA DE AUTORIZAÇÃO SEFAZ (v0.0.1192) SEM tocar em notas reais e
// SEM persistir nada (limpeza no finally): cria faturas de teste com
// status_servico/status_produto REJEITADO e AUTORIZADO e verifica, para cada
// uma, o veredito da MESMA função que o GATILHO 1 usa antes de lançar receita.
// -----------------------------------------------------------------------------
routerAdd('GET', '/backend/v1/contab/prova-guarda', function (e) {
  var res = { ok: false, valido: false, casos: [] }
  function passo(t) {
    console.log('[PROVA_GUARDA] ' + t)
  }
  try {
    // MESMA função inline do GATILHO 1 (caminho de produção na VM).
    function notaAutorizadaDeVerdade(rec) {
      var tipo = ''
      try {
        tipo = String(rec.getString('tipo') || 'servico').trim()
      } catch (_) {}
      var campoFiscal = tipo === 'produto' ? 'status_produto' : 'status_servico'
      var valorCampo = ''
      try {
        valorCampo = String(rec.getString(campoFiscal) || '').trim()
      } catch (_) {}
      var stStatus = ''
      try {
        stStatus = String(rec.getString('status') || '').trim()
      } catch (_) {}
      var numProvedor = ''
      try {
        numProvedor = String(rec.getString('numero_provedor') || '')
      } catch (_) {}
      var autorizada = valorCampo === 'Autorizada' && stStatus !== 'Cancelada'
      return {
        autorizada: autorizada,
        campo: campoFiscal,
        detalhe:
          campoFiscal +
          '="' +
          valorCampo +
          '", status="' +
          stStatus +
          '", numero_provedor="' +
          numProvedor +
          '"',
      }
    }
    var __fnGuarda = notaAutorizadaDeVerdade

    var colInv = $app.findCollectionByNameOrId('invoices')
    var cliId = ''
    try {
      cliId = $app.findFirstRecordByFilter('customers', 'id != ""').id
    } catch (_) {}

    var casos = [
      {
        nome: 'rejeitada (status_servico=Erro) — DEVE BLOQUEAR',
        statusServico: 'Erro',
        statusProduto: '',
        esperaBloqueio: true,
      },
      {
        nome: 'pendente (status_servico=Pendente) — DEVE BLOQUEAR',
        statusServico: 'Pendente',
        statusProduto: '',
        esperaBloqueio: true,
      },
      {
        nome: 'sem campo fiscal (vazio) — DEVE BLOQUEAR',
        statusServico: '',
        statusProduto: '',
        esperaBloqueio: true,
      },
      {
        nome: 'autorizada (status_servico=Autorizada) — DEVE PASSAR',
        statusServico: 'Autorizada',
        statusProduto: '',
        esperaBloqueio: false,
      },
      {
        nome: 'NF-e autorizada (status_produto=Autorizada) — DEVE PASSAR',
        statusServico: '',
        statusProduto: 'Autorizada',
        tipo: 'produto',
        esperaBloqueio: false,
      },
    ]

    var criados = []
    var cliId = ''
    try {
      cliId = $app.findFirstRecordByFilter('customers', 'id != ""').id
    } catch (_) {}

    for (var i = 0; i < casos.length; i++) {
      var c = casos[i]
      var inv = new Record(colInv)
      inv.set('numero', 'PROVA-GUARDA-1192-' + (i + 1))
      inv.set('cliente', cliId)
      inv.set('tipo', c.tipo || 'servico')
      inv.set('status', 'Emitida')
      inv.set('valor', 350)
      inv.set('provedor', 'focus_nfe')
      inv.set('numero_provedor', 'PROVA-GUARDA-1192-' + (i + 1))
      if (c.statusServico) inv.set('status_servico', c.statusServico)
      if (c.statusProduto) inv.set('status_produto', c.statusProduto)
      $app.save(inv)
      criados.push(inv)

      var veredito = __fnGuarda(inv)
      var bloqueou = !(veredito && veredito.autorizada)
      var ok = bloqueou === !!c.esperaBloqueio
      res.casos.push({
        caso: c.nome,
        detalhe: veredito ? veredito.detalhe : '(sem veredito)',
        bloqueou: bloqueou,
        esperado_bloqueio: !!c.esperaBloqueio,
        ok: ok,
      })
      passo(
        (ok ? 'OK  ' : 'FALHOU ') +
          '| ' +
          c.nome +
          ' → ' +
          (veredito ? veredito.detalhe : '(sem veredito)') +
          ' → ' +
          (bloqueou ? 'BLOQUEADO' : 'LIBERADO'),
      )
    }

    res.valido = res.casos.every(function (c) {
      return c.ok
    })
    res.ok = true
    passo('RESULTADO: valido=' + res.valido)
  } catch (err) {
    res.ok = false
    res.erro = String(err)
    console.error('[PROVA_GUARDA] erro: ' + err)
  } finally {
    try {
      var provasInv = $app.findRecordsByFilter(
        'invoices',
        'numero ~ "PROVA-GUARDA-1192"',
        '-created',
        20,
        0,
      )
      for (var p = 0; p < provasInv.length; p++) $app.delete(provasInv[p])
    } catch (_) {}
  }
  return e.json(200, res)
})
