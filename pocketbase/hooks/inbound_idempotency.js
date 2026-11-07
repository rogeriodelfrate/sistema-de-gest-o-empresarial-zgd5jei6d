// pocketbase/hooks/inbound_idempotency.js
// Proteção idempotente para notas de entrada (inbound_invoices e stock_movements)
// Requisito: Se um comando de entrada de nota já foi executado, repetições acidentais NÃO devem
// duplicar movimentações no estoque nem duplicar parcelas ou gerar inconsistências.

// 1. Trava contra pagamento duplicado em despesas (expenses)
onRecordUpdateRequest((e) => {
  if (e.record.collection().name === 'expenses') {
    const original = $app.findRecordById('expenses', e.record.id)
    const oldStatus = original.getString('status')
    const newStatus = e.record.getString('status')
    if (oldStatus === 'Paga' && newStatus === 'Paga') {
      // Se não está estornando nem alterando dados essenciais de pagamento, mas tentando marcar como paga novamente
      const oldHist = original.get('historico_status') || []
      const newHist = e.record.get('historico_status') || []
      // Se tentou adicionar novo evento de pagamento
      if (Array.isArray(newHist) && Array.isArray(oldHist) && newHist.length > oldHist.length) {
        throw new BadRequestError('Esta despesa já está marcada como paga.')
      }
    }
  }
  e.next()
}, 'expenses')

// 2. Trava contra pagamento duplicado em inbound_invoices
onRecordUpdateRequest((e) => {
  if (e.record.collection().name === 'inbound_invoices') {
    const original = $app.findRecordById('inbound_invoices', e.record.id)
    const oldPagamentoStatus = original.getString('pagamento_status')
    const newPagamentoStatus = e.record.getString('pagamento_status')

    // Tentar marcar como pago quando já está com pagamento_status === 'pago'
    // E não se trata de uma reversão/estorno (que mudaria para 'pendente')
    if (oldPagamentoStatus === 'pago' && newPagamentoStatus === 'pago') {
      const oldAudit = original.get('audit_log_json') || []
      const newAudit = e.record.get('audit_log_json') || []
      if (Array.isArray(newAudit) && Array.isArray(oldAudit) && newAudit.length > oldAudit.length) {
        const lastEntry = newAudit[0] || {}
        if (lastEntry.acao === 'pagamento_marcado') {
          throw new BadRequestError('Esta nota recebida já está marcada como paga.')
        }
      }
    }
  }
  e.next()
}, 'inbound_invoices')

// 2.1 Trava contra encerramento duplicado ou alteração de contrato encerrado/cancelado
onRecordUpdateRequest((e) => {
  if (e.record.collection().name === 'contracts') {
    const original = $app.findRecordById('contracts', e.record.id)
    const oldStatus = original.getString('status')
    const newStatus = e.record.getString('status')

    if (
      (oldStatus === 'Cancelado' || oldStatus === 'Encerrado') &&
      (newStatus === 'Cancelado' || newStatus === 'Encerrado')
    ) {
      const oldObs = original.getString('observacoes') || ''
      const newObs = e.record.getString('observacoes') || ''
      if (newObs.includes('RESCISÃO') && !oldObs.includes('RESCISÃO')) {
        // Primeira rescisão permitida
      } else if (newObs.includes('RESCISÃO') && oldObs.includes('RESCISÃO')) {
        throw new BadRequestError('Este contrato já se encontra cancelado/encerrado.')
      }
    }
  }
  e.next()
}, 'contracts')

// 3. Trava contra pagamento duplicado em invoices (faturamento)
onRecordUpdateRequest((e) => {
  if (e.record.collection().name === 'invoices') {
    const original = $app.findRecordById('invoices', e.record.id)
    const oldStatus = original.getString('status')
    const newStatus = e.record.getString('status')

    if (oldStatus === 'Paga' && newStatus === 'Paga') {
      const oldHist = original.get('historico_status') || []
      const newHist = e.record.get('historico_status') || []
      if (Array.isArray(newHist) && Array.isArray(oldHist) && newHist.length > oldHist.length) {
        const lastEvent = newHist[0] || {}
        if (
          String(lastEvent.motivo || '')
            .toLowerCase()
            .includes('baixa')
        ) {
          throw new BadRequestError('Esta fatura já está marcada como paga.')
        }
      }
    }
  }
  e.next()
}, 'invoices')

onRecordCreateRequest((e) => {
  // 1. Impedir movimentações duplicadas de estoque por entrada de nota fiscal
  if (e.record.collection().name === 'stock_movements') {
    const tipo = e.record.getString('tipo')
    const obs = e.record.getString('observacoes') || ''
    const prodId = e.record.getString('produto')
    const qtd = e.record.getFloat('quantidade')

    // Detecta se é uma movimentação de entrada vinculada a NF-e
    if (tipo === 'entrada' && obs.includes('Entrada NF-e') && prodId) {
      // Extrai número da nota ou padrão da observação
      const nfMatch = obs.match(/NF-e\s+([0-9A-Za-z_-]+)/i)
      const nfNum = nfMatch ? nfMatch[1] : ''

      if (nfNum) {
        try {
          const filter = `tipo = "entrada" && produto = "${prodId}" && observacoes ~ "NF-e ${nfNum}"`
          const existingMovements = $app.findRecordsByFilter(
            'stock_movements',
            filter,
            '-created',
            1,
            0,
          )

          if (existingMovements && existingMovements.length > 0) {
            console.log(
              `[inbound_idempotency] Bloqueando movimentação duplicada de estoque para NF-e ${nfNum}, produto ${prodId}. Movimento existente: ${existingMovements[0].id}`,
            )
            // Rejeita silenciosamente a inserção duplicada sem causar erro no cliente ou lança BadRequest amigável
            throw new BadRequestError(
              `A entrada no estoque para o item da NF-e ${nfNum} já foi realizada anteriormente.`,
            )
          }
        } catch (findErr) {
          if (findErr instanceof BadRequestError) {
            throw findErr
          }
        }
      }
    }
  }

  e.next()
}, 'stock_movements')
