/// <reference path="../pb_data/types.d.ts" />
/**
 * v0.0.703 — Amplia o limite dos campos de assinatura em company_settings.
 *
 * CAUSA RAIZ do erro "assinatura_url: Must be no more than 5000 character(s)."
 * (Configurações → Empresa): os campos TEXT assinatura_url (migration 0010) e
 * assinatura_contador_url (migration 1784900000065) foram criados com max 5000 —
 * suficiente para caminhos de asset (/assinatura-rd.png) ou URL externa, mas NÃO
 * para uma assinatura real em data URL (data:image/png;base64,... varia de
 * ~50kb a ~500kb). O upload funciona e o save é rejeitado pelo validador.
 *
 * Correção ESTRUTURAL (vale para todos os updates futuros, não só o exemplo):
 * max = 2.000.000 caracteres (~1,45 MB de binário em base64) em AMBOS os campos.
 * Atribuição DIRETA na propriedade via JSVM (campo.max = 2000000 — o campo
 * obtido por getByName é um ponteiro; NÃO existe campo.set()).
 *
 * IDEMPOTENTE: se ambos já estiverem com o limite novo, é no-op.
 * NO-OP em banco vazio: a migration só altera a DEFINIÇÃO da coleção, nunca
 * registros; em uma cópia sem company_settings a coleção não existe e nada é
 * feito. NÃO altera nenhum outro campo do schema (restrito ao escopo).
 */
migrate(
  (app) => {
    const TAG = 'ASSINATURA_MAXLEN_001'
    const LIMITE = 2000000

    let colecao
    try {
      colecao = app.findCollectionByNameOrId('company_settings')
    } catch (e) {
      console.log(`${TAG} company_settings não existe — banco vazio, no-op`)
      return
    }

    const campos = ['assinatura_url', 'assinatura_contador_url']
    let alterado = false
    campos.forEach((nome) => {
      const campo = colecao.fields.getByName(nome)
      if (!campo) {
        console.log(`${TAG} campo ${nome} ausente — ignorado (não recriado)`)
        return
      }
      const antes = campo.max
      if (antes === LIMITE) {
        console.log(`${TAG} campo ${nome} já com max ${LIMITE} — nada a fazer`)
        return
      }
      // Atribuição DIRETA (JSVM: não existe campo.set())
      campo.max = LIMITE
      alterado = true
      console.log(`${TAG} campo ${nome}: max ${antes} → ${LIMITE}`)
    })

    if (alterado) app.save(colecao)
    console.log(`${TAG} concluída`)
  },
  (app) => {
    // Rollback: restaura o limite original (5000) dos dois campos
    try {
      const colecao = app.findCollectionByNameOrId('company_settings')
      ;['assinatura_url', 'assinatura_contador_url'].forEach((nome) => {
        const campo = colecao.fields.getByName(nome)
        if (campo) campo.max = 5000
      })
      app.save(colecao)
    } catch (e) {
      console.warn('rollback ASSINATURA_MAXLEN_001:', e)
    }
  },
)
