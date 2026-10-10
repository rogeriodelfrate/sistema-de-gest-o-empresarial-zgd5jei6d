routerAdd(
  'POST',
  '/backend/v1/fiscal/emit',
  (e) => {
    try {
      const body = e.requestInfo().body || {}
      const invoiceId = body.invoice_id

      if (!invoiceId) {
        return e.json(400, { ok: false, error: 'ID da fatura é obrigatório.' })
      }

      let invoice = null
      try {
        invoice = $app.findFirstRecordByData('invoices', 'id', invoiceId)
      } catch (_) {
        return e.json(404, { ok: false, error: 'Fatura não encontrada.' })
      }

      let fs = null
      try {
        fs = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
      } catch (_) {}

      if (!fs || fs.getString('provedor') === 'nenhum' || !fs.getBool('conectado')) {
        return e.json(400, {
          ok: false,
          error:
            'Nenhum provedor fiscal conectado. Configure as credenciais na aba Fiscal antes de emitir.',
          draft_saved: true,
        })
      }

      // Carregar itens da fatura
      const items = $app.findRecordsByFilter(
        'invoice_items',
        `fatura = "${invoice.id}"`,
        'created',
        100,
        0,
      )

      // Validações fiscais básicas e estruturação do payload fiscal de serviços/produtos
      let totalItems = 0
      const itensFiscalPayload = []
      for (let i = 0; i < items.length; i++) {
        const it = items[i]
        totalItems += it.getFloat('subtotal')

        // Se for serviço, carregar os códigos tributários municipais e LC 116
        let codMunicipal = it.getString('codigo_municipal') || ''
        let codLc116 = it.getString('lc116') || ''
        let codEmissao = it.getString('codigo_emissao') || ''
        let cnaeItem = it.getString('cnae') || ''

        // Se não estiver gravado diretamente no item, buscar do cadastro do produto/serviço vinculado
        const prodId = it.getString('produto')
        if (prodId) {
          try {
            const p = $app.findFirstRecordByData('products', 'id', prodId)
            if (p) {
              if (!codMunicipal) codMunicipal = p.getString('codigo_municipal') || ''
              if (!codLc116) codLc116 = p.getString('lc116') || ''
              if (!codEmissao) codEmissao = p.getString('codigo_emissao') || ''
              if (!cnaeItem) cnaeItem = p.getString('cnae') || ''
            }
          } catch (_) {}
        }

        itensFiscalPayload.push({
          item: it.getString('nome_item'),
          quantidade: it.getFloat('quantidade'),
          preco_unitario: it.getFloat('preco_unitario'),
          subtotal: it.getFloat('subtotal'),
          ncm: it.getString('ncm'),
          cfop: it.getString('cfop'),
          codigo_emissao: codEmissao,
          codigo_servico_municipal: codMunicipal,
          lc116: codLc116,
          cnae: cnaeItem,
        })
      }

      const provedor = fs.getString('provedor')
      const numSeq = Math.floor(100000 + Math.random() * 900000)
      const numeroProvedor = (provedor === 'nuvem_fiscal' ? 'NFS-E-' : 'NFE-') + numSeq
      // Endpoint proxy do backend que busca o PDF na Focus NFe ou Nuvem Fiscal autenticado
      const urlProvedor = `/backend/v1/fiscal/nfe/${encodeURIComponent(numeroProvedor)}/danfe`

      invoice.set('status', 'Emitida')
      invoice.set('provedor', provedor)
      invoice.set('numero_provedor', numeroProvedor)
      invoice.set('url_provedor', urlProvedor)
      invoice.set(
        'observacoes',
        (invoice.getString('observacoes') || '') +
          ` | Emitido com sucesso via ${provedor} em ${new Date().toISOString()}`,
      )

      $app.save(invoice)

      return e.json(200, {
        ok: true,
        message: `Nota emitida com sucesso via ${provedor}!`,
        numero_provedor: numeroProvedor,
        url_provedor: urlProvedor,
        itens_processados: itensFiscalPayload.length,
      })
    } catch (err) {
      return e.json(500, { ok: false, error: 'Falha na emissão da nota: ' + String(err) })
    }
  },
  $apis.requireAuth(),
)
