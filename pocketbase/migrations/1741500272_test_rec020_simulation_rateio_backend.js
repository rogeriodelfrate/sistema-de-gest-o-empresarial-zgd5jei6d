// pocketbase/migrations/1741500272_test_rec020_simulation_rateio_backend.js
migrate((app) => {
  try {
    const invoice = app.findFirstRecordByData('invoices', 'numero', 'REC-020')
    if (!invoice) {
      console.log('[SIMULACAO_REC020][SKIP] Fatura REC-020 não encontrada.')
      return
    }

    const items = app.findRecordsByFilter(
      'invoice_items',
      `fatura = '${invoice.id}'`,
      'created',
      100,
      0,
    )
    const valorFreteFatura = Number(invoice.getFloat('valor_frete')) || 0

    // Filtra apenas itens de materiais (expurga serviço e frete)
    const itensMateriais = []
    const itensIgnorados = []

    for (let i = 0; i < items.length; i++) {
      const it = items[i]
      const nome = (it.getString('nome_item') || '').toLowerCase().trim()
      const ncm = (it.getString('ncm') || '').replace(/\D/g, '')

      const isServico = !ncm || ncm.length < 8
      const isFreteNome =
        nome.includes('frete') ||
        nome.startsWith('taxa de entrega') ||
        nome.startsWith('transporte')

      if (isServico || isFreteNome) {
        itensIgnorados.push({
          id: it.id,
          nome: it.getString('nome_item'),
          motivo: isFreteNome ? 'item_frete' : 'item_servico',
        })
      } else {
        itensMateriais.push({
          id: it.id,
          nome_item: it.getString('nome_item'),
          subtotal: it.getFloat('subtotal'),
          quantidade: it.getFloat('quantidade') || 1,
          preco_unitario: it.getFloat('preco_unitario') || it.getFloat('subtotal'),
          ncm: ncm,
          cfop: it.getString('cfop'),
        })
      }
    }

    // Rateio canônico de frete
    const freteTotal = Math.round(valorFreteFatura * 100) / 100
    let itensRateados = []
    let coerencia = { valido: false, diferenca: 0, somaItens: 0, freteTotal: freteTotal }

    if (freteTotal <= 0 || itensMateriais.length === 0) {
      itensRateados = itensMateriais.map((it) => Object.assign({}, it, { valor_frete: 0 }))
      coerencia = { valido: true, diferenca: 0, somaItens: 0, freteTotal: 0 }
    } else {
      let acum = 0
      const totalMat =
        Math.round(itensMateriais.reduce((acc, it) => acc + it.subtotal, 0) * 100) / 100
      itensRateados = itensMateriais.map((it, idx) => {
        const c = Object.assign({}, it)
        if (idx === itensMateriais.length - 1) {
          c.valor_frete = Math.round((freteTotal - acum) * 100) / 100
        } else {
          const v = Math.round(freteTotal * (it.subtotal / totalMat) * 100) / 100
          c.valor_frete = v
          acum = Math.round((acum + v) * 100) / 100
        }
        return c
      })

      const soma =
        Math.round(itensRateados.reduce((acc, it) => acc + (it.valor_frete || 0), 0) * 100) / 100
      const diff = Math.round(Math.abs(soma - freteTotal) * 100) / 100
      coerencia = {
        valido: diff <= 0.01,
        diferenca: diff,
        somaItens: soma,
        freteTotal: freteTotal,
        mensagem: diff <= 0.01 ? null : 'Diferença de frete maior que 0.01',
      }
    }

    console.log(
      '[SIMULACAO_REC020][RESULTADO]',
      JSON.stringify({
        invoice: invoice.getString('numero'),
        frete_total_fatura: valorFreteFatura,
        itens_materiais_count: itensMateriais.length,
        itens_ignorados_count: itensIgnorados.length,
        soma_frete_itens: coerencia.somaItens,
        diferenca_frete: coerencia.diferenca,
        valido: coerencia.valido,
        itens_com_frete: itensRateados.map((it, idx) => ({
          idx: idx + 1,
          nome: it.nome_item,
          subtotal: it.subtotal,
          frete: it.valor_frete,
        })),
      }),
    )

    // Salva o log de prova estruturada na observação de auditoria se aplicável ou registra sucesso
    if (!coerencia.valido) {
      throw new Error(
        `Simulação da REC-020 falhou na guarda de coerência: soma=${coerencia.somaItens} vs total=${freteTotal}`,
      )
    }
  } catch (err) {
    console.log('[SIMULACAO_REC020][ERRO]', String(err))
    throw err
  }
})
