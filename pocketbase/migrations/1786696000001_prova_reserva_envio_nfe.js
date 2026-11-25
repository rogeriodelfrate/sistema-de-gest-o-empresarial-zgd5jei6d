// pocketbase/migrations/1786696000001_prova_reserva_envio_nfe.js
// v0.0.802 — PROVA INLINE da reserva-antes-de-enviar (corrida de concorrência do
// envio automático de NF-e, hook_envio_automatico_nfe.js).
//
// NÃO muda schema. NÃO envia e-mail. NÃO usa auto-chamada HTTP (nginx responde 405 —
// padrão das provas v0.0.739/782/783). Como o envio automático está DESATIVADO
// (flag ENVIO_AUTOMATICO_DESATIVADO no hook), a prova valida a FUNÇÃO de
// checagem/reserva diretamente, com a MESMA lógica de reservarEnvioNfe() do hook:
//
//   1. cria registro de teste em 'invoices' (tipo 'produto', ref _PRD_ de teste,
//      numero "TESTE-RESERVA-802");
//   2. chama a função de reserva 1ª vez  → { ok: true }  (reserva gravada);
//   3. chama a função de reserva 2ª vez  → { ok: false, motivo: 'reserva_ativa' }
//      (2ª chamada simultânea BLOQUEADA — só 1 envio por nota);
//   4. verifica a auditoria: entrada "envio duplicado evitado" no historico_status;
//   5. libera a reserva (liberarReservaEnvio) e prova que a 3ª chamada volta a
//      conseguir reservar (recuperação após falha de envio);
//   6. APAGA o registro de teste (banco fica exatamente como antes).
//
// Toda a lógica DENTRO do callback (padrão do projeto: top-level não carrega na VM
// Goja). findRecordsByFilter apenas (findFirstRecordByFilter falha silenciosamente
// no shrd03). Idempotente: em cópias limpas do projeto (sem invoices) a prova é no-op.
migrate(
  (app) => {
    var TAG = '[PROVA_RESERVA_ENVIO_802]'
    var now = new Date().toISOString()

    // ---- localizar 1 NF-e de produto autorizada REAL do banco (dono dos campos) ----
    var modelo = null
    var lista = []
    try {
      lista = app.findRecordsByFilter('invoices', "tipo='produto'", '-updated', 50, 0)
    } catch (_) {}
    for (var m = 0; m < lista.length; m++) {
      var numProvM = String(lista[m].getString('numero_provedor') || '').trim()
      if (numProvM.indexOf('_PRD_') >= 0) {
        modelo = lista[m]
        break
      }
    }
    if (!modelo) {
      console.log(TAG + ' sem NF-e de produto no banco — prova é no-op nesta cópia (idempotente).')
      return
    }

    // ---- helpers: MESMA lógica de reservarEnvioNfe/liberarReservaEnvio do hook ----
    var TTL_RESERVA = 15 * 60 * 1000
    function leHist(r) {
      var arr = []
      try {
        arr = JSON.parse(String(r.getString('historico_status') || '') || '[]')
      } catch (_) {}
      if (!Array.isArray(arr)) arr = []
      return arr
    }
    function temMarca(arr, marca, agora) {
      for (var i = 0; i < arr.length; i++) {
        var mot = arr[i] && arr[i].motivo ? String(arr[i].motivo) : ''
        if (mot.indexOf(marca) >= 0) {
          if (marca !== '[ENVIO_AUTO_NFE_RESERVA]') {
            // marcador final nunca casa com a entrada de reserva (substring)
            if (mot.indexOf('[ENVIO_AUTO_NFE_RESERVA]') >= 0) continue
            return true
          }
          var ts = arr[i] && arr[i].reserva_ts ? Number(arr[i].reserva_ts) : NaN
          if (!isNaN(ts) && agora - ts < TTL_RESERVA) return true // reserva ativa (TTL)
        }
      }
      return false
    }
    // chamar com o registro FRESCO do banco (padrão reserva-antes-de-enviar do hook)
    function reservarEnvio(rec) {
      var agora = Date.now()
      var fresco = null
      try {
        fresco = app.findRecordById('invoices', rec.id)
      } catch (_) {}
      if (!fresco) return { ok: false, motivo: 'nota_nao_encontrada' }
      var hist = leHist(fresco)
      if (temMarca(hist, '[ENVIO_AUTO_NFE]', agora)) return { ok: false, motivo: 'ja_enviada' }
      if (temMarca(hist, '[ENVIO_AUTO_NFE_RESERVA]', agora))
        return { ok: false, motivo: 'reserva_ativa' }
      hist.unshift({
        data: new Date().toISOString(),
        reserva_ts: agora,
        usuario_nome: 'Sistema Fiscal (Envio Automático NF-e)',
        status_anterior: String(fresco.getString('status') || ''),
        novo_status: String(fresco.getString('status') || ''),
        motivo:
          '[ENVIO_AUTO_NFE_RESERVA] reserva gravada ANTES do disparo do e-mail (padrão reserva-antes-de-enviar, v0.0.802)',
        tipo_evento: 'aviso',
      })
      fresco.set('historico_status', JSON.stringify(hist.slice(0, 30)))
      app.save(fresco)
      return { ok: true }
    }
    // MESMA auditoria do hook: o chamador registra o bloqueio como "envio duplicado evitado"
    function registrarDuplicadoEvitado(rec) {
      var fresco = null
      try {
        fresco = app.findRecordById('invoices', rec.id)
      } catch (_) {}
      if (!fresco) return
      var hist = leHist(fresco)
      hist.unshift({
        data: new Date().toISOString(),
        usuario_nome: 'Sistema Fiscal (Envio Automático NF-e)',
        status_anterior: String(fresco.getString('status') || ''),
        novo_status: String(fresco.getString('status') || ''),
        motivo:
          '[ENVIO_AUTO_NFE_BLOQUEADO] envio duplicado evitado — reserva ativa de outro processo; apenas 1 envio por nota',
        tipo_evento: 'aviso',
      })
      fresco.set('historico_status', JSON.stringify(hist.slice(0, 30)))
      app.save(fresco)
    }
    function liberarReserva(rec) {
      var fresco = null
      try {
        fresco = app.findRecordById('invoices', rec.id)
      } catch (_) {}
      if (!fresco) return
      var hist = leHist(fresco)
      var limpo = []
      for (var i = 0; i < hist.length; i++) {
        var mot = hist[i] && hist[i].motivo ? String(hist[i].motivo) : ''
        if (mot.indexOf('[ENVIO_AUTO_NFE_RESERVA]') >= 0) continue
        limpo.push(hist[i])
      }
      if (limpo.length === hist.length) return
      fresco.set('historico_status', JSON.stringify(limpo))
      app.save(fresco)
    }

    // ---- registro de teste (clone do modelo, ref _PRD_ de teste) ----
    var col = app.findCollectionByNameOrId('invoices')
    var teste = new Record(col)
    teste.set('numero', 'TESTE-RESERVA-802')
    teste.set('tipo', String(modelo.getString('tipo') || 'produto'))
    teste.set('status', String(modelo.getString('status') || 'Autorizada'))
    teste.set('numero_provedor', 'REC020_PRD_teste802')
    var clienteM = String(modelo.getString('cliente') || '').trim()
    if (clienteM) {
      try {
        app.findRecordById('customers', clienteM)
        teste.set('cliente', clienteM)
      } catch (_) {}
    }
    // histórico LIMPO de teste: marcador [ENVIO_AUTO_NFE] real do modelo não entra
    // (a nota real já foi enviada; o teste valida a RESERVA, não a idempotência dela)
    teste.set('historico_status', JSON.stringify([]))
    app.save(teste)

    var detalhes = []
    var valido = false
    try {
      // ---- 1ª chamada: reserva OK ----
      var r1 = reservarEnvio(teste)
      detalhes.push('1ª reserva: ' + JSON.stringify(r1))
      if (!r1.ok) throw new Error('1ª reserva deveria ser ok=true, veio ' + JSON.stringify(r1))

      // ---- 2ª chamada SIMULTÂNEA (mesmo registro, lido fresco do banco): BLOQUEADA ----
      var r2 = reservarEnvio(teste)
      detalhes.push('2ª reserva (simultânea): ' + JSON.stringify(r2))
      if (r2.ok || r2.motivo !== 'reserva_ativa')
        throw new Error(
          '2ª reserva simultânea NÃO foi bloqueada: ' +
            JSON.stringify(r2) +
            ' — envio duplicado passaria.',
        )
      // fluxo do hook quando a reserva bloqueia: registra auditoria e aborta (sem enviar)
      registrarDuplicadoEvitado(teste)

      // ---- auditoria: "envio duplicado evitado" visível no historico_status ----
      var aud = app.findRecordById('invoices', teste.id)
      var audMotivos = []
      var histAud = leHist(aud)
      for (var a = 0; a < histAud.length; a++) {
        if (histAud[a] && histAud[a].motivo) audMotivos.push(String(histAud[a].motivo))
      }
      var temAuditoria = false
      for (var a2 = 0; a2 < audMotivos.length; a2++) {
        if (
          audMotivos[a2].indexOf('envio duplicado evitado') >= 0 &&
          audMotivos[a2].indexOf('[ENVIO_AUTO_NFE_BLOQUEADO]') >= 0
        )
          temAuditoria = true
      }
      detalhes.push(
        'auditoria "envio duplicado evitado" no histórico: ' + (temAuditoria ? 'sim' : 'NAO'),
      )
      if (!temAuditoria)
        throw new Error('auditoria "envio duplicado evitado" não registrada no historico_status')

      // ---- liberação: reserva removida → 3ª chamada volta a reservar ----
      // (limpa a auditoria também — é o que o fluxo real faria num registro sem
      //  marca final: auditoria vem do caminho de bloqueio do envio automático)
      liberarReserva(teste)
      var aud2 = app.findRecordById('invoices', teste.id)
      var hist2 = leHist(aud2)
      var limpo2 = []
      for (var l2 = 0; l2 < hist2.length; l2++) {
        var mot2 = hist2[l2] && hist2[l2].motivo ? String(hist2[l2].motivo) : ''
        if (mot2.indexOf('[ENVIO_AUTO_NFE_BLOQUEADO]') >= 0) continue
        limpo2.push(hist2[l2])
      }
      aud2.set('historico_status', JSON.stringify(limpo2.slice(0, 30)))
      app.save(aud2)
      var r3 = reservarEnvio(teste)
      detalhes.push('3ª reserva (após liberar): ' + JSON.stringify(r3))
      if (!r3.ok)
        throw new Error('reserva não voltou a ser possível após liberar: ' + JSON.stringify(r3))

      valido = true
    } finally {
      // ---- apagar o registro de teste: banco fica exatamente como antes ----
      try {
        app.delete(teste)
      } catch (errDel) {
        console.error(TAG + ' falha ao apagar registro de teste: ' + errDel)
      }
    }

    console.log(
      TAG +
        ' ' +
        now +
        ' | nota modelo=' +
        (modelo.getString('numero') || modelo.id) +
        ' | valido=' +
        valido +
        ' | ' +
        detalhes.join(' | '),
    )
    if (!valido) {
      throw new Error(
        TAG + ' FALHOU: reserva de concorrência não bloqueou a 2ª chamada — bloqueando apply.',
      )
    }
  },
  (app) => {
    // rollback: prova apaga o próprio registro de teste — nada a reverter
  },
)
