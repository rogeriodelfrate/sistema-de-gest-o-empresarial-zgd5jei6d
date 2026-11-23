// v0.0.768 — Complemento do backfill CON-023: a observações da REC-0075
// convertida para NFS-e ainda dizia "Fatura recorrente (NF-e)". Corrige o
// texto para NFS-e preservando a substring âncora do rateio (usada como
// filtro idempotente). IDEMPOTENTE: só age se o texto antigo existir.
migrate(
  (app) => {
    let contract = null
    try {
      contract = app.findFirstRecordByData('contracts', 'numero', 'CON-023')
    } catch (_) {
      return
    }
    if (!contract) return
    let faturas = []
    try {
      faturas = app.findRecordsByFilter(
        'invoices',
        'contrato_id = "' +
          contract.id +
          '" && tipo = "servico" && observacoes ~ "Fatura recorrente (NF-e) gerada pelo contrato CON-023"',
        '-created',
        10,
        0,
      )
    } catch (_) {
      return
    }
    for (let i = 0; i < faturas.length; i++) {
      const f = faturas[i]
      const obs = f.getString('observacoes') || ''
      f.set(
        'observacoes',
        obs.replace('Fatura recorrente (NF-e) gerada', 'Fatura recorrente (NFS-e) gerada'),
      )
      app.save(f)
      console.log('[nfse-rateio CON-023] observacoes corrigida para NFS-e: ' + f.id)
    }
  },
  (app) => {},
)
