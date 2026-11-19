/// <reference path="../pb_data/types.d.ts" />
/**
 * v0.0.722 — RSFTI EXCLUÍDO EM DEFINITIVO do layout de Cobertura (decisão do
 * usuário: "Rsfti pode excluir em definitivo pois não poderá ser usado").
 *
 * O enum `parceiro` da collection proposal_coberturas ficava com
 * ['protege','rsfti','ready']; fica ['protege','ready']. Regra do projeto: a
 * lista de valores de um select é alterada por ATRIBUIÇÃO DIRETA na
 * propriedade do campo (campo.values = [...]) — o getByName retorna ponteiro e
 * as mudanças valem sem reinsert (mesmo padrão da migration 1784900000010,
 * que fez campo.mimeTypes = [] direto; NÃO existe campo.setOptions/set).
 *
 * Nenhuma linha da collection usava 'rsfti' (confirmado por db_query antes da
 * migration — 0 registros com parceiro='rsfti'). Idempotente.
 */
migrate(
  (app) => {
    const TAG = 'COBERTURA_REMOVE_RSFTI_001'
    const colecao = app.findCollectionByNameOrId('proposal_coberturas')
    const campo = colecao.fields.getByName('parceiro')
    if (!campo) throw new Error('campo parceiro não encontrado em proposal_coberturas')
    const antes = JSON.stringify(campo.values || [])
    if (antes === JSON.stringify(['protege', 'ready'])) {
      console.log(`${TAG} enum parceiro já sem rsfti — nada a fazer`)
      return
    }
    campo.values = ['protege', 'ready']
    app.save(colecao)
    console.log(`${TAG} enum parceiro agora ['protege','ready'] (era ${antes})`)
  },
  (app) => {
    // Rollback: restaura a lista original (comportamento pré-v0.0.722)
    try {
      const colecao = app.findCollectionByNameOrId('proposal_coberturas')
      const campo = colecao.fields.getByName('parceiro')
      if (campo) {
        campo.values = ['protege', 'rsfti', 'ready']
        app.save(colecao)
      }
    } catch (e) {
      console.warn('rollback COBERTURA_REMOVE_RSFTI_001:', e)
    }
  },
)
