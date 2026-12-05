// pocketbase/hooks/route_nfse_status_provedor.js
// ============================================================================
// CONSULTA SOMENTE-LEITURA do status REAL de notas no provedor (Focus NFe).
// Contexto (RD Engenharia, NFS-e Curitiba): cliente recebeu notas repetidas —
// 24699/24696/24694 deveriam estar canceladas e 246701 válida; precisamos do
// estado CRAVADO na fonte antes de decidir cancelamento.
//
// GET /backend/v1/fiscal/nfse-status-provedor?key=<FISCAL_STATUS_KEY>
//        &numeros=246701,24699,24696,24694&refs=REC020_PRD_mw83jeq5
//
// GARANTIA DE LEITURA: este arquivo NÃO faz POST no provedor — apenas
// GET /v2/nfsen|nfse|nfe. ÚNICA escrita local permitida (v0.0.953): reconciliação
// IDEMPOTENTE do numero_nfse na fatura (grava SÓ quando vazio; nunca sobrescreve;
// divergência loga [NUM_OFICIAL] e mantém o gravado).
// Padrão JSVM do projeto: TODA a lógica dentro do callback do routerAdd
// (helpers top-level/globalThis não são visíveis dentro de callbacks — REC-0057).
// ============================================================================
routerAdd('GET', '/backend/v1/fiscal/nfse-status-provedor', (e) => {
  try {
    const key = (e.request.url.query().get('key') || '').trim()
    const expected = String($os.getenv('FISCAL_STATUS_KEY') || '').trim()
    if (!expected || key !== expected) {
      return e.json(403, { ok: false, error: 'Acesso negado.' })
    }

    const parseLista = function (v) {
      return String(v || '')
        .split(',')
        .map(function (s) {
          return s.trim()
        })
        .filter(function (s) {
          return !!s
        })
    }

    const numeros = parseLista(e.request.url.query().get('numeros')).slice(0, 10)
    const refsParam = parseLista(e.request.url.query().get('refs')).slice(0, 20)
    if (!numeros.length && !refsParam.length) {
      return e.json(400, { ok: false, error: 'Informe numeros= e/ou refs=.' })
    }

    // ---- Configuração fiscal (leitura) ----
    let fs = null
    try {
      fs = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (_) {}
    if (!fs) return e.json(400, { ok: false, error: 'fiscal_settings ausente.' })
    const isProducao = String(fs.getString('ambiente') || '').toLowerCase() === 'producao'
    const baseUrl = isProducao
      ? 'https://api.focusnfe.com.br'
      : 'https://homologacao.focusnfe.com.br'
    const token = isProducao
      ? (fs.getString('token_producao_focus') || fs.getString('client_id_focus') || '').trim()
      : (fs.getString('token_homologacao_focus') || '').trim()
    if (!token) return e.json(400, { ok: false, error: 'Token Focus não configurado.' })
    const authStr = token + ':'
    const basic =
      typeof btoa === 'function' ? btoa(authStr) : Buffer.from(authStr).toString('base64')

    // ---- Resolução LOCAL numero -> refs (somente leitura, sem alterar nada) ----
    const regexRef = /[A-Za-z0-9]+_(?:SRV|PRD)_[A-Za-z0-9]+/g
    const refsPorNumero = {}
    const camposTexto = [
      'numero_provedor',
      'url_provedor',
      'observacoes',
      'historico_status',
      'numeracao_avancada_info',
      'financeiro_status_detalhe',
      'chave_acesso',
      'url_danfe',
      'numero_nota',
    ]
    for (let i = 0; i < numeros.length; i++) {
      const num = numeros[i].replace(/\D+/g, '')
      if (!num) continue
      refsPorNumero[num] = []
      const filtros = [
        // invoices: número oficial / RPS / texto livre
        "numero_nfse = '" +
          num +
          "' || numero_nfe_oficial = '" +
          num +
          "' || numero_rps = '" +
          num +
          "' || historico_status ~ '" +
          num +
          "' || numeracao_avancada_info ~ '" +
          num +
          "' || observacoes ~ '" +
          num +
          "' || url_provedor ~ '" +
          num +
          "'",
        // inbound_invoices: notas espelhadas do DF-e
        "numero_nota = '" + num + "' || chave_acesso ~ '" + num + "' || url_danfe ~ '" + num + "'",
      ]
      for (let f = 0; f < filtros.length; f++) {
        let achs = []
        try {
          achs = $app.findRecordsByFilter(
            f === 0 ? 'invoices' : 'inbound_invoices',
            filtros[f],
            '-created',
            10,
            0,
          )
        } catch (_) {
          continue
        }
        for (let r = 0; r < achs.length; r++) {
          const rec = achs[r]
          for (let c = 0; c < camposTexto.length; c++) {
            let txt = ''
            try {
              txt = rec.getString(camposTexto[c]) || ''
            } catch (_) {
              continue
            }
            if (!txt) continue
            const ms = txt.match(regexRef)
            if (ms) {
              for (let m = 0; m < ms.length; m++) {
                if (refsPorNumero[num].indexOf(ms[m]) === -1) refsPorNumero[num].push(ms[m])
              }
            }
          }
        }
      }
    }

    // ---- Consulta REAL no provedor (GET, somente leitura) ----
    const consultarRef = function (ref) {
      const saida = {
        ref: ref,
        http: 0,
        status: '',
        numero: '',
        numero_nfse: '',
        mensagem_sefaz: '',
        erros: [],
      }
      const isPrd = ref.indexOf('_PRD_') >= 0
      const candidatos = isPrd
        ? [
            '/v2/nfe/' + encodeURIComponent(ref) + '?completa=1',
            '/v2/nfes/' + encodeURIComponent(ref) + '?completa=1',
          ]
        : ['/v2/nfsen/' + encodeURIComponent(ref), '/v2/nfse/' + encodeURIComponent(ref)]
      for (let k = 0; k < candidatos.length; k++) {
        try {
          const res = $http.send({
            url: baseUrl + candidatos[k],
            method: 'GET',
            headers: { Authorization: 'Basic ' + basic, Accept: 'application/json' },
            timeout: 15,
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
          saida.mensagem_sefaz = String(data.mensagem_sefaz || data.mensagem || '')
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

    // ---- Monta resultado por numero (e refs avulsas) ----
    const resultados = []
    const refsJaConsultadas = {}
    for (let i = 0; i < numeros.length; i++) {
      const num = numeros[i].replace(/\D+/g, '')
      if (!num || !refsPorNumero[num]) continue
      const refs = refsPorNumero[num]
      const consultas = []
      if (!refs.length) {
        consultas.push({ ref: '', nota: 'nenhuma ref localizada no sistema para este numero' })
      }
      for (let r = 0; r < refs.length; r++) {
        const c = consultarRef(refs[r])
        refsJaConsultadas[refs[r]] = true
        consultas.push({
          ref: c.ref,
          http: c.http,
          status_provedor: c.status || '(sem status)',
          numero_retornado: c.numero,
          numero_nfse: c.numero_nfse,
          mensagem_sefaz: c.mensagem_sefaz,
          erros: c.erros,
        })
      }
      console.log(
        '[NFSE_STATUS_PROVEDOR] numero=' +
          num +
          ' refs=' +
          refs.join(';') +
          ' resultado=' +
          JSON.stringify(consultas),
      )

      // v0.0.953 — reconciliação IDEMPOTENTE na fatura local (guarda padronizada):
      // grava numero_nfse SÓ quando vazio; divergência loga [NUM_OFICIAL] e mantém
      // o gravado. Nunca toca em status da fatura nesta rota.
      for (let rc = 0; rc < consultas.length; rc++) {
        const cSt = consultas[rc]
        const numOficialProv = String(cSt.numero_nfse || cSt.numero_retornado || '').trim()
        const stAutorizado =
          String(cSt.status_provedor || '').toLowerCase() === 'autorizado' ||
          String(cSt.status_provedor || '').toLowerCase() === 'autorizada' ||
          String(cSt.status_provedor || '').toLowerCase() === 'emitido' ||
          String(cSt.status_provedor || '').toLowerCase() === 'aprovado'
        if (!cSt.ref || !numOficialProv || !stAutorizado) continue
        let invAlvo = null
        try {
          invAlvo = $app.findFirstRecordByFilter(
            'invoices',
            "numero_provedor = '" + cSt.ref.replace(/'/g, "''") + "'",
            '',
          )
        } catch (_) {}
        if (!invAlvo) {
          try {
            invAlvo = $app.findFirstRecordByFilter(
              'invoices',
              "numero_rps = '" + String(cSt.numero_retornado || num).replace(/'/g, "''") + "'",
              '',
            )
          } catch (_) {}
        }
        if (!invAlvo) continue
        try {
          const atualOficialRota = String(invAlvo.getString('numero_nfse') || '').trim()
          if (!atualOficialRota) {
            invAlvo.set('numero_nfse', numOficialProv)
            $app.save(invAlvo)
            console.log(
              '[NUM_OFICIAL] (nfse-status-provedor) fatura ' +
                invAlvo.getString('numero') +
                ' recebeu numero oficial NFS-e ' +
                numOficialProv +
                ' reconciliado da consulta de status.',
            )
          } else if (atualOficialRota !== numOficialProv) {
            console.warn(
              '[NUM_OFICIAL] (nfse-status-provedor) fatura ' +
                invAlvo.getString('numero') +
                ' ja tinha numero oficial gravado (' +
                atualOficialRota +
                '); provedor devolveu ' +
                numOficialProv +
                ' — mantido o gravado (conferir manualmente).',
            )
          }
        } catch (errReconcRota) {
          console.error(
            '[NUM_OFICIAL] (nfse-status-provedor) FALHA ao reconciliar numero oficial da fatura ' +
              invAlvo.getString('numero') +
              ' (provisionado ' +
              numOficialProv +
              '): ' +
              String(
                errReconcRota && errReconcRota.message ? errReconcRota.message : errReconcRota,
              ),
          )
        }
      }

      resultados.push({ numero: num, refs_locais: refs, consultas: consultas })
    }
    for (let r = 0; r < refsParam.length; r++) {
      if (refsJaConsultadas[refsParam[r]]) continue
      const c = consultarRef(refsParam[r])
      console.log(
        '[NFSE_STATUS_PROVEDOR] ref_param=' + refsParam[r] + ' resultado=' + JSON.stringify(c),
      )
      resultados.push({ numero: '', ref_param: refsParam[r], consultas: [c] })
    }

    return e.json(200, {
      ok: true,
      ambiente: isProducao ? 'producao' : 'homologacao',
      emitente_cnpj: fs.getString('empresa_cnpj') || '',
      somente_leitura: true,
      resultados: resultados,
    })
  } catch (errG) {
    console.error('[NFSE_STATUS_PROVEDOR] ERRO:', errG)
    return e.json(500, { ok: false, error: String(errG) })
  }
})
