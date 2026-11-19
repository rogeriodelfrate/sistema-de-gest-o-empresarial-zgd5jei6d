/// <reference path="../pb_data/types.d.ts" />
// v0.0.700 — PROVA inline (sem auto-chamada HTTP): isolar qual campo do update de
// company_settings faz o PocketBase devolver 400 "Failed to update record.".
// Estratégia: para cada candidato, seta o campo com o valor do formulário e tenta
// app.Save; loga PASS/FAIL + erro; restaura o valor original ao final.
migrate(
  (app) => {
    let rec
    try {
      rec = app.findFirstRecordByFilter('company_settings', "singleton_key = 'only'")
    } catch (e) {
      rec = null
    }
    if (!rec) {
      console.log('PROVA assinatura: registro singleton NAO encontrado')
      return
    }

    const campos = [
      'nome',
      'cnpj',
      'ie',
      'codigo_tributacao_municipal',
      'endereco',
      'email_contato',
      'telefone',
      'slogan',
      'responsavel_tecnico',
      'crea_responsavel',
      'chave_pix',
      'dados_bancarios',
      'logo_url',
      'assinatura_url',
      'assinatura_contador_url',
      'texto_padrao_proposta',
      'texto_padrao_garantia',
      'texto_padrao_pagamento',
      'texto_padrao_observacoes',
      'tipo_operacao',
      'meios_pagamento_disponiveis',
      'latitude',
      'longitude',
      'custo_deslocamento_km',
      'banco_nome',
      'banco_agencia',
      'banco_conta',
      'banco_chave_pix',
      'banco_favorecido',
      'c_class_trib_nf',
      'codigo_classificacao_tributaria_federal',
    ]
    const original = {}
    campos.forEach((f) => {
      try {
        original[f] = rec.get(f)
      } catch (_) {
        original[f] = undefined
      }
    })

    const png1px =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='

    // candidatos: [campo, valor, rotulo] — replicam o payload do formulário
    const candidatos = [
      ['TUDO', null, 'payload completo'],
      ['assinatura_url', png1px, 'data URL 1px'],
      ['assinatura_contador_url', png1px, 'data URL 1px'],
      ['assinatura_url', 'data:image/png;base64,' + 'A'.repeat(1500000), 'data URL ~1.5MB'],
      [
        'assinatura_contador_url',
        'data:image/png;base64,' + 'A'.repeat(1500000),
        'data URL ~1.5MB',
      ],
      ['logo_url', '/assets/logo-3d-trasnparente-84129.png', 'texto'],
      [
        'meios_pagamento_disponiveis',
        [
          'Transferência Bancária',
          'Boleto',
          'Cartão de Crédito',
          'Cartão de Débito',
          'Pix',
          'Dinheiro',
          'Link de Pagamento',
        ],
        'array 7',
      ],
      ['latitude', 0, 'numero 0'],
      ['longitude', 0, 'numero 0'],
      ['custo_deslocamento_km', 1.51, 'numero'],
      ['texto_padrao_observacoes', '{"cancelamento_rps7_focus":{"statusCode":200}}', 'json string'],
    ]

    const salvar = () => {
      try {
        app.Save(rec)
        return null
      } catch (e) {
        return e
      }
    }

    for (const [campo, valor, rotulo] of candidatos) {
      if (campo === 'TUDO') {
        // payload completo (valores do formulário / screenshot)
        campos.forEach((f) => {
          if (original[f] !== undefined && original[f] !== null && original[f] !== '') {
            rec.set(f, original[f])
          }
        })
        rec.set('assinatura_url', png1px)
        rec.set('assinatura_contador_url', png1px)
        rec.set('meios_pagamento_disponiveis', [
          'Transferência Bancária',
          'Boleto',
          'Cartão de Crédito',
          'Cartão de Débito',
          'Pix',
          'Dinheiro',
          'Link de Pagamento',
        ])
        const err = salvar()
        console.log('PROVA TUDO:', err ? 'FAIL ' + String(err) : 'PASS')
      } else {
        rec.set(campo, valor)
        const err = salvar()
        console.log(
          'PROVA campo=' + campo + ' (' + rotulo + '):',
          err ? 'FAIL ' + String(err) : 'PASS',
        )
        // restaura valor original imediatamente
        try {
          if (original[campo] === undefined) {
            rec.set(campo, '')
          } else {
            rec.set(campo, original[campo])
          }
          app.Save(rec)
        } catch (e) {
          console.log('PROVA restore ' + campo + ' falhou: ' + String(e))
        }
      }
    }

    // restauração final garantida
    campos.forEach((f) => {
      try {
        if (original[f] === undefined || original[f] === null) {
          rec.set(f, '')
        } else {
          rec.set(f, original[f])
        }
      } catch (_) {}
    })
    try {
      app.Save(rec)
      console.log('PROVA assinatura: registro restaurado OK')
    } catch (e) {
      try {
        app.SaveNoValidate(rec)
        console.log('PROVA assinatura: registro restaurado via SaveNoValidate')
      } catch (e2) {
        console.log('PROVA assinatura: FALHA AO RESTAURAR: ' + String(e2))
      }
    }
  },
  (app) => {
    // revert: nada estrutural foi alterado
  },
)
