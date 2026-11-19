/// <reference path="../pb_data/types.d.ts" />
/**
 * v0.0.711 — Campos parceiro_* em company_settings (layouts de Cobertura
 * Protege / p-233-26-ready / RSFTI — dados da empresa parceira que entra no
 * documento gerado: endereço, CNPJ, contato, assinatura e logomarca).
 *
 * Mesmo padrão do carimbo_contabilidade_url (v0.0.707) e dos campos de
 * assinatura: TEXT com max 2.000.000 caracteres nos de imagem — aceita data
 * URL (o upload converte qualquer imagem p/ PNG antes de gravar); 500 nos de
 * texto. IDEMPOTENTE: reexecutar não duplica campo nem sobrescreve valor
 * gravado. NO-OP em banco vazio (coleção ausente). Não toca em outro campo.
 *
 * PROVA INLINE (banco real, NUNCA via HTTP ao próprio backend): grava e relê
 * um valor em cada campo novo com findRecordsByFilter (findFirstRecordByFilter
 * falha silenciosa no shrd03), confere valido=true e restaura o original.
 */
migrate(
  (app) => {
    const TAG = 'PARCEIRO_COBERTURA_001'
    const LIMITE_IMG = 2000000
    const LIMITE_TXT = 500

    // [nome, limite, é imagem]
    const CAMPOS = [
      ['parceiro_endereco', LIMITE_TXT, false],
      ['parceiro_cnpj', LIMITE_TXT, false],
      ['parceiro_contato_nome', LIMITE_TXT, false],
      ['parceiro_contato_info', LIMITE_TXT, false],
      ['parceiro_assinatura_url', LIMITE_IMG, true],
      ['parceiro_logomarca_url', LIMITE_IMG, true],
    ]

    let col
    try {
      col = app.findCollectionByNameOrId('company_settings')
    } catch (e) {
      console.log(`${TAG} company_settings não existe — banco vazio, no-op`)
      return
    }

    let alterou = false
    for (const [nome, limite, imagem] of CAMPOS) {
      if (!col.fields.getByName(nome)) {
        const campo = new TextField({ name: nome })
        campo.max = limite
        col.fields.add(campo)
        alterou = true
        console.log(`${TAG} campo ${nome} criado (max ${limite})`)
      } else {
        const campo = col.fields.getByName(nome)
        if (campo.max !== limite) {
          campo.max = limite
          alterou = true
          console.log(`${TAG} campo ${nome} existente — max ajustado para ${limite}`)
        } else {
          console.log(`${TAG} campo ${nome} já existe com max ${limite} — nada a fazer`)
        }
      }
    }
    if (alterou) app.save(col)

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

    for (const [nome, , imagem] of CAMPOS) {
      const valorProva = imagem ? dataUrlProva : 'PROVA-PARCEIRO-' + nome
      const valorOriginal = rec.get(nome) || ''
      try {
        rec.set(nome, valorProva)
        app.save(rec)
      } catch (e) {
        console.error(`${TAG} prova FALHOU ao gravar ${nome}: ${e}`)
        throw e
      }
      const rele = app.findRecordById('company_settings', rec.id)
      const lido = rele.get(nome) || ''
      const valido = lido === valorProva
      console.log(`${TAG} prova ${nome}: chars=${lido.length} valido=${valido}`)
      rele.set(nome, valorOriginal)
      app.save(rele)
      if (!valido) throw new Error(`${TAG} prova falhou em ${nome}: valor não sobreviveu ao banco`)
    }
    console.log(`${TAG} prova concluída — valores originais restaurados (idempotente)`)
  },
  (app) => {
    // Rollback: remove só os campos novos
    try {
      const col = app.findCollectionByNameOrId('company_settings')
      for (const [nome] of CAMPOS) {
        if (col.fields.getByName(nome)) col.fields.removeByName(nome)
      }
      app.save(col)
    } catch (e) {
      console.warn('rollback PARCEIRO_COBERTURA_001:', e)
    }
  },
)
