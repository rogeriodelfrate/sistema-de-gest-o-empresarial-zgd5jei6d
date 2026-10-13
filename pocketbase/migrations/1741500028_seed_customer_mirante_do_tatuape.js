migrate(
  (app) => {
    const customersCol = app.findCollectionByNameOrId('customers')
    let clientAddressesCol = null
    try {
      clientAddressesCol = app.findCollectionByNameOrId('client_addresses')
    } catch (_) {}

    // 1. Dados cadastrais do cliente
    const nomeRazao = 'Condomínio Ed Mirante do Tatuapé'
    const email = 'atende@ammanagement.com.br'
    const telefone = '+55 (11) 2225-2345'
    const contatoNome = 'Sra. Amanda'
    const cep = '03317-080'
    const logradouro = 'Rua Pedro Bellegarde'
    const numero = '208'
    const bairro = 'Chácara Califórnia'
    const cidade = 'São Paulo'
    const uf = 'SP'
    const pais = 'Brasil'
    const codigoMunicipioIbge = '3550308'
    const latitude = -23.5386357
    const longitude = -46.558839
    const documento = '06.349.753/0001-93' // CNPJ oficial do condomínio no endereço

    // 2. Inserir ou atualizar na collection customers
    let customerRecord = null
    try {
      customerRecord = app.findFirstRecordByData('customers', 'email', email)
    } catch (_) {
      try {
        customerRecord = app.findFirstRecordByData('customers', 'nome_razao', nomeRazao)
      } catch (_) {
        try {
          customerRecord = app.findFirstRecordByData('customers', 'documento', documento)
        } catch (_) {}
      }
    }

    if (!customerRecord) {
      customerRecord = new Record(customersCol)
    }

    customerRecord.set('nome_razao', nomeRazao)
    customerRecord.set('nome_fantasia', 'Condomínio Ed Mirante do Tatuapé')
    customerRecord.set('tipo', 'PJ')
    customerRecord.set('documento', documento)
    customerRecord.set('email', email)
    customerRecord.set('telefone', telefone)
    customerRecord.set('contato_nome', contatoNome)
    customerRecord.set('cep', cep)
    customerRecord.set('logradouro', logradouro)
    customerRecord.set('numero', numero)
    customerRecord.set('bairro', bairro)
    customerRecord.set('cidade', cidade)
    customerRecord.set('uf', uf)
    customerRecord.set('pais', pais)
    customerRecord.set('codigo_municipio_ibge', codigoMunicipioIbge)
    customerRecord.set('latitude', latitude)
    customerRecord.set('longitude', longitude)
    customerRecord.set('status', 'Ativo')
    customerRecord.set('sem_ie', true)

    app.save(customerRecord)

    const customerId = customerRecord.id

    // 3. Sincronizar na collection client_addresses (Unidade Principal)
    if (clientAddressesCol && customerId) {
      let addrRecord = null
      try {
        const existingAddrs = app.findRecordsByFilter(
          'client_addresses',
          `cliente = "${customerId}" && e_principal = true`,
          '-created',
          1,
          0,
        )
        if (existingAddrs.length > 0) {
          addrRecord = existingAddrs[0]
        }
      } catch (_) {}

      if (!addrRecord) {
        addrRecord = new Record(clientAddressesCol)
        addrRecord.set('cliente', customerId)
        addrRecord.set('nome_unidade', 'Matriz / Principal')
      }

      addrRecord.set('cep', cep)
      addrRecord.set('logradouro', logradouro)
      addrRecord.set('numero', numero)
      addrRecord.set('bairro', bairro)
      addrRecord.set('cidade', cidade)
      addrRecord.set('uf', uf)
      addrRecord.set('codigo_municipio_ibge', codigoMunicipioIbge)
      addrRecord.set('latitude', latitude)
      addrRecord.set('longitude', longitude)
      addrRecord.set('e_principal', true)
      addrRecord.set('contato_nome', contatoNome)
      addrRecord.set('contato_telefone', telefone)

      app.save(addrRecord)
    }
  },
  (app) => {
    // Reverter inserção caso necessário
    try {
      const cust = app.findFirstRecordByData('customers', 'email', 'atende@ammanagement.com.br')
      if (cust) {
        try {
          const clientAddressesCol = app.findCollectionByNameOrId('client_addresses')
          const addrs = app.findRecordsByFilter(
            'client_addresses',
            `cliente = "${cust.id}"`,
            '-created',
            50,
            0,
          )
          for (const a of addrs) {
            app.delete(a)
          }
        } catch (_) {}
        app.delete(cust)
      }
    } catch (_) {}
  },
)
