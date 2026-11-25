/// <reference path="../pb_data/types.d.ts" />
//
// Fase 2 — Leitura de comprovante por foto (baixa de recebimentos).
// Rota genérica de leitura via agente nativo Skip Cloud "leitor-comprovantes"
// (depois servirá para despesas de funcionários em campo — NÃO especializar).
// Sem OCR no frontend: o agente lê a imagem e devolve JSON estruturado.
// Nunca grava — só lê e devolve para conferência.
//
// IMPORTANTE (JSVM): toda lógica fica DENTRO do callback — funções top-level
// não são visíveis dentro do callback (pool de VMs separado do PocketBase).

routerAdd(
  'POST',
  '/backend/v1/comprovantes/ler',
  (e) => {
    const userId = e.auth?.id
    if (!userId) return e.unauthorizedError('autenticação obrigatória')

    const body = e.requestInfo().body || {}
    const invoiceId = String(body.invoice_id || '').trim()
    if (!invoiceId) return e.badRequestError('invoice_id é obrigatório')

    let inv
    try {
      inv = $app.findRecordById('invoices', invoiceId)
    } catch (_) {
      return e.notFoundError('lançamento não encontrado')
    }

    // Fonte da imagem: anexo do lançamento OU image_url no corpo (referência a
    // arquivo já salvo em outro lugar — genericidade da rota: mesmo motor servirá
    // despesas de funcionários em campo).
    const bodyImageUrl = String(body.image_url || '').trim()
    const foto = inv.get('comprovante_foto')
    if (!bodyImageUrl && (!foto || String(foto).trim() === '')) {
      return e.badRequestError('nenhum comprovante anexado a este lançamento')
    }

    // Cache: resultado já lido e persistido, salvo force=true (evita custo de leitura repetida)
    const savedRaw = inv.get('comprovante_leitura_json')
    const force = body.force === true
    if (savedRaw && !force) {
      try {
        const saved = JSON.parse(String(savedRaw))
        if (saved && typeof saved === 'object' && saved.valor !== undefined) {
          return e.json(200, saved)
        }
      } catch (_) {
        /* segue para reler */
      }
    }

    // A FOTO vai na mensagem — content em array multimodal (texto + image_url),
    // formato Chat Completions. Sem anexo de imagem o agente não tem como ler;
    // esta rota nasceu com o prompt só em texto, que era o elo quebrado.
    const instr =
      'Analise a imagem do comprovante anexada nesta mensagem (comprovante PIX, boleto pago, ' +
      'comprovante bancário, recibo de cartão ou depósito) e extraia os dados abaixo.\n' +
      'Retorne APENAS um objeto JSON puro (sem markdown, sem backticks) com esta estrutura:\n' +
      '{"valor": <número, ex 1500.00>, ' +
      '"data_pagamento": "<yyyy-mm-dd>", ' +
      '"forma_pagamento": "<pix|boleto|dinheiro|cartao_credito|cartao_debito|transferencia|cheque|outro>", ' +
      '"pagador": "<nome da pessoa ou empresa que pagou>", ' +
      '"banco_emissor": "<banco/instituição de origem>", ' +
      '"confianca": "<alta|media|baixa>", ' +
      '"observacoes": "<observações relevantes, texto livre>", ' +
      '"campos_nao_lidos": ["<chaves dos campos que não conseguiram ser lidos>"]}\n\n' +
      'FIDELIDADE (crítico):\n' +
      '- Use SOMENTE o que está explícito ou inequivocamente dedutível na imagem.\n' +
      '- NUNCA invente valores, nomes, datas ou bancos.\n' +
      '- Se um campo não estiver legível ou ausente, use null e adicione sua chave em campos_nao_lidos.\n' +
      '- valor: número sem símbolo de moeda (ex: 1500.00). Se ilegível, null.\n' +
      '- data_pagamento: data da efetivação do pagamento em yyyy-mm-dd. Se ilegível, null.\n' +
      '- Responda somente com o JSON.'

    // URL pública da imagem: image_url do corpo tem precedência (referência a
    // arquivo já salvo em outro lugar); sem ele, resolve o anexo do lançamento —
    // SITE_URL resolve o host público (mesma convenção de route_agent_assistant).
    const imageUrl =
      bodyImageUrl ||
      (() => {
        const fotoNome = Array.isArray(foto) ? String(foto[0] || '') : String(foto)
        const base = (
          $os.getenv('SITE_URL') || 'https://sistema-de-gestao-empresarial-54858.goskip.app'
        ).replace(/\/$/, '')
        return `${base}/api/files/invoices/${inv.id}/${fotoNome}`
      })()

    // Mesma correção das rotas irmãs (/despesas/comprovante/ler,
    // /frota/km/ler-painel): chat() do AGENTE valida message como STRING —
    // o array multimodal derruba a chamada com "user_id and message are
    // required" (provado em runtime, v0.0.811). Imagem vai por $ai.chat,
    // formato OpenAI com content parts.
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
              ? 'leitura temporariamente indisponível — preencha os dados manualmente'
              : String(err.message || 'falha na leitura do comprovante'),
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
      return e.internalServerError('Leitura não retornou JSON válido: ' + err.message)
    }

    // Normaliza para o contrato do frontend (DTOs rígidos, sem any)
    const dados = {
      valor: typeof parsed.valor === 'number' ? parsed.valor : null,
      data_pagamento: typeof parsed.data_pagamento === 'string' ? parsed.data_pagamento : null,
      forma_pagamento: typeof parsed.forma_pagamento === 'string' ? parsed.forma_pagamento : null,
      pagador: typeof parsed.pagador === 'string' ? parsed.pagador : null,
      banco_emissor: typeof parsed.banco_emissor === 'string' ? parsed.banco_emissor : null,
      confianca: typeof parsed.confianca === 'string' ? parsed.confianca : null,
      observacoes: typeof parsed.observacoes === 'string' ? parsed.observacoes : null,
      campos_nao_lidos: Array.isArray(parsed.campos_nao_lidos) ? parsed.campos_nao_lidos : [],
    }

    // Persiste cache da leitura (mantém custo baixo; reaproveitado em reaberturas)
    try {
      inv.set('comprovante_leitura_json', JSON.stringify(dados))
      $app.save(inv)
    } catch (_) {
      /* falha de cache não bloqueia a conferência */
    }

    return e.json(200, dados)
  },
  $apis.requireAuth(),
)
