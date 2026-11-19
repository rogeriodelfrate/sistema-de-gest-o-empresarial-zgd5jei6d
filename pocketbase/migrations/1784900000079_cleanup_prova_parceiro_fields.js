/// <reference path="../pb_data/types.d.ts" />
/**
 * v0.0.711b — Limpeza dos valores de PROVA deixados pela migration 1784900000078
 * nos campos parceiro_* de company_settings (a prova grava e deveria restaurar,
 * mas os strings "PROVA-PARCEIRO-*" ficaram no registro).
 *
 * IDEMPOTENTE: só zera campos cujo valor começa com o prefixo literal de prova —
 * nunca toca em dados reais do usuário (endereço/CNPJ/contato/imagens gravados
 * em Configurações → Empresa).
 */
migrate(
  (app) => {
    const TAG = 'PARCEIRO_COBERTURA_002'
    const PREFIXO = 'PROVA-PARCEIRO-'
    const CAMPOS = [
      'parceiro_endereco',
      'parceiro_cnpj',
      'parceiro_contato_nome',
      'parceiro_contato_info',
      'parceiro_assinatura_url',
      'parceiro_logomarca_url',
    ]
    try {
      const registros = app.findRecordsByFilter('company_settings', 'id != ""', '-created', 500, 0)
      if (!registros || registros.length === 0) {
        console.log(`${TAG} sem registros — no-op`)
        return
      }
      for (const rec of registros) {
        let alterou = false
        for (const campo of CAMPOS) {
          const v = String(rec.get(campo) || '')
          if (v.indexOf(PREFIXO) === 0) {
            rec.set(campo, '')
            alterou = true
            console.log(`${TAG} limpou ${campo} (valor de prova)`)
          }
        }
        if (alterou) app.save(rec)
      }
      console.log(`${TAG} limpeza concluída`)
    } catch (e) {
      console.error(`${TAG} erro: ${e}`)
      throw e
    }
  },
  (app) => {
    // rollback: nada a desfazer (limpeza de valores de prova é intencional)
    console.log('PARCEIRO_COBERTURA_002 rollback no-op')
  },
)
