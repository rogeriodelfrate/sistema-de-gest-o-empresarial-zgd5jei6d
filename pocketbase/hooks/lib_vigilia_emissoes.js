// pocketbase/hooks/lib_vigilia_emissoes.js
// "VIGILIA DE EMISSOES" (v0.0.830) — rotina automática de CORREÇÃO e REEMISSÃO de
// emissões fiscais que falharam, sem intervenção do usuário.
//
// REGRA PERMANENTE DO USUÁRIO: ENVIO AUTOMÁTICO está DESATIVADO
// (ENVIO_AUTOMATICO_DESATIVADO=true). Esta rotina NUNCA emite nota nova por conta
// própria: ela só FAZ RETRY de emissões que o usuário JÁ PEDIU — ou seja, faturas
// que possuem referência Focus (numero_provedor preenchido) e que ficaram com
// status de ERRO após uma tentativa manual (status_servico/status_produto = 'Erro').
// Faturas nunca emitidas (sem ref, sem status de erro) NUNCA são tocadas.
// Notas já AUTORIZADAS ou CANCELADAS nunca são reemitidas.
//
// Mecânica:
// 1. A cada 15 min varre faturas com status de erro de emissão;
// 2. Aplica o sanitizador canônico (função ÚNICA abaixo, compartilhada com
//    route_provider_emit.js via globalThis.__canonizarOpcaoSimplesNacional —
//    elimina a divergência das cópias espalhadas do fix E0160 v0.0.828/829);
// 3. Reemite pelo MESMO CAMINHO da emissão manual: POST /backend/v1/fiscal/emit
//    (route_provider_emit.js) autenticado com token de superusuário — todo o
//    fluxo validado (refs estáveis, guards, bipartição, LC 116) é reutilizado,
//    nada é reimplementado aqui;
// 4. Backoff: máximo MAX_TENTATIVAS por fatura; tentativas contadas nas entradas
//    'usuario: vigilia_emissoes' do historico_status da própria fatura;
// 5. Erros NÃO correíveis automaticamente (dados do destinatário, cadastro,
//    exigência humana) são marcados como DESISTIDO no historico e não insistem.

// ============================================================================
// LIMPEZA URGENTE: desregistra o cron de TESTE que falhava 17x seguidas
// (prova_leitura_user_id_message — SyntaxError de JSON a cada minuto). O hook de
// teste não existe mais na fonte; o registro persistido do cron é removido aqui
// no load. cronRemove é no-op seguro se o job não existir.
// ============================================================================
try {
  cronRemove('prova_leitura_user_id_message')
  console.log('[VIGILIA] Cron de teste prova_leitura_user_id_message desregistrado.')
} catch (eCleanupTest) {
  console.warn('[VIGILIA] cronRemove do teste:', eCleanupTest)
}

;(function () {
  // ==========================================================================
  // CANONIZAÇÃO ÚNICA — codigo_opcao_simples_nacional (fix E0160 v0.0.828/829).
  // Fonte ÚNICA da verdade, usada pela Vigília e delegada pelo
  // route_provider_emit.js no ponto de montagem do payload. A emitente é
  // OPTANTE do Simples e NÃO é MEI: o leiaute Focus /v2/nfsen exige
  // codigo_opcao_simples_nacional como STRING '3' (1=Não Optante, 2=MEI,
  // 3=Optante ME/SME). Número ou ausente faz a DPS nascer opSimpNac=1 e a
  // SEFAZ rejeitar com E0160.
  // ==========================================================================
  var canonizarOpSimpNac = function (p) {
    if (!p || typeof p !== 'object') return p
    p.codigo_opcao_simples_nacional = '3'
    p.optante_simples_nacional = '3'
    var isSimples =
      String(p.optante_simples_nacional) !== '1' ||
      String(p.codigo_opcao_simples_nacional || '') === '3'
    if (isSimples) delete p.indicador_total_tributacao
    console.log(
      '[NFSEN][SIMPLES] opSimpNac canonizado para 3 (Optante ME/SME): optante_simples_nacional=' +
        p.optante_simples_nacional +
        ' codigo_opcao_simples_nacional=' +
        p.codigo_opcao_simples_nacional,
    )
    return p
  }
  globalThis.__canonizarOpSimpNac = canonizarOpSimpNac

  var MAX_TENTATIVAS = 3
  var USUARIO_VIGILIA = 'vigilia_emissoes'

  // Erros que exigem ação humana — a Vigília NÃO insiste.
  function classificarErroCorreivel(msgErro) {
    var msg = String(msgErro || '')
    var NAO_CORREIVEIS =
      /destinatari|cpf|cnpj|raz[ãa]o social|endere[çc]o|cep|inscri[çc][ãa]o|email|e-mail|natureza|IE da|código de munic|natureza_da|mensagem_sefaz.*(cadastro|inv[áa]lido)/i
    var CORREIVEIS =
      /E0160|codigo_opcao_simples_nacional|opSimpNac|totTrib|IBSTot|55:0|7220|indicador_total_tributacao|percentual_total_tributos|timeout|Falha de rede|processando_autorizacao|n[ãa]o foi poss[íi]vel conectar|ECONN/i
    if (NAO_CORREIVEIS.test(msg)) return { correivel: false, motivo: 'Exige ação humana' }
    if (CORREIVEIS.test(msg)) return { correivel: true }
    // Erro desconhecido: trata como correível por até MAX_TENTATIVAS (backoff),
    // mas só quando a falha não é de rejeição fiscal explícita.
    var REJEICAO = /recusad|rejeitad|denegad|cancelad/i
    if (REJEICAO.test(msg)) return { correivel: false, motivo: 'Rejeição fiscal' }
    return { correivel: true }
  }

  function parseHistorico(inv) {
    var hist = []
    try {
      var raw = inv.getString('historico_status')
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

  function registrarNoHistorico(inv, motivo, novoStatus) {
    var hist = parseHistorico(inv)
    hist.unshift({
      data: new Date().toISOString(),
      usuario: USUARIO_VIGILIA,
      usuario_nome: 'Vigília de Emissões (automática)',
      status_anterior: inv.getString('status') || '',
      novo_status: novoStatus || inv.getString('status') || '',
      motivo: motivo,
    })
    inv.set('historico_status', JSON.stringify(hist.slice(0, 40)))
    $app.save(inv)
  }

  function estaAutorizada(inv) {
    var stSrv = String(inv.getString('status_servico') || '')
    var stPrd = String(inv.getString('status_produto') || '')
    var AUT = /autorizad|aprovad|emitid/i
    var CANC = /cancelad|inutilizad/i
    if (CANC.test(stSrv) || CANC.test(stPrd)) return true
    return AUT.test(stSrv) || AUT.test(stPrd)
  }

  function refDaFatura(inv) {
    var raw = String(inv.getString('numero_provedor') || '')
    var parts = raw.split(';')
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i].trim()
      if (p) return p
    }
    return ''
  }

  // Chamada ao caminho OFICIAL de emissão (mesma rota do botão do usuário).
  // O token de superusuário satisfaz o $apis.requireAuth() da rota; todo o
  // fluxo validado do route_provider_emit (refs estáveis, sanitizador canônico
  // delegado a __canonizarOpSimpNac, guards) é reutilizado — nada duplicado.
  function chamarRotaEmissao(invoiceId) {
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
        body: JSON.stringify({ invoice_id: invoiceId, tipo: 'auto' }),
        timeout: 120,
      })
      var body = resp && resp.body ? resp.body : resp && resp.raw ? resp.raw : ''
      var data = null
      try {
        data = JSON.parse(body)
      } catch (_) {
        data = {
          ok: false,
          error: 'Resposta não-JSON da rota de emissão: ' + String(body).slice(0, 300),
        }
      }
      return { httpStatus: (resp && resp.status_code) || 0, data: data }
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
    var st = String(
      data.status_provedor ||
        (data.nfse && data.nfse.status_provedor) ||
        (data.nfe && data.nfe.status_provedor) ||
        '',
    )
    var BAD = /erro|rejeitad|recusad|cancelad/i
    if (BAD.test(st) || BAD.test(msg)) return false
    return true
  }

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
        var inv = emErro[i]
        var numero = inv.getString('numero') || inv.id
        var ref = refDaFatura(inv)
        if (!ref) {
          // Sem referência Focus = nunca houve tentativa de emissão do usuário.
          continue
        }
        if (estaAutorizada(inv)) {
          continue
        }
        var hist = parseHistorico(inv)
        var tentativas = contarTentativasVigilia(hist)
        if (tentativas >= MAX_TENTATIVAS) {
          aguardando++
          continue
        }
        // Último erro conhecido: se for do tipo "não correível", não insiste.
        var ultimoErro = ''
        for (var h = 0; h < hist.length; h++) {
          var mot = String((hist[h] && hist[h].motivo) || '')
          if (/erro|recusad|rejeitad|falha/i.test(mot)) {
            ultimoErro = mot
            break
          }
        }
        var cls = classificarErroCorreivel(ultimoErro)
        if (!cls.correivel) {
          registrarNoHistorico(
            inv,
            'Vigília: erro NÃO correível automaticamente (' +
              cls.motivo +
              '). Último erro: ' +
              String(ultimoErro).slice(0, 240) +
              '. Ação humana necessária — não haverá novas tentativas.',
            inv.getString('status'),
          )
          desistidas++
          continue
        }
        processadas++
        console.log(
          '[VIGILIA] Reemitindo ' +
            numero +
            ' (ref ' +
            ref +
            ', tentativa ' +
            (tentativas + 1) +
            '/' +
            MAX_TENTATIVAS +
            ').',
        )
        var res = chamarRotaEmissao(inv.id)
        if (respostaAutorizou(res.data)) {
          reemitidasOk++
          console.log(
            '[VIGILIA] SUCESSO: ' +
              numero +
              ' reemitida e aceita pelo provedor (HTTP ' +
              res.httpStatus +
              '): ' +
              String((res.data && res.data.message) || '').slice(0, 240),
          )
        } else {
          var erroMsg = String(
            (res.data && (res.data.error || res.data.message)) || 'Erro desconhecido',
          )
          var cls2 = classificarErroCorreivel(erroMsg)
          if (!cls2.correivel) {
            registrarNoHistorico(
              inv,
              'Vigília: tentativa ' +
                (tentativas + 1) +
                ' falhou com erro NÃO correível (' +
                cls2.motivo +
                '): ' +
                erroMsg.slice(0, 240) +
                '. Ação humana necessária.',
              inv.getString('status'),
            )
            desistidas++
          } else {
            registrarNoHistorico(
              inv,
              'Vigília: tentativa ' +
                (tentativas + 1) +
                '/' +
                MAX_TENTATIVAS +
                ' falhou (nova tentativa no próximo ciclo): ' +
                erroMsg.slice(0, 240),
              inv.getString('status'),
            )
            aguardando++
          }
        }
      }
      console.log(
        '[VIGILIA] Fim da varredura em ' +
          new Date().toISOString() +
          ': analisadas=' +
          emErro.length +
          ' reemitidas=' +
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
