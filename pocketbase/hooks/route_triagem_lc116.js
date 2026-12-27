// ============================================================================
// route_triagem_lc116.js — Triagem de códigos nacionais LC 116 (NFS-e Nacional)
// ============================================================================
// Gera e serve, SOB DEMANDA (dados ao vivo do cadastro products), a triagem
// para o usuário preencher a coluna codigo_nacional_6 e devolver.
//
// LEITURA PURA: nenhuma collection é alterada, nenhuma migration, nenhum hook
// de emissão é tocado. Método GET apenas. Formato: CSV (separador ";", padrão
// do Excel em português) com BOM UTF-8 — abre direto em colunas separadas no
// Excel pt-BR, LibreOffice e Google Sheets.
//
// Como CSV não tem múltiplas abas, o arquivo é escolhido por query param:
//   ?aba=preencher   (padrão quando vazio) — serviços ATIVOS com
//                     lc116_codigo6 vazio/ausente (coluna codigo_nacional_6
//                     sai VAZIA; nada é sugerido nem derivado — NFS-047).
//   ?aba=preenchidos — serviços ATIVOS que JÁ têm lc116_codigo6 válido
//                     (formato dd.dd.dd), com o código atual.
//   ?aba=anomalias   — valores com formato incorreto encontrados ao vivo:
//                     lc116_codigo6 corrompido (ex.: "14.0614.06") e
//                     codigo_emissao fora do formato dd.dd.
//
// Nome do arquivo inclui a aba, ex.: triagem-lc116-preencher.csv.
// ============================================================================

routerAdd('GET', '/backend/v1/fiscal/triagem-lc116-codigos', (e) => {
  try {
    var info = e.requestInfo()
    var abaPedida = String(info.query.aba || 'preencher').toLowerCase()
    if (abaPedida !== 'preencher' && abaPedida !== 'preenchidos' && abaPedida !== 'anomalias') {
      abaPedida = 'preencher'
    }

    // ------------------------------------------------------------------
    // 1. Lê TODOS os serviços ativos ao vivo (paginação de 200)
    // ------------------------------------------------------------------
    var servicos = []
    var offset = 0
    var TAM_PAGINA = 200
    while (true) {
      var pagina = $app.findRecordsByFilter(
        'products',
        "tipo = 'Serviço' && status = 'Ativo'",
        'codigo',
        TAM_PAGINA,
        offset,
      )
      var n = Array.isArray(pagina) ? pagina.length : 0
      for (var p = 0; p < n; p++) servicos.push(pagina[p])
      if (n < TAM_PAGINA) break
      offset += TAM_PAGINA
    }

    var RE_COD6 = /^\d{2}\.\d{2}\.\d{2}$/ // 14.01.01
    var RE_GRUPO = /^\d{2}\.\d{2}$/ // 14.01

    function txt(rec, campo) {
      return String(rec.getString(campo) || '').trim()
    }

    var preencher = []
    var preenchidos = []
    var anomalias = []

    for (var i = 0; i < servicos.length; i++) {
      var r = servicos[i]
      var linha = {
        codigo: txt(r, 'codigo'),
        nome: txt(r, 'nome'),
        lc116: txt(r, 'lc116'),
        lc116_codigo6: txt(r, 'lc116_codigo6'),
        codigo_municipal: txt(r, 'codigo_municipal'),
        cnae: txt(r, 'cnae'),
        codigo_emissao: txt(r, 'codigo_emissao'),
      }

      var cod6Ok = RE_COD6.test(linha.lc116_codigo6)
      var emissaoOk = linha.codigo_emissao === '' || RE_GRUPO.test(linha.codigo_emissao)

      if (!cod6Ok && linha.lc116_codigo6 !== '') {
        anomalias.push({
          linha: linha,
          observacao:
            'lc116_codigo6 corrompido ("' +
            linha.lc116_codigo6 +
            '") — fora do formato dd.dd.dd; corrigir no cadastro antes de emitir.',
        })
      } else if (cod6Ok) {
        preenchidos.push(linha)
      } else {
        preencher.push(linha)
      }

      if (!emissaoOk) {
        anomalias.push({
          linha: linha,
          observacao:
            'codigo_emissao anômalo ("' +
            linha.codigo_emissao +
            '") — fora do formato dd.dd; conferir se este é o código que sai no campo de emissão.',
        })
      }
    }

    console.log(
      '[TRIAGEM_LC116] ao vivo: ' +
        servicos.length +
        ' serviços ativos | preencher=' +
        preencher.length +
        ' | preenchidos=' +
        preenchidos.length +
        ' | anomalias=' +
        anomalias.length +
        ' | aba=' +
        abaPedida,
    )

    // ------------------------------------------------------------------
    // 2. Monta o CSV da aba pedida (separador ";", BOM UTF-8)
    // ------------------------------------------------------------------
    function cel(v) {
      var s = String(v === null || v === undefined ? '' : v)
      // Remove caracteres de controle que quebram célula/linha no Excel.
      s = s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
      // Sempre entre aspas (evita que ";" dentro do nome quebre a coluna).
      return '"' + s.replace(/"/g, '""') + '"'
    }

    function linhaCsv(valores) {
      var c = ''
      for (var j = 0; j < valores.length; j++) {
        if (j > 0) c += ';'
        c += cel(valores[j])
      }
      return c + '\r\n'
    }

    var corpo = linhaCsv([
      'codigo',
      'nome',
      'lc116 (grupo)',
      'codigo_municipal',
      'cnae',
      'codigo_nacional_6',
      'codigo_emissao',
    ])

    if (abaPedida === 'anomalias') {
      corpo = linhaCsv([
        'codigo',
        'nome',
        'lc116 (grupo)',
        'lc116_codigo6 atual',
        'codigo_municipal',
        'cnae',
        'codigo_emissao atual',
        'anomalia',
      ])
      for (var a = 0; a < anomalias.length; a++) {
        var an = anomalias[a]
        corpo += linhaCsv([
          an.linha.codigo,
          an.linha.nome,
          an.linha.lc116,
          an.linha.lc116_codigo6,
          an.linha.codigo_municipal,
          an.linha.cnae,
          an.linha.codigo_emissao,
          an.observacao,
        ])
      }
    } else {
      var fonte = abaPedida === 'preenchidos' ? preenchidos : preencher
      for (var k = 0; k < fonte.length; k++) {
        var l = fonte[k]
        corpo += linhaCsv([
          l.codigo,
          l.nome,
          l.lc116,
          l.codigo_municipal,
          l.cnae,
          abaPedida === 'preenchidos' ? l.lc116_codigo6 : '',
          l.codigo_emissao,
        ])
      }
    }

    // BOM UTF-8 + CRLF: Excel pt-BR abre direto em colunas separadas.
    var csv = '\uFEFF' + corpo

    // ------------------------------------------------------------------
    // 3. Serve como download (nada é gravado)
    // ------------------------------------------------------------------
    return e.blob(200, 'text/csv; charset=utf-8', csv, 'triagem-lc116-' + abaPedida + '.csv')
  } catch (errTriagem) {
    console.error('[TRIAGEM_LC116] falha ao gerar triagem: ' + String(errTriagem))
    return e.json(500, { ok: false, error: 'Falha ao gerar a triagem LC 116' })
  }
})
