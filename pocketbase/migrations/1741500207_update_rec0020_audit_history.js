migrate(
  (app) => {
    // 1741500207: Registrar diagnóstico SEFAZ/Focus no histórico e observações da REC-0020
    const rec020 = app.findFirstRecordByData('invoices', 'numero', 'REC-0020')
    if (!rec020) return

    let hist = []
    try {
      const rawHist = rec020.getString('historico_status')
      if (rawHist) hist = JSON.parse(rawHist)
    } catch (_) {}
    if (!Array.isArray(hist)) hist = []

    const explicacao =
      'Consulta Focus Produção: A NF-e nº 24693 (ref REC0020_PRD_mvzgwyi7) NÃO chegou a ser autorizada pela SEFAZ (Rejeição SEFAZ 778: Informado NCM inexistente [nItem:1]). Por não estar autorizada, não existe evento de cancelamento cabível na SEFAZ (Focus HTTP 422: "Não é possível cancelar uma nota que não está autorizada"). A nota errônea de materiais foi descartada e a REC-0020 foi devidamente convertida em NFS-e de Serviços de Locação de R$ 1.000,00 (LC 116 3.05).'

    hist.unshift({
      data: new Date().toISOString(),
      usuario: 'sistema',
      usuario_nome: 'Diagnóstico Focus/SEFAZ',
      status_anterior: 'Rascunho',
      novo_status: 'Rascunho',
      motivo: explicacao,
    })

    rec020.set('historico_status', JSON.stringify(hist.slice(0, 30)))
    rec020.set(
      'observacoes',
      'Fatura recorrente (NFS-e de Locação de Equipamentos) gerada pelo contrato CON-007 (Edifício Residencial Toulousse) - Vencimento 07/11/2026. [NF-e anterior 24693 rejeitada na SEFAZ c/ erro 778 e cancelada no ERP; REC-0020 reconstruída para NFS-e de locação R$ 1.000,00]',
    )
    rec020.set('financeiro_status_detalhe', '')
    app.save(rec020)
  },
  () => {},
)
