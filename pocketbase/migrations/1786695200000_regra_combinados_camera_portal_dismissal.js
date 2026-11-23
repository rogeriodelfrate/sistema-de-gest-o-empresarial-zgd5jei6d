// v0.0.771 — REGRA COMBINADOS (categoria "Frota & Veículos", próxima ordem livre):
// FOTO AO VIVO NO ABASTECIMENTO — o modal LiveCameraCaptureModal renderiza via
// createPortal em document.body, FORA da DialogContent (Radix) do diálogo de
// abastecimento. Todo toque na câmera é lido como interação/foco externo e FECHA
// o diálogo pai (onOpenChange(false)), descartando o formulário antes do submit —
// era exatamente o bug relatado ("clico em salvar e o sistema fecha a tela sem
// concluir o registro"). Com foto da galeria o input está dentro do próprio
// diálogo, por isso funcionava.
// REGRA PERMANENTE: qualquer diálogo Radix que hospede um componente renderizado
// em portal externo (câmera ao vivo, assinatura em canvas, seletor em body) DEVE
// bloquear o dismissal enquanto o portal estiver aberto — onInteractOutside,
// onFocusOutside e onEscapeKeyDown com e.preventDefault(), além de guard em
// onOpenChange. Vale para TODO o sistema (não restrito ao caso do exemplo).
// Referência: VehicleRefuelingDialog.tsx (onOpenChange + handlers no DialogContent).
//
// Ordem máxima existente na categoria "Frota & Veículos": 30 (regra da chegada
// pré-preenchida). Usa 31. Padrão das migrations anteriores de combined_rules
// (ex. 1786695160000). PROVA inline (só no apply): reler o registro e asserir.
migrate(
  (app) => {
    // Idempotência: slug já existente → no-op.
    let existente = null
    try {
      existente = app.findFirstRecordByData(
        'combined_rules',
        'slug',
        'dialog-portal-camera-bloqueio-dismissal',
      )
    } catch (_) {}

    if (!existente) {
      const col = app.findCollectionByNameOrId('combined_rules')
      const rec = new Record(col)
      rec.set('categoria', 'Frota & Veículos')
      rec.set('ordem', 31)
      rec.set('status', 'ativo')
      rec.set('slug', 'dialog-portal-camera-bloqueio-dismissal')
      rec.set(
        'titulo',
        'Diálogo que hospeda câmera ao vivo (ou qualquer portal externo) deve bloquear o fechamento por interação externa',
      )
      rec.set(
        'descricao',
        'FOTO AO VIVO NO ABASTECIMENTO — causa-raiz estrutural: o LiveCameraCaptureModal renderiza via ' +
          'createPortal em document.body, FORA da DialogContent (Radix) do diálogo de abastecimento. Todo ' +
          'toque na câmera é lido como interação/foco externo e fecha o diálogo pai (onOpenChange(false)), ' +
          'descartando o formulário antes do submit — o usuário tirava a foto ao vivo, clicava em salvar e o ' +
          'sistema fechava a tela sem registrar o abastecimento; pela galeria funcionava porque o input fica ' +
          'dentro do próprio diálogo. REGRA PERMANENTE: qualquer diálogo Radix que hospede componente ' +
          'renderizado em portal externo (câmera ao vivo, assinatura em canvas, seletor em body) DEVE bloquear ' +
          'o dismissal enquanto o portal estiver aberto — onInteractOutside, onFocusOutside e onEscapeKeyDown ' +
          'com e.preventDefault(), além de guard em onOpenChange. Vale para todo o sistema (Frota, OS, ' +
          'Atestados, Sinistros — todos usam a mesma câmera ao vivo). Correção de referência: ' +
          'VehicleRefuelingDialog.tsx. PROIBIDO remover essa proteção em refatoração futura sem autorização ' +
          'expressa do usuário.',
      )
      rec.set('observacao_pendente', '')
      rec.set('data_registro', '2026-11-23 00:00:00.000Z')
      rec.set('data_ultima_atualizacao', '2026-11-23 00:00:00.000Z')
      app.save(rec)
    }

    // ---- PROVA INLINE (só no apply): reler e asserir conteúdo ----
    const prova = app.findFirstRecordByData(
      'combined_rules',
      'slug',
      'dialog-portal-camera-bloqueio-dismissal',
    )
    if (!prova) {
      throw new Error('PROVA: regra de bloqueio de dismissal (câmera em portal) não encontrada.')
    }
    const textoProva = String(prova.get('descricao') || '')
    if (
      textoProva.indexOf('createPortal') === -1 ||
      textoProva.indexOf('onInteractOutside') === -1 ||
      textoProva.indexOf('VehicleRefuelingDialog') === -1
    ) {
      throw new Error('PROVA: conteúdo da regra de bloqueio de dismissal divergente do esperado.')
    }
    if (
      prova.getString('categoria') !== 'Frota & Veículos' ||
      prova.getString('status') !== 'ativo'
    ) {
      throw new Error('PROVA: categoria/status divergentes (esperado Frota & Veículos/ativo).')
    }
    if (prova.getInt('ordem') !== 31) {
      throw new Error('PROVA: ordem divergente (esperado 31).')
    }
    console.log(
      '[regra-combinados] Regra Frota/ordem 31 (bloqueio de dismissal com portal de câmera) gravada e provada: id=' +
        prova.id,
    )
  },
  (app) => {
    try {
      const rec = app.findFirstRecordByData(
        'combined_rules',
        'slug',
        'dialog-portal-camera-bloqueio-dismissal',
      )
      if (rec) app.delete(rec)
    } catch (_) {}
  },
)
