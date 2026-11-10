// pocketbase/migrations/1741500335_update_proposal_409_26_locacao_total.js
// Ajuste do valor total da Proposta Comercial 409/26 (Cond Toulousse / CON-007)
// O contrato de locação pré-existente CON-007 é de R$ 1.000,00/mês × 36 meses = R$ 36.000,00.
// A proposta 409/26 foi criada para listar o escopo/itens e saiu com valor de venda R$ 31.560,88.
// Conforme decisão do usuário (Opção B):
// 1. Proposta 409/26 passa a ter valor total = R$ 36.000,00
// 2. forma_pagamento_tipo = 'Locação', detalhe = '36', 36 parcelas mensais de R$ 1.000,00 espelhando CON-007
// 3. Os ITENS da proposta continuam 100% INTACTOS (com seus valores individuais originais de escopo)
// 4. Contrato CON-007, REC-020, REC-017 e demais registros permanecem 100% INTOCADOS.

migrate(
  (app) => {
    let prop = null
    try {
      prop = app.findFirstRecordByData('proposals', 'id', '47mspsplvout6ps')
    } catch (_) {
      try {
        prop = app.findFirstRecordByData('proposals', 'numero', '409/26')
      } catch (e) {
        console.log('[1741500335] Proposta 409/26 não encontrada; pulando.')
        return
      }
    }

    if (!prop) {
      console.log('[1741500335] Proposta nula; pulando.')
      return
    }

    // Buscar as parcelas configuradas no CON-007 para espelhamento fiel
    let parcelasContrato = []
    try {
      const con = app.findFirstRecordByData('contracts', 'numero', 'CON-007')
      if (con) {
        const rawJson = con.get('parcelas_json')
        if (rawJson) {
          if (Array.isArray(rawJson)) {
            parcelasContrato = rawJson
          } else if (typeof rawJson === 'string') {
            parcelasContrato = JSON.parse(rawJson)
          }
        }
      }
    } catch (e) {
      console.log('[1741500335] Aviso ao ler parcelas do CON-007:', e)
    }

    // Se não encontrou no CON-007, gerar as 36 parcelas de R$ 1.000,00 padrão (dia 10 a partir de 2026-03-10)
    if (!parcelasContrato || parcelasContrato.length === 0) {
      parcelasContrato = []
      const startYear = 2026
      const startMonth = 2 // Março (0-indexed)
      for (let i = 1; i <= 36; i++) {
        const d = new Date(Date.UTC(startYear, startMonth + (i - 1), 10))
        const dtStr = d.toISOString().slice(0, 10)
        parcelasContrato.push({
          numero: i,
          vencimento: dtStr,
          valor: 1000.0,
          status: 'Pendente',
        })
      }
    }

    // Garantir formato enxuto para a proposta
    const parcelasProposta = parcelasContrato.map((p, idx) => ({
      numero: p.numero || idx + 1,
      vencimento: p.vencimento,
      valor: Number(p.valor) || 1000.0,
      status: p.status || 'Pendente',
    }))

    // 1. Atualizar campos da proposta
    prop.set('valor', 36000.0)
    prop.set('forma_pagamento_tipo', 'Locação')
    prop.set('forma_pagamento_detalhe', '36')
    prop.set('meios_pagamento', 'Boleto Bancário')
    prop.set('parcelas_json', JSON.stringify(parcelasProposta))

    // Salvar proposta
    app.save(prop)
    console.log(
      '[1741500335] Proposta 409/26 atualizada com sucesso: valor R$ 36.000,00 e 36 parcelas de R$ 1.000,00.',
    )
  },
  (app) => {
    // Reversão idempotente
    try {
      const prop = app.findFirstRecordByData('proposals', 'id', '47mspsplvout6ps')
      if (prop) {
        prop.set('valor', 31560.88)
        app.save(prop)
      }
    } catch (_) {}
  },
)
