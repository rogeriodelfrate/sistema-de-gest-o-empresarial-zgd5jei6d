/// <reference path="../pb_data/types.d.ts" />
// =====================================================================
// v19 — REPARO REC-0174 (id wxv8s9m8b2gsmqr)
// =====================================================================
// A emissão recorrente (fonte VELHA de numeração) criou a REC-0174 com
// numero_rps=1692 / serie_rps=1 — número já usado no passado na série RPS
// velha → SEFAZ rejeitou com E0041 "DPS duplicada" (ref REC0174_SRV_my7uhij1).
//
// Este reparo LIMPA a reserva (numero_rps -> 0), mantendo ref, histórico e
// demais campos. A próxima tentativa de emissão reservará o próximo número
// livre pelo caminho correto: lib_numeracao_dps.js —
// fiscal_settings.proximo_numero_nfse = 96 (ajuste manual de 25/12).
//
// Regras respeitadas: REC-171 e REC-170-SRV intocadas; nada transmite
// automaticamente (emissão segue SEMPRE manual).
// =====================================================================

migrate(
  (app) => {
    var log = []
    var col = app.findCollectionByNameOrId('invoices')
    var inv = null
    try {
      inv = app.findRecordById(col, 'wxv8s9m8b2gsmqr')
    } catch (_) {
      inv = null
    }

    if (!inv) {
      log.push('[REC0174_REPARO] fatura wxv8s9m8b2gsmqr NAO encontrada — nada a fazer')
    } else {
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

      if (antesRps === 1692) {
        // Limpa APENAS a reserva do número (série velha, E0041).
        inv.set('numero_rps', 0)
        // historico_status é campo json: só persiste como string serializada.
        var hist = []
        try {
          hist = JSON.parse(String(inv.getString('historico_status') || '[]')) || []
        } catch (_) {
          hist = []
        }
        if (!Array.isArray(hist)) hist = []
        hist.push({
          data: new Date().toISOString(),
          usuario: 'migration_v19',
          status_anterior: String(inv.getString('status') || ''),
          novo_status: String(inv.getString('status') || ''),
          motivo:
            'Reparo numeracao: reserva RPS ' +
            antesRps +
            ' (serie ' +
            antesSerie +
            ', ja usada — E0041 DPS duplicada) limpa. Nova tentativa reservara o proximo numero livre pelo contador DPS (fiscal_settings.proximo_numero_nfse). Ref ' +
            ref +
            ' preservada.',
        })
        inv.set('historico_status', JSON.stringify(hist))
        app.save(inv)
        log.push(
          '[REC0174_REPARO] numero_rps ' +
            antesRps +
            ' -> 0 (serie ' +
            antesSerie +
            ' mantida); ref preservada: ' +
            ref,
        )
        log.push(
          '[REC0174_REPARO] status mantido: ' +
            String(inv.getString('status') || '') +
            ' / status_servico: ' +
            String(inv.getString('status_servico') || ''),
        )
      } else if (antesRps === 0) {
        log.push('[REC0174_REPARO] numero_rps ja limpo (0) — idempotente')
      } else {
        log.push(
          '[REC0174_REPARO] numero_rps inesperado (' +
            antesRps +
            ', esperado 1692) — NAO alterado; reparo requer revisao manual',
        )
      }
    }

    // Log legível via db_query na coleção precedente (best-effort, sem quebrar).
    try {
      var logCol = app.findCollectionByNameOrId('tmp_migration_log_v55')
      var rec = new Record(logCol)
      rec.set('migration', '10000000000019_reparo_rec0174_limpa_reserva_rps')
      rec.set('tag', '[REC0174_REPARO]')
      rec.set('conteudo', JSON.stringify(log, null, 2))
      app.save(rec)
    } catch (e) {
      console.log('[REC0174_REPARO] (log colecao indisponivel: ' + e + ')')
    }
    console.log('[REC0174_REPARO] ' + JSON.stringify(log))
  },
  (app) => {
    // rollback: no-op (reparo de dados pontual; não recria a reserva errada)
  },
)
