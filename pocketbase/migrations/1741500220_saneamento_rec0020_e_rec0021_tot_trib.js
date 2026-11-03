/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    // 1741500220: Saneamento de REC-0020 e REC-0021 para reemissão limpa com histórico de auditoria
    // e validação do payload estruturado com totTrib (Lei 12.741 / Simples Nacional)

    const erroSchemaMsg =
      "Focus NFe recusou a emissão: [Código SEFAZ erro_validacao_schema] — 55:0: ERROR: Element '{http://www.sped.fazenda.gov.br/nfse}trib': Missing child element(s). Expected is one of ( {http://www.sped.fazenda.gov.br/nfse}tribFed, {http://www.sped.fazenda.gov.br/nfse}totTrib )."

    // 1. Saneamento de REC-0021 (Marisa Leticia - Software CON-009)
    try {
      const rec021 = app.findFirstRecordByData('invoices', 'numero', 'REC-0021')
      if (rec021) {
        rec021.set('status', 'Rascunho')
        rec021.set('numero_provedor', '')
        rec021.set('url_provedor', '')
        rec021.set('numero_nfe_oficial', '')
        rec021.set('serie_nfe_oficial', '')
        rec021.set(
          'observacoes',
          'Fatura recorrente (NFS-e) gerada pelo contrato CON-009 (MARISA LETICIA) | Rascunho pronto para reemissão após correção do schema NFS-e Nacional (inclusão de totTrib/indTotTrib no bloco trib).',
        )

        let hist = []
        try {
          const rawHist = rec021.getString('historico_status')
          if (rawHist) hist = JSON.parse(rawHist)
        } catch (_) {}
        if (!Array.isArray(hist)) hist = []

        hist.unshift({
          data: new Date().toISOString(),
          status_anterior: 'Rascunho',
          novo_status: 'Rascunho',
          situacao_provedor: 'erro_validacao_schema',
          motivo: erroSchemaMsg,
          detalhe_correcao:
            'Payload atualizado com bloco trib -> totTrib (indTotTrib=0) e indicador_total_tributos=0 para atendimento pleno do schema nacional da DPS.',
        })

        rec021.set('historico_status', JSON.stringify(hist.slice(0, 20)))
        rec021.set(
          'financeiro_status_detalhe',
          'PRONTO_REEMISSAO_REC21: schema trib/totTrib corrigido',
        )
        app.save(rec021)
      }
    } catch (err21) {
      console.warn('[migration 1741500220] Erro ao sanear REC-0021:', err21)
    }

    // 2. Saneamento de REC-0020 (Toulousse - Locação CON-007)
    try {
      const rec020 = app.findFirstRecordByData('invoices', 'numero', 'REC-0020')
      if (rec020) {
        rec020.set('status', 'Rascunho')
        rec020.set('numero_provedor', '')
        rec020.set('url_provedor', '')
        rec020.set('numero_nfe_oficial', '')
        rec020.set('serie_nfe_oficial', '')
        rec020.set(
          'observacoes',
          'Fatura recorrente (NFS-e de Locação de Equipamentos) gerada pelo contrato CON-007 (Edifício Residencial Toulousse) | Rascunho pronto para reemissão após correção do schema NFS-e Nacional (inclusão de totTrib/indTotTrib no bloco trib).',
        )

        let hist20 = []
        try {
          const rawHist20 = rec020.getString('historico_status')
          if (rawHist20) hist20 = JSON.parse(rawHist20)
        } catch (_) {}
        if (!Array.isArray(hist20)) hist20 = []

        hist20.unshift({
          data: new Date().toISOString(),
          status_anterior: 'Rascunho',
          novo_status: 'Rascunho',
          situacao_provedor: 'erro_validacao_schema',
          motivo: erroSchemaMsg,
          detalhe_correcao:
            'Payload atualizado com bloco trib -> totTrib (indTotTrib=0) e indicador_total_tributos=0 para atendimento pleno do schema nacional da DPS.',
        })

        rec020.set('historico_status', JSON.stringify(hist20.slice(0, 20)))
        rec020.set(
          'financeiro_status_detalhe',
          'PRONTO_REEMISSAO_REC20: schema trib/totTrib corrigido',
        )
        app.save(rec020)
      }
    } catch (err20) {
      console.warn('[migration 1741500220] Erro ao sanear REC-0020:', err20)
    }
  },
  () => {},
)
