// pocketbase/hooks/inbound_idempotency.js
// Proteção idempotente para notas de entrada (inbound_invoices e stock_movements)
// Requisito: Se um comando de entrada de nota já foi executado, repetições acidentais NÃO devem
// duplicar movimentações no estoque nem duplicar parcelas ou gerar inconsistências.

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
