// pocketbase/migrations/1741500223_sanitize_rec0021_rec0020_nomes_oficiais_focus.js
// v0.0.452 — Correção definitiva do payload /v2/nfseN (doc Focus EmissaoDPSXml): os campos
// PLANOS da Reforma Tributária substituem os blocos aninhados trib/tribFed/totTrib (que a
// Focus descartava → <trib> vazio → "[erro_validacao_schema] Element 'trib': Missing child
// element(s). Expected is one of (tribFed, totTrib)").
//
// Saneamento IDEMPOTENTE e NÃO-DESTRUTIVO: SOMENTE REC-0021 (Marisa Leticia) e REC-0020
// (Toulousse) — as duas faturas rejeitadas. Se já estiverem Rascunho com referências limpas,
// NÃO TOCA (idempotente). Nenhuma outra fatura é alterada: REC-0012/0014/0015/0016/0018
// permanecem intocadas, e NENHUM lançamento/item/valor de OS é tocado (faturamento a partir
// de OS é SOMENTE LEITURA — regra do projeto).
migrate(
  (app) => {
    const recs = ['REC-0021', 'REC-0020']

    for (let i = 0; i < recs.length; i++) {
      const num = recs[i]
      try {
        const inv = app.findFirstRecordByData('invoices', 'numero', num)
        if (!inv) {
          console.warn('[migration_1741500223] ' + num + ' não encontrada — nada a fazer.')
          continue
        }

        const statusAtual = inv.getString('status') || ''
        const numProv = (inv.getString('numero_provedor') || '').trim()
        const urlProv = (inv.getString('url_provedor') || '').trim()

        // Restos que impedem a reemissão: status travado em erro (ou autorizada indevidamente
        // por tentativa anterior) ou referências de provedor sujas de tentativas passadas.
        const temRestosDeTentativa =
          statusAtual === 'erro_autorizacao' ||
          statusAtual === 'Autorizada' ||
          numProv !== '' ||
          urlProv !== ''

        if (!temRestosDeTentativa) {
          console.log(
            '[migration_1741500223] ' +
              num +
              ' já está pronta para reemissão (status=' +
              statusAtual +
              ', refs vazias) — não alterada.',
          )
          continue
        }

        inv.set('status', 'Rascunho')
        inv.set('numero_provedor', '')
        inv.set('url_provedor', '')
        inv.set(
          'financeiro_status_detalhe',
          'PRONTO_REEMISSAO_' +
            num.replace('-', '') +
            ': payload /v2/nfsen corrigido (campos PLANOS doc Focus, bloco federal completo)',
        )

        // Histórico de auditoria PRESERVADO: a rejeição E0712 verbatim já está lá (migration
        // 1741500222) e continua; só acrescentamos a marca da correção definitiva.
        let hist = []
        try {
          const rawHist = inv.getString('historico_status')
          if (rawHist) hist = JSON.parse(rawHist)
        } catch (_) {}
        if (!Array.isArray(hist)) hist = []

        const jaRegistrado = hist.some(
          (h) => h && h.motivo && h.motivo.indexOf('campos PLANOS da Reforma Tributária') >= 0,
        )
        if (!jaRegistrado) {
          hist.unshift({
            data: new Date().toISOString(),
            status_anterior: statusAtual,
            novo_status: 'Rascunho',
            situacao_provedor: 'reaberta_para_reemissao',
            codigo_erro: 'E0712',
            motivo:
              'Correção definitiva v0.0.452: campos PLANOS da Reforma Tributária (doc oficial Focus EmissaoDPSXml) substituem os blocos aninhados trib/tribFed/totTrib, que eram descartados e deixavam o <trib> vazio (rejeição Missing child element). ' +
              'Bloco federal enviado com ibs_cbs_classificacao_tributaria (cClassTrib), ibs_cbs_situacao_tributaria (CST IBS/CBS) e situacao_tributaria_pis_cofins (CST PIS/COFINS); totTrib omitido para ME/EPP (E0712). Fatura reaberta como Rascunho pronta para nova emissão.',
            observacao:
              'Histórico de auditoria preservado (rejeição E0712 verbatim mantida). Somente REC-0021 e REC-0020 afetadas; faturas REC-0012/0014/0015/0016/0018 e OS não foram tocadas.',
          })
        }

        inv.set('historico_status', JSON.stringify(hist.slice(0, 40)))
        app.save(inv)
        console.log(
          '[migration_1741500223] ' +
            num +
            ' saneada: Rascunho, refs de provedor limpas, marca de pronto para reemissão.',
        )
      } catch (errRec) {
        console.warn('[migration_1741500223] Aviso ao sanear ' + num + ':', errRec)
      }
    }
  },
  (app) => {
    // Down: reversão deliberadamente vazia — saneamento de dados de faturamento não é revertido.
  },
)
