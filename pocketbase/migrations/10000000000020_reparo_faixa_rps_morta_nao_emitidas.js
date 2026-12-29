/// <reference path="../pb_data/types.d.ts" />
// =====================================================================
// v20 — REPARO DE FAIXA DE RPS MORTA (1600–1699) EM FATURAS NÃO EMITIDAS
// =====================================================================
// A fatura REC-0176 (id vcz7oqu8wi1czaa, contrato CON-025, criada 29/12
// 00:39) nasceu com numero_rps=1692 / serie_rps=1 — número da série RPS
// VELHA (faixa 1600–1699 queimada no provedor) → SEFAZ rejeitou com E0041
// "DPS duplicada" (ref REC0176_SRV_my7zb6pa). A REC-0174 já foi reparada
// pela migration 10000000000019; este reparo cobre TODAS as faturas NÃO
// emitidas que ainda carreguem reserva da faixa morta.
//
// REGRA (decisão do usuário, 29/12):
//   - Alvo: faturas com numero_rps entre 1600 e 1699 SEM número de NFS-e
//     atribuído (numero_nfse vazio) e NÃO autorizadas no provedor
//     (status_servico != "Autorizada") — ou seja, a reserva do número morto
//     não corresponde a documento em valor.
//   - Ação: numero_rps -> 0 (a próxima emissão reserva o próximo número
//     livre pelo caminho correto — lib_numeracao_dps.js,
//     fiscal_settings.proximo_numero_nfse). A reserva do contador
//     (proximo_numero_nfse = 96, ajuste manual) NÃO é tocada.
//   - INTOCADAS: faturas autorizadas/Pagas/Emitidas com nota em valor
//     (REC-171, REC-170-SRV, REC-0125, REC-110 etc.) e o contador
//     fiscal_settings.proximo_numero_nfse (= 96).
//   - Cada id alterado é lido de volta (readback) e logado SEM truncar.
// =====================================================================

migrate(
  (app) => {
    var log = []
    var col = app.findCollectionByNameOrId('invoices')

    var alvos = []
    try {
      alvos = app.findRecordsByFilter(
        col,
        'numero_rps >= 1600 && numero_rps <= 1699 && status_servico != "Autorizada"',
        'created',
        200,
        0,
      )
    } catch (errBusca) {
      console.error(
        '[REPARO_FAIXA_RPS] falha ao buscar alvos: ' +
          String(errBusca && errBusca.message ? errBusca.message : errBusca),
      )
    }

    log.push('[REPARO_FAIXA_RPS] candidatos encontrados na faixa 1600-1699: ' + alvos.length)

    var alteradas = 0
    for (var i = 0; i < alvos.length; i++) {
      var inv = alvos[i]

      var antesRps = 0
      try {
        antesRps = inv.getInt('numero_rps') || 0
      } catch (_) {
        antesRps = 0
      }
      var antesSerie = ''
      try {
        antesSerie = String(inv.getString('serie_rps') || '')
      } catch (_) {
        antesSerie = ''
      }
      var ref = ''
      try {
        ref = String(inv.getString('numero_provedor') || '')
      } catch (_) {
        ref = ''
      }
      var fatura = ''
      try {
        fatura = String(inv.getString('numero') || '')
      } catch (_) {
        fatura = ''
      }
      var statusServ = ''
      try {
        statusServ = String(inv.getString('status_servico') || '')
      } catch (_) {
        statusServ = ''
      }

      // Proteção adicional dentro do loop: nunca tocar fatura AUTORIZADA,
      // nem fatura com número de NFS-e já atribuído (nota em valor).
      var numeroNfse = ''
      try {
        numeroNfse = String(inv.getString('numero_nfse') || '')
      } catch (_) {
        numeroNfse = ''
      }
      if (statusServ === 'Autorizada' || numeroNfse !== '') {
        log.push(
          '[REPARO_FAIXA_RPS] PULADA (nota em valor): ' +
            fatura +
            ' | id=' +
            inv.id +
            ' | ref=' +
            ref +
            ' | numero_rps=' +
            antesRps +
            ' | numero_nfse=' +
            numeroNfse +
            ' | status_servico=' +
            statusServ +
            ' — intocada.',
        )
        continue
      }

      try {
        inv.set('numero_rps', 0)
        // historico_status é campo json: só persiste como string serializada
        // (quirk JSVM — objeto/bytes Go corrompem o campo).
        var hist = []
        try {
          hist = JSON.parse(String(inv.getString('historico_status') || '[]')) || []
        } catch (_) {
          hist = []
        }
        if (!Array.isArray(hist)) hist = []
        hist.push({
          data: new Date().toISOString(),
          usuario: 'migration_v20',
          status_anterior: String(inv.getString('status') || ''),
          novo_status: String(inv.getString('status') || ''),
          motivo:
            'Reparo faixa RPS morta: reserva ' +
            antesRps +
            ' (serie ' +
            antesSerie +
            ', faixa 1600-1699 queimada — E0041 DPS duplicada) limpa. Nova tentativa reservara o proximo numero livre pelo contador DPS (fiscal_settings.proximo_numero_nfse). Ref ' +
            ref +
            ' preservada.',
        })
        inv.set('historico_status', JSON.stringify(hist))
        app.save(inv)
        alteradas++

        // READBACK: relê do banco o valor efetivamente persistido.
        var depois = null
        try {
          depois = app.findRecordById(col, inv.id)
        } catch (_) {
          depois = null
        }
        var rpsDepois = depois ? String(depois.getString('numero_rps')) : '(leitura falhou)'
        log.push(
          '[REPARO_FAIXA_RPS] ALTERADA: ' +
            fatura +
            ' | id=' +
            inv.id +
            ' | ref=' +
            ref +
            ' | numero_rps ' +
            antesRps +
            ' -> ' +
            rpsDepois +
            ' (serie ' +
            antesSerie +
            ' mantida) | status=' +
            String(inv.getString('status') || '') +
            ' | status_servico=' +
            statusServ,
        )
      } catch (errSave) {
        log.push(
          '[REPARO_FAIXA_RPS] ERRO ao salvar ' +
            fatura +
            ' (id=' +
            inv.id +
            '): ' +
            String(errSave && errSave.message ? errSave.message : errSave),
        )
      }
    }

    log.push(
      '[REPARO_FAIXA_RPS] total alteradas: ' + alteradas + ' de ' + alvos.length + ' candidatos',
    )

    // Prova do contador: fiscal_settings.proximo_numero_nfse deve seguir 96.
    try {
      var fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
      if (fs) {
        log.push(
          '[REPARO_FAIXA_RPS] contador fiscal_settings.proximo_numero_nfse (intocado): ' +
            String(fs.getInt('proximo_numero_nfse')),
        )
      }
    } catch (errFs) {
      log.push('[REPARO_FAIXA_RPS] (leitura fiscal_settings falhou: ' + String(errFs) + ')')
    }

    // Log legível via db_query na coleção precedente (best-effort, sem quebrar).
    try {
      var logCol = app.findCollectionByNameOrId('tmp_migration_log_v55')
      var rec = new Record(logCol)
      rec.set('migration', '10000000000020_reparo_faixa_rps_morta_nao_emitidas')
      rec.set('tag', '[REPARO_FAIXA_RPS]')
      rec.set('conteudo', JSON.stringify(log, null, 2))
      app.save(rec)
    } catch (e) {
      console.log('[REPARO_FAIXA_RPS] (log colecao indisponivel: ' + e + ')')
    }
    console.log('[REPARO_FAIXA_RPS] ' + JSON.stringify(log))
  },
  (app) => {
    // rollback: no-op (reparo de dados pontual; não recria as reservas erradas)
  },
)
