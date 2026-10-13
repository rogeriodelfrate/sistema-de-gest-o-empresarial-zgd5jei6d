/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    // Atualiza as matrizes de permissões salvas na collection user_roles
    // 1. Dashboard: Somente Administrador e Gestor têm acesso ao Dashboard.
    // 2. Fornecedores: Separar de produtos. Herda o acesso anterior de produtos para não quebrar usuários existentes,
    //    mas isolado como módulo próprio 'fornecedores'.
    // 3. Veículos (Frota): Separar de estoque. Herda o acesso de 'ordens_servico' / 'estoque' para não quebrar usuários existentes,
    //    mas isolado como módulo próprio 'frota'.
    try {
      const records = app.findRecordsByFilter('user_roles', '1=1', '', 500, 0)
      for (let i = 0; i < records.length; i++) {
        const rec = records[i]
        let perms = rec.get('permissions')
        if (typeof perms === 'string') {
          try {
            perms = JSON.parse(perms)
          } catch (_) {
            perms = {}
          }
        }
        if (!perms || typeof perms !== 'object') {
          perms = {}
        }

        const role = rec.get('role') || ''
        const nivel = rec.get('nivel_acesso') || ''
        let rolesArr = rec.get('roles') || []
        if (typeof rolesArr === 'string') {
          try {
            rolesArr = JSON.parse(rolesArr)
          } catch (_) {
            rolesArr = [rolesArr]
          }
        }
        if (!Array.isArray(rolesArr)) {
          rolesArr = []
        }

        const isAdm =
          role === 'Admin' || nivel === 'Administrador' || rolesArr.indexOf('Administrador') >= 0
        const isGes = isAdm || nivel === 'Gestor' || rolesArr.indexOf('Gestor') >= 0

        // 1. Dashboard: apenas Gestores e Admins
        if (!perms.dashboard) {
          perms.dashboard = {
            consultar: isGes,
            incluir: isGes,
            editar: isGes,
            alterar_status: isGes,
            excluir: isAdm,
          }
        } else {
          if (!isGes) {
            perms.dashboard.consultar = false
            perms.dashboard.incluir = false
            perms.dashboard.editar = false
            perms.dashboard.alterar_status = false
            perms.dashboard.excluir = false
          } else {
            perms.dashboard.consultar = true
          }
        }

        // 2. Fornecedores: se já tiver permissão de produtos, herda para fornecedores
        if (!perms.fornecedores) {
          const prod = perms.produtos || {}
          perms.fornecedores = {
            consultar: !!prod.consultar,
            incluir: !!prod.incluir,
            editar: !!prod.editar,
            alterar_status: !!prod.alterar_status,
            excluir: !!prod.excluir,
          }
        }

        // 3. Frota: se já tiver permissão de estoque ou ordens_servico, herda para frota
        if (!perms.frota) {
          const baseSrc = perms.estoque || perms.ordens_servico || {}
          perms.frota = {
            consultar: !!baseSrc.consultar,
            incluir: !!baseSrc.incluir,
            editar: !!baseSrc.editar,
            alterar_status: !!baseSrc.alterar_status,
            excluir: !!baseSrc.excluir,
          }
        }

        rec.set('permissions', perms)
        app.save(rec)
      }
    } catch (err) {
      console.log('Erro ao atualizar permissões em user_roles:', err)
    }
  },
  (app) => {
    // Reversão opcional não destrutiva
  },
)
