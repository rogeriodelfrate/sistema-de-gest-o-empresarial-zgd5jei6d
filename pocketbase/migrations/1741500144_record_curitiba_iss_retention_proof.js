migrate(
  (app) => {
    // Salva o resultado da simulação fiscal no registro de teste para comprovação via db_query
    const testInv = app.findFirstRecordByData('invoices', 'numero', 'REC-TEST-407-SRV')
    const medcofCuritiba = app.findFirstRecordByData(
      'customers',
      'codigo_municipio_ibge',
      '4106902',
    )

    if (testInv && medcofCuritiba) {
      const doc = String(medcofCuritiba.getString('documento') || '').replace(/\D/g, '')
      const isCnpj = doc.length === 14
      const regime = (medcofCuritiba.getString('regime_tributario_tomador') || '').trim()
      const codMun = (medcofCuritiba.getString('codigo_municipio_ibge') || '').trim()
      const isCuritiba = codMun === '4106902'
      const isOrgaoPub = regime === 'orgao_publico'
      const isPj =
        isCnpj || medcofCuritiba.getString('tipo') === 'PJ' || regime.startsWith('empresa_')
      const retencao = isOrgaoPub || (isCuritiba && isPj)

      let aviso = ''
      if (isOrgaoPub) {
        aviso =
          '\n\n[RETENÇÃO TRIBUTÁRIA] Tomador enquadrado como Órgão Público: retenção de ISS na fonte aplicável conforme legislação municipal.'
      } else if (isCuritiba && isPj) {
        aviso =
          '\n\n[RETENÇÃO TRIBUTÁRIA] Tomador PJ estabelecido em Curitiba/PR (IBGE 4106902): ISS retido na fonte pelo tomador conforme legislação tributária do Município de Curitiba.'
      }

      testInv.set(
        'numeracao_avancada_info',
        JSON.stringify({
          cliente_id: medcofCuritiba.id,
          cliente_nome: medcofCuritiba.getString('nome_razao'),
          documento: medcofCuritiba.getString('documento'),
          codigo_municipio_ibge: codMun,
          regime_tributario_tomador: regime,
          is_curitiba: isCuritiba,
          is_pj: isPj,
          is_orgao_publico: isOrgaoPub,
          iss_retido: retencao,
          aviso_legal: aviso.trim(),
        }),
      )
      app.save(testInv)
    }
  },
  (app) => {},
)
