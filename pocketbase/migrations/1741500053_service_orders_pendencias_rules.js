/// <reference path="../pocketbase.d.ts" />

/**
 * Migration 1741500053:
 * 1. Atualiza os selectValues do campo 'status' da collection 'service_orders' para incluir 'Pendente'.
 * 2. Atualiza os selectValues do campo 'status_conclusao' para conter apenas 'Concluído sem pendências'.
 * 3. Migração de dados (idempotente): reabre toda OS que estava como 'Concluída com pendências'
 *    (status_conclusao = 'Concluído com pendências' ou variações de grafia),
 *    marcando o status como 'Pendente', limpando data_conclusao e registrando histórico de reabertura em observações.
 *
 * NOTA: Executa SQL direto via app.db().newQuery(...).execute() para atualizar as linhas
 * sem acionar hooks de aplicação que impedem update em OS com status='Concluida'.
 */
migrate(
  (app) => {
    const collection = app.findCollectionByNameOrId('service_orders')

    // 1. Atualizar campos da collection
    let fieldsUpdated = false
    const statusField = collection.fields.getByName('status')
    if (statusField) {
      const currentValues = statusField.selectValues || []
      if (!currentValues.includes('Pendente')) {
        statusField.selectValues = [
          'Aberta',
          'Em Andamento',
          'Aguardando Pecas',
          'Pendente',
          'Concluida',
          'Cancelada',
        ]
        fieldsUpdated = true
      }
    }

    const statusConclusaoField = collection.fields.getByName('status_conclusao')
    if (statusConclusaoField) {
      statusConclusaoField.selectValues = ['Concluído sem pendências']
      fieldsUpdated = true
    }

    if (fieldsUpdated) {
      app.save(collection)
    }

    // 2. Migração de dados via SQL direto
    const hoje = new Date().toISOString().slice(0, 10)
    const sqlHistorico =
      '[Reaberta como Pendente em ' + hoje + ' por nova regra operacional. Pendência anterior: '

    // Atualiza apenas OSs que estão com status_conclusao 'Concluído com pendências'
    // ou status equivalente
    app
      .db()
      .newQuery(
        'UPDATE service_orders ' +
          "SET status = 'Pendente', " +
          "status_conclusao = '', " +
          "data_conclusao = '', " +
          'observacoes = CASE ' +
          "  WHEN observacoes IS NOT NULL AND observacoes != '' " +
          "  THEN observacoes || '\n\n" +
          sqlHistorico +
          "' || COALESCE(NULLIF(pendencias_descricao, ''), 'Registrada em atendimento') || ']' " +
          "  ELSE '" +
          sqlHistorico +
          "' || COALESCE(NULLIF(pendencias_descricao, ''), 'Registrada em atendimento') || ']' " +
          'END, ' +
          "updated = datetime('now') " +
          "WHERE status_conclusao = 'Concluído com pendências' " +
          "OR status = 'Concluida com pendencias' " +
          "OR status = 'Concluída com pendências'",
      )
      .execute()
  },
  (app) => {
    try {
      const collection = app.findCollectionByNameOrId('service_orders')
      const statusConclusaoField = collection.fields.getByName('status_conclusao')
      if (statusConclusaoField) {
        statusConclusaoField.selectValues = ['Concluído sem pendências', 'Concluído com pendências']
        app.save(collection)
      }
    } catch (_e) {}
  },
)
