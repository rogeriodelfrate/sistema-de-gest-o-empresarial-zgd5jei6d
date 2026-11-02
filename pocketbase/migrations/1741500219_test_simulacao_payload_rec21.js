/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    // 1741500219: Teste de simulação do payload gerado para REC-0021 (sem ordenação por campo inexistente)
    const rec021 = app.findFirstRecordByData('invoices', 'numero', 'REC-0021')
    if (!rec021) return

    let freshFs = null
    try {
      freshFs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (_) {}

    let cs = null
    try {
      cs = app.findFirstRecordByData('company_settings', 'singleton_key', 'only')
    } catch (_) {}

    const items = app.findRecordsByFilter(
      'invoice_items',
      `fatura = "${rec021.id}"`,
      '-created',
      50,
      0,
    )

    let cTribMun3Digitos = ''
    try {
      const rawConfigTribMun = (
        (freshFs ? freshFs.getString('codigo_tributacao_municipal') : '') ||
        (cs ? cs.getString('codigo_tributacao_municipal') : '')
      ).trim()
      const cleanTribDigits = rawConfigTribMun.replace(/\D/g, '')
      if (cleanTribDigits && cleanTribDigits !== '001' && cleanTribDigits !== '1') {
        if (cleanTribDigits.length === 3) {
          cTribMun3Digitos = cleanTribDigits
        } else if (cleanTribDigits.length > 0 && cleanTribDigits.length <= 3) {
          cTribMun3Digitos = cleanTribDigits.padStart(3, '0')
        }
      }
    } catch (_) {}

    let regimeTribStr = ''
    try {
      regimeTribStr = (freshFs ? freshFs.getString('regime_tributario') : '').toLowerCase()
    } catch (_) {}
    const isSimplesEmpresa =
      regimeTribStr.includes('simples') || !regimeTribStr || regimeTribStr === '1'

    let opSimpNacEnum = '3'
    let codigoOpcaoSimplesNum = 3
    let regApTribSNNum = 1
    if (
      !isSimplesEmpresa ||
      regimeTribStr.includes('lucro') ||
      regimeTribStr.includes('real') ||
      regimeTribStr.includes('presumido')
    ) {
      opSimpNacEnum = '1'
      codigoOpcaoSimplesNum = 1
      regApTribSNNum = 0
    } else {
      opSimpNacEnum = '3'
      codigoOpcaoSimplesNum = 3
      regApTribSNNum = 1
    }

    const item0 = items.length > 0 ? items[0] : null
    const codMunItem = item0 ? (item0.getString('codigo_municipal') || '02798').trim() : '02798'
    const codLc116Item = item0 ? (item0.getString('lc116') || '1.05').trim() : '1.05'

    rec021.set(
      'financeiro_status_detalhe',
      `SIMULACAO_PAYLOAD_REC21: opSimpNac=${opSimpNacEnum}, codOpcaoSimp=${codigoOpcaoSimplesNum}, regApTribSN=${regApTribSNNum}, cTribMun=${cTribMun3Digitos || '(OMITIDO)'}, codMun=${codMunItem}, lc116=${codLc116Item}`,
    )
    app.save(rec021)
  },
  () => {},
)
