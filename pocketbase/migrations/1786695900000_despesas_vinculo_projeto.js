/// <reference path="../pb_data/types.d.ts" />
//
// v0.0.795 — Peça 1 do refinamento do fluxo "Lançamento de Despesas".
// REGRA ESTRUTURAL (vale para todo lançamento do tipo, incluindo backfill):
//   - Vínculo de despesa a projeto (proposta ou OS) só pode ser EFETIVADO se
//     o CONTROLE FINANCEIRO do projeto já existir (coleção `projects` com
//     proposta/ordem_servico apontando para o vínculo).
//   - Sem controle, a despesa é SALVA como 'pendente_vinculo' (não descarta
//     dados nem foto) para o gestor finalizar o apontamento depois.
//   - Vínculos Administrativo/Operacional/Outro: computados normalmente,
//     sem depender de controle financeiro.
//
// Estrutura: novo valor 'proposta' em vinculo_tipo, novo valor
// 'pendente_vinculo' em status, novo campo relation vinculo_proposta,
// índice do vínculo e BACKFILL idempotente (despesas antigas com vínculo OS
// sem controle financeiro passam a pendente de vinculo).
//
// O enforcement em runtime (mensagem exata ao usuário) vive no hook
// expense_vinculo_guard.js; a prova inline está na migration 1786695900001.
migrate(
  (app) => {
    const TAG = 'DESPESAS-VINCULO-PROJETO'
    const col = app.findCollectionByNameOrId('expense_entries')

    // --- 1. vinculo_tipo: novo valor 'proposta' -------------------------
    const fV = col.fields.getByName('vinculo_tipo')
    if (fV && Array.isArray(fV.values) && fV.values.indexOf('proposta') === -1) {
      fV.values.push('proposta')
      console.log(TAG + " vinculo_tipo: valor 'proposta' adicionado.")
    }

    // --- 2. status: novo valor 'pendente_vinculo' -----------------------
    const fS = col.fields.getByName('status')
    if (fS && Array.isArray(fS.values) && fS.values.indexOf('pendente_vinculo') === -1) {
      fS.values.push('pendente_vinculo')
      console.log(TAG + " status: valor 'pendente_vinculo' adicionado.")
    }

    // --- 3. campo relation vinculo_proposta -> proposals ----------------
    if (!col.fields.getByName('vinculo_proposta')) {
      const pCol = app.findCollectionByNameOrId('proposals')
      col.fields.add(
        new RelationField({
          name: 'vinculo_proposta',
          collectionId: pCol.id,
          cascadeDelete: false,
          maxSelect: 1,
        }),
      )
      console.log(TAG + " campo relation 'vinculo_proposta' adicionado.")
    }

    // --- 4. índices (nomes finais, padrão da corretiva 1786695800003) ---
    col.indexes = [
      'CREATE INDEX idx_expense_entries_data_despesa ON {{expense_entries}} ([[data_despesa]])',
      'CREATE INDEX idx_expense_entries_vinculo_os ON {{expense_entries}} ([[vinculo_os]])',
      'CREATE INDEX idx_expense_entries_usuario ON {{expense_entries}} ([[usuario]])',
      'CREATE INDEX idx_expense_entries_vinculo_proposta ON {{expense_entries}} ([[vinculo_proposta]])',
    ]

    app.save(col)

    // --- 5. BACKFILL idempotente ----------------------------------------
    // Despesas antigas com vínculo OS sem controle financeiro (nenhum
    // project apontando para a OS) passam a 'pendente_vinculo'.
    try {
      const osSemControle = []
      const comOs = app.findRecordsByFilter(
        'expense_entries',
        "vinculo_tipo = 'os'",
        '-created',
        500,
        0,
      )
      for (let i = 0; i < comOs.length; i++) {
        const osId = String(comOs[i].getString('vinculo_os') || '')
        if (!osId) continue
        const temControle =
          app.findRecordsByFilter('projects', 'ordem_servico = "' + osId + '"', 'id', 1, 0).length >
          0
        if (!temControle) osSemControle.push(comOs[i])
      }
      for (let j = 0; j < osSemControle.length; j++) {
        if (osSemControle[j].getString('status') === 'pendente_vinculo') continue
        osSemControle[j].set('status', 'pendente_vinculo')
        app.save(osSemControle[j])
        console.log(TAG + ' backfill: despesa ' + osSemControle[j].id + ' -> pendente_vinculo.')
      }
      console.log(
        TAG + ' backfill concluído: ' + osSemControle.length + ' registro(s) ajustado(s).',
      )
    } catch (eBack) {
      console.log(TAG + ' backfill: ' + (eBack && eBack.message ? eBack.message : String(eBack)))
    }
  },
  (app) => {
    // down: nada — o contrato final é o vigente
  },
)
