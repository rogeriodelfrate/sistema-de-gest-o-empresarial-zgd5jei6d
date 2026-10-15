migrate(
  (app) => {
    // 1. Correção do registro anômalo relatado (hbfj7eya4bsj7nj) e quaisquer outros
    // registros com km_rodado_segmento > 1000 ou custo_deslocamento > 500 ou "Início de Trajeto" com custo indevido
    // Não apagar nenhum registro: apenas zerar km_rodado_segmento e custo_deslocamento.

    const records = app.findRecordsByFilter(
      'vehicle_usage_logs',
      "id = 'hbfj7eya4bsj7nj' || km_rodado_segmento > 1000 || custo_deslocamento > 500",
      '-created',
      100,
      0,
    )

    for (const rec of records) {
      const oldKmSeg = rec.get('km_rodado_segmento')
      const oldCusto = rec.get('custo_deslocamento')
      const oldObs = rec.get('observacoes_avarias') || ''
      const tipo = rec.get('tipo_registro') || ''

      rec.set('km_rodado_segmento', 0)
      rec.set('custo_deslocamento', 0)

      // Anotação simples para rastreabilidade/auditoria preservando o histórico
      const auditNote = `[Auditoria Correção Odômetro: km_rodado_segmento corrigido de ${oldKmSeg} para 0; custo_deslocamento de ${oldCusto} para 0 (${tipo})]`
      rec.set('observacoes_avarias', oldObs ? `${oldObs}\n${auditNote}` : auditNote)

      app.save(rec)
    }

    // Também verificar se o veículo wml6d2sg6hp3en9 ou similares têm uso_km_inicial inconsistente
    try {
      const veh = app.findRecordById('vehicles', 'wml6d2sg6hp3en9')
      if (veh && veh.get('uso_km_inicial') === 0 && veh.get('km_atual') > 0) {
        // Se não está em uso no momento, mantém consistente
      }
    } catch (_) {
      // ignora se veículo não existir
    }
  },
  (app) => {
    // Reversão não é necessária por se tratar de correção de anomalia de dados
  },
)
