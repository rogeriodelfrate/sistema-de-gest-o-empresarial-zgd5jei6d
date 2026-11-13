/// <reference path="../pb_data/types.d.ts" />
// v0.0.613 — LOCAÇÃO DE EQUIPAMENTOS
// Campos novos em contracts + invoices e AJUSTE (nunca exclusão) de CON-006/CON-007.
// Idempotente: cada campo só é adicionado se ainda não existir; dados só são ajustados
// uma vez (marcados por item_locacao / flag), CON-006/CON-007 nunca são excluídos.
migrate(
  (app) => {
    // ===== 1) contracts: campos de locação =====
    const col = app.findCollectionByNameOrId('contracts')
    const addField = (def) => {
      try {
        col.fields.getByName(def.name)
      } catch (e) {
        col.fields.add(new Field(def))
      }
    }
    addField({ type: 'bool', name: 'tipo_locacao' }) // contrato de locação de equipamentos (NFS-e 010103, proibido NF-e de venda)
    addField({ type: 'bool', name: 'equipamentos_instalados' }) // contrato anterior ao sistema: SUPRIME NF-e de transporte
    addField({ type: 'bool', name: 'incluir_nfe_transporte' }) // emite NF-e de transporte ao confirmar faturamento
    addField({
      type: 'number',
      name: 'valor_locacao_mensal',
      onlyInt: false,
      min: 0,
      minOnly: false,
      max: 0,
    }) // valor de locação é PRERROGATIVA DO USUÁRIO: sugerido/editável, NUNCA recalculado por automação
    addField({ type: 'bool', name: 'multa_aplica_somente_locacao' }) // multa rescisória incide só nos itens locados
    addField({ type: 'bool', name: 'renovacao_automatica' }) // renovação automática salvo manifestação contrária
    app.save(col)

    // ===== 2) invoices: marcador de cIndOp (010103 locação de bens móveis) =====
    const colInv = app.findCollectionByNameOrId('invoices')
    try {
      colInv.fields.getByName('codigo_indicador_operacao')
    } catch (e) {
      colInv.fields.add(new Field({ type: 'text', name: 'codigo_indicador_operacao' }))
      app.save(colInv)
    }

    // ===== 3) AJUSTE de CON-007 (locação pura: NFS-e 010103, sem CFOP 5102/NCM de venda) =====
    try {
      const c7 = app.findFirstRecordByFilter('contracts', 'numero="CON-007"')
      if (c7) {
        let mudou = false
        if (!c7.getBool('tipo_locacao')) {
          c7.set('tipo_locacao', true)
          mudou = true
        }
        if (!c7.getBool('equipamentos_instalados')) {
          c7.set('equipamentos_instalados', true)
          mudou = true
        }
        if (c7.getBool('incluir_nfe_transporte') !== false) {
          c7.set('incluir_nfe_transporte', false) // equipamentos já instalados: sem transporte
          mudou = true
        }
        if ((c7.getString('documento_fiscal_tipo') || '').toLowerCase() !== 'nfse') {
          c7.set('documento_fiscal_tipo', 'nfse')
          mudou = true
        }
        let itens = []
        try {
          itens = JSON.parse(c7.getString('itens_json') || '[]')
        } catch (e) {
          itens = []
        }
        if (Array.isArray(itens) && itens.length > 0) {
          let itensMudou = false
          for (let i = 0; i < itens.length; i++) {
            const it = itens[i]
            if (!it || typeof it !== 'object') continue
            if ((it.cfop && String(it.cfop) !== '') || (it.ncm && String(it.ncm) !== '')) {
              it.cfop = '' // remove CFOP 5102 de venda
              it.ncm = '' // remove NCM de produto/venda
              it.tipo_item = 'servico'
              if (!it.lc116) it.lc116 = '3.05' // LC 116 3.05 = locação de bens móveis
              if (!it.codigo_municipal) it.codigo_municipal = '07498'
              itensMudou = true
            }
          }
          if (itensMudou) {
            c7.set('itens_json', JSON.stringify(itens))
            mudou = true
          }
        }
        if (mudou) app.save(c7)
      }
    } catch (e) {
      console.error('[migr 613] ajuste CON-007: ' + String(e))
    }

    // ===== 4) AJUSTE de CON-006 (misto: separa itens de locação dos motores p/ fatura própria) =====
    try {
      const c6 = app.findFirstRecordByFilter('contracts', 'numero="CON-006"')
      if (c6) {
        let itens = []
        try {
          itens = JSON.parse(c6.getString('itens_json') || '[]')
        } catch (e) {
          itens = []
        }
        if (Array.isArray(itens)) {
          let mudou6 = false
          for (let i = 0; i < itens.length; i++) {
            const it = itens[i]
            if (!it || typeof it !== 'object') continue
            const nome = String(it.nome || '')
            const isLoc = /loca/i.test(nome) || /motor/i.test(nome)
            if (isLoc && it.item_locacao !== true) {
              it.item_locacao = true // cron separa em fatura própria (NFS-e 010103)
              it.tipo_item = 'servico'
              if (!it.lc116) it.lc116 = '3.05'
              if (!it.codigo_municipal) it.codigo_municipal = '07498'
              if (!it.cnae) it.cnae = '7739-0/99'
              mudou6 = true
            }
          }
          if (mudou6) app.save(c6.set('itens_json', JSON.stringify(itens)))
        }
      }
    } catch (e) {
      console.error('[migr 613] ajuste CON-006: ' + String(e))
    }
  },
  (app) => {
    // Down: remove somente os CAMPOS novos (dados de CON-006/CON-007 permanecem)
    const col = app.findCollectionByNameOrId('contracts')
    const nomes = [
      'tipo_locacao',
      'equipamentos_instalados',
      'incluir_nfe_transporte',
      'valor_locacao_mensal',
      'multa_aplica_somente_locacao',
      'renovacao_automatica',
    ]
    for (let i = 0; i < nomes.length; i++) {
      try {
        col.fields.removeByName(nomes[i])
      } catch (e) {}
    }
    app.save(col)
    try {
      const colInv = app.findCollectionByNameOrId('invoices')
      colInv.fields.removeByName('codigo_indicador_operacao')
      app.save(colInv)
    } catch (e) {}
  },
)
