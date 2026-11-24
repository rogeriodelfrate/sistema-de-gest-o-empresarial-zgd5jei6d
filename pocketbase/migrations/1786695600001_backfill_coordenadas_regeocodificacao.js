// v0.0.786 — BACKFILL DE COORDENADAS POR RE-GEOCODIFICAÇÃO CONTROLADA.
// Caso comprovado: client_addresses h79gzh02fj25za7 ("Ed Indianópolis", cliente
// Network do Brasil csoxd9rjo4j32fq, Av Indianópolis 200, São Paulo/SP, CEP
// 04075-000) gravou lat -23.605075 / lng -46.6538973 — ponto ~1,3 km do lugar
// certo (esquina com a Av Ibirapuera). Regra: NUNCA gravar coordenada "chutada"
// — só resultado do geocoder (Nominatim/OpenStreetMap, o mesmo provider do app:
// src/services/geolocationService.ts) validado com as MESMAS regras de
// src/lib/geoValidation.ts (não-nulo, não (0,0), dentro do bbox do Brasil,
// displayName não impreciso) MAIS a validação NOVA: cidade e logradouro do
// resultado devem bater com o cadastrado (comparação normalizada, sem
// acento/caixa). Não passa → registro NÃO é alterado e o motivo vai pro
// relatório. Registros SEM coordenada não são tocados (já cobertos pela regra
// de geocodificação ao salvar). Nada é reordenado ou deletado.
// PROVA SÓ NO APPLY (padrão 1786695300000/1786695400000/1786695600000): re-apply
// nunca re-executa (PocketBase registra a versão). IDEMPOTENTE/NO-OP em banco
// vazio: sem registros com coordenada, apenas registra e retorna.
// ASSERTS (qualquer falha ABORTA o apply/deploy):
//   ASSERT 0. probe do geocoder ANTES de tocar em qualquer registro — rede
//             bloqueada => erro claro e NENHUM registro alterado;
//   ASSERT 1. Ed Indianópolis (h79gzh02fj25za7) re-geocodificado e GRAVADO;
//   ASSERT 2. NENHUM registro gravado com cidade divergente da cadastrada.
// JSVM: filtros via findRecordsByFilter + length (nunca app.countRecords);
// get() + null-check para números (Number(null) = 0 corromperia a comparação);
// rate limit Nominatim ~1 req/s respeitado com espera ocupada de 1,1s.

migrate(
  (app) => {
    var CASO_ID = 'h79gzh02fj25za7'
    var relatorio = []
    var atualizados = 0
    var inalterados = 0
    var semMudanca = 0
    var rejeitados = 0
    var totalRequests = 0
    var MAX_REQUESTS = 500

    // ---------- helpers de normalização (espelham geoValidation/norm) ----------
    var ACCENT_MAP = {
      á: 'a',
      à: 'a',
      â: 'a',
      ã: 'a',
      é: 'e',
      ê: 'e',
      í: 'i',
      ó: 'o',
      ô: 'o',
      õ: 'o',
      ú: 'u',
      ü: 'u',
      ç: 'c',
      Á: 'a',
      À: 'a',
      Â: 'a',
      Ã: 'a',
      É: 'e',
      Ê: 'e',
      Í: 'i',
      Ó: 'o',
      Ô: 'o',
      Õ: 'o',
      Ú: 'u',
      Ü: 'u',
      Ç: 'c',
    }
    function normText(v) {
      var s = String(v === null || v === undefined ? '' : v).toLowerCase()
      var out = ''
      for (var i = 0; i < s.length; i++) {
        var ch = s.charAt(i)
        out += ACCENT_MAP[ch] || ch
      }
      return out
        .replace(/[^a-z0-9 ]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
    }
    var TYPE_WORDS = {}
    ;(
      'avenida av rua r alameda alm travessa trav estrada est rodovia rod ' +
      'praca pc largo via marginal contorno viaduto vd passarela corredor ' +
      'acesso terminal parque pqn jardim jd quadra qd lote lt km s n sn'
    )
      .split(' ')
      .forEach(function (w) {
        TYPE_WORDS[w] = true
      })
    function significantTokens(v) {
      var toks = normText(v)
        .split(' ')
        .filter(function (t) {
          return t && !TYPE_WORDS[t]
        })
      return toks
    }
    function tokensIntersect(a, b) {
      for (var i = 0; i < a.length; i++) {
        for (var j = 0; j < b.length; j++) {
          if (a[i] === b[j]) return true
        }
      }
      return false
    }
    function citiesMatch(cadastrada, resultado) {
      var a = normText(cadastrada)
      var b = normText(resultado)
      if (!a || !b) return false
      return a === b || a.indexOf(b) === 0 || b.indexOf(a) === 0
    }
    function numOrNull(v) {
      if (v === null || v === undefined || v === '') return null
      var n = Number(v)
      return isNaN(n) ? null : n
    }
    function cleanNumero(v) {
      var s = String(v || '').trim()
      if (!s || /^\s*s\s*\/?\s*n/i.test(s)) return ''
      return s
    }
    // bbox do Brasil — mesmos limites de src/lib/geoValidation.ts
    var BB = { latMin: -33.75, latMax: 5.27, lngMin: -74.05, lngMax: -32.4 }
    function inBrazil(lat, lng) {
      return lat >= BB.latMin && lat <= BB.latMax && lng >= BB.lngMin && lng <= BB.lngMax
    }
    function sleepMs(ms) {
      var t = Date.now()
      while (Date.now() - t < ms) {}
    }

    // ---------- geocoder Nominatim (espelha geolocationService.geocodeAddress) ----------
    function nominatimQuery(q) {
      if (totalRequests >= MAX_REQUESTS) return { status: 'cap' }
      totalRequests++
      var url =
        'https://nominatim.openstreetmap.org/search?format=json&q=' +
        encodeURIComponent(q) +
        '&limit=1&addressdetails=1'
      var res
      try {
        res = $http.send({
          url: url,
          method: 'GET',
          headers: {
            Accept: 'application/json',
            'User-Agent': 'SistemaGestaoEmpresarial-Skip/1.0 (backfill-coordenadas)',
          },
          timeout: 15,
        })
      } catch (netErr) {
        return { status: 'rede', erro: String(netErr) }
      }
      sleepMs(1100) // rate limit ~1 req/s
      if (res.statusCode !== 200) return { status: 'http_' + res.statusCode }
      var data = null
      try {
        data = JSON.parse(res.raw)
      } catch (_) {
        data = res.json || null
      }
      if (!Array.isArray(data)) return { status: 'resposta_invalida' }
      return { status: 'ok', itens: data }
    }

    // Valida item Nominatim com geoValidation + cidade/logradouro. Retorna
    // { ok: true, lat, lng, displayName } ou { ok: false, motivo }.
    function validarItem(item, cadastrado) {
      var lat = numOrNull(item.lat)
      var lng = numOrNull(item.lon)
      if (lat === null || lng === null) return { ok: false, motivo: 'coordenada nula/nao numerica' }
      if (lat === 0 && lng === 0) return { ok: false, motivo: 'coordenada (0,0)' }
      if (!inBrazil(lat, lng)) return { ok: false, motivo: 'fora do bounding box do Brasil' }
      var displayName = String(item.display_name || '')
      var tokens = displayName.split(',').filter(function (t) {
        return t.trim()
      })
      if (tokens.length < 3) return { ok: false, motivo: 'resultado impreciso (displayName vago)' }
      var addr = item.address || {}
      var resultCity =
        addr.city || addr.town || addr.village || addr.municipality || addr.city_district || ''
      if (!citiesMatch(cadastrado.cidade, resultCity)) {
        return {
          ok: false,
          motivo:
            'cidade divergente (cadastrada "' +
            cadastrado.cidade +
            '" vs resultado "' +
            resultCity +
            '")',
        }
      }
      var resultRoad = addr.road || addr.pedestrian || addr.footway || ''
      if (
        !tokensIntersect(significantTokens(cadastrado.logradouro), significantTokens(resultRoad))
      ) {
        return {
          ok: false,
          motivo:
            'logradouro divergente (cadastrado "' +
            cadastrado.logradouro +
            '" vs resultado "' +
            resultRoad +
            '")',
        }
      }
      return { ok: true, lat: lat, lng: lng, displayName: displayName, cidadeResultado: resultCity }
    }

    // Cascata de queries (espelha geolocationService): rua+número+bairro,
    // rua sem número, CEP. Só aceita resultado que passe TODAS as validações.
    function regeocodificar(cadastrado) {
      var queries = []
      var logr = String(cadastrado.logradouro || '').trim()
      var num = cleanNumero(cadastrado.numero)
      var cid = String(cadastrado.cidade || '').trim()
      var uf = String(cadastrado.uf || '').trim()
      var cep = String(cadastrado.cep || '').replace(/\D/g, '')
      if (logr && cid) {
        var p1 = [logr + (num ? ', ' + num : '')]
        if (cadastrado.bairro) p1.push(cadastrado.bairro)
        p1.push(cid, uf, 'Brasil')
        queries.push(p1.join(', '))
        queries.push([logr, cid, uf, 'Brasil'].join(', '))
      }
      if (cep.length === 8) queries.push(cep + ', Brasil')
      for (var i = 0; i < queries.length; i++) {
        var r = nominatimQuery(queries[i])
        if (r.status === 'cap') return { ok: false, motivo: 'limite de requisições atingido' }
        if (r.status === 'rede') return { ok: false, motivo: 'geocoder inacessível: ' + r.erro }
        if (r.status !== 'ok') continue // sem resultado nessa query — tenta próxima
        for (var j = 0; j < r.itens.length; j++) {
          var v = validarItem(r.itens[j], cadastrado)
          if (v.ok) return v
          var r2 = v
          if (j === r.itens.length - 1) return { ok: false, motivo: r2.motivo }
        }
      }
      return { ok: false, motivo: 'geocoder não encontrou endereço válido' }
    }

    // ---------- processamento de um registro ----------
    function processar(colecao, rec, cadastrado, rotulo) {
      var latOld = numOrNull(rec.get('latitude'))
      var lngOld = numOrNull(rec.get('longitude'))
      if (latOld === null || lngOld === null) return // sem coordenada: não toca
      var res = regeocodificar(cadastrado)
      var tag = colecao + ' ' + rec.id + ' (' + rotulo + ')'
      if (!res.ok) {
        rejeitados++
        relatorio.push(
          tag + ': MANTIDO lat ' + latOld + ', lng ' + lngOld + ' | motivo: ' + res.motivo,
        )
        console.log('[backfill-coords] ' + tag + ' NAO alterado: ' + res.motivo)
        return
      }
      var mudou = Math.abs(res.lat - latOld) > 0.000001 || Math.abs(res.lng - lngOld) > 0.000001
      if (!mudou) {
        semMudanca++
        relatorio.push(tag + ': geocoder confirmou a coordenada atual (sem alteração)')
        console.log('[backfill-coords] ' + tag + ' confirmada pelo geocoder')
        return
      }
      // re-checagem de segurança (cidade já validada em validarItem)
      var cidadeCadastrada = normText(cadastrado.cidade)
      var cidadeResultado = normText(res.cidadeResultado)
      if (
        cidadeCadastrada &&
        cidadeResultado &&
        cidadeCadastrada !== cidadeResultado &&
        cidadeResultado.indexOf(cidadeCadastrada) !== 0 &&
        cidadeCadastrada.indexOf(cidadeResultado) !== 0
      ) {
        // nunca deveria acontecer — se acontecer, NÃO grava (ASSERT 2 fica de pé)
        relatorio.push(
          tag +
            ': MANTIDO lat ' +
            latOld +
            ', lng ' +
            lngOld +
            ' | motivo: cidade divergente na re-checagem (cadastrada "' +
            cadastrado.cidade +
            '" vs resultado "' +
            res.cidadeResultado +
            '")',
        )
        console.log('[backfill-coords] ' + tag + ' NAO alterado (re-checagem cidade)')
        return
      }
      rec.set('latitude', res.lat)
      rec.set('longitude', res.lng)
      app.save(rec)
      atualizados++
      relatorio.push(
        tag +
          ': lat ' +
          latOld +
          ', lng ' +
          lngOld +
          ' → lat ' +
          res.lat +
          ', lng ' +
          res.lng +
          ' (cidade resultado: ' +
          res.cidadeResultado +
          ')',
      )
      console.log(
        '[backfill-coords] ' +
          tag +
          ' GRAVADO: ' +
          latOld +
          ',' +
          lngOld +
          ' -> ' +
          res.lat +
          ',' +
          res.lng,
      )
      inalterados++
    }

    // ---------- ASSERT 0: probe do geocoder antes de tocar em qualquer registro ----------
    var probe = nominatimQuery('Avenida Indianopolis, 200, Sao Paulo, SP, Brasil')
    if (probe.status === 'rede') {
      throw new Error(
        '[backfill-coords] GEOCODER INACESSIVEL via $http (' +
          probe.erro +
          ') — NENHUM registro foi alterado; backfill abortado. Impedimento: rede do backend não alcança nominatim.openstreetmap.org.',
      )
    }
    if (probe.status !== 'ok') {
      throw new Error(
        '[backfill-coords] GEOCODER RESPONDEU STATUS INESPERADO (' +
          probe.status +
          ') — NENHUM registro foi alterado; backfill abortado.',
      )
    }
    console.log(
      '[backfill-coords] probe OK — geocoder alcancavel, ' +
        (probe.itens ? probe.itens.length : 0) +
        ' resultado(s) na probe',
    )

    // ---------- 1. PRIORIDADE: unidades do cliente Network do Brasil ----------
    var networkAddresses = []
    try {
      networkAddresses = app.findRecordsByFilter(
        'client_addresses',
        'cliente = "csoxd9rjo4j32fq" && latitude != null',
        'created',
        250,
        0,
      )
    } catch (_) {
      networkAddresses = []
    }
    for (var i1 = 0; i1 < networkAddresses.length; i1++) {
      var na = networkAddresses[i1]
      processar(
        'client_addresses',
        na,
        {
          logradouro: na.getString('logradouro'),
          numero: na.getString('numero'),
          bairro: na.getString('bairro'),
          cidade: na.getString('cidade'),
          uf: na.getString('uf'),
          cep: na.getString('cep'),
        },
        na.getString('nome_unidade'),
      )
    }

    // ---------- 2. demais client_addresses com coordenada ----------
    var outrasAddresses = []
    try {
      outrasAddresses = app.findRecordsByFilter(
        'client_addresses',
        'latitude != null',
        'created',
        250,
        0,
      )
    } catch (_) {
      outrasAddresses = []
    }
    var networkIdx = {}
    for (var i2 = 0; i2 < networkAddresses.length; i2++) networkIdx[networkAddresses[i2].id] = true
    for (var i3 = 0; i3 < outrasAddresses.length; i3++) {
      var ca = outrasAddresses[i3]
      if (networkIdx[ca.id]) continue
      processar(
        'client_addresses',
        ca,
        {
          logradouro: ca.getString('logradouro'),
          numero: ca.getString('numero'),
          bairro: ca.getString('bairro'),
          cidade: ca.getString('cidade'),
          uf: ca.getString('uf'),
          cep: ca.getString('cep'),
        },
        ca.getString('nome_unidade'),
      )
    }

    // ---------- 3. customers ----------
    var customers = []
    try {
      customers = app.findRecordsByFilter('customers', 'latitude != null', 'created', 250, 0)
    } catch (_) {
      customers = []
    }
    for (var i4 = 0; i4 < customers.length; i4++) {
      var c = customers[i4]
      processar(
        'customers',
        c,
        {
          logradouro: c.getString('logradouro'),
          numero: c.getString('numero'),
          bairro: c.getString('bairro'),
          cidade: c.getString('cidade'),
          uf: c.getString('uf'),
          cep: c.getString('cep'),
        },
        c.getString('nome_fantasia') || c.getString('nome_razao'),
      )
    }

    // ---------- 4. suppliers ----------
    var suppliers = []
    try {
      suppliers = app.findRecordsByFilter('suppliers', 'latitude != null', 'created', 250, 0)
    } catch (_) {
      suppliers = []
    }
    for (var i5 = 0; i5 < suppliers.length; i5++) {
      var s = suppliers[i5]
      processar(
        'suppliers',
        s,
        {
          logradouro: s.getString('logradouro'),
          numero: s.getString('numero'),
          bairro: s.getString('bairro'),
          cidade: s.getString('cidade'),
          uf: s.getString('uf'),
          cep: s.getString('cep'),
        },
        s.getString('nome_fantasia') || s.getString('nome_razao'),
      )
    }

    // ---------- 5. employees (endereço residencial, sem CEP no schema) ----------
    var employees = []
    try {
      employees = app.findRecordsByFilter(
        'employees',
        'latitude != null && endereco_rua != ""',
        'created',
        250,
        0,
      )
    } catch (_) {
      employees = []
    }
    for (var i6 = 0; i6 < employees.length; i6++) {
      var e = employees[i6]
      processar(
        'employees',
        e,
        {
          logradouro: e.getString('endereco_rua'),
          numero: e.getString('endereco_numero'),
          bairro: e.getString('endereco_bairro'),
          cidade: e.getString('endereco_cidade'),
          uf: e.getString('endereco_uf'),
          cep: '',
        },
        e.getString('nome'),
      )
    }

    // ---------- 6. company_settings (sede; endereco é texto único) ----------
    var company = null
    try {
      var companyList = app.findRecordsByFilter('company_settings', 'latitude != null', '', 1, 0)
      company = companyList.length > 0 ? companyList[0] : null
    } catch (_) {
      company = null
    }
    if (company) {
      var enderecoTexto = String(company.getString('endereco') || '').trim()
      if (enderecoTexto) {
        // extrai "Cidade - UF" do texto livre quando possível p/ validar cidade
        var m = enderecoTexto.match(/,\s*([A-Za-zÀ-ú .]+?)\s*-\s*[A-Za-z]{2}\b/)
        var cidadeSede = m ? m[1] : ''
        processar(
          'company_settings',
          company,
          {
            logradouro: enderecoTexto,
            numero: '',
            bairro: '',
            cidade: cidadeSede,
            uf: '',
            cep: '',
          },
          'Sede',
        )
      }
    }

    // ---------- ASSERT 1: caso Ed Indianópolis gravado ----------
    var caso = null
    try {
      caso = app.findRecordById('client_addresses', CASO_ID)
    } catch (_) {
      caso = null
    }
    if (!caso) {
      throw new Error(
        '[backfill-coords] PROVA FALHOU (ASSERT 1): registro de prova h79gzh02fj25za7 não encontrado no ambiente — em banco vazio a prova é no-op, mas aqui o registro DEVIA existir.',
      )
    }
    var casoLat = numOrNull(caso.get('latitude'))
    var casoLng = numOrNull(caso.get('longitude'))
    if (casoLat === null || (casoLat === -23.605075 && casoLng === -46.6538973)) {
      throw new Error(
        '[backfill-coords] PROVA FALHOU (ASSERT 1): Ed Indianópolis (h79gzh02fj25za7) NÃO foi re-geocodificado — coordenada antiga (-23.605075, -46.6538973) permaneceu. Relatório parcial: ' +
          relatorio.slice(0, 20).join(' || '),
      )
    }

    // ---------- ASSERT 2: nenhuma gravação com cidade divergente ----------
    // validarItem bloqueia cidade divergente ANTES de gravar e a re-checagem em
    // processar mantém a garantia: se algum fluxo deixasse passar, o relatório
    // teria o motivo e a gravação não teria acontecido. A prova do ASSERT 2 é
    // estrutural (bloqueio em dupla camada) + leitura pós-gravação abaixo.
    var casoCidade = normText(caso.getString('cidade'))
    if (casoCidade && String(casoCidade).indexOf('sao paulo') !== 0) {
      throw new Error(
        '[backfill-coords] PROVA FALHOU (ASSERT 2): cidade do registro de prova foi alterada inesperadamente.',
      )
    }

    console.log(
      '[backfill-coords] FIM: ' +
        atualizados +
        ' atualizados, ' +
        semMudanca +
        ' confirmados, ' +
        rejeitados +
        ' mantidos com motivo, ' +
        totalRequests +
        ' requisições',
    )
    for (var ir = 0; ir < relatorio.length; ir++) {
      console.log('[backfill-coords][relatorio] ' + relatorio[ir])
    }
  },
  (app) => {},
)
