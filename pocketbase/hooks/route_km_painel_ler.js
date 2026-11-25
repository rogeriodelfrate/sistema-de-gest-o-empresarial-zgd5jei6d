/// <reference path="../pb_data/types.d.ts" />
//
// Frota — leitura do KM (odômetro) pela FOTO DO PAINEL do veículo.
// Rota IRMÃ de /backend/v1/despesas/comprovante/ler: mesmo motor de leitura
// por foto (agente nativo 'leitor-comprovantes', mensagem multimodal
// [{text},{image_url}]). A diferença é a fonte da imagem (foto do painel
// enviada direto pelo frontend como data URL) e o prompt de extração
// (campo numérico do odômetro).
// NUNCA grava nada — só lê, devolve JSON e devolve o controle ao usuário
// (que confere/corrige o valor na tela antes de salvar).
// Falha de leitura NUNCA bloqueia o abastecimento: a digitação manual
// do km continua sempre possível (contrato do módulo Frota).
//
// IMPORTANTE (JSVM): toda a lógica fica DENTRO do callback.

routerAdd(
  'POST',
  '/backend/v1/frota/km/ler-painel',
  (e) => {
    const userId = e.auth?.id
    if (!userId) return e.unauthorizedError('autenticação obrigatória')

    const body = e.requestInfo().body || {}
    const imageUrl = String(body.image_url || '').trim()
    if (!imageUrl) {
      return e.badRequestError('image_url (foto do painel do veículo) é obrigatória')
    }
    // Limite defensivo: data URL de ~4MB de JPEG ⇒ ~5.4MB de base64.
    if (imageUrl.length > 8_000_000) {
      return e.badRequestError('foto do painel muito grande — tente novamente')
    }

    const instr =
      'Analise a FOTO DO PAINEL DE INSTRUMENTOS de um veículo (odômetro) anexada nesta ' +
      'mensagem e extraia a leitura do odômetro total (km) visível no painel.\n' +
      'Retorne APENAS um objeto JSON puro (sem markdown, sem backticks) com esta estrutura:\n' +
      '{"km": <número inteiro, ex 84520>, ' +
      '"confianca": "<alta|media|baixa>", ' +
      '"observacoes": "<texto livre: dígito ilegível, odômetro parcial (trip), unidade em milhas, etc.>", ' +
      '"campos_nao_lidos": ["<chaves dos campos que não conseguiram ser lidos>"]}\n\n' +
      'FIDELIDADE (crítico):\n' +
      '- Use SOMENTE o número que está explícito no display do odômetro.\n' +
      '- NUNCA invente nem estime o km.\n' +
      '- Se o odômetro não estiver legível, ausente ou for um odômetro parcial (trip A/B) ' +
      'não identificável como total, use km = null e adicione "km" em campos_nao_lidos.\n' +
      '- km é o odômetro TOTAL do veículo (não a viagem/trip), número inteiro sem unidade.\n' +
      '- Responda somente com o JSON.'

    // Mesma correção da rota irmã /despesas/comprovante/ler: chat() do AGENTE
    // valida message como STRING — array multimodal derruba a chamada com
    // "user_id and message are required". Imagem vai por $ai.chat (OpenAI).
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
              ? 'leitura temporariamente indisponível — digite o km manualmente'
              : String(err.message || 'falha na leitura do painel'),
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
      // Falha de leitura NUNCA bloqueia: devolve campos vazios e o frontend
      // orienta a digitação manual do km.
      console.log('[km-painel] resposta não-JSON do agente: ' + content.slice(0, 300))
      return e.json(200, {
        km: null,
        confianca: null,
        observacoes: 'resposta da leitura não pôde ser interpretada',
        campos_nao_lidos: ['km'],
      })
    }

    // Normaliza para o contrato do frontend (DTOs rígidos, sem any).
    const kmRaw = parsed.km
    const km = typeof kmRaw === 'number' && isFinite(kmRaw) && kmRaw >= 0 ? Math.floor(kmRaw) : null
    const dados = {
      km: km,
      confianca: typeof parsed.confianca === 'string' ? parsed.confianca : null,
      observacoes: typeof parsed.observacoes === 'string' ? parsed.observacoes : null,
      campos_nao_lidos: Array.isArray(parsed.campos_nao_lidos) ? parsed.campos_nao_lidos : [],
    }

    // km = null NÃO é erro HTTP: a leitura aconteceu, o odômetro é que não
    // estava legível. O frontend mostra o aviso com campos_nao_lidos/observacoes
    // e o usuário digita o km manualmente — nunca bloqueia o abastecimento.
    return e.json(200, dados)
  },
  $apis.requireAuth(),
)
