/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    // Backfill: concluir TODAS as NFS-e existentes em inbound_invoices paradas em "Importada" ou com manifestacao_tipo vazio
    const records = app.findRecordsByFilter(
      'inbound_invoices',
      'tipo_documento = "nfse"',
      '-created',
      1000,
    )

    let updatedCount = 0
    for (const r of records) {
      const currentManifest = r.getString('manifestacao_tipo')
      const currentStatus = r.getString('status')
      let needsUpdate = false

      if (!currentManifest || currentManifest === '') {
        r.set('manifestacao_tipo', 'concluida_dispensada')
        r.set('manifestacao_status', 'Dispensada de Manifestação SEFAZ (NFS-e de Serviço)')
        if (!r.getString('manifestacao_data')) {
          r.set('manifestacao_data', new Date().toISOString())
        }
        needsUpdate = true
      }

      if (!r.getBool('dispensa_estoque_servico')) {
        r.set('dispensa_estoque_servico', true)
        needsUpdate = true
      }

      if (!r.getBool('financeiro_auto_gerado')) {
        r.set('financeiro_auto_gerado', true)
        needsUpdate = true
      }

      if (currentStatus === 'Importada' || !currentStatus) {
        r.set('status', 'Processada sem Estoque')
        r.set('status_automacao', 'NFS-e concluída (serviço dispensado de manifestação SEFAZ)')
        needsUpdate = true
      }

      if (needsUpdate) {
        app.save(r)
        updatedCount++
      }
    }

    console.log(
      `[migration 1741500255] NFS-e backfill concluído: ${updatedCount} de ${records.length} notas atualizadas.`,
    )
  },
  (app) => {
    // Reversão no-op idempotente
  },
)
