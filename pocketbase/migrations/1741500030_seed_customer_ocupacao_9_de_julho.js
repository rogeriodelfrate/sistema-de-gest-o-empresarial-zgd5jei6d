migrate(
  (app) => {
    const customersCol = app.findCollectionByNameOrId('customers')
    let clientAddressesCol = null
    try {
      clientAddressesCol = app.findCollectionByNameOrId('client_addresses')
    } catch (_) {}

    // 1. Dados cadastrais do cliente
    const nomeRazao = 'PROJETCH - PROJETOS TECNICOS E SOCIAIS'
    const nomeFantasia = 'Ocupação 9 de Julho'
    const documento = '08.218.640/0001-84'
    const email = 'projetch.org@gmail.com'
    const telefone = '+55 (11) 94594-5195'
    const contatoNome = 'Kellen'
    const observacoes = 'Origem do cliente: Indicação'
    const cep = '01326-000'
    const logradouro = 'Rua São Domingos'
    const numero = '211'
    const complemento = 'Conj 02'
    const bairro = 'Bela Vista'
    const cidade = 'São Paulo'
    const uf = 'SP'
    const pais = 'Brasil'
    const codigoMunicipioIbge = '3550308' // São Paulo - SP
    const latitude = -23.5528631
    const longitude = -46.6452022

    // 2. Inserir ou atualizar na collection customers
    let customerRecord = null
    try {
      customerRecord = app.findFirstRecordByData('customers', 'documento', documento)
    } catch (_) {
      try {
        customerRecord = app.findFirstRecordByData('customers', 'email', email)
      } catch (_) {
        try {
          customerRecord = app.findFirstRecordByData('customers', 'nome_razao', nomeRazao)
        } catch (_) {
          try {
            customerRecord = app.findFirstRecordByData('customers', 'nome_fantasia', nomeFantasia)
          } catch (_) {}
        }
      }
    }

    if (!customerRecord) {
      customerRecord = new Record(customersCol)
    }

    customerRecord.set('nome_razao', nomeRazao)
    customerRecord.set('nome_fantasia', nomeFantasia)
    customerRecord.set('tipo', 'PJ')
    customerRecord.set('documento', documento)
    customerRecord.set('email', email)
    customerRecord.set('telefone', telefone)
    customerRecord.set('contato_nome', contatoNome)
    customerRecord.set('observacoes', observacoes)
    customerRecord.set('cep', cep)
    customerRecord.set('logradouro', logradouro)
    customerRecord.set('numero', numero)
    customerRecord.set('complemento', complemento)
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

    // 3. Sincronizar na collection client_addresses (Unidade Principal / Matriz)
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
      addrRecord.set('complemento', complemento)
      addrRecord.set('bairro', bairro)
      addrRecord.set('cidade', cidade)
      addrRecord.set('uf', uf)
      addrRecord.set('codigo_municipio_ibge', codigoMunicipioIbge)
      addrRecord.set('latitude', latitude)
      addrRecord.set('longitude', longitude)
      addrRecord.set('e_principal', true)
      addrRecord.set('contato_nome', contatoNome)
      addrRecord.set('contato_telefone', telefone)
      addrRecord.set('observacoes', observacoes)

      app.save(addrRecord)
    }
  },
  (app) => {
    // Reverter inserção caso necessário
    try {
      const cust = app.findFirstRecordByData('customers', 'documento', '08.218.640/0001-84')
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
