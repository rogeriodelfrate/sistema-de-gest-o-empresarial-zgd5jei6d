/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    // Busca se a regra combinada já existe
    let rule = null
    try {
      rule = app.findFirstRecordByData('combined_rules', 'slug', 'smtp-proposal-email-verification')
    } catch (_) {}

    const descricaoAtualizada =
      'Envio de proposta por e-mail e teste SMTP em Configurações > E-mail utilizam a mesma resolução em tempo real da coleção email_settings (singleton). A integridade do envio garante: (1) Se a senha de app estiver revogada ou a autenticação Google falhar (EV0.6.7.00 / 535 / SmtpInvalidCredentials), o banner de status em Configurações > E-mail é imediatamente sincronizado com o status de falha e data/hora do erro, jamais mascarando com sucesso antigo; (2) Falhas de e-mail nunca alteram o status da proposta nem geram aprovação indevida; (3) Orientação explícita com link direto para myaccount.google.com/apppasswords para geração de senha de 16 caracteres sem espaços; (4) Histórico de envios da proposta mantém integridade JSON tolerante a serializações brutas.'

    if (!rule) {
      const col = app.findCollectionByNameOrId('combined_rules')
      rule = new Record(col)
      rule.set('titulo', 'Validação e Integridade de SMTP Google Workspace para Propostas')
      rule.set('slug', 'smtp-proposal-email-verification')
      rule.set('categoria', 'Comercial')
      rule.set('status', 'ativo')
      rule.set('ordem', 12)
    }

    rule.set('descricao', descricaoAtualizada)
    rule.set('status', 'ativo')
    app.save(rule)
  },
  (app) => {
    // Reversão não-destrutiva
  },
)
