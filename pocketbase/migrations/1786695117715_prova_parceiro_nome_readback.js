/// <reference path="../pb_data/types.d.ts" />
/**
 * v0.0.724 — PROVA de leitura/escrita do campo parceiro_nome em company_settings.
 *
 * A migration 1784900000099 já criou o campo com prova inline própria; esta
 * migração só REPETE a prova contra o banco VIVO (gravar valor de teste, relê,
 * conferir valido=true e restaurar o original) para dar prova concreta na
 * rodada de fechamento. IDEMPOTENTE e NO-OP em banco vazio.
 */
migrate(
  (app) => {
    const TAG = 'PROVA_PARCEIRO_NOME_READBACK'

    let col
    try {
      col = app.findCollectionByNameOrId('company_settings')
    } catch (e) {
      console.log(`${TAG} company_settings não existe — banco vazio, no-op`)
      return
    }
    if (!col.fields.getByName('parceiro_nome')) {
      throw new Error(`${TAG} campo parceiro_nome AUSENTE — migration 1784900000099 não aplicada`)
    }

    const registros = app.findRecordsByFilter('company_settings', 'id != ""', '-created', 1, 0)
    if (!registros || registros.length === 0) {
      console.log(`${TAG} sem registros de company_settings — prova pulada (no-op)`)
      return
    }
    const rec = registros[0]
    const valorProva = 'PROVA-READBACK-' + TAG
    const valorOriginal = rec.get('parceiro_nome') || ''

    rec.set('parceiro_nome', valorProva)
    app.save(rec)

    const rele = app.findRecordById('company_settings', rec.id)
    const lido = rele.get('parceiro_nome') || ''
    const valido = lido === valorProva
    console.log(`${TAG} prova parceiro_nome: chars=${lido.length} valido=${valido}`)

    rele.set('parceiro_nome', valorOriginal)
    app.save(rele)

    if (!valido) throw new Error(`${TAG} prova FALHOU: valor não sobreviveu ao banco`)
    const final = app.findRecordById('company_settings', rec.id).get('parceiro_nome') || ''
    console.log(
      `${TAG} valor de teste limpo (restaurado) — final='' ou original (${final.length} chars)`,
    )
  },
  (app) => {
    // Rollback: não remove nada — campo é da migration 1784900000099.
  },
)
