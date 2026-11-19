/// <reference path="../pb_data/types.d.ts" />
// v0.0.700 — PROVA inline: isolar qual campo do update de company_settings rejeita.
// USA findRecordsByFilter (findFirstRecordByFilter falha silenciosamente no shrd03,
// ver migrations 1784900000009/0016). Resultado gravado em combined_rules
// (padrão de auditoria do projeto, migration 1741500165).
migrate(
  (app) => {
    const recs = app.findRecordsByFilter('company_settings', "singleton_key = 'only'", '', 1, 0)
    if (!recs || recs.length === 0) return
    const rec = recs[0]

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
      const arr = app.findRecordsByFilter('combined_rules', "slug = 'prova-assinaturas'", '', 1, 0)
      if (arr && arr.length > 0) regra = arr[0]
    } catch (e) {
      regra = null
    }
    if (regra) {
      regra.set('observacao_pendente', resumo)
      regra.set('data_ultima_atualizacao', new Date().toISOString().replace('T', ' '))
      try {
        app.Save(regra)
        console.log('[prova-assinaturas] gravado em combined_rules (update)')
      } catch (e) {
        console.log('[prova-assinaturas] falha ao atualizar combined_rules: ' + String(e))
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
        console.log('[prova-assinaturas] gravado em combined_rules (create)')
      } catch (e) {
        console.log('[prova-assinaturas] falha ao criar em combined_rules: ' + String(e))
      }
    }
  },
  (app) => {
    try {
      const arr = app.findRecordsByFilter('combined_rules', "slug = 'prova-assinaturas'", '', 1, 0)
      if (arr && arr.length > 0) app.delete(arr[0])
    } catch (_) {}
  },
)
