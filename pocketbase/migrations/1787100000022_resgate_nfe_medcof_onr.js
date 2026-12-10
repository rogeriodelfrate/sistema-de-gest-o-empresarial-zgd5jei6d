/// <reference path="../pb_data/types.d.ts" />
// =============================================================================
// v0.0.1002 — RESGATE das NF-e MEDCOF 24694/24696/24699 para estado cancelável
// =============================================================================
// As 3 notas foram emitidas PELO SISTEMA via Focus (produção), mas estão no
// banco como registros manuais (provedor='manual', status='Cancelada') criados
// pela migration 1786700000000. Na SEFAZ elas continuam ATIVAS — o
// cancelamento lá não foi reconhecido — e o sistema não conseguia cancelá-las
// por não serem provenientes do provedor.
//
// O que esta migration faz (somente nos 3 ids, todos com provedor='manual' e
// status='Cancelada' — idempotente: depois do resgate provedor fica
// 'focus_nfe', então reexecutar não refaz nada e nunca desfaz um
// cancelamento já homologado):
//   - status: Cancelada → Emitida
//   - provedor: manual → focus_nfe (mesmo provedor das emissões normais de NF-e)
//   - numero_provedor: = chave de acesso (Focus localiza a nota pela chave)
//   - status_produto: Cancelado → Autorizada (nota está ATIVA na SEFAZ)
//   - historico_status: novo registro no topo com o motivo do resgate —
//     o histórico existente é PRESERVADO (nada é apagado)
//   - observacoes: marcador curto de rastreabilidade no fim do texto
// Valores, cliente, datas e chave de acesso: preservados sem alteração.
//
// 24694 fica SEM chave de acesso (chave_acesso_nfse vazio): resgatada, mas sem
// ref no provedor — o botão de cancelamento não aparece (o fluxo exige ref e
// chave). Relatado ao usuário; recuperação da chave depois, se possível.
// NÃO altera regra contábil, tela, serviço ou qualquer outro registro.
// SEM schema: somente campos já existentes.
// =============================================================================
migrate(
  (app) => {
    const IDS = ['3attf2y7ltxw7zh', 'yc4hn8j2jg9o1b6', 'bzsrtozkh0px4cg']
    const MOTIVO =
      'Resgate para cancelamento — registro estava como manual; nota emitida pelo sistema ' +
      'via Focus; cancelamento não reconhecido na SEFAZ (nota continua ATIVA). ' +
      'Estado restaurado: status Emitida, provedor focus_nfe, ref = chave de acesso.'

    for (let i = 0; i < IDS.length; i++) {
      let inv = null
      try {
        inv = app.findRecordById('invoices', IDS[i])
      } catch (_) {
        continue
      }
      // Idempotência: só resgata se ainda estiver no estado manual/cancelada
      if (String(inv.getString('provedor') || '') !== 'manual') continue
      if (String(inv.getString('status') || '') !== 'Cancelada') continue

      const num = inv.getString('numero')
      const chave = String(inv.getString('chave_acesso_nfse') || '')
        .replace(/\D/g, '')
        .trim()

      inv.set('status', 'Emitida')
      inv.set('provedor', 'focus_nfe')
      inv.set('status_produto', 'Autorizada')
      if (chave.length === 44) {
        inv.set('numero_provedor', chave)
      }

      // histórico: preserva o existente, adiciona o resgate no topo
      let hist = []
      try {
        const raw = inv.getString('historico_status')
        if (raw) hist = JSON.parse(raw)
      } catch (_) {}
      if (!Array.isArray(hist)) hist = []
      hist.unshift({
        data: new Date().toISOString(),
        usuario: 'sistema',
        usuario_nome: 'Resgate administrativo (migration v0.0.1002)',
        status_anterior: 'Cancelada',
        novo_status: 'Emitida',
        motivo:
          MOTIVO +
          (chave.length === 44
            ? ' Ref Focus: ' + chave
            : ' SEM chave de acesso — cancelamento via sistema BLOQUEADO até a chave ser recuperada.'),
      })
      inv.set('historico_status', JSON.stringify(hist))

      // marcador de rastreio nas observações (não sobrescreve o texto existente)
      inv.set(
        'observacoes',
        String(inv.getString('observacoes') || '') +
          ' | [RESGATE v0.0.1002] registro manual restaurado para Emitida/focus_nfe para permitir cancelamento na SEFAZ (Operação Não Realizada).',
      )

      app.save(inv)
      console.log('[RESGATE_1002] nota ' + num + ' resgatada (ref=' + (chave || 'AUSENTE') + ')')
    }
  },
  (app) => {
    // Down: nada — o resgate não é reversível por migration (histórico já anotado);
    // estado anterior preservado no historico_status de cada nota.
  },
)
