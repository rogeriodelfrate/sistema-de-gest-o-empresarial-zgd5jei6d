// ============================================================================
// route_triagem_lc116.js — Triagem de códigos nacionais LC 116 (NFS-e Nacional)
// ============================================================================
// Gera e serve, SOB DEMANDA (dados ao vivo do cadastro products), a triagem
// para o usuário preencher a coluna codigo_nacional_6 e devolver.
//
// LEITURA PURA: nenhuma collection é alterada, nenhuma migration, nenhum hook
// de emissão é tocado. Método GET apenas.
//
// Formato escolhido por query param ?fmt= (padrão: csv — comportamento
// anterior preservado; nada muda para quem já usa o download):
//   fmt=lista — páginas compactas (offset/limite, máx 100) da lista
//               "preencher": codigo|lc116|codigo_municipal|cnae|nome.
//   fmt=json — devolve TODOS os serviços ativos sem lc116_codigo6 como JSON
//              (usado pela triagem no chat; nada é sugerido nem derivado,
//              NFS-047). A página de 200 registros da API não comporta a
//              lista inteira; esta rota lê ao vivo, paginada de 200, e
//              devolve só os campos da triagem.
//   fmt=csv  — comportamento anterior: CSV ";" com BOM UTF-8 por aba.
//
// Abas (só para fmt=csv): preencher | preenchidos | anomalias.
// ============================================================================

routerAdd('GET', '/backend/v1/fiscal/triagem-lc116-codigos', (e) => {
  try {
    var info = e.requestInfo()
    var fmt = String(info.query.fmt || 'csv').toLowerCase()
    if (fmt !== 'json' && fmt !== 'csv' && fmt !== 'lista') fmt = 'csv'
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
        ' | fmt=' +
        fmt +
        ' | aba=' +
        abaPedida,
    )

    if (fmt === 'lista') {
      // Página compacta da lista "preencher" (triagem no chat): uma linha por
      // serviço, codigo|lc116|codigo_municipal|cnae|nome. Leitura pura.
      var off = parseInt(String(info.query.offset || '0'), 10)
      if (!off || off < 0) off = 0
      var lim = parseInt(String(info.query.limite || '100'), 10)
      if (!lim || lim < 1 || lim > 100) lim = 100
      var linhas = []
      for (var s = off; s < preencher.length && s < off + lim; s++) {
        var it = preencher[s]
        linhas.push(
          it.codigo + '|' + it.lc116 + '|' + it.codigo_municipal + '|' + it.cnae + '|' + it.nome,
        )
      }
      console.log(
        '[TRIAGEM_LC116] lista: devolvidos=' +
          linhas.length +
          ' offset=' +
          off +
          ' total=' +
          preencher.length,
      )
      return e.json(200, {
        ok: true,
        total: preencher.length,
        offset: off,
        devolvidos: linhas.length,
        linhas: linhas,
      })
    }

    if (fmt === 'json') {
      // Agrupamento por tupla fiscal idêntica (lc116 + codigo_municipal +
      // cnae), ordem estável por código do serviço. Casos com lc116 ou
      // codigo_municipal vazios vão para o grupo "sem grupo". Nada é
      // sugerido nem derivado (NFS-047): só o que existe no cadastro.
      var grupos = {}
      var ordemGrupos = []
      var semGrupo = []
      for (var g = 0; g < preencher.length; g++) {
        var srv = preencher[g]
        if (srv.lc116 === '' || srv.codigo_municipal === '') {
          semGrupo.push(srv)
          continue
        }
        var chave = srv.lc116 + '|' + srv.codigo_municipal + '|' + srv.cnae
        if (!grupos[chave]) {
          grupos[chave] = []
          ordemGrupos.push(chave)
        }
        grupos[chave].push(srv)
      }
      // Grupos grandes primeiro, depois em ordem de chave — estável.
      ordemGrupos.sort(function (a, b) {
        var d = grupos[b].length - grupos[a].length
        if (d !== 0) return d
        return a < b ? -1 : a > b ? 1 : 0
      })
      var gruposOut = []
      for (var h = 0; h < ordemGrupos.length; h++) {
        var k = ordemGrupos[h]
        var partes = k.split('|')
        var membros = grupos[k]
        var itens = []
        for (var m = 0; m < membros.length; m++) {
          itens.push({
            codigo: membros[m].codigo,
            nome: membros[m].nome,
          })
        }
        gruposOut.push({
          lc116: partes[0],
          codigo_municipal: partes[1],
          cnae: partes[2],
          total: itens.length,
          itens: itens,
        })
      }
      var semGrupoOut = []
      for (var sg = 0; sg < semGrupo.length; sg++) {
        var item = semGrupo[sg]
        var vazio = []
        if (item.lc116 === '') vazio.push('lc116')
        if (item.codigo_municipal === '') vazio.push('codigo_municipal')
        if (item.cnae === '') vazio.push('cnae')
        semGrupoOut.push({
          codigo: item.codigo,
          nome: item.nome,
          lc116: item.lc116,
          codigo_municipal: item.codigo_municipal,
          cnae: item.cnae,
          vazios: vazio.join(', '),
        })
      }
      console.log(
        '[TRIAGEM_LC116] json: grupos=' +
          gruposOut.length +
          ' semGrupo=' +
          semGrupoOut.length +
          ' somaGrupos=' +
          (preencher.length - semGrupoOut.length),
      )
      return e.json(200, {
        ok: true,
        total_servicos_ativos: servicos.length,
        total_preencher: preencher.length,
        total_preenchidos: preenchidos.length,
        total_anomalias: anomalias.length,
        total_grupos: gruposOut.length,
        total_sem_grupo: semGrupoOut.length,
        grupos: gruposOut,
        sem_grupo: semGrupoOut,
        leitura_pura: true,
      })
    }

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
