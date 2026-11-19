/// <reference path="../pb_data/types.d.ts" />
/**
 * v0.0.712b — Limpeza + diagnóstico do resíduo de PROVA em parceiro_assinatura_url
 * (a 0080 aplicou mas o registro não mudou — sem log visível de "limpou").
 *
 * Diferenças vs 0080: filtro VAZIO (garante que não é problema de sintaxe de
 * filtro), loga contagem/tamanho/ocorrências de cada registro.
 * IDEMPOTENTE: só zera quando há 2+ data URLs PNG concatenadas (resíduo de prova).
 */
migrate(
  (app) => {
    const TAG = 'PARCEIRO_COBERTURA_004'
    try {
      const registros = app.findRecordsByFilter('company_settings', '', '-created', 500, 0)
      console.log(`${TAG} registros encontrados: ${registros ? registros.length : 'null'}`)
      if (!registros || registros.length === 0) return
      for (const rec of registros) {
        const v = String(rec.get('parceiro_assinatura_url') || '')
        const ocorrencias = v.split('data:image/png;base64,').length - 1
        console.log(`${TAG} rec=${rec.id} len=${v.length} ocorrencias=${ocorrencias}`)
        if (ocorrencias > 1) {
          rec.set('parceiro_assinatura_url', '')
          app.save(rec)
          console.log(`${TAG} limpou parceiro_assinatura_url de ${rec.id}`)
        }
      }
      console.log(`${TAG} limpeza concluída`)
    } catch (e) {
      console.error(`${TAG} erro: ${e}`)
      throw e
    }
  },
  (app) => {
    console.log('PARCEIRO_COBERTURA_004 rollback no-op')
  },
)
