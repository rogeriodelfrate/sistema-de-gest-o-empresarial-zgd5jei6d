// pocketbase/hooks/route_nfse_listagem_rd.js
// ============================================================================
// LISTAGEM DE AUDITORIA (100% SOMENTE-LEITURA) — NFS-e/NF-e RD Engenharia
// Contexto: notas repetidas 24699/24696/24694 deveriam estar canceladas;
// 246701 deveria permanecer válida. As três NFS-e NÃO têm ref no ERP (paradas
// na pendência "Cadastro Item 12" da rotina DF-e, em inbound_invoices) — só
// são alcançáveis consultando o provedor (Focus NFe). Substitui a gravação em
// console.log do cron temporário nfse_status_probe_rd (tmp_status_probe.js).
//
// GET /backend/v1/fiscal/nfse-listagem-rd?key=<NFSE_LISTAGEM_RD_KEY>&dias=40
//
// O QUE FAZ (só leitura — nenhum POST/PUT/DELETE no provedor):
//   (a) GET /v2/nfse/{ref} e /v2/nfsen/{ref} — consulta individual das 3 refs
//       NFS-e de Curitiba (listagens /v2/nfsen e /v2/nfse por CNPJ respondem
//       404 neste ambiente — logs [NFSE_STATUS_PROBE] v0.0.801 — então a
//       identificação de notas repetidas usa a resposta individual, que traz
//       numero/numero_nfse reais de cada ref).
//   (b) GET /v2/nfe/{ref} — consulta da NF-e de produto 246701.
//   (c) GET /v2/nfsen?cnpj_emitente=...&data_inicial=... e /v2/nfse?... —
//       tentativa de listagem por CNPJ/período; 404 conhecido é registrado
//       como tal, não é erro fatal.
// GRAVAÇÃO: resultado completo em auditoria_provedor (idempotente por
// marcador: mesmo marcador = UPDATE, nunca duplica). Nunca toca
// invoices/inbound_invoices — NADA é cancelado ou alterado.
// Credenciais: MESMO mecanismo das rotas existentes (route_provider_emit.js /
// route_nfse_status_provedor.js): fiscal_settings singleton_key='only' →
// ambiente + token_producao_focus/client_id_focus (producao) ou
// token_homologacao_focus (homologacao).
//
// JSVM (lições v0.0.585/v0.0.803):
//  - NÃO usar globalThis/top-level: atribuição top-level não fica visível
//    dentro de callbacks na Goja — a lógica ativa vive INLINE no callback
//    (padrão route_nfe_consultar.js v0.0.600).
//  - e.request.url.query() retorna a STRING BRUTA da query (ex.
//    "key=...&dias=40"), NÃO um url.Values — .get() lança TypeError. A query
//    é parseada MANUALMENTE abaixo (diagnóstico tmp-diag-key-v2, v0.0.803).
// ============================================================================
routerAdd('GET', '/backend/v1/fiscal/nfse-listagem-rd', (e) => {
  try {
    // ---- Parse manual da query string (query() retorna STRING na Goja) ----
    let qs = String(e.request.url.query() || '')
    if (qs.indexOf('?') === 0) qs = qs.substring(1)
    const pegaParam = function (nome) {
      const partes = qs.split('&')
      for (let i = 0; i < partes.length; i++) {
        const kv = partes[i].split('=')
        if (kv[0] === nome) {
          try {
            return decodeURIComponent((kv[1] || '').replace(/\+/g, ' '))
          } catch (_) {
            return kv[1] || ''
          }
        }
      }
      return ''
    }
    const key = pegaParam('key')
    const expected = String($os.getenv('NFSE_LISTAGEM_RD_KEY') || '').trim()
    if (!expected || key !== expected) {
      return e.json(403, { ok: false, error: 'Acesso negado.' })
    }

    const marcador = (pegaParam('marcador') || 'rd_curitiba_24699_24696_24694_246701')
      .trim()
      .replace(/[^A-Za-z0-9_\-]/g, '')
      .substring(0, 120)
    let dias = parseInt(pegaParam('dias') || '40', 10)
    if (!dias || dias < 1 || dias > 120) dias = 40

    // ---- Configuração fiscal (leitura, mesmo mecanismo das rotas existentes) ----
    let fs = null
    try {
      fs = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (_) {}
    if (!fs) {
      return e.json(400, { ok: false, error: 'fiscal_settings ausente (singleton_key=only).' })
    }
    const isProducao = String(fs.getString('ambiente') || '').toLowerCase() === 'producao'
    const baseUrl = isProducao
      ? 'https://api.focusnfe.com.br'
      : 'https://homologacao.focusnfe.com.br'
    const token = isProducao
      ? (fs.getString('token_producao_focus') || fs.getString('client_id_focus') || '').trim()
      : (fs.getString('token_homologacao_focus') || '').trim()
    if (!token) {
      return e.json(400, {
        ok: false,
        error:
          'Token Focus NFe ausente para ambiente ' +
          (isProducao ? 'producao' : 'homologacao') +
          ' — confira token_producao_focus/client_id_focus em fiscal_settings.',
      })
    }
    const authStr = token + ':'
    const basic =
      typeof btoa === 'function' ? btoa(authStr) : Buffer.from(authStr).toString('base64')

    // ---- Notas-alvo (ref ERP -> número esperado) ----
    // 246701 = NF-e PRODUTO (fatura REC-020-PRD); 24699/24696/24694 = NFS-e
    // Curitiba SEM ref no ERP (refs extraídas da resposta real da Focus no
    // probe v0.0.801 — ver coleção auditoria_provedor).
    const notas = [
      { numero: '246701', tipo: 'nfe_produto', ref: 'REC020_PRD_mw83jeq5' },
      { numero: '24699', tipo: 'nfse_curitiba', ref: 'REC020_SRV_retmw9xaww8' },
      { numero: '24696', tipo: 'nfse_curitiba', ref: 'REC020_SRV_mw8jsjls' },
      { numero: '24694', tipo: 'nfse_curitiba', ref: 'REC020_SRV_mwhk3jqk' },
    ]

    // ---- Consulta individual de uma ref (só GET) ----
    const consultarRef = function (ref) {
      const saida = {
        ref: ref,
        http: 0,
        status: '',
        numero: '',
        numero_nfse: '',
        numero_rps: '',
        mensagem_sefaz: '',
        data_emissao: '',
        data_recebimento_cancelamento: '',
        valor_liquido: '',
        chave_acesso: '',
        erros: [],
      }
      const isPrd = ref.indexOf('_PRD_') >= 0
      const candidatos = isPrd
        ? ['/v2/nfe/' + encodeURIComponent(ref)]
        : ['/v2/nfse/' + encodeURIComponent(ref), '/v2/nfsen/' + encodeURIComponent(ref)]
      for (let k = 0; k < candidatos.length; k++) {
        try {
          const res = $http.send({
            url: baseUrl + candidatos[k],
            method: 'GET',
            headers: { Authorization: 'Basic ' + basic, Accept: 'application/json' },
            timeout: 20,
          })
          saida.http = res.statusCode
          if (res.statusCode !== 200) continue
          let data = null
          try {
            data = JSON.parse(res.raw)
          } catch (_) {
            data = res.json || null
          }
          if (!data) continue
          saida.status = String(data.status || '')
          saida.numero = String(data.numero || '')
          saida.numero_nfse = String(data.numero_nfse || '')
          saida.numero_rps = String(data.numero_rps || '')
          saida.mensagem_sefaz = String(data.mensagem_sefaz || data.mensagem || '')
          saida.data_emissao = String(data.data_emissao || '')
          saida.data_recebimento_cancelamento = String(data.data_recebimento || '')
          saida.valor_liquido = String(data.valor_liquido || data.valor_total || '')
          saida.chave_acesso = String(data.chave || data.chave_acesso || '')
          if (Array.isArray(data.erros)) {
            saida.erros = data.erros.map(function (er) {
              return er && er.codigo ? String(er.codigo) : JSON.stringify(er)
            })
          }
          if (saida.status) break
        } catch (errC) {
          saida.mensagem_sefaz = 'excecao: ' + String(errC)
        }
      }
      return saida
    }

    // ---- (a)+(b) Consulta das 4 notas-alvo ----
    const resultadoNotas = []
    for (let i = 0; i < notas.length; i++) {
      const n = notas[i]
      const c = consultarRef(n.ref)
      resultadoNotas.push({
        numero_esperado: n.numero,
        tipo: n.tipo,
        ref: c.ref,
        http: c.http,
        status_provedor: c.status || '(sem status)',
        numero_retornado: c.numero,
        numero_nfse: c.numero_nfse,
        numero_rps: c.numero_rps,
        mensagem_sefaz: c.mensagem_sefaz,
        data_emissao: c.data_emissao,
        data_recebimento_cancelamento: c.data_recebimento_cancelamento,
        valor_liquido: c.valor_liquido,
        chave_acesso: c.chave_acesso,
        erros: c.erros,
      })
    }

    // ---- (c) Listagem por CNPJ/período (tentativa; 404 já conhecido) ----
    const cnpjEmit = (fs.getString('empresa_cnpj') || '34324237000140').replace(/\D+/g, '')
    const agora = new Date()
    const dIni = new Date(agora.getTime() - dias * 24 * 60 * 60 * 1000)
    const iso = function (d) {
      return d.toISOString().substring(0, 10)
    }
    const listarPorPeriodo = function (path, campoArr) {
      const r = { endpoint: path, http: 0, total: 0, notas: [], erro: '' }
      try {
        const res = $http.send({
          url:
            baseUrl +
            path +
            '?cnpj_emitente=' +
            encodeURIComponent(cnpjEmit) +
            '&data_inicial=' +
            iso(dIni) +
            '&data_final=' +
            iso(agora) +
            '&limite=100',
          method: 'GET',
          headers: { Authorization: 'Basic ' + basic, Accept: 'application/json' },
          timeout: 25,
        })
        r.http = res.statusCode
        let data = null
        try {
          data = JSON.parse(res.raw)
        } catch (_) {
          data = res.json || null
        }
        if (res.statusCode === 200 && data) {
          const arr = Array.isArray(data[campoArr])
            ? data[campoArr]
            : Array.isArray(data)
              ? data
              : []
          r.total = arr.length
          for (let i = 0; i < arr.length; i++) {
            const it = arr[i]
            const st = String(it.status || '')
            r.notas.push({
              numero: String(it.numero || it.numero_nfse || ''),
              ref: String(it.ref || ''),
              status: st,
              cancelada: st === 'c' || st === 'cancelado' || st === 'cancelada' ? 'sim' : 'nao',
              valor: String(it.valor_liquido || it.valor_servicos || it.valor_total || ''),
              data_emissao: String(it.data_emissao || ''),
            })
          }
        } else {
          r.erro = String(res.raw || '').substring(0, 300)
        }
      } catch (errL) {
        r.erro = 'excecao: ' + String(errL)
      }
      return r
    }
    const listagens = [listarPorPeriodo('/v2/nfsen', 'nfsen'), listarPorPeriodo('/v2/nfse', 'nfse')]

    // ---- Resumo legível + gravação em auditoria_provedor (idempotente) ----
    const linhas = []
    for (let i = 0; i < resultadoNotas.length; i++) {
      const n = resultadoNotas[i]
      linhas.push(
        n.numero_esperado +
          ': http=' +
          n.http +
          ' status=' +
          n.status_provedor +
          ' numero_retornado=' +
          (n.numero_retornado || '(vazio)') +
          ' ref=' +
          (n.ref || '(sem ref)') +
          (n.erros && n.erros.length ? ' erros=' + JSON.stringify(n.erros) : ''),
      )
    }
    const resumo = linhas.join(' | ')
    const agoraIso = new Date().toISOString()
    const payload = JSON.stringify({
      marcador: marcador,
      ambiente: isProducao ? 'producao' : 'homologacao',
      cnpj_emitente: cnpjEmit,
      periodo_consultado: iso(dIni) + '..' + iso(agora),
      somente_leitura: true,
      data_consulta: agoraIso,
      notas: resultadoNotas,
      listagens_por_periodo: listagens,
    })

    let existente = null
    try {
      existente = $app.findFirstRecordByFilter(
        'auditoria_provedor',
        "marcador = '" + marcador.replace(/['"\\]/g, '') + "'",
      )
    } catch (_) {}
    if (existente) {
      existente.set('payload_json', payload)
      existente.set('resumo', resumo)
      existente.set('data_consulta', agoraIso)
      existente.set('http_listagem_nfsen', listagens[0].http)
      existente.set('http_listagem_nfse', listagens[1].http)
      $app.save(existente)
    } else {
      const col = $app.findCollectionByNameOrId('auditoria_provedor')
      const rec = new Record(col)
      rec.set('marcador', marcador)
      rec.set('resumo', resumo)
      rec.set('data_consulta', agoraIso)
      rec.set('ambiente', isProducao ? 'producao' : 'homologacao')
      rec.set('cnpj_emitente', cnpjEmit)
      rec.set('payload_json', payload)
      rec.set('http_listagem_nfsen', listagens[0].http)
      rec.set('http_listagem_nfse', listagens[1].http)
      $app.save(rec)
    }

    return e.json(200, { ok: true, marcador: marcador, somente_leitura: true, resumo: resumo })
  } catch (errG) {
    console.error('[NFSE_LISTAGEM_RD] ERRO: ' + String(errG))
    return e.json(500, { ok: false, error: String(errG) })
  }
})
