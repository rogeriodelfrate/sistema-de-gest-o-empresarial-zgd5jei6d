/// <reference path="../pb_data/types.d.ts" />
/**
 * v0.0.690 — Correção do bug "Erro ao gerar cobertura: Failed to create record."
 * (proposta 408/26, número 663/26, parceiro Protege).
 *
 * Causa raiz: o campo `arquivo` (file, required) foi criado com a restrição
 * mimeTypes: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'].
 * O PocketBase valida o mimetype pelo CONTEÚDO (sniffing de bytes via
 * gabriel-vasile/mimetype), não pela extensão — e um .docx é um ZIP, detectado
 * como "application/zip". Resultado: todo create multipart do frontend era
 * rejeitado com 400 "Failed to create record." (validation_invalid_mime_type).
 *
 * Correção estrutural (vale para todos os registros futuros da coleção, não só o
 * exemplo): mimeTypes = [] no campo `arquivo` (validador desabilitado quando a
 * lista está vazia), mantendo required, maxSelect=1 e maxSize=20MB. Idempotente.
 *
 * APIs usadas (v0.36 JSVM — documentação FileField/Collection):
 *   campo.mimeTypes = []           // atribuição DIRETA na propriedade; o campo
 *                                  // obtido é um ponteiro e as modificações valem
 *                                  // sem reinsert. NÃO existe campo.set() — essa
 *                                  // era a causa do "Object has no member 'set'".
 *   app.save(colecao)              // persiste a alteração da coleção.
 *
 * NÃO altera: fórmulas (fator = 1 + percentual/100; PL=(PV×índice)/(Prazo/2)),
 * contador de numeração (seed 443, +27, NNN/AA), modelos Word, proposta original
 * e nenhum outro módulo.
 */
migrate(
  (app) => {
    const TAG = 'COBERTURA_FIX_MIME_001'
    const colecao = app.findCollectionByNameOrId('proposal_coberturas')
    const campo = colecao.fields.getByName('arquivo')
    if (!campo) throw new Error('campo arquivo não encontrado em proposal_coberturas')
    if (campo.type && campo.type() !== 'file') {
      throw new Error(
        `campo arquivo inesperado: tipo ${campo.type()} (esperado file) — abortando sem alterar`,
      )
    }
    const antes = JSON.stringify(campo.mimeTypes || [])
    if (antes === '[]') {
      console.log(`${TAG} campo arquivo já sem mimeTypes — nada a fazer`)
      return
    }
    // Atribuição DIRETA (o getByName retorna ponteiro; mudanças valem sem reinsert)
    campo.mimeTypes = []
    app.save(colecao)
    console.log(
      `${TAG} mimeTypes removidos do campo arquivo (era ${antes}; required/maxSize mantidos)`,
    )
  },
  (app) => {
    // Rollback: restaura a restrição original (comportamento pré-v0.0.690)
    try {
      const colecao = app.findCollectionByNameOrId('proposal_coberturas')
      const campo = colecao.fields.getByName('arquivo')
      if (campo) {
        campo.mimeTypes = [
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        ]
        app.save(colecao)
      }
    } catch (e) {
      console.warn('rollback COBERTURA_FIX_MIME_001:', e)
    }
  },
)
