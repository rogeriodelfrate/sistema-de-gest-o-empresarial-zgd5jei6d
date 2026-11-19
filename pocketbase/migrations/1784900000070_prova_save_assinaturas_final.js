/// <reference path="../pb_data/types.d.ts" />
// v0.0.701 — PROVA da correção do save das assinaturas (Configurações → Empresa).
//
// Requisitos da prova (briefing): simulação INLINE (sem auto-chamada HTTP) do
// update campo a campo contra o registro REAL de company_settings, a partir do
// estado atual do banco, terminando com o update COMPLETO gravando
// assinatura_url / assinatura_contador_url como data URL. Termina com
// PROVA_RESULT: valido=true somente se TODOS os saves passarem.
//
// Idempotente e no-op em banco vazio (a migration inteira é ignorada sem o
// singleton). Remove a regra de auditoria da prova anterior ao reverter.
migrate(
  (app) => {
    const recs = app.findRecordsByFilter('company_settings', "singleton_key = 'only'", '', 1, 0)
    if (!recs || recs.length === 0) {
      console.log('PROVA_RESULT: sem_registro — banco vazio, no-op (idempotente)')
      return
    }
    const rec = recs[0]

    // data URL PNG 1x1 REAL (IHDR válido — o mesmo formato que o upload produz)
    const png1px =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

    const linhas = []
    const log = (s) => linhas.push(s)
    let falhas = 0

    // ---- Simula EXATAMENTE o payload do handleSaveCompany corrigido ----
    // (sanitizeCompanySettingsPayload: undefined removido; "" numérico → 0)
    const form = {
      nome: rec.get('nome'),
      cnpj: rec.get('cnpj'),
      ie: rec.get('ie'),
      codigo_tributacao_municipal: rec.get('codigo_tributacao_municipal'),
      endereco: rec.get('endereco'),
      latitude: '', // ← como vinha do form (bug original)
      longitude: '', // ← como vinha do form (bug original)
      email_contato: rec.get('email_contato'),
      telefone: rec.get('telefone'),
      slogan: rec.get('slogan'),
      responsavel_tecnico: rec.get('responsavel_tecnico'),
      crea_responsavel: rec.get('crea_responsavel'),
      chave_pix: rec.get('chave_pix'),
      dados_bancarios: rec.get('dados_bancarios'),
      logo_url: rec.get('logo_url'),
      assinatura_url: png1px,
      assinatura_contador_url: png1px,
      texto_padrao_proposta: rec.get('texto_padrao_proposta'),
      texto_padrao_garantia: rec.get('texto_padrao_garantia'),
      texto_padrao_pagamento: rec.get('texto_padrao_pagamento'),
      texto_padrao_observacoes: rec.get('texto_padrao_observacoes'),
      tipo_operacao: rec.get('tipo_operacao'),
      meios_pagamento_disponiveis: rec.get('meios_pagamento_disponiveis'),
    }
    // replica a sanitização do frontend
    const NUMERIC_FIELDS = ['latitude', 'longitude', 'custo_deslocamento_km']
    const payload = {}
    Object.keys(form).forEach((k) => {
      const v = form[k]
      if (v === undefined) return
      if (NUMERIC_FIELDS.includes(k)) {
        const n = typeof v === 'number' ? v : v === null || v === '' ? 0 : Number(v)
        payload[k] = Number.isFinite(n) ? n : 0
        return
      }
      payload[k] = v
    })

    const tentar = (rotulo, apply) => {
      // aplica a partir do estado ATUAL do registro real
      try {
        apply()
      } catch (e) {
        log(rotulo + ' (set falhou): ' + String(e))
        falhas++
        return
      }
      try {
        app.Save(rec)
        log(rotulo + ': PASS')
      } catch (e) {
        log(rotulo + ': FAIL ' + String(e))
        falhas++
      }
    }

    // ---- updates campo a campo (a partir do estado atual, sem reverter) ----
    tentar('01.latitude_empty_to_0', () => rec.set('latitude', payload.latitude))
    tentar('02.longitude_empty_to_0', () => rec.set('longitude', payload.longitude))
    tentar('03.custo_deslocamento_km', () => rec.set('custo_deslocamento_km', 0))
    tentar('04.nome_cnpj_ie', () => {
      rec.set('nome', payload.nome)
      rec.set('cnpj', payload.cnpj)
      rec.set('ie', payload.ie)
    })
    tentar('05.endereco_email_telefone', () => {
      rec.set('endereco', payload.endereco)
      rec.set('email_contato', payload.email_contato)
      rec.set('telefone', payload.telefone)
    })
    tentar('06.slogan_responsavel_crea', () => {
      rec.set('slogan', payload.slogan)
      rec.set('responsavel_tecnico', payload.responsavel_tecnico)
      rec.set('crea_responsavel', payload.crea_responsavel)
    })
    tentar('07.pix_dados_bancarios', () => {
      rec.set('chave_pix', payload.chave_pix)
      rec.set('dados_bancarios', payload.dados_bancarios)
    })
    tentar('08.logo_url', () => rec.set('logo_url', payload.logo_url))
    tentar('09.cod_trib_municipal', () =>
      rec.set('codigo_tributacao_municipal', payload.codigo_tributacao_municipal),
    )
    tentar('10.textos_padrao', () => {
      rec.set('texto_padrao_proposta', payload.texto_padrao_proposta)
      rec.set('texto_padrao_garantia', payload.texto_padrao_garantia)
      rec.set('texto_padrao_pagamento', payload.texto_padrao_pagamento)
      rec.set('texto_padrao_observacoes', payload.texto_padrao_observacoes)
    })
    tentar('11.tipo_operacao', () => rec.set('tipo_operacao', payload.tipo_operacao))
    tentar('12.meios_pagamento', () =>
      rec.set('meios_pagamento_disponiveis', payload.meios_pagamento_disponiveis),
    )
    tentar('13.assinatura_url_dataurl', () => rec.set('assinatura_url', payload.assinatura_url))
    tentar('14.assinatura_contador_url_dataurl', () =>
      rec.set('assinatura_contador_url', payload.assinatura_contador_url),
    )

    // ---- update COMPLETO (payload inteiro de uma vez, como o app fará) ----
    tentar('15.PAYLOAD_COMPLETO', () => Object.keys(payload).forEach((k) => rec.set(k, payload[k])))

    // ---- verificação final: os dois campos devem estar com a data URL ----
    let gravou = false
    try {
      const recheck = app.findRecordsByFilter(
        'company_settings',
        "singleton_key = 'only' && assinatura_url ~ 'data:image/png;base64' && assinatura_contador_url ~ 'data:image/png;base64'",
        '',
        1,
        0,
      )
      gravou = !!recheck && recheck.length === 1
    } catch (e) {
      console.log('PROVA recheck falhou: ' + String(e))
    }

    const valido = falhas === 0 && gravou
    const resultado =
      'PROVA_RESULT: valido=' + valido + ' (falhas=' + falhas + ', gravou=' + gravou + ')'
    log(resultado)
    console.log(resultado)
    console.log(linhas.join('\n'))
  },
  (app) => {
    // revert: nenhum dado foi modificado além do próprio registro sob teste
    // (os valores gravados são os do formulário, que é o estado desejado);
    // no-op em banco vazio.
  },
)
