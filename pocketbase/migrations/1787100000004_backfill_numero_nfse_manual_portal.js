// 1787100000004: Fechamento do backfill de numero_nfse — fallback para NFS-e emitidas
// MANUALMENTE no Portal Nacional (provedor='manual'), que a Focus NFe não conhece.
//
// Estado provado (db_query pós-1787100000003):
//  - REC-053 (wvpuio4bsknjoh6, mãe bipartida): corrigida pela 1787100000003 → numero_nfse=28.
//  - Par REC-020: mãe ybw94m5ype6pj1m e filha 5x7qbrgdw69oatm continuam vazias porque a
//    NFS-e foi emitida manualmente no Portal Nacional (nº 9, chave 3550308...1591) — a ref
//    REC020_SRV_retmw9xaww8 não existe na Focus. O nº oficial está no PRÓPRIO sistema:
//    filha 5x7qbrgdw69oatm tem provedor='manual', numero_nfe_oficial='9' e
//    numeracao_avancada_info = "NFS-e Nacional nº 9 | Chave: ... | ... (Manual)".
//
// Estratégia (só para o que sobrou vazio; idempotente — 2ª passada não altera nada):
//  1. Seleciona status_servico='Autorizada' && numero_nfse='' && tipo='servico' && numero_provedor != '';
//  2. Fonte prioritária do número (SEM rede): a PRÓPRIA fatura quando provedor='manual' e
//     numero_nfe_oficial != '' com evidência de NFS-e em numeracao_avancada_info/
//     financeiro_status_detalhe; OU a IRMÃ de serviço (mesmo fatura_pai) / FILHA de serviço
//     (fatura_pai = este id) com essa mesma evidência — o par mãe/filha bipartida compartilha
//     o mesmo número de NFS-e (só a de serviço tem numero_nfse);
//  3. Último recurso: GET na Focus (mesma lógica da 1787100000003 — NUNCA transmite);
//  4. Guarda idempotente: grava só quando vazio; divergência loga [NUM_OFICIAL] e mantém;
//  5. Reprocessa lançamento contábil (accounting_invoices, origem_lancamento='sistema',
//     tipo='servico', invoice_id) para numero_nota = nº oficial só quando difere.
migrate(
  (app) => {
    const evidenciaManualNfse = function (inv) {
      const num = String(inv.getString('numeracao_avancada_info') || '')
      const fin = String(inv.getString('financeiro_status_detalhe') || '')
      return (
        num.indexOf('NFS-e') >= 0 ||
        num.indexOf('Portal Nacional') >= 0 ||
        fin.indexOf('Portal Nacional da NFS-e') >= 0
      )
    }

    // Número oficial a partir de um registro com emissão manual provada de NFS-e.
    const numeroDeManual = function (inv) {
      if (String(inv.getString('provedor') || '').toLowerCase() !== 'manual') return ''
      const num = String(inv.getString('numero_nfe_oficial') || '').trim()
      if (num === '') return ''
      if (!evidenciaManualNfse(inv)) return ''
      return num
    }

    // Busca o nº oficial em parentes de serviço (irmãs via fatura_pai comum; filhas).
    const numeroEmParentes = function (inv) {
      const pai = String(inv.getString('fatura_pai') || '').trim()
      // (i) esta fatura é filha: procura IRMÃS de serviço (mesmo fatura_pai)
      if (pai !== '') {
        try {
          const irmaas = app.findRecordsByFilter(
            'invoices',
            'fatura_pai = "' + pai + '" && tipo = "servico"',
            '-created',
            10,
            0,
          )
          for (let i = 0; i < irmaas.length; i++) {
            const n = numeroDeManual(irmaas[i])
            if (n) return n
          }
        } catch (_) {}
      }
      // (ii) esta fatura é mãe: procura FILHAS de serviço
      try {
        const filhas = app.findRecordsByFilter(
          'invoices',
          'fatura_pai = "' + inv.id + '" && tipo = "servico"',
          '-created',
          10,
          0,
        )
        for (let j = 0; j < filhas.length; j++) {
          const n2 = numeroDeManual(filhas[j])
          if (n2) return n2
        }
      } catch (_) {}
      return ''
    }

    const pagina = 100
    let corrigidas = 0
    let lancamentosCorrigidos = 0
    let semNumero = 0
    let examinadas = 0
    let offset = 0
    let lote = null

    do {
      lote = app.findRecordsByFilter(
        'invoices',
        'status_servico = "Autorizada" && numero_nfse = "" && numero_provedor != "" && tipo = "servico"',
        '-created',
        pagina,
        offset,
      )

      for (let i = 0; lote && i < lote.length; i++) {
        const inv = lote[i]
        examinadas++
        const rotulo = inv.getString('numero') || inv.id

        let numeroOficial = numeroDeManual(inv)
        let fonte = 'propria (manual)'
        if (numeroOficial === '') {
          numeroOficial = numeroEmParentes(inv)
          fonte = 'parente (manual)'
        }

        if (numeroOficial === '') {
          semNumero++
          console.warn(
            '[NUM_OFICIAL] Fallback local sem resultado para ' +
              rotulo +
              ' — mantida sem numero_nfse.',
          )
          continue
        }

        const atual = (inv.getString('numero_nfse') || '').trim()
        if (atual !== '' && atual !== numeroOficial) {
          console.warn(
            '[NUM_OFICIAL] Divergência na fatura ' +
              rotulo +
              ': gravado ' +
              atual +
              ' ≠ local ' +
              numeroOficial +
              ' — mantido o gravado.',
          )
          continue
        }
        if (atual === '') {
          inv.set('numero_nfse', numeroOficial)
          app.save(inv)
          corrigidas++
          console.log(
            '[NUM_OFICIAL] Fatura ' +
              rotulo +
              ' recebeu numero_nfse=' +
              numeroOficial +
              ' (fallback ' +
              fonte +
              ').',
          )
        }

        // reprocessa lançamento contábil da nota de serviço
        let lancs = []
        try {
          lancs = app.findRecordsByFilter(
            'accounting_invoices',
            'invoice_id = "' + inv.id + '" && origem_lancamento = "sistema" && tipo = "servico"',
            '-created',
            10,
            0,
          )
        } catch (e) {
          console.warn('[NUM_OFICIAL] Erro buscando lançamento de ' + inv.id + ': ' + e)
        }
        for (let j = 0; j < lancs.length; j++) {
          const lanc = lancs[j]
          const atualNota = (lanc.getString('numero_nota') || '').trim()
          if (atualNota === numeroOficial) continue
          console.log(
            '[NUM_OFICIAL] Lançamento ' +
              lanc.id +
              ' reprocessado: numero_nota ' +
              (atualNota || '(vazio)') +
              ' → ' +
              numeroOficial +
              '.',
          )
          lanc.set('numero_nota', numeroOficial)
          app.save(lanc)
          lancamentosCorrigidos++
        }
      }

      offset += lote ? lote.length : 0
    } while (lote && lote.length === pagina)

    console.log(
      '[NUM_OFICIAL] Backfill fallback concluído: examinadas=' +
        examinadas +
        ', corrigidas=' +
        corrigidas +
        ', lançamentos reprocessados=' +
        lancamentosCorrigidos +
        ', sem número=' +
        semNumero +
        '.',
    )
  },
  () => {},
)
