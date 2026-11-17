// pocketbase/migrations/1765800000023_proof_misto_contrato_create.js
// PROVA (v0.0.661) — reproduz o payload exato do formulário de contrato (ContratoForm) para o
// caso relatado (cliente Condomínio Residencial Alto da Lapa II, mensal, dia de referência 1,
// tipo_contrato "Misto") contra a validação da coleção contracts, SEM persistir nenhum registro.
//
// Cenário A (controle negativo): valor FORA da lista do select tipo_contrato — reproduz o
// mecanismo exato do 400 "Failed to create record." que o usuário recebia antes da correção.
// Cenário B (prova positiva): payload real do formulário com "Misto" — deve passar na
// validação completa da coleção (required, selects, índices) após a migration 1765800000022.

migrate(
  (app) => {
    const collection = app.findCollectionByNameOrId('contracts')

    // Payload espelhado do ContratoForm (campos enviados no create), caso do usuário
    const payloadFormulario = {
      numero: 'CON-023',
      nome: 'Contrato de Software',
      cliente: 'g3xxfodthi1gqa4',
      valor_mensal: 1305,
      data_inicio: '2026-11-17 00:00:00.000Z',
      intervalo: 'Mensal',
      dia_referencia: 1,
      dia_emissao: 1,
      dia_vencimento: 5,
      status: 'Ativo',
      automatico: true,
      recorrente: false,
      modalidade: 'Venda',
      tipo_contrato: 'Misto',
      documento_fiscal_tipo: 'nfse',
      lc116_codigo: '1.05',
      composicao_tipo: 'manual',
      tipo_pagamento: 'Boleto Bancário',
      indice_reajuste: 'IGP-M',
      periodo_reajuste: 'Anual',
      dias_semana: ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta'],
    }

    // ===== Cenário A — controle negativo: valor fora da lista DO select (mecanismo do bug) =====
    const recordInvalido = new Record(collection)
    recordInvalido.load({ ...payloadFormulario, tipo_contrato: 'Tipo Inexistente XYZ' })
    let falhouComoEsperado = false
    let erroInvalidoStr = ''
    try {
      app.validate(recordInvalido)
    } catch (e) {
      erroInvalidoStr = String((e && e.message) || e)
      try {
        erroInvalidoStr += ' ' + JSON.stringify(e)
      } catch (ignored) {}
      falhouComoEsperado = erroInvalidoStr.includes('tipo_contrato')
    }
    if (!falhouComoEsperado) {
      console.log('[prova v0.0.661] Erro bruto do controle negativo: ' + erroInvalidoStr)
      throw new Error(
        '[prova] Controle negativo falhou: valor fora do select deveria gerar erro em tipo_contrato',
      )
    }
    console.log(
      '[prova v0.0.661] Controle negativo OK — valor fora do select foi recusado citando tipo_contrato: ' +
        erroInvalidoStr.slice(0, 200),
    )

    // ===== Cenário B — payload real do formulário com "Misto": deve validar sem erro =====
    const recordProva = new Record(collection)
    recordProva.load(payloadFormulario)
    app.validate(recordProva)

    console.log(
      '[prova v0.0.661] OK — create de contrato com tipo_contrato="Misto" passa na validação da coleção contracts (nada foi persistido).',
    )
  },
  (app) => {},
)
