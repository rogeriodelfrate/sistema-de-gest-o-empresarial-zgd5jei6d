// 1787100000002: Backfill do número oficial de NFS-e autorizadas de novembro.
//
// Tarefa 2 de 3 (plano confirmado pelo usuário). Contexto provado: faturas NFS-e
// com status_servico 'Autorizada' ficaram com numero_nfse VAZIO porque o hook
// antigo gravava no campo inexistente numero_nfse_oficial — já corrigido e no ar
// (v0.0.949: route_nfe_consultar.js e cron_invoices.js gravam numero_nfse com
// guarda idempotente). Esta migration corrige os dados JÁ GRAVADOS, sem tocar em
// nenhum fluxo de emissão (route_provider_emit intacto), sem emitir nem
// transmitir nota nova — só CONSULTA o provedor (Focus) para cada fatura
// afetada, usando o MESMO mecanismo de credenciais de route_nfe_consultar.js
// (fiscal_settings: ambiente + token_producao_focus/token_homologacao_focus).
//
// Idempotência (mesma guarda da v0.0.949):
//  - seleção por condição: status_servico = 'Autorizada' && numero_nfse vazio &&
//    numero_provedor preenchido (sem ref não há o que consultar) — em base vazia
//    é no-op; segunda passada não altera nada porque a condição deixa de existir;
//  - grava numero_nfse SÓ quando vazio; se já tiver valor e divergir, loga
//    [NUM_OFICIAL] e mantém o gravado (nunca sobrescreve);
//  - lança conta contábil (accounting_invoices, origem_lancamento='sistema',
//    invoice_id desta fatura) para numero_nota = número oficial SÓ quando difere.
migrate(
  (app) => {
    // ---- credenciais Focus: mesmo padrão de route_nfe_consultar.js ----
    let fs = null
    try {
      fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (_) {}

    if (!fs || !fs.getBool('conectado')) {
      console.warn('[NUM_OFICIAL] Backfill abortado: fiscal_settings não conectado.')
      return
    }

    const isProducao = String(fs.getString('ambiente')).toLowerCase() === 'producao'
    const token = isProducao
      ? (fs.getString('token_producao_focus') || fs.getString('client_id_focus') || '').trim()
      : (fs.getString('token_homologacao_focus') || '').trim()
    if (!token) {
      console.warn('[NUM_OFICIAL] Backfill abortado: token Focus vazio para o ambiente corrente.')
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

    // ---- consulta Focus NFS-e Nacional (e fallback /v2/nfse A1) ----
    const extrairNumeroOficial = function (respData) {
      if (!respData || typeof respData !== 'object') return ''
      if (respData.numero !== undefined && respData.numero !== null && respData.numero !== '') {
        return String(respData.numero)
      }
      if (respData.nfse && respData.nfse.numero) return String(respData.nfse.numero)
      if (respData.numero_nfse) return String(respData.numero_nfse)
      return ''
    }

    // Recebe uma LISTA de refs (fatura-mãe bipartida tem "PRD;SRV") e tenta cada
    // uma em ordem até obter o número oficial. Somente GET (nunca transmite).
    const consultarNumeroOficial = function (refs) {
      for (let ri = 0; ri < refs.length; ri++) {
        const ref = refs[ri]
        const endpoints = ['/v2/nfsen/' + encodeURIComponent(ref), '/v2/nfse/' + encodeURIComponent(ref)]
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
                  'User-Agent': 'RD-Gestao-ERP/1.0 (backfill numero_nfse)',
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
                  '[NUM_OFICIAL] Ref ' + ref + ': HTTP 200 sem numero extraível (' +
                    JSON.stringify(respData || {}).slice(0, 300) + ').',
                )
                break // autorizada sem número na resposta: não adianta insistir
              } else if (tent === 1) {
                console.warn(
                  '[NUM_OFICIAL] Ref ' + ref + ': HTTP ' + res.statusCode + ' em ' + endpoints[t] + '.',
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
=======
    // ---- seleção por condição (idempotente): autorizada, serviço, sem número ----
    const pagina = 100
    let corrigidas = 0
    let lancamentosCorrigidos = 0
    let semNumeroNoProvedor = 0
    let offset = 0
    let lote = null
=======
    // ---- seleção por condição (idempotente): autorizada, serviço, sem número ----
    const pagina = 100
    let corrigidas = 0
    let lancamentosCorrigidos = 0
    let semNumeroNoProvedor = 0
    let examinadas = 0
    let offset = 0
    let lote = null
=======
      for (let i = 0; i < lote.length; i++) {
        const inv = lote[i]
        const ref = (inv.getString('numero_provedor') || '').trim()
        if (!ref) continue

        const numeroOficial = consultarNumeroOficial(ref)
        if (!numeroOficial) {
          semNumeroNoProvedor++
          console.warn(
            '[NUM_OFICIAL] Fatura ' +
              (inv.getString('numero') || inv.id) +
              ' autorizada mas sem número retornado pelo provedor (ref ' +
              ref +
              ') — mantida sem numero_nfse.',
          )
          continue
        }
=======
      for (let i = 0; i < lote.length; i++) {
        const inv = lote[i]
        examinadas++
        // numero_provedor pode ter VÁRIAS refs separadas por ';' (fatura-mãe
        // bipartida: "REC005_PRD_xxx;REC005_SRV_yyy"). A NFS-e de serviço é a ref
        // com sufixo _SRV; em fatura só-serviço há uma única ref.
        const refs = (inv.getString('numero_provedor') || '')
          .split(';')
          .map(function (s) {
            return s.trim()
          })
          .filter(function (s) {
            return !!s
          })
        if (!refs.length) continue
        const refsSrv = refs.filter(function (s) {
          return s.indexOf('_SRV') >= 0
        })
        const refsOrdem = refsSrv.length ? refsSrv : refs

        const numeroOficial = consultarNumeroOficial(refsOrdem)
        if (!numeroOficial) {
          semNumeroNoProvedor++
          console.warn(
            '[NUM_OFICIAL] Fatura ' +
              (inv.getString('numero') || inv.id) +
              ' autorizada mas sem número retornado pelo provedor (refs ' +
              refsOrdem.join(';') +
              ') — mantida sem numero_nfse.',
          )
          continue
        }
=======
          lancs = app.findRecordsByFilter(
            'accounting_invoices',
            'invoice_id = "' + inv.id + '" && origem_lancamento = "sistema"',
            '-created',
            10,
            0,
          )
=======
          lancs = app.findRecordsByFilter(
            'accounting_invoices',
            'invoice_id = "' + inv.id + '" && origem_lancamento = "sistema" && tipo = "servico"',
            '-created',
            10,
            0,
          )
=======
    console.log(
      '[NUM_OFICIAL] Backfill concluído: faturas corrigidas=' +
        corrigidas +
        ', lançamentos contábeis reprocessados=' +
        lancamentosCorrigidos +
        ', sem número no provedor=' +
        semNumeroNoProvedor +
        '.',
    )
=======
    console.log(
      '[NUM_OFICIAL] Backfill concluído: faturas examinadas=' +
        examinadas +
        ', corrigidas=' +
        corrigidas +
        ', lançamentos contábeis reprocessados=' +
        lancamentosCorrigidos +
        ', sem número no provedor=' +
        semNumeroNoProvedor +
        '.',
    )

    // ---- seleção por condição (idempotente): autorizada, serviço, sem número ----
    const pagina = 100
    let corrigidas = 0
    let lancamentosCorrigidos = 0
    let semNumeroNoProvedor = 0
    let offset = 0
    let lote = null

    do {
      lote = app.findRecordsByFilter(
        'invoices',
        'status_servico = "Autorizada" && numero_nfse = "" && numero_provedor != "" && tipo = "servico"',
        '-created',
        pagina,
        offset,
      )

      for (let i = 0; i < lote.length; i++) {
        const inv = lote[i]
        const ref = (inv.getString('numero_provedor') || '').trim()
        if (!ref) continue

        const numeroOficial = consultarNumeroOficial(ref)
        if (!numeroOficial) {
          semNumeroNoProvedor++
          console.warn(
            '[NUM_OFICIAL] Fatura ' +
              (inv.getString('numero') || inv.id) +
              ' autorizada mas sem número retornado pelo provedor (ref ' +
              ref +
              ') — mantida sem numero_nfse.',
          )
          continue
        }

        // guarda idempotente: grava SÓ quando vazio (a seleção já garante, mas
        // re-checa antes de gravar); divergência loga e NUNCA sobrescreve.
        const atual = (inv.getString('numero_nfse') || '').trim()
        if (atual && atual !== numeroOficial) {
          console.warn(
            '[NUM_OFICIAL] Divergência na fatura ' +
              (inv.getString('numero') || inv.id) +
              ': gravado ' +
              atual +
              ' ≠ provedor ' +
              numeroOficial +
              ' — mantido o gravado.',
          )
          continue
        }
        if (!atual) {
          inv.set('numero_nfse', numeroOficial)
          app.save(inv)
          corrigidas++
          console.log(
            '[NUM_OFICIAL] Fatura ' +
              (inv.getString('numero') || inv.id) +
              ' recebeu numero_nfse=' +
              numeroOficial +
              ' (ref ' +
              ref +
              ').',
          )
        }

        // ---- reprocessa o lançamento contábil correspondente ----
        let lancs = []
        try {
          lancs = app.findRecordsByFilter(
            'accounting_invoices',
            'invoice_id = "' + inv.id + '" && origem_lancamento = "sistema"',
            '-created',
            10,
            0,
          )
        } catch (e) {
          console.warn('[NUM_OFICIAL] Erro buscando lançamento da fatura ' + inv.id + ': ' + e)
        }
        for (let j = 0; j < lancs.length; j++) {
          const lanc = lancs[j]
          const numeroNotaAtual = (lanc.getString('numero_nota') || '').trim()
          if (numeroNotaAtual === numeroOficial) continue // já correto — idempotente
          console.log(
            '[NUM_OFICIAL] Lançamento ' +
              lanc.id +
              ' reprocessado: numero_nota ' +
              (numeroNotaAtual || '(vazio)') +
              ' → ' +
              numeroOficial +
              '.',
          )
          lanc.set('numero_nota', numeroOficial)
          app.save(lanc)
          lancamentosCorrigidos++
        }
      }

      offset += lote.length
    } while (lote && lote.length === pagina)

    console.log(
      '[NUM_OFICIAL] Backfill concluído: faturas corrigidas=' +
        corrigidas +
        ', lançamentos contábeis reprocessados=' +
        lancamentosCorrigidos +
        ', sem número no provedor=' +
        semNumeroNoProvedor +
        '.',
    )
  },
  () => {},
)
