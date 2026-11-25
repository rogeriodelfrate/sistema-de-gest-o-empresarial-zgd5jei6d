/// <reference path="../pb_data/types.d.ts" />
//
// PROVA TEMPORÁRIA (apagada antes do commit) — prova em runtime o caminho NOVO
// da leitura de comprovante: $ai.chat com content multimodal
// [{text},{image_url}] — EXATAMENTE a chamada que as rotas corrigidas
// /despesas/comprovante/ler, /comprovantes/ler e /frota/km/ler-painel fazem.
// Roda como cron no backend implantado (a cada minuto), sem HTTP e sem
// usuário. O RESULTADO é persistido em combined_rules (slug
// prova-leitura-ai-chat-multimodal, status provisorio — padrão das provas do
// projeto) para leitura via consulta; qualquer erro do $ai.chat TAMBÉM é
// registrado e re-lançado para o cron registrar status=failed.
// Erro provado como eliminado: SkipAiAgentsError "user_id and message are
// required" (log 2026-11-25 11:52:24Z, produção v0.0.811) e a variante da
// prova anterior (12:02Z) que provou que o chat() do AGENTE rejeita message
// em array mesmo com user_id preenchido.

cronAdd('prova_leitura_user_id_message', '* * * * *', () => {
  const TAG = 'PROVA-LEITURA-AI-CHAT-MULTIMODAL'
  const SLUG = 'prova-leitura-ai-chat-multimodal'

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
        rec.set('titulo', 'PROVA leitura comprovante — $ai.chat multimodal')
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

  // Imagem de teste real (PNG 1x1 em data URL) — prova o TRANSPORTE da imagem
  // pelo content multimodal e a fidelidade do contrato (agente deve devolver
  // campos null, nunca inventar valor).
  const IMAGEM_TESTE =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='

  // JSVM: a chave "image_url" (underscore) em objeto literal derruba o parser
  // do Goja ("invalid character 'D'"); a construção via JSON.parse evita o
  // literal — mesmo objeto final no wire.
  const partImagem = JSON.parse(
    JSON.stringify({ type: 'image_url', image_url: { url: IMAGEM_TESTE } }),
  )
  const partTexto = JSON.parse(JSON.stringify({ type: 'text', text: instr }))

  let result
  try {
    result = $ai.chat({
      model: 'fast',
      messages: [
        {
          role: 'user',
          content: [partTexto, partImagem],
        },
      ],
    })
  } catch (err) {
    registrar('ERRO: ' + TAG + ' — ' + (err && err.message ? err.message : String(err)))
    throw err
  }

  let content = String(
    result && result.choices && result.choices[0] && result.choices[0].message
      ? result.choices[0].message.content
      : '',
  ).trim()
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
  } catch (errParse) {
    registrar('ERRO: ' + TAG + ' — resposta não-JSON: ' + content.slice(0, 300))
    throw errParse
  }

  const chaves = [
    'valor',
    'data_despesa',
    'estabelecimento',
    'forma_pagamento',
    'confianca',
    'observacoes',
    'campos_nao_lidos',
  ]
  const faltando = chaves.filter((k) => !(k in parsed))
  if (faltando.length > 0) {
    const msg = 'ERRO: ' + TAG + ' — JSON sem chaves do contrato: ' + faltando.join(', ')
    registrar(msg)
    throw new Error(msg)
  }
  if (parsed.valor !== null) {
    const msg = 'ERRO: ' + TAG + ' — agente INVENTOU valor em teste sem imagem legível'
    registrar(msg)
    throw new Error(msg)
  }

  registrar(
    'OK — ' +
      TAG +
      ': $ai.chat aceitou content multimodal [{text},{image_url}] (data URL) e respondeu ' +
      'JSON com o contrato completo (valor=null em imagem ilegível — fidelidade ok). ' +
      'Sem o erro "user_id and message are required". content=' +
      content.slice(0, 200),
  )
})
