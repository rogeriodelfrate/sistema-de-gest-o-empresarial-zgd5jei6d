migrate(
  (app) => {
    // 1. Adicionar campo itens_json na coleção contracts
    const col = app.findCollectionByNameOrId('contracts')
    if (!col.fields.getByName('itens_json')) {
      col.fields.add(
        new JSONField({
          name: 'itens_json',
        }),
      )
      app.save(col)
    }

    // 2. Corrigir NFS-0015 (fatura do CON-007 gerada sem itens)
    // Reverter qualquer número de provedor simulado/rejeitado e manter em 'Rascunho' (Aguardando Emissão)
    try {
      const nfs0015 = app.findFirstRecordByData('invoices', 'numero', 'NFS-0015')
      if (nfs0015) {
        nfs0015.set('status', 'Rascunho')
        nfs0015.set('numero_provedor', '')
        nfs0015.set('url_provedor', '')
        nfs0015.set(
          'financeiro_status_detalhe',
          'Aguardando emissão manual (sem itens vinculados na fatura)',
        )
        let hist = []
        try {
          const rawHist = nfs0015.getString('historico_status')
          if (rawHist) hist = JSON.parse(rawHist)
        } catch (_) {}
        if (!Array.isArray(hist)) hist = []
        hist.unshift({
          data: new Date().toISOString(),
          usuario: 'sistema',
          usuario_nome: 'Sistema (Correção CON-007)',
          status_anterior: 'Rascunho',
          novo_status: 'Rascunho',
          motivo:
            'Ajuste automático: Fatura em Rascunho / Aguardando Emissão. Tentativa de emissão desfeita por ausência de itens na fatura.',
        })
        nfs0015.set('historico_status', JSON.stringify(hist.slice(0, 30)))
        app.save(nfs0015)
      }
    } catch (errInv) {
      console.log('[1741500157] Aviso ao ajustar NFS-0015:', errInv)
    }
  },
  (app) => {
    const col = app.findCollectionByNameOrId('contracts')
    if (col.fields.getByName('itens_json')) {
      col.fields.removeByName('itens_json')
      app.save(col)
    }
  },
)
