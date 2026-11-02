/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  const c2 = app.findFirstRecordByData('contracts', 'numero', 'CON-002')
  const c7 = app.findFirstRecordByData('contracts', 'numero', 'CON-007')

  // Restaurar CON-002: serviço de Manutenção Corretiva e Preventiva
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

  // Restaurar CON-007: 12 itens de CFTV do Toulousse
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
        tipo_item: 'servico',
        nome: 'Manutenção Preventiva Mensal do Sistema CFTV',
        quantidade: 1,
        preco: 2500,
        subtotal: 2500,
        lc116: '14.01',
        codigo_municipal: '07498',
        cnae: '8020001',
      },
      {
        id: 'item_10',
        tipo_item: 'servico',
        nome: 'Monitoramento e Suporte Técnico Operacional CFTV',
        quantidade: 1,
        preco: 1800,
        subtotal: 1800,
        lc116: '14.01',
        codigo_municipal: '07498',
        cnae: '8020001',
      },
      {
        id: 'item_11',
        tipo_item: 'servico',
        nome: 'Verificação Periódica de Links e Gravações de Vídeo',
        quantidade: 1,
        preco: 600,
        subtotal: 600,
        lc116: '14.01',
        codigo_municipal: '07498',
        cnae: '8020001',
      },
      {
        id: 'item_12',
        tipo_item: 'servico',
        nome: 'Atendimento Emergencial e Limpeza de Lentes Dome/Bullet',
        quantidade: 1,
        preco: 500,
        subtotal: 500,
        lc116: '14.01',
        codigo_municipal: '07498',
        cnae: '8020001',
      },
    ]
    c7.set('itens_json', JSON.stringify(cftv12Itens))
    app.save(c7)
  }

  // Restaurar CON-003 a CON-010 (exceto CON-007) com Software Condfy se estavam vazios
  const others = app.findRecordsByFilter(
    'contracts',
    'numero != "CON-002" && numero != "CON-007"',
    'numero',
    100,
    0,
  )
  for (let k = 0; k < others.length; k++) {
    const oc = others[k]
    const cur = oc.get('itens_json')
    if (!cur) {
      const condfyItem = [
        {
          id: 'item_condfy_' + oc.getString('numero'),
          tipo_item: 'servico',
          nome: 'Licença e Suporte Software Condfy',
          quantidade: 1,
          preco: oc.getFloat('valor_mensal') || 100,
          subtotal: oc.getFloat('valor_mensal') || 100,
          lc116: '1.05',
          codigo_municipal: '02798',
          cnae: '62.01-5-01',
          ncm: '',
          cfop: '',
        },
      ]
      oc.set('itens_json', JSON.stringify(condfyItem))
      app.save(oc)
    }
  }
})
