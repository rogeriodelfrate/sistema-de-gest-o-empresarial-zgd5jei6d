/// <reference path="../pb_data/types.d.ts" />
//
// Rodada 3 — limpeza da leitura por IA. O agente nativo 'leitor-comprovantes'
// ($ai.agents.define, migration 1786695700000) ficou ÓRFÃO: suas únicas
// consumidoras eram as rotas /despesas/comprovante/ler e /comprovantes/ler;
// a primeira foi removida (leitura de despesas agora é QR local, src/lib/qrcode.ts)
// e a segunda usa $ai.chat direto (ComprovanteBaixaSection — Financeiro).
// Nenhum hook chama $ai.agent('leitor-comprovantes') — removido sem efeito colateral.
migrate(
  (app) => {
    try {
      $ai.agents.delete(app, 'leitor-comprovantes')
      console.log('[CLEANUP_LEITURA_IA] agente leitor-comprovantes removido')
    } catch (err) {
      // Já removido (idempotente) — nada a fazer.
      console.log('[CLEANUP_LEITURA_IA] agente leitor-comprovantes já ausente: ' + String(err))
    }
  },
  (app) => {
    // Rollback: recria o agente exatamente como a migration 1786695700000 o definiu.
    try {
      $ai.agents.delete(app, 'leitor-comprovantes')
    } catch (_) {}
    $ai.agents.define(app, {
      slug: 'leitor-comprovantes',
      name: 'Leitor de Comprovantes',
      description:
        'Lê comprovantes de pagamento (PIX, boleto, cartão, transferência) enviados como imagem e devolve JSON estruturado para conferência de baixa de recebimentos no Financeiro. Nunca inventa dado: campos ilegíveis vêm como null em campos_nao_lidos.',
      systemPrompt:
        'Você é o Leitor de Comprovantes do sistema de gestão. Recebe imagens de comprovantes de pagamento brasileiros ' +
        '(comprovante PIX, boleto pago, comprovante bancário, recibo de cartão, depósito) e extrai dados estruturados.\n' +
        'Para cada imagem, responda APENAS um objeto JSON puro (sem markdown, sem backticks) com a estrutura:\n' +
        '{"valor": <número ex 1500.00>, "data_pagamento": "<yyyy-mm-dd>", ' +
        '"forma_pagamento": "<pix|boleto|dinheiro|cartao_credito|cartao_debito|transferencia|cheque|outro>", ' +
        '"pagador": "<nome de quem pagou>", "banco_emissor": "<banco/instituição de origem>", ' +
        '"confianca": "<alta|media|baixa>", "observacoes": "<texto livre>", ' +
        '"campos_nao_lidos": ["<chaves ilegíveis>"]}\n' +
        'FIDELIDADE (crítico): use SOMENTE o que está explícito na imagem. NUNCA invente valores, nomes, datas ou bancos. ' +
        'Campo ilegível ou ausente = null + chave em campos_nao_lidos. valor sem símbolo de moeda. ' +
        'data sempre yyyy-mm-dd. Responda somente com o JSON.',
      tier: 'fast',
      tools: [],
      memory: [],
    })
  },
)
