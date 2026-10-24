/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    try {
      const combinedRules = app.findCollectionByNameOrId('combined_rules')
      if (!combinedRules) {
        console.log(
          'Coleção combined_rules não encontrada, pulando seed de regra de ergonomia mobile de frota.',
        )
        return
      }

      const existingRule = app.findRecordsByFilter(
        'combined_rules',
        "titulo ~ 'Ergonomia Mobile — Módulo de Frota' || titulo ~ 'Ergonomia Mobile — Frota'",
        '-created',
        1,
      )

      if (existingRule && existingRule.length > 0) {
        console.log('Regra de ergonomia mobile de frota já cadastrada. Nenhuma ação necessária.')
        return
      }

      const record = new Record(combinedRules, {
        titulo: 'Ergonomia Mobile — Módulo de Frota',
        categoria: 'Ergonomia & Mobile',
        status: 'ativo',
        descricao:
          'Padrão ergonômico mobile (<1024px) estendido ao módulo de FROTA (viaturas, trajetos, avarias/sinistros, diário de bordo e relatórios operacionais): colagem vertical, alvos de toque grandes (>=44-48px), barra de ação principal fixa no rodapé, campos confortáveis e ausência de rolagem horizontal ou zoom. No desktop (>=1024px), todas as tabelas e disposições permanecem 100% idênticas, preservando integralmente todas as regras de negócio, dados, anexos e relatórios.',
        impacto:
          'Melhora direta na experiência dos técnicos e motoristas em campo ao apontar início/fim de trajeto, reportar avarias e anexar documentos pelo celular, mantendo todas as auditorias e restrições operacionais intactas.',
        decidido_por: 'Rogério Delfrate (RD Engenharia e Segurança)',
        data_acordo: '2026-03-09',
      })

      app.save(record)
      console.log('Regra de ergonomia mobile de frota cadastrada com sucesso em combined_rules.')
    } catch (err) {
      console.error('Erro ao registrar regra combinada de ergonomia de frota:', err)
    }
  },
  (app) => {
    // Reversão não-destrutiva
  },
)
