// pocketbase/migrations/1741500048_add_multi_employee_labor_cost_fields.js
migrate(
  (app) => {
    const colCostEntries = app.findCollectionByNameOrId('project_cost_entries')

    // 1. Campo JSON para armazenar múltiplos colaboradores, dias e detalhamento da fórmula
    if (!colCostEntries.fields.getByName('equipe_json')) {
      colCostEntries.fields.add(
        new JSONField({
          name: 'equipe_json',
        }),
      )
    }

    // 2. Percentual ou taxa de encargos médios utilizada no cálculo
    if (!colCostEntries.fields.getByName('taxa_encargos_percentual')) {
      colCostEntries.fields.add(
        new NumberField({
          name: 'taxa_encargos_percentual',
        }),
      )
    }

    // 3. Custo total de combustível/deslocamento calculado
    if (!colCostEntries.fields.getByName('custo_combustivel_total')) {
      colCostEntries.fields.add(
        new NumberField({
          name: 'custo_combustivel_total',
        }),
      )
    }

    // 4. Distância média estimada de ida e volta (km)
    if (!colCostEntries.fields.getByName('distancia_km_total')) {
      colCostEntries.fields.add(
        new NumberField({
          name: 'distancia_km_total',
        }),
      )
    }

    app.save(colCostEntries)
  },
  (app) => {
    const colCostEntries = app.findCollectionByNameOrId('project_cost_entries')

    if (colCostEntries.fields.getByName('distancia_km_total')) {
      colCostEntries.fields.removeByName('distancia_km_total')
    }
    if (colCostEntries.fields.getByName('custo_combustivel_total')) {
      colCostEntries.fields.removeByName('custo_combustivel_total')
    }
    if (colCostEntries.fields.getByName('taxa_encargos_percentual')) {
      colCostEntries.fields.removeByName('taxa_encargos_percentual')
    }
    if (colCostEntries.fields.getByName('equipe_json')) {
      colCostEntries.fields.removeByName('equipe_json')
    }

    app.save(colCostEntries)
  },
)
