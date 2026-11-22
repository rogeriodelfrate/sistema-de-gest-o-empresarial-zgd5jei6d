/// <reference path="../pb_data/types.d.ts" />

// Regra do usuário: a empresa pode operar em qualquer município do Brasil —
// o GPS de ponto e frota aceita apontamentos em qualquer lugar do território
// nacional, sem validação restrita a São Paulo.
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('combined_rules')
    if (!col) {
      console.warn('[migration 1786695118019] Coleção combined_rules não encontrada.')
      return
    }

    const ruleData = {
      slug: 'empresa-opera-qualquer-municipio-gps-nacional',
      titulo:
        'GPS nacional: a empresa pode operar em qualquer município do Brasil — ponto e frota aceitam apontamentos em qualquer lugar',
      descricao:
        'A empresa pode operar em qualquer município do Brasil: o GPS de ponto e frota deve aceitar apontamentos em qualquer lugar do território nacional, sem validação restrita a São Paulo. Nenhuma checagem de cidade, raio a partir de SP ou geofence municipal pode bloquear um registro. O único critério de aceitação permanece a qualidade da própria leitura GPS (precisão/idade da posição, leitura fresca ≤ 50m). A checagem de rodízio do Centro Expandido (SP) segue existindo apenas como alerta legal de rodízio municipal, nunca como validação de onde o funcionário pode estar.',
      status: 'ativo',
      categoria: 'Ponto & Jornada',
      ordem: 26,
      observacao_pendente:
        'Relato do usuário: apontamentos fora da cidade de São Paulo falhavam no GPS do ponto e da frota. Verificado que geolocationService/timeClockService/VehicleUsageLogDialog já aceitam coordenadas de qualquer município (geocodificação sem cidade fixa, proximidade medida contra locais cadastrados de qualquer cidade); regra registrada para impedir reintrodução de geofence restritivo.',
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
        console.log(
          '[migration 1786695118019] Regra combinada atualizada com sucesso:',
          ruleData.slug,
        )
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
        console.log('[migration 1786695118019] Regra combinada criada com sucesso:', ruleData.slug)
      }
    } catch (err) {
      console.warn('[migration 1786695118019] Falha ao registrar regra combinada:', err)
    }
  },
  (app) => {
    try {
      const record = app.findFirstRecordByFilter(
        'combined_rules',
        'slug = "empresa-opera-qualquer-municipio-gps-nacional"',
      )
      if (record) {
        app.delete(record)
      }
    } catch (_) {}
  },
)
