// pocketbase/migrations/1741500300_realign_fiscal_counters.js
// Migração idempotente:
// 1. Garante campo ultimo_numero_nfse_oficial em fiscal_settings para separar DPS de Número Oficial Nacional
// 2. Realinha contadores de NFS-e: DPS autorizado = 8, próximo DPS = 9, número oficial nacional = 9
// 3. Garante contadores de NF-e: última autorizada = 246702, próxima = 246703

migrate(
  (app) => {
    const fiscalSettings = app.findCollectionByNameOrId('fiscal_settings')

    if (!fiscalSettings.fields.getByName('ultimo_numero_nfse_oficial')) {
      fiscalSettings.fields.add(
        new NumberField({
          name: 'ultimo_numero_nfse_oficial',
          required: false,
        }),
      )
      app.save(fiscalSettings)
    }

    try {
      const fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
      if (fs) {
        // Realinhamento NFS-e Nacional (DPS 8 gerou a nota oficial 9)
        fs.set('ultimo_numero_nfse_autorizado', 8)
        fs.set('proximo_numero_nfse', 9)
        fs.set('ultimo_numero_nfse_oficial', 9)

        // Garantir NF-e (246701 e 246702 autorizadas)
        const curNfe = fs.getInt('ultimo_numero_nfe_autorizado') || 0
        if (curNfe < 246702) {
          fs.set('ultimo_numero_nfe_autorizado', 246702)
        }
        const curProxNfe = fs.getInt('proximo_numero_nfe') || 1
        if (curProxNfe <= 246702) {
          fs.set('proximo_numero_nfe', 246703)
        }

        app.save(fs)
        console.log(
          '[migration 1741500300] fiscal_settings realinhado com sucesso: DPS 8 (prox 9), NFS-e oficial 9, NF-e 246702 (prox 246703)',
        )
      }
    } catch (err) {
      console.warn(
        '[migration 1741500300] Aviso ao atualizar registro singleton fiscal_settings:',
        err,
      )
    }
  },
  (app) => {
    // Reversão segura
  },
)
