/// <reference path="../pb_data/types.d.ts" />
/**
 * v0.0.723 — Campo parceiro_nome em company_settings.
 *
 * Nome/razão social da EMPRESA PARCEIRA (Coberturas). Hoje o rodapé do layout
 * Protege usa o campo `nome` (empresa RD) e sai "RD ENGENHARIA E SEGURANÇA"
 * abaixo da assinatura — o usuário apontou que ali deve entrar o nome da
 * parceira. Mesmo padrão dos demais campos parceiro_* (v0.0.711): TEXT 500.
 *
 * IDEMPOTENTE: reexecutar não duplica campo nem sobrescreve valor gravado.
 * NO-OP em banco vazio (coleção ausente). Não toca em outro campo.
 *
 * PROVA INLINE (banco real, NUNCA via HTTP ao próprio backend): grava e relê
 * um valor no campo novo, confere valido=true e restaura o original.
 */
migrate(
  (app) => {
    const TAG = 'PARCEIRO_COBERTURA_002'
    const LIMITE_TXT = 500

    let col
    try {
      col = app.findCollectionByNameOrId('company_settings')
    } catch (e) {
      console.log(`${TAG} company_settings não existe — banco vazio, no-op`)
      return
    }

    if (!col.fields.getByName('parceiro_nome')) {
      const campo = new TextField({ name: 'parceiro_nome' })
      campo.max = LIMITE_TXT
      col.fields.add(campo)
      app.save(col)
      console.log(`${TAG} campo parceiro_nome criado (max ${LIMITE_TXT})`)
    } else {
      const campo = col.fields.getByName('parceiro_nome')
      if (campo.max !== LIMITE_TXT) {
        campo.max = LIMITE_TXT
        app.save(col)
        console.log(`${TAG} campo parceiro_nome existente — max ajustado para ${LIMITE_TXT}`)
      } else {
        console.log(`${TAG} campo parceiro_nome já existe — nada a fazer`)
      }
    }

    // ---------- PROVA INLINE (banco real, sem HTTP) ----------
    const registros = app.findRecordsByFilter('company_settings', 'id != ""', '-created', 1, 0)
    if (!registros || registros.length === 0) {
      console.log(`${TAG} prova: sem registros de company_settings — prova pulada (no-op)`)
      return
    }
    const rec = registros[0]
    const valorProva = 'PROVA-PARCEIRO_NOME-' + TAG
    const valorOriginal = rec.get('parceiro_nome') || ''
    try {
      rec.set('parceiro_nome', valorProva)
      app.save(rec)
    } catch (e) {
      console.error(`${TAG} prova FALHOU ao gravar parceiro_nome: ${e}`)
      throw e
    }
    const rele = app.findRecordById('company_settings', rec.id)
    const lido = rele.get('parceiro_nome') || ''
    const valido = lido === valorProva
    console.log(`${TAG} prova parceiro_nome: chars=${lido.length} valido=${valido}`)
    rele.set('parceiro_nome', valorOriginal)
    app.save(rele)
    if (!valido) throw new Error(`${TAG} prova falhou: valor não sobreviveu ao banco`)
    console.log(`${TAG} prova concluída — valor original restaurado (idempotente)`)
  },
  (app) => {
    // Rollback: remove só o campo novo
    try {
      const col = app.findCollectionByNameOrId('company_settings')
      if (col.fields.getByName('parceiro_nome')) col.fields.removeByName('parceiro_nome')
      app.save(col)
    } catch (e) {
      console.warn('rollback PARCEIRO_COBERTURA_002:', e)
    }
  },
)
