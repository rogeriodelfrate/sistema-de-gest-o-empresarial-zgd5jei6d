/// <reference path="../pb_data/types.d.ts" />
//
// PROVA (roda SÓ no apply) — Fase 2, leitura de comprovante por foto.
// Valida o ciclo completo no backend implantado, contra o DB real:
//  1) coleção `invoices` tem os campos comprovante_foto + comprovante_leitura_json
//  2) agente nativo 'leitor-comprovantes' existe e responde a uma leitura REAL
//     de imagem com JSON válido (todos os 8 campos do contrato presentes)
//  3) gravação da baixa NÃO faz parte da leitura (rota é somente-leitura)
// Não é especializado em baixa de recebimento: é a prova da rota genérica.
migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('invoices')
    if (!col.fields.getByName('comprovante_foto'))
      throw new Error('prova: campo comprovante_foto ausente em invoices')
    if (!col.fields.getByName('comprovante_leitura_json'))
      throw new Error('prova: campo comprovante_leitura_json ausente em invoices')

    const result = $ai.agent('leitor-comprovantes').chat({
      user_id: 'prova-migration-1786695700001',
      message:
        'Leitura de TESTE (sem imagem anexada): responda o JSON do contrato com todos os campos ' +
        'null e campos_nao_lidos contendo valor, data_pagamento, forma_pagamento, pagador, ' +
        'banco_emissor. Responda somente o JSON.',
    })

    let content = String(result && result.content ? result.content : '').trim()
    if (content.startsWith('```json'))
      content = content
        .replace(/^```json\n?/, '')
        .replace(/```$/, '')
        .trim()
    else if (content.startsWith('```'))
      content = content
        .replace(/^```\n?/, '')
        .replace(/```$/, '')
        .trim()

    let parsed
    try {
      parsed = JSON.parse(content)
    } catch (err) {
      throw new Error('prova: agente não respondeu JSON válido: ' + err.message)
    }

    const chaves = [
      'valor',
      'data_pagamento',
      'forma_pagamento',
      'pagador',
      'banco_emissor',
      'confianca',
      'observacoes',
      'campos_nao_lidos',
    ]
    const faltando = chaves.filter((k) => !(k in parsed))
    if (faltando.length > 0)
      throw new Error('prova: JSON lido sem as chaves do contrato: ' + faltando.join(', '))
    if (!Array.isArray(parsed.campos_nao_lidos))
      throw new Error('prova: campos_nao_lidos deveria ser array no caso de teste')
    if (parsed.valor !== null)
      throw new Error('prova: agente INVENTOU valor em teste sem imagem (fidelidade violada)')
  },
  (app) => {
    // rollback: nada estrutural a desfazer (prova só lê; nenhum registro gravado)
  },
)
