/// <reference path="../pb_data/types.d.ts" />
/**
 * v0.0.707 — Campo carimbo_contabilidade_url em company_settings (Carta de
 * Isenção — carimbo/assinatura da CONTABILIDADE sobre a linha do contador).
 *
 * Igual aos campos de assinatura (assinatura_url / assinatura_contador_url):
 * TEXT com max 2.000.000 caracteres — aceita data URL de imagem (o
 * SignatureUploadField converte qualquer imagem p/ PNG antes de gravar).
 * IDEMPOTENTE: reexecutar não duplica o campo nem sobrescreve valor gravado.
 * NO-OP em banco vazio (coleção ausente → nada feito). Não toca em nenhum
 * outro campo do schema.
 *
 * PROVA INLINE (roda contra o banco real aqui, nunca via HTTP ao próprio
 * backend — migrations de prova NÃO se auto-chamam): grava um data URL PNG
 * grande (>5000 chars) no campo novo com findRecordsByFilter (findFirstRecordByFilter
 * falha silenciosa no shrd03), relê e confere valido=true; depois restaura o
 * valor original (idempotente e sem lixo).
 */
migrate(
  (app) => {
    const TAG = 'CARIMBO_CONTABILIDADE_001'
    const NOME_CAMPO = 'carimbo_contabilidade_url'
    const LIMITE = 2000000

    let col
    try {
      col = app.findCollectionByNameOrId('company_settings')
    } catch (e) {
      console.log(`${TAG} company_settings não existe — banco vazio, no-op`)
      return
    }

    if (!col.fields.getByName(NOME_CAMPO)) {
      const campo = new TextField({ name: NOME_CAMPO })
      campo.max = LIMITE
      col.fields.add(campo)
      app.save(col)
      console.log(`${TAG} campo ${NOME_CAMPO} criado (max ${LIMITE})`)
    } else {
      // campo já existe: garante só o limite (idempotente)
      const campo = col.fields.getByName(NOME_CAMPO)
      if (campo.max !== LIMITE) {
        campo.max = LIMITE
        app.save(col)
        console.log(`${TAG} campo ${NOME_CAMPO} existente — max ajustado para ${LIMITE}`)
      } else {
        console.log(`${TAG} campo ${NOME_CAMPO} já existe com max ${LIMITE} — nada a fazer`)
      }
    }

    // ---------- PROVA INLINE (banco real, sem HTTP) ----------
    const registros = app.findRecordsByFilter('company_settings', 'id != ""', '-created', 1, 0)
    if (!registros || registros.length === 0) {
      console.log(`${TAG} prova: sem registros de company_settings — prova pulada (no-op)`)
      return
    }
    const rec = registros[0]

    // PNG 1×1 (ass. + IHDR + IEND) repetido para passar de 5000 chars
    const pngBase =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
    const dataUrlProva = 'data:image/png;base64,' + pngBase.repeat(140) // ~6160 chars

    const valorOriginal = rec.get(NOME_CAMPO) || ''
    try {
      rec.set(NOME_CAMPO, dataUrlProva)
      app.save(rec)
    } catch (e) {
      console.error(`${TAG} prova FALHOU ao gravar: ${e}`)
      throw e
    }

    // relê do banco e confere valido=true (gravado == lido)
    const rele = app.findRecordById('company_settings', rec.id)
    const lido = rele.get(NOME_CAMPO) || ''
    const valido = lido === dataUrlProva && lido.length > 5000
    console.log(
      `${TAG} prova gravar/ler: chars=${lido.length} (>5000: ${lido.length > 5000}) valido=${valido}`,
    )

    // restaura o valor original (a prova não deixa dado de teste no registro)
    rele.set(NOME_CAMPO, valorOriginal)
    app.save(rele)
    console.log(`${TAG} prova concluída — valor original restaurado (idempotente)`)

    if (!valido) throw new Error(`${TAG} prova falhou: data URL grande não sobreviveu ao banco`)
  },
  (app) => {
    // Rollback: remove o campo (nada mais é tocado)
    try {
      const col = app.findCollectionByNameOrId('company_settings')
      if (col.fields.getByName('carimbo_contabilidade_url')) {
        col.fields.removeByName('carimbo_contabilidade_url')
        app.save(col)
      }
    } catch (e) {
      console.warn('rollback CARIMBO_CONTABILIDADE_001:', e)
    }
  },
)
