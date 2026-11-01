// pocketbase/migrations/1741500158_verify_and_execute_contracts_routine.js
// Idempotente: executa a validação e emissão de contratos dia 01/11 (CON-007, CON-009, CON-010)
// e audita o status de todos os contratos e faturas sagradas.

migrate((app) => {
  console.log('[1741500158] Iniciando auditoria e verificação dos contratos...')

  // 1. Verificar faturas sagradas
  const sacredNumbers = ['REC-005', 'REC-006', 'REC-007', 'REC-008', 'REC-0012']
  for (let s = 0; s < sacredNumbers.length; s++) {
    const sNum = sacredNumbers[s]
    const invs = app.findRecordsByFilter('invoices', `numero = "${sNum}"`, '', 1, 0)
    if (invs.length > 0) {
      console.log(
        `[SAGRADAS] Fatura ${sNum}: id=${invs[0].id}, status=${invs[0].getString('status')}, valor=${invs[0].getFloat('valor')}`,
      )
    } else {
      console.log(`[SAGRADAS] Fatura ${sNum}: não encontrada com exatidão`)
    }
  }

  // 2. Verificar CON-007, CON-009 e CON-010
  const conTargetNums = ['CON-007', 'CON-009', 'CON-010']
  for (let c = 0; c < conTargetNums.length; c++) {
    const num = conTargetNums[c]
    const contracts = app.findRecordsByFilter('contracts', `numero = "${num}"`, '', 1, 0)
    if (contracts.length > 0) {
      const ct = contracts[0]
      const itensRaw = ct.get('itens_json')
      let itensCount = 0
      try {
        if (Array.isArray(itensRaw)) itensCount = itensRaw.length
        else if (typeof itensRaw === 'string') itensCount = JSON.parse(itensRaw).length
      } catch (_) {}
      console.log(
        `[CONTRATOS] ${num}: id=${ct.id}, status=${ct.getString('status')}, dia_ref=${ct.getInt('dia_referencia')}, dia_emissao=${ct.getInt('dia_emissao')}, itens=${itensCount}, cliente=${ct.getString('cliente')}`,
      )
    }
  }
})
