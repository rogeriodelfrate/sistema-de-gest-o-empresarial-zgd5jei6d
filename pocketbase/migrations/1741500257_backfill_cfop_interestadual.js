// pocketbase/migrations/1741500257_backfill_cfop_interestadual.js
// Backfill estrutural do CFOP dos itens de faturas interestaduais para clientes contribuintes/não-contribuintes
// Garantia: Itens de materiais interestaduais para contribuinte recebem CFOP 6.102 (ou 6xxx correspondente).
// Fatura REC-022 (rynxke73z1dyxjj) especificamente tem seus itens corrigidos de 5.102 para 6.102.

migrate((app) => {
  const fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
  const emitenteUf = (fs ? fs.getString('empresa_uf') : 'SP') || 'SP'

  // 1. Corrigir itens da REC-022 especificamente
  try {
    const rec022 = app.findFirstRecordByData('invoices', 'id', 'rynxke73z1dyxjj')
    if (rec022) {
      const rec022Items = app.findRecordsByFilter(
        'invoice_items',
        'fatura = "rynxke73z1dyxjj"',
        'created',
        100,
        0,
      )
      for (let i = 0; i < rec022Items.length; i++) {
        const it = rec022Items[i]
        const rawCfop = it.getString('cfop')
        if (!rawCfop || rawCfop.startsWith('5')) {
          it.set('cfop', '6.102')
          app.save(it)
        }
      }

      // Limpar erro SEFAZ de rejeição anterior para permitir nova emissão com CFOP 6xxx
      const histStr = rec022.getString('historico_status') || '[]'
      let hist = []
      try {
        hist = JSON.parse(histStr)
      } catch (_) {}
      hist.push({
        data: new Date().toISOString(),
        evento: 'Saneamento CFOP Interestadual',
        motivo:
          'CFOPs dos materiais atualizados para 6.102 conforme destinatário contribuinte no PR.',
        usuario: 'Sistema',
      })
      rec022.set('historico_status', JSON.stringify(hist))
      rec022.set('motivo_cancelamento', '')
      rec022.set('status', 'Aguardando Emissão')
      app.save(rec022)
    }
  } catch (err) {
    console.warn('[1741500257] Falha ao atualizar REC-022:', err)
  }

  // 2. Backfill em lote para todas as faturas com destinatário em outra UF ainda não autorizadas
  try {
    const pendingInvoices = app.findRecordsByFilter(
      'invoices',
      'status != "Emitida" && status != "Paga" && status != "Cancelada"',
      'created',
      200,
      0,
    )

    for (let invIdx = 0; invIdx < pendingInvoices.length; invIdx++) {
      const inv = pendingInvoices[invIdx]
      const clienteId = inv.getString('cliente')
      if (!clienteId) continue

      let cliente = null
      try {
        cliente = app.findFirstRecordByData('customers', 'id', clienteId)
      } catch (_) {}
      if (!cliente) continue

      const destUf = (cliente.getString('uf') || '').trim().toUpperCase()
      if (!destUf || destUf === emitenteUf) continue

      const tipoContr =
        cliente.getString('tipo_contribuinte_icms') ||
        (cliente.getString('inscricao_estadual') ? 'contribuinte' : 'nao_contribuinte')
      const targetCfop = tipoContr === 'contribuinte' ? '6.102' : '6.108'

      const invItems = app.findRecordsByFilter(
        'invoice_items',
        `fatura = "${inv.id}"`,
        'created',
        100,
        0,
      )

      for (let k = 0; k < invItems.length; k++) {
        const it = invItems[k]
        const ncm = (it.getString('ncm') || '').trim()
        const lc116 = (it.getString('lc116') || '').trim()
        // Se possui NCM ou não é serviço
        if (ncm || !lc116) {
          const curCfop = it.getString('cfop') || ''
          const curDigits = curCfop.replace(/\D/g, '')
          if (!curDigits || curDigits.startsWith('5')) {
            it.set('cfop', targetCfop)
            app.save(it)
          }
        }
      }
    }
  } catch (errBatch) {
    console.warn('[1741500257] Falha no backfill em lote de CFOP:', errBatch)
  }
})
