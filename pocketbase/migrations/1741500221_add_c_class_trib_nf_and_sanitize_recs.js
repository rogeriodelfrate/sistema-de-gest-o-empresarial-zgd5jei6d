// pocketbase/migrations/1741500221_add_c_class_trib_nf_and_sanitize_recs.js
migrate(
  (app) => {
    // 1. Adicionar campos c_class_trib_nf e codigo_classificacao_tributaria_federal em fiscal_settings
    const colFiscal = app.findCollectionByNameOrId('fiscal_settings')
    let colFiscalChanged = false

    if (!colFiscal.fields.getByName('c_class_trib_nf')) {
      colFiscal.fields.add(
        new TextField({
          name: 'c_class_trib_nf',
          required: false,
        }),
      )
      colFiscalChanged = true
    }
    if (!colFiscal.fields.getByName('codigo_classificacao_tributaria_federal')) {
      colFiscal.fields.add(
        new TextField({
          name: 'codigo_classificacao_tributaria_federal',
          required: false,
        }),
      )
      colFiscalChanged = true
    }
    if (colFiscalChanged) {
      app.save(colFiscal)
    }

    // 2. Adicionar campos em company_settings
    const colCompany = app.findCollectionByNameOrId('company_settings')
    let colCompanyChanged = false
    if (!colCompany.fields.getByName('c_class_trib_nf')) {
      colCompany.fields.add(
        new TextField({
          name: 'c_class_trib_nf',
          required: false,
        }),
      )
      colCompanyChanged = true
    }
    if (!colCompany.fields.getByName('codigo_classificacao_tributaria_federal')) {
      colCompany.fields.add(
        new TextField({
          name: 'codigo_classificacao_tributaria_federal',
          required: false,
        }),
      )
      colCompanyChanged = true
    }
    if (colCompanyChanged) {
      app.save(colCompany)
    }

    // 3. Preencher default '62000010' no singleton de fiscal_settings se vazio
    try {
      const fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
      if (fs) {
        let changed = false
        if (!fs.getString('c_class_trib_nf')) {
          fs.set('c_class_trib_nf', '62000010')
          changed = true
        }
        if (!fs.getString('codigo_classificacao_tributaria_federal')) {
          fs.set('codigo_classificacao_tributaria_federal', '62000010')
          changed = true
        }
        if (changed) {
          app.save(fs)
        }
      }
    } catch (_) {}

    // 4. Preencher default '62000010' no singleton de company_settings se vazio
    try {
      const cs = app.findFirstRecordByData('company_settings', 'singleton_key', 'only')
      if (cs) {
        let changed = false
        if (!cs.getString('c_class_trib_nf')) {
          cs.set('c_class_trib_nf', '62000010')
          changed = true
        }
        if (!cs.getString('codigo_classificacao_tributaria_federal')) {
          cs.set('codigo_classificacao_tributaria_federal', '62000010')
          changed = true
        }
        if (changed) {
          app.save(cs)
        }
      }
    } catch (_) {}

    // 5. Garantir saneamento não-destrutivo de REC-0020 e REC-0021 com histórico verbatim de auditoria
    const recsToSanitize = ['REC-0020', 'REC-0021']
    const verbatimRejection =
      "Focus NFe recusou a emissão: [Código SEFAZ erro_validacao_schema] — 55:0: ERROR: Element '{http://www.sped.fazenda.gov.br/nfse}trib': Missing child element(s). Expected is one of ( {http://www.sped.fazenda.gov.br/nfse}tribFed, {http://www.sped.fazenda.gov.br/nfse}totTrib )."

    for (let i = 0; i < recsToSanitize.length; i++) {
      const num = recsToSanitize[i]
      try {
        const inv = app.findFirstRecordByData('invoices', 'numero', num)
        if (inv) {
          inv.set('status', 'Rascunho')
          inv.set('numero_provedor', '')
          inv.set('url_provedor', '')
          inv.set(
            'financeiro_status_detalhe',
            `PRONTO_REEMISSAO_${num.replace('-', '')}: schema tribFed/totTrib implementado`,
          )

          let hist = []
          try {
            const rawHist = inv.getString('historico_status')
            if (rawHist) hist = JSON.parse(rawHist)
          } catch (_) {}
          if (!Array.isArray(hist)) hist = []

          // Verificar se já tem o histórico registrado
          const alreadyLogged = hist.some(
            (h) =>
              h &&
              h.motivo &&
              h.motivo.indexOf("Element '{http://www.sped.fazenda.gov.br/nfse}trib'") >= 0,
          )
          if (!alreadyLogged) {
            hist.unshift({
              data: new Date().toISOString(),
              status_anterior: 'Rascunho',
              novo_status: 'Rascunho',
              situacao_provedor: 'erro_validacao_schema',
              motivo: verbatimRejection,
              observacao:
                'Rejeição SEFAZ registrada pela auditoria. Fatura reaberta como Rascunho pronta para nova emissão.',
            })
          }

          inv.set('historico_status', JSON.stringify(hist.slice(0, 30)))
          app.save(inv)
          console.log(
            `[migration_1741500221] ${num} saneada e pronta para reemissão com tribFed/totTrib.`,
          )
        }
      } catch (errRec) {
        console.warn(`[migration_1741500221] Aviso ao sanear ${num}:`, errRec)
      }
    }
  },
  (app) => {
    try {
      const colFiscal = app.findCollectionByNameOrId('fiscal_settings')
      if (colFiscal.fields.getByName('c_class_trib_nf')) {
        colFiscal.fields.removeByName('c_class_trib_nf')
      }
      if (colFiscal.fields.getByName('codigo_classificacao_tributaria_federal')) {
        colFiscal.fields.removeByName('codigo_classificacao_tributaria_federal')
      }
      app.save(colFiscal)
    } catch (_) {}
  },
)
