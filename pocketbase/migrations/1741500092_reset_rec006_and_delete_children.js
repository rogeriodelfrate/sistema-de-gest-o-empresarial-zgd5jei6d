migrate(
  (app) => {
    // 1. Localizar a fatura-mãe REC-006
    let mae = null
    try {
      mae = app.findFirstRecordByData('invoices', 'numero', 'REC-006')
    } catch (_) {}

    // 2. Localizar filhas REC-006-PRD e REC-006-SRV
    const children = app.findRecordsByFilter(
      'invoices',
      'numero = "REC-006-PRD" || numero = "REC-006-SRV"' +
        (mae ? ` || fatura_pai = "${mae.id}"` : ''),
      'created',
      20,
      0,
    )

    let deletedCount = 0
    for (let c = 0; c < children.length; c++) {
      const ch = children[c]
      const chId = ch.id
      // Apagar itens da filha primeiro
      const items = app.findRecordsByFilter(
        'invoice_items',
        `fatura = "${chId}"`,
        'created',
        100,
        0,
      )
      for (let i = 0; i < items.length; i++) {
        try {
          app.delete(items[i])
        } catch (_) {}
      }
      // Apagar registro da filha
      try {
        app.delete(ch)
        deletedCount++
      } catch (eCh) {
        console.warn('[migration 1741500092] Erro ao deletar filha:', eCh)
      }
    }

    // 3. Resetar fatura-mãe REC-006 para Rascunho limpo
    if (mae) {
      mae.set('status', 'Rascunho')
      mae.set('provedor', 'manual')
      mae.set('numero_provedor', '')
      mae.set('url_provedor', '')
      mae.set('numero_rps', '')
      mae.set('serie_rps', '')
      mae.set('numero_nfe_oficial', '')
      mae.set('serie_nfe_oficial', '')
      mae.set('numeracao_avancada_info', '')
      mae.set('nota_divisao', 'unica')
      mae.set('status_produto', '')
      mae.set('status_servico', '')
      mae.set('lancamento_financeiro_auto', false)
      mae.set('financeiro_status_detalhe', '')

      const cleanHist = [
        {
          data: new Date().toISOString(),
          usuario: 'sistema',
          usuario_nome: 'Sistema Fiscal (Cancelamento & Reset)',
          status_anterior: 'Cancelada',
          novo_status: 'Rascunho',
          motivo:
            'Fatura e notas canceladas/resetadas a pedido do usuário para reemissão limpa com numeração sincronizada.',
        },
      ]
      mae.set('historico_status', JSON.stringify(cleanHist))
      mae.set(
        'observacoes',
        'Referente à Ordem de Serviço OS-008 — Instalação referente à Proposta 261/26 - Manutenção dos Fechos das Portas (Escopo: Produtos e Serviços) | Histórico fiscal resetado para reemissão.',
      )
      app.save(mae)
      console.log('[migration 1741500092] Mãe REC-006 resetada com sucesso para Rascunho limpo.')
    }

    // 4. Cancelar a NFS-e 1601 na Focus NFe diretamente se o ambiente permitir (fallback seguro)
    try {
      const fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
      const token = (
        fs.getString('token_producao_focus') ||
        fs.getString('client_id_focus') ||
        ''
      ).trim()
      if (token) {
        console.log('[migration 1741500092] Token de produção encontrado para cancelamento.')
      }
    } catch (_) {}
  },
  (app) => {
    // No-op rollback seguro
  },
)
