/// <reference path="../pb_data/types.d.ts" />
//
// v0.0.868 — Peça 2 do controle de abastecimento (módulo Frota):
//   1) vehicle_refuelings: valores (R$) de fluido de radiador e óleo de motor
//      informados no abastecimento + id da despesa operacional gerada.
//   2) vehicles: km da próxima troca de óleo + custo por km do veículo
//      (recalculado a cada nova despesa registrada).
//   3) vehicle_usage_logs: custo por km do veículo no momento do lançamento
//      e custo real do deslocamento (custo/km × km rodado no segmento).
//   4) Nova coleção vehicle_oil_changes (troca de óleo, separada do abastecimento).
//   5) in_app_notifications: novo tipo 'frota_troca_oleo' (alerta 300 km).
// Idempotente. Nada fiscal, ponto, câmera ou emissão é tocado.
migrate(
  (app) => {
    var TAG = 'PECA2-OLEO-FLUIDOS-CUSTO-KM'

    // --- 1. vehicle_refuelings: valores dos fluidos -------------------------
    var refCol = app.findCollectionByNameOrId('vehicle_refuelings')
    if (!refCol.fields.getByName('valor_oleo_motor')) {
      refCol.fields.add(new NumberField({ name: 'valor_oleo_motor', onlyInt: false }))
      console.log(TAG + " campo number 'valor_oleo_motor' adicionado.")
    }
    if (!refCol.fields.getByName('valor_fluido_radiador')) {
      refCol.fields.add(new NumberField({ name: 'valor_fluido_radiador', onlyInt: false }))
      console.log(TAG + " campo number 'valor_fluido_radiador' adicionado.")
    }
    if (!refCol.fields.getByName('despesa_fluidos_id')) {
      refCol.fields.add(new TextField({ name: 'despesa_fluidos_id' }))
      console.log(TAG + " campo text 'despesa_fluidos_id' adicionado.")
    }
    app.save(refCol)

    // --- 2. vehicles: próxima troca de óleo + custo por km ------------------
    var vehCol = app.findCollectionByNameOrId('vehicles')
    if (!vehCol.fields.getByName('km_proxima_troca_oleo')) {
      vehCol.fields.add(new NumberField({ name: 'km_proxima_troca_oleo', onlyInt: false }))
      console.log(TAG + " campo number 'km_proxima_troca_oleo' adicionado.")
    }
    if (!vehCol.fields.getByName('custo_km_atual')) {
      vehCol.fields.add(new NumberField({ name: 'custo_km_atual', onlyInt: false }))
      console.log(TAG + " campo number 'custo_km_atual' adicionado.")
    }
    if (!vehCol.fields.getByName('custo_km_atualizado_em')) {
      vehCol.fields.add(new TextField({ name: 'custo_km_atualizado_em' }))
      console.log(TAG + " campo text 'custo_km_atualizado_em' adicionado.")
    }
    app.save(vehCol)

    // --- 3. vehicle_usage_logs: custo/km histórico + custo real -------------
    var logCol = app.findCollectionByNameOrId('vehicle_usage_logs')
    if (!logCol.fields.getByName('custo_por_km_veiculo')) {
      logCol.fields.add(new NumberField({ name: 'custo_por_km_veiculo', onlyInt: false }))
      console.log(TAG + " campo number 'custo_por_km_veiculo' adicionado.")
    }
    if (!logCol.fields.getByName('custo_deslocamento_calculado')) {
      logCol.fields.add(new NumberField({ name: 'custo_deslocamento_calculado', onlyInt: false }))
      console.log(TAG + " campo number 'custo_deslocamento_calculado' adicionado.")
    }
    app.save(logCol)

    // --- 4. nova coleção vehicle_oil_changes --------------------------------
    var oilCol = null
    try {
      oilCol = app.findCollectionByNameOrId('vehicle_oil_changes')
    } catch (errFind) {
      oilCol = null
    }
    if (!oilCol) {
      oilCol = new Collection({ name: 'vehicle_oil_changes', type: 'base' })
      oilCol.fields.add(
        new RelationField({
          name: 'veiculo',
          required: true,
          collectionId: app.findCollectionByNameOrId('vehicles').id,
          maxSelect: 1,
          cascadeDelete: false,
        }),
      )
      oilCol.fields.add(
        new RelationField({
          name: 'usuario',
          required: true,
          collectionId: '_pb_users_auth_',
          maxSelect: 1,
          cascadeDelete: false,
        }),
      )
      oilCol.fields.add(new DateField({ name: 'data_hora', required: true }))
      oilCol.fields.add(new NumberField({ name: 'km', required: true, onlyInt: false }))
      oilCol.fields.add(new TextField({ name: 'marca_oleo', required: true }))
      oilCol.fields.add(new TextField({ name: 'tipo_oleo', required: true }))
      oilCol.fields.add(new NumberField({ name: 'intervalo_km', required: true, onlyInt: false }))
      oilCol.fields.add(new NumberField({ name: 'valor', onlyInt: false }))
      oilCol.fields.add(new BoolField({ name: 'reembolsavel' }))
      oilCol.fields.add(new TextField({ name: 'despesa_origem' }))
      oilCol.fields.add(new TextField({ name: 'observacoes' }))
      oilCol.fields.add(new AutodateField({ name: 'created', onCreate: true }))
      oilCol.fields.add(new AutodateField({ name: 'updated', onCreate: true, onUpdate: true }))

      oilCol.listRule = '@request.auth.id != ""'
      oilCol.viewRule = '@request.auth.id != ""'
      oilCol.createRule = '@request.auth.id != "" && @request.body.usuario = @request.auth.id'
      oilCol.updateRule = '@request.auth.id != ""'
      oilCol.deleteRule = null

      oilCol.addIndex('idx_voc_veiculo', 'veiculo', false)
      app.save(oilCol)
      console.log(TAG + " coleção 'vehicle_oil_changes' criada.")
    }

    // --- 5. in_app_notifications: tipo 'frota_troca_oleo' -------------------
    var notCol = app.findCollectionByNameOrId('in_app_notifications')
    var tipoField = notCol.fields.getByName('tipo')
    var precisaTipo = true
    if (tipoField && tipoField.values && tipoField.values.length) {
      for (var i = 0; i < tipoField.values.length; i++) {
        if (tipoField.values[i] === 'frota_troca_oleo') {
          precisaTipo = false
        }
      }
    }
    if (tipoField && precisaTipo) {
      tipoField.values.push('frota_troca_oleo')
      app.save(notCol)
      console.log(TAG + " tipo 'frota_troca_oleo' adicionado a in_app_notifications.")
    }

    console.log(TAG + ' concluído (idempotente).')
  },
  (app) => {
    // down: nada — o contrato final é o vigente
  },
)
