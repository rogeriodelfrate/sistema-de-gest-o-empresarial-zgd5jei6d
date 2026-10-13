// pocketbase/migrations/1741500036_setup_nfse_producao_test.js
// 1. Troca o ambiente de fiscal_settings para "producao" mantendo os tokens intactos e atualizando motivo_conexao.
// 2. Cria o cliente fictício de teste com os dados oficiais Focus NFe (São Paulo/SP) em customers e client_addresses.
// 3. Cria a fatura de teste em invoices (REC-003, R$ 1,00, Rascunho, provedor focus_nfe) e o respectivo invoice_items com campos fiscais.

migrate(
  (app) => {
    const nowIso = new Date().toISOString()
    const todayStr = nowIso.slice(0, 10) + ' 00:00:00.000Z'
    const vencimentoDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
    const vencimentoStr = vencimentoDate.toISOString().slice(0, 10) + ' 00:00:00.000Z'

    // =========================================================================
    // PARTE 1: Atualizar fiscal_settings para PRODUÇÃO
    // =========================================================================
    const fiscalCollection = app.findCollectionByNameOrId('fiscal_settings')
    let fsRecord = null
    try {
      fsRecord = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (_) {}

    const motivoProd =
      'Ambiente alterado para PRODUÇÃO para teste de emissão NFS-e SP/Simples Nacional (nota de teste R$ 1,00, cliente fictício) em ' +
      nowIso

    if (fsRecord) {
      fsRecord.set('ambiente', 'producao')
      fsRecord.set('conectado', true)
      fsRecord.set('motivo_conexao', motivoProd)
      app.save(fsRecord)
    } else {
      // Caso raro onde o singleton não exista
      const newFs = new Record(fiscalCollection)
      newFs.set('singleton_key', 'only')
      newFs.set('provedor', 'focus_nfe')
      newFs.set('ambiente', 'producao')
      newFs.set('conectado', true)
      newFs.set('motivo_conexao', motivoProd)
      app.save(newFs)
    }

    // =========================================================================
    // PARTE 2: Criar Cliente Fictício de Teste
    // =========================================================================
    const customersCol = app.findCollectionByNameOrId('customers')
    const docFicticio = '85.904.290/0001-50'
    let clienteRecord = null
    try {
      clienteRecord = app.findFirstRecordByData('customers', 'documento', docFicticio)
    } catch (_) {}

    if (!clienteRecord) {
      clienteRecord = new Record(customersCol)
    }

    clienteRecord.set('nome_razao', 'Fictício Tomador LTDA')
    clienteRecord.set('nome_fantasia', 'Cliente Teste Fictício')
    clienteRecord.set('tipo', 'PJ')
    clienteRecord.set('documento', docFicticio)
    clienteRecord.set('email', 'test@example.com')
    clienteRecord.set('telefone', '(41) 3256-8060')
    clienteRecord.set('cep', '05608-040')
    clienteRecord.set('logradouro', 'Rua Fictícia')
    clienteRecord.set('numero', '2')
    clienteRecord.set('complemento', 'ap02')
    clienteRecord.set('bairro', 'Centro')
    clienteRecord.set('cidade', 'São Paulo')
    clienteRecord.set('uf', 'SP')
    clienteRecord.set('codigo_municipio_ibge', '3550308')
    // Coordenadas plausíveis do centro expandido de São Paulo
    clienteRecord.set('latitude', -23.5505)
    clienteRecord.set('longitude', -46.6333)
    clienteRecord.set('status', 'Ativo')
    clienteRecord.set(
      'observacoes',
      'Cliente fictício criado exclusivamente para teste de emissão NFS-e em produção (nota de R$ 1,00), com referência ao exemplo da Focus NFe. Válido para teste SP/Simples Nacional.',
    )
    app.save(clienteRecord)

    // Criar/atualizar endereço principal correspondente em client_addresses
    const clientAddressesCol = app.findCollectionByNameOrId('client_addresses')
    let principalAddr = null
    try {
      principalAddr = app.findFirstRecordByData('client_addresses', 'cliente', clienteRecord.id)
    } catch (_) {}

    if (!principalAddr) {
      principalAddr = new Record(clientAddressesCol)
      principalAddr.set('cliente', clienteRecord.id)
    }

    principalAddr.set('nome_unidade', 'Matriz / Principal')
    principalAddr.set('cep', '05608-040')
    principalAddr.set('logradouro', 'Rua Fictícia')
    principalAddr.set('numero', '2')
    principalAddr.set('complemento', 'ap02')
    principalAddr.set('bairro', 'Centro')
    principalAddr.set('cidade', 'São Paulo')
    principalAddr.set('uf', 'SP')
    principalAddr.set('codigo_municipio_ibge', '3550308')
    principalAddr.set('latitude', -23.5505)
    principalAddr.set('longitude', -46.6333)
    principalAddr.set('e_principal', true)
    principalAddr.set('contato_nome', 'Contato Teste')
    principalAddr.set('contato_telefone', '(41) 3256-8060')
    principalAddr.set(
      'observacoes',
      'Endereço principal fictício para testes fiscais da Focus NFe em produção.',
    )
    app.save(principalAddr)

    // =========================================================================
    // PARTE 3: Criar Fatura de Teste em Rascunho (R$ 1,00) e Item Fiscal
    // =========================================================================
    const invoicesCol = app.findCollectionByNameOrId('invoices')
    const invoiceItemsCol = app.findCollectionByNameOrId('invoice_items')

    // Determinar número sequencial (padrão REC-003 ou NFS-003)
    // No banco existem REC-001 e REC-002
    const numeroFatura = 'REC-003'

    let invoiceRecord = null
    try {
      invoiceRecord = app.findFirstRecordByData('invoices', 'numero', numeroFatura)
    } catch (_) {}

    if (!invoiceRecord) {
      invoiceRecord = new Record(invoicesCol)
      invoiceRecord.set('numero', numeroFatura)
    }

    invoiceRecord.set('cliente', clienteRecord.id)
    invoiceRecord.set('tipo', 'servico')
    invoiceRecord.set('data_emissao', todayStr)
    invoiceRecord.set('data_vencimento', vencimentoStr)
    invoiceRecord.set('status', 'Rascunho')
    invoiceRecord.set('valor', 1.0)
    invoiceRecord.set('custo_total', 0.0)
    invoiceRecord.set('margem', 100.0)
    invoiceRecord.set('provedor', 'focus_nfe')
    invoiceRecord.set('numero_provedor', '')
    invoiceRecord.set('url_provedor', '')
    invoiceRecord.set(
      'observacoes',
      'NOTA DE TESTE — emissão em produção autorizada pelo usuário para validar integração Focus NFe (São Paulo/Simples Nacional). Valor simbólico R$ 1,00.',
    )

    const hist = [
      {
        data: nowIso,
        usuario: 'sistema',
        usuario_nome: 'Preparação do Teste Fiscal',
        status_anterior: 'Novo',
        novo_status: 'Rascunho',
        motivo: 'Fatura de teste R$ 1,00 criada em Rascunho para emissão em Produção pelo usuário.',
      },
    ]
    invoiceRecord.set('historico_status', JSON.stringify(hist))
    app.save(invoiceRecord)

    // Remover itens antigos da fatura se houver
    const oldItems = app.findRecordsByFilter(
      'invoice_items',
      `fatura = "${invoiceRecord.id}"`,
      'created',
      100,
      0,
    )
    for (let i = 0; i < oldItems.length; i++) {
      app.delete(oldItems[i])
    }

    // Buscar um produto existente tipo Serviço para referência opcional (ex: SVC-0421 ou SVC-520)
    let prodRefId = ''
    try {
      const pRef = app.findFirstRecordByData('products', 'codigo', 'SVC-0421')
      if (pRef) prodRefId = pRef.id
    } catch (_) {
      try {
        const pAlt = app.findFirstRecordByData('products', 'tipo', 'Serviço')
        if (pAlt) prodRefId = pAlt.id
      } catch (_) {}
    }

    const invoiceItem = new Record(invoiceItemsCol)
    invoiceItem.set('fatura', invoiceRecord.id)
    if (prodRefId) {
      invoiceItem.set('produto', prodRefId)
    }
    invoiceItem.set('nome_item', 'Serviço de teste — validação NFS-e')
    invoiceItem.set('quantidade', 1)
    invoiceItem.set('preco_unitario', 1.0)
    invoiceItem.set('custo_unitario', 0.0)
    invoiceItem.set('subtotal', 1.0)
    // Campos fiscais padrão de serviços de engenharia/instalação de SP (Simples Nacional)
    invoiceItem.set('lc116', '14.02')
    invoiceItem.set('codigo_municipal', '07498')
    invoiceItem.set('cnae', '43.21-5-00')
    invoiceItem.set('codigo_emissao', '14.02')
    invoiceItem.set('cfop', '5.933')
    invoiceItem.set('aliquota_icms', 0)
    invoiceItem.set('aliquota_ipi', 0)
    app.save(invoiceItem)
  },
  (app) => {
    // Rollback: restaurar ambiente para homologacao
    try {
      const fsRecord = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
      if (fsRecord) {
        fsRecord.set('ambiente', 'homologacao')
        app.save(fsRecord)
      }
    } catch (_) {}

    // Deletar fatura de teste REC-003 e itens
    try {
      const inv = app.findFirstRecordByData('invoices', 'numero', 'REC-003')
      if (inv) {
        const items = app.findRecordsByFilter(
          'invoice_items',
          `fatura = "${inv.id}"`,
          'created',
          100,
          0,
        )
        for (let i = 0; i < items.length; i++) {
          app.delete(items[i])
        }
        app.delete(inv)
      }
    } catch (_) {}
  },
)
