/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    // 1. Corrigir REC-0021 (id: ole77tod3okcaiu):
    // Status para "Aguardando emissão", sem numero_nfe_oficial,
    // Limpar a pendência antiga desatualizada ("Empresa não habilitada...") do campo observacoes,
    // Gravando nota atual com o erro real (E0313 e correção do enquadramento ME/EPP optante do Simples Nacional).
    try {
      const rec021 = app.findRecordById('invoices', 'ole77tod3okcaiu')
      if (rec021) {
        rec021.set('status', 'Aguardando emissão')
        rec021.set('numero_nfe_oficial', '')

        // Histórico preservado e atualizado com o registro coerente da rejeição E0313
        let historico = []
        try {
          const rawHist = rec021.getString('historico_status')
          if (rawHist) {
            historico = JSON.parse(rawHist)
          }
        } catch (_) {}
        if (!Array.isArray(historico)) {
          historico = []
        }

        const motivoRejeicaoReal =
          'Rejeição no Ambiente Nacional [Erro E0313]: Não é permitido informar o código de tributação municipal quando o emitente da DPS for MEI. ' +
          'Diagnóstico e correção aplicada: enquadramento corrigido para opSimpNac=3 (ME/EPP optante do Simples Nacional) com regApTribSN=1, e cTribMun omitido por padrão.'

        historico.unshift({
          data: new Date().toISOString(),
          usuario: 'sistema',
          usuario_nome: 'Diagnóstico Fiscal / Correção Nacional',
          status_anterior: rec021.getString('status') || 'Rascunho',
          novo_status: 'Aguardando emissão',
          motivo: motivoRejeicaoReal,
        })

        rec021.set('historico_status', JSON.stringify(historico.slice(0, 30)))

        // Atualizar observações com a nota explicativa real (sem a pendência falsa antiga)
        rec021.set(
          'observacoes',
          'Última tentativa de emissão rejeitada [E0313 - Ambiente Nacional]: enquadramento opSimpNac ajustado para 3 (ME/EPP optante do Simples Nacional) e cTribMun omitido. Pronto para nova emissão.',
        )

        app.save(rec021)
      }
    } catch (err21) {
      console.log('[migration 1741500213] Erro ao ajustar REC-0021: ' + String(err21))
    }

    // 2. Garantir REC-0022 (id: hvu8pqz4133en33) como Emitida caso esteja autorizada
    try {
      const rec022 = app.findRecordById('invoices', 'hvu8pqz4133en33')
      if (rec022) {
        // Se tiver número oficial ou provedor e não estiver Cancelada, garante Emitida
        const currentStatus = rec022.getString('status')
        const numProvedor =
          rec022.getString('numero_nfe_provedor') || rec022.getString('numero_nfe_oficial')
        if (numProvedor && currentStatus !== 'Cancelada') {
          rec022.set('status', 'Emitida')
          app.save(rec022)
        }
      }
    } catch (err22) {
      console.log('[migration 1741500213] Erro ao ajustar REC-0022: ' + String(err22))
    }
  },
  (app) => {
    // Reversão no-op idempotente
  },
)
