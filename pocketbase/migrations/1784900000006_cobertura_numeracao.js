/// <reference path="../types.d.ts" />
/**
 * v0.0.679 — Numeração automática da Proposta de Cobertura (NNN/AA).
 *
 * 1. Campo numero_cobertura (text) na coleção proposal_coberturas: número mostrado
 *    no documento e no registro (ex.: 377/26), editável pelo usuário no modal.
 * 2. Contador persistido proximo_numero_cobertura (number) em fiscal_settings,
 *    semeado com o MAIOR número de proposta/cobertura já usado no banco + 27
 *    (proposals.numero, formatos "377/26", "PRP-258/26" e cobertura anterior).
 *    A cada geração o frontend comete o contador (+27); nada sobrescreve a proposta original.
 */
migrate(
  (app) => {
    const TAG = 'COBERTURA_NUMERACAO_001'
    const colecao = app.findCollectionByNameOrId('proposal_coberturas')
    if (!colecao.fields.getByName('numero_cobertura')) {
      colecao.fields.add(
        new Field({
          name: 'numero_cobertura',
          type: 'text',
          required: false,
        }),
      )
      app.save(colecao)
      console.log(`${TAG} campo numero_cobertura adicionado em proposal_coberturas`)
    }

    const fs = app.findCollectionByNameOrId('fiscal_settings')
    if (!fs.fields.getByName('proximo_numero_cobertura')) {
      fs.fields.add(
        new Field({
          name: 'proximo_numero_cobertura',
          type: 'number',
          required: false,
        }),
      )
      app.save(fs)
      console.log(`${TAG} campo proximo_numero_cobertura adicionado em fiscal_settings`)
    }

    // Semente do contador: maior número já usado em proposals e coberturas + 27
    const extrairNumero = (valor) => {
      const m = String(valor || '').match(/(\d+)\s*\/\s*(\d{1,4})\s*$/)
      return m ? parseInt(m[1], 10) : 0
    }
    let maior = 0
    for (const p of app.findRecordsByFilter('proposals', 'numero != ""', '-created', 500, 0)) {
      const n = extrairNumero(p.getString('numero'))
      if (n > maior) maior = n
    }
    for (const c of app.findRecordsByFilter(
      'proposal_coberturas',
      'numero_cobertura != ""',
      '-created',
      500,
      0,
    )) {
      const n = extrairNumero(c.getString('numero_cobertura'))
      if (n > maior) maior = n
    }
    const semente = maior + 27
    const fsRecs = app.findRecordsByFilter(
      'fiscal_settings',
      'singleton_key = "only"',
      '-created',
      1,
      0,
    )
    const fsRec = fsRecs[0]
    if (!fsRec) throw new Error('fiscal_settings singleton não encontrado')
    const atual = Math.floor(fsRec.getFloat('proximo_numero_cobertura') || 0)
    if (atual < semente) {
      fsRec.set('proximo_numero_cobertura', semente)
      app.save(fsRec)
      console.log(
        `${TAG} contador semeado: proximo_numero_cobertura=${semente} (maior usado=${maior} + 27)`,
      )
    } else {
      console.log(`${TAG} contador já em ${atual} (>= semente ${semente}), mantido`)
    }
  },
  (app) => {
    // Rollback: remove apenas os campos criados nesta migration (idempotente)
    try {
      const colecao = app.findCollectionByNameOrId('proposal_coberturas')
      if (colecao.fields.getByName('numero_cobertura')) {
        colecao.fields.removeByName('numero_cobertura')
        app.save(colecao)
      }
      const fs = app.findCollectionByNameOrId('fiscal_settings')
      if (fs.fields.getByName('proximo_numero_cobertura')) {
        fs.fields.removeByName('proximo_numero_cobertura')
        app.save(fs)
      }
    } catch (e) {
      console.warn('rollback COBERTURA_NUMERACAO_001:', e)
    }
  },
)
