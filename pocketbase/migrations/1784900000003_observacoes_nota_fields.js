/// <reference path="../../pb_data/types.d.ts" />
// v0.0.673 — "Observações da Nota": campo observacoes_nota (text) nas três coleções
// geradoras de notas (propostas → NFS-e/NF-e, contratos → faturamento recorrente,
// ordens de serviço → NFS-e via link_os). Idempotente.
migrate(
  (app) => {
    const alvos = ['proposals', 'contracts', 'service_orders']
    for (const nome of alvos) {
      const collection = app.findCollectionByNameOrId(nome)
      if (!collection) throw new Error(`[OBS_NOTA] coleção não encontrada: ${nome}`)
      if (collection.fields.getByName('observacoes_nota')) {
        console.log(`[OBS_NOTA] ${nome}: campo observacoes_nota já existe — nada a fazer`)
        continue
      }
      collection.fields.add(new TextField({ name: 'observacoes_nota', max: 4000 }))
      app.save(collection)
      console.log(`[OBS_NOTA] ${nome}: campo observacoes_nota criado`)
    }
  },
  (app) => {
    for (const nome of ['proposals', 'contracts', 'service_orders']) {
      const collection = app.findCollectionByNameOrId(nome)
      if (!collection) continue
      const field = collection.fields.getByName('observacoes_nota')
      if (field) {
        collection.fields.removeByName('observacoes_nota')
        app.save(collection)
      }
    }
  },
)
