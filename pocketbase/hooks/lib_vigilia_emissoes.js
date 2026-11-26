// pocketbase/hooks/lib_vigilia_emissoes.js
// "VIGILIA DE EMISSOES" (v0.0.832) — rotina automática de CORREÇÃO e REEMISSÃO de
// emissões fiscais que falharam, sem intervenção do usuário.
//
// REGRA PERMANENTE DO USUÁRIO: ENVIO AUTOMÁTICO está DESATIVADO
// (ENVIO_AUTOMATICO_DESATIVADO=true). Esta rotina NUNCA emite nota nova por conta
// própria: ela só FAZ RETRY de emissões que o usuário JÁ PEDIU — ou seja, faturas
// que possuem referência Focus (numero_provedor preenchido) e que ficaram com
// status de ERRO após uma tentativa manual (status_servico/status_produto = 'Erro').
// Faturas nunca emitidas (sem ref, sem status de erro) NUNCA são tocadas.
// Notas já AUTORIZADAS ou CANCELADAS nunca são reemitidas. Nada é enviado ao cliente.
//
// Mecânica:
// 1. A cada 15 min varre faturas com status de erro de emissão;
// 2. Reemite pelo MESMO CAMINHO da emissão manual: POST /backend/v1/fiscal/emit
//    (route_provider_emit.js) autenticado com token de superusuário — todo o
//    fluxo validado (refs estáveis, guards, bipartição, LC 116, sanitizador
//    codigo_opcao_simples_nacional='3') é reutilizado, nada reimplementado aqui;
// 3. Backoff: máximo MAX_TENTATIVAS por fatura; tentativas contadas nas entradas
//    'usuario: vigilia_emissoes' do historico_status da própria fatura;
// 4. Erros NÃO corrigíveis automaticamente (dados do destinatário, cadastro,
//    rejeição fiscal explícita) são marcados como desistidos e não insistem.
//
// QUIRK JSVM (v0.0.832 — versões 830/831 falhavam com "ReferenceError: refDaFatura
// is not defined" nos logs 14:30–15:15): o callback do cron roda em pool de VM
// separado e NÃO enxerga declarações da IIFE — nem mesmo via closures de funções
// globais definidas dentro dela. REGRA DESTA VERSÃO: 100% da lógica vive DENTRO dos
// corpos das funções publicadas em globalThis (helpers aninhados, sem nenhuma
// referência a nomes do escopo externo). O callback do cron apenas itera e delega.
// A rota de operação (route_vigilia_emissoes.js) usa as MESMAS globais.

;(function () {
  // Constantes publicadas como globais — o corpo das funções globais lê via globalThis.
  globalThis.__VIGILIA_MAX_TENTATIVAS = 3
  globalThis.__VIGILIA_USUARIO = 'vigilia_emissoes'
  globalThis.__VIGILIA_JANELA_HORAS = 72

  // ===========================================================================
  // Elegibilidade de UMA fatura. TUDO aninhado no próprio corpo da função —
  // nenhuma dependência de escopo externo (quirk JSVM).
  // Retorna { elegivel: bool, motivo: string, ref?: string, tentativas?: number }.
  // ===========================================================================
  globalThis.__vigiliaEmissoesElegibilidade = function (inv) {
    var MAX_TENTATIVAS = globalThis.__VIGILIA_MAX_TENTATIVAS
    var JANELA_HORAS = globalThis.__VIGILIA_JANELA_HORAS
    var USUARIO_VIGILIA = globalThis.__VIGILIA_USUARIO

    // Erros que exigem ação humana — a Vigília NÃO insiste.
    function classificarErroCorreivel(msgErro) {
      var msg = String(msgErro || '')
      var NAO_CORRIVEIS =
        /destinatari|cpf|cnpj|raz[ãa]o social|endere[çc]o|cep|inscri[çc][ãa]o|email|e-mail|natureza|IE da|código de munic/i
      var CORRIVEIS =
        /E0160|codigo_opcao_simples_nacional|opSimpNac|totTrib|IBSTot|55:0|7220|indicador_total_tributacao|percentual_total_tributos|timeout|processando_autorizacao|n[ãa]o foi poss[íi]vel conectar|Falha de rede|ECONN/i
      if (NAO_CORRIVEIS.test(msg)) return { correivel: false, motivo: 'Exige ação humana' }
      if (CORRIVEIS.test(msg)) return { correivel: true }
      // Erro desconhecido: trata como corrigível por até MAX_TENTATIVAS (backoff),
      // mas só quando a falha não é de rejeição fiscal explícita.
      var REJEICAO = /recusad|rejeitad|denegad|cancelad/i
      if (REJEICAO.test(msg)) return { correivel: false, motivo: 'Rejeição fiscal' }
      return { correivel: true }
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

    function contarTentativasVigilia(hist) {
      var n = 0
      for (var i = 0; i < hist.length; i++) {
        if (String(hist[i] && hist[i].usuario) === USUARIO_VIGILIA) n++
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

    function refDaFatura(rec) {
      var raw = String(rec.getString('numero_provedor') || '')
      var parts = raw.split(';')
      for (var i = 0; i < parts.length; i++) {
        var p = parts[i].trim()
        if (p) return p
      }
      return ''
    }

    function timestampAtualizacao(rec) {
      // Fallbacks em cascata: DateTime nativo → campo textual normalizado.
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

    if (!inv) return { elegivel: false, motivo: 'Fatura não encontrada' }
    if (estaAutorizada(inv)) return { elegivel: false, motivo: 'Já autorizada/cancelada' }
    var ref = refDaFatura(inv)
    if (!ref) {
      return { elegivel: false, motivo: 'Sem referência Focus — emissão nunca pedida pelo usuário' }
    }
    var hist = parseHistorico(inv)
    var tentativas = contarTentativasVigilia(hist)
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
    if (ts <= 0) {
      return { elegivel: false, motivo: 'Sem data de atualização legível' }
    }
    if (ts < lim) {
      return { elegivel: false, motivo: 'Fora da janela de ' + JANELA_HORAS + 'h' }
    }
    return { elegivel: true, motivo: 'ok', ref: ref, tentativas: tentativas }
  }

  // ===========================================================================
  // Processa UMA fatura (mesmo processamento do cron e da rota de operação).
  // ===========================================================================
  globalThis.__vigiliaEmissoesProcessar = function (invoiceId) {
    var MAX_TENTATIVAS = globalThis.__VIGILIA_MAX_TENTATIVAS
    var USUARIO_VIGILIA = globalThis.__VIGILIA_USUARIO
    var elegibilidade = globalThis.__vigiliaEmissoesElegibilidade

    function buscarFatura(id) {
      try {
        return $app.findFirstRecordByData('invoices', 'id', String(id).trim())
      } catch (_) {
        return null
      }
    }

    function registrarNoHistorico(inv, motivo) {
      try {
        var hist = []
        try {
          var raw = inv.getString('historico_status')
          if (raw) hist = JSON.parse(raw)
        } catch (_) {}
        if (!Array.isArray(hist)) hist = []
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
        console.error(
          '[VIGILIA] Falha ao registrar histórico de ' + inv.id + ': ' + String(errHist),
        )
      }
    }

    // Chamada ao caminho OFICIAL de emissão (mesma rota do botão do usuário).
    // O token de superusuário satisfaz o guard de auth da rota; todo o fluxo
    // validado do route_provider_emit (refs estáveis, sanitizador canônico do
    // E0160, guards) é reutilizado — nada duplicado.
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
    var cls2 = globalThis.__vigiliaEmissoesElegibilidade ? null : null // (classificação refeita abaixo com helper local)
    // Reusa a classificação através da própria elegibilidade: reaplica classificarErro
    // diretamente aqui (aninhado, quirk JSVM):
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

  // ===========================================================================
  // Diagnóstico: conta elegíveis sem processar nada.
  // ===========================================================================
  globalThis.__vigiliaEmissoesInfo = function () {
    var elegibilidade = globalThis.__vigiliaEmissoesElegibilidade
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
    var refDa = function (rec) {
      var raw = String(rec.getString('numero_provedor') || '')
      var parts = raw.split(';')
      for (var i = 0; i < parts.length; i++) {
        var p = parts[i].trim()
        if (p) return p
      }
      return ''
    }
    var elegiveis = []
    var naoElegiveis = []
    for (var i = 0; i < emErro.length; i++) {
      var elig = elegibilidade(emErro[i])
      var linha = {
        id: emErro[i].id,
        numero: emErro[i].getString('numero') || emErro[i].id,
        ref: refDa(emErro[i]),
        motivo: elig.motivo,
      }
      if (elig.elegivel) elegiveis.push(linha)
      else naoElegiveis.push(linha)
    }
    return {
      ok: true,
      max_tentativas: globalThis.__VIGILIA_MAX_TENTATIVAS,
      janela_horas: globalThis.__VIGILIA_JANELA_HORAS,
      cron: 'vigilia_emissoes (*/15 * * * *)',
      envio_automatico_desativado: true,
      em_erro_total: emErro.length,
      elegiveis: elegiveis,
      nao_elegiveis: naoElegiveis,
    }
  }

  // ===========================================================================
  // CRON — callback mínimo (quirk JSVM: só globais). Cada fatura isolada em
  // try/catch para uma falha pontual não interromper a varredura.
  // ===========================================================================
  cronAdd('vigilia_emissoes', '*/15 * * * *', () => {
    var inicio = new Date()
    console.log('[VIGILIA] Varredura de emissões em erro iniciada (' + inicio.toISOString() + ').')
    var processadas = 0
    var reemitidasOk = 0
    var desistidas = 0
    var aguardando = 0
    try {
      var emErro = $app.findRecordsByFilter(
        'invoices',
        'status_servico = "Erro" || status_produto = "Erro" || status = "Erro"',
        '-updated',
        15,
        0,
      )
      for (var i = 0; i < emErro.length; i++) {
        try {
          var res = globalThis.__vigiliaEmissoesProcessar(emErro[i].id)
          if (!res || res.processado !== true) continue
          processadas++
          if (res.resultado === 'autorizada') reemitidasOk++
          else if (res.resultado === 'desistido') desistidas++
          else aguardando++
        } catch (errUma) {
          console.error(
            '[VIGILIA] Erro ao processar fatura ' + emErro[i].id + ': ' + String(errUma),
          )
        }
      }
      console.log(
        '[VIGILIA] Fim da varredura em ' +
          new Date().toISOString() +
          ': analisadas=' +
          emErro.length +
          ' processadas=' +
          processadas +
          ' ok=' +
          reemitidasOk +
          ' desistidas=' +
          desistidas +
          ' aguardando=' +
          aguardando,
      )
    } catch (errVigilia) {
      console.error('[VIGILIA] Erro na varredura: ' + String(errVigilia))
    }
  })
})()
