/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  // Catálogo de referência (products)
  // SVC-0405 "Software Condfy": lc116 1.05, codigo_municipal 02798, cnae 62.01-5-01, codigo_emissao 1.05
  // SVC-0289 "Monitoramento por contato telefônico": lc116 11.02, codigo_municipal 07870, cnae 80.20-0-01, codigo_emissao 11.02
  // SVC-0288 "Monitoramento de Imagens por disparo": lc116 11.02, codigo_municipal 07870, cnae 80.20-0-01, codigo_emissao 11.02
  // SVC-0283 "Monitoramento via chip GPRS": lc116 11.02, codigo_municipal 07870, cnae 80.20-0-01, codigo_emissao 11.02

  const softwareCatalog = {
    nome: 'Software Condfy',
    tipo_item: 'servico',
    quantidade: 1,
    lc116: '1.05',
    codigo_municipal: '02798',
    cnae: '62.01-5-01',
    codigo_emissao: '1.05',
    cfop: '',
    ncm: '',
    informativo: false,
    cobrar_mensalmente: true,
  }

  // Helper para atualizar contrato de Software
  const updateSoftwareContract = (numero, fallbackPreco) => {
    let rec = null
    try {
      rec = app.findFirstRecordByData('contracts', 'numero', numero)
    } catch (_) {
      return
    }
    if (!rec) return

    const preco = rec.getFloat('valor_mensal') || fallbackPreco || 0
    const items = [
      {
        id: `item_${numero.toLowerCase().replace('-', '')}_1`,
        nome: softwareCatalog.nome,
        tipo_item: softwareCatalog.tipo_item,
        quantidade: softwareCatalog.quantidade,
        preco: preco,
        subtotal: preco,
        lc116: softwareCatalog.lc116,
        codigo_municipal: softwareCatalog.codigo_municipal,
        cnae: softwareCatalog.cnae,
        codigo_emissao: softwareCatalog.codigo_emissao,
        cfop: softwareCatalog.cfop,
        ncm: softwareCatalog.ncm,
        informativo: softwareCatalog.informativo,
        cobrar_mensalmente: softwareCatalog.cobrar_mensalmente,
      },
    ]

    rec.set('itens_json', JSON.stringify(items))
    rec.set('composicao_tipo', 'manual')
    app.save(rec)
  }

  // 1. Contratos de Software
  updateSoftwareContract('CON-009', 314.3)
  updateSoftwareContract('CON-010', 1.0)
  updateSoftwareContract('CON-012', 372.9)
  updateSoftwareContract('CON-015', 372.9)
  updateSoftwareContract('CON-016', 372.9)

  // 2. CON-011 (MEDCOF CURITIBA — SEM GPRS): 2 itens, soma 310.00
  // "Monitoramento por contato telefônico" preco 106.05 + "Monitoramento de Imagens por disparo" preco 203.95
  let c11 = null
  try {
    c11 = app.findFirstRecordByData('contracts', 'numero', 'CON-011')
  } catch (_) {}
  if (c11) {
    const itemsC11 = [
      {
        id: 'item_con011_1',
        nome: 'Monitoramento por contato telefônico',
        tipo_item: 'servico',
        quantidade: 1,
        preco: 106.05,
        subtotal: 106.05,
        lc116: '11.02',
        codigo_municipal: '07870',
        cnae: '80.20-0-01',
        codigo_emissao: '11.02',
        cfop: '',
        ncm: '',
        informativo: false,
        cobrar_mensalmente: true,
      },
      {
        id: 'item_con011_2',
        nome: 'Monitoramento de Imagens por disparo',
        tipo_item: 'servico',
        quantidade: 1,
        preco: 203.95,
        subtotal: 203.95,
        lc116: '11.02',
        codigo_municipal: '07870',
        cnae: '80.20-0-01',
        codigo_emissao: '11.02',
        cfop: '',
        ncm: '',
        informativo: false,
        cobrar_mensalmente: true,
      },
    ]
    c11.set('itens_json', JSON.stringify(itemsC11))
    c11.set('composicao_tipo', 'manual')
    app.save(c11)
  }

  // 3. CON-013: 3 itens, soma 355.00
  // "Monitoramento por contato telefônico" 111.20 + "Monitoramento de Imagens por disparo" 213.86 + "Monitoramento via chip GPRS" 29.94
  let c13 = null
  try {
    c13 = app.findFirstRecordByData('contracts', 'numero', 'CON-013')
  } catch (_) {}
  if (c13) {
    const itemsC13 = [
      {
        id: 'item_con013_1',
        nome: 'Monitoramento por contato telefônico',
        tipo_item: 'servico',
        quantidade: 1,
        preco: 111.2,
        subtotal: 111.2,
        lc116: '11.02',
        codigo_municipal: '07870',
        cnae: '80.20-0-01',
        codigo_emissao: '11.02',
        cfop: '',
        ncm: '',
        informativo: false,
        cobrar_mensalmente: true,
      },
      {
        id: 'item_con013_2',
        nome: 'Monitoramento de Imagens por disparo',
        tipo_item: 'servico',
        quantidade: 1,
        preco: 213.86,
        subtotal: 213.86,
        lc116: '11.02',
        codigo_municipal: '07870',
        cnae: '80.20-0-01',
        codigo_emissao: '11.02',
        cfop: '',
        ncm: '',
        informativo: false,
        cobrar_mensalmente: true,
      },
      {
        id: 'item_con013_3',
        nome: 'Monitoramento via chip GPRS',
        tipo_item: 'servico',
        quantidade: 1,
        preco: 29.94,
        subtotal: 29.94,
        lc116: '11.02',
        codigo_municipal: '07870',
        cnae: '80.20-0-01',
        codigo_emissao: '11.02',
        cfop: '',
        ncm: '',
        informativo: false,
        cobrar_mensalmente: true,
      },
    ]
    c13.set('itens_json', JSON.stringify(itemsC13))
    c13.set('composicao_tipo', 'manual')
    app.save(c13)
  }

  // 4. CON-014: 3 itens, soma 355.00
  // mesmos itens e valores do CON-013
  let c14 = null
  try {
    c14 = app.findFirstRecordByData('contracts', 'numero', 'CON-014')
  } catch (_) {}
  if (c14) {
    const itemsC14 = [
      {
        id: 'item_con014_1',
        nome: 'Monitoramento por contato telefônico',
        tipo_item: 'servico',
        quantidade: 1,
        preco: 111.2,
        subtotal: 111.2,
        lc116: '11.02',
        codigo_municipal: '07870',
        cnae: '80.20-0-01',
        codigo_emissao: '11.02',
        cfop: '',
        ncm: '',
        informativo: false,
        cobrar_mensalmente: true,
      },
      {
        id: 'item_con014_2',
        nome: 'Monitoramento de Imagens por disparo',
        tipo_item: 'servico',
        quantidade: 1,
        preco: 213.86,
        subtotal: 213.86,
        lc116: '11.02',
        codigo_municipal: '07870',
        cnae: '80.20-0-01',
        codigo_emissao: '11.02',
        cfop: '',
        ncm: '',
        informativo: false,
        cobrar_mensalmente: true,
      },
      {
        id: 'item_con014_3',
        nome: 'Monitoramento via chip GPRS',
        tipo_item: 'servico',
        quantidade: 1,
        preco: 29.94,
        subtotal: 29.94,
        lc116: '11.02',
        codigo_municipal: '07870',
        cnae: '80.20-0-01',
        codigo_emissao: '11.02',
        cfop: '',
        ncm: '',
        informativo: false,
        cobrar_mensalmente: true,
      },
    ]
    c14.set('itens_json', JSON.stringify(itemsC14))
    c14.set('composicao_tipo', 'manual')
    app.save(c14)
  }
})
