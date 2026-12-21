/// <reference path="../pb_data/types.d.ts" />

// Corrige o espelho de status da NFS-e de serviço da REC-161.
// A filha REC161_SRV (id zghfsuvlxlmk6io) ficou com status_servico='Erro' embora
// a NFS-e DPS 95 esteja autorizada na Focus NFe. Atualiza apenas esse registro,
// só se ainda estiver em 'Erro' e com o ref esperado. Idempotente.
migrate(
  (app) => {
    let record
    try {
      record = app.findRecordById('invoices', 'zghfsuvlxlmk6io')
    } catch (_) {
      return
    }
    if (record.getString('numero_provedor') !== 'REC161_SRV_mxx5dbfb') return
    if (record.getString('status_servico') !== 'Erro') return
    record.set('status_servico', 'Autorizada')
    app.save(record)
  },
  (app) => {
    let record
    try {
      record = app.findRecordById('invoices', 'zghfsuvlxlmk6io')
    } catch (_) {
      return
    }
    if (record.getString('status_servico') !== 'Autorizada') return
    record.set('status_servico', 'Erro')
    app.save(record)
  },
)
