/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('combined_rules')
    if (!col) {
      console.warn('[migration 1741500120] Coleção combined_rules não encontrada.')
      return
    }

    const rules = [
      {
        slug: 'os-pdf-compartilhado-mesmo-conteudo-impresso-fotos-assinaturas',
        titulo:
          'Documento compartilhado por WhatsApp da OS = mesmo conteúdo do impresso (fotos + assinaturas)',
        descricao:
          'O PDF da Ordem de Serviço compartilhado via WhatsApp ou E-mail possui exatamente a mesma estrutura e conteúdo do PDF impresso/oficial: inclui o relatório descritivo completo, registro fotográfico da execução com grade de fotos e legendas de data/hora/GPS, além das assinaturas digitais na tela do técnico e do cliente/recebedor com datas de aceite.',
        status: 'ativo',
        categoria: 'Ordens de Serviço',
        ordem: 32,
        observacao_pendente:
          'Consolidado em serviceOrderPdfExport.ts: grade de fotos com miniaturas reais, molduras e legendas + renderização das assinaturas do técnico e cliente no termo de aceite.',
      },
      {
        slug: 'anexo-fotos-sempre-e-ou-camera-galeria-acumulam',
        titulo: 'Anexo de fotos sempre e/ou: câmera e galeria acumulam, sem exclusividade',
        descricao:
          'A captura e o envio de anexos/fotos nos formulários operacionais (Ordem de Serviço, registro de sinistros e ficha de procedimentos) funcionam sempre no modo "e/ou": o usuário pode capturar fotos diretamente pela câmera ao vivo integrada e também anexar múltiplos arquivos/fotos da galeria do aparelho no mesmo registro, acumulando o acervo sem exclusividade mútua.',
        status: 'ativo',
        categoria: 'Geral',
        ordem: 33,
        observacao_pendente:
          'Ativo em ServiceOrderForm.tsx (fotos_galeria_json + câmera), RegisterSinistroModal.tsx (câmera ao vivo + galeria cumulativos) e SinistroProcedureModal.tsx (câmera + upload).',
      },
    ]

    const now = new Date().toISOString()

    rules.forEach((ruleData) => {
      try {
        let existing = null
        try {
          existing = app.findFirstRecordByFilter(
            'combined_rules',
            'slug = {:slug} || titulo = {:titulo}',
            {
              slug: ruleData.slug,
              titulo: ruleData.titulo,
            },
          )
        } catch (_) {
          existing = null
        }

        if (existing) {
          existing.set('slug', ruleData.slug)
          existing.set('titulo', ruleData.titulo)
          existing.set('descricao', ruleData.descricao)
          existing.set('status', ruleData.status)
          existing.set('categoria', ruleData.categoria)
          existing.set('ordem', ruleData.ordem)
          existing.set('observacao_pendente', ruleData.observacao_pendente)
          existing.set('data_ultima_atualizacao', now)
          app.save(existing)
          console.log('[migration 1741500120] Regra combinada atualizada:', ruleData.slug)
        } else {
          const record = new Record(col)
          record.set('slug', ruleData.slug)
          record.set('titulo', ruleData.titulo)
          record.set('descricao', ruleData.descricao)
          record.set('status', ruleData.status)
          record.set('categoria', ruleData.categoria)
          record.set('ordem', ruleData.ordem)
          record.set('observacao_pendente', ruleData.observacao_pendente)
          record.set('data_registro', now)
          record.set('data_ultima_atualizacao', now)
          app.save(record)
          console.log('[migration 1741500120] Regra combinada criada:', ruleData.slug)
        }
      } catch (err) {
        console.warn('[migration 1741500120] Falha ao processar regra ' + ruleData.slug + ':', err)
      }
    })
  },
  (app) => {
    const slugs = [
      'os-pdf-compartilhado-mesmo-conteudo-impresso-fotos-assinaturas',
      'anexo-fotos-sempre-e-ou-camera-galeria-acumulam',
    ]
    slugs.forEach((slug) => {
      try {
        const record = app.findFirstRecordByFilter('combined_rules', 'slug = {:slug}', { slug })
        if (record) {
          app.delete(record)
        }
      } catch (_) {}
    })
  },
)
