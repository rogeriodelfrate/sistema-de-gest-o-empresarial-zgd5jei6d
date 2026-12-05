// 1787100000008: SEGUNDA PASSADA (prova de idempotência) + AUDITORIA do backfill
// do REC-0125. Executa o MESMO algoritmo da 1787100000007 sobre a lista de alvos
// EXPLÍCITOS e registra em auditoria_provedor (mesma mecânica das rodadas de
// novembro 1787100000003/05): marcador='BACKFILL_REC0125_IDEMPOTENTE', resumo com
// os contadores, e a resposta crua do GET Focus em payload_json.
//
// Em 2ª passada o REC-0125 já tem numero_nfse preenchido pela 1787100000007 —
// a guarda idempotente ("grava só quando vazio") não altera NADA: corrigidas=0.
// Consulta ao provedor segue sendo SOMENTE GET (nunca transmite).
migrate(
  (app) => {
    // ---- alvos EXPLÍCITOS — idênticos à 1787100000007 ----
    const ALVOS = [{ numero: 'REC-0125', rps: 1691 }]

    // ---- credenciais Focus: fiscal_settings (padrão v0.0.875) — NUNCA env vars ----
    let fs = null
    try {
      fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (_) {}

    if (!fs || !fs.getBool('conectado')) {
      console.warn('[NUM_OFICIAL] 2ª passada abortada: fiscal_settings não conectado.')
      return
    }

    const isProducao = String(fs.getString('ambiente')).toLowerCase() === 'producao'
    const token = isProducao
      ? (fs.getString('token_producao_focus') || fs.getString('client_id_focus') || '').trim()
      : (fs.getString('token_homologacao_focus') || '').trim()
    if (token === '') {
      console.warn('[NUM_OFICIAL] 2ª passada abortada: token Focus vazio.')
      return
    }
    const baseUrl = isProducao
      ? 'https://api.focusnfe.com.br'
      : 'https://homologacao.focusnfe.com.br'

    // Basic auth inline (mesmo padrão de route_nfe_consultar.js / 1787100000005)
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

    const extrairNumeroOficial = function (respData) {
      if (!respData || typeof respData !== 'object') return ''
      if (respData.numero !== undefined && respData.numero !== null && respData.numero !== '') {
        return String(respData.numero)
      }
      if (respData.nfse && respData.nfse.numero) return String(respData.nfse.numero)
      if (respData.numero_nfse) return String(respData.numero_nfse)
      return ''
    }

    // Somente GET (nunca transmite). Devolve { numero, payload, httpStatus }.
    const consultar = function (ref) {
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
                'User-Agent': 'RD-Gestao-ERP/1.0 (backfill numero_nfse REC-0125 2a passada)',
              },
              timeout: 30,
            })
            if (res.statusCode === 404) break
            let respData = null
            try {
              respData = JSON.parse(res.raw)
            } catch (_) {
              respData = res.json || null
            }
            if (res.statusCode === 200) {
              const numero = extrairNumeroOficial(respData)
              if (numero) {
                return {
                  numero: numero,
                  payload: JSON.stringify(respData || {}).slice(0, 6000),
                  httpStatus: 200,
                }
              }
              break
            } else if (tent === 1) {
              console.warn('[NUM_OFICIAL] 2ª passada ref ' + ref + ': HTTP ' + res.statusCode + '.')
            }
          } catch (e) {
            console.warn('[NUM_OFICIAL] 2ª passada falha de rede ref ' + ref + ': ' + e)
          }
        }
      }
      return { numero: '', payload: '', httpStatus: 0 }
    }

    let corrigidas = 0
    let jaOk = 0
    let semNumeroNoProvedor = 0
    let lancamentosCorrigidos = 0

    for (let a = 0; a < ALVOS.length; a++) {
      const numeroAlvo = ALVOS[a].numero
      const rpsAlvo = ALVOS[a].rps
      console.log('[NUM_OFICIAL] 2ª passada: fatura ' + numeroAlvo + ' (RPS ' + rpsAlvo + ')...')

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
        console.warn('[NUM_OFICIAL] 2ª passada erro buscando ' + numeroAlvo + ': ' + e)
        continue
      }
      if (!encontradas.length) {
        console.warn('[NUM_OFICIAL] 2ª passada: ' + numeroAlvo + ' não encontrada.')
        continue
      }

      for (let i = 0; i < encontradas.length; i++) {
        const inv = encontradas[i]
        const rotulo = inv.getString('numero') || inv.id
        const atual = (inv.getString('numero_nfse') || '').trim()

        // refs: numero_provedor pode ter VÁRIAS separadas por ';'
        const refsBruto = String(inv.getString('numero_provedor') || '').split(';')
        const refs = []
        for (let r = 0; r < refsBruto.length; r++) {
          const s = refsBruto[r].trim()
          if (s) refs.push(s)
        }
        const refsSrv = []
        for (let r2 = 0; r2 < refs.length; r2++) {
          if (refs[r2].indexOf('_SRV') >= 0) refsSrv.push(refs[r2])
        }
        const refConsulta = refsSrv.length > 0 ? refsSrv[0] : refs.length > 0 ? refs[0] : ''

        // resposta crua do provedor para o payload de auditoria
        const resp =
          refConsulta !== '' ? consultar(refConsulta) : { numero: '', payload: '', httpStatus: 0 }

        if (atual !== '') {
          jaOk++
          console.log(
            '[NUM_OFICIAL] 2ª passada ' +
              rotulo +
              ': numero_nfse=' +
              atual +
              ' já gravado — nada a fazer (idempotência).',
          )
        } else if (resp.numero === '') {
          semNumeroNoProvedor++
          console.error(
            '[NUM_OFICIAL] 2ª passada FALHA ' +
              rotulo +
              ': provedor não retornou número — nada gravado, NUNCA inventado.',
          )
        } else {
          // guarda idempotente canônica (divergência loga e mantém o gravado)
          console.warn(
            '[NUM_OFICIAL] 2ª passada DIVERGÊNCIA ' +
              rotulo +
              ': gravado vazio → gravando ' +
              resp.numero +
              ' (estado que a 1787100000007 deveria ter fechado).',
          )
          inv.set('numero_nfse', resp.numero)
          app.save(inv)
          corrigidas++
          console.log(
            '[NUM_OFICIAL] 2ª passada DEPOIS ' + rotulo + ': numero_nfse=' + resp.numero + '.',
          )
        }

        // reprocessa lançamentos (não deve tocar nada na 2ª passada)
        try {
          const lancs = app.findRecordsByFilter(
            'accounting_invoices',
            'invoice_id = "' + inv.id + '" && origem_lancamento = "sistema" && tipo = "servico"',
            '-created',
            10,
            0,
          )
          for (let j = 0; j < lancs.length; j++) {
            const lanc = lancs[j]
            const numeroNotaAtual = (lanc.getString('numero_nota') || '').trim()
            const numeroAlvoOficial =
              atual !== '' ? atual : resp.numero !== '' ? resp.numero : numeroNotaAtual
            if (numeroAlvoOficial !== '' && numeroNotaAtual !== numeroAlvoOficial) {
              console.log(
                '[NUM_OFICIAL] 2ª passada lançamento ' +
                  lanc.id +
                  ' reprocessado: numero_nota ' +
                  (numeroNotaAtual || '(vazio)') +
                  ' → ' +
                  numeroAlvoOficial +
                  '.',
              )
              lanc.set('numero_nota', numeroAlvoOficial)
              app.save(lanc)
              lancamentosCorrigidos++
            }
          }
        } catch (e2) {
          console.warn('[NUM_OFICIAL] 2ª passada erro em lançamentos de ' + inv.id + ': ' + e2)
        }

        // ---- AUDITORIA em auditoria_provedor ----
        try {
          const resumo =
            '2ª passada ' +
            rotulo +
            ' (RPS ' +
            rpsAlvo +
            ', ref ' +
            (refConsulta || '(sem ref)') +
            '): numero_nfse=' +
            (atual !== ''
              ? atual + ' (já gravado)'
              : resp.numero !== ''
                ? resp.numero + ' (gravado agora)'
                : '(vazio)') +
            ' | corrigidas=' +
            corrigidas +
            ' jáOk=' +
            jaOk +
            ' semNumero=' +
            semNumeroNoProvedor +
            ' lancReprocessados=' +
            lancamentosCorrigidos
          const colecao = app.findCollectionByNameOrId('auditoria_provedor')
          const rec = new Record(colecao)
          rec.set('marcador', 'BACKFILL_REC0125_IDEMPOTENTE')
          rec.set('resumo', resumo)
          rec.set('data_consulta', new Date().toISOString().replace('T', ' ').slice(0, 19))
          rec.set('ambiente', isProducao ? 'producao' : 'homologacao')
          rec.set('payload_json', resp.payload || '')
          rec.set('http_listagem_nfsen', resp.httpStatus || 0)
          rec.set('http_listagem_nfse', 0)
          app.save(rec)
        } catch (e3) {
          console.warn('[NUM_OFICIAL] 2ª passada erro gravando auditoria: ' + e3)
        }
      }
    }

    console.log(
      '[NUM_OFICIAL] 2ª passada concluída: corrigidas=' +
        corrigidas +
        ' (esperado 0), jáOk=' +
        jaOk +
        ', semNumero=' +
        semNumeroNoProvedor +
        ', lancReprocessados=' +
        lancamentosCorrigidos +
        '.',
    )
  },
  () => {},
)
