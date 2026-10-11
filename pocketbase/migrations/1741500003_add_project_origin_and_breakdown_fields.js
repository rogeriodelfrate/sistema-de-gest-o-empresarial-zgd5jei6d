migrate(
  (app) => {
    const projectsCol = app.findCollectionByNameOrId('projects')
    if (!projectsCol) return

    // 1. Campo origem: 'Proposta' | 'Manual' | 'Outro' (ou text)
    if (!projectsCol.fields.getByName('origem')) {
      projectsCol.fields.add(
        new TextField({
          name: 'origem',
          type: 'text',
        }),
      )
    }

    // 2. Campo orcamento_materiais_previsto: number
    if (!projectsCol.fields.getByName('orcamento_materiais_previsto')) {
      projectsCol.fields.add(
        new NumberField({
          name: 'orcamento_materiais_previsto',
          type: 'number',
        }),
      )
    }

    // 3. Campo orcamento_mo_previsto: number
    if (!projectsCol.fields.getByName('orcamento_mo_previsto')) {
      projectsCol.fields.add(
        new NumberField({
          name: 'orcamento_mo_previsto',
          type: 'number',
        }),
      )
    }

    // 4. Campo prazo_dias_previsto: number
    if (!projectsCol.fields.getByName('prazo_dias_previsto')) {
      projectsCol.fields.add(
        new NumberField({
          name: 'prazo_dias_previsto',
          type: 'number',
        }),
      )
    }

    app.save(projectsCol)
  },
  (app) => {
    try {
      const projectsCol = app.findCollectionByNameOrId('projects')
      if (projectsCol) {
        if (projectsCol.fields.getByName('origem')) {
          projectsCol.fields.removeByName('origem')
        }
        if (projectsCol.fields.getByName('orcamento_materiais_previsto')) {
          projectsCol.fields.removeByName('orcamento_materiais_previsto')
        }
        if (projectsCol.fields.getByName('orcamento_mo_previsto')) {
          projectsCol.fields.removeByName('orcamento_mo_previsto')
        }
        if (projectsCol.fields.getByName('prazo_dias_previsto')) {
          projectsCol.fields.removeByName('prazo_dias_previsto')
        }
        app.save(projectsCol)
      }
    } catch (_) {}
  },
)
