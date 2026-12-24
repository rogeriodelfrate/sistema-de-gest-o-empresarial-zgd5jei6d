// pocketbase/migrations/10000000000004_backfill_fiscal_faturas_os.js
// =====================================================================
// E0008 — Backfill v2 do CABEÇALHO fiscal de faturas cruas de origem OS.
//
// POR QUE UMA NOVA (a 1787100000066 ficou no-op): a migration anterior
// carregava o montador via require(__hooks + '/lib_invoice_document_assembly.js')
// dentro do callback migrate() — o mesmo quirk JSVM provado em produção
// (v0.0.942/943): contextos serializados lançam "Invalid module" no require
// de lib externa. O warn era engolido, a migration "aplicava" sem tocar em
// nada (REC-171 jbidb1s5qoddm69 continuou crua, updated == created).
//
// Esta versão é AUTOCONTIDA: TODA a regra está INLINADA aqui (cópia fiel da
// regra do montador central lib_invoice_document_assembly.js —
// completarFiscalFatura + completar cabeçalho). Nada de require.
//
// O QUE FAZ (idempotente — roda de novo sem efeito):
//  - Seleciona faturas com link_os preenchido, sem nota autorizada
//    (numero_nfse e numero_nfe_oficial vazios), não canceladas;
//  - Itens sem classificação recebem os campos fiscais do CADASTRO do
//    produto vinculado (lc116, codigo_municipal, cnae) — nunca inventa;
//  - Cabeçalho: status_servico/status_produto = 'Pendente' quando o bloco
//    existe e o campo está vazio; item_lista_servico = codigo_municipal do
//    primeiro item de serviço; codigo_indicador_operacao = lc116_codigo6 do
//    item quando houver (cIndOp exige 6 dígitos oficiais — se o cadastro não
//    tem, fica vazio: nunca inventar);
//  - NUNCA sobrescreve valor existente; intocável se já autorizada;
//  - Loga [BACKFILL_E0008_V2] por fatura alterada.
// =====================================================================

migrate(
  (app) => {
    let selecionadas = []
    try {
      selecionadas = app.findRecordsByFilter(
        'invoices',
        "link_os != '' && numero_nfse = '' && numero_nfe_oficial = ''",
        '-created',
        500,
        0,
      )
    } catch (errSel) {
      console.error('[BACKFILL_E0008_V2] Falha ao selecionar faturas de OS:', errSel)
      selecionadas = []
    }

    function round2(v) {
      return Math.round((Number(v) || 0) * 100) / 100
    }
    function txt(rec, campo) {
      return String(rec.get(campo) || '').trim()
    }

    let alteradas = 0
    let itensAlteradosTotal = 0
    for (let f = 0; f < selecionadas.length; f++) {
      const fatura = selecionadas[f]
      try {
        // Idempotência / segurança: cancelada ou já com algum lado fiscal
        // gravado por outro caminho → não reprocessa.
        if (txt(fatura, 'status') === 'Cancelada') continue
        if (txt(fatura, 'status_servico') !== '' || txt(fatura, 'status_produto') !== '') continue

        let itens = []
        try {
          itens = app.findRecordsByFilter('invoice_items', 'fatura = {:id}', 'created', 500, 0, {
            id: fatura.id,
          })
        } catch (_) {
          itens = []
        }

        let srvSub = 0
        let prodSub = 0
        let firstServItem = null
        let itensAlterados = 0
        for (let k = 0; k < itens.length; k++) {
          const item = itens[k]
          const sub = Number(item.get('subtotal')) || 0
          const lc = txt(item, 'lc116')
          const cm = txt(item, 'codigo_municipal')
          const cnae = txt(item, 'cnae')
          const ce = txt(item, 'codigo_emissao')
          const ncm = txt(item, 'ncm')
          const ehServicoItem = Boolean(lc || cm || cnae || ce)

          if (ehServicoItem) {
            srvSub += sub
            if (!firstServItem) firstServItem = item
            continue
          }
          if (ncm) {
            prodSub += sub
            continue
          }

          // Item sem classificação: deriva do cadastro do produto vinculado.
          const produtoId = txt(item, 'produto')
          if (!produtoId) continue
          let produto = null
          try {
            produto = app.findRecordById('products', produtoId)
          } catch (_) {
            continue
          }
          if (!produto) continue

          const prodLc = txt(produto, 'lc116')
          const prodCm =
            txt(produto, 'codigo_municipal') || txt(produto, 'codigo_servico_municipal')
          const prodCnae = txt(produto, 'cnae')
          const prodTipo = String(produto.get('tipo') || '')
            .toLowerCase()
            .trim()
          const ehServicoProduto =
            prodTipo === 'serviço' ||
            prodTipo === 'servico' ||
            Boolean(prodLc || prodCm || prodCnae)

          if (ehServicoProduto) {
            item.set('lc116', prodLc)
            item.set('codigo_municipal', prodCm)
            item.set('cnae', prodCnae)
            app.save(item)
            itensAlterados++
            itensAlteradosTotal++
            srvSub += sub
            if (!firstServItem) firstServItem = item
          } else {
            prodSub += sub
          }
        }

        const temServ = srvSub > 0 || txt(fatura, 'tipo') === 'servico'
        const temProd = prodSub > 0 || txt(fatura, 'tipo') === 'produto'
        const alterados = []

        if (temServ && txt(fatura, 'status_servico') === '') {
          fatura.set('status_servico', 'Pendente') // select que ACEITA 'Pendente'
          alterados.push('status_servico=Pendente')
        }
        if (temProd && txt(fatura, 'status_produto') === '') {
          fatura.set('status_produto', 'Pendente')
          alterados.push('status_produto=Pendente')
        }

        // Valores por bloco: só quando o campo está 0 e o bloco existe.
        if (temServ && (Number(fatura.get('valor_servicos')) || 0) === 0 && round2(srvSub) > 0) {
          fatura.set('valor_servicos', round2(srvSub))
          alterados.push('valor_servicos=' + round2(srvSub))
        }
        if (temProd && (Number(fatura.get('valor_produtos')) || 0) === 0 && round2(prodSub) > 0) {
          fatura.set('valor_produtos', round2(prodSub))
          alterados.push('valor_produtos=' + round2(prodSub))
        }

        // Cabeçalho fiscal complementar: item_lista_servico e codigo_indicador_operacao.
        if (temServ && firstServItem) {
          const itCm = txt(firstServItem, 'codigo_municipal')
          const itC6 = txt(firstServItem, 'lc116_codigo6')
          if (txt(fatura, 'item_lista_servico') === '' && itCm) {
            fatura.set('item_lista_servico', itCm)
            alterados.push('item_lista_servico=' + itCm)
          }
          if (txt(fatura, 'codigo_indicador_operacao') === '' && itC6) {
            fatura.set('codigo_indicador_operacao', itC6)
            alterados.push('codigo_indicador_operacao=' + itC6)
          }
        }

        if (alterados.length === 0 && itensAlterados === 0) continue

        app.save(fatura)
        alteradas++
        console.log(
          '[BACKFILL_E0008_V2] ' +
            String(fatura.get('numero') || fatura.id) +
            ' (' +
            fatura.id +
            '): ' +
            (alterados.length > 0 ? alterados.join(', ') : 'cabeçalho ok') +
            '; itens completados: ' +
            itensAlterados,
        )
      } catch (errFatura) {
        console.error(
          '[BACKFILL_E0008_V2] Erro na fatura ' + String(fatura.get('numero') || fatura.id) + ':',
          errFatura,
        )
      }
    }

    console.log(
      '[BACKFILL_E0008_V2] Fim: selecionadas=' +
        selecionadas.length +
        ' alteradas=' +
        alteradas +
        ' itensAlterados=' +
        itensAlteradosTotal,
    )
  },
  (app) => {
    // Down: no-op deliberado — backfill é apenas completamento de campos vazios
    // (nunca destrutivo); reverter não teria valor fiscal.
  },
)
