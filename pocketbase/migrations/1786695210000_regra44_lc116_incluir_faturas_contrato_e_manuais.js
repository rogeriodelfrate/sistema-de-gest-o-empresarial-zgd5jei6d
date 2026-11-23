// v0.0.772 — REGRA COMBINADOS 44 (categoria Fiscal, ordem 44): estende a regra
// existente (slug notas-servico-agrupadas-por-codigo-lc116) para cobrir TAMBÉM
// FATURAS DE CONTRATO e FATURAS MANUAIS — decisão do usuário nesta rodada.
// NÃO cria regra nova (aborta se não encontrar a original — nunca duplicar).
//
// PROVA INLINE NO APPLY (só no apply, contra o banco real): reler o registro
// e asserir que a descrição menciona propostas, Ordens de Serviço, FATURAS DE
// CONTRATO e FATURAS MANUAIS, com slug e ordem preservados.
migrate(
  (app) => {
    const SLUG = 'notas-servico-agrupadas-por-codigo-lc116'
    const ANCORAS_ESPERADAS = [
      'Quando houver propostas ou Ordens de Serviço com códigos de serviço (LC 116) diferentes',
    ]
    const FRASE_NOVA =
      'Quando houver propostas, Ordens de Serviço, FATURAS DE CONTRATO ou FATURAS MANUAIS com códigos de serviço (LC 116) diferentes'

    let regra = null
    try {
      regra = app.findFirstRecordByData('combined_rules', 'slug', SLUG)
    } catch (_) {
      regra = null
    }
    if (!regra) {
      throw new Error(
        '[regra44] Regra Combinados "' +
          SLUG +
          '" não encontrada — ABORTADO (nunca criar duplicata).',
      )
    }
    if (regra.getInt('ordem') !== 44) {
      throw new Error(
        '[regra44] Regra "' +
          SLUG +
          '" tem ordem ' +
          regra.getInt('ordem') +
          ', esperada 44 — ABORTADO.',
      )
    }

    const descAtual = String(regra.getString('descricao') || '')
    let novaDesc = descAtual
    if (descAtual.indexOf('FATURAS DE CONTRATO') !== -1) {
      console.log('[regra44] Descrição já menciona FATURAS DE CONTRATO — nada a fazer.')
    } else {
      const ancora = ANCORAS_ESPERADAS[0]
      const idx = descAtual.indexOf(ancora)
      if (idx === -1) {
        throw new Error(
          '[regra44] Texto atual da regra 44 diverge do esperado — ABORTADO para inspeção. Texto: ' +
            descAtual,
        )
      }
      novaDesc = descAtual.slice(0, idx) + FRASE_NOVA + descAtual.slice(idx + ancora.length)
      if (novaDesc === descAtual) {
        throw new Error('[regra44] Substituição por âncora não produziu mudança — ABORTADO.')
      }
      regra.set('descricao', novaDesc)
      regra.set('data_ultima_atualizacao', new Date().toISOString().slice(0, 10))
      app.save(regra)
    }

    // ---- PROVA INLINE: reler e asserir ----
    const prova = app.findFirstRecordByData('combined_rules', 'slug', SLUG)
    if (!prova) throw new Error('[regra44] PROVA: regra sumiu após update.')
    const texto = String(prova.getString('descricao') || '')
    const exigidos = [
      'propostas',
      'Ordens de Serviço',
      'FATURAS DE CONTRATO',
      'FATURAS MANUAIS',
      'códigos de serviço (LC 116) diferentes',
      'agrupadas por código',
    ]
    for (let i = 0; i < exigidos.length; i++) {
      if (texto.indexOf(exigidos[i]) === -1) {
        throw new Error(
          '[regra44] PROVA FALHOU: descrição sem "' + exigidos[i] + '". Texto: ' + texto,
        )
      }
    }
    if (prova.getInt('ordem') !== 44 || prova.getString('categoria') !== 'Fiscal') {
      throw new Error('[regra44] PROVA FALHOU: ordem/categoria divergentes.')
    }
    // Única regra com esse slug (sem duplicata):
    const todas = app.findRecordsByFilter('combined_rules', 'slug = "' + SLUG + '"', 'id', 10, 0)
    if (!todas || todas.length !== 1) {
      throw new Error(
        '[regra44] PROVA FALHOU: ' +
          (todas ? todas.length : 0) +
          ' registros com o slug — esperado 1.',
      )
    }
    console.log(
      '[regra44] PROVA OK: regra ' +
        prova.id +
        ' (Fiscal/ordem 44) atualizada e provada — cobre propostas, OS, faturas de contrato e faturas manuais.',
    )
  },
  (app) => {
    // Revert: restaura o texto original da regra 44.
    try {
      const regra = app.findFirstRecordByData(
        'combined_rules',
        'slug',
        'notas-servico-agrupadas-por-codigo-lc116',
      )
      if (!regra) return
      const desc = String(regra.getString('descricao') || '')
      const nova = regra.getString('descricao')
      const FRASE_NOVA =
        'Quando houver propostas, Ordens de Serviço, FATURAS DE CONTRATO ou FATURAS MANUAIS com códigos de serviço (LC 116) diferentes'
      if (String(nova).indexOf('FATURAS DE CONTRATO') !== -1) {
        regra.set(
          'descricao',
          desc.replace(
            FRASE_NOVA,
            'Quando houver propostas ou Ordens de Serviço com códigos de serviço (LC 116) diferentes',
          ),
        )
        app.save(regra)
      }
    } catch (_) {}
  },
)
