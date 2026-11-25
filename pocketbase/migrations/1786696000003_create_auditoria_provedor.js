// ============================================================================
// 1786696000003_create_auditoria_provedor.js
// Coleção de auditoria para consultas SOMENTE-LEITURA ao provedor de notas
// (Focus NFe). Substitui a gravação em console.log do cron temporário
// nfse_status_probe_rd (tmp_status_probe.js), cujo log era impossível de
// filtrar (ruído de route_nfe_consultar). Idempotente: cria só se a coleção
// ainda não existir. Nenhum dado de nota é alterado — a coleção só RECEBE
// resultados de leitura.
// Campos:
//   marcador    — texto único por consulta (ex.: rd_curitiba_24699_24696_24694_246701);
//                 a rota de listagem faz UPDATE pelo marcador, nunca duplica.
//   resumo      — uma linha legível por nota consultada (status real).
//   data_consulta — ISO da execução.
//   ambiente    — producao | homologacao (do fiscal_settings no momento).
//   cnpj_emitente — CNPJ do prestador usado na consulta.
//   payload_json — JSON completo da resposta do provedor (notas + listagens).
//   http_listagem_nfsen / http_listagem_nfse — statusCode das tentativas de
//                 listagem por CNPJ/período (404 conhecido neste ambiente).
// ============================================================================
migrate(
  (app) => {
    try {
      app.findCollectionByNameOrId('auditoria_provedor')
      return // já existe — idempotente
    } catch (_) {}

    const col = new Collection({
      name: 'auditoria_provedor',
      type: 'base',
      listRule: null,
      viewRule: null,
      createRule: null,
      updateRule: null,
      deleteRule: null,
      fields: [
        { name: 'marcador', type: 'text', required: true },
        { name: 'resumo', type: 'text', required: false },
        { name: 'data_consulta', type: 'text', required: false },
        { name: 'ambiente', type: 'text', required: false },
        { name: 'cnpj_emitente', type: 'text', required: false },
        { name: 'payload_json', type: 'text', required: false },
        { name: 'http_listagem_nfsen', type: 'number', required: false },
        { name: 'http_listagem_nfse', type: 'number', required: false },
      ],
    })
    app.save(col)
  },
  (app) => {
    // rollback: remove a coleção se ela foi criada por esta migration
    try {
      const col = app.findCollectionByNameOrId('auditoria_provedor')
      app.delete(col)
    } catch (_) {}
  },
)
