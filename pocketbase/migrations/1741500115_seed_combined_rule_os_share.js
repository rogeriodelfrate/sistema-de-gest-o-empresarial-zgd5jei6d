/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    const col = app.findCollectionByNameOrId('combined_rules')
    if (!col) {
      console.warn('[migration 1741500115] Coleção combined_rules não encontrada.')
      return
    }

    const ruleData = {
      slug: 'os-compartilhar-whatsapp-email-gestores-toggle-valores',
      titulo:
        'Ordens de Serviço: botão Compartilhar via WhatsApp e E-mail restrito a gestores com toggle de valores de itens',
      descricao:
        'Disponibilização do botão "Compartilhar" na aba de Ordens de Serviço (desktop e mobile), acessível exclusivamente para perfis gestores (Admin, Gestor, Coordenador, Supervisor — mesma regra restrita de canMoveStock; técnicos e contratados não têm acesso). Segue o mesmo padrão inteligente das propostas comerciais com envio via WhatsApp (Web Share API com fallback para download do PDF oficial e wa.me com texto estruturado) e E-mail institucional (servidor SMTP Google Workspace com diagnóstico de erro em tempo real). Inclui toggle para mostrar ou omitir os valores dos itens e totais no documento e na mensagem: por padrão desativado (envia apenas discriminação quantitativa dos serviços/peças do atendimento, omitindo preços e total); quando ativado, inclui os preços unitários, subtotais e valor total da OS. O gerador de PDF oficial da OS utiliza pdf-lib com o logo institucional obrigatório, preservando a integridade do layout sem alterar o fluxo de impressão existente.',
      status: 'ativo',
      categoria: 'Ordens de Serviço',
      ordem: 26,
      observacao_pendente:
        'Implementado na v0.0.353 com os componentes ServiceOrderWhatsAppDialog, ServiceOrderEmailDialog, gerador serviceOrderPdfExport.ts e rota de backend /backend/v1/service-orders/send-email.',
      data_registro: new Date().toISOString(),
      data_ultima_atualizacao: new Date().toISOString(),
    }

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
        existing.set('data_ultima_atualizacao', ruleData.data_ultima_atualizacao)
        app.save(existing)
        console.log('[migration 1741500115] Regra combinada atualizada com sucesso:', ruleData.slug)
      } else {
        const record = new Record(col)
        record.set('slug', ruleData.slug)
        record.set('titulo', ruleData.titulo)
        record.set('descricao', ruleData.descricao)
        record.set('status', ruleData.status)
        record.set('categoria', ruleData.categoria)
        record.set('ordem', ruleData.ordem)
        record.set('observacao_pendente', ruleData.observacao_pendente)
        record.set('data_registro', ruleData.data_registro)
        record.set('data_ultima_atualizacao', ruleData.data_ultima_atualizacao)
        app.save(record)
        console.log('[migration 1741500115] Regra combinada criada com sucesso:', ruleData.slug)
      }
    } catch (err) {
      console.warn('[migration 1741500115] Falha ao registrar regra combinada:', err)
    }
  },
  (app) => {
    try {
      const record = app.findFirstRecordByFilter(
        'combined_rules',
        'slug = "os-compartilhar-whatsapp-email-gestores-toggle-valores"',
      )
      if (record) {
        app.delete(record)
      }
    } catch (_) {}
  },
)
