// v0.0.765 — CORREÇÃO DO TEXTO da regra Combinados
// (categoria Fiscal, ordem 46, slug rateio-proporcional-encerramento-contrato).
//
// A migration 1786695160000 criou a regra, mas o texto gravado ficou incompleto
// em relação ao ponto do usuário: faltavam (i) que a validação de emissão
// VOLTOU a exigir o valor mensal integral depois da regressão e (ii) a exigência
// de verificar regressão do rateio antes de commitar qualquer alteração no
// fluxo de encerramento/validação. Esta migration é idempotente: em banco sem o
// registro, cria a regra completa; em banco com o registro, atualiza descricao/
// titulo/data_ultima_atualizacao (o arquivo 1786695160000 já está aplicado e
// não pode ser editado).
//
// PROVA inline (roda só no apply): reler o registro e asserir o conteúdo.

migrate(
  (app) => {
    const TITULO =
      'Fatura de rateio proporcional no encerramento de contrato é permanente (já funcionava e foi perdida)'
    const DESCRICAO =
      'PONTO DO USUÁRIO: o rateio proporcional no encerramento de contrato JÁ ESTAVA FUNCIONANDO — provado em ' +
      'simulação com o caso CON-023 (Cond Alto da Lapa 2): fatura REC-0074 de R$ 870,00, proporcional de 20/30 ' +
      'de novembro sobre R$ 1.305,00. Em uma atualização o mecanismo foi DESATIVADO/PERDIDO e a validação de ' +
      'emissão voltou a exigir o valor mensal INTEGRAL, o que exigiu backfill manual da fatura. A partir de ' +
      'agora vale, permanentemente: ' +
      '(a) ENCERRAMENTO de contrato gera OBRIGATORIAMENTE a fatura de rateio proporcional — helper ' +
      'pocketbase/hooks/contracts_rateio.js (globalThis.__rateioEncerramento) chamado pela rota POST ' +
      '/backend/v1/contracts/terminate; base proporcional = (valor mensal / dias do mês) × dias corridos até a ' +
      'data_fim, arredondada em centavos; ' +
      '(b) VALIDAÇÃO DE EMISSÃO usa o valor PROPORCIONAL quando houver rateio, NUNCA o mensal integral ' +
      '(validadores run-routine e validate-routine do cron_invoices.js e ContractValidationDialog do frontend); ' +
      '(c) QUALQUER alteração no fluxo de encerramento/validação deve VERIFICAR REGRESSÃO DO RATEIO antes de ' +
      'commitar (simulação com contrato encerrado confirmando fatura proporcional e validação pelo valor ' +
      'proporcional). PROIBIDO remover ou desativar esse fluxo sem autorização expressa do usuário.'

    let rec = null
    try {
      rec = app.findFirstRecordByData(
        'combined_rules',
        'slug',
        'rateio-proporcional-encerramento-contrato',
      )
    } catch (_) {}

    if (!rec) {
      // Banco sem o registro (replay em cópia zerada): cria a regra completa.
      const col = app.findCollectionByNameOrId('combined_rules')
      rec = new Record(col)
      rec.set('categoria', 'Fiscal')
      rec.set('ordem', 46)
      rec.set('status', 'ativo')
      rec.set('slug', 'rateio-proporcional-encerramento-contrato')
      rec.set('data_registro', '2026-11-22 00:00:00.000Z')
    }
    rec.set('titulo', TITULO)
    rec.set('descricao', DESCRICAO)
    rec.set('observacao_pendente', '')
    rec.set('data_ultima_atualizacao', '2026-11-22 00:00:00.000Z')
    app.save(rec)

    // ---- PROVA INLINE (só no apply): reler e asserir conteúdo ----
    const prova = app.findFirstRecordByData(
      'combined_rules',
      'slug',
      'rateio-proporcional-encerramento-contrato',
    )
    if (!prova) {
      throw new Error('PROVA: regra de rateio do encerramento não encontrada após gravação.')
    }
    const texto = String(prova.get('descricao') || '')
    const ancoras = [
      'JÁ ESTAVA FUNCIONANDO',
      'REC-0074',
      'R$ 870,00',
      'DESATIVADO/PERDIDO',
      'mensal INTEGRAL',
      '(valor mensal / dias do mês)',
      'data_fim',
      'PROPORCIONAL quando houver rateio',
      'VERIFICAR REGRESSÃO DO RATEIO',
    ]
    for (let i = 0; i < ancoras.length; i++) {
      if (texto.indexOf(ancoras[i]) === -1) {
        throw new Error('PROVA: âncora ausente no texto da regra: ' + ancoras[i])
      }
    }
    if (prova.getString('categoria') !== 'Fiscal' || prova.getString('status') !== 'ativo') {
      throw new Error('PROVA: categoria/status divergentes (esperado Fiscal/ativo).')
    }
    if (prova.getInt('ordem') !== 46) {
      throw new Error('PROVA: ordem divergente (esperado 46).')
    }
    console.log(
      '[regra-combinados] Texto da regra Fiscal/ordem 46 (rateio encerramento) atualizado e provado: id=' +
        prova.id,
    )
  },
  (app) => {
    // down: restaura o texto original da 1786695160000 (sem os itens acrescidos).
    try {
      const rec = app.findFirstRecordByData(
        'combined_rules',
        'slug',
        'rateio-proporcional-encerramento-contrato',
      )
      if (rec) {
        rec.set('titulo', 'Fatura de rateio proporcional no encerramento de contrato é permanente')
        rec.set(
          'descricao',
          'O mecanismo de fatura de rateio proporcional no encerramento de contrato JÁ ESTEVE FUNCIONANDO ' +
            'e foi comprovado em simulação (valor correto e fatura pronta no último dia). Foi desativado/' +
            'perdido em refatoração e o caso CON-023 (Cond Alto da Lapa 2) só foi resolvido com backfill ' +
            'manual (REC-0074, R$ 870,00).',
        )
        app.save(rec)
      }
    } catch (_) {}
  },
)
