/// <reference path="../pb_data/types.d.ts" />
/**
 * Saneia o campo json historico_envios_email da coleção proposals.
 *
 * Causa raiz do GoError "json: cannot marshal from Go types.JSONRaw: invalid
 * character '\x00' at start of value within 'historico_envios'": registros com
 * bytes JSON inválidos gravados nesse campo (erros SMTP com NUL e valores Go
 * serializados pelo JSVM). O PocketBase devolve os bytes crus, o marshal da
 * resposta do hook de envio de e-mail quebra e o usuário vê o erro no diálogo.
 *
 * Estratégia (idempotente): para cada proposal com campo não vazio, decodifica
 * de forma tolerante (bytes utf8 / string / objetos), remove caracteres de
 * controle, tenta resgatar o array de entradas (inclusive prefixo válido) e
 * regrava SEMPRE como string JSON válida. Quando não há como resgatar, limpa o
 * campo (o histórico é informativo — o envio em si não depende dele).
 */
migrate(
  (app) => {
    // Caracteres de controle inválidos dentro de JSON (mantém \n \r \t)
    var BAD = /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g

    var decodeBytes = function (bytes) {
      var clean = []
      for (var i = 0; i < bytes.length; i++) {
        if (bytes[i] !== 0) clean.push(bytes[i])
      }
      var pct = ''
      for (var j = 0; j < clean.length; j++) {
        pct += '%' + ('0' + clean[j].toString(16)).slice(-2)
      }
      return decodeURIComponent(pct)
    }

    var parseTolerante = function (s) {
      var candidatos = [s]
      var fimObj = s.lastIndexOf('}')
      if (fimObj > 0) candidatos.push(s.slice(0, fimObj + 1))
      var fimArr = s.lastIndexOf(']')
      if (fimArr > 0) candidatos.push(s.slice(0, fimArr + 1))
      for (var i = 0; i < candidatos.length; i++) {
        try {
          var v = JSON.parse(candidatos[i])
          if (Array.isArray(v)) return v
        } catch (_) {}
      }
      return null
    }

    var sanearString = function (v) {
      return typeof v === 'string' ? v.replace(BAD, '') : v
    }

    var sanearLista = function (lista) {
      var limpa = []
      for (var i = 0; i < lista.length; i++) {
        var it = lista[i]
        if (!it || typeof it !== 'object' || Array.isArray(it)) continue
        var o = {}
        var keys = Object.keys(it)
        for (var k = 0; k < keys.length; k++) {
          o[keys[k]] = sanearString(it[keys[k]])
        }
        limpa.push(o)
      }
      return limpa
    }

    var records = app.findRecordsByFilter(
      'proposals',
      "historico_envios_email != ''",
      '-created',
      0,
      0,
    )
    var corrigidos = 0
    var limpos = 0
    var erros = 0

    for (var r = 0; r < records.length; r++) {
      var rec = records[r]
      try {
        var raw = rec.get('historico_envios_email')
        var lista = null

        if (Array.isArray(raw) && raw.length > 0 && typeof raw[0] === 'number') {
          // bytes crus gravados no campo json (caso do \x00)
          try {
            lista = parseTolerante(decodeBytes(raw).replace(BAD, ''))
          } catch (_) {
            lista = null
          }
        } else if (typeof raw === 'string' && raw.trim()) {
          lista = parseTolerante(raw.replace(BAD, ''))
        } else if (Array.isArray(raw)) {
          // já veio parseado como objetos — normaliza via JSON para matar tipos Go
          try {
            lista = JSON.parse(JSON.stringify(raw))
          } catch (_) {
            lista = null
          }
        }

        if (!Array.isArray(lista)) {
          rec.set('historico_envios_email', '')
          app.save(rec)
          limpos++
          continue
        }

        var novo = JSON.stringify(sanearLista(lista))
        if (typeof raw === 'string') {
          var atual = raw
          try {
            atual = JSON.stringify(JSON.parse(raw.replace(BAD, '')))
          } catch (_) {}
          if (atual === novo) continue // já íntegro, nada a fazer
        }

        rec.set('historico_envios_email', novo)
        app.save(rec)
        corrigidos++
      } catch (errRec) {
        erros++
        console.warn(
          '[sanitize-historico-envios] falha em proposal ' +
            rec.getString('id') +
            ': ' +
            String(errRec),
        )
      }
    }

    console.log(
      '[sanitize-historico-envios] varredura: ' +
        records.length +
        ' com histórico não vazio | corrigidos=' +
        corrigidos +
        ' limpos=' +
        limpos +
        ' erros=' +
        erros,
    )
  },
  (app) => {
    // down: no-op — saneamento não é reversível (a versão anterior era inválida)
  },
)
