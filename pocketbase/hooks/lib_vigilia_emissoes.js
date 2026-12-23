// pocketbase/hooks/lib_vigilia_emissoes.js
// "VIGILIA DE EMISSOES" (v0.0.833) — rotina automática de CORREÇÃO e REEMISSÃO de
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
// QUIRK JSVM (v0.0.833 — 830/831 falhavam com "ReferenceError: refDaFatura is not
// defined"; 832 falhou com "TypeError: Object has no member
// '__vigiliaEmissoesProcessar'" no ciclo 15:30): o callback do cron roda em pool de
// VM separado e NÃO enxerga nem o escopo da IIFE nem globais definidas em outros
// arquivos de hooks (load()/require() não existem/inválidos no Goja — provado em
// produção v0.0.582/583). REGRA DESTA VERSÃO: TODO o processamento da varredura vive
// DENTRO do corpo do callback do cronAdd (helpers aninhados, zero referência a
// escopo externo) — mesmo padrão validado de cron_invoices.js. As globais
// __vigiliaEmissoes* continuam exportadas APENAS para a rota de operação
// (route_vigilia_emissoes.js), que carrega junto no pool de hooks.

;(function () {
  var MAX_TENTATIVAS = 3
  var USUARIO_VIGILIA = 'vigilia_emissoes'
  var JANELA_HORAS = 72

  // ===========================================================================
  // FÁBRICA: devolve as funções de processamento já fechadas no escopo LOCAL
  // (constantes acima). Chamada por: callbacks das globais (rota de operação).
  // Todo helper vive aninhado — quirk JSVM.
  // ===========================================================================
  function fabricaVigilia() {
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
        console.error(
          '[VIGILIA] Falha ao registrar histórico de ' + inv.id + ': ' + String(errHist),
        )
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

    // Elegibilidade de UMA fatura.
    // Retorna { elegivel, motivo, ref?, tentativas? }.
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
      if (ts <= 0) return { elegivel: false, motivo: 'Sem data de atualização legível' }
      if (ts < lim) return { elegivel: false, motivo: 'Fora da janela de ' + JANELA_HORAS + 'h' }
      return { elegivel: true, motivo: 'ok', ref: ref, tentativas: tentativas }
    }

    // Processa UMA fatura (mesmo processamento do cron e da rota de operação).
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
      var erroMsg = String(
        (res.data && (res.data.error || res.data.message)) || 'Erro desconhecido',
      )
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

    return { elegibilidade: elegibilidade, processar: processar, info: info }
  }

  // ===========================================================================
  // GLOBAIS para a rota de operação (route_vigilia_emissoes.js) — cada chamada
  // instancia a fábrica no escopo da própria chamada (quirk JSVM).
  // ===========================================================================
  globalThis.__vigiliaEmissoesInfo = function () {
    return fabricaVigilia().info()
  }
  globalThis.__vigiliaEmissoesProcessar = function (invoiceId) {
    return fabricaVigilia().processar(invoiceId)
  }

  // ===========================================================================
  // CRON — TODO o processamento vive DENTRO do callback (quirk JSVM, mesmo
  // padrão de cron_invoices.js). Helpers definidos UMA vez, fora do loop.
  // Cada fatura isolada em try/catch.
  // ===========================================================================
  cronAdd('vigilia_emissoes', '*/15 * * * *', () => {
    // Constantes DENTRO do callback (quirk JSVM: o callback do cron não enxerga o
    // escopo externo — era a causa do ReferenceError de v0.0.833).
    var MAX_TENTATIVAS_C = 3
    var USUARIO_VIGILIA_C = 'vigilia_emissoes'
    var JANELA_HORAS_C = 72
    var inicio = new Date()
    console.log('[VIGILIA] Varredura de emissões em erro iniciada (' + inicio.toISOString() + ').')
    var processadas = 0
    var reemitidasOk = 0
    var desistidas = 0
    var aguardando = 0
    var pendentesConsultadas = 0

    // ------- helpers aninhados (escopo do callback do cron) -------
    function refDaFaturaC(rec) {
      var raw = String(rec.getString('numero_provedor') || '')
      var parts = raw.split(';')
      for (var j = 0; j < parts.length; j++) {
        var p = parts[j].trim()
        if (p) return p
      }
      return ''
    }
    function parseHistoricoC(rec) {
      var hist = []
      try {
        var raw = rec.getString('historico_status')
        if (raw) hist = JSON.parse(raw)
      } catch (_) {}
      if (!Array.isArray(hist)) hist = []
      return hist
    }
    function contarTentativasC(hist) {
      var n = 0
      for (var k = 0; k < hist.length; k++) {
        if (String(hist[k] && hist[k].usuario) === USUARIO_VIGILIA_C) n++
      }
      return n
    }
    function estaAutorizadaC(rec) {
      var stSrv = String(rec.getString('status_servico') || '')
      var stPrd = String(rec.getString('status_produto') || '')
      var AUT = /autorizad|aprovad|emitid/i
      var CANC = /cancelad|inutilizad/i
      if (CANC.test(stSrv) || CANC.test(stPrd)) return true
      return AUT.test(stSrv) || AUT.test(stPrd)
    }
    function classificarErroCorreivelC(msgErro) {
      var msg = String(msgErro || '')
      var NAO_CORRIVEIS_C =
        /destinatari|cpf|cnpj|raz[ãa]o social|endere[çc]o|cep|inscri[çc][ãa]o|email|e-mail|natureza|IE da|código de munic/i
      var CORRIVEIS_C =
        /E0160|codigo_opcao_simples_nacional|opSimpNac|totTrib|IBSTot|55:0|7220|indicador_total_tributacao|percentual_total_tributos|timeout|processando_autorizacao|n[ãa]o foi poss[íi]vel conectar|Falha de rede|ECONN/i
      if (NAO_CORRIVEIS_C.test(msg)) return { correivel: false, motivo: 'Exige ação humana' }
      if (CORRIVEIS_C.test(msg)) return { correivel: true }
      var REJEICAO_C = /recusad|rejeitad|denegad|cancelad/i
      if (REJEICAO_C.test(msg)) return { correivel: false, motivo: 'Rejeição fiscal' }
      return { correivel: true }
    }
    function timestampAtualizacaoC(rec) {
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
    function chamarRotaEmissaoC(faturaIdLocal) {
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
          body: JSON.stringify({ invoice_id: faturaIdLocal, target_tipo: 'auto' }),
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
    function respostaAutorizouC(data) {
      if (!data) return false
      if (data.ok !== true) return false
      var msg = String(data.message || '')
      var st = String(data.status_provedor || '')
      var BAD = /erro|rejeitad|recusad|cancelad/i
      if (BAD.test(st) || BAD.test(msg)) return false
      return true
    }
    function registrarNoHistoricoC(inv, motivo) {
      try {
        var hist = parseHistoricoC(inv)
        hist.unshift({
          data: new Date().toISOString(),
          usuario: USUARIO_VIGILIA_C,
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
    // ------- fim helpers aninhados -------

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
          var rec = emErro[i]
          var faturaId = String(rec.id)
          if (estaAutorizadaC(rec)) continue
          var ref = refDaFaturaC(rec)
          if (!ref) continue
          var hist = parseHistoricoC(rec)
          var tentativas = contarTentativasC(hist)
          if (tentativas >= MAX_TENTATIVAS_C) continue
          var ultimaFalhaMsg = ''
          for (var h = 0; h < hist.length; h++) {
            var mot = String((hist[h] && hist[h].motivo) || '')
            if (/erro|recusad|rejeitad|falha|rejeição/i.test(mot)) {
              ultimaFalhaMsg = mot
              break
            }
          }
          var cls = classificarErroCorreivelC(ultimaFalhaMsg)
          if (!cls.correivel) continue
          var ts = timestampAtualizacaoC(rec)
          var lim = new Date().getTime() - JANELA_HORAS_C * 3600 * 1000
          if (ts <= 0) continue
          if (ts < lim) continue
          var numero = rec.getString('numero') || rec.id
          var tentativa = tentativas + 1
          console.log(
            '[VIGILIA] Reemitindo ' +
              numero +
              ' (ref ' +
              ref +
              ', tentativa ' +
              tentativa +
              '/' +
              MAX_TENTATIVAS_C +
              ').',
          )
          var res = chamarRotaEmissaoC(faturaId)
          if (respostaAutorizouC(res.data)) {
            console.log(
              '[VIGILIA] SUCESSO: ' +
                numero +
                ' reemitida e aceita pelo provedor (HTTP ' +
                res.httpStatus +
                '): ' +
                String((res.data && res.data.message) || '').slice(0, 240),
            )
            processadas++
            reemitidasOk++
            continue
          }
          var erroMsg = String(
            (res.data && (res.data.error || res.data.message)) || 'Erro desconhecido',
          )
          var NAO_CORRIVEIS_C2 =
            /destinatari|cpf|cnpj|raz[ãa]o social|endere[çc]o|cep|inscri[çc][ãa]o|email|e-mail|natureza|IE da|código de munic/i
          var REJEICAO_C2 = /recusad|rejeitad|denegad|cancelad/i
          var correivel = !(NAO_CORRIVEIS_C2.test(erroMsg) || REJEICAO_C2.test(erroMsg))
          if (!correivel) {
            registrarNoHistoricoC(
              rec,
              'Vigília: tentativa ' +
                tentativa +
                ' falhou com erro NÃO corrigível: ' +
                erroMsg.slice(0, 240) +
                '. Ação humana necessária.',
            )
            console.log('[VIGILIA] DESISTIDO: ' + numero + ' — ' + erroMsg.slice(0, 240))
            processadas++
            desistidas++
            continue
          }
          registrarNoHistoricoC(
            rec,
            'Vigília: tentativa ' +
              tentativa +
              '/' +
              MAX_TENTATIVAS_C +
              ' falhou (nova tentativa no próximo ciclo): ' +
              erroMsg.slice(0, 240),
          )
          console.log(
            '[VIGILIA] Falhou: ' +
              numero +
              ' tentativa ' +
              tentativa +
              ' — ' +
              erroMsg.slice(0, 240),
          )
          processadas++
          aguardando++
        } catch (errUma) {
          console.error(
            '[VIGILIA] Erro ao processar fatura ' + emErro[i].id + ': ' + String(errUma),
          )
        }
      }
    } catch (errVigilia) {
      console.error('[VIGILIA] Erro na varredura: ' + String(errVigilia))
    }

    // =======================================================================
    // SEGUNDA VARREDURA — POLLER DE PENDENTES (NFS-e/NF-e assíncronas).
    // Provedor (Focus/Ambiente Nacional) responde "processando_autorizacao":
    // a fatura fica status_servico/status_produto = 'Pendente' (ou texto com
    // "processando") com numero_provedor preenchido. Aqui SÓ CONSULTAMOS o
    // provedor via rota GET /backend/v1/fiscal/nfe/{ref}/consultar
    // (route_nfe_consultar.js), que grava autorização/rejeição, número
    // oficial, chave, mãe/filha e contador fiscal. NADA é reemitido aqui —
    // mesmo sem a rota acima responder, nada muda nesta varredura.
    // Mesmo QUIRK JSVM: tudo aninhado DENTRO do callback do cron.
    // =======================================================================
    function chamarRotaConsultaC(refLocal) {
      var baseC = String($os.getenv('PB_INSTANCE_URL') || '').replace(/\/+$/, '')
      var tokC = String($os.getenv('PB_SUPERUSER_TOKEN') || '').trim()
      if (!baseC || !tokC) {
        return {
          httpStatus: 0,
          data: { ok: false, error: 'Poller: PB_INSTANCE_URL/PB_SUPERUSER_TOKEN ausentes' },
        }
      }
      try {
        var respC = $http.send({
          url: baseC + '/backend/v1/fiscal/nfe/' + encodeURIComponent(refLocal) + '/consultar',
          method: 'GET',
          headers: {
            Authorization: 'Bearer ' + tokC,
            Accept: 'application/json',
          },
          timeout: 120,
        })
        var bodyC = respC && respC.raw ? respC.raw : ''
        var dataC = null
        try {
          dataC = JSON.parse(bodyC)
        } catch (_) {
          // JSON do Go tem ordem de chaves não determinística — não confiar em
          // ordem; só strings primitivas. Resposta não-JSON vira erro textual.
          dataC = {
            ok: false,
            error: 'Resposta não-JSON da rota de consulta: ' + String(bodyC).slice(0, 300),
          }
        }
        return { httpStatus: (respC && respC.statusCode) || 0, data: dataC }
      } catch (errHttpC) {
        return {
          httpStatus: 0,
          data: { ok: false, error: 'Falha HTTP na rota de consulta: ' + String(errHttpC) },
        }
      }
    }

    try {
      var candidatos = $app.findRecordsByFilter(
        'invoices',
        'status_servico ~ "Pendente" || status_servico ~ "processando" || status_produto ~ "Pendente" || status_produto ~ "processando"',
        '-updated',
        15,
        0,
      )
      for (var p = 0; p < candidatos.length; p++) {
        try {
          var recP = candidatos[p]
          var faturaIdP = String(recP.id)
          if (estaAutorizadaC(recP)) continue
          var refP = refDaFaturaC(recP)
          if (!refP) continue
          var numeroP = recP.getString('numero') || recP.id
          console.log(
            '[POLLER Pendentes] Consultando ' +
              numeroP +
              ' (' +
              faturaIdP +
              ') ref ' +
              refP +
              ' — status_servico="' +
              String(recP.getString('status_servico') || '') +
              '" status_produto="' +
              String(recP.getString('status_produto') || '') +
              '"',
          )
          var resC = chamarRotaConsultaC(refP)
          var resumoC = ''
          var dataC2 = resC.data
          if (dataC2) {
            if (dataC2.ok === true) {
              resumoC =
                'ok=true status="' +
                String(dataC2.status_provedor || dataC2.status || '') +
                '" numero="' +
                String(dataC2.numero_nota || dataC2.numero || '') +
                '"'
            } else {
              resumoC =
                'ok=false erro="' +
                String(dataC2.error || dataC2.message || 'desconhecido').slice(0, 240) +
                '"'
            }
          } else {
            resumoC = 'corpo vazio'
          }
          console.log(
            '[POLLER Pendentes] ' + numeroP + ': HTTP ' + resC.httpStatus + ' — ' + resumoC,
          )
          pendentesConsultadas++
        } catch (errUmaP) {
          console.error(
            '[POLLER Pendentes] Erro ao processar fatura ' +
              candidatos[p].id +
              ': ' +
              String(errUmaP),
          )
        }
      }
      // emErro é var do primeiro bloco (hoisted): pode não existir se a primeira
      // busca falhou — daí a guarda, para o resumo nunca morrer.
      var analisadasTotais = typeof emErro !== 'undefined' && emErro ? emErro.length : 0
      console.log(
        '[VIGILIA] Fim da varredura em ' +
          new Date().toISOString() +
          ': analisadas=' +
          analisadasTotais +
          ' processadas=' +
          processadas +
          ' ok=' +
          reemitidasOk +
          ' desistidas=' +
          desistidas +
          ' aguardando=' +
          aguardando +
          ' pendentesConsultadas=' +
          pendentesConsultadas,
      )
    } catch (errPendentes) {
      console.error('[POLLER Pendentes] Erro na varredura: ' + String(errPendentes))
    }
  })
})()
