/// <reference path="../pocketbase.d.ts" />

/**
 * Hook de proteção de Projetos & Obras (projects) e de seus lançamentos de custo
 * (project_cost_entries).
 *
 * Regras:
 * 1. Projeto com status "concluido" é somente leitura: nenhuma edição de campos é aceita.
 * 2. Reativar (concluido -> em_andamento/planejamento) exige perfil de gestão (Admin ou
 *    Gestor), verificado SERVER-SIDE em user_roles — esconder o botão no frontend não é
 *    proteção suficiente.
 * 3. Enquanto o projeto está concluído, nada pode ser criado/alterado/excluído em
 *    project_cost_entries (lançamentos e alocações de notas ficam congelados).
 * 4. Exclusão física do projeto é bloqueada quando existem vínculos que quebrariam a
 *    integridade dos custos (apontamentos de custo, OS vinculada, origem em proposta).
 */

function projectsIsGestor(app, auth) {
  if (!auth) return false
  let role = ''
  try {
    role = String(auth.get('role') || '')
      .toLowerCase()
      .trim()
  } catch (_err) {
    role = ''
  }
  if (role === 'admin' || role === 'gestor') return true

  try {
    const roleRecords = app.findRecordsByFilter('user_roles', 'user = "' + auth.id + '"', '', 20, 0)
    for (let i = 0; i < roleRecords.length; i++) {
      const r = String(roleRecords[i].get('role') || '')
        .toLowerCase()
        .trim()
      const nivel = String(roleRecords[i].get('nivel_acesso') || '')
        .toLowerCase()
        .trim()
      if (r === 'admin' || r === 'gestor') return true
      if (nivel === 'administrador' || nivel === 'gestor') return true
      let extras = null
      try {
        extras = roleRecords[i].get('roles')
      } catch (_err) {
        extras = null
      }
      if (Array.isArray(extras)) {
        for (let j = 0; j < extras.length; j++) {
          const ex = String(extras[j] || '')
            .toLowerCase()
            .trim()
          if (ex === 'administrador' || ex === 'gestor') return true
        }
      }
    }
  } catch (_err) {
    // user_roles indisponível: mantém falso (falha fechada)
  }
  return false
}

function projectsEntryProjectId(record) {
  let v = null
  try {
    v = record.get('projeto')
  } catch (_err) {
    v = null
  }
  if (v) return String(v)
  try {
    v = record.get('project')
  } catch (_err) {
    v = null
  }
  return v ? String(v) : ''
}

function projectsCountCostEntries(app, projectId) {
  try {
    return app.findRecordsByFilter(
      'project_cost_entries',
      'projeto = "' + projectId + '"',
      '',
      1,
      0,
    ).length
  } catch (_err) {
    try {
      return app.findRecordsByFilter(
        'project_cost_entries',
        'project = "' + projectId + '"',
        '',
        1,
        0,
      ).length
    } catch (_err2) {
      return -1
    }
  }
}

function projectsAssertNotConcluded(app, projectId) {
  if (!projectId) return
  try {
    const proj = app.findRecordById('projects', projectId)
    if (String(proj.get('status') || '') === 'concluido') {
      throw new BadRequestError(
        'Projeto concluído é somente leitura: solicite a reativação a um gestor para alterar lançamentos.',
      )
    }
  } catch (err) {
    if (err instanceof BadRequestError) throw err
    // Projeto não encontrado (limpeza/exclusão em cascata): segue.
  }
}

// Regra 1 + 2: projeto concluído é somente leitura; reativação só para gestor
onRecordUpdate((e) => {
  const originalRecord = e.app.findRecordById('projects', e.record.id)
  const oldStatus = String(originalRecord.get('status') || '')
  const newStatus = String(e.record.get('status') || '')

  if (oldStatus === 'concluido') {
    if (newStatus !== 'concluido') {
      if (!projectsIsGestor(e.app, e.auth)) {
        throw new BadRequestError('Apenas gestores podem reativar um projeto concluído.')
      }
      if (newStatus !== 'em_andamento' && newStatus !== 'planejamento') {
        throw new BadRequestError(
          'A reativação só pode retornar o projeto para "Em Andamento" ou "Planejamento".',
        )
      }
      return e.next()
    }
    throw new BadRequestError(
      'Projeto concluído está bloqueado para edições. Use "Reativar Projeto" (gestor) para liberar as edições.',
    )
  }

  e.next()
}, 'projects')

// Regra 3: enquanto o projeto está concluído, nada muda nos lançamentos de custo
onRecordCreate((e) => {
  projectsAssertNotConcluded(e.app, projectsEntryProjectId(e.record))
  e.next()
}, 'project_cost_entries')

onRecordUpdate((e) => {
  projectsAssertNotConcluded(e.app, projectsEntryProjectId(e.record))
  e.next()
}, 'project_cost_entries')

onRecordDelete((e) => {
  projectsAssertNotConcluded(e.app, projectsEntryProjectId(e.record))
  e.next()
}, 'project_cost_entries')

// Regra 4: exclusão física segura do projeto
onRecordDelete((e) => {
  let osVinculada = null
  try {
    osVinculada = e.record.get('ordem_servico')
  } catch (_err) {
    osVinculada = null
  }
  if (osVinculada) {
    throw new BadRequestError(
      'Este projeto possui uma Ordem de Serviço vinculada. Desvincule a OS antes de excluir o projeto.',
    )
  }

  let propostaOrigem = null
  try {
    propostaOrigem = e.record.get('proposta')
  } catch (_err) {
    propostaOrigem = null
  }
  if (propostaOrigem) {
    throw new BadRequestError(
      'Este projeto foi gerado a partir de uma proposta comercial e não pode ser excluído.',
    )
  }

  const totalEntradas = projectsCountCostEntries(e.app, e.record.id)
  if (totalEntradas === -1) {
    throw new BadRequestError(
      'Não foi possível verificar os vínculos do projeto (apontamentos de custo). Exclusão abortada por segurança.',
    )
  }
  if (totalEntradas > 0) {
    throw new BadRequestError(
      'Este projeto possui ' +
        totalEntradas +
        ' apontamento(s) de custo: excluí-lo deixaria esses custos órfãos. Estorne/remova os lançamentos antes de excluir.',
    )
  }

  e.next()
}, 'projects')
