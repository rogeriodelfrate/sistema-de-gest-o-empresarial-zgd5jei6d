// pocketbase/hooks/route_emissoes_travadas.js — Peça 3
// =====================================================================
// GET /backend/v1/fiscal/emissoes-travadas
//
// Alimenta a aba "Emissões Travadas" do Hub Fiscal (read-only):
// lista os bloqueios fail-fast de emissão de contratos recorrentes
// (status BLOQUEADO_SOMA_DIVERGENTE gravado em invoices) com o motivo
// exato — sem expor mais nada.
//
// Sem auth check embutido: o fiscal_routes.js da plataforma já embute
// o auth do painel neste path e repassa o handler aqui (mesma mecânica
// do mount de rotas fiscal existente).
//
// v0.0.944: autocontida (nenhum require — quirk JSVM provado em
// produção: handler não enxerga globais de outros arquivos).
// =====================================================================
routerAdd('GET', '/backend/v1/fiscal/emissoes-travadas', (e) => {
  try {
    const travadas = []

    // Espelho da listagem da aba: faturas-mãe BLOQUEADO_SOMA_DIVERGENTE
    // (a trava da lib unificada grava status + motivo + soma_notas).
    let bloqueadas = []
    try {
      bloqueadas = $app
        .findRecordsByFilter('invoices', "status = 'BLOQUEADO_SOMA_DIVERGENTE'", '-updated', 200, 0)
        .slice(0, 200)
    } catch (errQ) {
      console.log('[EMISSOES_TRAVADAS] consulta base vazia/erro benigno: ' + String(errQ))
    }

    for (let i = 0; i < bloqueadas.length; i++) {
      const rec = bloqueadas[i]
      const item = {
        id: rec.id,
        numero: '',
        nome: '',
        cliente: '',
        contrato_id: '',
        valor_mensal: 0,
        soma_notas: 0,
        motivo: '',
        atualizado_em: rec.get('updated') || '',
      }
      try {
        item.numero = String(rec.get('numero') || '')
      } catch (_) {}
      try {
        item.nome = String(rec.get('descricao') || rec.get('titulo') || '')
      } catch (_) {}
      try {
        item.cliente = String(rec.get('cliente_nome') || rec.get('cliente') || '')
      } catch (_) {}
      try {
        item.contrato_id = String(rec.get('contrato_id') || '')
      } catch (_) {}
      try {
        item.motivo = String(rec.get('motivo') || '')
      } catch (_) {}
      try {
        item.soma_notas = Number(rec.get('soma_notas')) || 0
      } catch (_) {}
      try {
        item.valor_mensal = Number(rec.get('valor_mensal')) || 0
      } catch (_) {}
      travadas.push(item)
    }

    console.log(
      '[EMISSOES_TRAVADAS] GET — encontradas ' + travadas.length + ' emissão(ões) travada(s)',
    )

    const saida = {
      ok: true,
      total: travadas.length,
      emissoes_travadas: travadas,
      nota: 'Bloqueios fail-fast da emissão recorrente (soma das notas difere do valor_mensal). Read-only: nenhuma ação de desbloqueio aqui — corrija o contrato e reexecute a rotina manual.',
    }
    return e.json(200, saida)
  } catch (errG) {
    console.error('[EMISSOES_TRAVADAS] ERRO:', errG)
    return e.json(500, { ok: false, error: String(errG) })
  }
})
