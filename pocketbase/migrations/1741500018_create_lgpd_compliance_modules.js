migrate(
  (app) => {
    // 1. Coleção privacy_policies (Termo / Política de Privacidade)
    const privacyPolicies = new Collection({
      name: 'privacy_policies',
      type: 'base',
      listRule: '', // Público para permitir leitura do termo na rota pública e no login
      viewRule: '',
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        { name: 'versao', type: 'text', required: true },
        { name: 'titulo', type: 'text', required: true },
        { name: 'conteudo', type: 'text', required: true },
        { name: 'data_vigencia', type: 'text', required: true },
        { name: 'vigente', type: 'bool', required: false },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: ['CREATE UNIQUE INDEX idx_privacy_policies_versao ON privacy_policies (versao)'],
    })
    app.save(privacyPolicies)

    // 2. Coleção privacy_acceptances (Registro de Aceite do Usuário)
    const privacyAcceptances = new Collection({
      name: 'privacy_acceptances',
      type: 'base',
      listRule: "@request.auth.id != ''",
      viewRule: "@request.auth.id != ''",
      createRule: "@request.auth.id != ''",
      updateRule: "@request.auth.id != ''",
      deleteRule: "@request.auth.id != ''",
      fields: [
        {
          name: 'user',
          type: 'relation',
          required: true,
          collectionId: '_pb_users_auth_',
          cascadeDelete: false,
          maxSelect: 1,
        },
        { name: 'versao_termo', type: 'text', required: true },
        { name: 'data_aceite', type: 'text', required: true },
        { name: 'ip_usuario', type: 'text', required: false },
        { name: 'user_agent', type: 'text', required: false },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE INDEX idx_privacy_acceptances_user_versao ON privacy_acceptances (user, versao_termo)',
      ],
    })
    app.save(privacyAcceptances)

    // 3. Coleção lgpd_requests (Canal do Titular de Dados)
    const lgpdRequests = new Collection({
      name: 'lgpd_requests',
      type: 'base',
      listRule: '', // Aberto para permitir consulta pelo titular com protocolo ou admin
      viewRule: '',
      createRule: '', // Público para permitir registro sem login no canal do titular
      updateRule: "@request.auth.id != ''", // Apenas usuários autenticados (Admin/Gestor) podem atualizar status/resposta
      deleteRule: "@request.auth.id != ''",
      fields: [
        { name: 'protocolo', type: 'text', required: true },
        { name: 'nome_titular', type: 'text', required: true },
        {
          name: 'tipo_titular',
          type: 'select',
          values: ['cliente', 'funcionario', 'fornecedor', 'outro'],
          maxSelect: 1,
          required: true,
        },
        { name: 'contato', type: 'text', required: true }, // e-mail ou telefone
        {
          name: 'categoria_pedido',
          type: 'select',
          values: [
            'acesso_dados',
            'correcao',
            'exclusao',
            'portabilidade',
            'revogacao_consentimento',
            'outra',
          ],
          maxSelect: 1,
          required: true,
        },
        { name: 'descricao', type: 'text', required: true },
        { name: 'data_abertura', type: 'text', required: true }, // YYYY-MM-DD HH:mm:ss ou ISO
        { name: 'prazo_legal', type: 'text', required: true }, // 15 dias corridos (data limite)
        {
          name: 'status',
          type: 'select',
          values: ['aberta', 'em_analise', 'atendida', 'recusada'],
          maxSelect: 1,
          required: true,
        },
        { name: 'resposta', type: 'text', required: false },
        { name: 'data_resposta', type: 'text', required: false },
        {
          name: 'responsavel_atendimento',
          type: 'relation',
          required: false,
          collectionId: '_pb_users_auth_',
          cascadeDelete: false,
          maxSelect: 1,
        },
        { name: 'observacoes_internas', type: 'text', required: false },
        { name: 'created', type: 'autodate', onCreate: true, onUpdate: false },
        { name: 'updated', type: 'autodate', onCreate: true, onUpdate: true },
      ],
      indexes: [
        'CREATE UNIQUE INDEX idx_lgpd_requests_protocolo ON lgpd_requests (protocolo)',
        'CREATE INDEX idx_lgpd_requests_status ON lgpd_requests (status)',
      ],
    })
    app.save(lgpdRequests)

    // 4. Semear Política de Privacidade inicial realista (v1.0)
    try {
      const colPolicies = app.findCollectionByNameOrId('privacy_policies')
      const rec = new Record(colPolicies)
      rec.set('versao', '1.0')
      rec.set('titulo', 'Política de Privacidade e Proteção de Dados Pessoais')
      rec.set('data_vigencia', '2026-03-09')
      rec.set('vigente', true)

      const initialPolicyText = `# POLÍTICA DE PRIVACIDADE E PROTEÇÃO DE DADOS PESSOAIS
**RD ENGENHARIA E SEGURANÇA**
*Versão 1.0 — Em vigor a partir de 09 de março de 2026*

A **RD ENGENHARIA E SEGURANÇA** ("RD" ou "Empresa"), no compromisso com a transparência, segurança da informação e em estrita conformidade com a Lei Geral de Proteção de Dados Pessoais (Lei nº 13.709/2018 — LGPD), apresenta esta Política de Privacidade para regular o tratamento de dados pessoais no âmbito de sua plataforma de gestão integrada e na condução de suas operações corporativas.

---

### 1. DADOS COLETADOS E TRATADOS

Tratamos apenas os dados pessoais estritamente necessários para a execução contratual, segurança operacional, cumprimento de obrigações legais e regulatórias:

1. **Identificação e Contato:** Nome completo, CPF, RG, número de registro profissional (CREA/CFT quando aplicável), CNH, telefone celular, endereço residencial e e-mail.
2. **Dados Trabalhistas e Operacionais:** Cargo, função, remuneração, histórico de escalas de trabalho, registros de cursos e treinamentos (NR-10, NR-35 e outras normas técnicas) e comprovantes de entrega de Equipamentos de Proteção Individual (EPIs).
3. **Ponto Eletrônico e Registro de Jornada:** Horários de entrada, pausas e saídas, selfies de validação de presença no dispositivo corporativo e **coordenadas de geolocalização por GPS**.
4. **Diário de Bordo da Frota de Veículos:** Quilometragem de partida e chegada, relatórios de avarias e abastecimentos, e **coordenadas de geolocalização por GPS** coletadas no momento da abertura e encerramento de trajetos ou registros de chegada em clientes/obras.
5. **Dados Fiscais e Financeiros:** Notas fiscais emitidas e recebidas, dados bancários para depósito salarial ou pagamento de reembolsos/despesas.
6. **Dados Pessoais Sensíveis (Saúde e Segurança):** Atestados médicos, Atestados de Saúde Ocupacional (ASO) e Comunicações de Acidente de Trabalho (CAT), tratados sob rigoroso sigilo médico para fins previdenciários e de medicina do trabalho.

---

### 2. AVISO DESTACADO E EXPLÍCITO: COLETA DE GEOLOCALIZAÇÃO (GPS)

🔒 **IMPORTANTE — TRANSPARÊNCIA EXIGIDA PELA LGPD:**
Para os colaboradores que atuam externamente (técnicos de campo, supervisores e condutores da frota), o sistema registra **as coordenadas geográficas (latitude e longitude) por satélite (GPS)** do dispositivo móvel nos seguintes momentos específicos:
- **Batida do Ponto Eletrônico:** Comprovação da presença física do colaborador e do local de prestação do serviço (em conformidade com a Portaria MTE nº 671/2021);
- **Diário de Bordo da Frota:** Registro do local de retirada, paradas e devolução de veículos da empresa, assegurando a comprovação de chegada em clientes e obras.

*Em nenhum momento a Empresa realiza rastreamento ininterrupto de vida pessoal ou fora do horário de trabalho. A captura ocorre exclusivamente no instante do registro de ponto ou da operação no diário de bordo.*

---

### 3. FINALIDADES DO TRATAMENTO

Os dados pessoais são coletados e processados exclusivamente para:
- **Gestão Contratual e de Serviços:** Execução de contratos comerciais com clientes, emissão de propostas, ordens de serviço e cronogramas de atendimento.
- **Gestão da Relação Trabalhista:** Controle fidedigno de jornada, cálculo de folha de pagamento, benefícios, férias e reembolsos operacionais.
- **Segurança e Auditoria:** Prevenção contra fraudes em apontamentos de serviços, rastreabilidade na entrega de materiais do estoque e conservação da frota de veículos.
- **Cumprimento de Obrigações Legais e Regulatórias:** Informações enviadas ao eSocial, emissão de documentos fiscais perante a Receita Federal e Secretarias de Fazenda, atendimento às normas do Ministério do Trabalho e Emprego (MTE).

---

### 4. BASES LEGAIS (ART. 7º E ART. 11 DA LGPD)

O tratamento fundamenta-se nas seguintes hipóteses legais:
- **Execução de Contrato de Trabalho e Contratos Comerciais (Art. 7º, V):** Necessário para a prestação dos serviços e gestão das atividades laborais.
- **Cumprimento de Obrigação Legal ou Regulatória (Art. 7º, II):** Consolidação das Leis do Trabalho (CLT), Portaria MTE 671/2021, Código de Trânsito Brasileiro (CTB) e legislação tributária.
- **Legítimo Interesse da Controladora (Art. 7º, IX):** Apoio e segurança das operações de campo, preservação patrimonial da frota e ferramentas.
- **Exercício Regular de Direitos em Processos Judiciais, Administrativos ou Arbitrais (Art. 7º, VI e Art. 11, II, "d"):** Para instrução e defesa em demandas de qualquer natureza.

---

### 5. COMPARTILHAMENTO DE DADOS

A RD não comercializa nem compartilha dados pessoais com terceiros para fins de marketing. O compartilhamento ocorre restritamente com:
- **Órgãos Públicos e Fisco:** Receita Federal, Ministério do Trabalho, eSocial, Previdência Social e autoridades de trânsito.
- **Assessoria Contábil e Jurídica:** Escritórios prestadores de serviços contábeis e jurídicos, vinculados a termos contratuais de sigilo.
- **Seguradoras e Instituições Financeiras:** Para apólices de seguro da frota de veículos e pagamento de remunerações bancárias.

---

### 6. RETENÇÃO E ELIMINAÇÃO DOS DADOS

Os dados pessoais serão conservados durante toda a vigência da relação contratual e, após o encerramento, pelo prazo prescricional legal exigido por lei (por exemplo: 5 anos para documentos fiscais, até 30 anos para determinados registros trabalhistas e FGTS, ou conforme disposições específicas do Ministério do Trabalho).
Expirados os prazos legais, os dados serão eliminados ou anonimizados com segurança.

---

### 7. DIREITOS DO TITULAR DOS DADOS

Conforme o Artigo 18 da LGPD, você possui os seguintes direitos:
1. Confirmação da existência de tratamento;
2. Acesso aos seus dados tratados;
3. Correção de dados incompletos, inexatos ou desatualizados;
4. Anonimização, bloqueio ou eliminação de dados desnecessários ou excessivos;
5. Portabilidade dos dados a outro fornecedor de serviço;
6. Informação sobre entidades públicas e privadas com as quais a empresa realizou uso compartilhado de dados;
7. Revogação do consentimento, quando esta for a base legal aplicada.

---

### 8. ENCARREGADO PELO TRATAMENTO DE DADOS (DPO) E CANAL DE CONTATO

Para exercer qualquer um dos seus direitos ou esclarecer dúvidas sobre esta Política de Privacidade, você pode:
- **Acessar o Canal do Titular:** Disponível diretamente no link público da tela de login do sistema ou no menu interno "LGPD / Canal do Titular". O prazo de resposta legal é de até 15 (quinze) dias corridos a partir da solicitação formal.
- **Contatar o Encarregado (DPO):** E-mail corporativo: **dpo@rdseguranca.eng.br** ou diretamente à Diretoria da RD Engenharia e Segurança.

---
*RD ENGENHARIA E SEGURANÇA — Excelência, Ética e Conformidade.*`

      rec.set('conteudo', initialPolicyText)
      app.save(rec)
    } catch (e) {
      console.log('Aviso ao semear termo de privacidade inicial:', e)
    }
  },
  (app) => {
    try {
      const p3 = app.findCollectionByNameOrId('lgpd_requests')
      app.delete(p3)
    } catch (_) {}
    try {
      const p2 = app.findCollectionByNameOrId('privacy_acceptances')
      app.delete(p2)
    } catch (_) {}
    try {
      const p1 = app.findCollectionByNameOrId('privacy_policies')
      app.delete(p1)
    } catch (_) {}
  },
)
