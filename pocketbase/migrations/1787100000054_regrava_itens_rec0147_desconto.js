// pocketbase/migrations/1787100000054_regrava_itens_rec0147_desconto.js
//
// 1787100000054 — "Desconto fiscal transparente" (v0.0.1074), Parte 6 da rodada:
// REGRAVAÇÃO dos itens das faturas REC-0147 (mãe NF-e de materiais) e
// REC-0147-SRV (filha NFS-e de serviços) — nenhuma das duas emitida (ambas
// Rascunho, status_servico/status_produto Pendente), nada autorizado no Focus.
//
// Estado provado no banco real (db_query desta rodada):
//   REC-0147  (7kjd3dpvyegzx7j): valor_produtos 97.130,16 | valor_servicos 20.780,97
//             | valor_frete 3.500 | nota_divisao desdobrada_produto
//   REC-0147-SRV (jfv4kv2auzqxm8f): valor_servicos 20.780,97 | desdobrada_servico
//   Itens da MÃE (19 produtos): subtotal cheio soma 101.058,06 (frete 3.500 à
//     parte) → líquido de materiais 97.130,16 ⇒ desconto do bloco = 4.927,90
//     (materiais −5%, sem frete).
//   Itens da FILHA (7 serviços): subtotal cheio soma 23.089,97 → líquido
//     20.780,97 ⇒ desconto do bloco = 2.309,00 (serviços −10%).
//
// A migration regrava PREÇO UNITÁRIO CHEIO + valor_desconto por item:
//   - MÃE: preco_unitario volta ao valor cheio original da fatura (o que já está
//     gravado é cheio — os itens nunca foram regravados líquidos), e o desconto
//     de 4.927,90 é distribuído proporcionalmente ao subtotal (último item
//     absorve o resíduo), MESMA fórmula do emitente (route_provider_emit.js).
//   - FILHA: idem, desconto de 2.309,00 distribuído proporcionalmente.
//   - IDEMPOTENTE: se os itens da fatura já têm valor_desconto > 0 (soma > 0,01),
//     PULA com log — nunca regrava duas vezes.
//   - LOGS OBRIGATÓRIOS de início/fim/aborto em console.log (lição de migrations
//     silenciosas que abortaram sem tocar registros).
//
// IMPORTANTE: a migration NÃO muda subtotal nem valor da fatura — os itens já
// estão com valor cheio gravado; só o campo novo valor_desconto é preenchido.
// Nada é transmitido ao Focus: é só gravação local nos itens de faturas em
// Rascunho.
//
// Este arquivo usa o padrão _tmp_migration_log (tag/message) para prova pós-
// aplicação, como as migrations 1787100000013-16.

migrate(
  (app) => {
    const TAG = 'RECONTO_REC0147_DESCONTO'
    const V = '1787100000054'
    const log = (message) => {
      console.log('[' + V + '] ' + message)
      try {
        const col = app.findCollectionByNameOrId('_tmp_migration_log')
        const rec = new Record(col)
        rec.set('tag', TAG)
        rec.set('message', String(message).substring(0, 500))
        app.save(rec)
      } catch (eLog) {
        console.log('[' + V + '] (log de prova falhou: ' + String(eLog) + ')')
      }
    }

    log('INÍCIO — regravação itens REC-0147 / REC-0147-SRV (valor cheio + valor_desconto)')

    // ---- alvos EXPLÍCITOS (nunca genérico) -----------------------------------
    const alvos = [
      { numero: 'REC-0147', faturaId: '7kjd3dpvyegzx7j', notaTipo: 'NF-e (mãe materiais)' },
      { numero: 'REC-0147-SRV', faturaId: 'jfv4kv2auzqxm8f', notaTipo: 'NFS-e (filha serviços)' },
    ]

    for (let a = 0; a < alvos.length; a++) {
      const alvo = alvos[a]
      let fatura = null
      try {
        fatura = app.findRecordById('invoices', alvo.faturaId)
      } catch (eFind) {
        log(
          'ABORTO: fatura ' +
            alvo.numero +
            ' (' +
            alvo.faturaId +
            ') não encontrada — ' +
            String(eFind),
        )
        continue
      }
      if (!fatura) {
        log('ABORTO: fatura ' + alvo.numero + ' não encontrada')
        continue
      }
      if (String(fatura.getString('status') || '') !== 'Rascunho') {
        log(
          'ABORTO: fatura ' +
            alvo.numero +
            ' não está mais em Rascunho (status=' +
            String(fatura.getString('status')) +
            ') — nada tocado',
        )
        continue
      }

      const itens = app.findRecordsByFilter(
        'invoice_items',
        "fatura = '" + alvo.faturaId + "'",
        'created',
        500,
        0,
      )
      if (!itens || itens.length === 0) {
        log('ABORTO: fatura ' + alvo.numero + ' sem itens — nada tocado')
        continue
      }

      // ---- idempotência: já regravados? --------------------------------------
      let somaDescExistente = 0
      for (let i = 0; i < itens.length; i++) {
        somaDescExistente += Number(itens[i].getFloat('valor_desconto')) || 0
      }
      if (Math.round(somaDescExistente * 100) / 100 > 0.01) {
        log(
          'PULO (idempotente): itens de ' +
            alvo.numero +
            ' já têm valor_desconto somando R$ ' +
            (Math.round(somaDescExistente * 100) / 100).toFixed(2) +
            ' — nada regravado',
        )
        continue
      }

      // ---- desconto do bloco = cheio − líquido --------------------------------
      // MÃE (NF-e): o líquido de MATERIAIS é valor_produtos − valor_frete
      // (o frete é campo próprio da nota e NUNCA é desconto). Os itens cheios
      // somam 98.558,06; 98.558,06 − (97.130,16 − 3.500) = 4.927,90 (materiais −5%).
      // FILHA (NFS-e): todos de serviço, sem frete — líquido é valor_servicos
      // (20.780,97); cheio 23.089,97 ⇒ desconto 2.309,00 (serviços −10%).
      const somaCheia = itens.reduce((acc, it) => acc + (Number(it.getFloat('subtotal')) || 0), 0)
      const freteFatura = Number(fatura.getFloat('valor_frete')) || 0
      // PROVADO NO BANCO (db_query desta rodada): na mãe, valor_produtos
      // (97.130,16) JÁ INCLUI o frete 3.500 (materiais líquido 93.630,16 +
      // frete 3.500) — o líquido de MATERIAIS é valor_produtos − valor_frete,
      // senão o frete entraria no desconto. Filha: sem frete, valor_servicos.
      const liquidoBloco =
        alvo.notaTipo.indexOf('NF-e') === 0
          ? (Number(fatura.getFloat('valor_produtos')) || 0) - freteFatura
          : Number(fatura.getFloat('valor_servicos')) || 0
      const descontoBloco = Math.round((somaCheia - liquidoBloco) * 100) / 100

      if (descontoBloco <= 0.005) {
        log(
          'ABORTO: ' +
            alvo.numero +
            ' — soma cheia R$ ' +
            somaCheia.toFixed(2) +
            ' não excede o líquido R$ ' +
            liquidoBloco.toFixed(2) +
            ' — nada a descontar',
        )
        continue
      }
      if (descontoBloco > somaCheia + 0.02) {
        log(
          'ABORTO: ' +
            alvo.numero +
            ' — desconto calculado R$ ' +
            descontoBloco.toFixed(2) +
            ' excede a soma cheia R$ ' +
            somaCheia.toFixed(2) +
            ' — dados inconsistentes, nada tocado',
        )
        continue
      }

      // ---- distribuição proporcional (último item absorve o resíduo) ---------
      let acumulado = 0
      let regravados = 0
      for (let i = 0; i < itens.length; i++) {
        const it = itens[i]
        const subIt = Number(it.getFloat('subtotal')) || 0
        let vDesc
        if (i === itens.length - 1) {
          vDesc = Math.round((descontoBloco - acumulado) * 100) / 100
        } else {
          const prop = somaCheia > 0 ? subIt / somaCheia : 0
          vDesc = Math.round(descontoBloco * prop * 100) / 100
          acumulado = Math.round((acumulado + vDesc) * 100) / 100
        }
        it.set('valor_desconto', vDesc)
        app.save(it)
        regravados++
      }

      const somaConf = itens.reduce(
        (acc, it) => acc + (Number(it.getFloat('valor_desconto')) || 0),
        0,
      )
      log(
        'FIM bloco ' +
          alvo.numero +
          ': ' +
          regravados +
          ' itens regravados — cheio R$ ' +
          somaCheia.toFixed(2) +
          ' | líquido R$ ' +
          liquidoBloco.toFixed(2) +
          ' | valor_desconto total R$ ' +
          (Math.round(somaConf * 100) / 100).toFixed(2) +
          ' (frete da fatura R$ ' +
          freteFatura.toFixed(2) +
          ' fica de fora do desconto)',
      )
    }

    log('FIM — regravação concluída')
  },
  (db) => {
    // rollback: nada estrutural — campo valor_desconto só é preenchido em dados.
  },
)
