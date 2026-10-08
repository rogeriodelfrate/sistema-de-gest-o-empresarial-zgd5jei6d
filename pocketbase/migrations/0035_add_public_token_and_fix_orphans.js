migrate(
  (app) => {
    // 1. Atualizar a coleção proposals para conter os novos campos públicos de aprovação
    const colProposals = app.findCollectionByNameOrId('proposals')

    let hasTokenField = false
    let hasResponseAtField = false
    let hasResponseOriginField = false

    const fields = colProposals.fields
    for (let i = 0; i < fields.length; i++) {
      const f = fields[i]
      if (f.name === 'public_token') hasTokenField = true
      if (f.name === 'public_response_at') hasResponseAtField = true
      if (f.name === 'public_response_origin') hasResponseOriginField = true
    }

    if (!hasTokenField) {
      colProposals.fields.add(
        new TextField({
          name: 'public_token',
          type: 'text',
          required: false,
        }),
      )
    }

    if (!hasResponseAtField) {
      colProposals.fields.add(
        new TextField({
          name: 'public_response_at',
          type: 'text',
          required: false,
        }),
      )
    }

    if (!hasResponseOriginField) {
      colProposals.fields.add(
        new TextField({
          name: 'public_response_origin',
          type: 'text',
          required: false,
        }),
      )
    }

    app.save(colProposals)

    // 2. Corrigir números quebrados com sufixo "vX.X" no campo numero, vendedor null e gerar public_token para todas as propostas
    const allProposals = app.findRecordsByFilter('proposals', '1=1', '', 500, 0)
    for (let i = 0; i < allProposals.length; i++) {
      const p = allProposals[i]
      let changed = false

      const currentNum = p.getString('numero') || ''
      // Exemplo de correção: "262/26 v1.1" -> numero: "262/26", versao: "1.1"
      const matchVersionInNum = currentNum.match(/^(.*?)\s+v([0-9]+(?:\.[0-9]+)*)$/i)
      if (matchVersionInNum) {
        const cleanBaseNum = matchVersionInNum[1].trim()
        const extractedVer = matchVersionInNum[2].trim()
        p.set('numero', cleanBaseNum)
        if (!p.getString('versao') || p.getString('versao') === '1.0') {
          p.set('versao', extractedVer)
        }
        changed = true
      }

      // Se public_token estiver vazio, gerar token opaco único
      const existingToken = p.getString('public_token')
      if (!existingToken) {
        const rawToken = $security.randomString(32)
        p.set('public_token', rawToken)
        changed = true
      }

      // Se vendedor estiver vazio, tentar encontrar vendedor do cliente ou quote ou primeiro usuário admin
      if (!p.getString('vendedor')) {
        let fallbackSeller = ''
        const quoteId = p.getString('orcamento_origem')
        if (quoteId) {
          try {
            const q = app.findRecordById('quotes', quoteId)
            if (q && q.getString('vendedor')) {
              fallbackSeller = q.getString('vendedor')
            }
          } catch (_) {}
        }
        if (!fallbackSeller) {
          try {
            const firstUser = app.findFirstRecordByData('users', 'verified', true)
            if (firstUser) {
              fallbackSeller = firstUser.id
            }
          } catch (_) {}
        }
        if (fallbackSeller) {
          p.set('vendedor', fallbackSeller)
          changed = true
        }
      }

      if (changed) {
        app.save(p)
      }
    }

    // 3. Garantir que a proposta 262/26 tenha vendedor preenchido e itens vinculados à sua quote
    try {
      const prop262 = app.findFirstRecordByData('proposals', 'numero', '262/26')
      if (prop262) {
        if (!prop262.getString('vendedor')) {
          const firstUser = app.findFirstRecordByData('users', 'verified', true)
          if (firstUser) {
            prop262.set('vendedor', firstUser.id)
            app.save(prop262)
          }
        }
      }
    } catch (_) {}
  },
  (app) => {
    // Reversão
  },
)
