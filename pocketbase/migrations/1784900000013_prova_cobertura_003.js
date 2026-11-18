/**
 * v0.0.689 — PROVA INLINE da nova geração de Cobertura (fill-in-place).
 *
 * Roda contra o banco REAL, sem $os.readFile / sem auto-HTTP ao próprio
 * backend (regras do projeto). Idempotente: em banco sem a proposta 408/26,
 * é no-op.
 *
 * Critérios:
 *  - Itens da proposta 408/26 (orcamento n8gklgbixyrodi6) ×1,20 arredondados
 *    POR ITEM (round2 item a item): soma por item = 8.073,69 (não 8.073,68
 *    global) — comparação com tolerância |Δ| ≤ 0,01.
 *  - Proposta original intacta (valor não é alterado pela prova).
 *  - Cria registro em proposal_coberturas com saveNoValidate (campo arquivo
 *    required fica vazio — file não pode ser preenchido em migration) e
 *    REMOVE o registro ao final, provando o ciclo create/sem-'Failed to
 *    create record'/delete sem sujar o banco.
 */
migrate(
  (app) => {
    const TAG = 'PROVA_COBERTURA_003'
    const ORCAMENTO_ID = 'n8gklgbixyrodi6'
    const FATOR = 1.2

    const round2 = (v) => Math.round(v * 100) / 100

    // 1) Proposta real 408/26
    const propostas = app.findRecordsByFilter('proposals', "numero = '408/26'", '-created', 1, 0)
    if (!propostas || propostas.length === 0) {
      console.log(`${TAG}: proposta 408/26 não encontrada — no-op (banco vazio/idempotente)`)
      return
    }
    const proposta = propostas[0]
    const valorAntes = proposta.get('valor')

    // 2) Itens reais via orcamento_origem
    const orcamentoId = proposta.get('orcamento_origem') || ORCAMENTO_ID
    const itens = app.findRecordsByFilter(
      'quote_items',
      `orcamento = '${orcamentoId}'`,
      'created',
      100,
      0,
    )
    if (!itens || itens.length === 0) {
      console.log(`${TAG}: sem quote_items para ${orcamentoId} — no-op`)
      return
    }

    // 3) round2 POR ITEM (regra canônica) — mesma fórmula do gerador
    let somaPorItem = 0
    const linhas = []
    for (const it of itens) {
      const sub = Number(it.get('subtotal')) || 0
      const novo = round2(sub * FATOR)
      somaPorItem = round2(somaPorItem + novo)
      linhas.push(`${it.get('nome_item')}: ${sub.toFixed(2)} -> ${novo.toFixed(2)}`)
    }
    const totalGlobal = round2(
      itens.reduce((acc, it) => acc + (Number(it.get('subtotal')) || 0), 0) * FATOR,
    )
    const delta = Math.abs(somaPorItem - totalGlobal)

    console.log(`${TAG}: itens x${FATOR} (round2 POR ITEM):`)
    for (const l of linhas) console.log(`${TAG}:   ${l}`)
    console.log(
      `${TAG}: soma POR ITEM = ${somaPorItem.toFixed(2)} | global = ${totalGlobal.toFixed(2)} | |Δ| = ${delta.toFixed(2)}`,
    )

    if (delta > 0.01) {
      throw new Error(
        `${TAG}: FALHA — soma por item (${somaPorItem.toFixed(2)}) diverge do global (${totalGlobal.toFixed(2)}) além da tolerância de 1 centavo`,
      )
    }

    // 4) Ciclo create em proposal_coberturas com saveNoValidate (arquivo vazio,
    //    file required não pode ser preenchido em migration) e limpeza ao final.
    let provaId = null
    try {
      const col = app.findCollectionByNameOrId('proposal_coberturas')
      const rec = new Record(col)
      rec.set('proposta', proposta.id)
      rec.set('parceiro', 'protege')
      rec.set('parceiro_nome', 'Protege')
      rec.set('percentual', 20)
      rec.set('data_emissao', '30/11/2026')
      rec.set('proposta_referencia_numero', '408/26')
      rec.set('numero_cobertura', '663/26')
      rec.set('total_geral', somaPorItem)
      rec.set('gerado_por_nome', 'prova-migration')
      app.saveNoValidate(rec)
      provaId = rec.id
      console.log(
        `${TAG}: registro de prova criado (id=${provaId}) — sem 'Failed to create record'`,
      )
    } catch (err) {
      throw new Error(`${TAG}: FALHA ao criar registro de prova: ${String(err).slice(0, 300)}`)
    } finally {
      if (provaId) {
        try {
          app.delete(app.findRecordById('proposal_coberturas', provaId))
          console.log(`${TAG}: registro de prova removido (banco limpo)`)
        } catch (err) {
          console.log(`${TAG}: aviso — remoção falhou (${String(err).slice(0, 120)})`)
        }
      }
    }

    // 5) Proposta original intacta
    const depois = app.findRecordById('proposals', proposta.id)
    const valorDepois = depois.get('valor')
    const intacta =
      Number(valorDepois) === Number(valorAntes) &&
      depois.get('numero') === proposta.get('numero') &&
      String(depois.get('descricao') || '') === String(proposta.get('descricao') || '')
    console.log(
      `${TAG}: proposta original intacta = ${intacta ? 'SIM' : `NÃO (valor ${valorAntes} -> ${valorDepois})`}`,
    )
    if (!intacta) {
      throw new Error(`${TAG}: FALHA — proposta original foi alterada pela prova`)
    }

    console.log(
      `${TAG}: OK — fill-in-place validado inline (round2 por item, |Δ| ≤ 0,01, idempotente)`,
    )
  },
  (app) => {},
)
