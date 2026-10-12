/// <reference path="../pb_data/types.d.ts" />

migrate(
  (app) => {
    // 1. Desativar a política v1.0 (mantendo o histórico de aceite dos funcionários)
    try {
      const oldRecords = app.findRecordsByFilter(
        'privacy_policies',
        'versao = "1.0"',
        '-created',
        10,
        0,
      )
      for (const oldRec of oldRecords) {
        oldRec.set('vigente', false)
        app.save(oldRec)
      }
    } catch (e) {
      console.warn('[migration 1741500020] Aviso ao desativar política antiga v1.0:', e)
    }

    // 2. Inserir a nova política vigente v1.1 com a identificação do Encarregado (DPO) nomeado
    const collection = app.findCollectionByNameOrId('privacy_policies')
    const record = new Record(collection)

    const conteudoTermoV1_1 = `# POLÍTICA DE PRIVACIDADE E TERMO DE CONSENTIMENTO LIVRE E ESCLARECIDO
**RD ENGENHARIA E SEGURANÇA LTDA**  
*Em estrita observância à Lei Geral de Proteção de Dados Pessoais (Lei Federal nº 13.709/2018 - LGPD)*  
**Versão:** 1.1 | **Data de Vigência:** 10 de Março de 2026

---

### 1. OBJETIVO E COMPROMISSO INSTITUCIONAL
A **RD ENGENHARIA E SEGURANÇA** está comprometida com a proteção da privacidade, da intimidade e dos dados pessoais de seus colaboradores, prestadores de serviços, clientes e parceiros comerciais. Esta Política descreve de forma clara e transparente como tratamos os seus dados pessoais durante o uso de nossos sistemas corporativos e na execução das atividades cotidianas.

---

### 2. DADOS COLETADOS E FINALIDADES ESPECÍFICAS
No uso deste aplicativo e das ferramentas da empresa, coletamos e tratamos dados estritamente necessários para a execução contratual e segurança:

1. **Dados de Identificação e Contato:**
   - Nome completo, CPF, RG, CNH (quando aplicável para condução de frota), telefone e e-mail.
   - *Finalidade:* Gestão do contrato de trabalho ou prestação de serviços, atribuição correta de permissões e comunicações operacionais.

2. **Dados de Ponto Eletrônico e Jornada:**
   - Horários de entrada, pausas e saída; geolocalização exata no momento do registro do ponto.
   - *Finalidade:* Cumprimento de obrigação legal e regulatória trabalhista (CLT e Portaria MTP 671/2021).

3. **Geolocalização em Campo (GPS) e Atendimentos:**
   - Coordenadas geográficas coletadas no início e conclusão de Ordens de Serviço (OS), bem como no registro de uso dos veículos da frota corporativa.
   - *Finalidade:* Comprovação perante o cliente da efetiva prestação dos serviços técnicos de engenharia e segurança, otimização logística, segurança física do técnico e tutela do patrimônio da empresa.
   - *Garantia:* Não há rastreamento contínuo em períodos de folga ou repouso; o rastreamento pontual limita-se estritamente aos eventos de check-in, check-out e apontamentos da jornada de trabalho.

4. **Registros Fotográficos e Assinaturas Digitais:**
   - Fotografias de equipamentos inspecionados, instalações e assinaturas colhidas na tela do celular/tablet.
   - *Finalidade:* Emissão de relatórios técnicos, comprovação de conformidade e aceite formal do cliente.

---

### 3. BASES LEGAIS PARA O TRATAMENTO (ART. 7º E ART. 11 DA LGPD)
O tratamento de seus dados é respaldado pelas seguintes hipóteses legais:
- **Execução de Contrato de Trabalho ou Prestação de Serviços (Art. 7º, V);**
- **Cumprimento de Obrigação Legal ou Regulatória (Art. 7º, II);**
- **Legítimo Interesse da Controladora (Art. 7º, IX),** para segurança da informação, auditoria interna e prevenção contra fraudes;
- **Consentimento do Titular (Art. 7º, I),** expressamente manifestado ao aceitar este Termo.

---

### 4. COMPARTILHAMENTO DE DADOS
Seus dados não são vendidos ou comercializados. O compartilhamento ocorre apenas quando indispensável:
- **Clientes Contratantes:** Nome e qualificação técnica do colaborador escalado para atendimento em suas dependências (controle de acesso predial).
- **Órgãos Governamentais e Fiscais:** Para cumprimento de obrigações trabalhistas, previdenciárias e fiscais (eSocial, Receita Federal).
- **Provedores de Infraestrutura:** Hospedagem em nuvem de alta segurança com certificações internacionais de proteção de dados e criptografia de ponta a ponta.

---

### 5. SEGURANÇA DA INFORMAÇÃO E RETENÇÃO
Adotamos medidas técnicas e organizacionais adequadas para proteger seus dados contra acessos não autorizados, perda acidental ou alteração indevida:
- Criptografia em trânsito (HTTPS/TLS) e no armazenamento de senhas com algoritmos seguros (bcrypt).
- Controle restrito de acesso baseado em perfis (Administrador, Gestor, Técnico, Consultor).
- Os dados serão mantidos durante a vigência do contrato e pelos prazos legais prescricionais aplicáveis (ex.: 5 anos para obrigações trabalhistas e até 20 anos para fins previdenciários).

---

### 6. DIREITOS DO TITULAR DOS DADOS (ART. 18 DA LGPD)
Você tem o direito de requerer a qualquer momento:
1. Confirmação da existência de tratamento e acesso aos dados;
2. Correção de dados incompletos, inexatos ou desatualizados;
3. Informações sobre entidades com as quais seus dados foram compartilhados;
4. Revogação do consentimento, nos termos da lei.

Para exercer seus direitos, utilize o **Canal Oficial do Titular** disponível no sistema ou contate diretamente o nosso Encarregado pelo Tratamento de Dados Pessoais (DPO).

---

### 7. ENCARREGADO PELO TRATAMENTO DE DADOS (DPO)
Em conformidade com o Artigo 41 da Lei nº 13.709/2018 (LGPD), a **RD ENGENHARIA E SEGURANÇA** nomeou formalmente seu Encarregado de Proteção de Dados:

- **Encarregado (DPO):** Rogério Delfrate Estevão de Almeida  
- **E-mail Oficial:** rogerio.delfrate@rd-engseg.com  
- **Canal de Atendimento do Titular:** Disponível no link público /lgpd do sistema.

Dúvidas, requisições ou comunicações da Autoridade Nacional de Proteção de Dados (ANPD) devem ser direcionadas ao endereço de e-mail acima.

---

### 8. CONSENTIMENTO LIVRE E ESCLARECIDO
Ao clicar no botão **"Aceitar e Continuar"**, você declara ter lido, compreendido e concordado integralmente com as disposições desta Política de Privacidade (Versão 1.1), autorizando expressamente a RD ENGENHARIA E SEGURANÇA LTDA a tratar seus dados pessoais e de geolocalização para as finalidades operacionais e contratuais aqui estabelecidas.`

    record.set('titulo', 'Política de Privacidade e Proteção de Dados Pessoais')
    record.set('versao', '1.1')
    record.set('conteudo', conteudoTermoV1_1)
    record.set('data_vigencia', '2026-03-10')
    record.set('vigente', true)
    record.set('contato_dpo', 'rogerio.delfrate@rd-engseg.com')

    app.save(record)
  },
  (app) => {
    // Rollback: remove a v1.1 e reativa a v1.0
    try {
      const newRec = app.findFirstRecordByFilter('privacy_policies', 'versao = "1.1"')
      if (newRec) {
        app.delete(newRec)
      }
    } catch (e) {
      console.warn('[migration rollback 1741500020]:', e)
    }

    try {
      const oldRec = app.findFirstRecordByFilter('privacy_policies', 'versao = "1.0"')
      if (oldRec) {
        oldRec.set('vigente', true)
        app.save(oldRec)
      }
    } catch (e) {
      console.warn('[migration rollback 1741500020 reativando v1.0]:', e)
    }
  },
)
