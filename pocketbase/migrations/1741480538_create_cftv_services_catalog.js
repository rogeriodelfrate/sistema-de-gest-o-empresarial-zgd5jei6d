/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    const missingServices = [
      {
        nome: 'Instalação de Câmera Analógica',
        descricao: 'Instalação, fixação e direcionamento técnico de câmera analógica CFTV.',
        codigo: 'SVC-0010',
        tipo: 'Serviço',
        preco_venda: 150.0,
        custo_unitario: 50.0,
        unidade_medida: 'SERVIÇO',
        unidade_comercial: 'SV',
        status: 'Ativo',
      },
      {
        nome: 'Instalação e Configuração de DVR',
        descricao:
          'Instalação, conectorização, configuração de rede e gravação de DVR / Gravador digital.',
        codigo: 'SVC-0011',
        tipo: 'Serviço',
        preco_venda: 350.0,
        custo_unitario: 100.0,
        unidade_medida: 'SERVIÇO',
        unidade_comercial: 'SV',
        status: 'Ativo',
      },
      {
        nome: 'Montagem de Infraestrutura Tubular de 1 Polegada',
        descricao:
          'Montagem e fixação de infraestrutura em eletroduto galvanizado ou PVC de 1 polegada com acessórios.',
        codigo: 'SVC-0012',
        tipo: 'Serviço',
        preco_venda: 35.0,
        custo_unitario: 12.0,
        unidade_medida: 'METRO',
        unidade_comercial: 'M',
        status: 'Ativo',
      },
    ]

    const productsCollection = app.findCollectionByNameOrId('products')

    for (const svc of missingServices) {
      try {
        const existing = app.findFirstRecordByFilter(
          'products',
          'nome ~ {:term} || codigo = {:cod}',
          {
            term: svc.nome,
            cod: svc.codigo,
          },
        )
        if (existing) {
          continue
        }
      } catch {
        // not found -> create
      }

      try {
        const record = new Record(productsCollection)
        record.set('nome', svc.nome)
        record.set('descricao', svc.descricao)
        record.set('codigo', svc.codigo)
        record.set('tipo', svc.tipo)
        record.set('preco_venda', svc.preco_venda)
        record.set('custo_unitario', svc.custo_unitario)
        record.set('unidade_medida', svc.unidade_medida)
        record.set('unidade_comercial', svc.unidade_comercial)
        record.set('status', svc.status)
        app.save(record)
      } catch (e) {
        console.log('Aviso ao inserir servico padrao:', e)
      }
    }
  },
  (app) => {
    // down migration no-op
  },
)
