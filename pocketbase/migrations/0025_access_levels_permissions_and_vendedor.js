/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    // 1. Atualizar user_roles para suportar novos campos:
    // - roles: JSON (array com múltiplos perfis: Administrador, Gestor, Consultor Comercial, Supervisor, Técnico, Operacional, Administrativo)
    // - permissions: JSON (matriz com as 5 permissões por módulo: consultar, incluir, editar, alterar_status, excluir)
    // - nivel_acesso: Text (nível hierárquico principal)
    try {
      const userRolesCol = app.findCollectionByNameOrId('user_roles')
      if (!userRolesCol.fields.getByName('roles')) {
        userRolesCol.fields.add(
          new JSONField({
            name: 'roles',
            maxSize: 1048576,
          }),
        )
      }
      if (!userRolesCol.fields.getByName('permissions')) {
        userRolesCol.fields.add(
          new JSONField({
            name: 'permissions',
            maxSize: 1048576,
          }),
        )
      }
      if (!userRolesCol.fields.getByName('nivel_acesso')) {
        userRolesCol.fields.add(
          new TextField({
            name: 'nivel_acesso',
          }),
        )
      }
      app.save(userRolesCol)
    } catch (err) {
      console.log('Erro ao atualizar user_roles:', err)
    }

    // 2. Atualizar proposals para incluir vendedor / responsável (relation -> users)
    try {
      const proposalsCol = app.findCollectionByNameOrId('proposals')
      if (!proposalsCol.fields.getByName('vendedor')) {
        proposalsCol.fields.add(
          new RelationField({
            name: 'vendedor',
            collectionId: '_pb_users_auth_',
            cascadeDelete: false,
            maxSelect: 1,
          }),
        )
        app.save(proposalsCol)
      }
    } catch (err) {
      console.log('Erro ao atualizar proposals:', err)
    }

    // 3. Atualizar quotes para incluir vendedor se não tiver
    try {
      const quotesCol = app.findCollectionByNameOrId('quotes')
      if (!quotesCol.fields.getByName('vendedor')) {
        quotesCol.fields.add(
          new RelationField({
            name: 'vendedor',
            collectionId: '_pb_users_auth_',
            cascadeDelete: false,
            maxSelect: 1,
          }),
        )
        app.save(quotesCol)
      }
    } catch (err) {
      console.log('Erro ao atualizar quotes:', err)
    }

    // 4. Atualizar contracts para incluir vendedor se não tiver
    try {
      const contractsCol = app.findCollectionByNameOrId('contracts')
      if (!contractsCol.fields.getByName('vendedor')) {
        contractsCol.fields.add(
          new RelationField({
            name: 'vendedor',
            collectionId: '_pb_users_auth_',
            cascadeDelete: false,
            maxSelect: 1,
          }),
        )
        app.save(contractsCol)
      }
    } catch (err) {
      console.log('Erro ao atualizar contracts:', err)
    }

    // 5. Atualizar invoices (lançamentos financeiros) para incluir histórico de alterações de status
    try {
      const invoicesCol = app.findCollectionByNameOrId('invoices')
      if (!invoicesCol.fields.getByName('historico_status')) {
        invoicesCol.fields.add(
          new JSONField({
            name: 'historico_status',
            maxSize: 1048576,
          }),
        )
        app.save(invoicesCol)
      }
    } catch (err) {
      console.log('Erro ao atualizar invoices:', err)
    }

    // 6. Atualizar expenses (despesas) para incluir histórico de status
    try {
      const expensesCol = app.findCollectionByNameOrId('expenses')
      if (!expensesCol.fields.getByName('historico_status')) {
        expensesCol.fields.add(
          new JSONField({
            name: 'historico_status',
            maxSize: 1048576,
          }),
        )
        app.save(expensesCol)
      }
    } catch (err) {
      console.log('Erro ao atualizar expenses:', err)
    }

    // 7. Configurar o usuário dono/administrador atual:
    // "No meu caso, como administrador, acesso tudo, mas também tenho que ser marcado com técnico e como consultor,
    // para poder executar Ordens de Serviço e indicar como responsável pelas propostas. Ou seja, no meu perfil de
    // usuário devem estar 'ticados' os botões de técnico e consultor."
    try {
      const adminUser = app.findAuthRecordByEmail('_pb_users_auth_', 'rogeriodelfrate@gmail.com')
      if (adminUser) {
        let roleRec
        try {
          roleRec = app.findFirstRecordByData('user_roles', 'user', adminUser.id)
        } catch (_) {
          const userRolesCol = app.findCollectionByNameOrId('user_roles')
          roleRec = new Record(userRolesCol)
          roleRec.set('user', adminUser.id)
        }

        // Conceder permissões totais para todos os módulos
        const fullPermissions = {
          dashboard: {
            consultar: true,
            incluir: true,
            editar: true,
            alterar_status: true,
            excluir: true,
          },
          clientes: {
            consultar: true,
            incluir: true,
            editar: true,
            alterar_status: true,
            excluir: true,
          },
          produtos: {
            consultar: true,
            incluir: true,
            editar: true,
            alterar_status: true,
            excluir: true,
          },
          grupos: {
            consultar: true,
            incluir: true,
            editar: true,
            alterar_status: true,
            excluir: true,
          },
          ambientes_sistemas: {
            consultar: true,
            incluir: true,
            editar: true,
            alterar_status: true,
            excluir: true,
          },
          propostas_contratos: {
            consultar: true,
            incluir: true,
            editar: true,
            alterar_status: true,
            excluir: true,
          },
          ordens_servico: {
            consultar: true,
            incluir: true,
            editar: true,
            alterar_status: true,
            excluir: true,
          },
          estoque: {
            consultar: true,
            incluir: true,
            editar: true,
            alterar_status: true,
            excluir: true,
          },
          financeiro: {
            consultar: true,
            incluir: true,
            editar: true,
            alterar_status: true,
            excluir: true,
          },
          fiscal: {
            consultar: true,
            incluir: true,
            editar: true,
            alterar_status: true,
            excluir: true,
          },
          configuracoes: {
            consultar: true,
            incluir: true,
            editar: true,
            alterar_status: true,
            excluir: true,
          },
        }

        roleRec.set('role', 'Admin')
        roleRec.set('nivel_acesso', 'Administrador')
        roleRec.set('roles', ['Administrador', 'Técnico', 'Consultor Comercial'])
        roleRec.set('permissions', fullPermissions)
        app.save(roleRec)
      }
    } catch (err) {
      console.log('Erro ao atualizar perfil do administrador:', err)
    }
  },
  (app) => {
    // Reversão segura se necessário
  },
)
