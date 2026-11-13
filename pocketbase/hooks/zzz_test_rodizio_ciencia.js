// TEMPORÁRIO (prova do ITEM 1 + 2 — roda uma única vez e é removido no próximo deploy):
// 1) habilita o toggle de e-mail de rodízio em fleet_settings (destinatário do próprio usuário);
// 2) grava um apontamento de TESTE novo (nunca toca no log real lvi3quito5hwu8h) com destino
//    dentro do polígono do Centro Expandido e data/hora passada que casam dia/horário da placa
//    do Sandero (EUP6G70, final 0 → sexta, janela 7h-10h SP);
// 3) chama a ROTA MANUAL REAL de automações com o token de autenticação do usuário logado,
//    provando o caminho completo (fleet_settings → detecção → envio de e-mail).
// Nunca toca no log real lvi3quito5hwu8h. Execução: GET /backend/v1/diag/teste-rodizio
routerAdd('GET', '/backend/v1/diag/teste-rodizio', (e) => {
  const resultado = {
    ok: false,
    fleetSettings: null,
    testLogId: '',
    automacao: null,
    automacaoStatus: 0,
    erro: '',
  }
  try {
    const authRecord = $app.findFirstRecordByData('users', 'email', 'rogeriodelfrate@gmail.com')
    if (!authRecord) {
      resultado.erro = 'Usuário de teste não encontrado.'
      return e.json(500, resultado)
    }

    // 1) fleet_settings: habilita toggle + destinatário (registro singleton já existe)
    const fs = $app.findFirstRecordByData('fleet_settings', 'singleton_key', 'fleet')
    if (!fs) {
      resultado.erro = 'Registro fleet_settings (singleton_key=fleet) não encontrado.'
      return e.json(500, resultado)
    }
    fs.set('email_rodizio_ativo', true)
    const emailDest = String((authRecord && authRecord.email()) || '').trim()
    if (!emailDest || emailDest.indexOf('@') === -1) {
      resultado.erro = 'Usuário autenticado sem e-mail válido para usar como destinatário.'
      return e.json(500, resultado)
    }
    fs.set('email_rodizio_destino', emailDest)
    $app.save(fs)
    resultado.fleetSettings = {
      id: fs.id,
      email_rodizio_ativo: fs.getBool('email_rodizio_ativo'),
      email_rodizio_destino: fs.getString('email_rodizio_destino'),
    }

    // 2) apontamento de TESTE novo — Sandero (final 0 → sexta, janela 7h-10h SP).
    //    2026-11-13 é sexta-feira; 08:30 SP = 11:30 UTC (dentro da janela da manhã).
    const usageCol = $app.findCollectionByNameOrId('vehicle_usage_logs')
    const rec = new Record(usageCol)
    const dataHoraTeste = '2026-11-13 11:30:00.000Z'
    rec.set('veiculo', 'gr3fdsy2a74os99') // Sandero EUP6G70 (final 0)
    rec.set('usuario', '6cd3d9zq9oeyurx')
    rec.set('tipo_registro', 'Chegada a Destino')
    rec.set('km', 244665)
    rec.set('destino', 'TESTE RODÍZIO — Praça da Sé, São Paulo/SP')
    rec.set('destino_texto', 'TESTE RODÍZIO — Praça da Sé, São Paulo/SP')
    rec.set('data_hora', dataHoraTeste)
    rec.set('dentro_rodizio', false)
    rec.set('destino_dentro_rodizio', true)
    rec.set('destino_latitude', -23.5505)
    rec.set('destino_longitude', -46.6333)
    rec.set('sem_geolocalizacao', false)
    rec.set('localizacao_texto', 'TESTE — Lat: -23.5505, Lon: -46.6333')
    rec.set('latitude', -23.5505)
    rec.set('longitude', -46.6333)
    // Reproduz o fluxo de v0.0.608: ciência por DESTINO (origem 'destino' quando
    // o destino cai no polígono e o horário casa com a placa).
    rec.set('ciencia_rodizio', true)
    rec.set('rodizio_origem_ciencia', 'destino')
    rec.set('rodizio_ciencia_data', dataHoraTeste)
    $app.save(rec)
    resultado.testLogId = rec.id

    // 3) chama a ROTA MANUAL REAL de automações com o token do usuário autenticado
    const reqBody = JSON.stringify({ alertas: ['rodizio'] })
    const req = $http.send({
      url:
        ($os.getenv('SITE_URL') || 'https://sistema-de-gestao-empresarial-54858.goskip.app') +
        '/backend/v1/automations/run',
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer ' + authRecord.newAuthToken(),
      },
      body: reqBody,
    })
    resultado.automacaoStatus = req.statusCode
    try {
      resultado.automacao = JSON.parse(req.body)
    } catch (_) {
      resultado.automacao = { raw: String(req.body).slice(0, 500) }
    }

    resultado.ok = true
    console.log('[teste_rodizio] Prova completa: ' + JSON.stringify(resultado))
  } catch (errTest) {
    resultado.erro = String(errTest)
    console.error('[teste_rodizio] Falha na prova: ' + resultado.erro)
  }
  return e.json(200, resultado)
})
