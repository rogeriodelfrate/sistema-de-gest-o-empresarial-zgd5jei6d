/// <reference path="../pb_data/types.d.ts" />

/**
 * Migration 1786695117713 — PROVA (inline, sem auto-chamada HTTP):
 * simula a validação de emissão da REC-069 contra o banco real, replicando a
 * verificação que bloqueia a emissão (invoice_items da fatura), e registra o
 * resultado na trilha de auditoria (combined_rules).
 */
migrate((app) => {
  const linhas = []

  const rec069 = app.findFirstRecordByData('invoices', 'numero', 'REC-069')
  if (!rec069) throw new Error('PROVA REC-069: fatura não encontrada')

  const itens = app.findRecordsByFilter(
    'invoice_items',
    `fatura = "${rec069.id}"`,
    'created',
    100,
    0,
  )

  let soma = 0
  const detalhes = []
  for (let i = 0; i < itens.length; i++) {
    const it = itens[i]
    const sub = it.getFloat('subtotal') || 0
    soma += sub
    detalhes.push(
      `${it.getString('nome_item')} | qtd ${it.getFloat('quantidade')} x R$ ${it
        .getFloat('preco_unitario')
        .toFixed(2)} = R$ ${sub.toFixed(2)} | LC116 ${it.getString('lc116') || '-'} (6d: ${
        it.getString('lc116_codigo6') || '-'
      }) | cod.mun ${it.getString('codigo_municipal') || '-'} | NCM ${it.getString('ncm') || '-'}`,
    )
  }

  const valorFatura = rec069.getFloat('valor') || 0
  const valorServicos = rec069.getFloat('valor_servicos') || 0
  const passa = itens.length > 0 && Math.abs(soma - valorFatura) <= 0.01

  linhas.push(`PROVA REC-069 — validação de emissão simulada (inline, banco real)`)
  linhas.push(
    `Fatura: ${rec069.getString('numero')} | tipo ${rec069.getString('tipo')} | ${rec069.getString('nota_divisao')}`,
  )
  linhas.push(`Itens encontrados em invoice_items: ${itens.length}`)
  detalhes.forEach((d) => linhas.push(`  - ${d}`))
  linhas.push(
    `Soma dos itens: R$ ${soma.toFixed(2)} | valor fatura: R$ ${valorFatura.toFixed(2)} | valor_servicos: R$ ${valorServicos.toFixed(2)}`,
  )
  linhas.push(
    `RESULTADO: ${passa ? 'PASSOU — emissão NÃO é mais recusada por falta de itens' : 'FALHOU'}`,
  )

  const texto = linhas.join('\n')
  console.log(`[PROVA REC-069] ${texto.replace(/\n/g, ' || ')}`)

  // Registro da prova na trilha de auditoria
  const agora = new Date().toISOString().replace('T', ' ').slice(0, 19) + '.000Z'
  const slug = 'prova_rec069_invoice_items_backfill'
  let regra = null
  try {
    regra = app.findFirstRecordByFilter('combined_rules', `slug = "${slug}"`)
  } catch (_) {}
  if (!regra) {
    const col = app.findCollectionByNameOrId('combined_rules')
    regra = new Record(col)
    regra.set('titulo', 'Prova REC-069 — itens backfillados em invoice_items')
    regra.set('descricao', texto)
    regra.set('slug', slug)
    regra.set('status', 'ativo')
    regra.set('categoria', 'auditoria')
    regra.set('data_registro', agora)
  } else {
    regra.set('descricao', texto)
  }
  regra.set('data_ultima_atualizacao', agora)
  app.save(regra)

  if (!passa) {
    throw new Error(
      `PROVA REC-069 FALHOU: ${itens.length} itens, soma R$ ${soma.toFixed(2)}, fatura R$ ${valorFatura.toFixed(2)}`,
    )
  }
}, null)
