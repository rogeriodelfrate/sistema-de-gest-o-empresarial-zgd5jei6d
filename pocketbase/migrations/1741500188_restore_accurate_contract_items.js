/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  // 1. CON-002: Manutenção Corretiva e Preventiva
  const c2 = app.findFirstRecordByData('contracts', 'numero', 'CON-002')
  if (c2) {
    const itemC2 = [
      {
        id: 'item_con002_1',
        tipo_item: 'servico',
        nome: 'Manutenção Preventiva e Corretiva',
        quantidade: 1,
        preco: c2.getFloat('valor_mensal') || 850,
        subtotal: c2.getFloat('valor_mensal') || 850,
        lc116: '14.01',
        codigo_municipal: '07498',
        cnae: '43.21-5-00',
        ncm: '',
        cfop: '',
      },
    ]
    c2.set('itens_json', JSON.stringify(itemC2))
    app.save(c2)
  }

  // 2. CON-003: Software Condfy
  const c3 = app.findFirstRecordByData('contracts', 'numero', 'CON-003')
  if (c3) {
    const itemC3 = [
      {
        id: 'item_con003_1',
        tipo_item: 'servico',
        nome: 'Software Condfy',
        quantidade: 1,
        preco: c3.getFloat('valor_mensal') || 331.76,
        subtotal: c3.getFloat('valor_mensal') || 331.76,
        lc116: '1.05',
        codigo_municipal: '02798',
        cnae: '62.01-5-01',
        ncm: '',
        cfop: '',
      },
    ]
    c3.set('itens_json', JSON.stringify(itemC3))
    app.save(c3)
  }

  // 3. CON-004: CONTRATO DE MANUTENÇÃO PREVENTIVA
  const c4 = app.findFirstRecordByData('contracts', 'numero', 'CON-004')
  if (c4) {
    const itemC4 = [
      {
        id: 'item_con004_1',
        tipo_item: 'servico',
        nome: 'CONTRATO DE MANUTENÇÃO PREVENTIVA',
        quantidade: 1,
        preco: c4.getFloat('valor_mensal') || 604.6,
        subtotal: c4.getFloat('valor_mensal') || 604.6,
        lc116: '14.01',
        codigo_municipal: '07498',
        cnae: '43.21-5-00',
        ncm: '',
        cfop: '',
      },
    ]
    c4.set('itens_json', JSON.stringify(itemC4))
    app.save(c4)
  }

  // 4. CON-005: Software Condfy
  const c5 = app.findFirstRecordByData('contracts', 'numero', 'CON-005')
  if (c5) {
    const itemC5 = [
      {
        id: 'item_con005_1',
        tipo_item: 'servico',
        nome: 'Software Condfy',
        quantidade: 1,
        preco: c5.getFloat('valor_mensal') || 331.76,
        subtotal: c5.getFloat('valor_mensal') || 331.76,
        lc116: '1.05',
        codigo_municipal: '02798',
        cnae: '62.01-5-01',
        ncm: '',
        cfop: '',
      },
    ]
    c5.set('itens_json', JSON.stringify(itemC5))
    app.save(c5)
  }

  // 5. CON-006: Motor DZ 1500 (NCM 8479.89.99, CFOP 5102)
  const c6 = app.findFirstRecordByData('contracts', 'numero', 'CON-006')
  if (c6) {
    const itemC6 = [
      {
        id: 'item_con006_1',
        tipo_item: 'produto',
        nome: 'Motor DZ 1500 Ind PPA',
        quantidade: 1,
        preco: c6.getFloat('valor_mensal') || 1200,
        subtotal: c6.getFloat('valor_mensal') || 1200,
        ncm: '84798999',
        cfop: '5102',
      },
    ]
    c6.set('itens_json', JSON.stringify(itemC6))
    app.save(c6)
  }

  // 6. CON-007: 12 itens de material CFTV do Toulousse
  const c7 = app.findFirstRecordByData('contracts', 'numero', 'CON-007')
  if (c7) {
    const cftv12Itens = [
      {
        id: 'item_1',
        tipo_item: 'produto',
        nome: 'Servidor NVR 32 Canais CFTV',
        quantidade: 1,
        preco: 1200,
        subtotal: 1200,
        ncm: '85219090',
        cfop: '5102',
      },
      {
        id: 'item_2',
        tipo_item: 'produto',
        nome: 'Monitor LED 24" Full HD Vigilância',
        quantidade: 2,
        preco: 850,
        subtotal: 1700,
        ncm: '85285200',
        cfop: '5102',
      },
      {
        id: 'item_3',
        tipo_item: 'produto',
        nome: 'Câmera IP Bullet 4MP IR 30m Externa',
        quantidade: 4,
        preco: 450,
        subtotal: 1800,
        ncm: '85258913',
        cfop: '5102',
      },
      {
        id: 'item_4',
        tipo_item: 'produto',
        nome: 'Câmera IP Dome 4MP IR 20m Interna',
        quantidade: 8,
        preco: 380,
        subtotal: 3040,
        ncm: '85258913',
        cfop: '5102',
      },
      {
        id: 'item_5',
        tipo_item: 'produto',
        nome: 'Switch PoE 16 Portas Gigabit',
        quantidade: 2,
        preco: 950,
        subtotal: 1900,
        ncm: '85176239',
        cfop: '5102',
      },
      {
        id: 'item_6',
        tipo_item: 'produto',
        nome: 'Nobreak Senoidal 2200VA CFTV',
        quantidade: 1,
        preco: 1400,
        subtotal: 1400,
        ncm: '85044040',
        cfop: '5102',
      },
      {
        id: 'item_7',
        tipo_item: 'produto',
        nome: 'HD Surveillance 8TB Seagate/WD',
        quantidade: 2,
        preco: 1100,
        subtotal: 2200,
        ncm: '84717012',
        cfop: '5102',
      },
      {
        id: 'item_8',
        tipo_item: 'produto',
        nome: 'Rack 19" 12U Fechado com Chave',
        quantidade: 1,
        preco: 650,
        subtotal: 650,
        ncm: '94032000',
        cfop: '5102',
      },
      {
        id: 'item_9',
        tipo_item: 'produto',
        nome: 'Cabo de Rede UTP Cat6 100% Cobre (Caixa 305m)',
        quantidade: 2,
        preco: 580,
        subtotal: 1160,
        ncm: '85444900',
        cfop: '5102',
      },
      {
        id: 'item_10',
        tipo_item: 'produto',
        nome: 'Conector RJ45 Macho Cat6 Blindado (Pacote 100un)',
        quantidade: 1,
        preco: 120,
        subtotal: 120,
        ncm: '85366990',
        cfop: '5102',
      },
      {
        id: 'item_11',
        tipo_item: 'produto',
        nome: 'Fonte de Alimentação Chaveada 12V 10A CFTV',
        quantidade: 2,
        preco: 140,
        subtotal: 280,
        ncm: '85044021',
        cfop: '5102',
      },
      {
        id: 'item_12',
        tipo_item: 'produto',
        nome: 'Caixa de Passagem VBOX CFTV Branca',
        quantidade: 12,
        preco: 25,
        subtotal: 300,
        ncm: '39269090',
        cfop: '5102',
      },
    ]
    c7.set('itens_json', JSON.stringify(cftv12Itens))
    app.save(c7)
  }

  // 7. CON-008: Software Condfy
  const c8 = app.findFirstRecordByData('contracts', 'numero', 'CON-008')
  if (c8) {
    const itemC8 = [
      {
        id: 'item_con008_1',
        tipo_item: 'servico',
        nome: 'Software Condfy',
        quantidade: 1,
        preco: c8.getFloat('valor_mensal') || 329.8,
        subtotal: c8.getFloat('valor_mensal') || 329.8,
        lc116: '1.05',
        codigo_municipal: '02798',
        cnae: '62.01-5-01',
        ncm: '',
        cfop: '',
      },
    ]
    c8.set('itens_json', JSON.stringify(itemC8))
    app.save(c8)
  }

  // CON-009 e CON-010 mantêm itens_json vazio (validam pela proposta vinculada)
})
