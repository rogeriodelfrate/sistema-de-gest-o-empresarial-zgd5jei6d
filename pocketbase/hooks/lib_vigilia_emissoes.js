// pocketbase/hooks/lib_vigilia_emissoes.js
// "VIGILIA DE EMISSOES" — VARREDURA SEM EMISSÃO (fix REC-171, v0.0.1191 → v0.0.1194).
//
// BUG CORRIGIDO: a vigília reemitia notas sozinha a cada tick de 15 min ao
// encontrar rejeição (fatura REC-171 criou DPS após DPS: my4gibpx → my4dtuk5 →
// my4ini6d → my4jq5dt → my4ojpfa → my4nh599 → my4pmaa4), sem pedido do usuário —
// risco de RPS duplicado na SEFAZ. Log em flagrante: "[VIGILIA] SUCESSO: REC-171
// reemitida e aceita pelo provedor (HTTP 200)". Versão v0.0.1191 anunciava a regra
// mas ainda tinha o caminho de reemissão ATIVO no cron (prova em produção 26/12
// 17:45). Esta versão REMOVE de vez todo o código de reemissão: sem chamarRotaEmissao,
// sem elegibilidade de retry, sem globais de emissão.
//
// REGRA PERMANENTE (sem exceção): a vigília NUNCA EMITE NADA — nem retry, nem
// reemissão, nem nota nova, nem em caminho pontual. Consulta de status NUNCA reemite.
// Primeira varredura: faturas em "Erro" apenas CONTA e LOGA (ação manual do usuário).
// Segunda varredura (poller de pendentes): apenas CONSULTA o provedor (GET .../consultar).
// Reemissão e escolha de número são SEMPRE ação EXPLÍCITA do usuário na tela
// (botão "Tentar novamente" — route_provider_emit.js).
//
// QUIRK JSVM (v0.0.833 — 830/831 falhavam com "ReferenceError: refDaFatura is not
// defined"; 832 falhou com "TypeError: Object has no member
// '__vigiliaEmissoesProcessar'" no ciclo 15:30): o callback do cron roda em pool de
// VM separado e NÃO enxerga nem o escopo da IIFE nem globais definidas em outros
// arquivos de hooks (load()/require() não existem/inválidos no Goja — provado em
// produção v0.0.582/583). REGRA DESTA VERSÃO: TODO o processamento da varredura vive
// DENTRO do corpo do callback do cronAdd (helpers aninhados, zero referência a
// escopo externo) — mesmo padrão validado de cron_invoices.js.

;(function () {
  // ===========================================================================
  // CRON — TODO o processamento vive DENTRO do callback (quirk JSVM, mesmo
  // padrão de cron_invoices.js). Helpers definidos UMA vez, fora do loop.
  // Cada fatura isolada em try/catch.
  // ===========================================================================
  cronAdd('vigilia_emissoes', '*/15 * * * *', () => {
    var inicio = new Date()
    console.log('[VIGILIA] Varredura de emissões em erro iniciada (' + inicio.toISOString() + ').')
    var emErroTotal = 0
    var autorizadasNoErro = 0
    var errosAtivos = 0
    var pendentesConsultadas = 0

    // ------- helpers aninhados (escopo do callback do cron) -------
    function refDaFaturaC(rec) {
      var raw = String(rec.getString('numero_provedor') || '')
      var parts = raw.split(';')
      for (var j = 0; j < parts.length; j++) {
        var p = parts[j].trim()
        if (p) return p
      }
      return ''
    }
    function estaAutorizadaC(rec) {
      var stSrv = String(rec.getString('status_servico') || '')
      var stPrd = String(rec.getString('status_produto') || '')
      var AUT = /autorizad|aprovad|emitid/i
      var CANC = /cancelad|inutilizad/i
      if (CANC.test(stSrv) || CANC.test(stPrd)) return true
      return AUT.test(stSrv) || AUT.test(stPrd)
    }
    // ------- fim helpers aninhados -------

    try {
      // =====================================================================
      // PRIMEIRA VARREDURA — FATURAS EM ERRO: apenas CONTA e LOGA.
      // NENHUMA emissão é disparada aqui (nem retry, nem reemissão). A decisão
      // de reemitir e de que número usar é SEMPRE manual (botão "Tentar
      // novamente" na tela → route_provider_emit.js).
      // =====================================================================
      var emErro = $app.findRecordsByFilter(
        'invoices',
        'status_servico = "Erro" || status_produto = "Erro" || status = "Erro"',
        '-updated',
        15,
        0,
      )
      emErroTotal = emErro.length
      for (var i = 0; i < emErro.length; i++) {
        var rec = emErro[i]
        var numero = rec.getString('numero') || rec.id
        if (estaAutorizadaC(rec)) {
          autorizadasNoErro++
          console.log(
            '[VIGILIA] ' +
              numero +
              ' (' +
              rec.id +
              '): status de erro desatualizado — nota já autorizada/cancelada no provedor (sem emissão).',
          )
          continue
        }
        errosAtivos++
        console.log(
          '[VIGILIA] ERRO ATIVO (sem emissão, ação MANUAL): ' +
            numero +
            ' (' +
            rec.id +
            ') ref ' +
            (refDaFaturaC(rec) || '—') +
            ' — status_servico="' +
            String(rec.getString('status_servico') || '') +
            '" status_produto="' +
            String(rec.getString('status_produto') || '') +
            '"',
        )
      }
      console.log(
        '[VIGILIA] Varredura de erros concluída SEM emitir: ' +
          emErroTotal +
          ' fatura(s) em erro (' +
          errosAtivos +
          ' erro(s) ativo(s), ' +
          autorizadasNoErro +
          ' já autorizada(s)/cancelada(s)) — reemissão é SEMPRE manual pelo botão "Tentar novamente".',
      )
    } catch (errVigilia) {
      console.error('[VIGILIA] Erro na varredura de erros: ' + String(errVigilia))
    }

    // =======================================================================
    // SEGUNDA VARREDURA — POLLER DE PENDENTES (NFS-e/NF-e assíncronas).
    // Provedor (Focus/Ambiente Nacional) responde "processando_autorizacao":
    // a fatura fica status_servico/status_produto = 'Pendente' (ou texto com
    // "processando") com numero_provedor preenchido. Aqui SÓ CONSULTAMOS o
    // provedor via rota GET /backend/v1/fiscal/nfe/{ref}/consultar
    // (route_nfe_consultar.js), que grava autorização/rejeição, número
    // oficial, chave, mãe/filha e contador fiscal. NADA é reemitido aqui.
    // Mesmo QUIRK JSVM: tudo aninhado DENTRO do callback do cron.
    // =======================================================================
    function chamarRotaConsultaC(refLocal) {
      var baseC = String($os.getenv('PB_INSTANCE_URL') || '').replace(/\/+$/, '')
      var tokC = String($os.getenv('PB_SUPERUSER_TOKEN') || '').trim()
      if (!baseC || !tokC) {
        return {
          httpStatus: 0,
          data: { ok: false, error: 'Poller: PB_INSTANCE_URL/PB_SUPERUSER_TOKEN ausentes' },
        }
      }
      try {
        var respC = $http.send({
          url: baseC + '/backend/v1/fiscal/nfe/' + encodeURIComponent(refLocal) + '/consultar',
          method: 'GET',
          headers: {
            Authorization: 'Bearer ' + tokC,
            Accept: 'application/json',
          },
          timeout: 120,
        })
        var bodyC = respC && respC.raw ? respC.raw : ''
        var dataC = null
        try {
          dataC = JSON.parse(bodyC)
        } catch (_) {
          // JSON do Go tem ordem de chaves não determinística — não confiar em
          // ordem; só strings primitivas. Resposta não-JSON vira erro textual.
          dataC = {
            ok: false,
            error: 'Resposta não-JSON da rota de consulta: ' + String(bodyC).slice(0, 300),
          }
        }
        return { httpStatus: (respC && respC.statusCode) || 0, data: dataC }
      } catch (errHttpC) {
        return {
          httpStatus: 0,
          data: { ok: false, error: 'Falha HTTP na rota de consulta: ' + String(errHttpC) },
        }
      }
    }

    try {
      var candidatos = $app.findRecordsByFilter(
        'invoices',
        'status_servico ~ "Pendente" || status_servico ~ "processando" || status_produto ~ "Pendente" || status_produto ~ "processando"',
        '-updated',
        15,
        0,
      )
      for (var p = 0; p < candidatos.length; p++) {
        try {
          var recP = candidatos[p]
          var faturaIdP = String(recP.id)
          if (estaAutorizadaC(recP)) continue
          var refP = refDaFaturaC(recP)
          if (!refP) continue
          var numeroP = recP.getString('numero') || recP.id
          console.log(
            '[POLLER Pendentes] Consultando ' +
              numeroP +
              ' (' +
              faturaIdP +
              ') ref ' +
              refP +
              ' — status_servico="' +
              String(recP.getString('status_servico') || '') +
              '" status_produto="' +
              String(recP.getString('status_produto') || '') +
              '"',
          )
          var resC = chamarRotaConsultaC(refP)
          var resumoC = ''
          var dataC2 = resC.data
          if (dataC2) {
            if (dataC2.ok === true) {
              resumoC =
                'ok=true status="' +
                String(dataC2.status_provedor || dataC2.status || '') +
                '" numero="' +
                String(dataC2.numero_nota || dataC2.numero || '') +
                '"'
            } else {
              resumoC =
                'ok=false erro="' +
                String(dataC2.error || dataC2.message || 'desconhecido').slice(0, 240) +
                '"'
            }
          } else {
            resumoC = 'corpo vazio'
          }
          console.log(
            '[POLLER Pendentes] ' + numeroP + ': HTTP ' + resC.httpStatus + ' — ' + resumoC,
          )
          pendentesConsultadas++
        } catch (errUmaP) {
          console.error(
            '[POLLER Pendentes] Erro ao processar fatura ' +
              candidatos[p].id +
              ': ' +
              String(errUmaP),
          )
        }
      }
      console.log(
        '[VIGILIA] Fim da varredura em ' +
          new Date().toISOString() +
          ': faturasEmErro=' +
          emErroTotal +
          ' errosAtivos=' +
          errosAtivos +
          ' (SEM emissão) pendentesConsultadas=' +
          pendentesConsultadas,
      )
    } catch (errPendentes) {
      console.error('[POLLER Pendentes] Erro na varredura: ' + String(errPendentes))
    }
  })
})()
