// pocketbase/hooks/route_vigilia_emissoes.js
// Rota de DIAGNÓSTICO da Vigília de Emissões (GET /backend/v1/fiscal/vigilia-emissoes)
// Autenticada ($apis.requireAuth()). NUNCA emite nota por conta própria: apenas executa
// UMA passada do mesmo processamento do cron (canônico em lib_vigilia_emissoes.js), para
// o usuário poder disparar/inspecionar a vigília no painel sem esperar os 15 minutos.
//
// REGRA PERMANENTE (pós-incidente REC-171, v0.0.1194): A VIGÍLIA NUNCA EMITE — nem o
// cron, nem a rota de operação, nem em caminho pontual (?invoice_id=...). A varredura
// de faturas em "Erro" apenas CONTA e LOGA. O caminho pontual é APENAS CONSULTA de
// status no provedor (GET /backend/v1/fiscal/nfe/{ref}/consultar). Reemissão e escolha
// de número são SEMPRE ação EXPLÍCITA do usuário na tela (botão "Tentar novamente" —
// route_provider_emit.js), nunca disparadas por esta rota.
//
// QUIRK JSVM (v0.0.834): o VM das ROTAS também NÃO enxerga as globais definidas na lib
// (prova real: "TypeError: Object has no member '__vigiliaEmissoesInfo'" na chamada da
// rota). Mesma solução do cron: TODO o processamento vive inline no handler, zero
// referência a escopo externo.
//
// GET sem ?invoice_id  → devolve o DIAGNÓSTICO (contagem de faturas em erro) — não emite.
// GET ?invoice_id=...  → APENAS CONSULTA o status no provedor para essa fatura (nunca emite).
routerAdd('GET', '/backend/v1/fiscal/vigilia-emissoes', (e) => {
  var MAX_TENTATIVAS = 3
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
  function estaAutorizada(rec) {
    var stSrv = String(rec.getString('status_servico') || '')
    var stPrd = String(rec.getString('status_produto') || '')
    var AUT = /autorizad|aprovad|emitid/i
    var CANC = /cancelad|inutilizad/i
    if (CANC.test(stSrv) || CANC.test(stPrd)) return true
    return AUT.test(stSrv) || AUT.test(stPrd)
  }
  function buscarFatura(id) {
    try {
      return $app.findFirstRecordByData('invoices', 'id', String(id).trim())
    } catch (_) {
      return null
    }
  }
  // APENAS CONSULTA de status no provedor (GET). NUNCA chama POST de emissão.
  function consultarStatus(fatura) {
    var ref = refDaFatura(fatura)
    if (!ref) {
      return {
        httpStatus: 0,
        data: { ok: false, error: 'Fatura sem referência Focus — consulta não disponível' },
      }
    }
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
        url: base + '/backend/v1/fiscal/nfe/' + encodeURIComponent(ref) + '/consultar',
        method: 'GET',
        headers: {
          Authorization: 'Bearer ' + tok,
          Accept: 'application/json',
        },
        timeout: 120,
      })
      var body = resp && resp.raw ? resp.raw : ''
      var data = null
      try {
        data = JSON.parse(body)
      } catch (_) {
        data = {
          ok: false,
          error: 'Resposta não-JSON da rota de consulta: ' + String(body).slice(0, 300),
        }
      }
      return { httpStatus: (resp && resp.statusCode) || 0, data: data }
    } catch (errHttp) {
      return {
        httpStatus: 0,
        data: { ok: false, error: 'Falha HTTP na rota de consulta: ' + String(errHttp) },
      }
    }
  }
  // Diagnóstico de UMA fatura: APENAS CONSULTA o status no provedor (nunca emite).
  function consultar(invoiceId) {
    var inv = buscarFatura(invoiceId)
    if (!inv) return { ok: false, error: 'Fatura não encontrada: ' + String(invoiceId) }
    var numero = inv.getString('numero') || inv.id
    var autorizada = estaAutorizada(inv)
    if (autorizada) {
      console.log(
        '[VIGILIA] ' +
          numero +
          ' (' +
          inv.id +
          ') já autorizada/cancelada — consulta desnecessária.',
      )
      return {
        ok: true,
        modo: 'consulta',
        processado: false,
        motivo: 'Já autorizada/cancelada',
        fatura: numero,
        fatura_id: inv.id,
      }
    }
    var res = consultarStatus(inv)
    var statusProvedor = String((res.data && (res.data.status_provedor || res.data.status)) || '')
    console.log(
      '[VIGILIA] Consulta (sem emissão): ' +
        numero +
        ' — HTTP ' +
        res.httpStatus +
        ' — status="' +
        statusProvedor +
        '"',
    )
    return {
      ok: true,
      modo: 'consulta',
      processado: true,
      fatura: numero,
      fatura_id: inv.id,
      http_status: res.httpStatus,
      status_provedor: statusProvedor,
      erro: String((res.data && (res.data.error || res.data.message)) || '').slice(0, 300),
      // EXPLÍCITO: esta rota NUNCA emite — decisão de reemissão é manual.
      emite: false,
    }
  }
  // Diagnóstico: conta faturas em erro SEM processar nada (nunca emite).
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
    var autorizadas = 0
    var linhas = []
    for (var i = 0; i < emErro.length; i++) {
      var aut = estaAutorizada(emErro[i])
      if (aut) autorizadas++
      linhas.push({
        id: emErro[i].id,
        numero: emErro[i].getString('numero') || emErro[i].id,
        ref: refDaFatura(emErro[i]),
        motivo: aut
          ? 'Já autorizada/cancelada'
          : 'Erro ativo — ação MANUAL do usuário (a vigília não emite)',
      })
    }
    return {
      ok: true,
      max_tentativas: MAX_TENTATIVAS,
      janela_horas: JANELA_HORAS,
      cron: 'vigilia_emissoes (*/15 * * * *)',
      emite: false,
      envio_automatico_desativado: true,
      em_erro_total: emErro.length,
      ja_autorizadas: autorizadas,
      faturas_em_erro: linhas,
    }
  }
  // ------- fim helpers -------

  const invoiceId = String(
    (e.request && e.request.url && e.request.url.query().get('invoice_id')) || '',
  ).trim()

  // Sem invoice_id: devolve apenas o DIAGNÓSTICO (contagem) — não emite.
  if (!invoiceId) {
    return e.json(200, {
      ok: true,
      modo: 'diagnostico',
      vigilancia: info(),
      nota:
        'A vigília NUNCA emite: a varredura apenas conta e loga faturas em erro. ' +
        'Com ?invoice_id=... esta rota APENAS CONSULTA o status no provedor (sem emissão). ' +
        'A reemissão é SEMPRE manual, pelo botão "Tentar novamente" na tela.',
    })
  }

  // Com invoice_id: APENAS CONSULTA o status no provedor — NUNCA emite.
  try {
    const res = consultar(invoiceId)
    return e.json(res && res.ok === false ? 400 : 200, res)
  } catch (errProc) {
    return e.json(500, {
      ok: false,
      error: 'Falha ao consultar fatura na vigília: ' + String(errProc),
    })
  }
})
