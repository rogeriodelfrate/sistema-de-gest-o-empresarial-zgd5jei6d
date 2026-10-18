/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    // 1. Coleção commission_policies
    let policiesCol
    try {
      policiesCol = app.findCollectionByNameOrId('commission_policies')
    } catch (e) {
      policiesCol = null
    }

    if (!policiesCol) {
      const col = new Collection({
        name: 'commission_policies',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: "@request.auth.id != ''",
        fields: [
          {
            name: 'versao',
            type: 'text',
            required: true,
          },
          {
            name: 'data_vigencia',
            type: 'text',
            required: false,
          },
          {
            name: 'ativa',
            type: 'bool',
            required: false,
          },
          {
            name: 'descricao',
            type: 'text',
            required: false,
          },
          {
            name: 'regras_json',
            type: 'json',
            required: false,
          },
        ],
      })
      app.save(col)

      // Inserir política padrão inicial v1.0
      const defaultPolicy = new Record(col)
      defaultPolicy.set('versao', '1.0')
      defaultPolicy.set('data_vigencia', new Date().toISOString().slice(0, 10))
      defaultPolicy.set('ativa', true)
      defaultPolicy.set(
        'descricao',
        'Política Oficial de Comissões Comerciais RD Engenharia & Segurança',
      )
      defaultPolicy.set('regras_json', {
        consultor: {
          novo_cliente: 3.0,
          base: 1.0,
        },
        executivo: {
          novo_cliente: 5.0,
          base: 1.5,
        },
        gerente: {
          novo_cliente: 5.0,
          base: 1.5,
          override_equipe: 1.0,
          recorrente_override_equipe: 10.0,
        },
        desconto_penalidade: {
          por_um_porcento_novo: 0.3,
          por_um_porcento_base: 0.1,
        },
        max_parcelas: 3,
      })
      app.save(defaultPolicy)
    }

    // 2. Coleção commission_acceptances
    let acceptCol
    try {
      acceptCol = app.findCollectionByNameOrId('commission_acceptances')
    } catch (e) {
      acceptCol = null
    }

    if (!acceptCol) {
      const usersCol = app.findCollectionByNameOrId('users')
      const col = new Collection({
        name: 'commission_acceptances',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: "@request.auth.id != ''",
        fields: [
          {
            name: 'user',
            type: 'relation',
            required: true,
            collectionId: usersCol.id,
            cascadeDelete: false,
            maxSelect: 1,
          },
          {
            name: 'versao_politica',
            type: 'text',
            required: true,
          },
          {
            name: 'data_aceite',
            type: 'text',
            required: true,
          },
        ],
      })
      app.save(col)
    }

    // 3. Adicionar campo vendedor_responsavel em customers se não existir
    try {
      const customersCol = app.findCollectionByNameOrId('customers')
      let hasField = false
      const fields = customersCol.fields || []
      for (let i = 0; i < fields.length; i++) {
        if (fields[i].name === 'vendedor_responsavel') {
          hasField = true
          break
        }
      }
      if (!hasField) {
        const usersCol = app.findCollectionByNameOrId('users')
        customersCol.fields.push(
          new Field({
            name: 'vendedor_responsavel',
            type: 'relation',
            required: false,
            collectionId: usersCol.id,
            cascadeDelete: false,
            maxSelect: 1,
          }),
        )
        app.save(customersCol)
      }
    } catch (err) {
      console.log('Campo vendedor_responsavel já existente ou erro ao adicionar:', err)
    }
  },
  (app) => {
    // rollback opcional
  },
)
