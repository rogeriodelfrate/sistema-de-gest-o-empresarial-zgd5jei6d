/// <reference path="../pb_data/types.d.ts" />
//
// Fase 2 — Leitura de comprovante por foto (baixa de recebimentos, Financeiro).
// 1) Adiciona campo file `comprovante_foto` + campo text `comprovante_leitura_json`
//    na coleção `invoices` (anexo do comprovante e cache da leitura do agente).
// 2) Define o agente nativo Skip Cloud "leitor-comprovantes" ($ai.agents.define)
//    que recebe o comprovante e responde JSON estruturado, sem inventar dado.
migrate(
  (app) => {
    const invoices = app.findCollectionByNameOrId('invoices')

    // — campo file para o comprovante (imagem única, max 10MB) —
    if (!invoices.fields.getByName('comprovante_foto')) {
      const field = new Field({
        type: 'file',
        name: 'comprovante_foto',
        maxSelect: 1,
        maxSize: 10485760,
        mimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'],
      })
      invoices.fields.add(field)
    }

    // — cache da leitura do agente (string JSON normalizada) —
    if (!invoices.fields.getByName('comprovante_leitura_json')) {
      const field = new Field({
        type: 'text',
        name: 'comprovante_leitura_json',
      })
      invoices.fields.add(field)
    }

    app.save(invoices)

    // — agente nativo de leitura —
    // Redefine deterministicamente (delete-then-define), rollback recria v1.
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
  (app) => {
    // rollback: remove campos e agente
    const invoices = app.findCollectionByNameOrId('invoices')
    const f = invoices.fields.getByName('comprovante_foto')
    if (f) invoices.fields.removeByName('comprovante_foto')
    const l = invoices.fields.getByName('comprovante_leitura_json')
    if (l) invoices.fields.removeByName('comprovante_leitura_json')
    app.save(invoices)
    try {
      $ai.agents.delete(app, 'leitor-comprovantes')
    } catch (_) {}
  },
)
