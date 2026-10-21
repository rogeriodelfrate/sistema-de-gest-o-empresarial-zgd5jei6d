migrate(
  (app) => {
    // 1. Atualizar a coleção 'proposals' para garantir os campos de aprovador e trilha
    const colProposals = app.findCollectionByNameOrId('proposals')
    const proposalsId = colProposals.id

    if (!colProposals.fields.getByName('aprovador_nome')) {
      colProposals.fields.add(new TextField({ name: 'aprovador_nome' }))
    }
    if (!colProposals.fields.getByName('aprovador_email')) {
      colProposals.fields.add(new TextField({ name: 'aprovador_email' }))
    }
    if (!colProposals.fields.getByName('origem_aprovacao')) {
      colProposals.fields.add(new TextField({ name: 'origem_aprovacao' }))
    }
    if (!colProposals.fields.getByName('trilha_aprovacao')) {
      colProposals.fields.add(new JSONField({ name: 'trilha_aprovacao' }))
    }
    app.save(colProposals)

    // 2. Criar coleção 'proposal_approval_otps' para códigos de verificação temporários
    let colOtps = null
    try {
      colOtps = app.findCollectionByNameOrId('proposal_approval_otps')
    } catch (_) {}

    if (!colOtps) {
      colOtps = new Collection({
        name: 'proposal_approval_otps',
        type: 'base',
        listRule: null,
        viewRule: null,
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          {
            name: 'proposta',
            type: 'relation',
            collectionId: proposalsId,
            cascadeDelete: true,
            maxSelect: 1,
            required: true,
          },
          { name: 'email', type: 'text', required: true },
          { name: 'codigo_hash', type: 'text', required: true },
          { name: 'sessao_token', type: 'text' },
          { name: 'expira_em', type: 'text' },
          { name: 'tentativas', type: 'number' },
          { name: 'verificado', type: 'bool' },
          { name: 'verificado_em', type: 'text' },
          { name: 'nome_solicitante', type: 'text' },
          { name: 'ip_origem', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_otps_prop ON proposal_approval_otps (proposta)',
          'CREATE INDEX idx_otps_token ON proposal_approval_otps (sessao_token)',
          'CREATE INDEX idx_otps_email ON proposal_approval_otps (email)',
        ],
      })
      app.save(colOtps)
    }

    // 3. Criar coleção 'proposal_audit_trail' para trilha auditável e imutável de eventos
    let colTrail = null
    try {
      colTrail = app.findCollectionByNameOrId('proposal_audit_trail')
    } catch (_) {}

    if (!colTrail) {
      colTrail = new Collection({
        name: 'proposal_audit_trail',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: null,
        updateRule: null,
        deleteRule: null,
        fields: [
          {
            name: 'proposta',
            type: 'relation',
            collectionId: proposalsId,
            cascadeDelete: true,
            maxSelect: 1,
            required: true,
          },
          { name: 'tipo_evento', type: 'text', required: true },
          { name: 'descricao', type: 'text', required: true },
          { name: 'nome_ator', type: 'text' },
          { name: 'email_ator', type: 'text' },
          { name: 'ip_origem', type: 'text' },
          { name: 'dados_extras', type: 'json' },
          { name: 'data_hora', type: 'text' },
          { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
          { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
        ],
        indexes: [
          'CREATE INDEX idx_trail_prop ON proposal_audit_trail (proposta)',
          'CREATE INDEX idx_trail_tipo ON proposal_audit_trail (tipo_evento)',
          'CREATE INDEX idx_trail_created ON proposal_audit_trail (created)',
        ],
      })
      app.save(colTrail)
    }

    // 4. Registrar as novas regras em 'combined_rules' de forma idempotente
    try {
      const colRules = app.findCollectionByNameOrId('combined_rules')
      if (colRules) {
        const todayIso = new Date().toISOString()

        const novasRegras = [
          {
            slug: 'aprovacao-proposta-validacao-email',
            titulo: 'Aprovação de proposta exige validação por código de e-mail',
            status: 'ativo',
            descricao:
              'Aprovação e recusa online de propostas comerciais exigem obrigatoriamente validação de identidade por código de 6 dígitos enviado por e-mail para contato autorizado do cliente.',
            observacao_pendente:
              'Mitiga o risco de aprovação indevida por links encaminhados no WhatsApp. Apenas e-mails cadastrados do cliente recebem código.',
            categoria: 'Comercial & Propostas',
            ordem: 17,
          },
          {
            slug: 'trilha-aprovacao-auditavel',
            titulo: 'Trilha de aprovação auditável vinculada ao aprovador',
            status: 'ativo',
            descricao:
              'O nome e e-mail validado da pessoa que aprovou ou recusou a proposta ficam exibidos abaixo do status da proposta e são clicáveis para visualização da trilha histórica auditável completa.',
            observacao_pendente:
              'Histórico imutável de aprovação contendo datas, canais de envio, tentativas de código, validação de identidade e IP.',
            categoria: 'Comercial & Propostas',
            ordem: 18,
          },
        ]

        for (let i = 0; i < novasRegras.length; i++) {
          const r = novasRegras[i]
          let rec = null
          try {
            rec = app.findFirstRecordByData('combined_rules', 'slug', r.slug)
          } catch (_) {}

          if (!rec) {
            try {
              rec = app.findFirstRecordByData('combined_rules', 'titulo', r.titulo)
            } catch (_) {}
          }

          if (rec) {
            rec.set('titulo', r.titulo)
            rec.set('slug', r.slug)
            rec.set('descricao', r.descricao)
            rec.set('status', r.status)
            rec.set('observacao_pendente', r.observacao_pendente)
            rec.set('categoria', r.categoria)
            rec.set('ordem', r.ordem)
            rec.set('data_ultima_atualizacao', todayIso)
            app.save(rec)
          } else {
            const newRec = new Record(colRules)
            newRec.set('titulo', r.titulo)
            newRec.set('slug', r.slug)
            newRec.set('descricao', r.descricao)
            newRec.set('status', r.status)
            newRec.set('observacao_pendente', r.observacao_pendente)
            newRec.set('categoria', r.categoria)
            newRec.set('ordem', r.ordem)
            newRec.set('data_registro', todayIso)
            newRec.set('data_ultima_atualizacao', todayIso)
            app.save(newRec)
          }
        }
      }
    } catch (ruleErr) {
      console.warn('[migration_1741500099] Erro ao registrar regras em combined_rules:', ruleErr)
    }
  },
  (app) => {
    try {
      const colOtps = app.findCollectionByNameOrId('proposal_approval_otps')
      if (colOtps) app.delete(colOtps)
    } catch (_) {}
    try {
      const colTrail = app.findCollectionByNameOrId('proposal_audit_trail')
      if (colTrail) app.delete(colTrail)
    } catch (_) {}
  },
)
