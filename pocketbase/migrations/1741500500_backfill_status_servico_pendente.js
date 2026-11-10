// pocketbase/migrations/1741500500_backfill_status_servico_pendente.js
// Backfill estrutural: todas as faturas com valor_servicos > 0 ou tipo de serviço
// onde status_servico está vazio devem ser ajustadas para "Pendente" (ou "Autorizada" se já houver número fiscal).
// Idempotente e seguro: NUNCA exclui nenhum registro.

migrate(
  (app) => {
    const records = app.findRecordsByFilter(
      'invoices',
      'status_servico = "" || status_servico = null',
      '-created',
      1000,
      0,
    )

    let updatedCount = 0

    for (let i = 0; i < records.length; i++) {
      const inv = records[i]
      const valorSrv = inv.getFloat('valor_servicos') || 0
      const tipo = inv.getString('tipo') || ''
      const notaDiv = inv.getString('nota_divisao') || ''
      const numeroNfse = (inv.getString('numero_nfse') || '').trim()
      const numeroRps = (inv.getString('numero_rps') || '').trim()

      // Verifica se a fatura possui serviços (por valor, por tipo, ou desdobramento de serviço)
      const hasServico = valorSrv > 0 || tipo === 'servico' || notaDiv === 'desdobrada_servico'

      if (hasServico) {
        if (numeroNfse || numeroRps) {
          inv.set('status_servico', 'Autorizada')
        } else {
          inv.set('status_servico', 'Pendente')
        }
        app.save(inv)
        updatedCount++
      }
    }

    console.log(
      '[1741500500_backfill_status_servico_pendente] Faturas atualizadas com status_servico:',
      updatedCount,
    )
  },
  (app) => {
    // Rollback intencionalmente no-op para manter integridade dos dados fiscais
  },
)
