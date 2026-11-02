/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  // Testar chamada HTTP local ou direta para o endpoint /backend/v1/contracts/validate-routine
  // O endpoint responde na porta do PocketBase interno
  const c2 = app.findFirstRecordByData('contracts', 'numero', 'CON-002')
  const c7 = app.findFirstRecordByData('contracts', 'numero', 'CON-007')

  // Podemos usar $http.send apontando para 127.0.0.1:8090 se o PB estiver nessa porta,
  // ou simplesmente gravar o resultado de teste numa regra combinada de auditoria.
  let httpResult2 = null
  let httpResult7 = null

  try {
    const res2 = $http.send({
      url: 'http://127.0.0.1:8090/backend/v1/contracts/validate-routine',
      method: 'POST',
      body: JSON.stringify({ contrato_id: c2 ? c2.id : '' }),
      headers: { 'Content-Type': 'application/json' },
      timeout: 5,
    })
    httpResult2 = { statusCode: res2.statusCode, raw: res2.raw }
  } catch (err) {
    httpResult2 = { error: String(err) }
  }

  try {
    const res7 = $http.send({
      url: 'http://127.0.0.1:8090/backend/v1/contracts/validate-routine',
      method: 'POST',
      body: JSON.stringify({ contrato_id: c7 ? c7.id : '' }),
      headers: { 'Content-Type': 'application/json' },
      timeout: 5,
    })
    httpResult7 = { statusCode: res7.statusCode, raw: res7.raw }
  } catch (err) {
    httpResult7 = { error: String(err) }
  }

  const cr = app.findFirstRecordByData('combined_rules', 'slug', 'verificacao-online-numeracao')
  if (cr) {
    cr.set('observacao_pendente', JSON.stringify({ res2: httpResult2, res7: httpResult7 }))
    app.save(cr)
  }
})
