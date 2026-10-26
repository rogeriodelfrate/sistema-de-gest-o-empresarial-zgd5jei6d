/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('combined_rules')
    if (!col) {
      console.warn('[migration 1741500118] Coleção combined_rules não encontrada.')
      return
    }

    const rules = [
      {
        slug: 'gps-coords-invalidas-sem-referencia-chegada',
        titulo:
          'Coordenadas 0, nulas ou inválidas não são aceitas como destino de trajeto; sem referência válida, a chegada é registrada sem cobrança de justificativa',
        descricao:
          'Coordenadas 0,0, nulas ou NaN não são aceitas como referência de destino de trajeto. Quando o destino não possuir coordenadas válidas (hasReference: false / motivo sem_referencia), a chegada é registrada normalmente sem exigir justificativa de divergência e sem calcular distâncias impossíveis baseadas em 0,0.',
        status: 'ativo',
        categoria: 'Frota & Veículos',
        ordem: 28,
        observacao_pendente:
          'Implementado no vehicleLocationCheck (checkChegadaDestinationProximity) e integrado ao VehicleUsageLogDialog. Evita falsos positivos de divergência (ex.: 5.679 km).',
      },
      {
        slug: 'geocodificacao-obrigatoria-clientes-fornecedores-residencia',
        titulo:
          'Clientes, Fornecedores e residência de funcionários são geocodificados automaticamente ao salvar — nada é gravado sem coordenadas válidas',
        descricao:
          'Clientes, Fornecedores e residências de funcionários são geocodificados automaticamente no momento do salvamento do cadastro, garantindo que locais cadastrados possuam coordenadas válidas para auditoria e conferência precisa de proximidade nos trajetos e ponto.',
        status: 'ativo',
        categoria: 'Geolocalização / Ponto',
        ordem: 29,
        observacao_pendente:
          'Fundação entregue na v0.0.369 com geocodificação automática ao salvar em CustomerForm, SuppliersList e EmployeeManagementTab.',
      },
      {
        slug: 'frota-chegada-destino-pre-preenchido-tolerancia-500m',
        titulo:
          'O destino indicado na largada do trajeto vem pré-preenchido na chegada; divergência só é exigida com referência válida e distância acima da tolerância de 500m',
        descricao:
          'Ao abrir o diálogo de registrar chegada de um trajeto em andamento, o destino indicado na largada (texto, coordenadas e local conhecido vinculado transportados pela sessão ativa) vem pré-preenchido automaticamente, permitindo edição ou confirmação direta. Justificativa de divergência só é exigida quando houver referência válida e a distância entre a posição GPS da chegada e o destino exceder a tolerância de 500 metros (com leitura fresca, 5 motivos + OUTRO e isenção de Particular).',
        status: 'ativo',
        categoria: 'Frota & Veículos',
        ordem: 30,
        observacao_pendente:
          'Fiação completa no VehicleUsageLogDialog: pré-preenchimento ao abrir, preservação de sobreposição pelo usuário e checagem com checkChegadaDestinationProximity.',
      },
    ]

    const now = new Date().toISOString()

    rules.forEach((ruleData) => {
      try {
        let existing = null
        try {
          existing = app.findFirstRecordByFilter(
            'combined_rules',
            'slug = {:slug} || titulo = {:titulo}',
            {
              slug: ruleData.slug,
              titulo: ruleData.titulo,
            },
          )
        } catch (_) {
          existing = null
        }

        if (existing) {
          existing.set('slug', ruleData.slug)
          existing.set('titulo', ruleData.titulo)
          existing.set('descricao', ruleData.descricao)
          existing.set('status', ruleData.status)
          existing.set('categoria', ruleData.categoria)
          existing.set('ordem', ruleData.ordem)
          existing.set('observacao_pendente', ruleData.observacao_pendente)
          existing.set('data_ultima_atualizacao', now)
          app.save(existing)
          console.log('[migration 1741500118] Regra combinada atualizada:', ruleData.slug)
        } else {
          const record = new Record(col)
          record.set('slug', ruleData.slug)
          record.set('titulo', ruleData.titulo)
          record.set('descricao', ruleData.descricao)
          record.set('status', ruleData.status)
          record.set('categoria', ruleData.categoria)
          record.set('ordem', ruleData.ordem)
          record.set('observacao_pendente', ruleData.observacao_pendente)
          record.set('data_registro', now)
          record.set('data_ultima_atualizacao', now)
          app.save(record)
          console.log('[migration 1741500118] Regra combinada criada:', ruleData.slug)
        }
      } catch (err) {
        console.warn('[migration 1741500118] Falha ao processar regra ' + ruleData.slug + ':', err)
      }
    })
  },
  (app) => {
    const slugs = [
      'gps-coords-invalidas-sem-referencia-chegada',
      'geocodificacao-obrigatoria-clientes-fornecedores-residencia',
      'frota-chegada-destino-pre-preenchido-tolerancia-500m',
    ]
    slugs.forEach((slug) => {
      try {
        const record = app.findFirstRecordByFilter('combined_rules', 'slug = {:slug}', { slug })
        if (record) {
          app.delete(record)
        }
      } catch (_) {}
    })
  },
)
