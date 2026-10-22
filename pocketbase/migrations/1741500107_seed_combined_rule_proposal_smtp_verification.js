migrate(
  (app) => {
    try {
      const col = app.findCollectionByNameOrId('combined_rules')
      if (!col) return

      let record
      try {
        record = app.findFirstRecordByFilter(
          'combined_rules',
          'slug = "envio-proposta-email-smtp-verificado"',
        )
      } catch (e) {
        // não existe ainda
      }

      const ruleData = {
        titulo:
          'Envio de Proposta por E-mail com Validação Real SMTP e Imutabilidade de Status em caso de Falha',
        descricao:
          'O disparo de propostas comerciais por e-mail transacional (Google Workspace smtp.gmail.com:587 TLS) nunca altera o status da proposta para "Enviada" e nem registra envio com sucesso se houver recusa ou falha na conexão SMTP (ex.: Senha de App expirada/inválida - Erro 535). A resposta retorna HTTP 400 com diagnóstico explicativo e instrução direta para geração de Senha de App de 16 dígitos em myaccount.google.com/apppasswords. O status permanece estritamente "Rascunho" até que a entrega seja confirmada pelo servidor de correio.',
        status: 'ativo',
        categoria: 'E-mail & Propostas',
        observacao_pendente:
          'Implementado no backend (/backend/v1/assistant/send-proposal-email) e no componente ProposalEmailDialog e Assistente, com diagnóstico orientador em caso de falha e link direto para Configurações > E-mail (SMTP).',
        ordem: 24,
        slug: 'envio-proposta-email-smtp-verificado',
      }

      if (record) {
        record.set('titulo', ruleData.titulo)
        record.set('descricao', ruleData.descricao)
        record.set('status', ruleData.status)
        record.set('categoria', ruleData.categoria)
        record.set('observacao_pendente', ruleData.observacao_pendente)
        record.set('ordem', ruleData.ordem)
        app.save(record)
      } else {
        const newRec = new Record(col, ruleData)
        app.save(newRec)
      }
    } catch (err) {
      console.log('Erro ao semear regra combinada envio-proposta-email-smtp-verificado:', err)
    }
  },
  (app) => {
    try {
      const record = app.findFirstRecordByFilter(
        'combined_rules',
        'slug = "envio-proposta-email-smtp-verificado"',
      )
      if (record) {
        app.delete(record)
      }
    } catch (e) {
      // ignora se não encontrar
    }
  },
)
