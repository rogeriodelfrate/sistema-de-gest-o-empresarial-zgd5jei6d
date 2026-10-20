/// <reference path="../pb_data/types.d.ts" />

/**
 * Migration 1741500090: Reconciliação Idempotente de Faturas Bipartidas (REC-006).
 *
 * Contexto:
 * 1. A fatura-mãe REC-006 (da OS 008, cliente Condomínio Ed Mirante do Tatuapé) é bipartida:
 *    - Produtos R$ 1.146,60 (Trava Solenoide, NCM 8301.40.00, CFOP 5.102)
 *    - Serviços R$ 450,00 (Visita Técnica, LC 14.01, Cód. Municipal 07498)
 * 2. A NFS-e de serviços AUTORIZOU de verdade: nota nº 1601 da Prefeitura de SP (RPS nº 1, Série 1),
 *    com URL oficial gravada na fatura-mãe.
 *    REGRAS INEGOCIÁVEIS: NUNCA reemitir; NUNCA renumerar; faturamento a partir de OS é SOMENTE LEITURA —
 *    NUNCA alterar lançamentos, itens ou total da OS 008; manter fuso local correto.
 * 3. A filha REC-006-SRV estava em rascunho manual duplicando informação sem receber o resultado da nota autorizada.
 *    A migração atualiza REC-006-SRV com o resultado real da nota autorizada nº 1601 (status Emitida,
 *    número oficial 1601, RPS nº 1, Série 1, provedor focus_nfe, URL da prefeitura, valor R$ 450,00).
 * 4. A filha REC-006-PRD foi deletada pelo usuário. A migração recria REC-006-PRD vinculada à mãe REC-006
 *    com status Rascunho / Pendente de emissão, valor R$ 1.146,60, carteira e dados herdados da mãe,
 *    e copia o item da Trava Solenoide para invoice_items com NCM 8301.40.00 e CFOP 5.102.
 * 5. Na fatura-mãe REC-006, ajusta as referências para não duplicar de forma confusa.
 * 6. Idempotente: se já estiver em conformidade, é no-op.
 */
migrate((app) => {
  try {
    const invoicesCol = app.findCollectionByNameOrId('invoices')
    const invItemsCol = app.findCollectionByNameOrId('invoice_items')

    // 1. Localizar a fatura-mãe REC-006
    let maeRec006 = null
    try {
      maeRec006 = app.findFirstRecordByData('invoices', 'numero', 'REC-006')
    } catch (_) {
      try {
        maeRec006 = app.findFirstRecordByData('invoices', 'id', '01lrpkmjh35bcku')
      } catch (_) {}
    }

    if (!maeRec006) {
      console.log('[migration 1741500090] Fatura REC-006 não encontrada, nada a reconciliar.')
      return
    }

    const maeId = maeRec006.id
    const clienteId = maeRec006.getString('cliente')
    const dataEmissao = maeRec006.getString('data_emissao')
    const dataVenc = maeRec006.getString('data_vencimento')
    const carteiraId =
      maeRec006.getString('carteira') || maeRec006.getString('carteira_produto') || ''
    const linkOs = maeRec006.getString('link_os')
    const enderecoExec = maeRec006.getString('endereco_execucao')

    // URL oficial da NFS-e nº 1601 da Prefeitura de SP
    const urlOficialNfse1601 =
      'https://nfe.prefeitura.sp.gov.br/contribuinte/notaprint.aspx?inscricao=63448009&nf=1601&verificacao=C9ZIIIWI'
    const refFocusSrv = 'REC006_SRV_mvgkyhfv'

    // =========================================================================
    // PARTE A: Atualizar a filha REC-006-SRV com a nota autorizada nº 1601
    // =========================================================================
    let srvChild = null
    try {
      const srvList = app.findRecordsByFilter(
        'invoices',
        `fatura_pai = "${maeId}" && (numero = "REC-006-SRV" || nota_divisao = "desdobrada_servico")`,
        'created',
        1,
        0,
      )
      if (srvList.length > 0) {
        srvChild = srvList[0]
      }
    } catch (_) {}

    if (!srvChild) {
      // Se não existir, criar a filha de serviço
      srvChild = new Record(invoicesCol)
      srvChild.set('fatura_pai', maeId)
      srvChild.set('numero', 'REC-006-SRV')
      srvChild.set('cliente', clienteId)
      srvChild.set('data_emissao', dataEmissao)
      srvChild.set('data_vencimento', dataVenc)
      srvChild.set('carteira', carteiraId)
      srvChild.set('link_os', linkOs)
      srvChild.set('endereco_execucao', enderecoExec)
      srvChild.set('margem', 100)
    }

    srvChild.set('nota_divisao', 'desdobrada_servico')
    srvChild.set('tipo', 'servico')
    srvChild.set('valor', 450.0)
    srvChild.set('valor_produtos', 0.0)
    srvChild.set('valor_servicos', 450.0)
    srvChild.set('provedor', 'focus_nfe')
    srvChild.set('numero_provedor', refFocusSrv)
    srvChild.set('numero_nfe_oficial', '1601')
    srvChild.set('serie_nfe_oficial', '1')
    srvChild.set('numero_rps', '1')
    srvChild.set('serie_rps', '1')
    srvChild.set('url_provedor', urlOficialNfse1601)
    srvChild.set('status', 'Emitida')
    srvChild.set('lancamento_financeiro_auto', true)
    srvChild.set(
      'financeiro_status_detalhe',
      'Receita NFS-e nº 1601 (Prefeitura de SP) vinculada automaticamente ao Financeiro no valor de R$ 450.00',
    )
    srvChild.set(
      'observacoes',
      'NFS-e de Serviços Autorizada nº 1601 (Prefeitura de SP, RPS 1 Série 1) — Desdobramento oficial de serviços da fatura mãe REC-006',
    )

    let srvHist = []
    try {
      const rawHist = srvChild.getString('historico_status')
      if (rawHist) srvHist = JSON.parse(rawHist)
    } catch (_) {}
    if (!Array.isArray(srvHist)) srvHist = []
    if (!srvHist.some((h) => h?.motivo && h.motivo.includes('Reconciliação estrutural'))) {
      srvHist.unshift({
        data: new Date().toISOString(),
        usuario: 'sistema',
        usuario_nome: 'Sistema de Reconciliação Fiscal',
        status_anterior: srvChild.getString('status') || 'Rascunho',
        novo_status: 'Emitida',
        motivo:
          'Reconciliação estrutural: vinculação da NFS-e nº 1601 autorizada na Prefeitura de SP (RPS 1 Série 1) à filha desdobrada de serviços.',
      })
    }
    srvChild.set('historico_status', JSON.stringify(srvHist.slice(0, 30)))
    app.save(srvChild)

    // Garantir item de serviço na filha SRV
    const srvItems = app.findRecordsByFilter(
      'invoice_items',
      `fatura = "${srvChild.id}"`,
      'created',
      10,
      0,
    )
    if (srvItems.length === 0) {
      const newSrvItem = new Record(invItemsCol)
      newSrvItem.set('fatura', srvChild.id)
      newSrvItem.set('nome_item', 'Visita Técnica')
      newSrvItem.set('quantidade', 1)
      newSrvItem.set('preco_unitario', 450.0)
      newSrvItem.set('subtotal', 450.0)
      newSrvItem.set('custo_unitario', 0.0)
      newSrvItem.set('codigo_emissao', '14.01')
      newSrvItem.set('codigo_municipal', '07498')
      newSrvItem.set('lc116', '14.01')
      newSrvItem.set('cnae', '43.21-5-00')
      app.save(newSrvItem)
    }

    // =========================================================================
    // PARTE B: Recriar / Assegurar a filha REC-006-PRD (Materiais)
    // =========================================================================
    let prdChild = null
    try {
      const prdList = app.findRecordsByFilter(
        'invoices',
        `fatura_pai = "${maeId}" && (numero = "REC-006-PRD" || nota_divisao = "desdobrada_produto")`,
        'created',
        1,
        0,
      )
      if (prdList.length > 0) {
        prdChild = prdList[0]
      }
    } catch (_) {}

    if (!prdChild) {
      prdChild = new Record(invoicesCol)
      prdChild.set('fatura_pai', maeId)
      prdChild.set('numero', 'REC-006-PRD')
      prdChild.set('cliente', clienteId)
      prdChild.set('data_emissao', dataEmissao)
      prdChild.set('data_vencimento', dataVenc)
      prdChild.set('carteira', carteiraId)
      prdChild.set('link_os', linkOs)
      prdChild.set('endereco_execucao', enderecoExec)
      prdChild.set('margem', 32.48)
      prdChild.set('custo_total', 774.16)
      prdChild.set('nota_divisao', 'desdobrada_produto')
      prdChild.set('tipo', 'produto')
      prdChild.set('valor', 1146.6)
      prdChild.set('valor_produtos', 1146.6)
      prdChild.set('valor_servicos', 0.0)
      prdChild.set('provedor', 'focus_nfe')
      prdChild.set('numero_provedor', '')
      prdChild.set('status', 'Rascunho')
      prdChild.set(
        'observacoes',
        'NF-e Materiais (Pendente de Emissão) — Desdobramento oficial da fatura mãe REC-006 (2x Trava Solenoide, NCM 8301.40.00, CFOP 5.102)',
      )
      const prdHist = [
        {
          data: new Date().toISOString(),
          usuario: 'sistema',
          usuario_nome: 'Sistema de Reconciliação Fiscal',
          status_anterior: 'Novo',
          novo_status: 'Rascunho',
          motivo:
            'Recriação da fatura filha de materiais REC-006-PRD para emissão independente de NF-e via Focus NFe.',
        },
      ]
      prdChild.set('historico_status', JSON.stringify(prdHist))
      app.save(prdChild)
    } else {
      // Se já existia, garantir campos e valores
      prdChild.set('nota_divisao', 'desdobrada_produto')
      prdChild.set('tipo', 'produto')
      prdChild.set('valor', 1146.6)
      prdChild.set('valor_produtos', 1146.6)
      prdChild.set('valor_servicos', 0.0)
      if (prdChild.getString('status') === 'Cancelada' && !prdChild.getString('numero_provedor')) {
        prdChild.set('status', 'Rascunho')
      }
      app.save(prdChild)
    }

    // Garantir item da Trava Solenoide na filha PRD
    const prdItems = app.findRecordsByFilter(
      'invoice_items',
      `fatura = "${prdChild.id}"`,
      'created',
      10,
      0,
    )
    if (prdItems.length === 0) {
      // Copiar item de produto da mãe ou criar
      let travaItemId = ''
      try {
        const prodItemMae = app.findRecordsByFilter(
          'invoice_items',
          `fatura = "${maeId}" && (ncm ~ "8301" || nome_item ~ "SOLENOIDE")`,
          'created',
          1,
          0,
        )
        if (prodItemMae.length > 0) {
          const itM = prodItemMae[0]
          const newPrdItem = new Record(invItemsCol)
          newPrdItem.set('fatura', prdChild.id)
          newPrdItem.set('produto', itM.getString('produto'))
          newPrdItem.set('nome_item', itM.getString('nome_item'))
          newPrdItem.set('quantidade', itM.getFloat('quantidade') || 2)
          newPrdItem.set('preco_unitario', itM.getFloat('preco_unitario') || 573.3)
          newPrdItem.set('subtotal', itM.getFloat('subtotal') || 1146.6)
          newPrdItem.set('custo_unitario', itM.getFloat('custo_unitario') || 387.08)
          newPrdItem.set('ncm', '8301.40.00')
          newPrdItem.set('cfop', '5.102')
          app.save(newPrdItem)
        }
      } catch (errCopy) {
        console.warn('[migration 1741500090] Erro ao copiar item da mãe para filha PRD:', errCopy)
      }
    }

    // =========================================================================
    // PARTE C: Ajustar fatura-mãe REC-006
    // Preservar integridade: não tocar na OS 008, não renumerar, manter histórico
    // =========================================================================
    maeRec006.set('nota_divisao', 'mae')
    maeRec006.set('valor_produtos', 1146.6)
    maeRec006.set('valor_servicos', 450.0)
    maeRec006.set('valor', 1596.6)
    // Manter referência da NFS-e autorizada
    maeRec006.set('numero_rps', '1')
    maeRec006.set('serie_rps', '1')
    // Garantir status_servico = 'Pendente' (a receber) e status_produto = 'Pendente'
    if (!maeRec006.getString('status_servico')) {
      maeRec006.set('status_servico', 'Pendente')
    }
    if (!maeRec006.getString('status_produto')) {
      maeRec006.set('status_produto', 'Pendente')
    }
    app.save(maeRec006)

    console.log(
      '[migration 1741500090] Reconciliação concluída com sucesso: REC-006 (Mãe), REC-006-PRD (Filha Materiais R$ 1.146,60), REC-006-SRV (Filha Serviços Autorizada nº 1601 R$ 450,00).',
    )
  } catch (err) {
    console.warn(
      '[migration 1741500090] Erro não bloqueante na reconciliação de faturas bipartidas:',
      err,
    )
  }
})
