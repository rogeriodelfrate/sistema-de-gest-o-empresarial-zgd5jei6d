migrate(
  (app) => {
    // 1. Coleção lgpd_termo_templates (Templates/Versões editáveis do Termo de Responsabilidade para terceiros)
    const termoTemplates = new Collection({
      name: 'lgpd_termo_templates',
      type: 'base',
      listRule: '', // Leitura pública para carregar o termo vigente na rota pública
      viewRule: '',
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        { name: 'versao', type: 'text', required: true },
        { name: 'titulo', type: 'text', required: true },
        { name: 'conteudo', type: 'text', required: true },
        { name: 'vigente', type: 'bool', required: false },
        { name: 'data_vigencia', type: 'text', required: false },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_lgpd_termo_templates_versao ON lgpd_termo_templates (versao)',
      ],
    })
    app.save(termoTemplates)

    // Seed da Versão 1.0 do Termo de Responsabilidade para Terceiros
    const templateRecord = new Record(termoTemplates)
    templateRecord.set('versao', '1.0')
    templateRecord.set(
      'titulo',
      'Termo de Responsabilidade e Confidencialidade no Acesso a Dados Pessoais e Imagens (LGPD)',
    )
    templateRecord.set(
      'conteudo',
      `TERMO DE COMPROMISSO, CONFIDENCIALIDADE E RESPONSABILIDADE
ACESSO A DADOS PESSOAIS, REGISTROS E IMAGENS DE SEGURANÇA (LGPD - LEI Nº 13.709/2018)

Pelo presente instrumento, o(a) DECLARANTE abaixo qualificado(a), na qualidade de prestador(a), preposto(a) ou colaborador(a) vinculado(a) ao CLIENTE/TOMADOR dos serviços executados pela RD ENGENHARIA E SEGURANÇA, declara e compromete-se formalmente com os seguintes termos:

1. DO OBJETO E FINALIDADE ESPECÍFICA
No exercício de suas atribuições operacionais, técnicas, de fiscalização, recepção ou acompanhamento das ordens de serviço executadas pela RD ENGENHARIA E SEGURANÇA, o(a) DECLARANTE poderá ter acesso transitório ou permanente a:
a) Imagens capturadas por sistemas de Circuito Fechado de Televisão (CFTV), câmeras de monitoramento, portaria ou controle de acesso;
b) Dados pessoais e cadastrais de moradores, visitantes, funcionários, prestadores de serviços, condôminos e usuários das dependências do CLIENTE;
c) Relatórios fotográficos, relatórios técnicos, dados de geolocalização e evidências de ordens de serviço.

2. DO DEVER ESTRITO DE CONFIDENCIALIDADE E SIGILO
O(A) DECLARANTE compromete-se a:
a) Utilizar os dados pessoais e imagens única e exclusivamente para as finalidades legítimas, estritas e necessárias da execução e conferência dos serviços autorizados;
b) NÃO compartilhar, fotografar telas, gravar, reproduzir, encaminhar, transmitir ou divulgar, por qualquer meio (inclusive redes sociais, aplicativos de mensagens instantâneas como WhatsApp/Telegram, e-mail pessoal ou mídias físicas), quaisquer imagens, vídeos, fotografias, nomes, documentos ou informações pessoais obtidas no âmbito das ordens de serviço;
c) Manter sob absoluto sigilo senhas de acesso, credenciais de softwares de monitoramento e registros de visualização que lhe forem confiados;
d) Comunicar imediatamente à RD ENGENHARIA E SEGURANÇA e ao DPO/Encarregado qualquer suspeita ou ocorrência de incidente de segurança, vazamento ou tentativa de acesso não autorizado aos dados.

3. DA BASE LEGAL E SANÇÕES APLICÁVEIS
O(A) DECLARANTE declara estar plenamente ciente das disposições da Lei Geral de Proteção de Dados Pessoais (Lei Federal nº 13.709/2018 - LGPD), em especial no tocante aos princípios de finalidade, adequação, necessidade e segurança da informação.
O descumprimento das obrigações aqui pactuadas sujeitará o(a) infrator(a) e os envolvidos às penalidades administrativas cabíveis, além de responsabilização civil regressiva por eventuais danos patrimoniais ou morais causados e sanções penais previstas na legislação brasileira (incluindo o Código Penal Brasileiro e a Lei nº 12.737/2012).

4. DA VALIDADE JURÍDICA E CIÊNCIA
Este termo entra em vigor na data de sua validação e aceite eletrônico, sendo registrado de forma indelével com carimbo de data, hora, código de confirmação verificado via e-mail e endereço IP, constituindo prova plena de ciência e assunção irrevogável das responsabilidades aqui descritas.`,
    )
    templateRecord.set('vigente', true)
    templateRecord.set('data_vigencia', '2026-11-04')
    app.save(templateRecord)

    // 2. Coleção lgpd_termo_envios (Envios e Aceites dos Termos para terceiros)
    const termoEnvios = new Collection({
      name: 'lgpd_termo_envios',
      type: 'base',
      listRule: "@request.auth.id != ''", // Gestores no app podem listar
      viewRule: '', // Público para permitir carregar os dados mínimos do termo via token na página pública
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        { name: 'token', type: 'text', required: true },
        { name: 'nome_pessoa', type: 'text', required: true },
        { name: 'email_pessoa', type: 'text', required: true },
        { name: 'telefone_pessoa', type: 'text', required: false },
        {
          name: 'cliente',
          type: 'relation',
          collectionId: app.findCollectionByNameOrId('customers').id,
          required: false,
          cascadeDelete: false,
          maxSelect: 1,
        },
        { name: 'cliente_nome', type: 'text', required: false },
        { name: 'cargo_funcao', type: 'text', required: false },
        {
          name: 'status',
          type: 'select',
          values: ['enviado', 'visualizado', 'aceito', 'recusado'],
          maxSelect: 1,
          required: true,
        },
        { name: 'versao_termo', type: 'text', required: true },
        { name: 'titulo_termo', type: 'text', required: false },
        { name: 'conteudo_termo', type: 'text', required: false },
        { name: 'data_envio', type: 'text', required: false },
        { name: 'data_visualizacao', type: 'text', required: false },
        { name: 'data_aceite', type: 'text', required: false },
        { name: 'motivo_recusa', type: 'text', required: false },
        { name: 'codigo_otp', type: 'text', required: false },
        { name: 'otp_expira_em', type: 'text', required: false },
        { name: 'otp_sessao_token', type: 'text', required: false },
        { name: 'otp_tentativas', type: 'number', required: false },
        { name: 'ip_visualizacao', type: 'text', required: false },
        { name: 'user_agent_visualizacao', type: 'text', required: false },
        { name: 'ip_aceite', type: 'text', required: false },
        { name: 'user_agent_aceite', type: 'text', required: false },
        { name: 'enviado_por_nome', type: 'text', required: false },
        {
          name: 'enviado_por',
          type: 'relation',
          collectionId: '_pb_users_auth_',
          required: false,
          cascadeDelete: false,
          maxSelect: 1,
        },
        { name: 'canal_envio', type: 'text', required: false }, // 'email' | 'whatsapp' | 'ambos'
        { name: 'observacoes', type: 'text', required: false },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_lgpd_termo_envios_token ON lgpd_termo_envios (token)',
        'CREATE INDEX idx_lgpd_termo_envios_status ON lgpd_termo_envios (status)',
        'CREATE INDEX idx_lgpd_termo_envios_cliente ON lgpd_termo_envios (cliente)',
        'CREATE INDEX idx_lgpd_termo_envios_email ON lgpd_termo_envios (email_pessoa)',
      ],
    })
    app.save(termoEnvios)
  },
  (app) => {
    try {
      const e = app.findCollectionByNameOrId('lgpd_termo_envios')
      if (e) app.delete(e)
    } catch (_) {}
    try {
      const t = app.findCollectionByNameOrId('lgpd_termo_templates')
      if (t) app.delete(t)
    } catch (_) {}
  },
)
