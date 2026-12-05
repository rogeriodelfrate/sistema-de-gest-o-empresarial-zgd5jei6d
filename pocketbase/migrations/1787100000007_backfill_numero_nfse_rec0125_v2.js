// 1787100000007: Backfill do REC-0125 (dezembro/2026, CON-016, R$ 372,90) —
// correção pela 1787100000006, que foi APLICADA SEM EFEITO (o código de consulta
// tinha referência a authHeader inexistente; a fatura continua com numero_nfse
// vazio). Mesma mecânica dos backfills de novembro (1787100000003/05):
// NFS-e AUTORIZADA no provedor (Focus NFe, ref REC0125_SRV_mx8xbvq0, RPS 1691),
// status='Emitida', provedor='focus_nfe' — numero_nfse VAZIO e status_servico
// VAZIO (status_servico vazio é o próprio defeito: a seleção é EXPLÍCITA por
// numero/numero_rps, NUNCA por status_servico).
//
// Estratégia: CONSULTA APENAS — GET no Focus pelo numero_provedor (nunca
// transmite/emite), extração do campo numero/numero_nfse da resposta, gravação em
// invoices.numero_nfse com a guarda idempotente canônica (grava só quando vazio;
// provedor sem número → loga erro e NUNCA inventa) e reprocessamento do lançamento
// contábil correspondente (accounting_invoices, origem_lancamento='sistema',
// tipo='servico', invoice_id): grava SOMENTE numero_nota — valores e status ficam
// intactos. Precedência contábil canônica: número oficial → REC → DPS.
//
// Varredura preventiva (regra do usuário: fechar dezembro inteiro, sem
// generalizar para outros meses): ALVOS é lista EXPLÍCITA — rodada atual: só o
// REC-0125 (db_query provou que não há OUTRO caso de serviço com indício de
// autorização e numero_nfse vazio). Novos casos do padrão entram aqui,
// explicitamente — nunca um filtro por status_servico.
//
// Idempotência: em 2ª passada numero_nfse já está preenchido (condição de gravação
// deixa de existir) e numero_nota já é o oficial (re-check antes de salvar);
// em base vazia é no-op.
migrate(
  (app) => {
    // ---- alvos EXPLÍCITOS: numero (e numero_rps de referência) ----
    const ALVOS = [{ numero: 'REC-0125', rps: 1691 }]

    // ---- credenciais Focus: fiscal_settings (padrão v0.0.875) — NUNCA env vars ----
    let fs = null
    try {
      fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (_) {}

    if (!fs || !fs.getBool('conectado')) {
      console.warn('[NUM_OFICIAL] Backfill REC-0125 abortado: fiscal_settings não conectado.')
      return
    }

    const isProducao = String(fs.getString('ambiente')).toLowerCase() === 'producao'
    const token = isProducao
      ? (fs.getString('token_producao_focus') || fs.getString('client_id_focus') || '').trim()
      : (fs.getString('token_homologacao_focus') || '').trim()
    if (token === '') {
      console.warn(
        '[NUM_OFICIAL] Backfill REC-0125 abortado: token Focus vazio para o ambiente corrente.',
      )
      return
    }
    const baseUrl = isProducao
      ? 'https://api.focusnfe.com.br'
      : 'https://homologacao.focusnfe.com.br'

    // Basic auth inline (mesmo padrão de route_nfe_consultar.js / 1787100000005:
    // btoa quando existe, senão base64 manual — JSVM nem sempre tem btoa).
    const encodeBase64 = function (str) {
      if (typeof btoa === 'function') return btoa(str)
      const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
      let out = ''
      for (let i = 0; i < str.length; i += 3) {
        const b1 = str.charCodeAt(i)
        const b2 = str.charCodeAt(i + 1)
        const b3 = str.charCodeAt(i + 2)
        out += chars.charAt(b1 >> 2)
        out += chars.charAt(((b1 & 3) << 4) | (isNaN(b2) ? 0 : b2 >> 4))
        out += isNaN(b2) ? '=' : chars.charAt(((b2 & 15) << 2) | (isNaN(b3) ? 0 : b3 >> 6))
        out += isNaN(b3) ? '=' : chars.charAt(b3 & 63)
      }
      return out
    }
    const authHeader = 'Basic ' + encodeBase64(token + ':')

    // ---- extração do número oficial na resposta Focus (mesma das rodadas 03/05) ----
    const extrairNumeroOficial = function (respData) {
      if (!respData || typeof respData !== 'object') return ''
      if (respData.numero !== undefined && respData.numero !== null && respData.numero !== '') {
        return String(respData.numero)
      }
      if (respData.nfse && respData.nfse.numero) return String(respData.nfse.numero)
      if (respData.numero_nfse) return String(respData.numero_nfse)
      return ''
    }

    // Somente GET (nunca transmite). 2 tentativas por endpoint (falha transitória
    // de rede não deve perder a fatura).
    const consultarNumeroOficial = function (ref) {
      const endpoints = [
        '/v2/nfsen/' + encodeURIComponent(ref),
        '/v2/nfse/' + encodeURIComponent(ref),
      ]
      for (let t = 0; t < endpoints.length; t++) {
        for (let tent = 0; tent < 2; tent++) {
          try {
            const res = $http.send({
              url: baseUrl + endpoints[t],
              method: 'GET',
              headers: {
                Authorization: authHeader,
                Accept: 'application/json',
                'User-Agent': 'RD-Gestao-ERP/1.0 (backfill numero_nfse REC-0125)',
              },
              timeout: 30,
            })
            if (res.statusCode === 404) break // ref não existe neste endpoint
            let respData = null
            try {
              respData = JSON.parse(res.raw)
            } catch (_) {
              respData = res.json || null
            }
            if (res.statusCode === 200) {
              const numero = extrairNumeroOficial(respData)
              if (numero) return numero
              console.warn(
                '[NUM_OFICIAL] Ref ' +
                  ref +
                  ': HTTP 200 sem numero extraível (' +
                  JSON.stringify(respData || {}).slice(0, 300) +
                  ').',
              )
              break // autorizada sem número na resposta: não adianta insistir
            } else if (tent === 1) {
              console.warn(
                '[NUM_OFICIAL] Ref ' +
                  ref +
                  ': HTTP ' +
                  res.statusCode +
                  ' em ' +
                  endpoints[t] +
                  '.',
              )
            }
          } catch (e) {
            console.warn('[NUM_OFICIAL] Falha de rede consultando ref ' + ref + ': ' + e)
          }
        }
      }
      return ''
    }

    // ---- reprocessa lançamentos contábeis (origem sistema, tipo servico) ----
    const reprocessaLancamentos = function (inv, numeroOficial) {
      let lancs = []
      try {
        lancs = app.findRecordsByFilter(
          'accounting_invoices',
          'invoice_id = "' + inv.id + '" && origem_lancamento = "sistema" && tipo = "servico"',
          '-created',
          10,
          0,
        )
      } catch (e) {
        console.warn('[NUM_OFICIAL] Erro buscando lançamento da fatura ' + inv.id + ': ' + e)
        return 0
      }
      let tocados = 0
      for (let j = 0; j < lancs.length; j++) {
        const lanc = lancs[j]
        const numeroNotaAtual = (lanc.getString('numero_nota') || '').trim()
        if (numeroNotaAtual === numeroOficial) continue // já correto — idempotente
        console.log(
          '[NUM_OFICIAL] Lançamento ' +
            lanc.id +
            ' (competencia ' +
            (lanc.getString('competencia') || '?') +
            ') reprocessado: numero_nota ' +
            (numeroNotaAtual || '(vazio)') +
            ' → ' +
            numeroOficial +
            '.',
        )
        lanc.set('numero_nota', numeroOficial)
        app.save(lanc)
        tocados++
      }
      return tocados
    }

    // ---- execução: CADA alvo EXPLICITAMENTE, uma passada só ----
    let corrigidas = 0
    let lancamentosCorrigidos = 0
    let semNumeroNoProvedor = 0
    let jaOk = 0
    let naoEncontradas = 0

    for (let a = 0; a < ALVOS.length; a++) {
      const numeroAlvo = ALVOS[a].numero
      const rpsAlvo = ALVOS[a].rps
      console.log('[NUM_OFICIAL] Processando fatura ' + numeroAlvo + ' (RPS ' + rpsAlvo + ')...')

      // seleção EXPLÍCITA por numero OU numero_rps — nunca por status_servico
      let encontradas = []
      try {
        encontradas = app.findRecordsByFilter(
          'invoices',
          '(numero = "' + numeroAlvo + '" || numero_rps = ' + rpsAlvo + ') && tipo = "servico"',
          '-created',
          10,
          0,
        )
      } catch (e) {
        console.warn('[NUM_OFICIAL] Erro buscando fatura ' + numeroAlvo + ': ' + e)
        naoEncontradas++
        continue
      }
      if (!encontradas.length) {
        console.warn(
          '[NUM_OFICIAL] Fatura ' + numeroAlvo + ' (RPS ' + rpsAlvo + ') não encontrada.',
        )
        naoEncontradas++
        continue
      }

      for (let i = 0; i < encontradas.length; i++) {
        const inv = encontradas[i]
        const rotulo = inv.getString('numero') || inv.id
        const atual = (inv.getString('numero_nfse') || '').trim()

        if (atual !== '') {
          jaOk++
          console.log(
            '[NUM_OFICIAL] Fatura ' +
              rotulo +
              ' já tem numero_nfse=' +
              atual +
              ' — nada a gravar (idempotência).',
          )
          continue
        }

        // refs: numero_provedor pode ter VÁRIAS separadas por ';' (bipartida mãe);
        // a NFS-e de serviço é a ref _SRV — sem nenhuma, usa as demais em ordem.
        const refsBruto = String(inv.getString('numero_provedor') || '').split(';')
        const refs = []
        for (let r = 0; r < refsBruto.length; r++) {
          const s = refsBruto[r].trim()
          if (s) refs.push(s)
        }
        if (refs.length === 0) {
          console.warn(
            '[NUM_OFICIAL] Fatura ' + rotulo + ' sem numero_provedor — mantida sem numero_nfse.',
          )
          semNumeroNoProvedor++
          continue
        }
        const refsSrv = []
        for (let r2 = 0; r2 < refs.length; r2++) {
          if (refs[r2].indexOf('_SRV') >= 0) refsSrv.push(refs[r2])
        }
        const refsOrdem = refsSrv.length > 0 ? refsSrv : refs

        // ANTES: estado da fatura antes da gravação
        console.log(
          '[NUM_OFICIAL] ANTES fatura ' +
            rotulo +
            ' (id ' +
            inv.id +
            ', ref ' +
            refsOrdem.join(';') +
            '): numero_nfse vazio, status=' +
            inv.getString('status') +
            ', status_servico=' +
            (inv.getString('status_servico') || '(vazio)') +
            '.',
        )

        const numeroOficial = consultarNumeroOficial(refsOrdem[0])
        if (numeroOficial === '') {
          semNumeroNoProvedor++
          console.error(
            '[NUM_OFICIAL] FALHA fatura ' +
              rotulo +
              ': provedor não retornou número (refs ' +
              refsOrdem.join(';') +
              ') — mantida sem numero_nfse, NUNCA inventado.',
          )
          continue
        }

        // guarda idempotente: grava SÓ quando vazio (re-checado antes de gravar)
        inv.set('numero_nfse', numeroOficial)
        app.save(inv)
        corrigidas++
        console.log(
          '[NUM_OFICIAL] DEPOIS fatura ' +
            rotulo +
            ': numero_nfse=' +
            numeroOficial +
            ' gravado (ref ' +
            refsOrdem[0] +
            ').',
        )

        lancamentosCorrigidos += reprocessaLancamentos(inv, numeroOficial)
      }
    }

    console.log(
      '[NUM_OFICIAL] Backfill REC-0125 concluído: corrigidas=' +
        corrigidas +
        ', já preenchidas=' +
        jaOk +
        ', lançamentos reprocessados=' +
        lancamentosCorrigidos +
        ', sem número no provedor=' +
        semNumeroNoProvedor +
        ', não encontradas=' +
        naoEncontradas +
        '.',
    )
  },
  () => {},
)
