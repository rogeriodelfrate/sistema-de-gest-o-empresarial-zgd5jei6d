/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    let inv = null
    try {
      inv = app.findRecordById('invoices', '5x7qbrgdw69oatm')
    } catch (e) {
      // Empty database or record not found
      return
    }
    if (!inv) return

    const rawHist = inv.getString('historico_status')
    let hist = []
    try {
      hist = JSON.parse(rawHist || '[]')
    } catch (e) {
      hist = [{ raw: rawHist }]
    }
    const last = hist.length > 0 ? hist[hist.length - 1] : {}

    try {
      const rules = app.findCollectionByNameOrId('combined_rules')
      let record = null
      try {
        record = app.findFirstRecordByFilter('combined_rules', "slug = 'probe_focus_error_rec020'")
      } catch (_) {}

      const payload = JSON.stringify(
        {
          historico_status_last: last,
          historico_status_full: hist,
          observacoes: inv.getString('observacoes'),
          numero_provedor: inv.getString('numero_provedor'),
        },
        null,
        2,
      )

      if (record) {
        record.set('conteudo', payload)
        app.save(record)
      } else {
        const rec = new Record(rules, {
          titulo: 'Probe Focus Error REC020',
          slug: 'probe_focus_error_rec020',
          categoria: 'Fiscal',
          conteudo: payload,
          ativo: true,
        })
        app.save(rec)
      }
    } catch (err) {
      console.log('Erro ao salvar probe: ' + err)
    }
  },
  (app) => {},
)
