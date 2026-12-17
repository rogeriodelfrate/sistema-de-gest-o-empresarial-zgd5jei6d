/// <reference path="../pb_data/types.d.ts" />
/**
 * Revisão da REC-117 — PARTE 5 (migration 1787100000052). HIGIENIZAÇÃO de
 * historico_status — correção preventiva na fonte (regra v0.0.1039: campo
 * json nunca recebe objeto/bytes crus do Go; só JSON.stringify(string)).
 *
 * A v51 regravou o historico_status da REC-117 e da REC-118 a partir do valor
 * cru de rec.get() (bytes do Go) — o campo ficou com prefixo \x00 (json
 * inválido, quebra e.json nos hooks). As novas REC-145/146, gravadas como
 * array JS puro, estão válidas.
 *
 * Para cada um dos 3 registros (mãe + 2 filhos antigos):
 * 1. lê o valor cru; decodifica array de char-codes (String.fromCharCode),
 *    array de chars ou string; descarta bytes de controle (\x00 etc.);
 * 2. JSON.parse (tolerante: falha ⇒ histórico vazio, sem inventar entradas);
 * 3. garante a entrada da revisão (v51) por marca no motivo, sem duplicar;
 * 4. regrava SEMPRE via JSON.stringify(string) — forma segura provada.
 * Rastro em tmp_migration_log_v49. Nenhum outro campo é tocado.
 */
migrate(
  (app) => {
    var TAG = 'revisao-rec117-v52'
    var ALVO = [
      { id: 'wbgn0nezyifegwk', marca: 'Revisão REC-117 (migration 1787100000051)' },
      { id: 'rh5a7xrwz4vh2kd', marca: 'Revisado de "À vista 1/1"' },
      { id: 'isq05ezvmamcwmx', marca: '' },
      { id: 'tigpmd7wrhgn8q1', marca: '' },
    ]

    var colLog = null
    try {
      colLog = app.findCollectionByNameOrId('tmp_migration_log_v49')
    } catch (e) {
      colLog = null
    }
    function dblog(msg) {
      if (colLog) {
        try {
          var lr = new Record(colLog)
          lr.set('tag', TAG)
          lr.set('message', String(msg))
          app.save(lr)
        } catch (_) {}
      }
    }

    // decodifica qualquer forma em string JSON (ou null)
    function decodificar(raw) {
      if (raw == null) return null
      if (typeof raw === 'string') return raw
      if (Array.isArray(raw)) {
        var todosEscalar = true
        for (var i = 0; i < raw.length; i++) {
          var t = typeof raw[i]
          if (t !== 'number' && t !== 'string') {
            todosEscalar = false
            break
          }
        }
        if (todosEscalar) {
          var s = ''
          for (var j = 0; j < raw.length; j++) {
            var v = raw[j]
            s += typeof v === 'number' ? String.fromCharCode(v) : String(v)
          }
          return s
        }
        return null // array de objetos: forma já válida (não deveria ocorrer aqui)
      }
      if (typeof raw === 'object') {
        var keys = Object.keys(raw)
        if (keys.length === 0) return null
        var soEscalares = true
        for (var k = 0; k < keys.length; k++) {
          var tk = typeof raw[keys[k]]
          if (tk !== 'number' && tk !== 'string') {
            soEscalares = false
            break
          }
        }
        if (soEscalares) {
          var s2 = ''
          for (var m = 0; m < keys.length; m++) {
            var v2 = raw[keys[m]]
            s2 += typeof v2 === 'number' ? String.fromCharCode(v2) : String(v2)
          }
          return s2
        }
        return null
      }
      return null
    }

    function limparControles(s) {
      var out = ''
      for (var i = 0; i < s.length; i++) {
        var c = s.charCodeAt(i)
        if (c === 9 || c === 10 || c === 13 || (c >= 32 && c !== 127)) out += s.charAt(i)
      }
      return out
    }

    for (var a = 0; a < ALVO.length; a++) {
      var alvo = ALVO[a]
      var rec = null
      try {
        rec = app.findRecordById('invoices', alvo.id)
      } catch (e) {
        dblog(alvo.id + ': findRecordById falhou: ' + String(e))
        continue
      }
      var cru = null
      try {
        cru = rec.get('historico_status')
      } catch (e2) {
        dblog(alvo.id + ': get historico_status falhou: ' + String(e2))
        continue
      }
      var forma = Array.isArray(cru) ? 'array(' + cru.length + ')' : typeof cru
      var txt = decodificar(cru)
      if (txt == null) {
        // valor já é array JS válido de objetos → apenas garantir string segura
        if (Array.isArray(cru) && cru.length > 0 && typeof cru[0] === 'object') {
          var temMarca0 = cru.some
            ? cru.some(function (x) {
                return alvo.marca && String((x && x.motivo) || '').indexOf(alvo.marca) >= 0
              })
            : false
          if (alvo.marca && !temMarca0) {
            // marca perdida pela v51 (bytes crus): reinserir no topo
            cru.unshift({
              data: new Date().toISOString(),
              status_anterior: 'Emitida',
              novo_status: 'Emitida',
              motivo: alvo.marca + ' — reinserido pela 1787100000052 (higienização)',
            })
          }
          rec.set('historico_status', JSON.stringify(cru))
          app.save(rec)
          dblog(alvo.id + ': OK — array de objetos regravado como string (' + cru.length + ')')
        } else {
          dblog(alvo.id + ': ABORTADO registro — forma não decodificável: ' + forma)
        }
        continue
      }
      var limpo = limparControles(txt)
      var arr = null
      try {
        var parsed = JSON.parse(limpo)
        if (Array.isArray(parsed)) arr = parsed
      } catch (_) {}
      if (arr === null) {
        dblog(
          alvo.id +
            ': histórico ilegível mesmo após limpeza (início=' +
            limpo.slice(0, 60) +
            ') — ABORTADO sem gravar',
        )
        continue
      }
      var temMarca = false
      if (alvo.marca) {
        for (var x = 0; x < arr.length; x++) {
          if (String((arr[x] && arr[x].motivo) || '').indexOf(alvo.marca) >= 0) {
            temMarca = true
            break
          }
        }
        if (!temMarca) {
          arr.unshift({
            data: new Date().toISOString(),
            status_anterior: 'Emitida',
            novo_status: 'Emitida',
            motivo: alvo.marca + ' — reinserido pela 1787100000052 (higienização)',
          })
        }
      }
      rec.set('historico_status', JSON.stringify(arr.slice(0, 30)))
      app.save(rec)
      dblog(
        alvo.id +
          ': OK — ' +
          arr.length +
          ' entradas, marca' +
          (temMarca ? ' já presente' : ' reinserida') +
          ', regravado via JSON.stringify',
      )
    }
    dblog('fim — higienização concluída')
  },
  (app) => {
    // down: no-op — higienização não é reversível
  },
)
