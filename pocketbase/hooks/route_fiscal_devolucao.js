// pocketbase/hooks/route_fiscal_devolucao.js
// Módulo de DEVOLUÇÃO/ESTORNO de NF-e de produto (finalidade 4).
// POST /backend/v1/fiscal/devolucao        — emite a nota de devolução
// POST /backend/v1/fiscal/devolucao/consulta — consulta/contempla a pendência da devolução
//
// Padrões seguidos (mesmos das rotas fiscais existentes):
// - Gate de auth manual (e.auth) — frontend usa authedSend com prefixo Bearer.
// - Token/ambiente de fiscal_settings (token_producao_focus | token_homologacao_focus) —
//   NUNCA env vars FOCUS_NFE_*.
// - isProducao aceita 'producao' E 'produção' (acento) — normalização por NFD.
// - Pré-gravação da fatura ANTES do envio (padrão substitutiva v0.0.885):
//   status='Rascunho' + status_produto='Pendente' (invoices.status NÃO aceita 'Pendente').
// - NCM do CADASTRO ATUAL do produto (padrão v0.0.893) — invoice_items.ncm é só fallback.
// - CFOP de devolução: 5202 (interna) / 6202 (interestadual), derivado da UF do destinatário.
// - Número único da fatura de devolução (padrão v0.0.891): sufixo '-DEV', '-DEV-2'... (limite 20).
// - Reserva atômica do proximo_numero_nfe ANTES do send (padrão v0.0.642).
// - Estornos após autorização: financeiro (recebivel negativo vinculado à fatura original,
//   padrão tipo_documento_financeiro='recebivel') e estoque (stock_movements entrada 'ajuste').
// Logs de prova: [DEVOLUCAO][PRE_GRAVACAO], [DEVOLUCAO][FOCUS_RESPOSTA], [DEVOLUCAO][ESTORNO].
//
// RESTRIÇÕES JSVM RESPEITADAS: zero declarações top-level fora do routerAdd; nada de
// globalThis.__x; nada de spread de objeto literal (usa payload literal + Object.assign);
// nada de typeof fn === 'function' de outros hooks (helpers inline); record.get() +
// Array.isArray para multi-select; findRecordsByFilter para filtros.

routerAdd('POST', '/backend/v1/fiscal/devolucao', (e) => {
  if (!e.auth) {
    return e.json(401, { ok: false, error: 'Autenticação necessária.' })
  }

  function encodeBase64(str) {
    if (typeof btoa === 'function') return btoa(str)
    if (typeof Buffer !== 'undefined') return Buffer.from(str).toString('base64')
    return str
  }
  function cleanDigits(val) {
    return String(val || '').replace(/\D/g, '')
  }
  function round2(v) {
    return Math.round((Number(v) || 0) * 100) / 100
  }
  function getSaoPauloIsoDateTime() {
    const spDate = new Date(Date.now() - 3 * 60 * 60 * 1000)
    const y = spDate.getUTCFullYear()
    const m = String(spDate.getUTCMonth() + 1).padStart(2, '0')
    const d = String(spDate.getUTCDate()).padStart(2, '0')
    const hh = String(spDate.getUTCHours()).padStart(2, '0')
    const mm = String(spDate.getUTCMinutes()).padStart(2, '0')
    const ss = String(spDate.getUTCSeconds()).padStart(2, '0')
    return `${y}-${m}-${d}T${hh}:${mm}:${ss}-03:00`
  }
  // Varredura recursiva por uma chave de acesso NF-e (44 dígitos) em JSON arbitrário
  function extrairChave44(obj) {
    if (obj === null || obj === undefined) return ''
    const t = typeof obj
    if (t === 'string') {
      const m = String(obj).match(/\d{44}/)
      return m ? m[0] : ''
    }
    if (t !== 'object') return ''
    if (Array.isArray(obj)) {
      for (let i = 0; i < obj.length; i++) {
        const k = extrairChave44(obj[i])
        if (k) return k
      }
      return ''
    }
    const keys = Object.keys(obj)
    for (let i = 0; i < keys.length; i++) {
      const k = extrairChave44(obj[keys[i]])
      if (k) return k
    }
    return ''
  }
  function formatFocusError(data, defaultMsg) {
    if (!data) return defaultMsg
    const parts = []
    if (data.codigo_sefaz || data.codigo_status)
      parts.push(`[Código SEFAZ ${data.codigo_sefaz || data.codigo_status}]`)
    if (data.mensagem_sefaz) parts.push(data.mensagem_sefaz)
    else if (data.mensagem) parts.push(data.mensagem)
    else if (data.error) parts.push(data.error)
    if (Array.isArray(data.erros) && data.erros.length > 0) {
      const lista = data.erros
        .map((er) => (typeof er === 'string' ? er : er.mensagem || er.descricao || ''))
        .join('; ')
      if (lista) parts.push(lista)
    }
    return parts.length > 0 ? parts.join(' — ') : defaultMsg
  }
  function parseFocusBody(res) {
    let data = {}
    try {
      if (res.json && typeof res.json === 'object') data = res.json
      else data = JSON.parse(res.body || '{}')
    } catch (_) {
      data = {}
    }
    if (!data || typeof data !== 'object') data = {}
    return data
  }

  // v0.0.1106 — LIB ÚNICA (invoiceDocumentAssembly): classificação e desconto SEMPRE
  // pela lib espelho, nunca matemática local. require INLINE no callback (padrão
  // v0.0.942: handlers não veem globais de outros arquivos), fallback globalThis.
  // Indisponível => fail-closed (emissão negada, sem cópia local da regra).
  let libA = null
  try {
    libA = require(`${__hooks}/lib_invoice_document_assembly.js`)
    console.log('[LIB_CARREGADA] lib_invoice_document_assembly.js (route_fiscal_devolucao)')
  } catch (_) {
    libA = null
  }
  if (!libA && typeof globalThis !== 'undefined' && globalThis.__libInvoiceDocumentAssembly) {
    libA = globalThis.__libInvoiceDocumentAssembly
  }
  if (
    !libA ||
    typeof libA.calcClassificacao !== 'function' ||
    typeof libA.distribuirDescontoPorBloco !== 'function'
  ) {
    console.error(
      '[DEVOLUCAO][LIB] lib_invoice_document_assembly indisponível — devolução negada (fail-closed).',
    )
    return e.json(500, {
      ok: false,
      error:
        'Lib única de montagem fiscal indisponível no servidor. Tente novamente; se persistir, acione o suporte.',
    })
  }

  try {
    const body = e.requestInfo().body || {}
    const invoiceId = String(body.invoice_id || '').trim()
    const modo = String(body.modo || 'integral')
      .trim()
      .toLowerCase()
    const quantidades =
      body.quantidades && typeof body.quantidades === 'object' ? body.quantidades : {}

    if (!invoiceId) return e.json(400, { ok: false, error: 'ID da NF-e original é obrigatório.' })
    if (modo !== 'integral' && modo !== 'parcial') {
      return e.json(400, { ok: false, error: 'Modo inválido: use "integral" ou "parcial".' })
    }

    // ---- Fatura original ----
    let invoice = null
    try {
      invoice = $app.findFirstRecordByData('invoices', 'id', invoiceId)
    } catch (_) {}
    if (!invoice) return e.json(404, { ok: false, error: 'Fatura original não encontrada.' })

    // Aviso NFS-e: devolução de mercadoria não se aplica a nota de serviço
    const tipoFatura = (invoice.getString('tipo') || '').toLowerCase()
    if (tipoFatura === 'servico') {
      return e.json(400, {
        ok: false,
        error:
          'Devolução (estorno de mercadoria) não se aplica a nota de SERVIÇO (NFS-e). Para nota de serviço emitida com erro, o caminho é o CANCELAMENTO (ou emissão de substitutiva), não a devolução.',
        tipo: 'servico',
      })
    }

    const statusProduto = invoice.getString('status_produto') || ''
    const statusGeral = invoice.getString('status') || ''
    if (statusProduto !== 'Autorizada' && statusGeral !== 'Emitida') {
      return e.json(400, {
        ok: false,
        error: `Somente NF-e AUTORIZADA pode ter devolução. Status atual da nota de produto: "${statusProduto || statusGeral || 'indefinido'}".`,
      })
    }

    // ---- fiscal_settings (token/ambiente) ----
    let fs = null
    try {
      fs = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (_) {}
    if (!fs || fs.getString('provedor') !== 'focus_nfe' || !fs.getBool('conectado')) {
      return e.json(400, {
        ok: false,
        error: 'Nenhum provedor fiscal Focus NFe conectado. Configure em Configurações > Fiscal.',
      })
    }
    const ambienteNorm = String(fs.getString('ambiente') || 'homologacao')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
    const isProducao = ambienteNorm === 'producao'
    const token = isProducao
      ? (fs.getString('token_producao_focus') || fs.getString('client_id_focus') || '').trim()
      : (fs.getString('token_homologacao_focus') || '').trim()
    if (!token) {
      return e.json(400, {
        ok: false,
        error:
          'Token da Focus NFe não informado para o ambiente de ' +
          (isProducao ? 'Produção' : 'Homologação') +
          '. Configure em Configurações > Fiscal.',
      })
    }
    const baseUrl = isProducao
      ? 'https://api.focusnfe.com.br'
      : 'https://homologacao.focusnfe.com.br'
    const focusAuth = 'Basic ' + encodeBase64(token + ':')

    // ---- Cliente (destinatário da devolução = mesmo da nota original) ----
    const clienteId = invoice.getString('cliente')
    let cliente = null
    if (clienteId) {
      try {
        cliente = $app.findFirstRecordByData('customers', 'id', clienteId)
      } catch (_) {}
    }
    if (!cliente) return e.json(400, { ok: false, error: 'Fatura original sem cliente vinculado.' })

    const docCliente = cleanDigits(cliente.getString('documento'))
    const ufEmitente = (fs.getString('empresa_uf') || 'SP').substring(0, 2).toUpperCase()
    const ufDestinatario = (cliente.getString('uf') || '').trim().substring(0, 2).toUpperCase()
    const isInterestadual = !!ufDestinatario && ufDestinatario !== ufEmitente
    // CFOP de devolução de venda: 5202 (interna) / 6202 (interestadual)
    const cfopDevolucao = isInterestadual ? '6202' : '5202'
    console.log(
      '[DEVOLUCAO] fatura=' +
        invoice.getString('numero') +
        ' modo=' +
        modo +
        ' operacao=' +
        (isInterestadual
          ? 'interestadual (' + ufEmitente + '->' + ufDestinatario + ', CFOP 6202)'
          : 'interna (' + ufEmitente + ', CFOP 5202)'),
    )

    // ---- Itens da fatura original (só produto) + quantidades a devolver ----
    const itensOrig = $app.findRecordsByFilter(
      'invoice_items',
      `fatura = "${invoice.id}"`,
      'created',
      100,
      0,
    )
    if (!itensOrig || itensOrig.length === 0) {
      return e.json(400, { ok: false, error: 'Fatura original sem itens de produto.' })
    }

    const itensDevolucao = []
    for (let i = 0; i < itensOrig.length; i++) {
      const it = itensOrig[i]
      const prodId = it.getString('produto') || ''
      let prodRecord = null
      if (prodId) {
        try {
          prodRecord = $app.findFirstRecordByData('products', 'id', prodId)
        } catch (_) {}
      }
      // Itens de serviço da fatura mista não entram na NF-e de devolução.
      // v0.0.1106: classificação pela LIB ÚNICA (calcClassificacao) — mesma fonte do
      // aceite/cron/emissão; produto consultado com os campos que a lib usa.
      const listaProdDev = prodRecord
        ? [
            {
              id: prodRecord.id,
              tipo: prodRecord.getString('tipo') || '',
              ncm: prodRecord.getString('ncm') || '',
              lc116: prodRecord.getString('lc116') || '',
              codigo_servico_municipal: prodRecord.getString('codigo_servico_municipal') || '',
            },
          ]
        : []
      // NCM do CADASTRO ATUAL do produto (v0.0.893); valor congelado no item é fallback
      let ncmItem = prodRecord ? prodRecord.getString('ncm') || '' : ''
      if (!ncmItem) ncmItem = it.getString('ncm') || ''
      const ladoItemDev = libA.calcClassificacao(
        {
          tipo_item: it.getString('tipo_item') || '',
          produtoId: prodId,
          ncm: ncmItem,
          lc116: it.getString('lc116') || '',
          codigo_municipal: it.getString('codigo_municipal') || '',
          cnae: it.getString('cnae') || '',
          codigo_emissao: it.getString('codigo_emissao') || '',
        },
        listaProdDev,
      ).lado
      const ehServico = ladoItemDev === 'servico'
      // Desconto da ORIGINAL já distribuído pela LIB ÚNICA na emissão (valor_desconto)
      const descOrigItemDev = it.getFloat('valor_desconto') || 0
      const nomeItem = it.getString('nome_item') || 'Item ' + (i + 1)
      const quantidadeOrig = it.getFloat('quantidade') || 0
      const precoUnit = it.getFloat('preco_unitario') || 0
      const itemId = it.id

      let qtdDevolver = 0
      if (modo === 'integral') {
        qtdDevolver = quantidadeOrig
      } else {
        const qInformada = Number(quantidades[itemId])
        if (qInformada === undefined || qInformada === null || isNaN(qInformada)) continue
        qtdDevolver = qInformada
        if (qtdDevolver <= 0) continue
        if (qtdDevolver > quantidadeOrig) {
          return e.json(400, {
            ok: false,
            error: `Item "${nomeItem}": quantidade a devolver (${qtdDevolver}) não pode ser maior que a quantidade da nota original (${quantidadeOrig}).`,
          })
        }
      }
      if (qtdDevolver <= 0 || ehServico) continue
      if (!cleanDigits(ncmItem) || cleanDigits(ncmItem).length !== 8) {
        return e.json(400, {
          ok: false,
          error: `Item "${nomeItem}": produto sem NCM válido (8 dígitos) no cadastro. Corrija o cadastro do produto antes de emitir a devolução.`,
        })
      }

      itensDevolucao.push({
        item_id: itemId,
        produto_id: prodId,
        nome: nomeItem,
        quantidade_original: quantidadeOrig,
        quantidade: qtdDevolver,
        preco_unitario: precoUnit,
        subtotal: round2(qtdDevolver * precoUnit),
        ncm: cleanDigits(ncmItem),
        valor_desconto_original: descOrigItemDev,
        nao_movimenta_estoque: prodRecord ? !!prodRecord.getBool('nao_movimentar_estoque') : false,
      })
    }

    if (itensDevolucao.length === 0) {
      return e.json(400, {
        ok: false,
        error:
          'Nenhuma quantidade a devolver foi informada (parcial) ou a nota não tem itens de produto (integral).',
      })
    }

    // Guarda de idempotência: devolução já autorizada para esta fatura (integral)
    if (modo === 'integral') {
      const filhasDev = $app.findRecordsByFilter(
        'invoices',
        `fatura_pai = "${invoice.id}" && numero ~ "-DEV"`,
        '-created',
        20,
        0,
      )
      for (let d = 0; d < filhasDev.length; d++) {
        if (filhasDev[d].getString('status_produto') === 'Autorizada') {
          return e.json(409, {
            ok: false,
            error: `Esta NF-e já possui uma devolução autorizada (fatura ${filhasDev[d].getString('numero')}). Não é possível devolver integralmente novamente.`,
          })
        }
      }
    }

    const valorTotalDev = round2(itensDevolucao.reduce((acc, it) => acc + it.subtotal, 0))
    if (valorTotalDev <= 0) {
      return e.json(400, { ok: false, error: 'Valor total da devolução está zerado.' })
    }

    // ---- Desconto da devolução pela LIB ÚNICA (v0.0.1106) ----
    // Total a estornar de desconto = soma do valor_desconto da ORIGINAL (distribuído
    // pela lib na emissão) proporcional às quantidades devolvidas; a DISTRIBUIÇÃO item
    // a item (proporcional ao subtotal, resíduo no último item) é feita pela
    // distribuirDescontoPorBloco — MESMA função da emissão original. Devolução só tem
    // bloco produto (serviços expurgados acima): classificar fixo em 'produto'
    // (contrato da lib: nunca null).
    let descDevolvidoTotal = 0
    for (let d0 = 0; d0 < itensDevolucao.length; d0++) {
      const itD0 = itensDevolucao[d0]
      const qtdOrigD0 = Number(itD0.quantidade_original) || 0
      const descOrigD0 = Number(itD0.valor_desconto_original) || 0
      if (descOrigD0 > 0 && qtdOrigD0 > 0) {
        descDevolvidoTotal += round2(descOrigD0 * (Number(itD0.quantidade) / qtdOrigD0))
      }
    }
    descDevolvidoTotal = round2(Math.min(descDevolvidoTotal, valorTotalDev))
    const itensComDescontoDev = libA.distribuirDescontoPorBloco(
      itensDevolucao,
      function (itC) {
        return { lado: 'produto', subtotal: Number(itC.subtotal) || 0 }
      },
      0,
      0,
      descDevolvidoTotal,
      valorTotalDev,
    )
    for (let d1 = 0; d1 < itensDevolucao.length; d1++) {
      itensDevolucao[d1].valor_desconto = round2(itensComDescontoDev[d1].valor_desconto || 0)
    }
    let somaDescontosDev = 0
    for (let d2 = 0; d2 < itensDevolucao.length; d2++) {
      somaDescontosDev += Number(itensDevolucao[d2].valor_desconto) || 0
    }
    somaDescontosDev = round2(somaDescontosDev)
    const valorLiquidoDev = round2(valorTotalDev - somaDescontosDev)

    // ---- GUARDA vProd − vDesc (auditoria de emissão 2026-12-19, v0.0.1106) — ANTES de
    // reservar número e pré-gravar: nenhum item com desconto negativo ou maior que o
    // valor cheio (vProd − vDesc ≥ 0 em cada item da NF-e).
    for (let g = 0; g < itensDevolucao.length; g++) {
      const itG = itensDevolucao[g]
      const vProdG = round2(Number(itG.subtotal) || 0)
      const vDescG = round2(Number(itG.valor_desconto) || 0)
      if (vDescG < 0 || vDescG > vProdG || round2(vProdG - vDescG) < 0) {
        return e.json(422, {
          ok: false,
          error:
            'Guarda vProd−vDesc falhou no item "' +
            (itG.nome || 'Item') +
            '": vProd=R$ ' +
            vProdG.toFixed(2) +
            ', vDesc=R$ ' +
            vDescG.toFixed(2) +
            '. Devolução BLOQUEADA.',
        })
      }
    }
    console.log(
      '[DEVOLUCAO][GUARDA_VPROD_VDESC] ok — cheio=R$ ' +
        valorTotalDev.toFixed(2) +
        ', desconto=R$ ' +
        somaDescontosDev.toFixed(2) +
        ', líquido=R$ ' +
        valorLiquidoDev.toFixed(2) +
        ' (lib única: calcClassificacao + distribuirDescontoPorBloco)',
    )

    // ---- Chave de acesso da NF-e original ----
    // 1) tentativa no banco (verificacao_json / historico_status / campos de texto da fatura)
    let chaveOriginal = ''
    try {
      chaveOriginal = extrairChave44(JSON.parse(invoice.getString('verificacao_json') || '"{}"'))
    } catch (_) {}
    if (!chaveOriginal) {
      try {
        chaveOriginal = extrairChave44(JSON.parse(invoice.getString('historico_status') || '[]'))
      } catch (_) {}
    }
    // 2) consulta ao vivo na Focus (ref da emissão: REC + numero sem caracteres não numéricos)
    const refOriginal = 'REC' + (cleanDigits(invoice.getString('numero')) || invoice.id.slice(0, 8))
    try {
      const resConsulta = $http.send({
        url: baseUrl + '/v2/nfe/' + encodeURIComponent(refOriginal),
        method: 'GET',
        headers: { Authorization: focusAuth, Accept: 'application/json' },
        timeout: 60,
      })
      const dataConsulta = parseFocusBody(resConsulta)
      if (!chaveOriginal) chaveOriginal = extrairChave44(dataConsulta)
      if (dataConsulta && dataConsulta.status) {
        console.log(
          '[DEVOLUCAO][CHAVE] consulta original ref=' +
            refOriginal +
            ' status=' +
            String(dataConsulta.status) +
            ' chave=' +
            (chaveOriginal ? 'encontrada (44 dígitos)' : 'NAO encontrada'),
        )
      }
    } catch (errCons) {
      console.warn('[DEVOLUCAO][CHAVE] falha não bloqueante na consulta da original:', errCons)
    }
    if (!chaveOriginal) {
      return e.json(400, {
        ok: false,
        error:
          'Chave de acesso da NF-e original não encontrada (nem no banco, nem na consulta à Focus). A devolução exige a nota original referenciada (refNFe). Tente novamente mais tarde ou verifique o status da nota original.',
      })
    }

    // ---- Número único da fatura de devolução (padrão v0.0.891) ----
    const numeroBase = invoice.getString('numero') + '-DEV'
    let numeroFinal = numeroBase
    for (let sfx = 2; sfx <= 20; sfx++) {
      const dup = $app.findRecordsByFilter('invoices', `numero = "${numeroFinal}"`, '', 1, 0)
      if (!dup || dup.length === 0) break
      numeroFinal = numeroBase + '-' + sfx
    }
    // Reserva atômica do número da NF-e ANTES do envio (padrão v0.0.642)
    // v0.0.903: PISO LOCAL unificado (mesmo mecanismo das outras rotas) — releitura
    // FRESCA do fiscal_settings (findRecordById, nunca o objeto `fs` da requisição,
    // que pode estar defasado se outra rota avançou o contador nesta emissão) +
    // maior numero_nfe_oficial JÁ GRAVADO em invoices (qualquer estado) + 1 —
    // sem isto a devolução podia retransmitir NF-e consumida pela emissão manual/cron.
    let numeroNfe = 0
    let serieNfe = ''
    try {
      let fsReserva = null
      try {
        fsReserva = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
      } catch (_) {
        fsReserva = null
      }
      if (!fsReserva && fs && fs.id) {
        try {
          fsReserva = $app.findRecordById('fiscal_settings', fs.id)
        } catch (_) {
          fsReserva = fs
        }
      }
      if (fsReserva) {
        numeroNfe = fsReserva.getInt('proximo_numero_nfe') || 1
        serieNfe = fsReserva.getString('serie_nfe') || '1'
        try {
          let pisoLocalNfeDev = 0
          const recsNfeDev = $app.findRecordsByFilter(
            'invoices',
            "numero_nfe_oficial != ''",
            '-created',
            200,
            0,
          )
          for (let irNfeDev = 0; irNfeDev < recsNfeDev.length; irNfeDev++) {
            const vNfeDev = parseInt(recsNfeDev[irNfeDev].getString('numero_nfe_oficial'), 10)
            if (!isNaN(vNfeDev) && vNfeDev > pisoLocalNfeDev) pisoLocalNfeDev = vNfeDev
          }
          if (pisoLocalNfeDev + 1 > numeroNfe) numeroNfe = pisoLocalNfeDev + 1
        } catch (errPisoDev) {
          console.warn(
            '[DEVOLUCAO][NUMERACAO] falha ao calcular piso local (segue com o contador): ' +
              String(errPisoDev && errPisoDev.message ? errPisoDev.message : errPisoDev),
          )
        }
        numeroNfe = Math.max(numeroNfe, 1)
        fsReserva.set('proximo_numero_nfe', numeroNfe + 1)
        $app.save(fsReserva)
        console.log(
          '[DEVOLUCAO][NUMERACAO] NF-e ' +
            numeroNfe +
            ' (série ' +
            serieNfe +
            ') reservada — proximo_numero_nfe=' +
            fsReserva.getInt('proximo_numero_nfe') +
            ' (releitura fresca + piso local aplicado)',
        )
      }
    } catch (errRes) {
      console.warn('[DEVOLUCAO][NUMERACAO] falha na reserva do número:', errRes)
    }

    // ---- PRÉ-GRAVAÇÃO da fatura de devolução (padrão v0.0.885) ----
    const colInvoices = $app.findCollectionByNameOrId('invoices')
    const invDev = $app.newRecord(colInvoices)
    invDev.set('numero', numeroFinal)
    invDev.set('cliente', clienteId)
    invDev.set('tipo', 'produto')
    invDev.set('data_emissao', new Date().toISOString())
    invDev.set('status', 'Rascunho')
    invDev.set('status_produto', 'Pendente')
    invDev.set('valor', valorLiquidoDev)
    invDev.set('valor_produtos', valorLiquidoDev)
    // v0.0.1106: cabeçalho no padrão da fonte única (desconto_itens explícito)
    invDev.set('desconto_itens', somaDescontosDev)
    invDev.set('provedor', 'focus_nfe')
    invDev.set('fatura_pai', invoice.id)
    invDev.set('nota_divisao', 'unica')
    invDev.set('link_proposta', invoice.getString('link_proposta') || '')
    invDev.set('link_os', invoice.getString('link_os') || '')
    invDev.set(
      'observacoes',
      'DEVOLUCAO ' +
        (modo === 'integral' ? 'INTEGRAL' : 'PARCIAL') +
        ' da NF-e ' +
        invoice.getString('numero') +
        ' (chave ' +
        chaveOriginal +
        ')',
    )
    invDev.set('verificacao_status', '')
    invDev.set(
      'historico_status',
      JSON.stringify([
        {
          data: new Date().toISOString(),
          status_anterior: '—',
          novo_status: 'Rascunho',
          motivo:
            'Pré-gravação da devolução (' +
            (modo === 'integral' ? 'integral' : 'parcial') +
            ') da NF-e ' +
            invoice.getString('numero') +
            '. Envio pendente à Focus NFe.',
        },
      ]),
    )
    $app.save(invDev)

    // Itens da fatura de devolução (invoice_items)
    const colItems = $app.findCollectionByNameOrId('invoice_items')
    for (let k = 0; k < itensDevolucao.length; k++) {
      const itDev = itensDevolucao[k]
      const recItem = $app.newRecord(colItems)
      recItem.set('fatura', invDev.id)
      if (itDev.produto_id) recItem.set('produto', itDev.produto_id)
      recItem.set('nome_item', itDev.nome)
      recItem.set('quantidade', itDev.quantidade)
      recItem.set('preco_unitario', itDev.preco_unitario)
      recItem.set('subtotal', itDev.subtotal)
      // v0.0.1106: valor_desconto distribuído pela LIB ÚNICA (valor cheio + desconto)
      recItem.set('valor_desconto', round2(Number(itDev.valor_desconto) || 0))
      recItem.set('ncm', itDev.ncm)
      recItem.set('cfop', cfopDevolucao)
      $app.save(recItem)
    }
    console.log(
      '[DEVOLUCAO][PRE_GRAVACAO] fatura devolução ' +
        numeroFinal +
        ' (id=' +
        invDev.id +
        ') criada ANTES do envio — status=Rascunho/status_produto=Pendente, valor=R$ ' +
        valorLiquidoDev.toFixed(2) +
        ', desconto=R$ ' +
        somaDescontosDev.toFixed(2) +
        ', itens=' +
        itensDevolucao.length,
    )

    // ---- Payload NF-e de devolução (finalidade 4, refNFe) ----
    const tipoContribuinteIcms = (cliente.getString('tipo_contribuinte_icms') || '')
      .trim()
      .toLowerCase()
    const semIeCliente = cliente.getBool('sem_ie')
    const ieClienteClean = cleanDigits(cliente.getString('inscricao_estadual'))
    let tipoContrib = tipoContribuinteIcms
    if (!tipoContrib) {
      tipoContrib = ieClienteClean && !semIeCliente ? 'contribuinte' : 'nao_contribuinte'
    }
    const itemsNfe = []
    for (let p = 0; p < itensDevolucao.length; p++) {
      const itP = itensDevolucao[p]
      const itemObj = {
        numero_item: p + 1,
        codigo_produto: 'DEV-' + (p + 1),
        descricao: (itP.nome || 'Item ' + (p + 1)).substring(0, 120),
        cfop: cfopDevolucao,
        quantidade_comercial: itP.quantidade,
        quantidade_tributavel: itP.quantidade,
        valor_unitario_comercial: itP.preco_unitario,
        valor_unitario_tributavel: itP.preco_unitario,
        unidade_comercial: 'UN',
        unidade_tributavel: 'UN',
        valor_bruto: itP.subtotal,
        valor_desconto: round2(Number(itP.valor_desconto) || 0),
        codigo_ncm: itP.ncm,
        inclui_no_total: 1,
        icms_origem: 0,
        icms_situacao_tributaria: '102',
        pis_situacao_tributaria: '07',
        cofins_situacao_tributaria: '07',
      }
      console.log(
        '[route_fiscal_devolucao][NCM] item ' +
          (p + 1) +
          ' "' +
          String(itemObj.descricao || '') +
          '" -> codigo_ncm=' +
          String(itemObj.codigo_ncm || '(vazio)'),
      )
      itemsNfe.push(itemObj)
    }

    const consumidorFinal = tipoContrib === 'contribuinte' ? 0 : 1
    const localDestino = isInterestadual ? 2 : 1
    const refDev = 'DEV' + invDev.id
    const infoComplementar =
      'Devolução de mercadoria (' +
      (modo === 'integral' ? 'integral' : 'parcial') +
      ') referente à NF-e ' +
      invoice.getString('numero') +
      ', chave de acesso ' +
      chaveOriginal +
      '. Finalidade: 4 (Devolução/Retorno).'

    const payload = {
      natureza_operacao: 'Devolucao de mercadoria',
      data_emissao: getSaoPauloIsoDateTime(),
      tipo_documento: 1,
      local_destino: localDestino,
      finalidade_emissao: 4,
      consumidor_final: consumidorFinal,
      presenca_comprador: 9,
      cnpj_emitente: cleanDigits(fs.getString('empresa_cnpj') || '34324237000140'),
      inscricao_estadual_emitente: cleanDigits(fs.getString('empresa_ie') || '126453909116'),
      nome_emitente: fs.getString('empresa_razao_social') || 'RD ENGENHARIA E SEGURANCA LTDA',
      regime_tributario_emitente: 1,
      nome_destinatario: (cliente.getString('nome_razao') || 'Destinatário').substring(0, 115),
      logradouro_destinatario: (cliente.getString('logradouro') || 'Logradouro').substring(0, 125),
      numero_destinatario: cliente.getString('numero') || 'S/N',
      bairro_destinatario: cliente.getString('bairro') || 'Centro',
      municipio_destinatario: cliente.getString('cidade') || 'Sao Paulo',
      uf_destinatario: ufDestinatario || 'SP',
      cep_destinatario: cleanDigits(cliente.getString('cep')),
      valor_total: valorLiquidoDev,
      valor_produtos: valorLiquidoDev,
      modalidade_frete: 9,
      informacoes_adicionais_contribuinte: infoComplementar,
      formas_pagamento: [
        {
          forma_pagamento: '90',
          valor_pagamento: valorLiquidoDev,
        },
      ],
      items: itemsNfe,
      refNFe: chaveOriginal,
    }
    if (docCliente.length === 14) payload.cnpj_destinatario = docCliente
    else if (docCliente.length === 11) payload.cpf_destinatario = docCliente
    if (tipoContrib === 'contribuinte' && ieClienteClean) {
      payload.inscricao_estadual_destinatario = ieClienteClean
      payload.indicador_inscricao_estadual_destinatario = 1
    } else if (tipoContrib === 'isento') {
      payload.indicador_inscricao_estadual_destinatario = 2
    } else {
      payload.indicador_inscricao_estadual_destinatario = 9
    }
    if (numeroNfe > 0) {
      payload.numero = String(numeroNfe)
      payload.serie = String(serieNfe || '1')
    }

    const endpoint = '/v2/nfe?ref=' + encodeURIComponent(refDev)
    console.log('[DEVOLUCAO] POST Focus NF-e devolução:', baseUrl + endpoint)
    const res = $http.send({
      url: baseUrl + endpoint,
      method: 'POST',
      body: JSON.stringify(payload),
      headers: {
        Authorization: focusAuth,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'User-Agent': 'RD-Gestao-ERP/1.0 (FocusNFe NF-e Devolucao)',
      },
      timeout: 120,
    })
    const data = parseFocusBody(res)
    const focusStatus = String(
      data.status ||
        (res.status === 200 || res.status === 201 ? 'processando_autorizacao' : 'erro'),
    )
    console.log(
      '[DEVOLUCAO][FOCUS_RESPOSTA] ref=' +
        refDev +
        ' http=' +
        res.status +
        ' focus_status=' +
        focusStatus +
        (data.mensagem_sefaz ? ' motivo=' + String(data.mensagem_sefaz).substring(0, 200) : ''),
    )

    invDev.set('verificacao_status', refDev)
    if (data.numero) invDev.set('numero_nfe_oficial', String(data.numero))
    if (data.serie) invDev.set('serie_nfe_oficial', String(data.serie))
    if (data.url_danfe || data.caminho_pdf_nota_fiscal) {
      invDev.set('url_provedor', String(data.url_danfe || data.caminho_pdf_nota_fiscal))
    }

    // ---- Pós-resposta: autorizada | processando | erro ----
    if (focusStatus === 'autorizado') {
      aplicarAutorizacao(invDev, invoice, data)
      return e.json(200, {
        ok: true,
        status: 'autorizado',
        invoice_id: invDev.id,
        numero: numeroFinal,
        valor: valorLiquidoDev,
        message: 'Devolução AUTORIZADA pela SEFAZ. Estorno financeiro e de estoque aplicados.',
      })
    }
    if (
      focusStatus === 'erro' ||
      focusStatus === 'erro_autorizacao' ||
      focusStatus === 'reprovado'
    ) {
      const msgErro = formatFocusError(data, 'Devolução rejeitada pelo provedor/SEFAZ.')
      invDev.set('status_produto', 'Erro')
      var histErro = []
      try {
        var rawHE = invDev.getString('historico_status')
        if (rawHE) histErro.push.apply(histErro, JSON.parse(rawHE))
      } catch (_) {}
      if (!Array.isArray(histErro)) histErro = []
      histErro.unshift({
        data: new Date().toISOString(),
        status_anterior: 'Pendente',
        novo_status: 'Erro',
        motivo: '[Devolução] ' + msgErro,
        tem_erro: true,
      })
      invDev.set('historico_status', JSON.stringify(histErro.slice(0, 30)))
      $app.save(invDev)
      return e.json(422, {
        ok: false,
        status: 'erro',
        error: msgErro,
        invoice_id: invDev.id,
        numero: numeroFinal,
      })
    }
    // processando_autorizacao e demais estados: pendência (202, painel amarelo no frontend)
    var histPend = []
    try {
      var rawHP = invDev.getString('historico_status')
      if (rawHP) histPend.push.apply(histPend, JSON.parse(rawHP))
    } catch (_) {}
    if (!Array.isArray(histPend)) histPend = []
    histPend.unshift({
      data: new Date().toISOString(),
      status_anterior: 'Pendente',
      novo_status: 'Pendente',
      motivo:
        '[Devolução] Enviada à Focus NFe — processando autorização (status ' + focusStatus + ').',
    })
    invDev.set('historico_status', JSON.stringify(histPend.slice(0, 30)))
    $app.save(invDev)
    return e.json(202, {
      ok: true,
      status: focusStatus || 'processando_autorizacao',
      pendencia: true,
      invoice_id: invDev.id,
      numero: numeroFinal,
      valor: valorLiquidoDev,
      message: 'Devolução enviada à SEFAZ e em processamento. Acompanhe pela consulta.',
    })

    // =========================================================
    // Aplicação dos ESTORNOS quando a devolução é autorizada
    // (financeiro: recebivel negativo vinculado à fatura original;
    //  estoque: stock_movements entrada 'ajuste' por item)
    // =========================================================
    function aplicarAutorizacao(invDevRec, invoiceOrig, focusData) {
      const colInvoices2 = $app.findCollectionByNameOrId('invoices')

      // 1) Fatura de devolução vira Emitida/Autorizada
      invDevRec.set('status', 'Emitida')
      invDevRec.set('status_produto', 'Autorizada')
      if (focusData && focusData.numero)
        invDevRec.set('numero_nfe_oficial', String(focusData.numero))
      if (focusData && focusData.serie) invDevRec.set('serie_nfe_oficial', String(focusData.serie))
      if (focusData && (focusData.url_danfe || focusData.caminho_pdf_nota_fiscal)) {
        invDevRec.set(
          'url_provedor',
          String(focusData.url_danfe || focusData.caminho_pdf_nota_fiscal),
        )
      }
      const histAut = []
      try {
        var rawHA = invDevRec.getString('historico_status')
        if (rawHA) histAut.push.apply(histAut, JSON.parse(rawHA))
      } catch (_) {}
      if (!Array.isArray(histAut)) histAut = []
      histAut.unshift({
        data: new Date().toISOString(),
        status_anterior: 'Pendente',
        novo_status: 'Autorizada',
        motivo:
          '[Devolução] NF-e de devolução AUTORIZADA. Estorno financeiro e de estoque aplicados à fatura original ' +
          invoiceOrig.getString('numero') +
          '.',
      })
      invDevRec.set('historico_status', JSON.stringify(histAut.slice(0, 30)))
      $app.save(invDevRec)

      // Avanço da numeração oficial (autorização comprovada)
      try {
        const fsUpd = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
        if (fsUpd && focusData && focusData.numero) {
          const numInt = parseInt(focusData.numero, 10)
          if (numInt > (fsUpd.getInt('ultimo_numero_nfe_autorizado') || 0)) {
            fsUpd.set('ultimo_numero_nfe_autorizado', numInt)
            $app.save(fsUpd)
          }
        }
      } catch (_) {}

      const valorDev = round2(invDevRec.getFloat('valor') || 0)
      const numeroDev = invDevRec.getString('numero') || ''

      // 2) ESTORNO FINANCEIRO: recebivel negativo vinculado à fatura original
      try {
        const numeroEstornoBase = invoiceOrig.getString('numero') + '-ESTORNO'
        let numeroEstorno = numeroEstornoBase
        for (let sfx = 2; sfx <= 20; sfx++) {
          const dup = $app.findRecordsByFilter('invoices', `numero = "${numeroEstorno}"`, '', 1, 0)
          if (!dup || dup.length === 0) break
          numeroEstorno = numeroEstornoBase + '-' + sfx
        }
        const recEstorno = $app.newRecord(colInvoices2)
        recEstorno.set('numero', numeroEstorno)
        recEstorno.set('cliente', invoiceOrig.getString('cliente'))
        recEstorno.set('tipo', 'produto')
        recEstorno.set('data_emissao', new Date().toISOString())
        recEstorno.set('status', 'Emitida')
        recEstorno.set('valor', -Math.abs(valorDev))
        recEstorno.set('valor_produtos', -Math.abs(valorDev))
        recEstorno.set('provedor', 'manual')
        recEstorno.set('fatura_pai', invoiceOrig.id)
        recEstorno.set('nota_divisao', 'unica')
        recEstorno.set('tipo_documento_financeiro', 'recebivel')
        recEstorno.set(
          'observacoes',
          'Estorno financeiro da devolução ' +
            numeroDev +
            ' (NF-e original ' +
            invoiceOrig.getString('numero') +
            ', chave ' +
            (invDevRec.getString('observacoes') || '').substring(0, 120) +
            ')',
        )
        $app.save(recEstorno)
        console.log(
          '[DEVOLUCAO][ESTORNO] financeiro: recebivel ' +
            numeroEstorno +
            ' (R$ -' +
            Math.abs(valorDev).toFixed(2) +
            ') vinculado à fatura original ' +
            invoiceOrig.getString('numero'),
        )
      } catch (errFin) {
        console.warn('[DEVOLUCAO][ESTORNO] falha no estorno financeiro:', errFin)
      }

      // 3) ESTORNO DE ESTOQUE: devolve as quantidades (entrada 'ajuste')
      try {
        const itensDev = $app.findRecordsByFilter(
          'invoice_items',
          `fatura = "${invDevRec.id}"`,
          'created',
          100,
          0,
        )
        const colMov = $app.findCollectionByNameOrId('stock_movements')
        for (let m = 0; m < itensDev.length; m++) {
          const itM = itensDev[m]
          const prodId = itM.getString('produto')
          const qtd = itM.getFloat('quantidade') || 0
          if (!prodId || qtd <= 0) continue
          let prodRec = null
          try {
            prodRec = $app.findFirstRecordByData('products', 'id', prodId)
          } catch (_) {}
          if (prodRec && prodRec.getBool('nao_movimentar_estoque')) continue
          const mov = $app.newRecord(colMov)
          mov.set('produto', prodId)
          mov.set('tipo', 'entrada')
          mov.set('quantidade', qtd)
          mov.set('motivo', 'ajuste')
          mov.set('data', new Date().toISOString().replace('T', ' ') + '.000Z')
          mov.set('usuario', e.auth ? e.auth.id : '')
          mov.set(
            'observacoes',
            'Estorno de estoque — devolução NF-e ' +
              numeroDev +
              ' (original ' +
              invoiceOrig.getString('numero') +
              ')',
          )
          $app.save(mov)
          console.log(
            '[DEVOLUCAO][ESTORNO] estoque: +' +
              qtd +
              ' do produto ' +
              (prodRec ? prodRec.getString('nome') : prodId) +
              ' (entrada ajuste pela devolução ' +
              numeroDev +
              ')',
          )
        }
      } catch (errEst) {
        console.warn('[DEVOLUCAO][ESTORNO] falha no estorno de estoque:', errEst)
      }
      // registra estorno também na fatura original
      try {
        var histOrig = []
        try {
          var rawHO = invoiceOrig.getString('historico_status')
          if (rawHO) histOrig.push.apply(histOrig, JSON.parse(rawHO))
        } catch (_) {}
        if (!Array.isArray(histOrig)) histOrig = []
        histOrig.unshift({
          data: new Date().toISOString(),
          status_anterior: invoiceOrig.getString('status'),
          novo_status: invoiceOrig.getString('status'),
          motivo:
            '[Devolução] Devolução ' +
            numeroDev +
            ' autorizada — estorno financeiro (R$ -' +
            Math.abs(valorDev).toFixed(2) +
            ') e de estoque aplicados.',
        })
        invoiceOrig.set('historico_status', JSON.stringify(histOrig.slice(0, 30)))
        $app.save(invoiceOrig)
      } catch (_) {}
    }
  } catch (errGeral) {
    console.error('[DEVOLUCAO] erro geral na rota de devolução:', errGeral)
    return e.json(500, {
      ok: false,
      error:
        'Falha interna na devolução: ' +
        String(errGeral && errGeral.message ? errGeral.message : errGeral),
    })
  }
})

// ==========================================================================
// CONSULTA da devolução pendente: consulta a Focus pelo ref DEV<id> e, ao
// autorizar, aplica os estornos (mesma função de pós-resposta da emissão).
// POST /backend/v1/fiscal/devolucao/consulta  { invoice_id }
// ==========================================================================
routerAdd('POST', '/backend/v1/fiscal/devolucao/consulta', (e) => {
  if (!e.auth) {
    return e.json(401, { ok: false, error: 'Autenticação necessária.' })
  }
  function encodeBase64(str) {
    if (typeof btoa === 'function') return btoa(str)
    if (typeof Buffer !== 'undefined') return Buffer.from(str).toString('base64')
    return str
  }
  function parseFocusBody(res) {
    let data = {}
    try {
      if (res.json && typeof res.json === 'object') data = res.json
      else data = JSON.parse(res.body || '{}')
    } catch (_) {
      data = {}
    }
    if (!data || typeof data !== 'object') data = {}
    return data
  }
  try {
    const body = e.requestInfo().body || {}
    const invoiceId = String(body.invoice_id || '').trim()
    if (!invoiceId)
      return e.json(400, { ok: false, error: 'ID da fatura de devolução é obrigatório.' })

    let invDev = null
    try {
      invDev = $app.findFirstRecordByData('invoices', 'id', invoiceId)
    } catch (_) {}
    if (!invDev) return e.json(404, { ok: false, error: 'Fatura de devolução não encontrada.' })
    if (invDev.getString('status_produto') === 'Autorizada') {
      return e.json(200, { ok: true, status: 'autorizado', finalizado: true })
    }

    const refDev = invDev.getString('verificacao_status') || ''
    if (!refDev || refDev.indexOf('DEV') !== 0) {
      return e.json(400, {
        ok: false,
        error: 'Fatura não possui referência de devolução (ref) gravada.',
      })
    }

    let fs = null
    try {
      fs = $app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (_) {}
    if (!fs) return e.json(400, { ok: false, error: 'Configurações fiscais não encontradas.' })
    const ambienteNorm = String(fs.getString('ambiente') || 'homologacao')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
    const isProducao = ambienteNorm === 'producao'
    const token = isProducao
      ? (fs.getString('token_producao_focus') || '').trim()
      : (fs.getString('token_homologacao_focus') || '').trim()
    if (!token) return e.json(400, { ok: false, error: 'Token da Focus NFe não configurado.' })
    const baseUrl = isProducao
      ? 'https://api.focusnfe.com.br'
      : 'https://homologacao.focusnfe.com.br'

    const res = $http.send({
      url: baseUrl + '/v2/nfe/' + encodeURIComponent(refDev),
      method: 'GET',
      headers: {
        Authorization: 'Basic ' + encodeBase64(token + ':'),
        Accept: 'application/json',
      },
      timeout: 60,
    })
    const data = parseFocusBody(res)
    const focusStatus = String(data.status || 'desconhecido')
    console.log(
      '[DEVOLUCAO][FOCUS_RESPOSTA] consulta ref=' +
        refDev +
        ' http=' +
        res.status +
        ' focus_status=' +
        focusStatus,
    )

    if (focusStatus === 'autorizado') {
      let invoiceOrig = null
      try {
        invoiceOrig = $app.findFirstRecordByData('invoices', 'id', invDev.getString('fatura_pai'))
      } catch (_) {}
      if (!invoiceOrig) {
        return e.json(422, { ok: false, error: 'Fatura original da devolução não encontrada.' })
      }
      invDev.set('verificacao_status', refDev)
      // reaproveita a aplicação de estornos replicando o fluxo de autorização
      invDev.set('status', 'Emitida')
      invDev.set('status_produto', 'Autorizada')
      if (data.numero) invDev.set('numero_nfe_oficial', String(data.numero))
      if (data.serie) invDev.set('serie_nfe_oficial', String(data.serie))
      if (data.url_danfe || data.caminho_pdf_nota_fiscal) {
        invDev.set('url_provedor', String(data.url_danfe || data.caminho_pdf_nota_fiscal))
      }
      var histAut = []
      try {
        var rawHA = invDev.getString('historico_status')
        if (rawHA) histAut.push.apply(histAut, JSON.parse(rawHA))
      } catch (_) {}
      if (!Array.isArray(histAut)) histAut = []
      histAut.unshift({
        data: new Date().toISOString(),
        status_anterior: 'Pendente',
        novo_status: 'Autorizada',
        motivo: '[Devolução] NF-e de devolução AUTORIZADA (consulta). Estornos aplicados.',
      })
      invDev.set('historico_status', JSON.stringify(histAut.slice(0, 30)))
      $app.save(invDev)

      const valorDev = invDev.getFloat('valor') || 0
      const numeroDev = invDev.getString('numero') || ''
      // Estorno financeiro (recebivel negativo)
      try {
        const colInvoices2 = $app.findCollectionByNameOrId('invoices')
        const numeroEstornoBase = invoiceOrig.getString('numero') + '-ESTORNO'
        let numeroEstorno = numeroEstornoBase
        for (let sfx = 2; sfx <= 20; sfx++) {
          const dup = $app.findRecordsByFilter('invoices', `numero = "${numeroEstorno}"`, '', 1, 0)
          if (!dup || dup.length === 0) break
          numeroEstorno = numeroEstornoBase + '-' + sfx
        }
        const recEstorno = $app.newRecord(colInvoices2)
        recEstorno.set('numero', numeroEstorno)
        recEstorno.set('cliente', invoiceOrig.getString('cliente'))
        recEstorno.set('tipo', 'produto')
        recEstorno.set('data_emissao', new Date().toISOString().replace('T', ' ') + '.000Z')
        recEstorno.set('status', 'Emitida')
        recEstorno.set('valor', -Math.abs(valorDev))
        recEstorno.set('valor_produtos', -Math.abs(valorDev))
        recEstorno.set('provedor', 'manual')
        recEstorno.set('fatura_pai', invoiceOrig.id)
        recEstorno.set('nota_divisao', 'unica')
        recEstorno.set('tipo_documento_financeiro', 'recebivel')
        recEstorno.set(
          'observacoes',
          'Estorno financeiro da devolução ' +
            numeroDev +
            ' (NF-e original ' +
            invoiceOrig.getString('numero') +
            ')',
        )
        $app.save(recEstorno)
        console.log(
          '[DEVOLUCAO][ESTORNO] financeiro: recebivel ' +
            numeroEstorno +
            ' (R$ -' +
            Math.abs(valorDev).toFixed(2) +
            ')',
        )
      } catch (errFin2) {
        console.warn('[DEVOLUCAO][ESTORNO] falha no estorno financeiro (consulta):', errFin2)
      }
      // Estorno de estoque
      try {
        const itensDev = $app.findRecordsByFilter(
          'invoice_items',
          `fatura = "${invDev.id}"`,
          'created',
          100,
          0,
        )
        const colMov = $app.findCollectionByNameOrId('stock_movements')
        for (let m = 0; m < itensDev.length; m++) {
          const itM = itensDev[m]
          const prodId = itM.getString('produto')
          const qtd = itM.getFloat('quantidade') || 0
          if (!prodId || qtd <= 0) continue
          let prodRec = null
          try {
            prodRec = $app.findFirstRecordByData('products', 'id', prodId)
          } catch (_) {}
          if (prodRec && prodRec.getBool('nao_movimentar_estoque')) continue
          const mov = $app.newRecord(colMov)
          mov.set('produto', prodId)
          mov.set('tipo', 'entrada')
          mov.set('quantidade', qtd)
          mov.set('motivo', 'ajuste')
          mov.set('data', new Date().toISOString().replace('T', ' ') + '.000Z')
          mov.set('usuario', e.auth ? e.auth.id : '')
          mov.set(
            'observacoes',
            'Estorno de estoque — devolução NF-e ' +
              numeroDev +
              ' (original ' +
              invoiceOrig.getString('numero') +
              ')',
          )
          $app.save(mov)
          console.log('[DEVOLUCAO][ESTORNO] estoque: +' + qtd + ' produto ' + prodId)
        }
      } catch (errEst2) {
        console.warn('[DEVOLUCAO][ESTORNO] falha no estorno de estoque (consulta):', errEst2)
      }
      return e.json(200, { ok: true, status: 'autorizado', finalizado: true })
    }

    if (
      focusStatus === 'erro' ||
      focusStatus === 'erro_autorizacao' ||
      focusStatus === 'reprovado'
    ) {
      invDev.set('status_produto', 'Erro')
      var histErro = []
      try {
        var rawHE = invDev.getString('historico_status')
        if (rawHE) histErro.push.apply(histErro, JSON.parse(rawHE))
      } catch (_) {}
      if (!Array.isArray(histErro)) histErro = []
      histErro.unshift({
        data: new Date().toISOString(),
        status_anterior: 'Pendente',
        novo_status: 'Erro',
        motivo:
          '[Devolução] Rejeitada: ' +
          String(data.mensagem_sefaz || data.mensagem || data.error || 'erro desconhecido'),
        tem_erro: true,
      })
      invDev.set('historico_status', JSON.stringify(histErro.slice(0, 30)))
      $app.save(invDev)
      return e.json(422, { ok: false, status: 'erro', error: 'Devolução rejeitada pela SEFAZ.' })
    }

    return e.json(202, { ok: true, status: focusStatus, pendencia: true })
  } catch (errC) {
    console.error('[DEVOLUCAO] erro na consulta de devolução:', errC)
    return e.json(500, { ok: false, error: 'Falha na consulta da devolução.' })
  }
})
