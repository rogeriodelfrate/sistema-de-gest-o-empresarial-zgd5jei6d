/// <reference path="../pb_data/types.d.ts" />

/**
 * Migration 1741500102: Criação da coleção 'vehicle_sinistro_procedures' (Ficha de Procedimentos de Sinistros)
 * e realimentação automática do painel 'combined_rules'.
 */
migrate(
  (app) => {
    // 1. Criar coleção vehicle_sinistro_procedures de forma idempotente
    let colProcedures = null
    try {
      colProcedures = app.findCollectionByNameOrId('vehicle_sinistro_procedures')
    } catch (_) {
      colProcedures = null
    }

    if (!colProcedures) {
      const usageLogsCol = app.findCollectionByNameOrId('vehicle_usage_logs')
      const vehiclesCol = app.findCollectionByNameOrId('vehicles')

      colProcedures = new Collection({
        name: 'vehicle_sinistro_procedures',
        type: 'base',
        listRule: "@request.auth.id != ''",
        viewRule: "@request.auth.id != ''",
        createRule: "@request.auth.id != ''",
        updateRule: "@request.auth.id != ''",
        deleteRule: "@request.auth.id != ''",
        fields: [
          {
            name: 'usage_log',
            type: 'relation',
            required: true,
            collectionId: usageLogsCol.id,
            cascadeDelete: false,
            maxSelect: 1,
          },
          {
            name: 'veiculo',
            type: 'relation',
            required: false,
            collectionId: vehiclesCol.id,
            cascadeDelete: false,
            maxSelect: 1,
          },
          {
            name: 'situacao_geral',
            type: 'select',
            required: true,
            values: ['Aberta', 'Em andamento', 'Aguardando seguro', 'Finalizada'],
            maxSelect: 1,
          },
          {
            name: 'responsabilidade',
            type: 'select',
            required: false,
            values: [
              'Culpa do motorista da empresa',
              'Culpa de terceiro',
              'Responsabilidade compartilhada',
              'Sem culpado determinado',
              'Outro (especificado nas observações)',
            ],
            maxSelect: 1,
          },
          {
            name: 'responsabilidade_detalhe',
            type: 'text',
          },
          {
            name: 'numero_bo',
            type: 'text',
          },
          {
            name: 'data_bo',
            type: 'date',
          },
          {
            name: 'seguradora_acionada',
            type: 'bool',
          },
          {
            name: 'seguradora_nome',
            type: 'text',
          },
          {
            name: 'numero_sinistro_seguradora',
            type: 'text',
          },
          {
            name: 'data_acionamento_seguro',
            type: 'date',
          },
          {
            name: 'acoes_checklist_json',
            type: 'json',
          },
          {
            name: 'indenizacoes_json',
            type: 'json',
          },
          {
            name: 'reparos_veiculos_json',
            type: 'json',
          },
          {
            name: 'observacoes_gestao',
            type: 'text',
          },
          {
            name: 'finalizado_por',
            type: 'relation',
            required: false,
            collectionId: '_pb_users_auth_',
            cascadeDelete: false,
            maxSelect: 1,
          },
          {
            name: 'finalizado_por_nome',
            type: 'text',
          },
          {
            name: 'data_finalizacao',
            type: 'date',
          },
          {
            name: 'trilha_auditoria_json',
            type: 'json',
          },
          {
            name: 'created',
            type: 'autodate',
            onCreate: true,
            onUpdate: false,
          },
          {
            name: 'updated',
            type: 'autodate',
            onCreate: true,
            onUpdate: true,
          },
        ],
        indexes: [
          'CREATE UNIQUE INDEX idx_sinistro_proc_log ON vehicle_sinistro_procedures (usage_log)',
          'CREATE INDEX idx_sinistro_proc_veic ON vehicle_sinistro_procedures (veiculo)',
          'CREATE INDEX idx_sinistro_proc_sit ON vehicle_sinistro_procedures (situacao_geral)',
          'CREATE INDEX idx_sinistro_proc_created ON vehicle_sinistro_procedures (created)',
        ],
      })
      app.save(colProcedures)
    }

    // 2. Realimentar o painel "Combinados & Regras" de forma idempotente
    try {
      const colRules = app.findCollectionByNameOrId('combined_rules')
      if (colRules) {
        const todayIso = new Date().toISOString()

        const novasRegrasSinistro = [
          {
            slug: 'frota-ficha-procedimentos-sinistro',
            titulo: 'Ficha de Procedimentos de Sinistro Obrigatória para Gestores',
            status: 'ativo',
            descricao:
              'Todo sinistro/acidente de veículo registrado no diário de bordo gera e disponibiliza ao gestor a Ficha de Procedimentos com definição de responsabilidade (culpa da empresa, terceiro ou compartilhada), checklist dinâmico de providências (acionar seguro, registrar BO com número e data, perito, terceiros), controle financeiro de indenizações (a pagar e a receber) e acompanhamento do reparo de todos os veículos envolvidos.',
            observacao_pendente:
              'Gestores (Admin, Gestor, Supervisor, Coordenador) têm edição completa e trilha de auditoria; motoristas e técnicos têm visualização informativa do relato do sinistro.',
            categoria: 'Frota & Veículos',
            ordem: 19,
          },
          {
            slug: 'frota-relatorio-pendencias-sinistros',
            titulo: 'Relatório de Pendências e Acompanhamento de Sinistros até a Finalização',
            status: 'ativo',
            descricao:
              'Dashboard Operacional conta com widget dedicado de Relatório de Pendências de Sinistros exibindo todas as ocorrências não finalizadas, ações com prazos vencidos ou pendentes, montantes de indenizações a pagar e a receber ainda abertos e reparos veiculares em andamento, garantindo que nenhum sinistro seja esquecido sem acionamento do seguro, conclusão dos reparos e quitação das indenizações.',
            observacao_pendente:
              'Acompanhamento transparente até que todas as providências sejam atendidas e o gestor formalize a finalização da ocorrência com registro auditável.',
            categoria: 'Frota & Veículos',
            ordem: 20,
          },
        ]

        for (let i = 0; i < novasRegrasSinistro.length; i++) {
          const r = novasRegrasSinistro[i]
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
      console.warn('[migration_1741500102] Erro ao registrar regras em combined_rules:', ruleErr)
    }
  },
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('vehicle_sinistro_procedures')
      if (col) app.delete(col)
    } catch (_) {}
  },
)
