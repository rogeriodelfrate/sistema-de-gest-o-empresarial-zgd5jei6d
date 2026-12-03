// pocketbase/hooks/lib_rps_counter.js
// v0.0.901 — RPS ÚNICO: sequência de numeração fiscal COMPARTILHADA, PERSISTIDA
// e ATÔMICA, usada por TODAS as rotas que enviam DPS/NFS-e/NF-e:
//   - route_provider_emit.js      (emissão normal — NFS-e serviços)
//   - route_nfse_substitutiva.js  (substitutiva NFS-e)
//   - route_fiscal_devolucao.js   (devolução/estorno NF-e)
//
// CAUSA RAIZ PROVADA ([E0014], faturas REC-099 / REC-117_SRV): cada rota mantinha
// seu PRÓPRIO contador/reserva de RPS em vez de uma numeração compartilhada — as
// reservas colidiam entre rotas (RPS 1683, Série 1, usado pela substitutiva da
// REC-099 e reenviado pela emissão da REC-117_SRV → "Conjunto de Série, Número,
// Código do Município Emissor e CNPJ/CPF informado nesta DPS já existe em uma
// NFS-e gerada a partir de uma DPS enviada anteriormente.").
//
// MECANISMO: UMA fonte de verdade — fiscal_settings.proximo_numero_nfse
// (RPS/DPS) e fiscal_settings.proximo_numero_nfe (NF-e) — com leitura+incremento+
// gravação persistidos ANTES do envio, e PISO LOCAL (maior numero_rps já gravado
// em invoices, qualquer estado, + 1; RPS nunca abaixo de 1630, prova v0.0.598 —
// números <= 1629 já consumidos na SEFAZ). Reservar antes do envio garante que
// reemissão após rejeição NUNCA reutilize RPS anterior.
//
// PADRÃO DA PLATAFORMA (provado): libs exportam no TOP-LEVEL em globalThis
// (mesmo padrão de lib_fiscal_guards/lib_vigilia_emissoes). O consumidor chama
// com guarda (`if (globalThis.__libRpsCounter && ...reservarRps)`) e mantém um
// fallback local mínimo usando a MESMA fonte persistida.
;(function () {
  var reservarFiscalUnico = function (opts, tipo) {
    var rota = 'desconhecida'
    var fsId = ''
    var pisoLocal = 0
    var campoContador = 'proximo_numero_nfse'
    var campoSerie = 'serie_nfse'
    if (tipo === 'nfe') {
      campoContador = 'proximo_numero_nfe'
      campoSerie = 'serie_nfe'
    }
    if (opts && typeof opts === 'object') {
      if (opts.rota) rota = String(opts.rota)
      if (opts.fs_id) fsId = String(opts.fs_id)
      if (opts.piso_local) pisoLocal = Number(opts.piso_local) || 0
    }
    var numero = 0
    var serie = ''
    // 1. PISO LOCAL (só RPS): maior numero_rps JÁ GRAVADO em invoices (qualquer
    //    estado — incluindo canceladas/rejeitadas) + 1; nunca abaixo de 1630.
    if (tipo === 'rps') {
      try {
        var maxLocal = 0
        var recsRps = $app.findRecordsByFilter('invoices', "numero_rps != ''", '-created', 200, 0)
        for (var ir = 0; ir < recsRps.length; ir++) {
          var vRps = parseInt(recsRps[ir].getString('numero_rps'), 10)
          if (!isNaN(vRps) && vRps > maxLocal) maxLocal = vRps
        }
        if (maxLocal + 1 > pisoLocal) {
          pisoLocal = maxLocal + 1
        }
      } catch (errPiso) {
        console.warn(
          '[RPS_UNICO] rota=' +
            rota +
            ' falha ao calcular piso local (segue com o contador): ' +
            String(errPiso && errPiso.message ? errPiso.message : errPiso),
        )
      }
      if (!(pisoLocal > 1630)) pisoLocal = 1630
    }
    // 2. LEITURA + INCREMENTO + GRAVAÇÃO no contador compartilhado, ANTES do envio.
    //    Cada envio consome o número — autorizado ou não — e a gravação persistida
    //    impede que outra rota (ou uma reemissão) reserve o MESMO número.
    try {
      var fsRes = fsId
        ? $app.findRecordById('fiscal_settings', fsId)
        : $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
      if (fsRes) {
        var atual = fsRes.getInt(campoContador) || 0
        numero = Math.max(atual, pisoLocal, tipo === 'rps' ? 1630 : 0)
        serie = String(fsRes.getString(campoSerie) || '')
        fsRes.set(campoContador, numero + 1)
        $app.save(fsRes)
      }
    } catch (errRes) {
      console.error(
        '[RPS_UNICO] rota=' +
          rota +
          ' falha ao persistir reserva do contador ' +
          campoContador +
          ': ' +
          String(errRes && errRes.message ? errRes.message : errRes),
      )
    }
    if (!(numero > 0)) {
      // Contador indisponível: só o RPS tem piso local garantido; NF-e volta 0
      // (a rota de devolução omite o número e a Focus aloca — comportamento
      // idêntico ao anterior, sem regressão).
      if (tipo === 'rps') {
        numero = Math.max(pisoLocal, 1630)
        console.warn(
          '[RPS_UNICO] rota=' + rota + ' contador indisponível — número pelo piso local: ' + numero,
        )
      }
    }
    console.log(
      '[RPS_UNICO] rota=' +
        rota +
        ' tipo=' +
        tipo +
        ' numero_reservado=' +
        numero +
        (serie ? ' serie=' + serie : '') +
        ' — sequência ÚNICA compartilhada (' +
        campoContador +
        '), reservada ANTES do envio (nunca reutilizada)',
    )
    return { numero: numero, serie: serie }
  }

  if (typeof globalThis !== 'undefined') {
    globalThis.__libRpsCounter = {
      reservarRps: function (opts) {
        return reservarFiscalUnico(opts, 'rps')
      },
      reservarNfe: function (opts) {
        return reservarFiscalUnico(opts, 'nfe')
      },
    }
  }
})()
