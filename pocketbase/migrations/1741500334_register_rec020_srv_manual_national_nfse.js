// pocketbase/migrations/1741500334_register_rec020_srv_manual_national_nfse.js
// Registro da NFS-e de serviços da REC-020 (REC-020-SRV, id: 5x7qbrgdw69oatm)
// como EMISSÃO MANUAL no Portal Nacional da NFS-e (fora do sistema / sem Focus NFe).
// Dados oficiais reais extraídos do DANFSe do Portal Nacional:
// - Número da NFS-e: 9
// - Chave de acesso: 35503082234324237000140000000000000926111303061591
// - Data/hora de emissão: 09/11/2026 17:52:27
// - DPS: Número 8, Série 70000 (09/11/2026 17:52:27)
// - Competência: 01/11/2026
// - Situação: NFS-e Gerada
// - Município de prestação: Curitiba/PR
// - Valor: R$ 7.220,00

migrate(
  (app) => {
    let inv = null
    try {
      inv = app.findFirstRecordByData('invoices', 'id', '5x7qbrgdw69oatm')
    } catch (_) {
      try {
        inv = app.findFirstRecordByData('invoices', 'numero', 'REC-020-SRV')
      } catch (e) {
        console.log(
          '[1741500334] Registro da REC-020-SRV não encontrado na base; pulando sem falhar.',
        )
        return
      }
    }

    if (!inv) {
      console.log('[1741500334] inv nulo; migração concluída sem alterações.')
      return
    }

    // 1. Atualizar status e status_servico para os enums oficiais permitidos:
    // status: 'Emitida'
    // status_servico: 'Autorizada'
    inv.set('status', 'Emitida')
    inv.set('status_servico', 'Autorizada')

    // 2. Provedor e identificação oficial
    inv.set('provedor', 'manual')
    inv.set('numero_nfe_oficial', '9')
    inv.set('numero_rps', '8')
    inv.set('serie_rps', '70000')
    inv.set('data_emissao', '2026-11-09 17:52:27.000Z')

    // 3. Informações da numeração e resumo no detalhe financeiro
    const chaveAcesso = '35503082234324237000140000000000000926111303061591'
    inv.set(
      'numeracao_avancada_info',
      `NFS-e Nacional nº 9 | Chave: ${chaveAcesso} | DPS 8 Série 70000 | Emitida em 09/11/2026 17:52:27 no Portal Nacional (Manual)`,
    )
    inv.set(
      'financeiro_status_detalhe',
      `Emitida manualmente no Portal Nacional da NFS-e (nº 9, Chave: ${chaveAcesso})`,
    )

    // 4. Anexar evento auditável no historico_status
    let hist = []
    try {
      const rawHist = inv.getString('historico_status')
      if (rawHist) {
        hist = JSON.parse(rawHist)
      }
    } catch (_) {}

    hist.unshift({
      data: new Date().toISOString(),
      usuario: 'sistema',
      usuario_nome: 'Emissão Manual Portal Nacional',
      status_anterior: 'Erro',
      novo_status: 'Emitida',
      situacao_provedor: 'emitida_manual_portal_nacional',
      motivo:
        'Nota emitida manualmente no Portal Nacional da NFS-e (fora do sistema) — nº 9, chave 35503082234324237000140000000000000926111303061591, emitida em 09/11/2026 17:52:27. Sem reemissão pela Focus.',
      detalhes: {
        numero_nfse: 9,
        chave_acesso: chaveAcesso,
        dps_numero: 8,
        dps_serie: '70000',
        data_emissao: '2026-11-09 17:52:27',
        competencia: '01/11/2026',
        municipio_prestacao: 'Curitiba/PR',
        valor: 7220.0,
        situacao: 'NFS-e Gerada',
      },
    })

    inv.set('historico_status', JSON.stringify(hist.slice(0, 30)))

    // 5. Salvar registro
    app.save(inv)
    console.log(
      '[1741500334] REC-020-SRV atualizada com sucesso para Emitida / Autorizada com NFS-e nº 9.',
    )
  },
  (app) => {
    // Reversão no-op idempotente
  },
)
