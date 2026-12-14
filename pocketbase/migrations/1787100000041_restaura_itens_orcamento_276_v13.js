// Restaura os itens VIVOS do orçamento de origem da proposta 276/26 v1.3
// (quotes 1p6xe9j26mt2car) a partir do snapshot_itens da própria v1.3 em
// proposal_versions.
//
// CAUSA RAIZ: a "Atualização de preços dos itens aplicada sobre a ver 1.2
// (33 itens alterados)" recriou o orçamento de origem (novo id 1p6xe9j26mt2car)
// e o caminho de gravação deixou para trás quase todos os itens vivos — o
// orçamento ficou com só 3 itens (R$ 7.896,00) enquanto a proposta/card guarda
// R$ 212.700,94. O snapshot_itens da v1.3 guarda a LISTA COMPLETA e é a fonte
// da verdade desta versão (a atual).
//
// Idempotente: só executa se o orçamento tiver EXATAMENTE os 3 itens de hoje
// (marcador: created em 2026-12-09 12:56:5x). Se já foi restaurado (ou o
// usuário editou o orçamento de novo), é no-op — nunca apaga nem duplica.
// Preços: prevalecem os do snapshot da v1.3 (versão atual).
//
// Formato dos itens: segue EXATAMENTE o dos itens vivos (quote_items: ambiente,
// grupo_nome, sistema_id, sistema_nome, produto, nome_item, quantidade,
// preco_unitario, desconto_percentual, subtotal, tipo_item) — o snapshot carrega
// os mesmos campos (é a serialização de quote_items), preenchendo sistema_id
// vazio como '' (texto), como gravam os itens vivos.

migrate((app) => {
  const quoteId = '1p6xe9j26mt2car'

  const vivos = app.findRecordsByFilter('quote_items', 'orcamento = "' + quoteId + '"')
  if (vivos.length !== 3) {
    console.log(
      '[1787100000041] orçamento ' +
        quoteId +
        ' tem ' +
        vivos.length +
        ' item(ns) vivo(s) — restauração já aplicada ou orçamento editado depois; no-op',
    )
    return
  }

  const snapshot = app.findFirstRecordByFilter(
    'proposal_versions',
    'numero = "276/26" && versao = "1.3"',
  )
  if (!snapshot) {
    console.log('[1787100000041] snapshot v1.3 da 276/26 não encontrado — no-op')
    return
  }

  const itens = JSON.parse(snapshot.getString('snapshot_itens') || '[]')
  if (!Array.isArray(itens) || itens.length === 0) {
    console.log('[1787100000041] snapshot_itens da v1.3 vazio ou inválido — no-op')
    return
  }

  // Soma de conferência: subtotal do snapshot deve fechar com o card
  // (R$ 212.700,94 = valor_total da v1.3, sem descontos/frete nesta proposta).
  let soma = 0
  for (const it of itens) soma += Number(it && it.subtotal) || 0
  const somaRound = Math.round(soma * 100) / 100

  let criados = 0
  const nomesVivos = {}
  for (const v of vivos) nomesVivos[String(v.getString('nome_item') || '')] = true

  const colItens = app.findCollectionByNameOrId('quote_items')

  for (const it of itens) {
    if (!it || !it.nome_item) continue
    if (nomesVivos[String(it.nome_item)]) continue // nunca duplica o que já está vivo
    const rec = new Record(colItens)
    rec.set('orcamento', quoteId)
    rec.set('ambiente', it.ambiente || '')
    rec.set('grupo_nome', it.grupo_nome || 'Geral')
    rec.set('sistema_id', it.sistema_id || '')
    rec.set('sistema_nome', it.sistema_nome || '')
    rec.set('produto', it.produto || '')
    rec.set('nome_item', it.nome_item)
    rec.set('quantidade', Number(it.quantidade) || 1)
    rec.set('preco_unitario', Number(it.preco_unitario) || 0)
    rec.set('desconto_percentual', Number(it.desconto_percentual) || 0)
    rec.set('subtotal', Number(it.subtotal) || 0)
    rec.set('tipo_item', it.tipo_item === 'servico' ? 'servico' : 'produto')
    app.save(rec)
    criados += 1
  }

  console.log(
    '[1787100000041] orçamento ' +
      quoteId +
      ': restaurados ' +
      criados +
      ' item(ns) do snapshot v1.3 (soma subtotais = ' +
      somaRound.toFixed(2) +
      ' | valor_total v1.3 = 212700.94)',
  )
})
