/// <reference path="../pb_data/types.d.ts" />

/**
 * Migration 1741500253: Correção estrutural dos vencimentos da REC-0012 (Proposta 264/26).
 *
 * Contexto (v0.0.497 → continuação, parte financeira):
 * A fatura-mãe REC-0012 (id gr8vxxiu53lpic8) está correta no banco
 * (valor_produtos = 56.948,93 / valor_servicos = 8.170,00). Porém os recebíveis filhos
 * REC-0014/0015/0016 (tipo_documento_financeiro = 'recebivel', tipo = 'servico') foram
 * gravados com R$ 21.706,31 cada — a soma das 3 parcelas de MATERIAIS+SERVIÇOS juntas
 * (65.118,93 ÷ 3) — e a tela os rotula como "Serviços (NFS-e)".
 *
 * Causa estrutural: no bloco generateInstallmentsAfterEmission do serviço de recebíveis,
 * o fallback `Number(invoice.valor_servicos) || ...` caía no total da fatura quando
 * valor_servicos estava 0/ausente, gerando recebível de serviço com valor misto.
 * (A proteção estrutural no front está nesta mesma entrega; aqui corrige-se só o legado.)
 *
 * O que esta migração faz (SOMENTE nos 3 ids exatos, condicional/no-op se já conformes):
 * 1. REC-0014 (opekc94wbemhdlu, 1/3, venc. 20/11/2026): tipo 'produto',
 *    valor = 18982.98 (= duplicata 1 da NF-e de materiais), valor_produtos = 18982.98.
 * 2. REC-0015 (zpkblsf1np95ybb, 2/3, venc. 20/12/2026): tipo 'produto',
 *    valor = 18982.98 (= duplicata 2), valor_produtos = 18982.98.
 * 3. REC-0016 (4rlr47zffnplew8, 3/3, venc. 20/01/2027): tipo 'produto',
 *    valor = 18982.97 (= duplicata 3, ajuste do centavo), valor_produtos = 18982.97.
 *    A parte de serviços (R$ 8.170,00) NÃO tem vencimento próprio ainda (a NFS-e REC-0013
 *    não existe/falhou no historico_status) — conforme instrução do usuário, os 3
 *    vencimentos agora representam os MATERIAIS da NF-e REC-0012; o vencimento dos
 *    serviços nascerá da emissão efetiva da NFS-e. Observação e historico_status atualizados
 *    para deixar a composição explícita.
 *
 * REGRAS INEGOCIÁVEIS: NÃO altera a fatura-mãe (REC-0012 fica intocada — nem valor nem datas);
 * NÃO altera nada na OS (faturamento a partir de OS é somente leitura); NÃO emite, reemite
 * nem dispara qualquer nota; NÃO cria nem renumera REC. Idempotente: em banco vazio/cópia
 * sem esses registros, é no-op; se um recebível já estiver em conformidade, não é tocado.
 */
migrate((app) => {
  const correcoes = [
    {
      id: 'opekc94wbemhdlu',
      numero: 'REC-0014',
      parcela: '1/3',
      vencimento: '2026-11-20 00:00:00.000Z',
      valor: 18982.98,
      obsVenc: 'Vencimento: 2026-11-20',
    },
    {
      id: 'zpkblsf1np95ybb',
      numero: 'REC-0015',
      parcela: '2/3',
      vencimento: '2026-12-20 00:00:00.000Z',
      valor: 18982.98,
      obsVenc: 'Vencimento: 2026-12-20',
    },
    {
      id: '4rlr47zffnplew8',
      numero: 'REC-0016',
      parcela: '3/3',
      vencimento: '2027-01-20 00:00:00.000Z',
      valor: 18982.97,
      obsVenc: 'Vencimento: 2027-01-20',
    },
  ]

  for (const c of correcoes) {
    let rec = null
    try {
      rec = app.findRecordById('invoices', c.id)
    } catch (_) {
      console.log(`[migration 1741500253] ${c.numero} (${c.id}) não encontrada — no-op.`)
      continue
    }

    // Idempotência: só corrige se ainda estiver no estado errado gravado pelo bug
    // (tipo 'servico' com valor misto 21706.31 e sem valor_produtos).
    const tipoAtual = rec.getString('tipo')
    const valorAtual = rec.getFloat('valor')
    const valorProdAtual = rec.getFloat('valor_produtos')
    if (tipoAtual !== 'servico' || valorAtual !== 21706.31 || valorProdAtual !== 0) {
      console.log(
        `[migration 1741500253] ${c.numero} já está em conformidade (tipo=${tipoAtual}, valor=${valorAtual}) — no-op.`,
      )
      continue
    }

    rec.set('tipo', 'produto')
    rec.set('valor', c.valor)
    rec.set('valor_produtos', c.valor)
    rec.set('valor_servicos', 0.0)
    rec.set(
      'observacoes',
      `Contas a Receber — Materiais (NF-e REC-0012) — Parcela ${c.parcela} no Cartão de Crédito — Proposta 264/26 (${c.obsVenc}). Corresponde à duplicata ${c.parcela} da NF-e de materiais (56.948,93 em 3x). A parte de serviços (R$ 8.170,00) terá vencimento próprio gerado na emissão da NFS-e.`,
    )
    const hist = rec.get('historico_status')
    let histList = []
    try {
      histList = typeof hist === 'string' ? JSON.parse(hist || '[]') : hist || []
    } catch (_) {
      histList = []
    }
    histList.push({
      data: new Date().toISOString(),
      status_anterior: 'Emitida',
      novo_status: 'Emitida',
      motivo: `Correção estrutural: este vencimento representa MATERIAIS da NF-e REC-0012 (duplicata ${c.parcela}), não mais a soma mista de materiais+serviços gravada por engano (R$ 21.706,31). Serviços (R$ 8.170,00) terão vencimento próprio na emissão da NFS-e.`,
    })
    rec.set('historico_status', JSON.stringify(histList))

    try {
      app.save(rec)
      console.log(
        `[migration 1741500253] ${c.numero} corrigido: tipo=produto, valor=${c.valor.toFixed(2)}.`,
      )
    } catch (e) {
      console.log(`[migration 1741500253] ERRO ao salvar ${c.numero}: ${e}`)
    }
  }
})
