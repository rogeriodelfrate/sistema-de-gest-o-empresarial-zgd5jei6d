/// <reference path="../pb_data/types.d.ts" />
// v0.0.700 — PROVA inline: isolar qual campo do update de company_settings rejeita.
// Resultado gravado em combined_rules (padrão de auditoria do projeto, migration
// 1741500165). Delete-only-on-revert: limpa a regra de prova ao reverter.
migrate(
  (app) => {
    let rec
    try {
      rec = app.findFirstRecordByFilter('company_settings', "singleton_key = 'only'")
    } catch (e) {
      rec = null
    }
    if (!rec) return

    const linhas = []
    const log = (s) => linhas.push(s)
    const png1px =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
    const big = 'data:image/png;base64,' + 'A'.repeat(1500000)

    const tentarSave = () => {
      try {
        app.Save(rec)
        return null
      } catch (e) {
        return String(e)
      }
    }

    // 1. save SEM nenhuma mudança (baseline: se falha, o registro está travado)
    log('BASELINE: ' + (tentarSave() || 'PASS'))

    // 2. data URL 1px em cada campo de assinatura
    rec.set('assinatura_url', png1px)
    log('assinatura_url 1px: ' + (tentarSave() || 'PASS'))

    rec.set('assinatura_contador_url', png1px)
    log('assinatura_contador_url 1px: ' + (tentarSave() || 'PASS'))

    // 3. data URL ~1.5MB em cada campo
    rec.set('assinatura_url', big)
    log('assinatura_url 1.5MB: ' + (tentarSave() || 'PASS'))
    rec.set('assinatura_contador_url', big)
    log('assinatura_contador_url 1.5MB: ' + (tentarSave() || 'PASS'))

    // 4. restaurar os dois campos ao que estava antes da prova
    rec.set('assinatura_url', '/assinatura-rd.png')
    rec.set('assinatura_contador_url', '')
    log('RESTAURAR: ' + (tentarSave() || 'PASS'))

    // grava o resultado em combined_rules
    const resumo = linhas.join(' | ')
    let regra = null
    try {
      regra = app.findFirstRecordByFilter('combined_rules', "slug = 'prova-assinaturas'")
    } catch (e) {
      regra = null
    }
    if (regra) {
      regra.set('observacao_pendente', resumo)
      regra.set('data_ultima_atualizacao', new Date().toISOString().replace('T', ' '))
      try {
        app.Save(regra)
      } catch (e) {
        console.log('PROVA: falha ao gravar em combined_rules: ' + String(e))
      }
    } else {
      const nova = new Record(app.findCollectionByNameOrId('combined_rules'))
      nova.set('titulo', 'PROVA assinaturas')
      nova.set('descricao', resumo)
      nova.set('status', 'provisorio')
      nova.set('slug', 'prova-assinaturas')
      nova.set('data_registro', new Date().toISOString().replace('T', ' '))
      try {
        app.Save(nova)
      } catch (e) {
        console.log('PROVA: falha ao criar em combined_rules: ' + String(e))
      }
    }
  },
  (app) => {
    try {
      const regra = app.findFirstRecordByFilter('combined_rules', "slug = 'prova-assinaturas'")
      app.delete(regra)
    } catch (_) {}
  },
)
