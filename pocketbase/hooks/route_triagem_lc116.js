// ============================================================================
// route_triagem_lc116.js — Triagem de códigos nacionais LC 116 (NFS-e Nacional)
// ============================================================================
// Gera e serve, SOB DEMANDA (dados ao vivo do cadastro products), a planilha
// de triagem para o usuário preencher a coluna codigo_nacional_6 e devolver.
//
// LEITURA PURA: nenhuma collection é alterada, nenhuma migration, nenhum hook
// de emissão é tocado. Método GET apenas. Formato: SpreadsheetML 2003 (.xls),
// aberto nativamente pelo Excel/LibreOffice/Google Sheets — o JSVM não tem
// lib de zip, então .xlsx binário não é possível aqui.
//
// Abas:
//   1) "Preencher"      — serviços ATIVOS com lc116_codigo6 vazio/ausente
//                         (coluna codigo_nacional_6 sai VAZIA, para o
//                         usuário completar; nada é sugerido nem derivado).
//   2) "Ja preenchidos" — serviços ATIVOS que JÁ têm lc116_codigo6 válido
//                         (formato dd.dd.dd), mesma coluna com o código atual.
//   3) "Anomalias"      — valores com formato incorreto encontrados ao vivo:
//                         lc116_codigo6 corrompido (ex.: "14.0614.06") e
//                         codigo_emissao fora do formato dd.dd — com o valor
//                         atual de cada campo para conferência humana.
// ============================================================================

routerAdd('GET', '/backend/v1/fiscal/triagem-lc116-codigos', (e) => {
  try {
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
        anomalias.length,
    )

    // ------------------------------------------------------------------
    // 2. Monta o SpreadsheetML
    // ------------------------------------------------------------------
    function esc(v) {
      return String(v === null || v === undefined ? '' : v)
        .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
    }

    var CAB = ['codigo', 'nome', 'lc116 (grupo)', 'codigo_municipal', 'cnae', 'codigo_nacional_6']

    function linhaXml(valores) {
      var c = ''
      for (var j = 0; j < valores.length; j++) {
        c += '<Cell><Data ss:Type="String">' + esc(valores[j]) + '</Data></Cell>'
      }
      return '<Row>' + c + '</Row>'
    }

    function aba(nome, cab, linhas) {
      var corpo = linhaXml(cab)
      for (var k = 0; k < linhas.length; k++) corpo += linhaXml(linhas[k])
      return '<Worksheet ss:Name="' + esc(nome) + '"><Table>' + corpo + '</Table></Worksheet>'
    }

    var xml =
      '<?xml version="1.0" encoding="UTF-8"?>' +
      '<?mso-application progid="Excel.Sheet"?>' +
      '<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" ' +
      'xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">' +
      aba(
        'Preencher',
        CAB,
        preencher.map(function (l) {
          return [l.codigo, l.nome, l.lc116, l.codigo_municipal, l.cnae, '']
        }),
      ) +
      aba(
        'Ja preenchidos',
        CAB,
        preenchidos.map(function (l) {
          return [l.codigo, l.nome, l.lc116, l.codigo_municipal, l.cnae, l.lc116_codigo6]
        }),
      ) +
      aba(
        'Anomalias',
        [
          'codigo',
          'nome',
          'lc116 (grupo)',
          'lc116_codigo6 atual',
          'codigo_municipal',
          'cnae',
          'codigo_emissao atual',
          'anomalia',
        ],
        anomalias.map(function (a) {
          return [
            a.linha.codigo,
            a.linha.nome,
            a.linha.lc116,
            a.linha.lc116_codigo6,
            a.linha.codigo_municipal,
            a.linha.cnae,
            a.linha.codigo_emissao,
            a.observacao,
          ]
        }),
      ) +
      '</Workbook>'

    // ------------------------------------------------------------------
    // 3. Serve como download (abaixo assinado nothing é gravado)
    // ------------------------------------------------------------------
    return e.blob(200, 'application/vnd.ms-excel; charset=utf-8', xml, 'triagem-lc116-codigos.xls')
  } catch (errTriagem) {
    console.error('[TRIAGEM_LC116] falha ao gerar triagem: ' + String(errTriagem))
    return e.json(500, { ok: false, error: 'Falha ao gerar a triagem LC 116' })
  }
})
