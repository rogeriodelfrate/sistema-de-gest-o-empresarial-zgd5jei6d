/// <reference path="../pb_data/types.d.ts" />
//
// Lançamento de Despesas em campo — leitura do cupom/nota por foto.
// Rota IRMÃ de /backend/v1/comprovantes/ler (Fase 2, baixa de faturas):
// mesmo agente nativo 'leitor-comprovantes', mesma mensagem multimodal
// [{text},{image_url}]. A diferença é a fonte da imagem (expense_entries)
// e o prompt de extração (cupom/nota fiscal de despesa: valor, data,
// estabelecimento, forma de pagamento).
// NUNCA grava a despesa — só lê, devolve JSON e cacheia o resultado.
// O registro só nasce quando o usuário confirma o lançamento.
//
// IMPORTANTE (JSVM): toda a lógica fica DENTRO do callback.

routerAdd(
  'POST',
  '/backend/v1/despesas/comprovante/ler',
  (e) => {
    const userId = e.auth?.id
    if (!userId) return e.unauthorizedError('autenticação obrigatória')

    const body = e.requestInfo().body || {}
    const despesaId = String(body.despesa_id || '').trim()
    const bodyImageUrl = String(body.image_url || '').trim()
    if (!despesaId && !bodyImageUrl) {
      return e.badRequestError('informe despesa_id (despesa já salva) ou image_url (foto enviada)')
    }

    let imageUrl = bodyImageUrl
    let savedRaw = ''

    // Fonte 1: despesa já persistida — resolve o anexo e o cache da leitura.
    if (despesaId) {
      let dep
      try {
        dep = $app.findRecordById('expense_entries', despesaId)
      } catch (_) {
        return e.notFoundError('despesa não encontrada')
      }
      const foto = dep.get('comprovante_foto')
      const fotoNome = Array.isArray(foto) ? String(foto[0] || '') : String(foto || '')
      if (!imageUrl && !fotoNome) {
        return e.badRequestError('nenhum comprovante anexado a esta despesa')
      }
      if (!imageUrl) {
        const base = (
          $os.getenv('SITE_URL') || 'https://sistema-de-gestao-empresarial-54858.goskip.app'
        ).replace(/\/$/, '')
        imageUrl = `${base}/api/files/expense_entries/${dep.id}/${fotoNome}`
      }
      // Cache: resultado já lido e persistido, salvo force=true.
      const force = body.force === true
      savedRaw = String(dep.get('comprovante_leitura_json') || '')
      if (savedRaw && !force) {
        try {
          const saved = JSON.parse(savedRaw)
          if (saved && typeof saved === 'object' && saved.valor !== undefined) {
            return e.json(200, saved)
          }
        } catch (_) {
          /* segue para reler */
        }
      }
    }

    const instr =
      'Analise a imagem do cupom/nota fiscal anexada nesta mensagem (cupom fiscal, cupom não ' +
      'fiscal, nota fiscal de serviço ou de produto, recibo simples) e extraia os dados da DESPESA.\n' +
      'Retorne APENAS um objeto JSON puro (sem markdown, sem backticks) com esta estrutura:\n' +
      '{"valor": <número, ex 150.00>, ' +
      '"data_despesa": "<yyyy-mm-dd>", ' +
      '"estabelecimento": "<razão social ou nome fantasia>", ' +
      '"forma_pagamento": "<pix|boleto|dinheiro|cartao_credito|cartao_debito|transferencia|outro>", ' +
      '"confianca": "<alta|media|baixa>", ' +
      '"observacoes": "<texto livre: itens relevantes, NS do equipamento, OS escrita à mão>", ' +
      '"campos_nao_lidos": ["<chaves dos campos que não conseguiram ser lidos>"]}\n\n' +
      'FIDELIDADE (crítico):\n' +
      '- Use SOMENTE o que está explícito ou inequivocamente dedutível na imagem.\n' +
      '- NUNCA invente valores, nomes, datas ou estabelecimentos.\n' +
      '- Se um campo não estiver legível ou ausente, use null e adicione sua chave em campos_nao_lidos.\n' +
      '- valor: número sem símbolo de moeda (ex: 150.00). Se ilegível, null.\n' +
      '- data_despesa: data da compra/serviço em yyyy-mm-dd. Se ilegível, null.\n' +
      '- Responda somente com o JSON.'

    // Causa raiz do 400 "user_id and message are required" (v0.0.811): o
    // chat() do AGENTE valida message como STRING — o array multimodal
    // [{text},{image_url}] derruba a chamada mesmo com user_id preenchido
    // (provado em runtime, log 2026-11-25 12:02Z). O caminho suportado para
    // imagem é $ai.chat (formato OpenAI, content parts com image_url).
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
      data_despesa: typeof parsed.data_despesa === 'string' ? parsed.data_despesa : null,
      estabelecimento: typeof parsed.estabelecimento === 'string' ? parsed.estabelecimento : null,
      forma_pagamento: typeof parsed.forma_pagamento === 'string' ? parsed.forma_pagamento : null,
      confianca: typeof parsed.confianca === 'string' ? parsed.confianca : null,
      observacoes: typeof parsed.observacoes === 'string' ? parsed.observacoes : null,
      campos_nao_lidos: Array.isArray(parsed.campos_nao_lidos) ? parsed.campos_nao_lidos : [],
    }

    // Persiste cache da leitura na despesa (se ela já existe — despesa_id veio).
    if (despesaId) {
      try {
        const dep = $app.findRecordById('expense_entries', despesaId)
        dep.set('comprovante_leitura_json', JSON.stringify(dados))
        $app.save(dep)
      } catch (_) {
        /* falha de cache não bloqueia a conferência */
      }
    }

    return e.json(200, dados)
  },
  $apis.requireAuth(),
)
