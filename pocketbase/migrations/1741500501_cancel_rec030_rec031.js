// pocketbase/migrations/1741500501_cancel_rec030_rec031.js
// Migration idempotente para CANCELAR (sem excluir) os recebíveis REC-030 e REC-031
// gerados indevidamente na emissão de nota da fatura já paga REC-017.
// Preserva os registros no banco para auditoria estrita.

migrate(
  (app) => {
    const motivoCancelamento = 'Gerado indevidamente na emissão de nota de fatura já paga — REC-017'
    const nowIso = new Date().toISOString()

    const recsToCancel = ['REC-030', 'REC-031']
    for (let i = 0; i < recsToCancel.length; i++) {
      const num = recsToCancel[i]
      try {
        const record = app.findFirstRecordByData('invoices', 'numero', num)
        if (!record) {
          console.log(`[migration 1741500501] Recebível ${num} não encontrado (já tratado).`)
          continue
        }

        const statusAtual = record.getString('status')
        if (statusAtual === 'Cancelada') {
          console.log(`[migration 1741500501] Recebível ${num} já está Cancelada.`)
          continue
        }

        let hist = []
        try {
          const rawH = record.getString('historico_status')
          if (rawH) hist = JSON.parse(rawH)
        } catch (_) {}
        if (!Array.isArray(hist)) hist = []

        hist.unshift({
          data: nowIso,
          status_anterior: statusAtual,
          novo_status: 'Cancelada',
          motivo: motivoCancelamento,
        })

        record.set('status', 'Cancelada')
        record.set('status_servico', '')
        record.set('status_produto', '')
        record.set('financeiro_status_detalhe', motivoCancelamento)
        record.set('historico_status', JSON.stringify(hist.slice(0, 30)))

        app.save(record)
        console.log(`[migration 1741500501] Recebível ${num} cancelado com sucesso com motivo.`)
      } catch (err) {
        console.warn(`[migration 1741500501] Erro ao cancelar ${num}:`, err)
      }
    }
  },
  (app) => {
    // Reversão defensiva (no-op para integridade histórica)
  },
)
