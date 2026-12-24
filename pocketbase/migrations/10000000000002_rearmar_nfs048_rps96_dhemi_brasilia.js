/// <reference path="../pb_data/types.d.ts" />
// v0.0.1168 — Rearma a NFS-048 (invoices rvxcb85q632rm3y) para reemissão limpa.
//
// Contexto: o RPS 1630 desta fatura foi rejeitado 4x (E0008 por fuso errado +
// E0014 por reuso do mesmo RPS). As RAÍZES (fuso de Brasília nas 3 cópias de
// getIsoDateTimeSp do cron_invoices.js e numeração via lib_numeracao_dps.js —
// ajuste manual ref 95 -> próxima DPS 96) já estão provadas em simulação
// ([SIM_EMISSAO]/[SIM_NUMERACAO] 4/4). O que falta é limpar o ESTADO SUJO
// desta única fatura, que hoje bloqueia a reemissão (espelho manual reusaria
// o RPS 1630; vigília não reemite).
//
// Este migration NÃO emite nada e NÃO chama o provedor: apenas limpa o estado
// para que a PRÓXIMA emissão (manual pelo usuário via espelho, ou pela
// vigília) transmita limpo — RPS resolvido pela lib (ref 95 -> 96) e dhEmi de
// Brasília (-03:00). Idempotente: só age quando o estado sujo ainda está lá.
// Não toca na migration 1787100000002 (corrompida/travada) nem em nada além.

migrate(
  (app) => {
    var inv = null
    try {
      inv = app.findRecordById('invoices', 'rvxcb85q632rm3y')
    } catch (_) {
      console.log('[REARM_NFS048] Fatura rvxcb85q632rm3y não encontrada — nada a fazer.')
      return
    }
    var stServ = String(inv.getString('status_servico') || '')
    var refProv = String(inv.getString('numero_provedor') || '')
    var rps = String(inv.getInt('numero_rps') || '')
    if (stServ !== 'Erro' || refProv.indexOf('REC048') === -1) {
      console.log(
        '[REARM_NFS048] Estado já rearmed (status_servico=' +
          stServ +
          ', ref=' +
          (refProv || 'vazia') +
          ', rps=' +
          (rps || 'vazio') +
          ') — no-op idempotente.',
      )
      return
    }

    // 1) Sai do estado 'Erro' (fora da varredura de erro da vigília, que hoje
    //    só desiste para ela) e volta ao estado pré-emissão 'Pendente'
    //    (esse select aceita Pendente — mesma convenção do poller).
    inv.set('status_servico', 'Pendente')
    // 2) RPS rejeitado (1630) some: a próxima emissão resolve o RPS pela
    //    lib_numeracao_dps.js (ajuste manual ref 95 -> 96). Um eventual
    //    candidato <= 1629 continua coberto pela guarda de renumeração do
    //    caminho de emissão (espelha a lib em 4 pontos, v0.0.1167).
    inv.set('numero_rps', 0)
    // 3) Referência rejeitada no provedor some: espelho e rota de emissão
    //    tratam a fatura como transmissão nova (novo ref REC...).
    inv.set('numero_provedor', '')

    // 4) Rastro no histórico (array de objetos com strings — stringify antes
    //    de setar; nunca objeto/bytes Go crus no campo).
    var hist = []
    try {
      var raw = String(inv.getString('historico_status') || '')
      if (raw) hist = JSON.parse(raw)
    } catch (_) {
      hist = []
    }
    if (!Array.isArray(hist)) hist = []
    hist.unshift({
      data: new Date().toISOString(),
      usuario: 'sistema',
      usuario_nome: 'Rearmamento automático (migration)',
      status_anterior: 'Emitida',
      novo_status: 'Emitida',
      motivo:
        'Rearmamento da NFS-048: RPS 1630 rejeitado 4x (E0008 fuso + E0014 reuso) liberado. ' +
        'status_servico Erro->Pendente; numero_rps e numero_provedor limpos. A próxima emissão ' +
        '(manual pelo espelho ou pela vigília) resolve o RPS pela lib de numeração (ref 95 -> 96) ' +
        'e a dhEmi sai com fuso de Brasília (-03:00).',
    })
    inv.set('historico_status', JSON.stringify(hist.slice(0, 40)))

    app.save(inv)
    console.log(
      '[REARM_NFS048] NFS-048 rearmed: status_servico=Erro->Pendente; numero_rps 1630 limpo; ' +
        'numero_provedor REC048 limpo. Próxima emissão transmite com RPS da lib (96) e dhEmi -03:00.',
    )
  },
  (app) => {
    // Rollback: operação de estado pontual e idempotente — sem reversão.
    // Reaplicar o migration reexecuta apenas se o estado sujo voltar a existir.
  },
)
