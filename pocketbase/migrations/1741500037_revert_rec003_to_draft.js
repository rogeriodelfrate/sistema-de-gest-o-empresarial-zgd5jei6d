// pocketbase/migrations/1741500037_revert_rec003_to_draft.js
// Reverte a fatura de teste REC-003 para o status "Rascunho", limpa número_provedor e url_provedor
// para permitir reemissão limpa pelo usuário após correção do código de serviço de São Paulo/SP (código municipal 07498).

migrate(
  (app) => {
    const nowIso = new Date().toISOString()

    let invoice = null
    try {
      invoice = app.findFirstRecordByData('invoices', 'numero', 'REC-003')
    } catch (_) {
      try {
        invoice = app.findFirstRecordByData('invoices', 'id', 'fauptg62pecqfbt')
      } catch (_) {}
    }

    if (invoice) {
      let existingHistory = []
      try {
        const rawHist = invoice.getString('historico_status')
        if (rawHist) existingHistory = JSON.parse(rawHist)
      } catch (_) {}
      if (!Array.isArray(existingHistory)) existingHistory = []

      existingHistory.unshift({
        data: nowIso,
        usuario: 'sistema',
        usuario_nome: 'Sistema / Correção Fiscal SP',
        status_anterior: invoice.getString('status') || 'Emitida',
        novo_status: 'Rascunho',
        motivo:
          'Fatura REC-003 revertida para Rascunho para reemissão em Produção com o Código Municipal 07498 (correção da rejeição 306 de SP).',
      })

      invoice.set('status', 'Rascunho')
      invoice.set('provedor', 'focus_nfe')
      invoice.set('numero_provedor', '')
      invoice.set('url_provedor', '')
      invoice.set('historico_status', JSON.stringify(existingHistory.slice(0, 30)))
      invoice.set(
        'observacoes',
        'NOTA DE TESTE — emissão em produção autorizada pelo usuário para validar integração Focus NFe (São Paulo/Simples Nacional). Valor simbólico R$ 1,00. Código municipal 07498 configurado.',
      )

      app.save(invoice)
    }

    // Garantir que os itens da fatura REC-003 tenham codigo_municipal = '07498' e codigo_emissao = '07498'
    if (invoice) {
      try {
        const items = app.findRecordsByFilter(
          'invoice_items',
          `fatura = "${invoice.id}"`,
          'created',
          100,
          0,
        )
        for (let i = 0; i < items.length; i++) {
          const it = items[i]
          it.set('codigo_municipal', '07498')
          it.set('codigo_emissao', '07498')
          it.set('lc116', '14.02')
          it.set('cnae', '43.21-5-00')
          it.set('cfop', '5.933')
          app.save(it)
        }
      } catch (_) {}
    }
  },
  (app) => {
    // Rollback no-op
  },
)
