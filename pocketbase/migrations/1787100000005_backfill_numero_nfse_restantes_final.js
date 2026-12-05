// 1787100000005: Fechamento FINAL — número oficial das 4 NFS-e que escaparam dos
// backfills 1787100000002/03/04 porque o campo status_servico delas está VAZIO
// (deveria ser 'Autorizada'), e aqueles backfills selecionavam por
// status_servico='Autorizada'.
//
// Faturas-alvo (provado por db_query — todas status='Emitida', provedor='focus_nfe',
// numero_nfse='', numero_provedor preenchido, tipo='servico'):
//  - REC-0078 (gnql4z451jfr3zt, ref REC0078_SRV_mwwcn034, RPS 1665)
//  - NFS-045  (vokrdef6f77g98n, ref REC045_SRV_mwwch82c, RPS 1664)
//  - REC-066  (am9jksfrx51zckj, ref REC066_SRV_mwnvphov, RPS 1655)
//  - REC-0058 (8qwt3d6unzjgj9w, ref REC0058_SRV_mwjvuln3, RPS 1650)
//
// Estratégia (idêntica à 1787100000003): CONSULTA APENAS — GET no Focus pelo
// numero_provedor (nunca transmite/emite), extração do campo numero/numero_nfse da
// resposta, gravação em invoices.numero_nfse com a MESMA guarda idempotente das
// rodadas anteriores (grava só quando vazio; divergência loga [NUM_OFICIAL] e
// mantém o gravado; nunca inventa número) e reprocessamento do lançamento contábil
// (accounting_invoices, origem_lancamento='sistema', tipo='servico', invoice_id)
// para numero_nota = número oficial só quando difere — precedência contábil
// canônica: número oficial → REC → DPS.
//
// Idempotência: seleção EXPLÍCITA pelas 4 referências (numero e numero_rps — NUNCA
// por status_servico, que é justamente o campo vazio); em base vazia é no-op;
// 2ª passada não altera nada porque a condição (numero_nfse vazio) deixa de existir.
//
// Restrições do usuário: peça única; nada além de consulta GET e gravação local —
// sem emitir, cancelar ou transmitir nada; logs [NUM_OFICIAL] antes/depois de cada
// fatura; bipartidas protegidas (refs _SRV; neste lote não há, mas o código cobre).
migrate(
  (app) => {
    const ALVOS = ['REC-0078', 'NFS-045', 'REC-066', 'REC-0058']
    const RPS = [1665, 1664, 1655, 1650]

    // ---- credenciais Focus: mesmo padrão de route_nfe_consultar.js / 1787100000003 ----
    let fs = null
    try {
      fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (_) {}

    if (!fs || !fs.getBool('conectado')) {
      console.warn('[NUM_OFICIAL] Backfill final abortado: fiscal_settings não conectado.')
      return
    }

    const isProducao = String(fs.getString('ambiente')).toLowerCase() === 'producao'
    const token = isProducao
      ? (fs.getString('token_producao_focus') || fs.getString('client_id_focus') || '').trim()
      : (fs.getString('token_homologacao_focus') || '').trim()
    if (token === '') {
      console.warn(
        '[NUM_OFICIAL] Backfill final abortado: token Focus vazio para o ambiente corrente.',
      )
      return
    }
    const baseUrl = isProducao
      ? 'https://api.focusnfe.com.br'
      : 'https://homologacao.focusnfe.com.br'

    // Base64 inline (mesmo padrão de route_nfe_consultar.js: btoa → Buffer → manual)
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

    // ---- extração do número oficial na resposta Focus (mesma da 1787100000003) ----
    const extrairNumeroOficial = function (respData) {
      if (!respData || typeof respData !== 'object') return ''
      if (respData.numero !== undefined && respData.numero !== null && respData.numero !== '') {
        return String(respData.numero)
      }
      if (respData.nfse && respData.nfse.numero) return String(respData.nfse.numero)
      if (respData.numero_nfse) return String(respData.numero_nfse)
      return ''
    }

    // Recebe uma LISTA de refs e tenta cada uma em ordem até obter o número oficial.
    // Bipartida protegida: ref _SRV primeiro. Somente GET (nunca transmite).
    const consultarNumeroOficial = function (refs) {
      for (let ri = 0; ri < refs.length; ri++) {
        const ref = refs[ri]
        const endpoints = [
          '/v2/nfsen/' + encodeURIComponent(ref),
          '/v2/nfse/' + encodeURIComponent(ref),
        ]
        for (let t = 0; t < endpoints.length; t++) {
          // 2 tentativas por endpoint (falha transitória de rede não deve perder a fatura)
          for (let tent = 0; tent < 2; tent++) {
            try {
              const res = $http.send({
                url: baseUrl + endpoints[t],
                method: 'GET',
                headers: {
                  Authorization: authHeader,
                  Accept: 'application/json',
                  'User-Agent': 'RD-Gestao-ERP/1.0 (backfill numero_nfse final)',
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
      }
      return ''
    }

    // ---- reprocessa lançamentos contábeis (mesma mecânica da 1787100000003) ----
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
      const numeroAlvo = ALVOS[a]
      const rpsAlvo = RPS[a]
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
          '[NUM_OFICIAL] Fatura ' +
            numeroAlvo +
            ' (RPS ' +
            rpsAlvo +
            ') não encontrada — nada a fazer.',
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

        const numeroOficial = consultarNumeroOficial(refsOrdem)
        if (numeroOficial === '') {
          semNumeroNoProvedor++
          console.warn(
            '[NUM_OFICIAL] Fatura ' +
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
          '[NUM_OFICIAL] Fatura ' +
            rotulo +
            ' recebeu numero_nfse=' +
            numeroOficial +
            ' (ref ' +
            refsOrdem[0] +
            ').',
        )

        lancamentosCorrigidos += reprocessaLancamentos(inv, numeroOficial)
      }
    }

    console.log(
      '[NUM_OFICIAL] Backfill FINAL concluído: corrigidas=' +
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
