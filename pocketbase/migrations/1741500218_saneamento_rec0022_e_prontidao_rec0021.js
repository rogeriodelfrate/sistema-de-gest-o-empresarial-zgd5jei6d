/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    // 1741500218:
    // 1. Sanear REC-0022 (id: hvu8pqz4133en33): Fatura gerada duplicada pelo contrato CON-007 (Toulousse),
    //    enquanto REC-0020 é a fatura oficial pronta de locação de CON-007.
    //    Ambas tentaram emitir com erro E0313. REC-0022 é anulada com histórico de auditoria completo,
    //    status = "Cancelada", preservando o registro fiscal sem perda de dados.
    //
    // 2. Preparar REC-0021 (id: ole77tod3okcaiu):
    //    Deixar como "Rascunho", pronta para reemissão limpa.
    //    Remover restos de provedor (numero_provedor, url_provedor, numero_nfe_oficial, pendência falsa em observacoes),
    //    preservar histórico_status registrando a rejeição E0313 e a prontidão para nova emissão.

    try {
      const rec022 = app.findFirstRecordByData('invoices', 'numero', 'REC-0022')
      if (rec022) {
        rec022.set('status', 'Cancelada')
        rec022.set('numero_nfe_oficial', '')

        let hist22 = []
        try {
          const rawH22 = rec022.getString('historico_status')
          if (rawH22) hist22 = JSON.parse(rawH22)
        } catch (_) {}
        if (!Array.isArray(hist22)) hist22 = []

        hist22.unshift({
          data: new Date().toISOString(),
          usuario: 'sistema',
          usuario_nome: 'Saneamento Fiscal (Auditoria)',
          status_anterior: rec022.getString('status') || 'Emitida',
          novo_status: 'Cancelada',
          motivo:
            'Fatura duplicada em relação à REC-0020 (CON-007 Toulousse R$ 1.000,00). Tentativa de emissão no Focus (ref REC0022_SRV_mvznzhy5) rejeitada com erro E0313. Cancelada para evitar duplicidade de faturamento e mantido histórico fiscal seguro.',
        })

        rec022.set('historico_status', JSON.stringify(hist22.slice(0, 30)))
        rec022.set(
          'observacoes',
          'Fatura recorrente (NFS-e) do contrato CON-007 (Condomínio Toulousse) | CANCELADA POR DUPLICIDADE (Fatura oficial é a REC-0020). Rejeição Focus anterior: E0313.',
        )
        rec022.set(
          'financeiro_status_detalhe',
          'Fatura cancelada por duplicidade com REC-0020. Histórico fiscal preservado.',
        )
        app.save(rec022)
      }
    } catch (err22) {
      console.log('[migration 1741500218] Erro ao sanear REC-0022: ' + String(err22))
    }

    try {
      const rec021 = app.findFirstRecordByData('invoices', 'numero', 'REC-0021')
      if (rec021) {
        rec021.set('status', 'Rascunho')
        rec021.set('numero_provedor', '')
        rec021.set('url_provedor', '')
        rec021.set('numero_nfe_oficial', '')
        rec021.set('serie_nfe_oficial', '')
        rec021.set('status_servico', 'Pendente')

        let hist21 = []
        try {
          const rawH21 = rec021.getString('historico_status')
          if (rawH21) hist21 = JSON.parse(rawH21)
        } catch (_) {}
        if (!Array.isArray(hist21)) hist21 = []

        hist21.unshift({
          data: new Date().toISOString(),
          usuario: 'sistema',
          usuario_nome: 'Diagnóstico e Preparação de Reemissão',
          status_anterior: rec021.getString('status') || 'Emitida',
          novo_status: 'Rascunho',
          motivo:
            'Rejeição E0313 no Ambiente Nacional diagnosticada e corrigida: o campo cTribMun (código tributário municipal) só pode ser enviado quando explicitamente configurado como customizado, e opSimpNac ajustado para 3 (ME/EPP optante do Simples Nacional). Referências de provedor limpas para reemissão limpa com trava antiduplicidade.',
        })

        rec021.set('historico_status', JSON.stringify(hist21.slice(0, 30)))
        rec021.set(
          'observacoes',
          'Fatura recorrente (NFS-e) gerada pelo contrato CON-009 (MARISA LETICIA) | Rascunho pronto para reemissão após correção do schema NFS-e Nacional (erro E0313 corrigido).',
        )
        rec021.set('financeiro_status_detalhe', 'Pronta para reemissão fiscal.')
        app.save(rec021)
      }
    } catch (err21) {
      console.log('[migration 1741500218] Erro ao preparar REC-0021: ' + String(err21))
    }
  },
  () => {},
)
