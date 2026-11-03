// pocketbase/migrations/1741500222_sanitize_rec0021_rec0020_e0712.js
// Rejeição E0712 (Ambiente Nacional/SEFIN): "Para ME/EPP o indicador de informação de valor
// total de tributos não pode ser informado." REC-0021 (Marisa Leticia) e REC-0020 (Toulousse)
// foram reemitidas pelo usuário e rejeitadas com status erro_autorizacao.
//
// Saneamento IDEMPOTENTE e NÃO-DESTRUTIVO: só atua sobre REC-0021 e REC-0020 e SOMENTE se
// houver restos da tentativa rejeitada (numero_provedor/url_provedor preenchidos ou status
// erro_autorizacao). Se já estiverem Rascunho/Aguardando com referências limpas, NÃO TOCA.
// Nenhuma outra fatura é alterada (REC-0012/0014/0015/0016/0018/0022 permanecem intocadas).
migrate(
  (app) => {
    const recs = ['REC-0021', 'REC-0020']
    // Mensagem verbatim do erro E0712 retornado pelo Ambiente Nacional (via Focus NFe)
    const verbatimE0712 =
      'Para ME/EPP o indicador de informação de valor total de tributos não pode ser informado.'

    for (let i = 0; i < recs.length; i++) {
      const num = recs[i]
      try {
        const inv = app.findFirstRecordByData('invoices', 'numero', num)
        if (!inv) {
          console.warn('[migration_1741500222] ' + num + ' não encontrada — nada a fazer.')
          continue
        }

        const statusAtual = inv.getString('status') || ''
        const numProv = (inv.getString('numero_provedor') || '').trim()
        const urlProv = (inv.getString('url_provedor') || '').trim()

        const temRestosRejeicao =
          statusAtual === 'erro_autorizacao' ||
          statusAtual === 'Autorizada' ||
          numProv !== '' ||
          urlProv !== ''

        if (!temRestosRejeicao) {
          console.log(
            '[migration_1741500222] ' +
              num +
              ' já está limpa (status=' +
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
            ': corrigida regra E0712 (totTrib omitido p/ ME/EPP)',
        )

        let hist = []
        try {
          const rawHist = inv.getString('historico_status')
          if (rawHist) hist = JSON.parse(rawHist)
        } catch (_) {}
        if (!Array.isArray(hist)) hist = []

        const alreadyLogged = hist.some(
          (h) =>
            h &&
            h.motivo &&
            h.motivo.indexOf('indicador de informação de valor total de tributos') >= 0,
        )
        if (!alreadyLogged) {
          hist.unshift({
            data: new Date().toISOString(),
            status_anterior: statusAtual,
            novo_status: 'Rascunho',
            situacao_provedor: 'erro_autorizacao',
            codigo_erro: 'E0712',
            motivo: verbatimE0712,
            observacao:
              'Rejeição SEFIN/Ambiente Nacional (E0712) registrada verbatim pela auditoria. Correção aplicada no payload /v2/nfsen: para ME/EPP optante do Simples (opSimpNac=3) o bloco totTrib/indTotTrib é omitido, mantendo somente tribFed. Fatura reaberta como Rascunho pronta para nova emissão.',
          })
        }

        inv.set('historico_status', JSON.stringify(hist.slice(0, 40)))
        app.save(inv)
        console.log(
          '[migration_1741500222] ' +
            num +
            ' saneada: Rascunho, refs de provedor limpas, E0712 no histórico.',
        )
      } catch (errRec) {
        console.warn('[migration_1741500222] Aviso ao sanear ' + num + ':', errRec)
      }
    }
  },
  (app) => {
    // Down: reversão deliberadamente vazia — saneamento de dados de faturamento não é revertido.
  },
)
