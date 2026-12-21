/// <reference path="../hooks/_types.d.ts" />
/**
 * Migration 1787100000063 — campos de AJUSTE MANUAL DA NUMERAÇÃO de DPS
 * (NFS-e) na coleção fiscal_settings.
 *
 * CONTEXTO (v0.0.1124/1125): o usuário ajustou MANUALMENTE o Próximo DPS para
 * 95 na tela de Configurações (decisão operacional dele). A guarda central
 * backend (pocketbase/hooks/lib_numeracao_guard.js, v0.0.1124) já protege o
 * contador por COMPARAÇÃO DE VALORES — automação nunca reduz proximo_numero_nfse
 * — e NÃO lê nenhum campo de ajuste manual. Esta migration cria o registro
 * persistente do ajuste, que a TELA de Configurações grava quando o usuário
 * salva um Próximo DPS manualmente (front v0.0.1125) — nenhum hook é alterado.
 *
 * Campos novos (nomes alinhados com a tarefa; a guarda não consulta nenhum
 * campo, então os nomes aqui definidos passam a ser a convenção):
 *   - numeracao_ajuste_manual (bool)   — houve ajuste manual do usuário?
 *   - numeracao_ajuste_manual_em (date) — quando (data/hora do salvar)
 *
 * Idempotente: só adiciona quando o campo não existe. Callback migrate(app)
 * (JSVM recebe `app`, não $app). Migration é TRAVADA ao aplicar — se falhar,
 * criar versão nova, nunca reescrever esta. A 1787100000002 está corrompida e
 * travada pela plataforma — NÃO tocar.
 */
migrate(
  (app) => {
    console.log(
      '[migra 063 AJUSTE_MANUAL] INÍCIO — campos numeracao_ajuste_manual(_em) em fiscal_settings',
    )

    const collection = app.findCollectionByNameOrId('fiscal_settings')

    const jaTemBool = collection.fields.some(function (f) {
      return f.name === 'numeracao_ajuste_manual'
    })
    if (!jaTemBool) {
      collection.fields.add(
        new Field({
          name: 'numeracao_ajuste_manual',
          type: 'bool',
          required: false,
        }),
      )
      console.log('[migra 063 AJUSTE_MANUAL] campo numeracao_ajuste_manual (bool) adicionado')
    } else {
      console.log(
        '[migra 063 AJUSTE_MANUAL] campo numeracao_ajuste_manual já existe — nada alterado',
      )
    }

    const jaTemData = collection.fields.some(function (f) {
      return f.name === 'numeracao_ajuste_manual_em'
    })
    if (!jaTemData) {
      collection.fields.add(
        new Field({
          name: 'numeracao_ajuste_manual_em',
          type: 'date',
          required: false,
        }),
      )
      console.log('[migra 063 AJUSTE_MANUAL] campo numeracao_ajuste_manual_em (date) adicionado')
    } else {
      console.log(
        '[migra 063 AJUSTE_MANUAL] campo numeracao_ajuste_manual_em já existe — nada alterado',
      )
    }

    app.save(collection)

    // Prova de leitura pós-save (lição v0.0.1078: migration silenciosa custa rework)
    const fs = app.findFirstRecordByData('fiscal_settings', 'singleton_key', 'only')
    if (fs) {
      var leuBool = false
      var leuData = ''
      try {
        leuBool = fs.getBool('numeracao_ajuste_manual') || false
      } catch (_) {}
      try {
        leuData = String(fs.getDateTimeString('numeracao_ajuste_manual_em') || '')
      } catch (_) {}
      console.log(
        '[migra 063 AJUSTE_MANUAL] FIM — leitura pós-save: numeracao_ajuste_manual=' +
          String(leuBool) +
          ' numeracao_ajuste_manual_em=' +
          (leuData || '(vazio)'),
      )
    } else {
      console.log(
        '[migra 063 AJUSTE_MANUAL] FIM — fiscal_settings sem registro (base vazia), campos criados',
      )
    }
  },
  (app) => {
    const collection = app.findCollectionByNameOrId('fiscal_settings')
    if (collection.fields.getByName('numeracao_ajuste_manual')) {
      collection.fields.removeByName('numeracao_ajuste_manual')
    }
    if (collection.fields.getByName('numeracao_ajuste_manual_em')) {
      collection.fields.removeByName('numeracao_ajuste_manual_em')
    }
    app.save(collection)
  },
)
