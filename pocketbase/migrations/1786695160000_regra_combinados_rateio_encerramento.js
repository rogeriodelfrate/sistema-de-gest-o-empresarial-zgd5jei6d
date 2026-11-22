// v0.0.764 — REGRA COMBINADOS (categoria Fiscal, ordem 46): fatura de rateio
// proporcional no encerramento de contrato. Palavras do usuário: o mecanismo JÁ
// ESTEVE FUNCIONANDO e comprovado em simulação, foi desativado/perdido em
// refatoração e o caso CON-023 só foi resolvido com backfill manual. Portanto:
// (1) o fluxo de encerramento DEVE sempre gerar a fatura de rateio proporcional
// (helper pocketbase/hooks/contracts_rateio.js chamado pela rota terminate) e
// (2) os validadores de emissão DEVEM usar o valor proporcional quando houver
// rateio. PROIBIDO remover/desativar esse fluxo em qualquer refatoração futura
// sem autorização expressa do usuário.
//
// Padrão das migrations anteriores de combined_rules (ex. 1786695118016, ordem
// 45 da categoria Fiscal). Ordem 46 = próxima livre (43/44/45 ocupadas).
// PROVA inline (roda só no apply): reler o registro criado e asserir conteúdo.

migrate(
  (app) => {
    // Idempotência: slug já existente → no-op.
    let existente = null
    try {
      existente = app.findFirstRecordByData(
        'combined_rules',
        'slug',
        'rateio-proporcional-encerramento-contrato',
      )
    } catch (_) {}

    if (!existente) {
      const col = app.findCollectionByNameOrId('combined_rules')
      const rec = new Record(col)
      rec.set('categoria', 'Fiscal')
      rec.set('ordem', 46)
      rec.set('status', 'ativo')
      rec.set('slug', 'rateio-proporcional-encerramento-contrato')
      rec.set('titulo', 'Fatura de rateio proporcional no encerramento de contrato é permanente')
      rec.set(
        'descricao',
        'O mecanismo de fatura de rateio proporcional no encerramento de contrato JÁ ESTEVE FUNCIONANDO ' +
          'e foi comprovado em simulação (valor correto e fatura pronta no último dia). Foi desativado/' +
          'perdido em refatoração e o caso CON-023 (Cond Alto da Lapa 2) só foi resolvido com backfill ' +
          'manual (REC-0074, R$ 870,00). Portanto: o fluxo de encerramento DEVE sempre gerar a fatura de ' +
          'rateio proporcional — helper pocketbase/hooks/contracts_rateio.js (globalThis.__rateioEncerramento) ' +
          'chamado pela rota POST /backend/v1/contracts/terminate — e os validadores de emissão (run-routine ' +
          'e validate-routine do cron_invoices.js, e o ContractValidationDialog do frontend) DEVEM usar o ' +
          'valor PROPORCIONAL quando houver rateio (fórmula: (valor mensal / dias do mês) × dia final — ex. ' +
          'CON-023: 20/30 de R$ 1.305,00 ≈ R$ 870,00). PROIBIDO remover ou desativar esse fluxo em qualquer ' +
          'refatoração futura sem autorização expressa do usuário.',
      )
      rec.set('observacao_pendente', '')
      rec.set('data_registro', '2026-11-22 00:00:00.000Z')
      rec.set('data_ultima_atualizacao', '2026-11-22 00:00:00.000Z')
      app.save(rec)
    }

    // ---- PROVA INLINE (só no apply): reler e asserir conteúdo ----
    const prova = app.findFirstRecordByData(
      'combined_rules',
      'slug',
      'rateio-proporcional-encerramento-contrato',
    )
    if (!prova) {
      throw new Error('PROVA: regra de rateio do encerramento não encontrada após criação.')
    }
    const textoProva = String(prova.get('descricao') || '')
    if (
      textoProva.indexOf('rateio proporcional') === -1 ||
      textoProva.indexOf('CON-023') === -1 ||
      textoProva.indexOf('contracts_rateio.js') === -1
    ) {
      throw new Error('PROVA: conteúdo da regra de rateio divergente do esperado.')
    }
    if (prova.getString('categoria') !== 'Fiscal' || prova.getString('status') !== 'ativo') {
      throw new Error('PROVA: categoria/status da regra divergentes (esperado Fiscal/ativo).')
    }
    if (prova.getInt('ordem') !== 46) {
      throw new Error('PROVA: ordem da regra divergente (esperado 46).')
    }
    console.log(
      '[regra-combinados] Regra Fiscal/ordem 46 (rateio proporcional no encerramento) gravada e provada: id=' +
        prova.id,
    )
  },
  (app) => {
    try {
      const rec = app.findFirstRecordByData(
        'combined_rules',
        'slug',
        'rateio-proporcional-encerramento-contrato',
      )
      if (rec) app.delete(rec)
    } catch (_) {}
  },
)
