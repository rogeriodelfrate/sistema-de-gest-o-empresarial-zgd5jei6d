// ============================================================================
// 1786696000004_prova_leitura_status_rd_detalhe.js
// PROVA LEGÍVEL (somente leitura/escrita em auditoria_provedor — nenhuma nota
// é alterada, nenhum provedor é chamado): lê o registro 5n5arzd40wyy8i5 da
// coleção auditoria_provedor (payload_json com o status REAL das notas RD
// 246701/24699/24696/24694 junto à Focus NFe) e grava um NOVO registro com
// marcador leitura_status_rd_detalhe. O db_query exibe o campo resumo TRUNCADO,
// então 24696 e 24694 vêm PRIMEIRO (primeiros ~200 caracteres) e completos;
// 246701/24699 vêm depois. Idempotente: sobrescreve pelo MESMO marcador e
// apenas copia o que já está gravado.
// ============================================================================
migrate(
  (app) => {
    const MARCADOR_NOVO = 'leitura_status_rd_detalhe'
    const SRC = '5n5arzd40wyy8i5'

    let src = null
    try {
      src = app.findRecordById('auditoria_provedor', SRC)
    } catch (_) {
      console.warn('[1786696000004] registro fonte ausente: ' + SRC)
      return
    }

    let dados = null
    try {
      dados = JSON.parse(src.getString('payload_json') || '{}')
    } catch (_) {
      dados = null
    }
    if (!dados || !Array.isArray(dados.notas)) {
      console.warn('[1786696000004] payload_json sem notas — nada a copiar')
      return
    }

    const notas = dados.notas
    const achados = []
    for (let i = 0; i < notas.length; i++) {
      achados[String(notas[i].numero_esperado || '')] = notas[i]
    }

    // ---- montagem de UMA linha legível por nota (todos os campos) ----
    const linha = function (n) {
      if (!n) return 'sem registro no payload'
      const erros =
        Array.isArray(n.erros) && n.erros.length ? ' erros=' + JSON.stringify(n.erros) : ''
      return (
        'http=' +
        String(n.http || '') +
        ' status=' +
        String(n.status_provedor || n.status || '(sem status)') +
        ' numero_retornado=' +
        String(n.numero_retornado || '(vazio)') +
        ' ref=' +
        String(n.ref || '(sem ref)') +
        (n.numero_nfse ? ' numero_nfse=' + n.numero_nfse : '') +
        (n.numero_rps ? ' numero_rps=' + n.numero_rps : '') +
        (n.mensagem_sefaz ? ' mensagem_sefaz=' + String(n.mensagem_sefaz) : '') +
        (n.data_recebimento_cancelamento
          ? ' data_cancelamento=' + n.data_recebimento_cancelamento
          : '') +
        (n.valor_liquido ? ' valor_liquido=' + n.valor_liquido : '') +
        (n.chave_acesso ? ' chave_acesso=' + String(n.chave_acesso) : '') +
        erros
      )
    }

    // ---- ORDEM: 24696 e 24694 primeiro (cabe no resumo não truncado) ----
    const p1 = achados['24696']
    const p2 = achados['24694']
    const p3 = achados['246701']
    const p4 = achados['24699']

    const resumo =
      '24696: ' +
      linha(p1) +
      ' | 24694: ' +
      linha(p2) +
      ' | 246701: ' +
      linha(p3) +
      ' | 24699: ' +
      linha(p4)

    const payloadNovo = JSON.stringify({
      marcador: MARCADOR_NOVO,
      origem: 'migration 1786696000004 (copia somente leitura de ' + SRC + ')',
      ambiente: String(dados.ambiente || src.getString('ambiente') || ''),
      cnpj_emitente: String(dados.cnpj_emitente || src.getString('cnpj_emitente') || ''),
      data_consulta_origem: String(dados.data_consulta || src.getString('data_consulta') || ''),
      somente_leitura: true,
      ordem: ['24696', '24694', '246701', '24699'],
      notas: notas,
      listagens_por_periodo: dados.listagens_por_periodo || null,
    })

    let existente = null
    try {
      existente = app.findFirstRecordByFilter(
        'auditoria_provedor',
        "marcador = '" + MARCADOR_NOVO + "'",
      )
    } catch (_) {}

    if (existente) {
      existente.set('payload_json', payloadNovo)
      existente.set('resumo', resumo)
      existente.set('data_consulta', new Date().toISOString())
      existente.set('ambiente', String(dados.ambiente || src.getString('ambiente') || 'producao'))
      existente.set(
        'cnpj_emitente',
        String(dados.cnpj_emitente || src.getString('cnpj_emitente') || ''),
      )
      app.save(existente)
    } else {
      const col = app.findCollectionByNameOrId('auditoria_provedor')
      const rec = new Record(col)
      rec.set('marcador', MARCADOR_NOVO)
      rec.set('resumo', resumo)
      rec.set('data_consulta', new Date().toISOString())
      rec.set('ambiente', String(dados.ambiente || src.getString('ambiente') || 'producao'))
      rec.set('cnpj_emitente', String(dados.cnpj_emitente || src.getString('cnpj_emitente') || ''))
      rec.set('payload_json', payloadNovo)
      rec.set('http_listagem_nfsen', src.getInt('http_listagem_nfsen') || 0)
      rec.set('http_listagem_nfse', src.getInt('http_listagem_nfse') || 0)
      app.save(rec)
    }
    console.log('[1786696000004] prova legível gravada: ' + resumo)
  },
  (app) => {
    // rollback: remove o registro de prova (não toca na coleção nem nas notas)
    try {
      const rec = app.findFirstRecordByFilter(
        'auditoria_provedor',
        "marcador = 'leitura_status_rd_detalhe'",
      )
      app.delete(rec)
    } catch (_) {}
  },
)
