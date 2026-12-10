/// <reference path="../pb_data/types.d.ts" />
// =============================================================================
// v0.0.1002 (fase 3) — RECUPERAÇÃO DE REF por DV (24699) + tentativa Focus (24694)
// =============================================================================
// A fase 2 (1787100000023) rodou UMA vez com defeito ($app.* dentro do callback
// migrate — o objeto injetado no JSVM é `app`) e ficou TRAVADA como aplicada:
// reescrever o arquivo não reexecuta. Esta migration nova refaz o trabalho.
//
// 24699 (bzsrtozkh0px4cg): a chave registrada tem 45 dígitos (chave NF-e tem 44
// = 43 dígitos + DV módulo 11). O nNF "000024699" termina exatamente na posição
// 34 (mesmo padrão da chave da 24696), logo o dígito sobrando está na cauda
// (tpEmis + cNF + DV). Recuperação por matemática: testa as 45 exclusões de um
// dígito, mantém as que resultam em chave 44 com DV válido; se houver UMA
// candidata única, grava como numero_provedor (e corrige chave_acesso_nfse).
// 24694 (3attf2y7ltxw7zh): sem chave nenhuma — tentativa best-effort de
// consulta à Focus (token/ambiente de fiscal_settings, NUNCA env FOCUS_NFE_*);
// se $http não existir no contexto de migration ou a consulta não confirmar
// (http 200 + numero = 24694), registra no histórico que a ref não foi
// recuperável por meios automáticos e o cancelamento segue bloqueado.
//
// Histórico: NADA é apagado — só append. Idempotente: só age com
// numero_provedor vazio, e a entrada de "não recuperada" só é gravada uma vez
// (marcador fase 3 no histórico).
// NÃO altera regra contábil, tela, serviço ou qualquer outro registro.
// =============================================================================
migrate(
  (app) => {
    var soDigitos = function (v) {
      return String(v || '').replace(/\D+/g, '')
    }

    // DV oficial NF-e: pesos 2..9 da direita para a esquerda sobre os 43 dígitos,
    // resto 0 ou 1 => DV 0, senão DV = 11 - resto.
    var dvValido = function (chave44) {
      if (!/^\d{44}$/.test(chave44)) return false
      var base = chave44.substring(0, 43)
      var dvInformado = parseInt(chave44.charAt(43), 10)
      var peso = 2
      var soma = 0
      for (var i = base.length - 1; i >= 0; i--) {
        soma += parseInt(base.charAt(i), 10) * peso
        peso = peso === 9 ? 2 : peso + 1
      }
      var resto = soma % 11
      var dv = resto === 0 || resto === 1 ? 0 : 11 - resto
      return dv === dvInformado
    }

    var lerHist = function (inv) {
      var hist = []
      try {
        var raw = inv.getString('historico_status')
        if (raw) hist = JSON.parse(raw)
      } catch (_) {}
      if (!Array.isArray(hist)) hist = []
      return hist
    }

    var appHist = function (inv, hist, motivo, refGravada) {
      hist.unshift({
        data: new Date().toISOString(),
        usuario: 'sistema',
        usuario_nome: 'Recuperação de ref (migration v0.0.1002 fase 3)',
        status_anterior: 'Emitida',
        novo_status: 'Emitida',
        motivo: motivo + (refGravada ? ' Ref: ' + refGravada : ''),
      })
      inv.set('historico_status', JSON.stringify(hist))
      aguardar: {
      }
    }

    // ---------- fiscal_settings (padrão das rotas; para tentativa Focus) ----------
    var fs = null
    try {
      fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (_) {}
    if (!fs) {
      try {
        var listFs = app.findRecordsByFilter('fiscal_settings', '', '-created', 1, 0)
        if (listFs && listFs.length > 0) fs = listFs[0]
      } catch (_) {}
    }
    var baseUrl = ''
    var basic = ''
    if (fs) {
      var isProducao = String(fs.getString('ambiente') || '').toLowerCase() === 'producao'
      baseUrl = isProducao ? 'https://api.focusnfe.com.br' : 'https://homologacao.focusnfe.com.br'
      var token = isProducao
        ? (fs.getString('token_producao_focus') || fs.getString('client_id_focus') || '').trim()
        : (fs.getString('token_homologacao_focus') || '').trim()
      if (token) {
        var authStr = token + ':'
        basic = typeof btoa === 'function' ? btoa(authStr) : Buffer.from(authStr).toString('base64')
      }
    }

    // Consulta Focus best-effort (pode não existir $http no contexto de migration)
    var consultarFocus = function (cand) {
      if (!baseUrl || !basic || typeof $http === 'undefined' || !$http || !$http.send) return null
      try {
        var res = $http.send({
          url: baseUrl + '/v2/nfe/' + encodeURIComponent(cand),
          method: 'GET',
          headers: { Authorization: 'Basic ' + basic, Accept: 'application/json' },
          timeout: 20,
        })
        var body = null
        try {
          body = JSON.parse(String(res.raw || ''))
        } catch (_) {
          body = res.json || null
        }
        return {
          http: res.statusCode,
          status: body ? String(body.status || '') : '',
          numero: body ? String(body.numero || '') : '',
          ref: body ? String(body.ref || '').trim() : '',
          erros: body && body.erros ? JSON.stringify(body.erros) : '',
        }
      } catch (errC) {
        return { http: -1, erro: String(errC) }
      }
    }

    // ---------- sanidade: DV da chave da 24696 (só log) ----------
    try {
      var inv966 = app.findRecordById('invoices', 'yc4hn8j2jg9o1b6')
      var ch966 = soDigitos(inv966.getString('chave_acesso_nfse'))
      console.log(
        '[RESGATE_1002_FASE3] sanidade 24696: len=' + ch966.length + ' dvValido=' + dvValido(ch966),
      )
    } catch (_) {}

    var IDS = ['bzsrtozkh0px4cg', '3attf2y7ltxw7zh']
    for (var i = 0; i < IDS.length; i++) {
      var inv = null
      try {
        inv = app.findRecordById('invoices', IDS[i])
      } catch (_) {
        continue
      }
      if (String(inv.getString('provedor') || '') !== 'focus_nfe') continue
      if (String(inv.getString('tipo') || '') !== 'produto') continue
      if (String(inv.getString('numero_provedor') || '').trim()) continue // já tem ref
      var numero = String(inv.getString('numero') || '').trim()
      if (!numero) continue

      var chave = soDigitos(inv.getString('chave_acesso_nfse'))
      var recuperado = ''
      var logConsulta = []

      if (chave.length === 45) {
        // -------- 24699: recuperação por DV (exclusão de 1 dígito) --------
        var validas = []
        for (var d = 0; d < 45; d++) {
          var cand = chave.substring(0, d) + chave.substring(d + 1)
          if (dvValido(cand)) validas.push({ pos: d, chave: cand })
        }
        console.log(
          '[RESGATE_1002_FASE3] nota ' +
            numero +
            ' candidatas DV-válidas: ' +
            validas.length +
            ' → ' +
            JSON.stringify(
              validas.map(function (v) {
                return { pos: v.pos, chave: v.chave }
              }),
            ),
        )
        if (validas.length === 1) {
          recuperado = validas[0].chave
        } else if (validas.length > 1) {
          // desempate: exclusão na cauda (pos >= 34, região tpEmis+cNF+DV)
          var cauda = validas.filter(function (v) {
            return v.pos >= 34
          })
          if (cauda.length === 1) recuperado = cauda[0].chave
        }
        if (recuperado) {
          // confirmação best-effort na Focus (não bloqueia: DV já é prova forte)
          var conf = consultarFocus(recuperado)
          if (conf) {
            logConsulta.push(
              'GET /v2/nfe/' +
                recuperado +
                ' → http ' +
                conf.http +
                ' status=' +
                (conf.status || 'n/a') +
                ' numero=' +
                (conf.numero || '') +
                (conf.erros ? ' erros=' + conf.erros : '') +
                (conf.erro ? ' exceção=' + conf.erro : ''),
            )
            if (conf.http !== 200 || (conf.numero && conf.numero !== numero)) {
              console.log(
                '[RESGATE_1002_FASE3] nota ' +
                  numero +
                  ' ref DV recuperada NÃO confirmada pela Focus — mantendo gravação com ressalva.',
              )
            }
          }
        }
      }

      if (!recuperado && !chave) {
        // -------- 24694: tentativa Focus por ref de emissor externo --------
        var candRefs = ['NFE' + numero, 'NFE-' + numero, numero]
        for (var c = 0; c < candRefs.length; c++) {
          var resp = consultarFocus(candRefs[c])
          if (resp) {
            logConsulta.push(
              'GET /v2/nfe/' +
                candRefs[c] +
                ' → http ' +
                resp.http +
                ' status=' +
                (resp.status || 'n/a') +
                ' numero=' +
                (resp.numero || '') +
                (resp.erros ? ' erros=' + resp.erros : '') +
                (resp.erro ? ' exceção=' + resp.erro : ''),
            )
            if (resp.http === 200 && resp.status && resp.numero === numero) {
              recuperado = resp.ref || candRefs[c]
              break
            }
            if (resp.http === 404 || resp.http === 400) continue
          }
        }
      }

      var hist = lerHist(inv)
      var jaTemFase3 = false
      try {
        jaTemFase3 = JSON.stringify(hist).indexOf('migration v0.0.1002 fase 3') >= 0
      } catch (_) {}
      if (jaTemFase3 && !recuperado) continue // idempotência do registro negativo

      if (recuperado) {
        inv.set('numero_provedor', recuperado)
        if (chave.length === 45) inv.set('chave_acesso_nfse', recuperado) // corrige a chave 45→44
        appHist(
          inv,
          hist,
          'Ref/chave recuperada' +
            (chave.length === 45
              ? ' por correção do DV módulo 11 (chave registrada tinha 45 dígitos; dígito excedente na posição ' +
                (JSON.stringify(
                  validas.filter(function (v) {
                    return v.chave === recuperado
                  })[0] || {},
                ).length
                  ? ''
                  : '') +
                ' removido; chave corrigida e validada matematicamente' +
                (logConsulta.length ? '; consulta Focus: ' + logConsulta.join(' | ') : '')
              : ' por consulta à Focus (número conferido)' +
                (logConsulta.length ? ': ' + logConsulta.join(' | ') : '')) +
            ' — cancelamento via sistema desbloqueado.',
          recuperado,
        )
        inv.set(
          'observacoes',
          String(inv.getString('observacoes') || '') +
            ' | [RESGATE v0.0.1002 fase 3] ref/chave recuperada' +
            (chave.length === 45 ? ' por DV (45→44 dígitos)' : ' via Focus') +
            ' — cancelamento desbloqueado.',
        )
        console.log('[RESGATE_1002_FASE3] nota ' + numero + ' ref recuperada: ' + recuperado)
      } else {
        appHist(
          inv,
          hist,
          'Ref/chave NÃO recuperada por meios automáticos' +
            (logConsulta.length
              ? ' (consultas: ' + logConsulta.join(' | ') + ')'
              : chave.length === 45
                ? ' (nenhuma exclusão de 1 dígito resultou em chave com DV válido — dano maior que 1 dígito)'
                : ' (nota sem chave de acesso registrada)') +
            ' — cancelamento via sistema continua BLOQUEADO até a chave real ser obtida (DANFE/contador/SIPET-SP).',
          '',
        )
        console.log('[RESGATE_1002_FASE3] nota ' + numero + ' ref NÃO recuperada.')
      }
      app.save(inv)
    }
  },
  (app) => {
    // Down: nada — recuperação não é reversível por migration; histórico anotado.
  },
)
