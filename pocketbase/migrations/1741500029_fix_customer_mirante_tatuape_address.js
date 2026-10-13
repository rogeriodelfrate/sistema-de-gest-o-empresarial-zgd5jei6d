migrate(
  (app) => {
    // 1. Atualizar registro do cliente na collection customers
    const customerId = 'l01fiaf0uehci7s'
    let customerRecord = null
    try {
      customerRecord = app.findCollectionByNameOrId('customers')
        ? app.findFirstRecordByData('customers', 'id', customerId)
        : null
    } catch (_) {
      try {
        customerRecord = app.findFirstRecordByData('customers', 'documento', '06.349.753/0001-93')
      } catch (_) {
        try {
          customerRecord = app.findFirstRecordByData(
            'customers',
            'nome_razao',
            'Condomínio Ed Mirante do Tatuapé',
          )
        } catch (_) {}
      }
    }

    if (customerRecord) {
      customerRecord.set('logradouro', 'Rua Pedro Bellegarde')
      customerRecord.set('numero', '208')
      customerRecord.set('bairro', 'Vila Gomes Cardim')
      customerRecord.set('cidade', 'São Paulo')
      customerRecord.set('uf', 'SP')
      customerRecord.set('cep', '03317-080')
      customerRecord.set('latitude', -23.5386357)
      customerRecord.set('longitude', -46.558839)
      app.save(customerRecord)
    }

    // 2. Atualizar registro da unidade na collection client_addresses
    const addressId = 'e6r33zknj4r5a0p'
    let addressRecord = null
    try {
      addressRecord = app.findFirstRecordByData('client_addresses', 'id', addressId)
    } catch (_) {
      if (customerRecord) {
        try {
          const addrs = app.findRecordsByFilter(
            'client_addresses',
            `cliente = "${customerRecord.id}" && e_principal = true`,
            '-created',
            1,
            0,
          )
          if (addrs.length > 0) {
            addressRecord = addrs[0]
          }
        } catch (_) {}
      }
    }

    if (addressRecord) {
      addressRecord.set('logradouro', 'Rua Pedro Bellegarde')
      addressRecord.set('numero', '208')
      addressRecord.set('bairro', 'Vila Gomes Cardim')
      addressRecord.set('cidade', 'São Paulo')
      addressRecord.set('uf', 'SP')
      addressRecord.set('cep', '03317-080')
      addressRecord.set('latitude', -23.5386357)
      addressRecord.set('longitude', -46.558839)
      app.save(addressRecord)
    }
  },
  (app) => {
    // Reverter caso necessário: restaura bairro anterior
    try {
      const customerRecord = app.findFirstRecordByData('customers', 'id', 'l01fiaf0uehci7s')
      if (customerRecord) {
        customerRecord.set('bairro', 'Chácara Califórnia')
        app.save(customerRecord)
      }
    } catch (_) {}

    try {
      const addressRecord = app.findFirstRecordByData('client_addresses', 'id', 'e6r33zknj4r5a0p')
      if (addressRecord) {
        addressRecord.set('bairro', 'Chácara Califórnia')
        app.save(addressRecord)
      }
    } catch (_) {}
  },
)
