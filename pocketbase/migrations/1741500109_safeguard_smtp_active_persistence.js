migrate(
  (app) => {
    // 1. Atualizar ou registrar regra combinada sobre salvaguarda e integridade da persistência do flag 'active' de SMTP
    const nowIso = new Date().toISOString()
    try {
      const col = app.findCollectionByNameOrId('combined_rules')
      if (col) {
        let ruleRec = null
        try {
          ruleRec = app.findFirstRecordByData(
            'combined_rules',
            'slug',
            'smtp-proposal-email-verification',
          )
        } catch (_) {}

        const ruleDesc =
          'Envio de proposta por e-mail e teste SMTP em Configurações > E-mail utilizam a mesma resolução em tempo real da coleção email_settings (singleton). A integridade do envio e persistência garante: (1) Se a senha de app estiver revogada ou a autenticação Google falhar (EV0.6.7.00 / 535 / SmtpInvalidCredentials), o banner de status em Configurações > E-mail é imediatamente sincronizado com o status de falha e data/hora do erro; (2) Falhas de e-mail nunca alteram o status da proposta nem geram aprovação indevida; (3) Orientação explícita com link direto para myaccount.google.com/apppasswords para geração de senha de 16 caracteres sem espaços; (4) Salvaguarda defensiva de persistência: salvar credenciais ou executar teste de conexão NUNCA reseta ou derruba o flag "active" (serviço ativo) — o status ativo é estritamente preservado e controlado exclusivamente pela chave do usuário; (5) Caso o serviço esteja desativado mas o teste tenha sido aprovado com sucesso, o sistema informa no diagnóstico a data/hora do teste bem-sucedido orientando a ativação imediata.'

        if (ruleRec) {
          ruleRec.set('descricao', ruleDesc)
          ruleRec.set('data_ultima_atualizacao', nowIso)
          ruleRec.set(
            'observacao_pendente',
            'Salvaguarda defensiva implementada: rotas /backend/v1/settings/smtp e /test preservam estritamente o flag active contra updates parciais ou testes automatizados, e o diálogo de proposta orienta com o timestamp do último teste válido.',
          )
          ruleRec.set('status', 'ativo')
          app.save(ruleRec)
        } else {
          const newRule = new Record(col)
          newRule.set('slug', 'smtp-proposal-email-verification')
          newRule.set('titulo', 'Validação e Integridade de SMTP Google Workspace para Propostas')
          newRule.set('categoria', 'Comercial & Propostas')
          newRule.set('descricao', ruleDesc)
          newRule.set('status', 'ativo')
          newRule.set('ordem', 12)
          newRule.set('data_registro', nowIso)
          newRule.set('data_ultima_atualizacao', nowIso)
          newRule.set(
            'observacao_pendente',
            'Salvaguarda defensiva implementada: rotas /backend/v1/settings/smtp e /test preservam estritamente o flag active contra updates parciais ou testes automatizados.',
          )
          app.save(newRule)
        }
      }
    } catch (e) {
      console.warn('Erro ao atualizar combined_rules para smtp-proposal-email-verification:', e)
    }
  },
  (app) => {
    // Reversão
  },
)
