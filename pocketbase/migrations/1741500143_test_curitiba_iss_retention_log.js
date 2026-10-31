migrate(
  (app) => {
    // Teste de simulação fiscal da regra de retenção de ISS para Curitiba PJ e Órgão Público
    // Caso 1: MEDCOF Curitiba (6mj1l6r56xwreqw), CNPJ 34.185.732/0005-49, Curitiba/PR (4106902)
    const medcofCuritiba = app.findFirstRecordByData(
      'customers',
      'codigo_municipio_ibge',
      '4106902',
    )
    if (medcofCuritiba) {
      const doc = String(medcofCuritiba.getString('documento') || '').replace(/\D/g, '')
      const isCnpj = doc.length === 14
      const regime = (medcofCuritiba.getString('regime_tributario_tomador') || '').trim()
      const codMun = (medcofCuritiba.getString('codigo_municipio_ibge') || '').trim()
      const isCuritiba = codMun === '4106902'
      const isOrgaoPub = regime === 'orgao_publico'
      const isPj =
        isCnpj || medcofCuritiba.getString('tipo') === 'PJ' || regime.startsWith('empresa_')
      const retencao = isOrgaoPub || (isCuritiba && isPj)

      console.log(
        `[TESTE FISCAL RETENÇÃO CURITIBA] Cliente: ${medcofCuritiba.getString('nome_razao')} | IBGE: ${codMun} | isCuritiba: ${isCuritiba} | isPj: ${isPj} | isOrgaoPub: ${isOrgaoPub} | iss_retido: ${retencao}`,
      )
    }

    // Caso 2: Tomador SP (3550308) PJ normal -> iss_retido deve ser FALSE
    const medcofSp = app.findFirstRecordByData('customers', 'id', 'y7yd841n49i6raq')
    if (medcofSp) {
      const docSp = String(medcofSp.getString('documento') || '').replace(/\D/g, '')
      const isCnpjSp = docSp.length === 14
      const regimeSp = (medcofSp.getString('regime_tributario_tomador') || '').trim()
      const codMunSp = (medcofSp.getString('codigo_municipio_ibge') || '').trim()
      const isCuritibaSp = codMunSp === '4106902'
      const isOrgaoPubSp = regimeSp === 'orgao_publico'
      const isPjSp =
        isCnpjSp || medcofSp.getString('tipo') === 'PJ' || regimeSp.startsWith('empresa_')
      const retencaoSp = isOrgaoPubSp || (isCuritibaSp && isPjSp)

      console.log(
        `[TESTE FISCAL RETENÇÃO SP] Cliente: ${medcofSp.getString('nome_razao')} | IBGE: ${codMunSp} | isCuritiba: ${isCuritibaSp} | isPj: ${isPjSp} | isOrgaoPub: ${isOrgaoPubSp} | iss_retido: ${retencaoSp}`,
      )
    }
  },
  (app) => {},
)
