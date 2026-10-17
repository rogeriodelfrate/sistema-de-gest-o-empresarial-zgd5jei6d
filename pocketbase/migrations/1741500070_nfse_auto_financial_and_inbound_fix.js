migrate(
  (app) => {
    // 1. Garantir campos em invoices para lançamento financeiro automático de NFS-e
    const invoicesCol = app.findCollectionByNameOrId('invoices')
    if (invoicesCol) {
      if (!invoicesCol.fields.getByName('lancamento_financeiro_auto')) {
        invoicesCol.fields.add(new BoolField({ name: 'lancamento_financeiro_auto' }))
      }
      if (!invoicesCol.fields.getByName('financeiro_status_detalhe')) {
        invoicesCol.fields.add(new TextField({ name: 'financeiro_status_detalhe' }))
      }
      app.save(invoicesCol)
    }

    // 2. Garantir campos em inbound_invoices para controle de serviço e financeiro
    const inboundCol = app.findCollectionByNameOrId('inbound_invoices')
    if (inboundCol) {
      if (!inboundCol.fields.getByName('financeiro_auto_gerado')) {
        inboundCol.fields.add(new BoolField({ name: 'financeiro_auto_gerado' }))
      }
      if (!inboundCol.fields.getByName('dispensa_estoque_servico')) {
        inboundCol.fields.add(new BoolField({ name: 'dispensa_estoque_servico' }))
      }
      if (!inboundCol.fields.getByName('tipo_documento')) {
        inboundCol.fields.add(new TextField({ name: 'tipo_documento' }))
      }
      app.save(inboundCol)
    }

    // 3. RECUPERAÇÃO IDEMPOTENTE: Faturas de NFS-e de serviço já autorizadas no passado
    // Marca lancamento_financeiro_auto = true para todas as notas de serviço autorizadas/emitidas
    // IGNORANDO notas canceladas.
    try {
      const recordsToUpdate = app.findRecordsByFilter(
        'invoices',
        "status != 'Cancelada' && status != 'Rascunho' && (tipo = 'servico' || nota_divisao = 'desdobrada_servico' || numero_provedor ~ '_SRV_' || valor_servicos > 0)",
        '-created',
        500,
        0,
      )

      for (let i = 0; i < recordsToUpdate.length; i++) {
        const inv = recordsToUpdate[i]
        let changed = false
        if (!inv.getBool('lancamento_financeiro_auto')) {
          inv.set('lancamento_financeiro_auto', true)
          changed = true
        }
        if (!inv.getString('financeiro_status_detalhe')) {
          inv.set(
            'financeiro_status_detalhe',
            'Lançamento financeiro de receita confirmado automaticamente (recuperação NFS-e autorizada)',
          )
          changed = true
        }
        if (changed) {
          app.save(inv)
        }
      }
    } catch (eInv) {
      console.warn('Aviso ao recuperar invoices de servico no passado:', eInv)
    }

    // 4. RECUPERAÇÃO IDEMPOTENTE: Notas de serviço recebidas (inbound_invoices) que estão travadas na fila
    // NFS-e não possuem manifestação SEFAZ (modelo 55 exclusivo).
    // Marca como concluídas / dispensadas de manifestação e sem estoque.
    try {
      const inboundRecords = app.findRecordsByFilter(
        'inbound_invoices',
        "tipo_documento = 'nfse' || chave_acesso ~ 'NFSE' || status_automacao ~ 'NFS-e'",
        '-created',
        500,
        0,
      )

      for (let j = 0; j < inboundRecords.length; j++) {
        const inb = inboundRecords[j]
        let changed = false

        if (inb.getString('manifestacao_tipo') !== 'concluida_dispensada') {
          inb.set('manifestacao_tipo', 'concluida_dispensada')
          inb.set('manifestacao_status', 'Dispensada de Manifestação SEFAZ (NFS-e de Serviço)')
          if (!inb.getString('manifestacao_data')) {
            inb.set('manifestacao_data', new Date().toISOString())
          }
          changed = true
        }

        if (!inb.getBool('dispensa_estoque_servico')) {
          inb.set('dispensa_estoque_servico', true)
          changed = true
        }

        if (!inb.getBool('financeiro_auto_gerado')) {
          inb.set('financeiro_auto_gerado', true)
          changed = true
        }

        if (
          inb.getString('status') === 'Importada' ||
          inb.getString('status_automacao') === 'Aguardando conferência manual' ||
          !inb.getString('status')
        ) {
          inb.set('status', 'Processada sem Estoque')
          inb.set('status_automacao', 'NFS-e tomada concluída (serviço não movimenta estoque)')
          changed = true
        }

        if (changed) {
          app.save(inb)
        }
      }
    } catch (eInb) {
      console.warn('Aviso ao recuperar inbound_invoices de servico:', eInb)
    }
  },
  (app) => {
    // rollback safe
  },
)
