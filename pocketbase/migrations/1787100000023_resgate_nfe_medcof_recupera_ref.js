/// <reference path="../pb_data/types.d.ts" />
// =============================================================================
// v0.0.1002 (fase 2) — RECUPERAÇÃO de ref/chave junto ao provedor Focus
// =============================================================================
// Complemento do resgate (1787100000022): as 3 NF-e MEDCOF ficaram resgatadas
// (status Emitida, provedor focus_nfe), mas a 24694 está SEM chave de acesso e
// a 24699 recebeu uma chave com 45 dígitos (dígito a mais no registro manual
// original) — nos dois casos numero_provedor ficou vazio e o cancelamento
// via sistema segue bloqueado sem ref válida no provedor.
//
// Para cada nota resgatada SEM numero_provedor, consulta a Focus (token/
// ambiente de fiscal_settings — mesma resolução das rotas existentes, NUNCA
// env FOCUS_NFE_*):
//   1. GET /v2/nfe/{chave}          (se a nota tiver chave registrada)
//   2. GET /v2/nfe/{chave sem último dígito}
//   3. GET /v2/nfe/NFE{numero}      (formato de ref do emissor externo)
// A ref só é gravada se a resposta trouxer status e o número da nota retornado
// (focusData.numero) CONFERIR com o número da fatura — nada é gravado por
// semelhança. Resultado (positivo ou negativo) é anexado ao historico_status,
// preservando tudo o que já existe. Idempotente: só age em registro resgatado
// com numero_provedor vazio; se já tiver ref, não faz nada.
//
// NOTA TÉCNICA (fase 2 v1): a primeira versão usava $app.* dentro do callback
// migrate() — no JSVM o objeto injetado é `app` (padrão de todas as outras
// migrations); a ReferenceError era engolida pelos try/catch e a rotina
// saía cedo sem fazer nada e sem log. Corrigido aqui: somente `app.*`.
//
// NÃO altera regra contábil, tela, serviço ou qualquer outro registro.
// =============================================================================
migrate(
  (app) => {
    const IDS = ['3attf2y7ltxw7zh', 'yc4hn8j2jg9o1b6', 'bzsrtozkh0px4cg']

    // ---------- fiscal_settings (padrão das rotas existentes) ----------
    let fs = null
    try {
      fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    } catch (_) {}
    if (!fs) {
      try {
        const listFs = app.findRecordsByFilter('fiscal_settings', '', '-created', 1, 0)
        if (listFs && listFs.length > 0) fs = listFs[0]
      } catch (_) {}
    }
    if (!fs) {
      console.log('[RESGATE_1002_FASE2] fiscal_settings ausente — recuperação não executada.')
      return
    }
    const isProducao = String(fs.getString('ambiente') || '').toLowerCase() === 'producao'
    const baseUrl = isProducao
      ? 'https://api.focusnfe.com.br'
      : 'https://homologacao.focusnfe.com.br'
    const token = isProducao
      ? (fs.getString('token_producao_focus') || fs.getString('client_id_focus') || '').trim()
      : (fs.getString('token_homologacao_focus') || '').trim()
    if (!token) {
      console.log('[RESGATE_1002_FASE2] token Focus não configurado — recuperação não executada.')
      return
    }
    let basic = ''
    const authStr = token + ':'
    if (typeof btoa === 'function') basic = btoa(authStr)
    else basic = Buffer.from(authStr).toString('base64')

    const soDigitos = function (v) {
      return String(v || '').replace(/\D+/g, '')
    }

    let houveMudanca = false

    for (let i = 0; i < IDS.length; i++) {
      let inv = null
      try {
        inv = app.findRecordById('invoices', IDS[i])
      } catch (_) {
        continue
      }
      // Idempotência: só notas resgatadas (focus_nfe, produto) e ainda sem ref
      if (String(inv.getString('provedor') || '') !== 'focus_nfe') continue
      if (String(inv.getString('tipo') || '') !== 'produto') continue
      const refAtual = String(inv.getString('numero_provedor') || '').trim()
      if (refAtual) continue

      const numero = String(inv.getString('numero') || '').trim()
      if (!numero) continue

      const chaveBruta = soDigitos(inv.getString('chave_acesso_nfse'))
      const candidatos = []
      if (chaveBruta.length >= 44) candidatos.push(chaveBruta)
      if (chaveBruta.length === 45) candidatos.push(chaveBruta.substring(0, 44))
      candidatos.push('NFE' + numero)

      let recuperado = '' // ref que passou na conferência
      let logConsulta = []

      for (let c = 0; c < candidatos.length; c++) {
        const cand = String(candidatos[c])
        try {
          const res = $http.send({
            url: baseUrl + '/v2/nfe/' + encodeURIComponent(cand),
            method: 'GET',
            headers: { Authorization: 'Basic ' + basic, Accept: 'application/json' },
            timeout: 20,
          })
          let body = null
          try {
            body = JSON.parse(String(res.raw || ''))
          } catch (_) {
            body = res.json || null
          }
          const st = body ? String(body.status || '') : ''
          const refRet = body ? String(body.ref || '').trim() : ''
          const numRet = body ? String(body.numero || '').trim() : ''
          logConsulta.push(
            'GET /v2/nfe/' + cand + ' → http ' + res.statusCode + ' status=' + (st || 'n/a'),
          )
          console.log(
            '[RESGATE_1002_FASE2] nota ' +
              numero +
              ' candidato ' +
              cand +
              ' → http=' +
              res.statusCode +
              ' status=' +
              (st || 'n/a') +
              ' ref=' +
              refRet +
              ' numero=' +
              numRet +
              (body && body.erros ? ' erros=' + JSON.stringify(body.erros) : ''),
          )
          if (res.statusCode === 200 && st && numRet === numero) {
            recuperado = refRet || cand
            break
          }
          if (res.statusCode === 404 || res.statusCode === 400) continue
        } catch (errC) {
          logConsulta.push('GET /v2/nfe/' + cand + ' → exceção: ' + String(errC))
          console.log(
            '[RESGATE_1002_FASE2] nota ' + numero + ' candidato ' + cand + ' exceção: ' + errC,
          )
        }
      }

      // ---------- grava o resultado no histórico (nada é apagado) ----------
      let hist = []
      try {
        const raw = inv.getString('historico_status')
        if (raw) hist = JSON.parse(raw)
      } catch (_) {}
      if (!Array.isArray(hist)) hist = []
      if (recuperado) {
        inv.set('numero_provedor', recuperado)
        houveMudanca = true
        hist.unshift({
          data: new Date().toISOString(),
          usuario: 'sistema',
          usuario_nome: 'Recuperação no provedor (migration v0.0.1002 fase 2)',
          status_anterior: 'Emitida',
          novo_status: 'Emitida',
          motivo:
            'Ref do provedor recuperada por consulta à Focus (número conferido): ' +
            recuperado +
            ' — cancelamento via sistema desbloqueado.',
        })
      } else {
        hist.unshift({
          data: new Date().toISOString(),
          usuario: 'sistema',
          usuario_nome: 'Recuperação no provedor (migration v0.0.1002 fase 2)',
          status_anterior: 'Emitida',
          novo_status: 'Emitida',
          motivo:
            'Ref/chave NÃO recuperada junto à Focus (consultas: ' +
            (logConsulta.join(' | ') || 'nenhuma') +
            ') — cancelamento via sistema continua BLOQUEADO para esta nota até a chave real ser obtida (DANFE/contador/SIPET-SP).',
        })
      }
      inv.set('historico_status', JSON.stringify(hist))
      app.save(inv)
      houveMudanca = true
      console.log(
        '[RESGATE_1002_FASE2] nota ' +
          numero +
          ' → ' +
          (recuperado ? 'ref recuperada: ' + recuperado : 'ref NÃO recuperada'),
      )
    }
    if (!houveMudanca) {
      console.log('[RESGATE_1002_FASE2] nada a fazer (todas com ref ou fora do escopo).')
    }
  },
  (app) => {
    // Down: nada — recuperação não é reversível por migration; histórico anotado.
  },
)
