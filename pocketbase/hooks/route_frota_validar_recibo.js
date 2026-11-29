// ————————————————————————————————————————————————————————————————
// Frota — validação mínima de conteúdo da FOTO DO RECIBO de abastecimento.
// Rota IRMÃ de /backend/v1/frota/km/ler-painel: mesmo motor de leitura por
// foto ($ai.chat multimodal). Lê a foto e responde se ela é (ou não) um
// cupom/recibo de posto de combustível. NUNCA grava nada — só valida.
// O frontend recusa a foto com aviso quando não é um recibo de posto
// (corrige "aceitou a foto de uma latinha de refrigerante como comprovante").
// Falha do VALIDADOR nunca bloqueia o fluxo (o frontend avisa e deixa seguir).
//
// CORREÇÃO "não há visualização disponível para o modelo" (v0.0.865):
// a imagem SEMPRE chega visível ao modelo —
//   1. Se o body traz image_url como URL (arquivo do PocketBase) em vez de
//      data URL, os bytes são BAIXADOS aqui e convertidos para base64 inline.
//      O modelo não busca URL externa: URL que ele não consegue acessar é
//      exatamente o que gerava "não há visualização disponível".
//   2. O tier 'fast' passou a ser roteado para um modelo SEM visão: quando a
//      resposta (ou o motivo parseado) traz a marcação de falta de visão, a
//      chamada é REPETIDA com o tier seguinte com visão ('smart').
//   3. Se nada tiver visão, a rota devolve erro REAL de leitura — nunca a
//      frase do gateway — e o frontend mantém a foto anexada + campos
//      manuais (comportamento v0.0.859 preservado).
// ————————————————————————————————————————————————————————————————

routerAdd(
  'POST',
  '/backend/v1/frota/abastecimento/validar-recibo',
  (e) => {
    const userId = e.auth?.id
    if (!userId) return e.unauthorizedError('autenticação obrigatória')

    const body = e.requestInfo().body || {}
    let imageUrl = String(body.image_url || '').trim()
    if (!imageUrl) {
      return e.badRequestError('image_url (foto do recibo do abastecimento) é obrigatória')
    }
    // Limite defensivo: data URL de ~4MB de JPEG ⇒ ~5.4MB de base64.
    if (imageUrl.length > 8_000_000) {
      return e.badRequestError('foto do recibo muito grande — tente novamente')
    }

    // — 1. Conteúdo VISÍVEL inline: se veio URL (não data URL), baixa os
    //      bytes e converte para data URL base64. Falha no download não
    //      derruba a rota: segue com a URL original (melhor esforço).
    //      $http.send devolve OBJETO com o corpo em .raw (string binária) —
    //      NÃO é a string direta (v0.0.865: typeof dl === 'string' nunca casava
    //      e a conversão morria silenciosamente em um vazio).
    if (imageUrl.indexOf('data:') !== 0) {
      try {
        const dl = $http.send({ url: imageUrl, method: 'GET' })
        const raw = String((dl && dl.raw) || '')
        if (raw.length > 0) {
          // Base64 no JSVM: $security.base64Encode (fallback btoa/Buffer —
          // padrão já usado em cron_invoices.js/route_dfe_tracking.js).
          let b64 = ''
          if (typeof $security !== 'undefined' && $security.base64Encode) {
            b64 = $security.base64Encode(raw)
          } else if (typeof btoa === 'function') {
            b64 = btoa(raw)
          } else {
            b64 = Buffer.from(raw).toString('base64')
          }
          imageUrl = 'data:image/jpeg;base64,' + b64
          console.log(
            '[validar-recibo] image_url era URL de arquivo — baixada e inline como base64 (' +
              raw.length +
              ' bytes)',
          )
        }
      } catch (errDl) {
        console.log('[validar-recibo] falha ao baixar image_url: ' + String(errDl))
      }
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

    // — 2. Tier SEM visão ⇒ repetir com o tier seguinte. A marcação de falta
    //      de visão aparece no texto da resposta (gateway) ou no motivo do
    //      JSON do modelo. 'fast' primeiro (custo), 'smart' como visão real.
    const MARCAS_SEM_VISAO = [
      'não há visualização disponível',
      'nao ha visualizacao disponivel',
      'no visualization available',
      'no vision',
      'not able to process images',
      'cannot process images',
    ]
    const semVisao = (txt) => {
      const t = String(txt || '').toLowerCase()
      for (let i = 0; i < MARCAS_SEM_VISAO.length; i++) {
        if (t.indexOf(MARCAS_SEM_VISAO[i]) !== -1) return true
      }
      return false
    }

    const extrairConteudo = (res) => {
      let c = String(
        res && res.choices && res.choices[0] && res.choices[0].message
          ? res.choices[0].message.content
          : '',
      ).trim()
      if (c.startsWith('```json'))
        c = c
          .replace(/^```json\n?/, '')
          .replace(/```$/, '')
          .trim()
      else if (c.startsWith('```'))
        c = c
          .replace(/^```\n?/, '')
          .replace(/```$/, '')
          .trim()
      return c
    }

    const tentativas = ['fast', 'read', 'smart']
    let content = ''
    let temVisao = false
    for (let i = 0; i < tentativas.length; i++) {
      let res
      try {
        res = $ai.chat({
          model: tentativas[i],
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
          // tier inexistente/indisponível nesta instância → próxima tentativa
          continue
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
      const c = extrairConteudo(res)
      console.log('[validar-recibo] tier ' + tentativas[i] + ' respondeu ' + c.slice(0, 200))
      if (semVisao(c)) {
        console.log(
          '[validar-recibo] tier ' + tentativas[i] + ' sem visão — repetindo com o próximo tier',
        )
        continue
      }
      content = c
      temVisao = true
      break
    }

    // — 3. Nenhum tier com visão: erro REAL de leitura (nunca a frase do
    //      gateway). O frontend mantém a foto e os campos manuais.
    if (!temVisao) {
      console.log('[validar-recibo] nenhum tier com visão disponível')
      return e.json(200, {
        cupom_posto: false,
        motivo:
          'Leitura de imagem temporariamente indisponível no modelo de IA. A foto continua anexada; preencha os dados manualmente.',
      })
    }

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

    // Modelo "com visão" que ainda assim devolveu a marcação no motivo ⇒
    // tratar como indisponibilidade, não como veredito da foto.
    let motivo = typeof parsed.motivo === 'string' ? parsed.motivo : null
    if (motivo && semVisao(motivo)) {
      console.log('[validar-recibo] motivo da IA indica falta de visão: ' + motivo.slice(0, 120))
      return e.json(200, {
        cupom_posto: false,
        motivo:
          'Leitura de imagem temporariamente indisponível no modelo de IA. A foto continua anexada; preencha os dados manualmente.',
      })
    }

    return e.json(200, {
      cupom_posto: parsed.cupom_posto === true,
      motivo: motivo,
    })
  },
  $apis.requireAuth(),
)
