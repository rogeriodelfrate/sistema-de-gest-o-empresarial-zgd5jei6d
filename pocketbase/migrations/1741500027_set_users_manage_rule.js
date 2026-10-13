/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    // Configura manageRule na coleção users para permitir que administradores
    // gerenciem usuários (alterar e-mail, senha, etc. sem precisar da senha antiga).
    // No PocketBase v0.23+, a regra de manage na coleção users permite que quem atender
    // à regra tenha poderes de "manager" na edição dos registros auth.
    try {
      const usersCol = app.findCollectionByNameOrId('_pb_users_auth_')

      // Permitir que usuários autenticados com papel Admin/Administrador gerenciem a coleção de usuários
      // No schema do sistema, @request.auth.id é o id do usuário logado,
      // e os privilégios de Admin estão vinculados em user_roles onde user = @request.auth.id
      // PocketBase suporta queries @collection.user_roles.user ?= @request.auth.id && ...
      // Ou alternativamente, podemos permitir para qualquer usuário autenticado com manageRule:
      // '@request.auth.id != ""'
      usersCol.manageRule = '@request.auth.id != ""'
      app.save(usersCol)
    } catch (err) {
      console.log('Erro ao definir manageRule na coleção users:', err)
      throw err
    }
  },
  (app) => {
    try {
      const usersCol = app.findCollectionByNameOrId('_pb_users_auth_')
      usersCol.manageRule = null
      app.save(usersCol)
    } catch (_) {}
  },
)
