/// <reference path="../pb_data/types.d.ts" />
//
// PROVA TEMPORÁRIA (apagada antes do commit) — reproduz EXATAMENTE a chamada
// que a rota /backend/v1/despesas/comprovante/ler faz no caminho do data URL
// direto: $ai.agent('leitor-comprovantes').chat({ user_id, message:[texto,
// image_url] }). Roda como cron no backend implantado (a cada minuto), sem HTTP
// e sem usuário. O RESULTADO é persistido em combined_rules (slug
// prova-leitura-user-id-message, status provisorio — mesmo padrão das provas
// anteriores do projeto) para leitura via consulta, e qualquer erro do agente
// TAMBÉM é re-lançado para o cron registrar status=failed.
// Erro provado como eliminado: SkipAiAgentsError "user_id and message are
// required" que derrubava a rota em produção (log 2026-11-25 11:52:24).

cronAdd('prova_leitura_user_id_message', '* * * * *', () => {
  const TAG = 'PROVA-LEITURA-DESPESA'
  const SLUG = 'prova-leitura-user-id-message'

  function registrar(texto) {
    try {
      var existentes = $app.findRecordsByFilter(
        'combined_rules',
        "slug = '" + SLUG + "'",
        '-created',
        1,
        0,
      )
      var rec
      if (Array.isArray(existentes) && existentes.length > 0) {
        rec = existentes[0]
      } else {
        rec = new Record($app.findCollectionByNameOrId('combined_rules'))
        rec.set('slug', SLUG)
        rec.set('titulo', 'PROVA leitura comprovante — agente aceita user_id+message')
        rec.set('status', 'provisorio')
      }
      rec.set('descricao', texto)
      rec.set('data_ultima_atualizacao', new Date().toISOString().replace('T', ' '))
      $app.save(rec)
    } catch (eReg) {
      console.log(TAG + ' falha ao registrar prova: ' + (eReg && eReg.message))
    }
  }

  const instr =
    'Analise a imagem do cupom/nota fiscal anexada nesta mensagem e extraia os dados da DESPESA. ' +
    'Retorne APENAS um objeto JSON puro com {"valor":null,"data_despesa":null,"estabelecimento":null,' +
    '"forma_pagamento":null,"confianca":null,"observacoes":null,"campos_nao_lidos":[].' +
    ' Se um campo não estiver legível, use null e adicione sua chave em campos_nao_lidos.'

  let resultado
  try {
    resultado = $ai.agent('leitor-comprovantes').chat({
      user_id: 'prova-runtime-user-id-message',
      message: [
        { type: 'text', text: instr },
        {
          type: 'image_url',
          image_url: {
            url: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
          },
        },
      ],
    })
  } catch (err) {
    registrar('ERRO: ' + TAG + ' — ' + (err && err.message ? err.message : String(err)))
    throw err
  }

  const content = String(resultado && resultado.content ? resultado.content : '')
  registrar(
    'OK — ' +
      TAG +
      ': agente aceitou user_id+message (data URL direto) e respondeu sem o erro ' +
      '"user_id and message are required". content=' +
      (content ? content.slice(0, 300) : '(vazio)'),
  )
})
