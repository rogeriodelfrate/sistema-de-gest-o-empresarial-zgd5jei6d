/// <reference path="../pb_data/types.d.ts" />
//
// v0.0.865 — Peça 1: verificação de níveis de óleo e líquido do radiador no
// abastecimento (módulo Frota). Campos novos em vehicle_refuelings:
//   - nivel_oleo: select 'ok' | 'necessita_completar' | 'critico'
//   - nivel_radiador: idem
//   - fluidos_resolvido: bool — marcação de "Concluído" no pop vermelho
//     (necessária para liberar o salvamento quando algo foi marcado crítico)
// Idempotente e sem hooks. Nada fiscal é tocado.
migrate(
  (app) => {
    const TAG = 'REFUELING-NIVEIS-FLUIDOS'
    const col = app.findCollectionByNameOrId('vehicle_refuelings')

    if (!col.fields.getByName('nivel_oleo')) {
      col.fields.add(
        new SelectField({
          name: 'nivel_oleo',
          values: ['ok', 'necessita_completar', 'critico'],
          maxSelect: 1,
        }),
      )
      console.log(TAG + " campo select 'nivel_oleo' adicionado.")
    }

    if (!col.fields.getByName('nivel_radiador')) {
      col.fields.add(
        new SelectField({
          name: 'nivel_radiador',
          values: ['ok', 'necessita_completar', 'critico'],
          maxSelect: 1,
        }),
      )
      console.log(TAG + " campo select 'nivel_radiador' adicionado.")
    }

    if (!col.fields.getByName('fluidos_resolvido')) {
      col.fields.add(new BoolField({ name: 'fluidos_resolvido' }))
      console.log(TAG + " campo bool 'fluidos_resolvido' adicionado.")
    }

    app.save(col)
    console.log(TAG + ' concluído (idempotente).')
  },
  (app) => {
    // down: nada — o contrato final é o vigente
  },
)
