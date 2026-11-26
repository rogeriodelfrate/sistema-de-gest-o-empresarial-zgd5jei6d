// pocketbase/hooks/route_vigilia_emissoes.js
// Rota de DIAGNÓSTICO/OPERAÇÃO da Vigília de Emissões (GET /backend/v1/fiscal/vigilia-emissoes)
// Autenticada ($apis.requireAuth()). NUNCA emite nota por conta própria: apenas executa
// UMA passada do mesmo processamento do cron (canônico em lib_vigilia_emissoes.js), para
// o usuário poder disparar/inspecionar a vigília no painel sem esperar os 15 minutos.
//
// Regra permanente respeitada: ENVIO_AUTOMATICO_DESATIVADO=true — só RETRY de emissões
// já pedidas (faturas com tentativa de emissão que falhou), nunca nota nova.
//
// QUIRK JSVM (v0.0.834): o VM das ROTAS também NÃO enxerga as globais definidas na lib
// (prova real: "TypeError: Object has no member '__vigiliaEmissoesInfo'" na chamada da
// rota). Mesma solução do cron: TODO o processamento vive inline no handler, zero
// referência a escopo externo.
//
// GET sem ?invoice_id  → devolve o DIAGNÓSTICO (contagem de elegíveis) — não executa emissão.
// GET ?invoice_id=...  → roda a passada para UMA fatura (para diagnóstico pontual).
routerAdd('GET', '/backend/v1/fiscal/vigilia-emissoes', (e) => {
  var MAX_TENTATIVAS = 3
  var USUARIO_VIGILIA = 'vigilia_emissoes'
  var JANELA_HORAS = 72

  // ------- helpers aninhados (escopo do handler) -------
  function refDaFatura(rec) {
    var raw = String(rec.getString('numero_provedor') || '')
    var parts = raw.split(';')
    for (var j = 0; j < parts.length; j++) {
      var p = parts[j].trim()
      if (p) return p
    }
    return ''
  }
  function parseHistorico(rec) {
    var hist = []
    try {
      var raw = rec.getString('historico_status')
      if (raw) hist = JSON.parse(raw)
    } catch (_) {}
    if (!Array.isArray(hist)) hist = []
    return hist
  }
  function contarTentativas(hist) {
    var n = 0
    for (var k = 0; k < hist.length; k++) {
      if (String(hist[k] && hist[k].usuario) === USUARIO_VIGILIA) n++
    }
    return n
  }
  function estaAutorizada(rec) {
    var stSrv = String(rec.getString('status_servico') || '')
    var stPrd = String(rec.getString('status_produto') || '')
    var AUT = /autorizad|aprovad|emitid/i
    var CANC = /cancelad|inutilizad/i
    if (CANC.test(stSrv) || CANC.test(stPrd)) return true
    return AUT.test(stSrv) || AUT.test(stPrd)
  }
  function classificarErroCorreivel(msgErro) {
    var msg = String(msgErro || '')
    var NAO_CORRIVEIS =
      /destinatari|cpf|cnpj|raz[ãa]o social|endere[çc]o|cep|inscri[çc][ãa]o|email|e-mail|natureza|IE da|código de munic/i
    var CORRIVEIS =
      /E0160|codigo_opcao_simples_nacional|opSimpNac|totTrib|IBSTot|55:0|7220|indicador_total_tributacao|percentual_total_tributos|timeout|processando_autorizacao|n[ãa]o foi poss[íi]vel conectar|Falha de rede|ECONN/i
    if (NAO_CORRIVEIS.test(msg)) return { correivel: false, motivo: 'Exige ação humana' }
    if (CORRIVEIS.test(msg)) return { correivel: true }
    var REJEICAO = /recusad|rejeitad|denegad|cancelad/i
    if (REJEICAO.test(msg)) return { correivel: false, motivo: 'Rejeição fiscal' }
    return { correivel: true }
  }
  function timestampAtualizacao(rec) {
    try {
      var up = rec.getDateTime('updated')
      if (up) {
        var t = up.time()
        if (typeof t === 'number' && !isNaN(t)) return t
      }
    } catch (_) {}
    var iso = String(rec.getString('updated') || '').replace(' ', 'T')
    if (iso.indexOf('T') > 0 && iso.indexOf('Z') < 0) iso = iso + 'Z'
    var parsed = Date.parse(iso)
    return isNaN(parsed) ? 0 : parsed
  }
  function elegibilidade(inv) {
    if (!inv) return { elegivel: false, motivo: 'Fatura não encontrada' }
    if (estaAutorizada(inv)) return { elegivel: false, motivo: 'Já autorizada/cancelada' }
    var ref = refDaFatura(inv)
    if (!ref) {
      return {
        elegivel: false,
        motivo: 'Sem referência Focus — emissão nunca pedida pelo usuário',
      }
    }
    var hist = parseHistorico(inv)
    var tentativas = contarTentativas(hist)
    if (tentativas >= MAX_TENTATIVAS) {
      return {
        elegivel: false,
        motivo: 'Limite de tentativas esgotado (' + tentativas + '/' + MAX_TENTATIVAS + ')',
      }
    }
    var ultimaFalhaMsg = ''
    for (var h = 0; h < hist.length; h++) {
      var mot = String((hist[h] && hist[h].motivo) || '')
      if (/erro|recusad|rejeitad|falha|rejeição/i.test(mot)) {
        ultimaFalhaMsg = mot
        break
      }
    }
    var cls = classificarErroCorreivel(ultimaFalhaMsg)
    if (!cls.correivel) {
      return { elegivel: false, motivo: 'Erro não corrigível automaticamente: ' + cls.motivo }
    }
    var ts = timestampAtualizacao(inv)
    var lim = new Date().getTime() - JANELA_HORAS * 3600 * 1000
    if (ts <= 0) return { elegivel: false, motivo: 'Sem data de atualização legível' }
    if (ts < lim) return { elegivel: false, motivo: 'Fora da janela de ' + JANELA_HORAS + 'h' }
    return { elegivel: true, motivo: 'ok', ref: ref, tentativas: tentativas }
  }
  function buscarFatura(id) {
    try {
      return $app.findFirstRecordByData('invoices', 'id', String(id).trim())
    } catch (_) {
      return null
    }
  }
  function registrarNoHistorico(inv, motivo) {
    try {
      var hist = parseHistorico(inv)
      hist.unshift({
        data: new Date().toISOString(),
        usuario: USUARIO_VIGILIA,
        usuario_nome: 'Vigília de Emissões (automática)',
        status_anterior: inv.getString('status') || '',
        novo_status: inv.getString('status') || '',
        motivo: motivo,
      })
      inv.set('historico_status', JSON.stringify(hist.slice(0, 40)))
      $app.save(inv)
    } catch (errHist) {
      console.error('[VIGILIA] Falha ao registrar histórico de ' + inv.id + ': ' + String(errHist))
    }
  }
  function chamarRotaEmissao(faturaId) {
    var base = String($os.getenv('PB_INSTANCE_URL') || '').replace(/\/+$/, '')
    var tok = String($os.getenv('PB_SUPERUSER_TOKEN') || '').trim()
    if (!base || !tok) {
      return {
        httpStatus: 0,
        data: { ok: false, error: 'Vigília: PB_INSTANCE_URL/PB_SUPERUSER_TOKEN ausentes' },
      }
    }
    try {
      var resp = $http.send({
        url: base + '/backend/v1/fiscal/emit',
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + tok,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ invoice_id: faturaId, target_tipo: 'auto' }),
        timeout: 120,
      })
      var body = resp && resp.raw ? resp.raw : ''
      var data = null
      try {
        data = JSON.parse(body)
      } catch (_) {
        data = {
          ok: false,
          error: 'Resposta não-JSON da rota de emissão: ' + String(body).slice(0, 300),
        }
      }
      return { httpStatus: (resp && resp.statusCode) || 0, data: data }
    } catch (errHttp) {
      return {
        httpStatus: 0,
        data: { ok: false, error: 'Falha HTTP na rota de emissão: ' + String(errHttp) },
      }
    }
  }
  function respostaAutorizou(data) {
    if (!data) return false
    if (data.ok !== true) return false
    var msg = String(data.message || '')
    var st = String(data.status_provedor || '')
    var BAD = /erro|rejeitad|recusad|cancelad/i
    if (BAD.test(st) || BAD.test(msg)) return false
    return true
  }
  function processar(invoiceId) {
    var inv = buscarFatura(invoiceId)
    if (!inv) return { ok: false, error: 'Fatura não encontrada: ' + String(invoiceId) }
    var numero = inv.getString('numero') || inv.id
    var elig = elegibilidade(inv)
    if (!elig.elegivel) {
      console.log('[VIGILIA] ' + numero + ' (' + inv.id + ') não elegível: ' + elig.motivo)
      return {
        ok: true,
        processado: false,
        motivo: elig.motivo,
        fatura: numero,
        fatura_id: inv.id,
      }
    }
    var tentativa = elig.tentativas + 1
    console.log(
      '[VIGILIA] Reemitindo ' +
        numero +
        ' (ref ' +
        elig.ref +
        ', tentativa ' +
        tentativa +
        '/' +
        MAX_TENTATIVAS +
        ').',
    )
    var res = chamarRotaEmissao(inv.id)
    if (respostaAutorizou(res.data)) {
      console.log(
        '[VIGILIA] SUCESSO: ' +
          numero +
          ' reemitida e aceita pelo provedor (HTTP ' +
          res.httpStatus +
          '): ' +
          String((res.data && res.data.message) || '').slice(0, 240),
      )
      return {
        ok: true,
        processado: true,
        resultado: 'autorizada',
        tentativa: tentativa,
        fatura: numero,
        fatura_id: inv.id,
        mensagem: String((res.data && res.data.message) || '').slice(0, 300),
      }
    }
    var erroMsg = String((res.data && (res.data.error || res.data.message)) || 'Erro desconhecido')
    var NAO_CORRIVEIS2 =
      /destinatari|cpf|cnpj|raz[ãa]o social|endere[çc]o|cep|inscri[çc][ãa]o|email|e-mail|natureza|IE da|código de munic/i
    var REJEICAO2 = /recusad|rejeitad|denegad|cancelad/i
    var correivel = !(NAO_CORRIVEIS2.test(erroMsg) || REJEICAO2.test(erroMsg))
    if (!correivel) {
      registrarNoHistorico(
        inv,
        'Vigília: tentativa ' +
          tentativa +
          ' falhou com erro NÃO corrigível: ' +
          erroMsg.slice(0, 240) +
          '. Ação humana necessária.',
      )
      console.log('[VIGILIA] DESISTIDO: ' + numero + ' — ' + erroMsg.slice(0, 240))
      return {
        ok: true,
        processado: true,
        resultado: 'desistido',
        tentativa: tentativa,
        fatura: numero,
        fatura_id: inv.id,
        erro: erroMsg.slice(0, 300),
      }
    }
    registrarNoHistorico(
      inv,
      'Vigília: tentativa ' +
        tentativa +
        '/' +
        MAX_TENTATIVAS +
        ' falhou (nova tentativa no próximo ciclo): ' +
        erroMsg.slice(0, 240),
    )
    console.log(
      '[VIGILIA] Falhou: ' + numero + ' tentativa ' + tentativa + ' — ' + erroMsg.slice(0, 240),
    )
    return {
      ok: true,
      processado: true,
      resultado: 'falhou_retry_agendado',
      tentativa: tentativa,
      fatura: numero,
      fatura_id: inv.id,
      erro: erroMsg.slice(0, 300),
    }
  }
  // Diagnóstico: conta elegíveis sem processar nada.
  function info() {
    var emErro = []
    try {
      emErro = $app.findRecordsByFilter(
        'invoices',
        'status_servico = "Erro" || status_produto = "Erro" || status = "Erro"',
        '-updated',
        50,
        0,
      )
    } catch (errFiltro) {
      return { ok: false, error: 'Falha na busca de faturas em erro: ' + String(errFiltro) }
    }
    var elegiveis = []
    var naoElegiveis = []
    for (var i = 0; i < emErro.length; i++) {
      var elig = elegibilidade(emErro[i])
      var linha = {
        id: emErro[i].id,
        numero: emErro[i].getString('numero') || emErro[i].id,
        ref: refDaFatura(emErro[i]),
        motivo: elig.motivo,
      }
      if (elig.elegivel) elegiveis.push(linha)
      else naoElegiveis.push(linha)
    }
    return {
      ok: true,
      max_tentativas: MAX_TENTATIVAS,
      janela_horas: JANELA_HORAS,
      cron: 'vigilia_emissoes (*/15 * * * *)',
      envio_automatico_desativado: true,
      em_erro_total: emErro.length,
      elegiveis: elegiveis,
      nao_elegiveis: naoElegiveis,
    }
  }
  // ------- fim helpers -------

  const invoiceId = String(
    (e.request && e.request.url && e.request.url.query().get('invoice_id')) || '',
  ).trim()

  // Sem invoice_id: devolve apenas o DIAGNÓSTICO (contagem de elegíveis) — não emite.
  if (!invoiceId) {
    return e.json(200, {
      ok: true,
      modo: 'diagnostico',
      vigilancia: info(),
      nota:
        'A vigília automática roda a cada 15 minutos (cron vigilia_emissoes). ' +
        'Para forçar o processamento de UMA fatura específica, chame com ?invoice_id=... (só para emissões JÁ PEDIDAS pelo usuário).',
    })
  }

  // Com invoice_id: executa UMA passada restrita a essa fatura (mesmo processamento do cron).
  try {
    const res = processar(invoiceId)
    return e.json(res && res.ok === false ? 400 : 200, res)
  } catch (errProc) {
    return e.json(500, {
      ok: false,
      error: 'Falha ao processar fatura na vigília: ' + String(errProc),
    })
  }
})
