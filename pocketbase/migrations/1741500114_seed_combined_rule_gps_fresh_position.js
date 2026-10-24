/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('combined_rules')
    if (!col) {
      console.warn('[migration 1741500114] Coleção combined_rules não encontrada.')
      return
    }

    const ruleData = {
      slug: 'gps-chegada-trajeto-e-ponto-leitura-fresca',
      titulo:
        'GPS: chegada de trajeto e ponto usam leitura fresca; leitura imprecisa é recusada/avisada com botão Reobter localização',
      descricao:
        'Correção de falso positivo de divergência GPS na chegada de trajeto e apontamento de ponto: o sistema nunca reaproveita posição em cache da sessão, exigindo leitura fresca com precisão ≤ 50m (coleta contínua de até 10-15s para estabilização de satélites). Caso a leitura permaneça imprecisa (> 50m), é exibido aviso claro de precisão insuficiente e um botão grande (48px+) para reobter a localização sem limpar campos digitados, permitindo registrar apenas com leitura válida ou confirmação explícita do usuário. A checagem de 500m na saída e o modal de 5 motivos com campo OUTRO livre permanecem inalterados, com isenção total para veículo Particular.',
      status: 'ativo',
      categoria: 'Frota & Veículos',
      ordem: 25,
      observacao_pendente:
        'Implementado no geolocationService (getFreshPosition), VehicleUsageLogDialog e timeClockService, eliminando divergências falsas causadas por cache de GPS do navegador/PWA.',
      data_registro: new Date().toISOString(),
      data_ultima_atualizacao: new Date().toISOString(),
    }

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
        existing.set('data_ultima_atualizacao', ruleData.data_ultima_atualizacao)
        app.save(existing)
        console.log('[migration 1741500114] Regra combinada atualizada com sucesso:', ruleData.slug)
      } else {
        const record = new Record(col)
        record.set('slug', ruleData.slug)
        record.set('titulo', ruleData.titulo)
        record.set('descricao', ruleData.descricao)
        record.set('status', ruleData.status)
        record.set('categoria', ruleData.categoria)
        record.set('ordem', ruleData.ordem)
        record.set('observacao_pendente', ruleData.observacao_pendente)
        record.set('data_registro', ruleData.data_registro)
        record.set('data_ultima_atualizacao', ruleData.data_ultima_atualizacao)
        app.save(record)
        console.log('[migration 1741500114] Regra combinada criada com sucesso:', ruleData.slug)
      }
    } catch (err) {
      console.warn('[migration 1741500114] Falha ao registrar regra combinada:', err)
    }
  },
  (app) => {
    try {
      const record = app.findFirstRecordByFilter(
        'combined_rules',
        'slug = "gps-chegada-trajeto-e-ponto-leitura-fresca"',
      )
      if (record) {
        app.delete(record)
      }
    } catch (_) {}
  },
)
