/// <reference path="../types.d.ts" />
/**
 * v0.0.812 — Correção do pin georreferenciado do cliente FM Anhanguera.
 *
 * BUG REAL (prints do usuário): o pin ajustado manualmente no cadastro do
 * cliente FM Anhanguera estava correto no mapa, mas o link de navegação
 * levava a um ponto ~3km away (rotatória da SP-021).
 *
 * CAUSA: o registro customers lc9ll4ut714i0p2 (e as unidades client_addresses
 * dele) estavam com a coordenada GEOCODIFICADA automática
 * (-23.4512595, -46.7868677 — pega a rotatória da rodovia), enquanto o pin
 * ajustado pelo usuário (-23.4198354, -46.7976621) só sobreviveu numa linha
 * antiga de client_addresses. A cada salvar do formulário, a sincronização
 * recriava a unidade principal com a coordenada geocodificada do estado,
 * sobrescrevendo o ajuste.
 *
 * CORREÇÃO ESTRUTURAL (2 frentes):
 * 1. Frontend (CustomerForm.tsx): coordenada ajustada pelo usuário vence
 *    SEMPRE sobre geocodificação automática; sincronização de unidade
 *    principal passa a ATUALIZAR a linha existente (sem duplicar linhas).
 * 2. Esta migration: backfill IDEMPOTENTE que grava o pin do usuário em
 *    customers + client_addresses do FM Anhanguera (tolerância 1e-6).
 */
migrate(
  (app) => {
    const TAG = 'PIN_FM_ANHANGUERA'
    const CUSTOMER_ID = 'lc9ll4ut714i0p2'
    const PIN_LAT = -23.4198354
    const PIN_LNG = -46.7976621
    const EPS = 0.000001

    const precisaGravar = (lat, lng) =>
      typeof lat !== 'number' ||
      isNaN(lat) ||
      typeof lng !== 'number' ||
      isNaN(lng) ||
      Math.abs(lat - PIN_LAT) > EPS ||
      Math.abs(lng - PIN_LNG) > EPS

    let gravados = 0

    // 1. Registro principal do cliente (fonte da navegação FleetNavigationActions)
    const custs = app.findRecordsByFilter('customers', 'id = "' + CUSTOMER_ID + '"', 'id', 1, 0)
    if (custs.length === 0) {
      console.log(
        TAG + ' cliente ' + CUSTOMER_ID + ' não existe (banco vazio/cópia) — sem backfill',
      )
    }
    for (const c of custs) {
      if (precisaGravar(c.get('latitude'), c.get('longitude'))) {
        c.set('latitude', PIN_LAT)
        c.set('longitude', PIN_LNG)
        app.save(c)
        gravados++
        console.log(TAG + ' customers corrigido: ' + c.get('latitude') + ', ' + c.get('longitude'))
      }
    }

    // 2. Unidades/endereços do cliente (linhas duplicadas de sync antigo incluídas —
    //    todas representam o mesmo local físico)
    const addrs = app.findRecordsByFilter(
      'client_addresses',
      'cliente = "' + CUSTOMER_ID + '"',
      'id',
      500,
      0,
    )
    for (const a of addrs) {
      if (precisaGravar(a.get('latitude'), a.get('longitude'))) {
        a.set('latitude', PIN_LAT)
        a.set('longitude', PIN_LNG)
        app.save(a)
        gravados++
      }
    }

    console.log(TAG + ' registros gravados com o pin do usuário: ' + gravados)

    // PROVA INLINE: relê o registro e confere a coordenada gravada — divergência
    // dá throw e a migration falha (regra permanente: prova antes de dizer pronto).
    const prova1 = app.findRecordsByFilter('customers', 'id = "' + CUSTOMER_ID + '"', 'id', 1, 0)
    if (prova1.length > 0) {
      const lat = prova1[0].get('latitude')
      const lng = prova1[0].get('longitude')
      if (Math.abs(lat - PIN_LAT) > EPS || Math.abs(lng - PIN_LNG) > EPS)
        throw new Error(
          TAG +
            ' PROVA FALHOU: customers lat/lng=(' +
            lat +
            ', ' +
            lng +
            ') != pin (' +
            PIN_LAT +
            ', ' +
            PIN_LNG +
            ')',
        )
      console.log(TAG + ' PROVA OK: customers = (' + lat + ', ' + lng + ')')
    }
    const prova2 = app.findRecordsByFilter(
      'client_addresses',
      'cliente = "' + CUSTOMER_ID + '"',
      'id',
      500,
      0,
    )
    for (const a of prova2) {
      const lat = a.get('latitude')
      const lng = a.get('longitude')
      if (Math.abs(lat - PIN_LAT) > EPS || Math.abs(lng - PIN_LNG) > EPS)
        throw new Error(
          TAG +
            ' PROVA FALHOU: client_addresses ' +
            a.get('id') +
            ' lat/lng=(' +
            lat +
            ', ' +
            lng +
            ') != pin',
        )
    }
    console.log(TAG + ' PROVA OK: ' + prova2.length + ' client_addresses no pin do usuário')
  },
  (app) => {
    // down: sem reversão — o pin do usuário é a fonte correta (mantém)
  },
)
