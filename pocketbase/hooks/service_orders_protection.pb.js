/// <reference path="../pocketbase.d.ts" />

/**
 * Hook de proteção de Ordens de Serviço (service_orders)
 *
 * Regras:
 * 1. Uma OS com status "Concluida" NÃO pode sofrer update ou delete (permanece congelada/somente leitura).
 *    NÃO é possível reverter/reabrir uma OS concluída. Tentativas de alteração retornam 400 Bad Request.
 * 2. Transição de status para "Concluida" exige perfil de gestão
 *    (Admin, Gestor, Coordenador, Supervisor). Usuários com perfil Técnico/Operacional não podem concluir.
 * 3. Proibido concluir OS com pendências: não é mais permitido definir status "Concluida" com
 *    status_conclusao diferente de "Concluído sem pendências" (ou seja, sem pendências).
 *    Caso haja pendência, a OS deve permanecer em Aberta / Em Andamento / Pendente.
 */

// Trava contra deleção de OS concluída
onRecordDelete((e) => {
  const currentStatus = e.record.get('status')
  if (currentStatus === 'Concluida') {
    throw new BadRequestError('Ordem de serviço concluída não pode ser excluída.')
  }
  e.next()
}, 'service_orders')

// Trava contra edição de OS concluída, proibição de reversão e validação de permissão para conclusão
onRecordUpdate((e) => {
  // Estado anterior gravado no banco de dados
  const originalRecord = e.app.findRecordById('service_orders', e.record.id)
  const oldStatus = originalRecord.get('status')
  const newStatus = e.record.get('status')
  const newStatusConclusao = e.record.get('status_conclusao')

  // Regra 1: OS já concluída é estritamente somente leitura — NÃO É POSSÍVEL REVERTER
  if (oldStatus === 'Concluida') {
    throw new BadRequestError(
      'Esta ordem de serviço já foi concluída e está bloqueada para alterações ou reversão.',
    )
  }

  // Regra 3: Proibido concluir com pendências
  if (newStatus === 'Concluida') {
    if (newStatusConclusao === 'Concluído com pendências') {
      throw new BadRequestError(
        'Não é mais permitido concluir uma ordem de serviço com pendências. Marque a pendência na OS e mantenha-a em aberto.',
      )
    }

    // Regra 2: Concluir OS exige perfil de gestão
    if (oldStatus !== 'Concluida') {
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
  }

  e.next()
}, 'service_orders')
