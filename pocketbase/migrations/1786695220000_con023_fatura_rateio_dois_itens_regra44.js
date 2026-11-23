// PEÇA 2 — CON-023 (contrato de MANUTENÇÃO COM USO DE SOFTWARE, não locação):
// a fatura de rateio (substituta da REC-0075, R$ 870,00) nasceu com 1 único
// item de lc116 3.05 (locação de bens móveis) — ERRADO. Regra 44 dos
// Combinados (Fiscal, slug notas-servico-agrupadas-por-codigo-lc116),
// estendida a faturas de contrato e manuais, exige itens espelhando o
// contrato, um por código LC 116:
//   Item 1 — Contrato de Manutenção Preventiva: LC 14.01, codigo_municipal
//            07498, CNAE 43.21-5-00, lc116_codigo6 140101, R$ 666,67 (20/30)
//   Item 2 — Software Condfy (licenciamento): LC 1.05, codigo_municipal
//            02798, CNAE 62.01-5-01, lc116_codigo6 010501, R$ 203,33 (10/30)
//   Soma = R$ 870,00. SEM retenção de ISS (LC 123 art. 21 §4º: 14.01 e 1.05
//   não são serviços do art. 3º da LC 116 → prestador Simples não sofre
//   retenção nessas notas).
// IDEMPOTENTE: seleciona pelo vínculo do contrato CON-023 + valor 870,00 +
// observação de rateio e só age se a fatura ainda estiver com item único de
// lc116 3.05 (estado antigo). Rodar 2× não duplica nem reescreve o corrigido.
// NOTA: aplica a QUALQUER fatura de rateio do contrato ainda no estado antigo
// (correção estrutural do dado), inclusive a atualmente cancelada — o dado
// fica correto para auditoria; fatura cancelada não transmite.

migrate(
  (app) => {
    const CONTRATO_NUMERO = 'CON-023'
    const VALOR_RATEIO = 870.0

    const ITENS_CORRETOS = [
      {
        nome_item: 'Contrato de Manutenção Preventiva (LC 14.01) — rateio 20/30',
        lc116: '14.01',
        lc116_codigo6: '140101',
        codigo_municipal: '07498',
        cnae: '43.21-5-00',
        valor: 666.67,
      },
      {
        nome_item: 'Software Condfy — licenciamento (LC 1.05) — rateio 10/30',
        lc116: '1.05',
        lc116_codigo6: '010501',
        codigo_municipal: '02798',
        cnae: '62.01-5-01',
        valor: 203.33,
      },
    ]

    let contract = null
    try {
      contract = app.findFirstRecordByData('contracts', 'numero', CONTRATO_NUMERO)
    } catch (_) {
      contract = null
    }
    if (!contract) {
      console.log('[con023-rateio-2itens] Contrato CON-023 não encontrado — nada a fazer.')
      return
    }

    let faturas = []
    try {
      faturas = app.findRecordsByFilter(
        'invoices',
        'contrato_id = "' +
          contract.id +
          '" && valor = 870 && observacoes ~ "Rateio referente ao período"',
        '-created',
        20,
        0,
      )
    } catch (errF) {
      console.log(
        '[con023-rateio-2itens] Filtro sem resultado (' + String(errF) + ') — nada a fazer.',
      )
      return
    }
    if (!faturas || faturas.length === 0) {
      console.log(
        '[con023-rateio-2itens] Nenhuma fatura de rateio R$ 870,00 do CON-023 — nada a fazer.',
      )
      return
    }

    let corrigidas = 0
    for (let fi = 0; fi < faturas.length; fi++) {
      const fatura = faturas[fi]
      const itens = app.findRecordsByFilter(
        'invoice_items',
        'fatura = "' + fatura.id + '"',
        'created',
        50,
        0,
      )
      // IDEMPOTÊNCIA: só age no estado antigo — item único com lc116 3.05.
      const estadoAntigo =
        itens.length === 1 && String(itens[0].getString('lc116') || '').trim() === '3.05'
      if (!estadoAntigo) continue

      // Remove o item errado (locação 3.05) e grava os 2 itens espelhando o contrato
      try {
        app.delete(itens[0])
      } catch (errDel) {
        throw new Error('[con023-rateio-2itens] Falha ao remover item 3.05: ' + String(errDel))
      }
      const colItens = app.findCollectionByNameOrId('invoice_items')
      for (let ii = 0; ii < ITENS_CORRETOS.length; ii++) {
        const cfg = ITENS_CORRETOS[ii]
        const rec = new Record(colItens)
        rec.set('fatura', fatura.id)
        rec.set('nome_item', cfg.nome_item)
        rec.set('quantidade', 1)
        rec.set('preco_unitario', cfg.valor)
        rec.set('custo_unitario', 0)
        rec.set('subtotal', cfg.valor)
        rec.set('lc116', cfg.lc116)
        rec.set('lc116_codigo6', cfg.lc116_codigo6)
        rec.set('codigo_municipal', cfg.codigo_municipal)
        rec.set('cnae', cfg.cnae)
        rec.set('ncm', '')
        rec.set('cfop', '')
        rec.set('produto', '')
        app.save(rec)
      }

      // Histórico da fatura: registra a correção estrutural
      let hist = []
      try {
        const rawHist = fatura.getString('historico_status') || '[]'
        const parsed = JSON.parse(rawHist)
        if (Array.isArray(parsed)) hist = parsed
      } catch (_) {
        hist = []
      }
      hist.unshift({
        data: new Date().toISOString(),
        status_anterior: fatura.getString('status') || 'Rascunho',
        novo_status: fatura.getString('status') || 'Rascunho',
        motivo:
          'Regra 44 (Combinados Fiscal) estendida a faturas de contrato: item único LC 3.05 (locação) substituído por 2 itens espelhando o contrato — Manutenção LC 14.01 (07498, 43.21-5-00, R$ 666,67) e Software Condfy LC 1.05 (02798, 62.01-5-01, R$ 203,33); sem retenção de ISS (LC 123 art. 21 §4º).',
      })
      fatura.set('historico_status', JSON.stringify(hist.slice(0, 20)))
      app.save(fatura)
      corrigidas++
      console.log(
        '[con023-rateio-2itens] Fatura ' +
          fatura.getString('numero') +
          ' corrigida: item 3.05 → 2 itens (14.01 R$ 666,67 + 1.05 R$ 203,33).',
      )
    }

    // PROVA DE DADOS INLINE NO APPLY (só no apply, contra o banco real):
    // a fatura de rateio do CON-023 precisa ter exatamente 2 itens somando 870,00.
    if (corrigidas > 0) {
      const alvo = faturas[0]
      const itensRelidos = app.findRecordsByFilter(
        'invoice_items',
        'fatura = "' + alvo.id + '"',
        'created',
        50,
        0,
      )
      if (itensRelidos.length !== 2) {
        throw new Error(
          '[con023-rateio-2itens] PROVA FALHOU: ' +
            itensRelidos.length +
            ' itens (esperado 2: manutenção + software).',
        )
      }
      let soma = 0
      const lcs = []
      for (let i = 0; i < itensRelidos.length; i++) {
        soma += itensRelidos[i].getFloat('subtotal') || 0
        lcs.push(String(itensRelidos[i].getString('lc116') || '').trim())
        const cm = String(itensRelidos[i].getString('codigo_municipal') || '').trim()
        const cn = String(itensRelidos[i].getString('cnae') || '').trim()
        if (cm !== '07498' && cm !== '02798') {
          throw new Error(
            '[con023-rateio-2itens] PROVA FALHOU: código municipal inesperado "' + cm + '".',
          )
        }
        if (cn !== '43.21-5-00' && cn !== '62.01-5-01') {
          throw new Error('[con023-rateio-2itens] PROVA FALHOU: CNAE inesperado "' + cn + '".')
        }
      }
      soma = Math.round(soma * 100) / 100
      if (Math.abs(soma - VALOR_RATEIO) > 0.01) {
        throw new Error(
          '[con023-rateio-2itens] PROVA FALHOU: soma dos itens ' + soma + ' ≠ 870,00.',
        )
      }
      if (lcs.indexOf('14.01') === -1 || lcs.indexOf('1.05') === -1) {
        throw new Error(
          '[con023-rateio-2itens] PROVA FALHOU: itens sem os códigos LC 116 14.01 e 1.05 (' +
            lcs.join(', ') +
            ').',
        )
      }
      console.log(
        '[con023-rateio-2itens] PROVA OK: ' +
          corrigidas +
          ' fatura(s) corrigida(s); itens com LC 14.01 (07498/43.21-5-00, R$ 666,67) e LC 1.05 (02798/62.01-5-01, R$ 203,33), soma = 870,00.',
      )
    } else {
      console.log(
        '[con023-rateio-2itens] Nenhuma fatura no estado antigo (item único 3.05) — idempotente, nada feito.',
      )
    }
  },
  (app) => {
    // Revert best-effort: não recria o item 3.05 (a correção é a versão certa);
    // revert é no-op explícito para nunca regressar o dado fiscal.
    console.log('[con023-rateio-2itens] Revert: no-op deliberado (correção estrutural).')
  },
)
