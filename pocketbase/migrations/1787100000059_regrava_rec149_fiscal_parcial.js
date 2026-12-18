/// <reference path="../pb_data/types.d.ts" />
/**
 * Migration 1787100000059 — REGRAVAÇÃO FISCAL DA REC-149 (proposta 438/26, parcial 25%)
 *
 * A REC-149 nasceu pelo formulário "Nova Fatura" (link_proposta vazio, só
 * link_orcamento) SEM o lado fiscal: status_servico vazio, nota_divisao
 * 'unica', tipo_documento_financeiro vazio — por isso não abria a seção de
 * emissão NFS-e ("Erro sistema. Não gerou nota").
 *
 * Esta migration grava SOMENTE o lado fiscal NFS-e no padrão emitível da
 * REC-148 (id 0mchkp200jwvgee, migration 058):
 *   status_servico='Pendente', nota_divisao='desdobrada_servico',
 *   tipo_documento_financeiro='fatura_mae' (e provedor='manual' se vazio).
 *
 * NÃO TOCA: valor (11196.69), valor_servicos, status, link_proposta,
 * link_orcamento, historico_status, itens, descontos.
 *
 * IDEMPOTENTE, com guardas e logs de início/fim/aborto. REC-148 jamais é
 * tocada (filtro por numero = 'REC-149' exato).
 */
migrate(
  (app) => {
    console.log('[migra 059 REC-149] INÍCIO — gravação do lado fiscal NFS-e')

    var faturas = app.findRecordsByFilter('invoices', "numero = 'REC-149'", '-created', 5, 0)
    if (faturas.length === 0) {
      console.log('[migra 059 REC-149] ABORTO: fatura REC-149 não encontrada')
      return
    }
    var inv = faturas[0]
    var invId = inv.get('id')

    var statusAtual = String(inv.get('status_servico') || '')
    var divisaoAtual = String(inv.get('nota_divisao') || '')
    var docAtual = String(inv.get('tipo_documento_financeiro') || '')

    // GUARDA DE IDEMPOTÊNCIA: só regrava se o lado fiscal estiver vazio
    if (statusAtual !== '') {
      console.log(
        '[migra 059 REC-149] ABORTO: status_servico já preenchido ("' +
          statusAtual +
          '") — nada a fazer',
      )
      return
    }

    console.log(
      '[migra 059 REC-149] fatura id=' +
        invId +
        ' valor=' +
        (Number(inv.get('valor')) || 0).toFixed(2) +
        ' status=' +
        String(inv.get('status') || '') +
        ' status_servico=(vazio) nota_divisao=' +
        (divisaoAtual || '(vazio)') +
        ' tipo_documento_financeiro=' +
        (docAtual || '(vazio)'),
    )

    inv.set('status_servico', 'Pendente')
    inv.set('nota_divisao', 'desdobrada_servico')
    inv.set('tipo_documento_financeiro', 'fatura_mae')
    if (!String(inv.get('provedor') || '')) inv.set('provedor', 'manual')
    app.save(inv)

    console.log(
      '[migra 059 REC-149] FIM — REC-149 regravada: status_servico=Pendente ' +
        'nota_divisao=desdobrada_servico tipo_documento_financeiro=fatura_mae',
    )
  },
  (app) => {
    // Revert: no-op (correção de dados pontual, não de estrutura)
  },
)
