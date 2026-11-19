/// <reference path="../pb_data/types.d.ts" />
/**
 * v0.0.712 — Limpeza complementar do resíduo de PROVA deixado pela migration
 * 1784900000078 em parceiro_assinatura_url: um PNG 1×1 de teste CONCATENADO
 * (dois data URLs `data:image/png;base64,...` na sequência), que a cleanup 0079
 * não cobriu porque ela só limpava o prefixo "PROVA-PARCEIRO-".
 *
 * IDEMPOTENTE: só zera o campo quando o valor é claramente resíduo de prova —
 * dois data URLs PNG concatenados. Nunca toca em data URL único e válido
 * (imagem real gravada em Configurações → Empresa).
 */
migrate(
  (app) => {
    const TAG = 'PARCEIRO_COBERTURA_003'
    try {
      const registros = app.findRecordsByFilter('company_settings', 'id != ""', '-created', 500, 0)
      if (!registros || registros.length === 0) {
        console.log(`${TAG} sem registros — no-op`)
        return
      }
      for (const rec of registros) {
        const v = String(rec.get('parceiro_assinatura_url') || '')
        const ocorrencias = v.split('data:image/png;base64,').length - 1
        if (v.indexOf('data:image/png;base64,') === 0 && ocorrencias > 1) {
          rec.set('parceiro_assinatura_url', '')
          app.save(rec)
          console.log(
            `${TAG} limpou parceiro_assinatura_url (resíduo de prova: ${ocorrencias} data URLs concatenadas, ${v.length} chars)`,
          )
        }
      }
      console.log(`${TAG} limpeza concluída`)
    } catch (e) {
      console.error(`${TAG} erro: ${e}`)
      throw e
    }
  },
  (app) => {
    // rollback: nada a desfazer (limpeza de resíduo de prova é intencional)
    console.log('PARCEIRO_COBERTURA_003 rollback no-op')
  },
)
