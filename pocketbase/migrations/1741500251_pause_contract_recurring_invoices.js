// pocketbase/migrations/1741500251_pause_contract_recurring_invoices.js
//
// PAUSA DEFINITIVA do cron 'contract_recurring_invoices'.
//
// Contexto: o rodava a CADA HORA ('@hourly') e criava em cada execução um lote
// de faturas Rascunho (REC-0239, REC-0240, ...) para os mesmos contratos, sem
// guard de idempotência — o usuário pediu que fosse DESLIGADO.
//
// Mecanismo da plataforma (Skip Cloud / PocketBase): uma linha em _cron_settings
// com job=<id> e disabled=true pausa o job no scheduler — o cronAdd continua
// registrado no código (sem quebrar os outros crons do mesmo arquivo), mas deixa
// de disparar. Isso sobrevive a novos deploys, pois a coleção é da instância.
//
// PARA REATIVAR NO FUTURO COM SEGURANÇA (não implementado — decisão do usuário):
//  1. Corrigir o schedule no hook para MENSAL ('0 6 1 * *', não @hourly);
//  2. Adicionar guard de idempotência ANTES de criar fatura: buscar faturas
//     existentes de mesmo contrato_id na MESMA competência (mês/ano de
//     data_emissao) e PULAR se já houver (evita REC-0239..245 duplicados);
//  3. Remover/alterar esta linha _cron_settings para disabled=false.
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('_cron_settings')
    const existing = app.findRecordsByFilter(
      '_cron_settings',
      "job='contract_recurring_invoices'",
      '',
      10,
      0,
    )
    if (existing.length > 0) {
      const rec = existing[0]
      rec.set('disabled', true)
      app.save(rec)
    } else {
      const rec = new Record(col)
      rec.set('job', 'contract_recurring_invoices')
      rec.set('disabled', true)
      app.save(rec)
    }
  },
  (app) => {
    const existing = app.findRecordsByFilter(
      '_cron_settings',
      "job='contract_recurring_invoices'",
      '',
      10,
      0,
    )
    for (let i = 0; i < existing.length; i++) app.delete(existing[i])
  },
)
