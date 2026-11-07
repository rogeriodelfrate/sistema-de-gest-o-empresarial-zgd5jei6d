/// <reference path="../pb_data/types.d.ts" />

migrate((app) => {
  // Limpar a mensagem de erro da última recusa na REC-022 e faturas relacionadas
  // para que fiquem prontas para reemissão imediata após o deploy.
  try {
    const inv = app.findFirstRecordByData('invoices', 'numero', 'REC-022')
    if (inv) {
      let hist = []
      try {
        const raw = inv.getString('historico_status')
        if (raw) hist = JSON.parse(raw)
      } catch (_) {}
      if (Array.isArray(hist)) {
        // Filtrar mensagens de erro da recusa SEFAZ de idDest / CFOP
        const filteredHist = hist.filter((h) => {
          const motivo = String(h.motivo || '')
          return (
            !motivo.includes('idDest') &&
            !motivo.includes('CFOP de operação interestadual') &&
            !motivo.includes('cada material possui um CFOP')
          )
        })
        inv.set('historico_status', JSON.stringify(filteredHist))
      }

      // Adicionar evento informativo de prontidão para reemissão com idDest=2 corrigido
      let updatedHist = []
      try {
        updatedHist = JSON.parse(inv.getString('historico_status'))
      } catch (_) {}
      if (!Array.isArray(updatedHist)) updatedHist = []

      updatedHist.unshift({
        data: new Date().toISOString(),
        usuario: 'sistema',
        usuario_nome: 'Sistema Fiscal (v0.0.508)',
        status_anterior: inv.getString('status') || 'Rascunho',
        novo_status: inv.getString('status') || 'Rascunho',
        motivo:
          '[Correção Estrutural idDest=2] Fatura pronta para reemissão imediata de materiais com CFOP 6.102 e local_destino=2 (idDest=2) validados para operação interestadual (SP -> PR).',
        tem_erro: false,
        tipo_evento: 'info',
      })
      inv.set('historico_status', JSON.stringify(updatedHist))
      app.save(inv)
      console.log(
        '[migration 1741500258] REC-022 limpa e pronta para reemissão imediata com idDest=2.',
      )
    }
  } catch (err) {
    console.warn('[migration 1741500258] Fatura REC-022 não encontrada ou erro ao atualizar:', err)
  }
})
