// pocketbase/hooks/route_fiscal_espelho.js
// ENDPOINT DO ESPELHO DE CONFERÊNCIA PRÉ-EMISSÃO (v0.0.1155)
// POST /backend/v1/fiscal/espelho
//
// REGRA PERMANENTE DO USUÁRIO (incidente de 6 dias de emissões erradas):
// antes de autorizar qualquer emissão, o sistema mostra o espelho COMPLETO da nota,
// campo a campo, com os valores EXATAMENTE como serão transmitidos ao provedor.
// Este endpoint MONTA e RETORNA os dados do espelho — e NUNCA:
//   - chama o provedor Focus (nenhuma chamada HTTP externa neste arquivo);
//   - reserva/consome numeração de DPS/RPS (nenhuma escrita em fiscal_settings);
//   - altera a fatura (nenhum app.save() aqui).
// Arquivo NOVO: a rota de emissão real (route_provider_emit.js) fica byte a byte
// intocada — regressão zero garantida por construção.
//
// Modelo de dados real (provado por consulta no banco, fatura REC-170 da proposta
// 436/26): a fatura-MÃE (nota_divisao='mae') carrega valor_produtos/valor_servicos
// JÁ LÍQUIDOS (soma dos dois = valor total devido) e TODOS os itens com subtotal
// CHEIO; as faturas-FILHAS desdobradas (desdobrada_produto / desdobrada_servico)
// carregam valor_desconto PRÓPRIO de cada bloco (REC-170: PROD 4.927,90 / SRV
// 2.309,00; a mãe leva a soma 7.236,90).
//
// Valores de prova (REC-170): NF-e 97.130,16 (98.558,06 − 4.927,90 de desconto 5%
// + 3.500,00 de frete) · NFS-e 20.780,97 (23.089,97 − 2.309,00 de 10%) · fatura
// 117.911,13 · duplicatas 40% sinal 47.164,45 + 3× 23.582,23.

routerAdd('POST', '/backend/v1/fiscal/espelho', (e) => {
  const auth = e.auth
  if (!auth || !auth.id) {
    return e.json(401, { error: 'Não autenticado' })
  }

  let body = {}
  try {
    body = e.requestInfo().body || {}
  } catch (errBody) {
    body = {}
  }
  const invoiceId = String(body.invoice_id || body.fatura_id || '').trim()
  if (!invoiceId) {
    return e.json(400, { error: 'invoice_id é obrigatório' })
  }

  let invoice = null
  try {
    invoice = e.app.findRecordById('invoices', invoiceId)
  } catch (errInv) {
    return e.json(404, { error: 'Fatura não encontrada: ' + invoiceId })
  }
  if (!invoice) {
    return e.json(404, { error: 'Fatura não encontrada' })
  }

  function num(v, def) {
    const n = Number(v)
    return isFinite(n) ? n : def || 0
  }
  function str(v, def) {
    if (v === null || v === undefined) return def || ''
    return String(v)
  }
  function round2(n) {
    return Math.round((Number(n) || 0) * 100) / 100
  }
  function jsonField(rec, name, def) {
    try {
      const raw = rec.get(name)
      if (raw === null || raw === undefined || raw === '') return def
      if (typeof raw === 'string') {
        const parsed = JSON.parse(raw)
        return parsed === null ? def : parsed
      }
      return raw
    } catch (err) {
      return def
    }
  }

  // ------------------------------------------------------------------
  // Cabeçalho da fatura
  // ------------------------------------------------------------------
  const valorProdutosLiquido = num(invoice.get('valor_produtos'))
  const valorServicosLiquido = num(invoice.get('valor_servicos'))
  const valorDescontoCabecalho = num(invoice.get('valor_desconto'))
  const valorFrete = num(invoice.get('valor_frete'))
  const valorTotalFatura = num(invoice.get('valor'))
  const notaDivisao = str(invoice.get('nota_divisao'))
  const isBipartida = valorProdutosLiquido > 0 && valorServicosLiquido > 0

  // Bipartida: blocos JÁ líquidos, total devido = soma dos blocos (não re-subtrai
  // desconto). Caso contrário: o total gravado da fatura manda.
  const totalDevido = isBipartida
    ? round2(valorProdutosLiquido + valorServicosLiquido)
    : round2(valorTotalFatura > 0 ? valorTotalFatura : valorProdutosLiquido + valorServicosLiquido)

  // ------------------------------------------------------------------
  // Duplicatas — preferência: duplicatas_json; fallback: recebíveis (fatura_pai)
  // ------------------------------------------------------------------
  let duplicatas = []
  const dupRaw = jsonField(invoice, 'duplicatas_json', null)
  if (Array.isArray(dupRaw) && dupRaw.length > 0) {
    for (let p = 0; p < dupRaw.length; p++) {
      const par = dupRaw[p] || {}
      duplicatas.push({
        numero: str(par.numero, String(p + 1)),
        vencimento: str(par.data_vencimento || par.vencimento, ''),
        valor: round2(par.valor),
      })
    }
  } else {
    // Fatura bipartida sem duplicatas_json no cabeçalho: somar os recebíveis
    // das faturas-filha (tipo_documento_financeiro='recebivel', fatura_pai aponta
    // para a desdobrada) por parcela_numero — mesma origem da baixa.
    try {
      const recebiveis = e.app.findRecordsByFilter(
        'invoices',
        "fatura_pai = {:id} && tipo_documento_financeiro = 'recebivel' && status != 'Cancelada'",
        'parcela_numero',
        50,
        0,
        { id: invoiceId },
      )
      const porParcela = {}
      for (let r = 0; r < recebiveis.length; r++) {
        const rec = recebiveis[r]
        const pn = num(rec.get('parcela_numero'), 0)
        const key = String(pn)
        if (!porParcela[key]) {
          porParcela[key] = {
            numero: str(pn, '0'),
            vencimento: str(rec.get('data_vencimento'), '').slice(0, 10),
            valor: 0,
          }
        }
        porParcela[key].valor = round2(porParcela[key].valor + num(rec.get('valor')))
      }
      const keys = Object.keys(porParcela).sort(function (a, b) {
        return Number(a) - Number(b)
      })
      for (let k = 0; k < keys.length; k++) {
        const d = porParcela[keys[k]]
        duplicatas.push({
          numero: d.numero === '0' ? String(k + 1) : d.numero,
          vencimento: d.vencimento,
          valor: round2(d.valor),
        })
      }
    } catch (errRec) {
      duplicatas = []
    }
  }

  // ------------------------------------------------------------------
  // Itens da fatura (invoice_items.fatura)
  // ------------------------------------------------------------------
  let itensRaw = []
  try {
    itensRaw = e.app.findRecordsByFilter('invoice_items', 'fatura = {:id}', 'created', 500, 0, {
      id: invoiceId,
    })
  } catch (errItens) {
    itensRaw = []
  }

  const itensJson = []
  for (let k = 0; k < itensRaw.length; k++) {
    const it = itensRaw[k]
    const item = {
      id: it.id,
      descricao: str(it.get('nome_item')),
      quantidade: num(it.get('quantidade')),
      valorUnitario: num(it.get('preco_unitario')),
      total: num(it.get('subtotal')),
      tipo: '',
      ncm: str(it.get('ncm')),
      cfop: str(it.get('cfop')),
      cst: str(it.get('codigo_emissao')),
      lc116: str(it.get('lc116')),
      cnae: str(it.get('cnae')),
      codigoMunicipal: str(it.get('codigo_municipal')),
      aliquotaIcms: num(it.get('aliquota_icms')),
      aliquotaIpi: num(it.get('aliquota_ipi')),
      valorDescontoItem: num(it.get('valor_desconto')),
    }
    // Tipo do item: presença de NCM ⇒ produto; presença de LC116/código municipal
    // ⇒ serviço (mesma dicotomia da montagem de emissão).
    if (item.ncm && !item.lc116) item.tipo = 'produto'
    else if (item.lc116 || item.codigoMunicipal) item.tipo = 'servico'
    else item.tipo = 'produto'
    itensJson.push(item)
  }

  const itensProduto = itensJson.filter(function (i) {
    return i.tipo === 'produto'
  })
  const itensServico = itensJson.filter(function (i) {
    return i.tipo === 'servico'
  })

  // ------------------------------------------------------------------
  // Emitente (fiscal_settings) e Destinatário/Tomador (customer)
  // ------------------------------------------------------------------
  let fs = null
  try {
    fs = e.app.findFirstRecordByFilter('fiscal_settings', 'singleton_key != ""')
  } catch (errFs) {
    fs = null
  }
  const emitente = fs
    ? {
        cnpj: str(fs.get('empresa_cnpj')),
        razaoSocial: str(fs.get('empresa_razao_social')),
        inscricaoEstadual: str(fs.get('empresa_ie')),
        inscricaoMunicipal: str(fs.get('empresa_im')),
        regime: str(fs.get('regime_tributario')),
        aliquotaSimplesEfetiva: num(fs.get('simples_aliquota_efetiva')),
        regApTribSN: 2,
        // regApTribSNObservacao é atribuído ABAIXO (após cliente/enderecoExecucao
        // serem carregados — o rótulo depende do município de incidência).
      }
    : {}

  const clienteId = str(invoice.get('cliente'), '')
  let cliente = null
  try {
    cliente = e.app.findRecordById('customers', clienteId)
  } catch (errCli) {
    cliente = null
  }
  const enderecoExecucaoId = str(invoice.get('endereco_execucao'), '')
  let enderecoExecucao = null
  if (enderecoExecucaoId) {
    try {
      enderecoExecucao = e.app.findRecordById('client_addresses', enderecoExecucaoId)
    } catch (errEnd) {
      enderecoExecucao = null
    }
  }

  // PONTO 2 (30/12): o rótulo do regime só cita "Salvador" quando o município de
  // incidência da nota é Salvador (IBGE 2927408); em outra cidade, o mesmo texto
  // sem o nome da cidade. Cosmético — regApTribSN=2 continua em TODOS os casos.
  const __munIncidEspelho = String(
    (enderecoExecucao
      ? enderecoExecucao.get('codigo_municipio_ibge')
      : cliente
        ? cliente.get('codigo_municipio_ibge')
        : '') || '',
  ).trim()
  const __isSalvadorEspelho = __munIncidEspelho === '2927408'
  const regApTribSNObservacaoEspelho =
    'regApTribSN=2 (ISS ' +
    (__isSalvadorEspelho ? 'Salvador ' : '') +
    'FORA do DAS — LC 116 art.3º + LC 123 art.21 §4º, decisão 21/12)'
  if (emitente && typeof emitente === 'object') {
    emitente.regApTribSNObservacao = regApTribSNObservacaoEspelho
  }

  const destinatario = cliente
    ? {
        nome: str(cliente.get('nome_razao')),
        documento: str(cliente.get('documento')),
        tipo: str(cliente.get('tipo')),
        inscricaoEstadual: str(cliente.get('inscricao_estadual')),
        logradouro: str(cliente.get('logradouro')),
        numero: str(cliente.get('numero')),
        complemento: str(cliente.get('complemento')),
        bairro: str(cliente.get('bairro')),
        cep: str(cliente.get('cep')),
        cidade: str(cliente.get('cidade')),
        uf: str(cliente.get('uf')),
        municipioIbge: str(cliente.get('codigo_municipio_ibge')),
        // Município da prestação: endereço de execução da fatura quando houver.
        municipioPrestacaoIbge: enderecoExecucao
          ? str(enderecoExecucao.get('codigo_municipio_ibge'))
          : str(cliente.get('codigo_municipio_ibge')),
        municipioPrestacaoCidade: enderecoExecucao
          ? str(enderecoExecucao.get('cidade'))
          : str(cliente.get('cidade')),
        regimeTomador: str(cliente.get('regime_tributario_tomador')),
        tipoContribuinteIcms: str(cliente.get('tipo_contribuinte_icms')),
      }
    : {}

  // ------------------------------------------------------------------
  // Rateio do desconto por item (vDesc) — regra v0.0.1149: o desconto sai
  // por item; o último item absorve o resíduo de arredondamento.
  // ------------------------------------------------------------------
  function ratearDesconto(lista, base, desconto) {
    if (desconto <= 0 || base <= 0 || lista.length === 0) {
      return lista.map(function (i) {
        const c = Object.assign({}, i)
        c.vDesc = 0
        return c
      })
    }
    const saida = []
    let somaRateada = 0
    for (let j = 0; j < lista.length; j++) {
      const c = Object.assign({}, lista[j])
      if (j === lista.length - 1) {
        c.vDesc = round2(desconto - somaRateada)
      } else {
        c.vDesc = round2(desconto * (lista[j].total / base))
        somaRateada = round2(somaRateada + c.vDesc)
      }
      saida.push(c)
    }
    return saida
  }

  // ------------------------------------------------------------------
  // Bloco NF-e (materiais)
  // ------------------------------------------------------------------
  function montarBlocoNfe() {
    if (valorProdutosLiquido <= 0 && itensProduto.length === 0) return null
    const somaItensCheios = round2(
      itensProduto.reduce(function (a, i) {
        return a + i.total
      }, 0),
    )
    const descontoLadoProduto = isBipartida ? round2(somaItensCheios - valorProdutosLiquido) : 0
    const itensComVdesc = ratearDesconto(itensProduto, somaItensCheios, descontoLadoProduto)
    const somaVdesc = round2(
      itensComVdesc.reduce(function (a, i) {
        return a + i.vDesc
      }, 0),
    )
    const totalNota = round2(valorProdutosLiquido + valorFrete)
    return {
      tipo: 'NF-e',
      modelo: '55 (DANFE)',
      faturaOrigem: notaDivisao === 'mae' ? str(invoice.get('numero')) : str(invoice.get('numero')),
      cabecalho: {
        naturezaOperacao: 'Venda de produtos (fabricação própria)',
        numeroNfeOficial: str(invoice.get('numero_nfe_oficial')),
        serieNfeOficial: str(invoice.get('serie_nfe_oficial')),
      },
      emitente: emitente,
      destinatario: destinatario,
      itens: itensComVdesc.map(function (i) {
        return {
          descricao: i.descricao,
          unidade: 'UN',
          quantidade: i.quantidade,
          valorUnitario: i.valorUnitario,
          total: i.total,
          vDesc: i.vDesc,
          ncm: i.ncm,
          cfop: i.cfop,
          cst: i.cst,
          aliquotaIcms: i.aliquotaIcms,
          aliquotaIpi: i.aliquotaIpi,
        }
      }),
      totais: {
        somaItensCheios: somaItensCheios,
        valorDesconto: somaVdesc,
        valorFrete: round2(valorFrete),
        totalNota: totalNota,
        notaInternas:
          'Bipartida: valor_produtos JÁ é líquido (desconto já embutido). Total da nota = líquido + frete. Desconto sai por item (vDesc), nunca como campo de topo (v0.0.1149).',
      },
      conferencia: {
        formula:
          'Total da NF-e = Σ(subtotal) − Σ(vDesc) + frete = valor_produtos (líquido) + frete',
        conferido: round2(somaItensCheios - somaVdesc + valorFrete) === totalNota,
        diferenca: round2(somaItensCheios - somaVdesc + valorFrete - totalNota),
      },
    }
  }

  // ------------------------------------------------------------------
  // Bloco NFS-e (serviços)
  // ------------------------------------------------------------------
  function montarBlocoNfse() {
    if (valorServicosLiquido <= 0 && itensServico.length === 0) return null
    const somaItens = round2(
      itensServico.reduce(function (a, i) {
        return a + i.total
      }, 0),
    )
    const descontoLadoServicoEmit = isBipartida ? round2(somaItens - valorServicosLiquido) : 0
    const totalNota = round2(valorServicosLiquido)
    return {
      tipo: 'NFS-e',
      modelo: 'DPS / NFS-e Nacional',
      faturaOrigem: str(invoice.get('numero')),
      cabecalho: {
        numeroDps: null,
        numeroDpsObservacao:
          'NÃO consumido na conferência — o espelho não reserva numeração de DPS/RPS',
        serie: str(invoice.get('serie_rps')),
        numeroRpsPrevisao: str(invoice.get('numero_rps')),
      },
      emitente: emitente,
      tomador: destinatario,
      itens: itensServico.map(function (i) {
        return {
          descricao: i.descricao,
          quantidade: i.quantidade,
          valorUnitario: i.valorUnitario,
          total: i.total,
          lc116: i.lc116,
          cnae: i.cnae,
          codigoMunicipal: i.codigoMunicipal,
        }
      }),
      totais: {
        somaItensCheios: somaItens,
        descontoLadoServicoEmit: descontoLadoServicoEmit,
        totalNota: totalNota,
        regime: 'regApTribSN=2 (ISS ' + (__isSalvadorEspelho ? 'Salvador ' : '') + 'FORA do DAS)',
      },
      conferencia: {
        formula:
          'Total da NFS-e = Σ(subtotal) − descontoLadoServicoEmit = valor_servicos (líquido)',
        conferido: round2(somaItens - descontoLadoServicoEmit) === totalNota,
        diferenca: round2(somaItens - descontoLadoServicoEmit - totalNota),
      },
    }
  }

  const blocoNfe = montarBlocoNfe()
  const blocoNfse = montarBlocoNfse()
  const notas = []
  if (blocoNfe) notas.push(blocoNfe)
  if (blocoNfse) notas.push(blocoNfse)

  return e.json(200, {
    invoice_id: invoiceId,
    numero_fatura: str(invoice.get('numero')),
    status_fatura: str(invoice.get('status')),
    is_bipartida: isBipartida,
    fatura: {
      valorProdutos: round2(valorProdutosLiquido),
      valorServicos: round2(valorServicosLiquido),
      valorDesconto: round2(valorDescontoCabecalho),
      valorFrete: round2(valorFrete),
      valorTotal: round2(valorTotalFatura),
      totalDevido: totalDevido,
      notaDivisao: notaDivisao,
    },
    duplicatas: duplicatas,
    notas: notas,
    aviso:
      'Espelho de conferência — nenhum número de DPS/RPS consumido, nenhuma transmissão ao provedor realizada.',
  })
})
