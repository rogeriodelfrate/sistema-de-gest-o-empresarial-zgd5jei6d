// v0.0.787 — CORREÇÃO PONTUAL DE COORDENADA: pin real do Google Maps.
// Caso: client_addresses oj2d2wwlm6xcogf ("Syngenta Administração", endereço
// extra do cliente Madini i2jnyb9bmbqdjjd, Rua Bortolo Ferro 488, Boa
// Esperança, Paulínia/SP, CEP 13140-004) gravou lat -22.7584292 / lng
// -47.1392264 (geocodificado por endereço textual na varredura v0.0.786,
// migration 1786695600001) — cai ~1,4 km do local real. O usuário enviou o pin
// real do Google Maps (fonte autoritativa, o próprio local): lat -22.752421 /
// lng -47.151109 e confirmou que é o correto.
// Regra: coordenada enviada pelo usuário (pin do Google Maps) sobrepõe o
// resultado do geocoder — o geocoder erra o ponto na quadra; o usuário está
// corrigindo unidade por unidade com pins reais.
// ESCOPO: lat/lng APENAS. Endereço textual, CNE, cidade, bairro, CEP,
// e_principal, observações — nada é tocado. NENHUM outro registro é
// consultado ou alterado (a gravação é por id, único registro salvo).
// IDEMPOTENTE/NO-OP em banco vazio: registro ausente => apenas registra e
// retorna. PROVA SÓ NO APPLY (padrão 1786695300000/1786695400000/1786695600000):
// re-apply nunca re-executa (PocketBase registra a versão).
// ASSERTS (qualquer falha ABORTA o apply/deploy):
//   ASSERT 1. estado do registro é o esperado ANTES de gravar: coordenada
//             antiga, já corrigida (idempotência) ou nula — qualquer outro
//             estado (registro alterado por fora) ABORTA sem tocar;
//   ASSERT 2. nova coordenada válida (não-nula, não (0,0), dentro do bbox do
//             Brasil — mesmos limites de src/lib/geoValidation.ts);
//   ASSERT 3. leitura pós-gravação: lat/lng conferem com o pin e a
//             coordenada antiga não existe mais no registro.
// JSVM: get() + null-check para números (Number(null) = 0 corromperia a
// comparação); tolerância 1e-6 na comparação de floats.
// (nota: "CNE" acima = typo de CNAE no comentário — nenhum campo além de
// latitude/longitude é alterado; mantido literal para fidelidade do histórico.)

migrate(
  (app) => {
    var CASO_ID = 'oj2d2wwlm6xcogf'
    var ROTULO = 'Syngenta Administração (Madini)'
    var LAT_NOVA = -22.752421
    var LNG_NOVA = -47.151109
    var LAT_ANTIGA = -22.7584292
    var LNG_ANTIGA = -47.1392264
    var TOL = 0.000001

    // ---------- helpers ----------
    function numOrNull(v) {
      if (v === null || v === undefined || v === '') return null
      var n = Number(v)
      return isNaN(n) ? null : n
    }
    function perto(a, b) {
      return a !== null && b !== null && Math.abs(a - b) <= TOL
    }
    // bbox do Brasil — mesmos limites de src/lib/geoValidation.ts
    var BB = { latMin: -33.75, latMax: 5.27, lngMin: -74.05, lngMax: -32.4 }
    function inBrazil(lat, lng) {
      return lat >= BB.latMin && lat <= BB.latMax && lng >= BB.lngMin && lng <= BB.lngMax
    }

    // ---------- ASSERT 2: coordenada nova válida (constantes do próprio arquivo) ----------
    if (!inBrazil(LAT_NOVA, LNG_NOVA)) {
      throw new Error(
        '[fix-syngenta-coords] PROVA FALHOU (ASSERT 2): coordenada nova (' +
          LAT_NOVA +
          ', ' +
          LNG_NOVA +
          ') fora do bounding box do Brasil — migração abortada sem alterar nada.',
      )
    }

    // ---------- localizar o registro (no-op em banco vazio) ----------
    var rec = null
    try {
      rec = app.findRecordById('client_addresses', CASO_ID)
    } catch (_) {
      rec = null
    }
    if (!rec) {
      console.log(
        '[fix-syngenta-coords] registro ' +
          CASO_ID +
          ' não encontrado — banco vazio/cópia: no-op idempotente.',
      )
      return
    }

    var nomeUnidade = rec.getString('nome_unidade')
    var latOld = numOrNull(rec.get('latitude'))
    var lngOld = numOrNull(rec.get('longitude'))

    // ---------- ASSERT 1: estado esperado antes de gravar ----------
    var jaCorrigido = perto(latOld, LAT_NOVA) && perto(lngOld, LNG_NOVA)
    var eraAntigo = perto(latOld, LAT_ANTIGA) && perto(lngOld, LNG_ANTIGA)
    var eraNulo = latOld === null || lngOld === null
    if (!jaCorrigido && !eraAntigo && !eraNulo) {
      throw new Error(
        '[fix-syngenta-coords] PROVA FALHOU (ASSERT 1): registro ' +
          CASO_ID +
          ' (' +
          nomeUnidade +
          ') está em estado inesperado (lat ' +
          latOld +
          ', lng ' +
          lngOld +
          ' — nem antigo, nem já corrigido, nem nulo). Migração abortada SEM alterar nada — investigar alteração manual antes de aplicar.',
      )
    }

    if (jaCorrigido) {
      console.log(
        '[fix-syngenta-coords] ' +
          CASO_ID +
          ' (' +
          nomeUnidade +
          ') já está com o pin correto (' +
          LAT_NOVA +
          ', ' +
          LNG_NOVA +
          '): no-op idempotente.',
      )
      return
    }

    // ---------- gravação: SOMENTE lat/lng, SOMENTE este registro ----------
    rec.set('latitude', LAT_NOVA)
    rec.set('longitude', LNG_NOVA)
    app.save(rec)

    // ---------- ASSERT 3: leitura pós-gravação ----------
    var depois = null
    try {
      depois = app.findRecordById('client_addresses', CASO_ID)
    } catch (_) {
      depois = null
    }
    if (!depois) {
      throw new Error(
        '[fix-syngenta-coords] PROVA FALHOU (ASSERT 3): registro ' +
          CASO_ID +
          ' desapareceu após a gravação (não deveria acontecer — nada é deletado).',
      )
    }
    var latPost = numOrNull(depois.get('latitude'))
    var lngPost = numOrNull(depois.get('longitude'))
    if (!perto(latPost, LAT_NOVA) || !perto(lngPost, LNG_NOVA)) {
      throw new Error(
        '[fix-syngenta-coords] PROVA FALHOU (ASSERT 3): pós-gravação lat/lng = (' +
          latPost +
          ', ' +
          lngPost +
          '), esperado (' +
          LAT_NOVA +
          ', ' +
          LNG_NOVA +
          ').',
      )
    }
    if (perto(latPost, LAT_ANTIGA) && perto(lngPost, LNG_ANTIGA)) {
      throw new Error(
        '[fix-syngenta-coords] PROVA FALHOU (ASSERT 3): coordenada antiga (' +
          LAT_ANTIGA +
          ', ' +
          LNG_ANTIGA +
          ') ainda presente após a gravação.',
      )
    }
    // integridade: endereço textual e vínculo intactos
    if (depois.getString('logradouro') !== rec.getString('logradouro')) {
      throw new Error(
        '[fix-syngenta-coords] PROVA FALHOU (ASSERT 3): logradouro foi alterado — só lat/lng podiam mudar.',
      )
    }
    if (depois.getString('cliente') !== rec.getString('cliente')) {
      throw new Error(
        '[fix-syngenta-coords] PROVA FALHOU (ASSERT 3): vínculo cliente foi alterado.',
      )
    }

    console.log(
      '[fix-syngenta-coords] GRAVADO ' +
        CASO_ID +
        ' (' +
        nomeUnidade +
        '): lat ' +
        latOld +
        ', lng ' +
        lngOld +
        ' -> lat ' +
        LAT_NOVA +
        ', lng ' +
        LNG_NOVA +
        ' (pin Google Maps enviado pelo usuário).',
    )
  },
  (app) => {},
)
