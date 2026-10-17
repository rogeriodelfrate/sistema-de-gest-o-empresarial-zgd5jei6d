migrate(
  (app) => {
    // 1. Garantir novos campos na coleção inbound_invoices para controle de pagamento de notas de serviço
    const inboundCol = app.findCollectionByNameOrId('inbound_invoices')
    if (inboundCol) {
      if (!inboundCol.fields.getByName('pagamento_status')) {
        inboundCol.fields.add(
          new SelectField({
            name: 'pagamento_status',
            values: ['pendente', 'programado', 'pago'],
          }),
        )
      }
      if (!inboundCol.fields.getByName('pagamento_pago_em')) {
        inboundCol.fields.add(new DateField({ name: 'pagamento_pago_em' }))
      }
      if (!inboundCol.fields.getByName('pagamento_parcelas_json')) {
        inboundCol.fields.add(new JSONField({ name: 'pagamento_parcelas_json' }))
      }
      if (!inboundCol.fields.getByName('carteira_pagamento')) {
        inboundCol.fields.add(new TextField({ name: 'carteira_pagamento' }))
      }
      if (!inboundCol.fields.getByName('pagamento_observacoes')) {
        inboundCol.fields.add(new TextField({ name: 'pagamento_observacoes' }))
      }
      app.save(inboundCol)
    }

    // 2. Garantir campos em invoices caso ainda não existam
    const invoicesCol = app.findCollectionByNameOrId('invoices')
    if (invoicesCol) {
      if (!invoicesCol.fields.getByName('lancamento_financeiro_auto')) {
        invoicesCol.fields.add(new BoolField({ name: 'lancamento_financeiro_auto' }))
      }
      if (!invoicesCol.fields.getByName('financeiro_status_detalhe')) {
        invoicesCol.fields.add(new TextField({ name: 'financeiro_status_detalhe' }))
      }
      if (!invoicesCol.fields.getByName('pagamento_parcelas_json')) {
        invoicesCol.fields.add(new JSONField({ name: 'pagamento_parcelas_json' }))
      }
      app.save(invoicesCol)
    }

    // 3. RECUPERAÇÃO IDEMPOTENTE: Faturas de NFS-e Emitidas/Autorizadas antigas
    // Garantir que todas as faturas de serviço ativas (Emitida, Paga, Parcialmente Paga)
    // fiquem marcadas com lancamento_financeiro_auto = true e detalhe informativo
    try {
      const emitidasServico = app.findRecordsByFilter(
        'invoices',
        "status != 'Cancelada' && status != 'Rascunho' && (tipo = 'servico' || nota_divisao = 'desdobrada_servico' || numero_provedor ~ '_SRV_' || valor_servicos > 0)",
        '-created',
        500,
        0,
      )

      for (let i = 0; i < emitidasServico.length; i++) {
        const inv = emitidasServico[i]
        let changed = false
        if (!inv.getBool('lancamento_financeiro_auto')) {
          inv.set('lancamento_financeiro_auto', true)
          changed = true
        }
        const val = inv.getFloat('valor') || inv.getFloat('valor_servicos') || 0
        const ref = inv.getString('numero_provedor') || inv.getString('numero')
        const detalheEsperado =
          'Receita NFS-e (' +
          ref +
          ') vinculada automaticamente ao Financeiro no valor de R$ ' +
          val.toFixed(2)
        if (
          !inv.getString('financeiro_status_detalhe') ||
          inv.getString('financeiro_status_detalhe').indexOf('confirmado') >= 0
        ) {
          inv.set('financeiro_status_detalhe', detalheEsperado)
          changed = true
        }
        if (changed) {
          app.save(inv)
        }
      }
    } catch (eInv) {
      console.warn('[migration_1741500080] Aviso ao recuperar invoices de serviço:', eInv)
    }

    // 4. RECUPERAÇÃO IDEMPOTENTE: Notas Recebidas de Serviço (inbound NFS-e)
    // Criar lançamentos de Contas a Pagar (expenses) para as notas recebidas de serviço
    // que já foram dispensadas de estoque ou marcadas como 'Processada sem Estoque'
    const expensesCol = app.findCollectionByNameOrId('expenses')
    if (expensesCol) {
      try {
        const inboundServicos = app.findRecordsByFilter(
          'inbound_invoices',
          "status != 'Cancelada' && (tipo_documento = 'nfse' || dispensa_estoque_servico = true || status = 'Processada sem Estoque' || chave_acesso ~ 'NFSE')",
          '-created',
          500,
          0,
        )

        for (let j = 0; j < inboundServicos.length; j++) {
          const inb = inboundServicos[j]
          const inbId = inb.id
          const inbNum = inb.getString('numero_nota') || 'S/N'
          const emitNome = inb.getString('emitente_nome') || 'Prestador de Serviço'
          const valorTotal = inb.getFloat('valor_total') || 0

          // Verificar se já existe despesa vinculada
          const existingExpenses = app.findRecordsByFilter(
            'expenses',
            'link_nota_entrada = "' + inbId + '"',
            '-created',
            10,
            0,
          )

          if (existingExpenses.length === 0 && valorTotal > 0) {
            // Criar lançamento no Contas a Pagar (expenses)
            const newExp = new Record(expensesCol)
            newExp.set('descricao', 'NFS-e ' + inbNum + ' - ' + emitNome + ' (Serviço Tomado)')
            newExp.set('categoria', 'Outros')
            newExp.set('valor', valorTotal)
            const dataEmissao = inb.getString('data_emissao') || inb.getString('data_entrada')
            newExp.set(
              'data',
              dataEmissao ? dataEmissao.split('T')[0] : new Date().toISOString().split('T')[0],
            )
            newExp.set('status', 'Pendente')
            newExp.set('forma_pagamento', 'Boleto')
            newExp.set('link_nota_entrada', inbId)
            newExp.set('numero_nota', inbNum)
            newExp.set('fornecedor', emitNome)
            newExp.set(
              'observacoes',
              'Contas a Pagar gerado automaticamente pela autorização/recebimento de NFS-e de serviço (sem movimentação de estoque).',
            )
            app.save(newExp)
          }

          // Garantir flags da nota recebida
          let inbChanged = false
          if (!inb.getBool('financeiro_auto_gerado')) {
            inb.set('financeiro_auto_gerado', true)
            inbChanged = true
          }
          if (!inb.getBool('dispensa_estoque_servico')) {
            inb.set('dispensa_estoque_servico', true)
            inbChanged = true
          }
          if (!inb.getString('pagamento_status')) {
            inb.set('pagamento_status', 'pendente')
            inbChanged = true
          }
          if (inbChanged) {
            app.save(inb)
          }
        }
      } catch (eInb) {
        console.warn('[migration_1741500080] Erro ao gerar despesas de NFS-e tomadas:', eInb)
      }
    }
  },
  (app) => {
    // Rollback seguro
  },
)
