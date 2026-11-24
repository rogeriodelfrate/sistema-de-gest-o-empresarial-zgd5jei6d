/// <reference path="../pb_data/types.d.ts" />
//
// Lançamento de Despesas em campo (módulo Operacional / Diário de Bordo).
// CORRETIVA: alinha a coleção `expense_entries` (criada por 1786695800001) ao
// contrato final usado pelo serviço despesasCampoService.ts:
//   data -> data_despesa | ordem_servico -> vinculo_os | os_id -> os
//
// IDEMPOTENTE: renomeia só se o nome antigo existir; em banco nunca aplicado
// (ou já alinhado) nada a fazer.
//
// IMPORTANTE (SQLite/JSVM): a causa do erro "Failed to create index
// idx_expense_entries_data - no such column: data" é que a coleção declara o
// índice na SQL original (sobre a coluna `data`), e o PocketBase tenta
// sincronizar essa SQL ao salvar — depois do rename a coluna não existe mais.
// Ordem da corretiva:
//   1) DROP cru dos índices antigos (SQLite não segue RENAME COLUMN)
//   2) RENAME das colunas no esquema PocketBase
//   3) reescrever col.indexes com SQL sobre os NOMES FINAIS
//   4) app.save(col) — a sincronização de índices passa a usar os nomes novos
//
// Coleção própria — não reutiliza `expenses` do Financeiro (modelo de dados
// diferente: vínculo OS/Operacional/Administrativo/Outro, foto, leitura).
migrate(
  (app) => {
    const TAG = 'CORRETIVA-DESPESAS-CAMPO'
    let col
    try {
      col = app.findCollectionByNameOrId('expense_entries')
    } catch (e) {
      console.log(TAG + ' coleção expense_entries inexistente — no-op.')
      return
    }

    // --- 1. DROP cru dos índices que referenciam colunas a renomear ------
    var idxDrops = [
      'DROP INDEX IF EXISTS idx_expense_entries_data',
      'DROP INDEX IF EXISTS idx_expense_entries_ordem_servico',
      'DROP INDEX IF EXISTS idx_expense_entries_vinculo_os',
      'DROP INDEX IF EXISTS idx_expense_entries_data_despesa',
    ]
    for (var i = 0; i < idxDrops.length; i++) {
      try {
        $app.db().newQuery(idxDrops[i]).execute()
      } catch (eDrop) {
        console.log(
          TAG + ' drop índice: ' + (eDrop && eDrop.message ? eDrop.message : String(eDrop)),
        )
      }
    }

    // --- 2. renomeia campo de data: data -> data_despesa -----------------
    try {
      const fData = col.fields.getByName('data')
      if (fData) {
        fData.name = 'data_despesa'
        console.log(TAG + ' campo data -> data_despesa')
      }
    } catch (_) {
      /* já renomeado */
    }

    // --- 3. renomeia campo de vínculo OS: ordem_servico -> vinculo_os ----
    try {
      const fOs = col.fields.getByName('ordem_servico')
      if (fOs) {
        fOs.name = 'vinculo_os'
        console.log(TAG + ' campo ordem_servico -> vinculo_os')
      }
    } catch (_) {
      /* já renomeado */
    }

    // --- 4. valores do select vinculo_tipo: os_id -> os ------------------
    try {
      const fV = col.fields.getByName('vinculo_tipo')
      if (fV && Array.isArray(fV.values)) {
        const idx = fV.values.indexOf('os_id')
        if (idx !== -1) fV.values[idx] = 'os'
        console.log(TAG + ' vinculo_tipo os_id -> os')
      }
    } catch (_) {
      /* já ajustado */
    }

    // --- 5. campo leitura: garantir comprovante_leitura_json -------------
    try {
      const fL = col.fields.getByName('leitura_json')
      if (fL) {
        fL.name = 'comprovante_leitura_json'
        console.log(TAG + ' campo leitura_json -> comprovante_leitura_json')
      }
    } catch (_) {
      /* já renomeado */
    }

    // --- 6. reescreve os índices DECLARADOS da coleção -------------------
    // A SQL antiga (sobre `data`) é exatamente o que o PocketBase tentava
    // sincronizar e falhava. Os índices finais cobrem o mesmo uso (data da
    // despesa, vínculo OS) e são recriados pelo app.save abaixo.
    col.indexes = [
      'CREATE INDEX idx_expense_entries_data_despesa ON {{expense_entries}} ([[data_despesa]])',
      'CREATE INDEX idx_expense_entries_vinculo_os ON {{expense_entries}} ([[vinculo_os]])',
      'CREATE INDEX idx_expense_entries_usuario ON {{expense_entries}} ([[usuario]])',
    ]

    app.save(col)
    console.log(
      TAG + ' coleção expense_entries alinhada ao contrato final (data_despesa/vinculo_os/os).',
    )
  },
  (app) => {
    try {
      // down: nada — os nomes finais são o contrato
    } catch (_) {}
  },
)
