migrate(
  (app) => {
    // 1. Ampliar o limite do campo conteudo para texto longo (ex: 50000 caracteres)
    const colPolicies = app.findCollectionByNameOrId('privacy_policies')
    const fieldConteudo = colPolicies.fields.getByName('conteudo')
    if (fieldConteudo) {
      fieldConteudo.max = 50000
      app.save(colPolicies)
    }

    try {
      const existing = app.findFirstRecordByData('privacy_policies', 'versao', '1.0')
      if (existing) {
        return
      }
    } catch (_) {}

    // 2. Criar registro inicial da política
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
  },
  (app) => {
    try {
      const rec = app.findFirstRecordByData('privacy_policies', 'versao', '1.0')
      if (rec) app.delete(rec)
    } catch (_) {}
  },
)
