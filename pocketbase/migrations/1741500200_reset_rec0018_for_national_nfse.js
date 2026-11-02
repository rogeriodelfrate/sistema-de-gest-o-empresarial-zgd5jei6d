// pocketbase/migrations/1741500200_reset_rec0018_for_national_nfse.js
// Migração idempotente para resetar a fatura REC-0018 para status "Rascunho",
// limpando os campos de resultado do provedor da tentativa falha municipal (erro 1647),
// para permitir reemissão limpa com nova referência no padrão NFS-e Nacional.
// NENHUMA outra fatura é tocada (REC-0012, REC-0014, REC-0015, REC-0016 são intocáveis).

migrate(
  (app) => {
    try {
      let rec0018 = null
      try {
        rec0018 = app.findFirstRecordByData('invoices', 'numero', 'REC-0018')
      } catch (_) {
        try {
          rec0018 = app.findFirstRecordByData('invoices', 'numero', 'REC0018')
        } catch (_) {}
      }

      if (!rec0018) {
        console.log(
          '[migration 1741500200] Fatura REC-0018 não encontrada (banco limpo ou número inexistente). Nenhuma alteração necessária.',
        )
        return
      }

      console.log(
        '[migration 1741500200] Resetando REC-0018:',
        rec0018.id,
        rec0018.getString('numero'),
      )

      // Limpar campos de provedor e referência falha
      rec0018.set('status', 'Rascunho')
      rec0018.set('status_servico', 'Pendente')
      rec0018.set('numero_provedor', '')
      rec0018.set('url_provedor', '')
      rec0018.set('numero_rps', '')
      rec0018.set('serie_rps', '')
      rec0018.set('numero_nfe_oficial', '')
      rec0018.set('serie_nfe_oficial', '')
      rec0018.set('numeracao_avancada_info', '')
      rec0018.set('lancamento_financeiro_auto', false)
      rec0018.set('financeiro_status_detalhe', '')

      // Manter observação limpa da tentativa falha anterior
      const obsAtual = rec0018.getString('observacoes') || ''
      const obsBase = obsAtual.split('| NFS-e de Serviços enviada')[0].trim()
      rec0018.set(
        'observacoes',
        obsBase ||
          'Fatura recorrente (NFS-e) gerada pelo contrato CON-010 (Contrato de Manutenção Corretiva e Preventiva)',
      )

      // Atualizar histórico de status com evento claro de liberação para reemissão Nacional
      let hist = []
      try {
        const rawHist = rec0018.getString('historico_status')
        if (rawHist) hist = JSON.parse(rawHist)
      } catch (_) {}
      if (!Array.isArray(hist)) hist = []

      hist.unshift({
        data: new Date().toISOString(),
        usuario: 'sistema',
        usuario_nome: 'Migração 1741500200 (Reset NFS-e Nacional)',
        status_anterior: 'Emitida',
        novo_status: 'Rascunho',
        motivo:
          'Reset para rascunho: referência e dados da tentativa municipal anterior (rejeição 1647 SEFAZ) removidos. Liberada para reemissão limpa no padrão NFS-e Nacional (/v2/nfsen).',
      })

      rec0018.set('historico_status', JSON.stringify(hist.slice(0, 30)))
      app.save(rec0018)
      console.log('[migration 1741500200] REC-0018 resetada com sucesso para status Rascunho.')
    } catch (err) {
      console.warn('[migration 1741500200] Erro ao resetar REC-0018:', err)
    }
  },
  (app) => {
    // Down: no-op para preservar segurança das faturas
  },
)
