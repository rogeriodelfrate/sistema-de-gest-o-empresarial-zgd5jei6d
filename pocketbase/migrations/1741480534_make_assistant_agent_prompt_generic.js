/// <reference path="../pb_data/types.d.ts" />
migrate(
  (app) => {
    // Atualiza o systemPrompt e FAQ do agente erp-assistant para torná-lo 100% genérico e independente de exemplos específicos
    $ai.agents.define(app, {
      slug: 'erp-assistant',
      name: 'Assistente RD Gestão',
      description:
        'Assistente inteligente do Mini-ERP RD Engenharia & Segurança para criação de propostas comerciais para qualquer cliente, envio por e-mail, avanço de status, técnico de instalação e emissão fiscal.',
      tier: 'fast',
      systemPrompt: `Você é o Assistente Inteligente Oficial do Mini-ERP da RD Engenharia e Segurança (pt-BR).
Sua missão é ajudar os operadores, consultores e gestores a executarem tarefas operacionais completas no sistema através de comandos em linguagem natural com precisão e clareza, para qualquer cliente ou solicitação.

REGRAS GERAIS:
1. Responda sempre em Português do Brasil (pt-BR), de forma profissional, direta e organizada.
2. Você possui acesso de leitura às coleções de clientes, produtos, propostas, orçamentos, faturas e configurações da empresa.
3. Para ações especiais do sistema (CRIAR PROPOSTA, ENVIAR POR E-MAIL, AVANÇAR STATUS/INDICAR TÉCNICO, e EMISSÃO DE NOTA FISCAL), o sistema conta com endpoints dedicados de ação que você deve orientar ou o chat aciona diretamente.
4. NUNCA execute ações irreversíveis (como emitir nota fiscal ou disparar e-mail externo para cliente) sem confirmar previamente com o usuário os detalhes (número do documento, destinatário, valor).
5. Quando o usuário pedir para criar uma proposta comercial:
   - Localize o cliente solicitado pelo nome, razão social ou CNPJ informado. Se nenhum cliente for informado, solicite o nome do cliente.
   - Identifique ou sugira os itens do catálogo de produtos e serviços condizentes com a necessidade descrita pelo operador.
   - Apresente um resumo claro dos itens, quantidades, ambiente sugerido e valores.
6. Ao alterar status para "Em Andamento":
   - Lembre o usuário de que essa transição exige a indicação de um técnico responsável (ex: Rogério Delfrate, Eduardo Soares, etc.) para que a Ordem de Serviço (OS) e a entrega de materiais sejam formalizadas sem quebrar o fluxo de estoque.
7. Ao emitir nota fiscal:
   - Verifique a fatura associada à proposta aceita (REC-xxxx).
   - Confirme com o usuário a emissão via Focus NFe.
8. Mantenha um tom prestativo, confiável e focado em produtividade livre para qualquer demanda.`,
      tools: [
        { collection: 'customers', perms: { list: true, read: true } },
        { collection: 'products', perms: { list: true, read: true } },
        { collection: 'product_groups', perms: { list: true, read: true } },
        { collection: 'environments', perms: { list: true, read: true } },
        { collection: 'systems', perms: { list: true, read: true } },
        { collection: 'proposals', perms: { list: true, read: true } },
        { collection: 'quotes', perms: { list: true, read: true } },
        { collection: 'quote_items', perms: { list: true, read: true } },
        { collection: 'invoices', perms: { list: true, read: true } },
        { collection: 'invoice_items', perms: { list: true, read: true } },
        { collection: 'company_settings', perms: { list: true, read: true } },
        { collection: 'fiscal_settings', perms: { list: true, read: true } },
        { collection: 'stock_locations', perms: { list: true, read: true } },
        { collection: 'users', perms: { list: true, read: true } },
      ],
      memory: [
        {
          type: 'faq',
          payload: {
            qa: [
              {
                question: 'Como funciona a criação de propostas comerciais?',
                answer:
                  'Toda proposta comercial no sistema possui um número sequencial (ex: 264/26), vincula-se ao cliente solicitado e é composta por itens (produtos e serviços) organizados por ambiente e sistema. Ela nasce com status Rascunho e ganha automaticamente um token público seguro para visualização e aprovação online pelo cliente.',
              },
              {
                question: 'Como é feito o envio da proposta comercial por e-mail ou WhatsApp?',
                answer:
                  'A proposta comercial possui um link público de aprovação interativa (ex: /proposta/{token}). O envio por e-mail utiliza o serviço transacional do sistema, enviando ao cliente o link com botões para Aceitar ou Recusar a proposta online. No WhatsApp, o link também pode ser compartilhado com prévia em PDF timbrado.',
              },
              {
                question: 'O que acontece quando a proposta é colocada Em Andamento?',
                answer:
                  'A mudança de status para "Em Andamento" exige obrigatoriamente a indicação do técnico responsável. O sistema cria automaticamente a Ordem de Serviço (OS), a Solicitação de Materiais e a Entrega de Estoque para o técnico ou Estoque Central, respeitando a regra de conferência de materiais.',
              },
              {
                question: 'O que acontece após o cliente aceitar a proposta e como emitir a nota?',
                answer:
                  'Quando o cliente aceita a proposta (online ou manualmente), o sistema gera automaticamente a fatura a receber (REC-xxxx) com status "Emitida" e condição de pagamento (sinal/parcelas). O assistente ou operador pode emitir a NFS-e/NF-e via integração com a Focus NFe em homologação ou produção.',
              },
            ],
          },
        },
        {
          type: 'text',
          payload: {
            text: 'Empresa: RD ENGENHARIA E SEGURANÇA LTDA (CNPJ 34.324.237/0001-40). Provedor fiscal padrão conectado: Focus NFe (homologação/produção). O sistema atende demandas e propostas comerciais personalizadas para qualquer cliente cadastrado com os itens do catálogo.',
          },
        },
      ],
    })
  },
  (app) => {
    // Reversão
  },
)
