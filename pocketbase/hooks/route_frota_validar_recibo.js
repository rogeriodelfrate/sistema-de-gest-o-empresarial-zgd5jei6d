// ————————————————————————————————————————————————————————————————
// Frota — validação mínima de conteúdo da FOTO DO RECIBO de abastecimento.
// Rota IRMÃ de /backend/v1/frota/km/ler-painel: mesmo motor de leitura por
// foto ($ai.chat multimodal). Lê a foto e responde se ela é (ou não) um
// cupom/recibo de posto de combustível. NUNCA grava nada — só valida.
// O frontend recusa a foto com aviso quando não é um recibo de posto
// (corrige "aceitou a foto de uma latinha de refrigerante como comprovante").
// Falha do VALIDADOR nunca bloqueia o fluxo (o frontend avisa e deixa seguir).
// ————————————————————————————————————————————————————————————————

routerAdd(
  'POST',
  '/backend/v1/frota/abastecimento/validar-recibo',
  (e) => {
    const userId = e.auth?.id
    if (!userId) return e.unauthorizedError('autenticação obrigatória')

    const body = e.requestInfo().body || {}
    const imageUrl = String(body.image_url || '').trim()
    if (!imageUrl) {
      return e.badRequestError('image_url (foto do recibo do abastecimento) é obrigatória')
    }
    // Limite defensivo: data URL de ~4MB de JPEG ⇒ ~5.4MB de base64.
    if (imageUrl.length > 8_000_000) {
      return e.badRequestError('foto do recibo muito grande — tente novamente')
    }

    const instr =
      'Analise a FOTO anexada nesta mensagem e responda se ela é um COMPROVANTE DE ' +
      'ABASTECIMENTO/POSTO DE COMBUSTÍVEL: cupom fiscal, recibo da bomba, nota do posto, ' +
      'comanda da bomba ou comprovante impresso/tela de posto de combustível (ou de ' +
      'abastecimento de veículo).\n' +
      'Retorne APENAS um objeto JSON puro (sem markdown, sem backticks) com esta estrutura:\n' +
      '{"cupom_posto": <true|false>, ' +
      '"motivo": "<texto curto em português: o que aparece na foto e por que é ou não um recibo de posto>"}\n\n' +
      'CRITÉRIOS:\n' +
      '- cupom_posto = true SOMENTE se a imagem for claramente um comprovante/recibo de ' +
      'posto de combustível ou de abastecimento (valores, litros, data, CNPJ/razão de posto, ' +
      'bomba, produto Gasolina/Etanol/Diesel/GNV).\n' +
      '- cupom_posto = false para qualquer outra coisa (objeto qualquer, paisagem, pessoa, ' +
      'documento alheio, tela de outro sistema, nota fiscal sem relação com combustível).\n' +
      '- Não invente conteúdo. Se a imagem estiver ilegível/escura demais para decidir, ' +
      'use cupom_posto = false e explique no motivo.\n' +
      '- Responda somente com o JSON.'

    // Mesmo padrão da rota irmã /frota/km/ler-painel: imagem multimodal via
    // $ai.chat (OpenAI) — chat() do agente valida message como STRING.
    let result
    try {
      result = $ai.chat({
        model: 'fast',
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: instr },
              { type: 'image_url', image_url: { url: imageUrl } },
            ],
          },
        ],
      })
    } catch (err) {
      if (typeof SkipAiConfigError !== 'undefined' && err instanceof SkipAiConfigError) {
        return e.json(503, { error: 'IA temporariamente indisponível' })
      }
      if (typeof SkipAiError !== 'undefined' && err instanceof SkipAiError) {
        const status = err.status || 502
        return e.json(status, {
          error:
            status >= 500
              ? 'validação temporariamente indisponível'
              : String(err.message || 'falha na validação do recibo'),
        })
      }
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
    } catch (err) {
      console.log('[validar-recibo] resposta não-JSON da IA: ' + content.slice(0, 300))
      return e.json(200, {
        cupom_posto: false,
        motivo: 'resposta da validação não pôde ser interpretada',
      })
    }

    return e.json(200, {
      cupom_posto: parsed.cupom_posto === true,
      motivo: typeof parsed.motivo === 'string' ? parsed.motivo : null,
    })
  },
  $apis.requireAuth(),
)
