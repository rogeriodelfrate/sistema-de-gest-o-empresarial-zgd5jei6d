/// <reference path="../hooks/types.d.ts" />
/**
 * 1765740000001_svc527_unidade_mes.js
 * FECHAMENTO locação Toulousse: SVC-527 "Locação de Equipamentos / Sistemas"
 * (id ealjp9e6j2up2hj) deve ter unidade_comercial="MÊS" (locação de bens móveis é
 * faturada por mês — LC 116 3.01 / cIndOp 010103), não "H".
 * Idempotente: só grava se hoje for "H"; base ausente é no-op. Nunca exclui nem
 * altera outro campo do registro.
 */
migrate(
  (app) => {
    let svc = null
    try {
      svc = app.findRecordById('products', 'ealjp9e6j2up2hj')
    } catch (e) {
      console.log('[svc527-unidade-mes] base sem o registro ealjp9e6j2up2hj — no-op')
      return
    }
    const atual = svc.get('unidade_comercial')
    if (atual !== 'H') {
      console.log(
        '[svc527-unidade-mes] pulado: unidade_comercial atual = ' +
          JSON.stringify(atual) +
          ' (esperado "H" para corrigir)',
      )
      return
    }
    svc.set('unidade_comercial', 'MÊS')
    app.save(svc)
    console.log('[svc527-unidade-mes] SVC-527 unidade_comercial: "H" -> "MÊS" ok')
  },
  (app) => {
    // down: só volta para "H" se estiver em "MÊS"; base vazia é no-op
    try {
      const svc = app.findRecordById('products', 'ealjp9e6j2up2hj')
      if (svc.get('unidade_comercial') === 'MÊS') {
        svc.set('unidade_comercial', 'H')
        app.save(svc)
      }
    } catch (e) {}
  },
)
