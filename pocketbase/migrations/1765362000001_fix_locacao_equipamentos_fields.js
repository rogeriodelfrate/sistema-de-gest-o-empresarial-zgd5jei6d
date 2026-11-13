/// <reference path="../pb_data/types.d.ts" />
/**
 * 1765362000001 — Correção da migração 1765362000000 (locação de equipamentos).
 *
 * A 1765362000000 consta como "applied" mas os CAMPOS não chegaram ao schema
 * (padrão `new Field(def)` + try/catch `fields.getByName` falhou silenciosamente
 * na Goja VM; o ajuste de itens de CON-006/CON-007 — que é código puro JS — rodou).
 *
 * Esta migração usa o MESMO padrão validado de 1778000005 (fields.map(f=>f.name)
 * + new Field({type, name})), é idempotente e NÃO altera nenhum dado de contrato:
 * apenas adiciona os campos que faltam.
 */
migrate(
  (app) => {
    // ===== 1) contracts: campos de locação =====
    const col = app.findCollectionByNameOrId('contracts')
    const fieldNames = col.fields.map((f) => f.name)
    const ensureBool = (name) => {
      if (!fieldNames.includes(name)) {
        col.fields.add(new Field({ type: 'bool', name: name }))
      }
    }
    const ensureNumber = (name) => {
      if (!fieldNames.includes(name)) {
        col.fields.add(new Field({ type: 'number', name: name, onlyInt: false }))
      }
    }
    const ensureText = (name) => {
      if (!fieldNames.includes(name)) {
        col.fields.add(new Field({ type: 'text', name: name }))
      }
    }

    ensureBool('tipo_locacao') // contrato de locação de equipamentos (NFS-e 010103, proibido NF-e de venda)
    ensureBool('equipamentos_instalados') // contrato anterior ao sistema: equipamentos já instalados — SUPRIME NF-e de remessa
    ensureBool('incluir_nfe_remessa') // emite NF-e de remessa p/ locação ao confirmar faturamento
    ensureNumber('valor_locacao_mensal') // valor de locação é prerrogativa do usuário: sugerido/editável, NUNCA recalculado por automação
    ensureBool('multa_aplica_somente_locacao') // multa rescisória incide só nos itens locados
    ensureBool('renovacao_automatica') // renovação automática salvo manifestação contrária
    app.save(col)

    // ===== 2) invoices: marcador de cIndOp (010103 = locação de bens móveis) =====
    const colInv = app.findCollectionByNameOrId('invoices')
    const invFieldNames = colInv.fields.map((f) => f.name)
    if (!invFieldNames.includes('codigo_indicador_operacao')) {
      colInv.fields.add(new Field({ type: 'text', name: 'codigo_indicador_operacao' }))
      app.save(colInv)
    }

    // ===== 3) Marcador de origem da fatura (locação × manutenção) p/ faturas filhas =====
    if (!invFieldNames.includes('invoice_tipo_locacao')) {
      colInv.fields.add(new Field({ type: 'bool', name: 'invoice_tipo_locacao' }))
      app.save(colInv)
    }
  },
  (app) => {
    // Down: remove somente os CAMPOS novos (nenhum dado de contrato é tocado)
    const col = app.findCollectionByNameOrId('contracts')
    const nomes = [
      'tipo_locacao',
      'equipamentos_instalados',
      'incluir_nfe_remessa',
      'valor_locacao_mensal',
      'multa_aplica_somente_locacao',
      'renovacao_automatica',
    ]
    const fieldNames = col.fields.map((f) => f.name)
    for (let i = 0; i < nomes.length; i++) {
      if (fieldNames.includes(nomes[i])) {
        col.fields.removeByName(nomes[i])
      }
    }
    app.save(col)

    const colInv = app.findCollectionByNameOrId('invoices')
    const invFieldNames = colInv.fields.map((f) => f.name)
    for (const nome of ['codigo_indicador_operacao', 'invoice_tipo_locacao']) {
      if (invFieldNames.includes(nome)) {
        colInv.fields.removeByName(nome)
      }
    }
    app.save(colInv)
  },
)
