// pocketbase/migrations/1741500224_sanitize_rec0021_rec0020_reemissao.js
//
// Correção do ReferenceError em produção (v0.0.452): "Falha de rede ao conectar com a Focus
// NFe para NFS-e de serviços: ReferenceError: buildNfseNacionalTributoCampos is not defined".
// Causa raiz corrigida no código: carga tardia via load() de módulo script não reconcilia
// escopos no JSVM (goja) do PocketBase — a função declarada no módulo não fica visível nos
// callbacks de rota/cron. Agora o módulo se exporta em self-scope e os consumidores fazem
// forward declaration dereferenceGlobal no topo de cada callback (rota de emissão e cron).
//
// Sanitização idempotente, não destrutiva e RESTRA a REC-0021 (Marisa Leticia, R$ 314,30) e
// REC-0020 (Toulousse, R$ 1.000,00): REAFIRMA status Rascunho e limpa restos das tentativas
// abortadas (numero_provedor/url_provedor), atualiza o marcador de prontidão
// (financeiro_status_detalhe) e registra auditoria em historico_status. Se já estiverem
// Rascunho sem restos E com o marcador, não são tocadas.
//
// Nenhuma outra fatura é alterada: REC-0012 (Emitida, R$ 65.118,93), REC-0014/0015/0016
// (recebíveis Emitida), REC-0018 (Rascunho) permanecem intocadas.
migrate(
  (app) => {
    const MARCADOR = 'VINCULO_TRIBUTO_CAMPOS_CORRIGIDO'
    const recs = [
      {
        numero: 'REC-0021',
        detalhe:
          'PRONTO_REEMISSAO_REC0021: vínculo do módulo fiscal corrigido (ReferenceError buildNfseNacionalTributoCampos resolvido) — Rascunho limpa para reemissão',
        motivo:
          'AUDITORIA: vínculo do buildNfseNacionalTributoCampos (v0.0.452) corrigido — módulo exportado em self-scope e consumidores com forward declaration; fatura mantida em Rascunho, refs limpas, pronta para reemissão (Marisa Leticia, R$ 314,30).',
      },
      {
        numero: 'REC-0020',
        detalhe:
          'PRONTO_REEMISSAO_REC0020: vínculo do módulo fiscal corrigido (ReferenceError buildNfseNacionalTributoCampos resolvido) — Rascunho limpa para reemissão (Toulousse, R$ 1.000,00)',
        motivo:
          'AUDITORIA: tentativa de 03/11/2026 18:34 abortou com "ReferenceError: buildNfseNacionalTributoCampos is not defined" (carga tardia via load() não reconcilia escopo no JSVM). Vínculo corrigido no código; fatura mantida em Rascunho, refs deprovedor limpadas, pronta para reemissão.',
      },
    ]

    for (let i = 0; i < recs.length; i++) {
      const item = recs[i]
      try {
        const inv = app.findFirstRecordByData('invoices', 'numero', item.numero)
        if (!inv) {
          console.warn('[migration_1741500224] ' + item.numero + ' não encontrada — nada a fazer.')
          continue
        }

        const detalheAtual = (inv.getString('financeiro_status_detalhe') || '').trim()
        if (detalheAtual.indexOf(MARCADOR) >= 0) {
          console.log(
            '[migration_1741500224] ' +
              item.numero +
              ' já contém o marcador ' +
              MARCADOR +
              ' — não alterada.',
          )
          continue
        }

        const statusAtual = inv.getString('status') || ''
        const numProv = (inv.getString('numero_provedor') || '').trim()
        const urlProv = (inv.getString('url_provedor') || '').trim()
        const restos = []
        if (statusAtual !== 'Rascunho') restos.push('status=' + statusAtual)
        if (numProv) restos.push('numero_provedor=' + numProv)
        if (urlProv) restos.push('url_provedor=' + urlProv)

        if (statusAtual !== 'Rascunho') {
          inv.set('status', 'Rascunho')
        }
        if (numProv) {
          inv.set('numero_provedor', '')
        }
        if (urlProv) {
          inv.set('url_provedor', '')
        }
        inv.set('financeiro_status_detalhe', item.detalhe)

        let hist = []
        try {
          const rawHist = inv.getString('historico_status')
          if (rawHist) hist = JSON.parse(rawHist)
        } catch (_) {}
        if (!Array.isArray(hist)) hist = []

        hist.unshift({
          data: new Date().toISOString(),
          status_anterior: statusAtual || 'Rascunho',
          novo_status: 'Rascunho',
          motivo: item.motivo,
          marcador: MARCADOR,
          restos_limpados: restos,
        })

        inv.set('historico_status', JSON.stringify(hist.slice(0, 40)))
        app.save(inv)

        console.log(
          '[migration_1741500224] ' +
            item.numero +
            ' saneada: ' +
            (restos.join('; ') || 'sem restos de provedor') +
            ' — marcador ' +
            MARCADOR +
            ' gravado.',
        )
      } catch (errRec) {
        console.warn('[migration_1741500224] Aviso ao sanear ' + item.numero + ':', errRec)
      }
    }

    console.log('[migration_1741500224] Sanitização idempotente concluída (REC-0021 e REC-0020).')
  },
  (app) => {
    // Down: reversão deliberadamente vazia — sanitização de dados de faturamento não é revertida.
  },
)
