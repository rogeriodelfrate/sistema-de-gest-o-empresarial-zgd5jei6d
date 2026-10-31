/// <reference path="../pocketbase.d.ts" />

/**
 * Hook de proteção de Ordens de Serviço (service_orders)
 *
 * Regras:
 * 1. Uma OS com status "Concluida" NÃO pode sofrer update ou delete (permanece congelada/somente leitura).
 *    Tentativas de update em OS já concluída retornam 400 Bad Request.
 * 2. Transição de status para "Concluida" exige perfil de gestão
 *    (Admin, Gestor, Coordenador, Supervisor). Usuários com perfil Técnico/Operacional não podem concluir.
 */

// Trava contra deleção de OS concluída
onRecordDelete((e) => {
  const currentStatus = e.record.get('status')
  if (currentStatus === 'Concluida') {
    throw new BadRequestError('Ordem de serviço concluída não pode ser excluída.')
  }
  e.next()
}, 'service_orders')

// Trava contra edição de OS concluída e validação de permissão para conclusão
onRecordUpdate((e) => {
  // Estado anterior gravado no banco de dados
  const originalRecord = e.app.findRecordById('service_orders', e.record.id)
  const oldStatus = originalRecord.get('status')
  const newStatus = e.record.get('status')

  // Regra 1: OS já concluída é somente leitura total
  if (oldStatus === 'Concluida') {
    throw new BadRequestError(
      'Esta ordem de serviço já foi concluída e está bloqueada para alterações.',
    )
  }

  // Regra 2: Concluir OS exige perfil de gestão
  if (newStatus === 'Concluida' && oldStatus !== 'Concluida') {
    const authRecord = e.auth
    if (authRecord) {
      let role = ''
      try {
        role = authRecord.get('role') || ''
      } catch (_err) {
        role = ''
      }

      const roleLower = String(role).toLowerCase().trim()
      const isManager =
        roleLower === 'admin' ||
        roleLower === 'gestor' ||
        roleLower === 'coordenador' ||
        roleLower === 'supervisor'

      if (!isManager) {
        throw new BadRequestError(
          'Apenas gestores (Admin, Gestor, Coordenador ou Supervisor) podem concluir ordens de serviço. O técnico deve registrar o relatório e pendências para revisão da gestão.',
        )
      }
    }
  }

  e.next()
}, 'service_orders')
