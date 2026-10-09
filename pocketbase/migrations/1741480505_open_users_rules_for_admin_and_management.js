migrate(
  (app) => {
    // 1. Atualizar regras de API da coleção 'users' para permitir que usuários autenticados
    // consultem todos os usuários (necessário para listagem na tela de Configurações,
    // vinculação em OS, propostas, contratos e funcionários).
    // Criação já era aberta ("", ou seja, qualquer request auth ou pública).
    // Atualização e exclusão liberadas para usuários autenticados.
    const users = app.findCollectionByNameOrId('_pb_users_auth_')
    users.listRule = '@request.auth.id != ""'
    users.viewRule = '@request.auth.id != ""'
    users.createRule = '@request.auth.id != ""'
    users.updateRule = '@request.auth.id != ""'
    users.deleteRule = '@request.auth.id != ""'
    app.save(users)

    // 2. Garantir que o usuário dono (Rogério Delfrate) esteja com perfil Administrador
    try {
      const rogerio = app.findAuthRecordByEmail('_pb_users_auth_', 'rogeriodelfrate@gmail.com')
      if (rogerio) {
        let roleRec = null
        try {
          roleRec = app.findFirstRecordByData('user_roles', 'user', rogerio.id)
        } catch (_) {}

        if (roleRec) {
          roleRec.set('role', 'Admin')
          roleRec.set('nivel_acesso', 'Administrador')
          const currentRoles = roleRec.getStringSlice('roles') || []
          if (!currentRoles.includes('Administrador')) {
            roleRec.set('roles', ['Administrador', 'Técnico', 'Consultor Comercial'])
          }
          app.save(roleRec)
        } else {
          const userRolesCol = app.findCollectionByNameOrId('user_roles')
          const newRole = new Record(userRolesCol)
          newRole.set('user', rogerio.id)
          newRole.set('role', 'Admin')
          newRole.set('nivel_acesso', 'Administrador')
          newRole.set('roles', ['Administrador', 'Técnico', 'Consultor Comercial'])
          app.save(newRole)
        }
      }
    } catch (err) {
      console.log('Aviso ao sincronizar perfil do admin:', err)
    }
  },
  (app) => {
    const users = app.findCollectionByNameOrId('_pb_users_auth_')
    users.listRule = 'id = @request.auth.id'
    users.viewRule = 'id = @request.auth.id'
    users.createRule = ''
    users.updateRule = 'id = @request.auth.id'
    users.deleteRule = 'id = @request.auth.id'
    app.save(users)
  },
)
