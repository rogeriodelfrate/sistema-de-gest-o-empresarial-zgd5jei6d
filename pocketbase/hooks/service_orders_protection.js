// pocketbase/hooks/service_orders_protection.js
// Regras de negócio de Ordens de Serviço:
// 1. "Após concluída não será mais possível editar." - OS concluída fica travada para alteração.
// 2. Transição para "Concluida" é exclusiva de perfis de gestão (Admin, Gestor, Administrador).
// 3. Modificações em itens da OS (service_order_items) vinculados a OS já concluída também são bloqueadas.
// NOTA IMPORTANTE DE ESCOPO: Todas as rotinas e funções auxiliares devem ficar estritamente inline
// dentro dos callbacks para compatibilidade com o pool de VMs isoladas do PocketBase v0.36.

// Bloqueio de UPDATE em service_orders:
onRecordUpdateRequest((e) => {
  const existingRecord = e.record
  const oldStatus = existingRecord.getString('status')
  const newStatus = e.record.getString('status')

  // REGRA 2: Após concluída não será mais possível editar (mesmo se for gestor ou técnico)
  if (oldStatus === 'Concluida') {
    throw new BadRequestError(
      'Esta ordem de serviço já está concluída e não pode mais ser editada.',
    )
  }

  // REGRA 1: Transição para "Concluida" permitida exclusivamente a perfis de gestão
  if (newStatus === 'Concluida' && oldStatus !== 'Concluida') {
    let isGestor = false
    const authRecord = e.auth
    if (authRecord) {
      const email = authRecord.getString('email') || ''
      if (email === 'rogeriodelfrate@gmail.com') {
        isGestor = true
      } else {
        try {
          const rolesList = $app.findRecordsByFilter(
            'user_roles',
            `user = "${authRecord.id}"`,
            '',
            1,
            0,
          )
          if (rolesList && rolesList.length > 0) {
            const r = rolesList[0]
            const roleStr = r.getString('role') || ''
            const nivel = r.getString('nivel_acesso') || ''
            let rolesArr = []
            try {
              rolesArr = r.get('roles') || []
            } catch (_) {
              rolesArr = []
            }

            if (
              roleStr === 'Admin' ||
              nivel === 'Administrador' ||
              nivel === 'Gestor' ||
              nivel === 'Supervisor' ||
              (Array.isArray(rolesArr) &&
                (rolesArr.indexOf('Administrador') !== -1 ||
                  rolesArr.indexOf('Gestor') !== -1 ||
                  rolesArr.indexOf('Supervisor') !== -1))
            ) {
              isGestor = true
            }
          }
        } catch (rolesErr) {
          console.warn('[service_orders_protection] Erro ao verificar roles do usuário:', rolesErr)
        }
      }
    }

    if (!isGestor) {
      throw new ForbiddenError(
        'Apenas gestores ou administradores podem concluir uma ordem de serviço.',
      )
    }
  }

  e.next()
}, 'service_orders')

// Bloqueio de DELETE em service_orders concluídas:
onRecordDeleteRequest((e) => {
  const currentStatus = e.record.getString('status')
  if (currentStatus === 'Concluida') {
    throw new BadRequestError(
      'Ordens de serviço concluídas estão protegidas e não podem ser excluídas.',
    )
  }
  e.next()
}, 'service_orders')

// Bloqueio de alterações em service_order_items de OS já concluída:
onRecordCreateRequest((e) => {
  const osId = e.record.getString('os')
  if (osId) {
    try {
      const osRec = $app.findRecordById('service_orders', osId)
      if (osRec && osRec.getString('status') === 'Concluida') {
        throw new BadRequestError(
          'Não é possível adicionar itens a uma ordem de serviço já concluída.',
        )
      }
    } catch (findErr) {
      if (findErr instanceof BadRequestError) throw findErr
    }
  }
  e.next()
}, 'service_order_items')

onRecordUpdateRequest((e) => {
  const osId = e.record.getString('os')
  if (osId) {
    try {
      const osRec = $app.findRecordById('service_orders', osId)
      if (osRec && osRec.getString('status') === 'Concluida') {
        throw new BadRequestError(
          'Não é possível alterar itens de uma ordem de serviço já concluída.',
        )
      }
    } catch (findErr) {
      if (findErr instanceof BadRequestError) throw findErr
    }
  }
  e.next()
}, 'service_order_items')

onRecordDeleteRequest((e) => {
  const osId = e.record.getString('os')
  if (osId) {
    try {
      const osRec = $app.findRecordById('service_orders', osId)
      if (osRec && osRec.getString('status') === 'Concluida') {
        throw new BadRequestError(
          'Não é possível remover itens de uma ordem de serviço já concluída.',
        )
      }
    } catch (findErr) {
      if (findErr instanceof BadRequestError) throw findErr
    }
  }
  e.next()
}, 'service_order_items')
