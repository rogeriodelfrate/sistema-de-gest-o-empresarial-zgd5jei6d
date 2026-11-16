// pocketbase/hooks/route_carta_isencao.js (v0.0.651)
// PROVA DE RENDERIZAÇÃO DA CARTA DE ISENÇÃO — regime tomador `orgao_publico_sem_retencao`.
//
// GET /backend/v1/fiscal/simulate-carta-isencao
//   ?customer_id=<id>          → simula a carta para UM cadastro de cliente
//   ?all_apms=1                → simula para TODOS os clientes com o regime
//                                orgao_publico_sem_retencao (órgãos públicos/APMs)
//   Opcional: ?data_emissao=YYYY-MM-DD (default: data corrente de São Paulo)
//
// A rota é de LEITURA: não cria, altera nem exclui registro; não chama a Focus NFe.
// Espelha a fonte ÚNICA de textos do gerador PDF do frontend
// (src/services/cartaIsencaoService.ts → buildCartaIsencaoTexto) campo a campo,
// para provar que a carta sai com os dados DA ESCOLA (nome, CNPJ, endereço,
// município) e a DATA correta — sem dado fixo de outra escola ou data congelada.
//
// Restrições respeitadas: nada do fluxo de emissão é tocado (tomador canônico,
// reserva atômica de RPS, guarda de conciliação, motor de natureza); nenhum
// mapeamento fiscal é alterado; nenhum registro é excluído.
routerAdd('GET', '/backend/v1/fiscal/simulate-carta-isencao', (e) => {
  try {
    // ===== Helpers de formatação (espelho exato do frontend) =====
    var MESES_PT = [
      'Janeiro',
      'Fevereiro',
      'Março',
      'Abril',
      'Maio',
      'Junho',
      'Julho',
      'Agosto',
      'Setembro',
      'Outubro',
      'Novembro',
      'Dezembro',
    ]

    // Data por extenso no padrão do modelo — resolve SEMPRE na timezone de
    // São Paulo (mesma função formatDataExtensoSaoPaulo do frontend).
    function __formatDataExtensoSaoPaulo(dateVal) {
      var d = new Date()
      if (dateVal) {
        var clean = String(dateVal).trim()
        var m = clean.match(/^(\d{4})-(\d{2})-(\d{2})/)
        if (m) {
          return (
            'São Paulo, ' +
            parseInt(m[3], 10) +
            ' de ' +
            MESES_PT[parseInt(m[2], 10) - 1] +
            ' de ' +
            parseInt(m[1], 10)
          )
        }
        var parsed = new Date(clean)
        if (!isNaN(parsed.getTime())) d = parsed
      }
      try {
        var fmt = new Intl.DateTimeFormat('pt-BR', {
          timeZone: 'America/Sao_Paulo',
          day: 'numeric',
          month: 'numeric',
          year: 'numeric',
        })
        var parts = fmt.formatToParts(d)
        var dia = '1'
        var mes = '1'
        var ano = String(d.getFullYear())
        for (var i = 0; i < parts.length; i++) {
          if (parts[i].type === 'day') dia = parts[i].value
          if (parts[i].type === 'month') mes = parts[i].value
          if (parts[i].type === 'year') ano = parts[i].value
        }
        return 'São Paulo, ' + dia + ' de ' + MESES_PT[(parseInt(mes, 10) - 1) % 12] + ' de ' + ano
      } catch (_) {
        return (
          'São Paulo, ' + d.getDate() + ' de ' + MESES_PT[d.getMonth()] + ' de ' + d.getFullYear()
        )
      }
    }

    function __formatEnderecoCliente(c) {
      if (!c) return ''
      var partes = []
      var logr = []
      if (c.get && c.get('logradouro')) logr.push(c.get('logradouro'))
      if (c.get && c.get('numero')) logr.push(c.get('numero'))
      if (logr.length) partes.push(logr.join(', '))
      if (c.get('complemento')) partes.push(c.get('complemento'))
      if (c.get('bairro')) partes.push(c.get('bairro'))
      var cidadeUf = []
      if (c.get('cidade')) cidadeUf.push(c.get('cidade'))
      if (c.get('uf')) cidadeUf.push(c.get('uf'))
      if (cidadeUf.length) partes.push(cidadeUf.join('/'))
      if (c.get('cep')) partes.push('CEP: ' + c.get('cep'))
      return partes.join(' - ')
    }

    // ===== Dados do EMITENTE (constantes da própria emitente — não variam entre tomadores).
    // Fonte canônica: company_settings (com fallback ao modelo oficial assinado).
    var EMITENTE_FALLBACK = {
      nome: 'R.D.E DE ALMEIDA ENGENHARIA & SEGURANÇA',
      cnpj: '34.324.237/0001-40',
      endereco: 'R ANTONIO DE SOUZA CAMPOS, 22 SALA 3',
    }
    var em = Object.assign({}, EMITENTE_FALLBACK)
    try {
      var cs = $app.findFirstRecordByData('company_settings', 'singleton_key', 'only')
      if (cs) {
        if (cs.getString('nome')) em.nome = cs.getString('nome')
        if (cs.getString('cnpj')) em.cnpj = cs.getString('cnpj')
        if (cs.getString('endereco')) em.endereco = cs.getString('endereco')
      }
    } catch (_) {}

    var SIGNATARIOS = {
      empresaCnpjLinha: 'CNPJ: 34.324.237/00001-40', // grafia original preservada do modelo
      contabilidade: 'NOBILIS ASSESSORIA CONTÁBIL',
      contador: 'ALEXANDRE GOMES MOREIRA CRC 1SP256327-O5',
    }

    var REGIME = 'orgao_publico_sem_retencao'

    // ===== Montagem da carta para um registro de cliente (Record) =====
    function __montarCartaParaCliente(rec, dataEmissaoParam) {
      var docLimpo = String(rec.getString('documento') || '').trim()
      var documentoTomador = ''
      if (docLimpo) {
        documentoTomador =
          docLimpo.replace(/\D/g, '').length === 11 ? 'CPF: ' + docLimpo : 'CNPJ: ' + docLimpo
      }
      var nomeTomador = String(rec.getString('nome_razao') || '').trim()
      var dataExtenso = __formatDataExtensoSaoPaulo(dataEmissaoParam)
      var paragrafo1 =
        em.nome +
        ', com sede ' +
        em.endereco +
        ', inscrita sob o CNPJ ' +
        em.cnpj +
        ' DECLARA à ' +
        nomeTomador +
        ', para fins de não retenção de 11% (onze por cento) do valor bruto da nota fiscal ou fatura de prestação de serviços, a que se refere o artigo 31 da Lei nº 8.212 de 1991, com redação dada pela Lei nº 11.933 de 1008, que é regularmente inscrita no Regime Especial Unificado de Arrecadação de Tributos e Contribuições devidos pelas Microempresas e Empresas de Pequeno Porte – Simples Nacional, de que trata o art. 12 da Lei Complementar nº 123, de 14 de dezembro de 2006, não sendo tributada na forma do Anexo IV da referida Lei e sim pelo ANEXO III.'
      var paragrafo2 =
        'O signatário é representante legal desta empresa, assumindo o compromisso de informar à pessoa jurídica pagadora, imediatamente, eventual desenquadramento da presente situação e está ciente de que a falsidade na prestação destas informações, sem prejuízo do disposto do art. 32 da Lei nº 9.430, de 1996, o sujeitará, juntamente com as demais pessoas que para ela concorrem às penalidades previstas na legislação criminal e tributária, relativas à falsidade ideológica (art. 299 do Código Penal) e ao crime contra ordem tributária (art. 1º da Lei nº 8.137, de 27 de dezembro de 1990).'
      return {
        customer_id: rec.id,
        regime_tributario_tomador: rec.getString('regime_tributario_tomador') || '',
        dataExtenso: dataExtenso,
        titulo: 'CARTA DE ISENÇÃO DE RETENÇÃO',
        subtitulo: 'NFS-e de Serviços — Simples Nacional (Anexo III)',
        destinatarioIntro: 'Ilmo.',
        nomeTomador: nomeTomador,
        documentoTomador: documentoTomador,
        enderecoTomador: __formatEnderecoCliente(rec),
        municipioIbge: rec.getString('codigo_municipio_ibge') || '',
        paragrafo1: paragrafo1,
        paragrafo2: paragrafo2,
        rodape: 'Carta de Isenção emitida em conformidade com o art. 31 da Lei nº 8.212/1991',
        assinatura1Nome: em.nome,
        assinatura1Cnpj: SIGNATARIOS.empresaCnpjLinha,
        assinatura2Nome: SIGNATARIOS.contabilidade,
        assinatura2Responsavel: SIGNATARIOS.contador,
        textoCompleto: [
          dataExtenso,
          '',
          'CARTA DE ISENÇÃO DE RETENÇÃO',
          'NFS-e de Serviços — Simples Nacional (Anexo III)',
          '',
          'Ilmo.',
          nomeTomador,
          documentoTomador,
          __formatEnderecoCliente(rec),
          '',
          paragrafo1,
          '',
          paragrafo2,
          '',
          '________________________________________',
          em.nome,
          SIGNATARIOS.empresaCnpjLinha,
          '',
          '________________________________________',
          SIGNATARIOS.contabilidade,
          SIGNATARIOS.contador,
        ].join('\n'),
      }
    }

    // ===== Seleção dos clientes =====
    var customerIdParam = e.requestInfo().query.customer_id
    var allApmsParam = e.requestInfo().query.all_apms
    var dataEmissaoParam = e.requestInfo().query.data_emissao
    var cartas = []
    var filtroUsado = ''

    if (customerIdParam) {
      filtroUsado = 'customer_id=' + customerIdParam
      var rec = null
      try {
        rec = $app.findRecordById('customers', customerIdParam)
      } catch (_) {}
      if (!rec) {
        return e.json(404, {
          ok: false,
          error: "Cliente '" + customerIdParam + "' não encontrado no banco de dados",
        })
      }
      cartas.push(__montarCartaParaCliente(rec, dataEmissaoParam))
    } else {
      filtroUsado = 'regime_tributario_tomador=' + REGIME
      var lista = []
      try {
        lista = $app.findRecordsByFilter(
          'customers',
          "regime_tributario_tomador = '" + REGIME + "'",
          'nome_razao',
          100,
          0,
        )
      } catch (_) {}
      for (var i = 0; i < lista.length; i++) {
        cartas.push(__montarCartaParaCliente(lista[i], dataEmissaoParam))
      }
    }

    // ===== Prova em log + resposta =====
    for (var j = 0; j < cartas.length; j++) {
      console.log('[PROVA_CARTA_ISENCAO] cliente=' + cartas[j].nomeTomador)
      console.log(
        '[PROVA_CARTA_ISENCAO] documento=' +
          cartas[j].documentoTomador +
          ' | ' +
          cartas[j].enderecoTomador,
      )
      console.log('[PROVA_CARTA_ISENCAO] data="' + cartas[j].dataExtenso + '"')
    }
    if (cartas.length === 0) {
      return e.json(200, {
        ok: true,
        filtro: filtroUsado,
        total: 0,
        cartas: [],
        aviso: 'Nenhum cliente com regime orgao_publico_sem_retencao encontrado',
      })
    }

    return e.json(200, {
      ok: true,
      filtro: filtroUsado,
      total: cartas.length,
      emitente: { nome: em.nome, cnpj: em.cnpj, endereco: em.endereco },
      data_referencia: __formatDataExtensoSaoPaulo(dataEmissaoParam),
      cartas: cartas,
    })
  } catch (err) {
    return e.json(500, { ok: false, error: String(err) })
  }
})
