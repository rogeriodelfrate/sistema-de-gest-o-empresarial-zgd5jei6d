/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    // EXCLUSÃO AUTORIZADA PELO USUÁRIO: Apenas REC-023 (duplicata de serviços criada na reemissão às 22:16 UTC)
    // ID confirmado: kg07bxoz1pq34vn
    // PRESERVAR ESTRITAMENTE: REC-020, REC-020-PRD, REC-020-SRV, REC-021, REC-022, NF-e 246701 e todos os demais.
    try {
      const rec023 = app.findFirstRecordByData('invoices', 'id', 'kg07bxoz1pq34vn')
      if (rec023) {
        const num = rec023.getString('numero')
        if (num === 'REC-023') {
          app.delete(rec023)
          console.log('[1741500321_delete_rec023] Registro duplicado REC-023 excluído com sucesso.')
        } else {
          console.warn(
            '[1741500321_delete_rec023] ID não corresponde a REC-023; exclusão abortada por segurança:',
            num,
          )
        }
      } else {
        console.log('[1741500321_delete_rec023] REC-023 já não existia no banco.')
      }
    } catch (err) {
      console.warn('[1741500321_delete_rec023] Aviso ao excluir REC-023:', err)
    }
  },
  (app) => {
    // Reversão no-op intencional para evitar recriar registro duplicado excluído
  },
)
