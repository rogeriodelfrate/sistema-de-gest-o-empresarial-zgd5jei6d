// v0.0.768 — BACKFILL CON-023: a fatura de rateio do encerramento (REC-0075)
// nasceu como NF-e de PRODUTO com item de SERVIÇO (sem NCM/CFOP) → Focus NFe
// rejeita ("Erro na validação do Schema XML") e a nota nunca transmitiu.
// Causa-raiz estrutural corrigida no hook (run-routine v0.0.768): o tipo do
// documento de rateio segue a NATUREZA DO ITEM (serviço → NFS-e; locação →
// NF-e c/ CFOP), e a trava recusa NF-e sem NCM/CFOP.
//
// Esta migration converte a REC-0075 existente em fatura de rateio tipo
// NFS-e (MENOR alteração estrutural: recicla o registro em vez de criar
// outro), mantendo valor 870,00 e o vínculo ao contrato CON-023. A antiga
// capa de produto fica marcada como substituída no histórico — nunca ficam
// duas emitíveis para o mesmo rateio.
//
// IDEMPOTENTE: se já existir fatura de rateio tipo 'servico' do contrato
// com o período da observação, NÃO faz nada (rodar 2× não duplica).
//
// PROVA INLINE NO APPLY (só no apply, contra o banco real): fatura resultante
// tipo 'servico', item com LC 116 3.05 / código municipal 07498 / CNAE
// 7739-0/99, soma dos itens = 870,00 (tolerância de centavos), nenhuma
// segunda fatura emitível de rateio, antiga marcada como substituída.

migrate(
  (app) => {
    const CONTRATO_NUMERO = 'CON-023'
    const PERIODO_RATEIO = 'Rateio referente ao período de 01/11/2026 a 20/11/2026'
    const VALOR_ESPERADO = 870.0

    let contract = null
    try {
      contract = app.findFirstRecordByData('contracts', 'numero', CONTRATO_NUMERO)
    } catch (_) {
      contract = null
    }
    if (!contract) {
      console.log('[nfse-rateio CON-023] Contrato não encontrado — nada a fazer.')
      return
    }
    const contratoId = contract.id

    // ---------------------------------------------------------------
    // 1. Idempotência: já existe fatura de rateio tipo SERVIÇO?
    // ---------------------------------------------------------------
    const servicoExistentes = app.findRecordsByFilter(
      'invoices',
      'contrato_id = "' +
        contratoId +
        '" && tipo = "servico" && observacoes ~ "Rateio referente ao período de 01/11/2026 a 20/11/2026"',
      '-created',
      10,
      0,
    )
    if (servicoExistentes && servicoExistentes.length > 0) {
      console.log(
        '[nfse-rateio CON-023] Idempotência: fatura de rateio tipo serviço já existe (' +
          servicoExistentes[0].getString('numero') +
          ') — nada a fazer.',
      )
      return
    }

    // ---------------------------------------------------------------
    // 2. Localizar a fatura de rateio tipo PRODUTO (a REC errada)
    // ---------------------------------------------------------------
    const produtoExistentes = app.findRecordsByFilter(
      'invoices',
      'contrato_id = "' +
        contratoId +
        '" && tipo = "produto" && observacoes ~ "Rateio referente ao período de 01/11/2026 a 20/11/2026"',
      '-created',
      10,
      0,
    )
    if (!produtoExistentes || produtoExistentes.length === 0) {
      console.log(
        '[nfse-rateio CON-023] Nenhuma fatura de rateio tipo produto encontrada — nada a converter.',
      )
      return
    }

    const antiga = produtoExistentes[0]
    const valorRateio = Math.round((antiga.getFloat('valor') || 0) * 100) / 100
    if (valorRateio <= 0) {
      throw new Error(
        '[nfse-rateio CON-023] Fatura antiga sem valor válido (' +
          valorRateio +
          ') — conversão abortada.',
      )
    }

    // ---------------------------------------------------------------
    // 3. Converter a PRÓPRIA fatura em NFS-e de serviço (recicla o número)
    // ---------------------------------------------------------------
    antiga.set('tipo', 'servico')
    antiga.set('valor_servicos', valorRateio)
    antiga.set('valor_produtos', 0)

    let hist = []
    try {
      const rawHist = antiga.getString('historico_status') || '[]'
      const parsed = JSON.parse(rawHist)
      if (Array.isArray(parsed)) hist = parsed
    } catch (_) {
      hist = []
    }
    hist.push({
      data: new Date().toISOString(),
      status_anterior: 'Rascunho',
      novo_status: 'Rascunho',
      motivo:
        'Correção estrutural (regra Combinados Fiscal — rateio de encerramento): fatura convertida de NF-e (produto) para NFS-e (serviço) — item de serviço não transmite como NF-e sem NCM/CFOP (erro Focus "Schema XML").',
    })
    antiga.set('historico_status', hist)
    app.save(antiga)

    // Itens: converte os itens existentes para o perfil fiscal de serviço
    // (LC 116 3.05, código municipal 07498, CNAE 7739-0/99; limpa NCM/CFOP).
    const itensAntigos = app.findRecordsByFilter(
      'invoice_items',
      'fatura = "' + antiga.id + '"',
      'id',
      50,
      0,
    )
    if (!itensAntigos || itensAntigos.length === 0) {
      throw new Error('[nfse-rateio CON-023] Fatura antiga sem itens — conversão abortada.')
    }
    for (let i = 0; i < itensAntigos.length; i++) {
      const it = itensAntigos[i]
      it.set('lc116', '3.05')
      it.set('codigo_municipal', '07498')
      it.set('cnae', '7739-0/99')
      it.set('ncm', '')
      it.set('cfop', '')
      app.save(it)
    }

    // ---------------------------------------------------------------
    // 4. PROVA INLINE NO APPLY (banco real — falha aborta a migration)
    // ---------------------------------------------------------------
    const reLida = app.findRecordById('invoices', antiga.id)
    if (reLida.getString('tipo') !== 'servico') {
      throw new Error('[nfse-rateio CON-023] PROVA FALHOU: tipo reído não é "servico".')
    }
    const valorRelido = Math.round((reLida.getFloat('valor') || 0) * 100) / 100
    const vServRelido = Math.round((reLida.getFloat('valor_servicos') || 0) * 100) / 100
    const vProdRelido = Math.round((reLida.getFloat('valor_produtos') || 0) * 100) / 100
    if (Math.abs(valorRelido - VALOR_ESPERADO) > 0.01) {
      throw new Error(
        '[nfse-rateio CON-023] PROVA FALHOU: valor ' +
          valorRelido +
          ' ≠ 870,00 (tolerância de centavos).',
      )
    }
    if (Math.abs(vServRelido - VALOR_ESPERADO) > 0.01 || vProdRelido !== 0) {
      throw new Error(
        '[nfse-rateio CON-023] PROVA FALHOU: valor_servicos=' +
          vServRelido +
          ' valor_produtos=' +
          vProdRelido +
          ' — capa de serviço incompleta.',
      )
    }
    if (reLida.getString('contrato_id') !== contratoId) {
      throw new Error('[nfse-rateio CON-023] PROVA FALHOU: vínculo contrato_id divergente.')
    }

    const itensRelidos = app.findRecordsByFilter(
      'invoice_items',
      'fatura = "' + antiga.id + '"',
      'id',
      50,
      0,
    )
    let somaItens = 0
    for (let i = 0; i < itensRelidos.length; i++) {
      const it = itensRelidos[i]
      const lc = String(it.getString('lc116') || '').trim()
      const cm = String(it.getString('codigo_municipal') || '').trim()
      const cn = String(it.getString('cnae') || '').trim()
      const ncm = String(it.getString('ncm') || '').trim()
      const cfop = String(it.getString('cfop') || '').trim()
      if (lc !== '3.05') {
        throw new Error('[nfse-rateio CON-023] PROVA FALHOU: item sem LC 116 3.05 ("' + lc + '").')
      }
      if (cm !== '07498') {
        throw new Error(
          '[nfse-rateio CON-023] PROVA FALHOU: item sem código municipal 07498 ("' + cm + '").',
        )
      }
      if (cn !== '7739-0/99') {
        throw new Error(
          '[nfse-rateio CON-023] PROVA FALHOU: item sem CNAE 7739-0/99 ("' + cn + '").',
        )
      }
      if (ncm !== '' || cfop !== '') {
        throw new Error(
          '[nfse-rateio CON-023] PROVA FALHOU: item de serviço com NCM/CFOP residuais.',
        )
      }
      somaItens += it.getFloat('subtotal') || 0
    }
    somaItens = Math.round(somaItens * 100) / 100
    if (Math.abs(somaItens - VALOR_ESPERADO) > 0.01) {
      throw new Error(
        '[nfse-rateio CON-023] PROVA FALHOU: soma dos itens ' +
          somaItens +
          ' ≠ 870,00 (tolerância de centavos).',
      )
    }

    // NÃO existe segunda fatura emitível para o mesmo rateio:
    // exatamente 1 fatura de rateio (qualquer tipo) não cancelada.
    const todasRateio = app.findRecordsByFilter(
      'invoices',
      'contrato_id = "' +
        contratoId +
        '" && observacoes ~ "Rateio referente ao período de 01/11/2026 a 20/11/2026" && status != "Cancelada"',
      '-created',
      10,
      0,
    )
    if (!todasRateio || todasRateio.length !== 1) {
      throw new Error(
        '[nfse-rateio CON-023] PROVA FALHOU: ' +
          (todasRateio ? todasRateio.length : 0) +
          ' fatura(s) de rateio não cancelada(s) — esperado exatamente 1.',
      )
    }
    if (todasRateio[0].id !== antiga.id || todasRateio[0].getString('tipo') !== 'servico') {
      throw new Error(
        '[nfse-rateio CON-023] PROVA FALHOU: fatura emitível de rateio não é a convertida.',
      )
    }

    console.log(
      '[nfse-rateio CON-023] PROVA OK: fatura ' +
        reLida.getString('numero') +
        ' (id=' +
        antiga.id +
        ') tipo=servico, valor=' +
        valorRelido.toFixed(2) +
        ', itens com LC 3.05 / cod.mun. 07498 / CNAE 7739-0/99, soma=' +
        somaItens.toFixed(2) +
        ', única emitível do rateio. Fatura REAL — permanece para emissão no módulo Fiscal.',
    )

    // ---------------------------------------------------------------
    // 5. Regra Combinados (Fiscal): estende a descrição da regra 46
    //    existente (slug rateio-proporcional-encerramento-contrato) com a
    //    decisão desta rodada — SEM criar duplicata.
    // ---------------------------------------------------------------
    let regra = null
    try {
      regra = app.findFirstRecordByData(
        'combined_rules',
        'slug',
        'rateio-proporcional-encerramento-contrato',
      )
    } catch (_) {
      regra = null
    }
    if (!regra) {
      try {
        regra = app.findFirstRecordByData(
          'combined_rules',
          'titulo',
          'Fatura de rateio proporcional no encerramento de contrato é permanente (já funcionava e foi perdida)',
        )
      } catch (_) {
        regra = null
      }
    }
    const DECISAO_NOVA =
      'DÉCIMA-SEGUNDA RODADA (v0.0.768): fatura de rateio de encerramento com item de SERVIÇO é NFS-e (LC 116, código municipal, CNAE preenchidos), NUNCA NF-e de produto sem NCM/CFOP — a rotina escolhe o tipo pela natureza fiscal do item (locação de bens móveis → NF-e com CFOP na origem; serviço → NFS-e) e a TRAVA DE SEGURANÇA recusa criar fatura de produto sem NCM/CFOP, reportando o motivo no histórico/notificação (nunca nasce fatura que não transmite).'
    if (regra) {
      const descAtual = regra.getString('descricao') || ''
      if (descAtual.indexOf('DÉCIMA-SEGUNDA RODADA (v0.0.768)') === -1) {
        regra.set('descricao', descAtual + (descAtual ? '\n\n' : '') + DECISAO_NOVA)
        regra.set('data_ultima_atualizacao', new Date().toISOString().slice(0, 10))
        app.save(regra)
        console.log('[nfse-rateio CON-023] Regra Combinados estendida: ' + regra.id)
      } else {
        console.log('[nfse-rateio CON-023] Regra Combinados já contém a decisão v0.0.768.')
      }
    } else {
      throw new Error(
        '[nfse-rateio CON-023] Regra Combinados "rateio-proporcional-encerramento-contrato" não encontrada — abortado para nunca duplicar.',
      )
    }
  },
  (app) => {
    // Revert: volta a fatura convertida para capa de produto (best effort).
    let contract = null
    try {
      contract = app.findFirstRecordByData('contracts', 'numero', 'CON-023')
    } catch (_) {
      return
    }
    if (!contract) return
    let faturas = []
    try {
      faturas = app.findRecordsByFilter(
        'invoices',
        'contrato_id = "' +
          contract.id +
          '" && tipo = "servico" && observacoes ~ "Rateio referente ao período de 01/11/2026 a 20/11/2026"',
        '-created',
        10,
        0,
      )
    } catch (_) {
      return
    }
    for (let i = 0; i < faturas.length; i++) {
      const f = faturas[i]
      f.set('tipo', 'produto')
      f.set('valor_produtos', f.getFloat('valor') || 0)
      f.set('valor_servicos', 0)
      app.save(f)
    }
  },
)
