export interface DeliveryConclusionItem {
  id: string
  version: string
  title: string
  conclusion: string
  date?: string
  category?: string
}

export const DELIVERY_CONCLUSIONS: DeliveryConclusionItem[] = [
  {
    id: 'v0-0-382',
    version: 'v0.0.382',
    title:
      'Cadastro de Clientes: Tipo de Contribuinte ICMS e Regime Tributário do Tomador com Decisão Automática de DIFAL, ICMS 12% e Retenção de ISS',
    conclusion:
      'Atendimento integral aos requisitos fiscais e de cadastro solicitados pelo usuário: 1) Migração PocketBase 1741500125 adicionando os campos tipo_contribuinte_icms (contribuinte | isento | nao_contribuinte) e regime_tributario_tomador (empresa_lucro_real | empresa_presumido | simples | orgao_publico | nao_aplicavel) na coleção customers, com backfill idempotente nos registros existentes e semeadura automática no painel Combinados & Regras; 2) Tipagem atualizada em CustomerModel (src/types/erp.ts); 3) Formulário de Clientes (CustomerForm.tsx) enriquecido na seção de Critérios Fiscais com rótulos claros em pt-BR, textos de ajuda sobre DIFAL e retenção, e pré-seleção inteligente de não-contribuinte ao marcar a opção sem_ie; 4) Integração fiscal em src/lib/classifyFiscal.ts e pocketbase/hooks/route_provider_emit.js aplicando as regras da legislação: tomador não contribuinte ou isento em operação interestadual gera DIFAL (CFOP 6108 e partilha de ICMS consumidor final); tomador contribuinte em outra UF aplica alíquota interestadual direta de 12% (CFOP 6102) sem DIFAL; e tomador enquadrado como Órgão Público ativa automaticamente a retenção de ISS na fonte na NFS-e de prestação de serviços. Operações com clientes antigos preservam o comportamento validado.',
    date: '2026-10-27',
    category: 'Cadastros & Fiscal',
  },
  {
    id: 'v0-0-381',
    version: 'v0.0.381',
    title:
      'Conclusões por Áudio em pt-BR com Leitura Contínua, Botão Ergonômico Mobile, Fallback de Texto e Auto-Cura de Cache PWA',
    conclusion:
      'Estabilização e entrega oficial da central de Conclusões por Áudio (/conclusoes-audio): 1) Player de voz pt-BR baseado na Web Speech API com seleção prioritária de voz nativa brasileira, chunking em sentenças curtas para contornar travamentos de 10-15s do Chrome/Safari e retomada automática; 2) Botões grandes ergonômicos (h-52px) para operação segura no trânsito e volante, com ação rápida para ouvir todas as conclusões em sequência ou versão individual; 3) Garantia de texto completo e visível na tela em todos os cartões, servindo de fallback quando a síntese de voz não estiver disponível ou for pausada; 4) Acesso facilitado no Menu Mobile em blocos (/inicio) e no drawer lateral para usuários de smartphone; 5) Sincronização rigorosa do PWA (sw.js com network-first e bypass de cache para delivery-conclusions.json e version.json, header no-store, script inline de auto-cura e registro de versão v0.0.381).',
    date: '2026-10-27',
    category: 'Áudio & Usabilidade Mobile',
  },
  {
    id: 'v0-0-353',
    version: 'v0.0.353',
    title:
      'Ordens de Serviço: Botão Compartilhar via WhatsApp e E-mail Restrito a Gestores com Toggle de Valores de Itens e PDF Oficial com Logo',
    conclusion:
      'Entrega oficial da funcionalidade de compartilhamento na aba de Ordens de Serviço: 1) Botão "Compartilhar" por OS disponível no desktop e mobile exclusivamente para perfis de gestão (Admin, Gestor, Coordenador, Supervisor — mesma regra restrita de canMoveStock, invisível para técnicos e contratados); 2) Compartilhamento via WhatsApp (ServiceOrderWhatsAppDialog) no mesmo padrão inteligente das propostas comerciais (Web Share API quando há suporte nativo a arquivos; fallback automático com download do PDF oficial e abertura do wa.me com texto estruturado); 3) Envio por E-mail (ServiceOrderEmailDialog) conectado à rota de backend dedicada /backend/v1/service-orders/send-email via SMTP Google Workspace com diagnóstico em tempo real de erros; 4) Opção de Toggle "Mostrar valores dos itens utilizados no atendimento", por padrão desativada (emite documento e texto discriminando apenas os serviços/peças de atendimento quantitativamente, sem expor preços unitários nem valor total; quando ativada, inclui valores unitários, subtotais e valor total da OS); 5) Gerador de PDF oficial com pdf-lib (serviceOrderPdfExport.ts) garantindo layout institucional timbrado e logo oficial obrigatório da empresa sem alterar o PDF original de impressão; 6) Regra combinada registrada automaticamente no banco via migração 1741500115.',
    date: '2026-10-21',
    category: 'Ordens de Serviço & Compartilhamento',
  },
  {
    id: 'v0-0-292',
    version: 'v0.0.292',
    title:
      'Evolução Geral: Performance Mobile, Ordem do Menu, Governança de Funcionários, REC-005, Auto-Update PWA, Comissões e Inventário de Clientes',
    conclusion:
      'Pacote completo de evolução do Mini-ERP: 1) Performance e Dashboard Mobile: otimização e paralelização de consultas no dashboard, memoização de totais e carregamento adiado sem travamento; 2) Menu com exceção alfabética: Dashboard fixo no topo, Configurações na base, restante estritamente alfabético e Sobre o Sistema no rodapé; 3) Funcionários: inativação/exclusão de Eduardo Rochescky; flag "Não provisionar férias e 13º" no cadastro e exclusão do cálculo de provisões (respeitando Rogério Delfrate); campo condicional de CNPJ quando contrato PJ; 4) REC-005 e cancelamentos fiscais: sincronização defensiva com checagem prévia na Focus NFe sem disparar conflito se já cancelada na prefeitura; 5) PWA Auto-Update: verificação periódica de version.json a cada 1 hora com notificação e reload automático; 6) Modal de Política de Comissões: visualização estrita por perfil (consultor vê apenas consultor, executivo apenas executivo, gerente completo); 7) Novo cargo Gerente Comercial na tabela salarial e no mapeamento de comissões; 8) Clientes: novos status "Lead" e "Negociação", vendedor responsável persistido e comissões baseadas na indicação do cliente; 9) Provisionamento de Comissões: filtros de mês e vendedor nos Dashboards Comercial e Administrativo, com controle de status APROVADA, REPROVADA, PROGRAMADA e PAGA conectado ao financeiro; 10) Notas de Compra: toggle "Marcar como Paga" / "Reverter Pagamento" com sync nas contas a pagar; 11) Estoque: gerador de serial interno com QR Code e impressão de etiqueta; 12) Ficha do Cliente: aba Inventário de Equipamentos com serial, data de instalação ou indicação de Pré-existente (sem garantia).',
    date: '2026-10-18',
    category: 'Evolução Global & Auditoria',
  },
  {
    id: 'v0-0-277',
    version: 'v0.0.277',
    title:
      'Estrutura de Custo de Serviços com Engenheiro (Salário Médio de Coordenador Técnico) e Breakdown Detalhado',
    conclusion:
      'Evolução completa na estrutura de precificação de serviços: 1) Novas opções de equipe com engenheiro no cadastro de serviços: "1 engenheiro", "1 engenheiro + 1 técnico", "1 engenheiro + 2 técnicos + 2 auxiliares", mantendo as 5 opções existentes totalmente intactas e retrocompatíveis; 2) Salário de referência do engenheiro derivado automaticamente da média salarial dos coordenadores técnicos ativos no cadastro de colaboradores ou da tabela de cargos do RH, com fallback configurável em Configurações → Precificação (aba "Parâmetros de Equipe / Mão de Obra": salario_ref_engenheiro), aplicando encargos médios e divisor de 220h mensais; 3) Breakdown de custos em tela atualizado para exibir o custo/hora do engenheiro separadamente quando a estrutura o contiver, integrando ao fluxo de materiais + mão de obra = custo total → preço de venda pela fórmula oficial → markup resultante; 4) Migração de banco 1741500060 aplicada e validação completa.',
    date: '2026-10-17',
    category: 'Precificação & Serviços',
  },
  {
    id: 'v0-0-246',
    version: 'v0.0.246',
    title:
      'Fuso Horário Fiscal de São Paulo (-03:00), Separação Visual de Avisos IBS/CBS e Cron de Notas Recebidas com Protocolo SEFAZ',
    conclusion:
      'Conclusão da estabilização fiscal e de compras: 1) Data e hora de emissão da NF-e e NFS-e padronizadas estritamente no fuso horário oficial de São Paulo com deslocamento UTC-03:00, eliminando em definitivo as rejeições 313 e 107 por data adiantada em relação ao servidor da prefeitura e SEFAZ; 2) Separação visual clara entre rejeições reais impeditivas e avisos informativos da Reforma Tributária, como o código 1651 de IBS e CBS, evitando alertas de erro enganosos; 3) Rotina automática diária de sincronização de notas recebidas ampliada para cobrir os últimos 15 dias com paginação completa e registro do protocolo de manifestação SEFAZ nos eventos 135 e 136, exibindo diagnósticos claros e auditáveis diretamente na tela.',
    date: '2026-10-15',
    category: 'Fiscal & Faturamento',
  },
  {
    id: 'v0-0-244',
    version: 'v0.0.244',
    title: 'Baixa Financeira Independente por Bloco em Fatura Bipartida e Status Parcialmente Paga',
    conclusion:
      'Aprimoramento da gestão financeira de faturas bipartidas: 1) Controle de liquidação independente entre os blocos de Materiais e Serviços da mesma fatura, permitindo dar baixa ou registrar recebimento em um bloco mantendo o outro pendente; 2) Novo status Parcialmente Paga refletido com clareza na listagem e na ficha da fatura; 3) Suporte a estorno individual por bloco sem afetar a baixa já consolidada do bloco oposto; 4) Painéis e relatórios de fluxo de caixa atualizados para contabilizar estritamente os valores dos blocos efetivamente liquidados.',
    date: '2026-10-15',
    category: 'Financeiro & Faturamento',
  },
  {
    id: 'v0-0-243',
    version: 'v0.0.243',
    title:
      'Emissão Fiscal Direta para Faturas de Propostas Aceitas, Reemissão Individual e Cancelamento Parcial de Notas',
    conclusion:
      'Flexibilidade operacional na emissão fiscal vinculada ao comercial: 1) Liberação da emissão de notas fiscais diretamente a partir de faturas geradas de forma automática pela aceitação online de propostas comerciais; 2) Reemissão individualizada de nota fiscal rejeitada, permitindo corrigir inconsistências específicas como a Inscrição Estadual do cliente e retransmitir apenas a nota afetada; 3) Possibilidade de cancelamento independente por nota fiscal do par bipartido, preservando a nota autorizada que não precisa ser cancelada.',
    date: '2026-10-15',
    category: 'Fiscal & Comercial',
  },
  {
    id: 'v0-0-240',
    version: 'v0.0.240',
    title:
      'Vínculo de Fatura a Propostas ou Ordens de Serviço com Programação de Recebimento Bipartida',
    conclusion:
      'Estruturação dos recebíveis vinculados a operações: 1) Faturas agora suportam vínculo direto com proposta comercial aprovada ou ordem de serviço executada; 2) Programação financeira com cronograma de recebimento separado em dois blocos autônomos para produtos e serviços, permitindo datas de vencimento, parcelamentos e condições de pagamento distintas para cada natureza da operação.',
    date: '2026-10-15',
    category: 'Financeiro & Contratos',
  },
  {
    id: 'v0-0-238',
    version: 'v0.0.238',
    title:
      'Visualização do PDF Oficial da Nota no Celular e Regra de Faturamento Bipartido Obrigatório',
    conclusion:
      'Melhorias em mobilidade e conformidade tributária: 1) Visualização do PDF e DANFE da nota fiscal corrigida para abrir com fidelidade diretamente no celular, contornando a página em branco gerada pelo portal da prefeitura; 2) Consolidação da regra de faturamento da empresa: orçamentos que contenham produtos e serviços simultaneamente geram duas notas fiscais separadas, sendo NF-e para materiais e NFS-e para prestação de serviços, vedada nota mista.',
    date: '2026-10-15',
    category: 'Fiscal & Mobile',
  },
  {
    id: 'v0-0-233',
    version: 'v0.0.233',
    title:
      'Estrutura Organizacional com 4 Departamentos, 22 Cargos e Faixas Salariais Oficiais e Sugeridas',
    conclusion:
      'Implantação do plano de cargos e salários no módulo de Departamento Pessoal e Recursos Humanos: 1) Cadastro estruturado dos 4 departamentos da empresa e seus 22 cargos oficiais; 2) Registro das faixas salariais recomendadas com distinção visual entre etiquetas de remuneração Sugerida e Oficial, permitindo edição e governança pela gestão.',
    date: '2026-10-15',
    category: 'Recursos Humanos',
  },
  {
    id: 'v0-0-231',
    version: 'v0.0.231',
    title:
      'Divisão do Dashboard em 4 Painéis Especializados e Quadros de Ordens de Serviço Clicáveis com Filtro Direto',
    conclusion:
      'Evolução dos indicadores operacionais e executivos: 1) Dashboard principal reorganizado em 4 visões com controle de acesso por perfil: Gestão, Comercial, Operacional e Administrativo; 2) Interatividade nos quadros de ordens de serviço, permitindo clicar no cartão de status, como Em Atraso, e abrir diretamente a listagem já filtrada pelas ordens correspondentes.',
    date: '2026-10-15',
    category: 'Dashboard & Indicadores',
  },
  {
    id: 'v0-0-227',
    version: 'v0.0.227',
    title:
      'Diário de Bordo da Frota com Justificativa de Divergência e Rotina Diária de Sincronização de Notas Recebidas',
    conclusion:
      'Entregas de controle de frota e automação de recebidos: 1) Diário de bordo atualizado para exigir justificativa com 5 opções ou texto livre ao iniciar trajeto com divergência de quilometragem ou local da última parada em veículos da empresa, com isenção para veículos particulares e histórico detalhado para os gestores; 2) Rotina automática programada diariamente às 3 horas da manhã para buscar notas fiscais emitidas contra a empresa na Focus NFe, com manifestação automática do destinatário.',
    date: '2026-10-15',
    category: 'Frota & Automações',
  },
  {
    id: 'v0-0-226',
    version: 'v0.0.226',
    title:
      'Operações Fiscais Homologadas e Validadas em Produção com Focus NFe (NFS-e REC-003 e NF-e REC-004)',
    conclusion:
      'Validação integral das operações fiscais em ambiente real: 1) Emissão autorizada em produção da NFS-e de serviços REC-003 e da NF-e de materiais REC-004 através da integração com Focus NFe; 2) Carta de Correção Eletrônica e procedimentos de cancelamento testados com sucesso; 3) Token definitivo de produção ativado e ambiente configurado para operação contínua.',
    date: '2026-10-15',
    category: 'Fiscal & Faturamento',
  },
  {
    id: 'v0-0-218',
    version: 'v0.0.218',
    title:
      'Correção de Emissão de NFS-e para São Paulo/SP (Focus NFe): Código Municipal (07498) no item_lista_servico e Desbloqueio da REC-003',
    conclusion:
      'Correção definitiva da rejeição SEFAZ 306 ("Código de Serviço informado (1402) da NFS-e inexistente"): 1) O endpoint de emissão Focus NFe (/backend/v1/fiscal/emit no hook route_provider_emit.js) agora detecta o município de São Paulo (código IBGE 3550308) e envia estritamente o Código Municipal do serviço (ex.: "07498") no campo item_lista_servico, conforme exigência específica da prefeitura paulistana e documentação oficial da Focus NFe, em vez de enviar o código LC 116 nacional ("1402"); 2) Preenchimento de conformidade municipal: servico.item_lista_servico = "07498", servico.codigo_tributario_municipio = "07498", base_calculo = valor_servicos, aliquota = 0 e iss_retido = "0", sem inclusão de blocos IBS/CBS para o Simples Nacional em SP; 3) Fatura de teste REC-003 revertida com segurança para "Rascunho" (migração 1741500037) com limpeza do número rejeitado e histórico auditável, permitindo ao usuário reemitir a nota fiscal diretamente pela interface em Financeiro → Faturas → REC-003 → Emitir NF sem precisar recriá-la; 4) Sincronização integral do build PWA (sw.js, version.json, index.html, pwa-register).',
    date: '2026-10-14',
    category: 'Fiscal & Faturamento',
  },
  {
    id: 'v0-0-205',
    version: 'v0.0.205',
    title:
      'Correção do Salvamento de Clientes (/clientes/novo): Mensagens Ricas em pt-BR, Sanitização de Payload e Resiliência de Unidade Matriz com GPS',
    conclusion:
      'Resolução definitiva do erro genérico "Erro ao salvar" no cadastro de novos clientes (/clientes/novo): 1) Diagnóstico e blindagem do payload de customers — sanitização estrita de todos os campos textuais (nome_razao, nome_fantasia, documento, inscricao_estadual, inscricao_municipal, emails, telefones, endereço completo e código IBGE), garantia de tipos e envio de latitude/longitude somente quando numéricos válidos; 2) Geocodificação preventiva resiliente — busca automática de coordenadas antes do envio caso o endereço tenha sido preenchido manualmente sem o clique no CEP, executada com tratamento tolerante a falhas (nunca aborta o salvamento do cliente se houver timeout da API externa de geolocalização); 3) Sincronização desacoplada e segura da Unidade Principal em client_addresses — caso ocorra qualquer oscilação de rede no registro da unidade vinculada, o cadastro do cliente é mantido e um alerta específico e explicativo é exibido ao usuário sem quebrar o fluxo; 4) Tratamento rico de validações em português (lib/pocketbase/errors.ts) — tradução contextualizada de cada campo técnico e de restrições do PocketBase (campos obrigatórios, CNPJ/CPF duplicado, formatos inválidos) tanto em toast destacado quanto em banner de alerta visual no topo do formulário com destaque no campo que falhou; 5) Sincronização integral do build PWA.',
    date: '2026-10-14',
    category: 'Cadastros & Clientes',
  },
  {
    id: 'v0-0-204',
    version: 'v0.0.204',
    title:
      'Logo da Empresa no PDF da Proposta Comercial e Notificações In-App de Aprovação/Recusa Pública',
    conclusion:
      'Entrega das duas melhorias no ciclo de propostas comerciais: 1) Logo da Empresa no PDF da Proposta — integração completa com resolveCompanyLogoUrl (mesma resolução adotada na OS), carregamento assíncrono via canvas offscreen com crossOrigin="anonymous", suporte nativo a imagens XObject (/Subtype /Image /DCTDecode) no gerador de baixo nível ISO 32000-1 com aspecto proporcional até 38x38 pt no canto esquerdo da página 1, preservando o alinhamento do título "PROPOSTA COMERCIAL" e fallback seguro com selo vetorial caso a logo não esteja disponível; 2) Notificações In-App ao Responder Proposta Pública — rota de aceite/recusa do cliente (/backend/v1/rd/public/propostas/{token}/responder) agora cria notificações in-app em tempo real na coleção in_app_notifications direcionadas ao vendedor responsável e a todos os usuários Administradores e Gestores (tipos "proposta_aprovada" e "proposta_recusada", com título "Proposta Aprovada: Nº ..." / "Proposta Recusada: Nº ...", nome do cliente, motivo quando recusada e link direto para /propostas?id=...); 3) Popover de Notificações atualizado com ícones dedicados (check verde para aprovação, X vermelho para recusa) e navegação direta para a proposta.',
    date: '2026-10-14',
    category: 'Propostas & Notificações',
  },
  {
    id: 'v0-0-203',
    version: 'v0.0.203',
    title:
      'Frota: Rodízio SP Corrigido, Propriedade do Veículo no Cadastro e Bloqueio de Frota ao Técnico Contratado',
    conclusion:
      'Fechamento da v0.0.203: 1) Correção de qualidade em rodizioSp.ts — eliminada a expressão condicional constante (no-constant-condition) no vértice da Marginal Pinheiros/Tietê (Cebolinha), restaurada a longitude -46.702 e revisado o polígono do Centro Expandido com verificação funcional point-in-polygon (scripts/verify-rodizio.mjs executada no prebuild); 2) Cadastro de Veículos com campos existentes no banco expostos no formulário — seletor "Propriedade do Veículo" (Próprio/Particular/Alugado/Leasing, padrão Próprio), campo "Funcionário/Técnico vinculado" com lista em ordem alfabética pt-BR (bug do valor "none" resolvido: relation gravada como null), nota informativa quando Particular (isento de apólice de seguro, sem alerta no e-mail diário, mantendo diário de bordo, abastecimento e km) e badges de propriedade na listagem de veículos; 3) Bloqueio do técnico Contratado ao módulo Frota — item "Veículos / Frota" oculto do menu lateral e do drawer mobile, rota /frota bloqueada em ProtectedRoute com redirecionamento silencioso para a primeira área permitida e rota /frota nunca sugerida em getFirstAllowedPath, prevalecendo sobre a matriz de permissões (frota:consultar = true não abre o módulo); 4) Sincronização integral do PWA v0.0.203 (version.json, sw.js, sw-0.0.203.js, index.html com auto-cura e cache-busting, pwa-register.ts e deliveryConclusions).',
    date: '2026-10-14',
    category: 'Frota & Permissões',
  },
  {
    id: 'v0-0-200',
    version: 'v0.0.200',
    title:
      'Correção do Acesso ao Módulo de Frota no Celular: Permissões Automáticas de Gestão e Ordenação Segura de Veículos',
    conclusion:
      'Resolução definitiva do erro "Está dando erro ao abrir frota" pelo celular no preview: 1) AuthContext & ProtectedRoute — Admin e Gestores agora têm frota:consultar = true garantido automaticamente antes de consultar a matriz gravada, eliminando o redirecionamento silencioso para /dashboard quando a matriz do usuário não continha a chave frota; normalização abrangente de aliases do módulo (frota, veiculos, veiculo, veículos, veículo, fleet) com preservação de fallbacks operacionais de ordens_servico e estoque; 2) Ordenação defensiva de veículos — componentes VehicleTimelineView, VehicleUsageLogDialog e VehicleRefuelingDialog com ordenação alfabética pt-BR resiliente baseada em marca_modelo e placa com fallback seguro para itens nulos ou incompletos; 3) Sincronização completa do PWA v0.0.200 em version.json, sw-0.0.200.js, sw.js, index.html, pwa-register.ts, package.json e auto-cura de cache no dispositivo.',
    date: '2026-10-14',
    category: 'Permissões & Frota',
  },
  {
    id: 'v0-0-199',
    version: 'v0.0.199',
    title: 'Cadastro do Cliente Ocupação 9 de Julho (PROJETCH) com Unidade Matriz e Geolocalização',
    conclusion:
      'Cadastro completo do novo cliente via migração backend no PocketBase (1741500030_seed_customer_ocupacao_9_de_julho.js): 1) Registro criado na collection customers com Razão Social "PROJETCH - PROJETOS TECNICOS E SOCIAIS", Nome Fantasia "Ocupação 9 de Julho", CNPJ 08.218.640/0001-84, e-mail projetch.org@gmail.com, telefone +55 (11) 94594-5195, contato "Kellen", observações "Origem do cliente: Indicação", endereço "Rua São Domingos, 211, Conj 02 — Bela Vista, São Paulo - SP, CEP 01326-000", código IBGE 3550308 e coordenadas GPS geocodificadas (-23.5528631, -46.6452022); 2) Unidade vinculada na collection client_addresses criada como "Matriz / Principal" (e_principal: true) com o mesmo endereço e contato; 3) Sincronização rigorosa da versão v0.0.199 em version.json, sw-0.0.199.js, sw.js, index.html, pwa-register.ts e package.json, garantindo a atualização do bundle no PWA mobile.',
    date: '2026-10-14',
    category: 'Cadastros & Clientes',
  },
  {
    id: 'v0-0-196',
    version: 'v0.0.196',
    title: 'Correção Cadastral de Endereço do Cliente Condomínio Ed Mirante do Tatuapé',
    conclusion:
      'Correção cadastral e de endereço do cliente Condomínio Ed Mirante do Tatuapé: 1) Atualização do registro do cliente na collection customers (ID l01fiaf0uehci7s) com logradouro "Rua Pedro Bellegarde, 208", bairro "Vila Gomes Cardim", cidade "São Paulo", UF "SP", CEP "03317-080", mantendo estritamente o CNPJ confirmado 06.349.753/0001-93 e coordenadas GPS; 2) Correção correspondente na unidade Matriz vinculada na collection client_addresses (ID e6r33zknj4r5a0p); 3) Migração 1741500029 aplicada com idempotência e validação em tempo real; 4) Sincronização integral de versão v0.0.196 no PWA mobile, Service Worker e artefatos de build.',
    date: '2026-10-14',
    category: 'Cadastros & Clientes',
  },
  {
    id: 'v0-0-193',
    version: 'v0.0.193',
    title:
      'Ajustes de Edição de Usuários em Configurações: Preservação de Auth e Tolerância a Usuários sem Funcionário',
    conclusion:
      'Correções pontuais e refinamento na gestão de usuários em Configurações > Usuários: 1) O campo de e-mail é enviado no payload de atualização do PocketBase apenas quando alterado em relação ao original, prevenindo disparos indevidos de restrições de autenticação ao editar nome, senha ou permissões de usuários existentes; 2) Tolerância a usuários sem funcionário vinculado (employeeId vazio/nulo, ex: usuário Rafael), evitando operações desnecessárias na tabela employees; 3) Tratamento rico e detalhado de mensagens de erro no salvamento com getErrorMessage e detalhamento de campos inválidos (error.data); 4) Sincronização integral de versão v0.0.193 no PWA mobile e Service Worker.',
    date: '2026-10-14',
    category: 'Permissões & Segurança',
  },
  {
    id: 'v0-0-191',
    version: 'v0.0.191',
    title:
      'Separação Granular de Permissões: Dashboard Exclusivo de Gestores, Fornecedores e Veículos/Frota Independentes',
    conclusion:
      'Atendimento integral aos 3 requisitos explícitos do Administrador sobre o controle de permissões de usuários: 1) Dashboard restrito a Gestores e Administradores — cargos como Coordenador, Supervisor, Técnico, Operacional e Funcionário agora são direcionados na raiz e no login para a primeira área autorizada de trabalho (ex: Ordens de Serviço, Clientes ou Ponto) e têm rota /dashboard bloqueada por guard seguro com redirecionamento automático; 2) Fornecedores separado de Produtos e Serviços — criado módulo próprio "fornecedores" na matriz de permissões e no menu lateral, permitindo conceder acesso a produtos e serviços aos funcionários sem expor o cadastro e dados de fornecedores (com herança automática de permissão para usuários legados); 3) Veículos / Frota separado de Estoque Central — criado módulo próprio "frota" no menu e na matriz, desacoplando o diário de bordo e veículos da gestão de saldo de estoque central; 4) Camada de gestão de usuários em Configurações > Usuários atualizada com seletores independentes e claros em pt-BR para Dashboard, Fornecedores e Veículos/Frota; 5) Sincronização rigorosa de versão v0.0.191 em todo o ecossistema PWA mobile e Service Worker.',
    date: '2026-10-14',
    category: 'Permissões & Segurança',
  },
  {
    id: 'v0-0-190',
    version: 'v0.0.190',
    title:
      'Estabilização de Hooks do Backend PocketBase e Conclusão da Investigação Fiscal Focus NFe',
    conclusion:
      'Fechamento e consolidação oficial da versão v0.0.190: 1) Correção do hook de faturamento cron_invoices.js no PocketBase JSVM (Goja), eliminando bloco duplicado/mal fechado que impedia o build e preservando rigorosamente o agendamento de faturas recorrentes (@hourly); 2) Revisão completa da sintaxe e escopo dos hooks de backend editados (cron_invoices.js, route_provider_emit.js, route_provider_test.js e route_nfe_consultar.js), garantindo deploy e execução sem falhas; 3) Manutenção estrita das automações ativas em produção (avisos diários de vencimento de CNH e alertas de apólices da frota); 4) Conclusão da investigação fiscal: o payload do ERP está validado e limpo conforme os schemas SEFAZ/Focus NFe, dependendo o código 1002 de alinhamento com o suporte da Focus NFe para a conta/certificado; 5) Sincronização integral dos arquivos PWA mobile (version.json, sw.js, sw-0.0.190.js, index.html, pwa-register.ts e auto-cura).',
    date: '2026-10-14',
    category: 'Backend & Fiscal',
  },
  {
    id: 'v0-0-189',
    version: 'v0.0.189',
    title:
      'Compatibilização de Leiaute NF-e/SEFAZ (Focus NFe) e Tratamento Rico de Rejeições Fiscais',
    conclusion:
      'Correção do erro SEFAZ 1002 (Versão do Schema XML Incorreto / campos de IBS/CBS da Reforma Tributária) na emissão de faturas via Focus NFe: 1) Diagnóstico preciso da rejeição: o payload de emissão da NF-e foi ajustado para assegurar estrita conformidade com o leiaute v4.00 padrão do WebService da SEFAZ, garantindo que nenhum campo transitório ou incompatível de IBS/CBS acione indevidamente os endpoints de teste da Reforma Tributária; 2) Faturas com status imediato de rejeição (ex: erro_autorizacao ou rejeitado) são tratadas no ato: a fatura permanece rigorosamente como "Rascunho" sem numeração oficial fictícia, e o histórico auditável grava a justificativa com a mensagem da SEFAZ; 3) Tratamento detalhado de rejeições no frontend e backend: mensagens de retorno formatadas com código SEFAZ, descrição explicativa e sugestão de correção; 4) Endpoint de consulta fiscal enriquecido para reverter status em caso de rejeição no provedor; 5) Sincronização integral dos arquivos de versão do PWA mobile para a versão 0.0.189 (public/version.json, sw.js, sw-0.0.189.js, src/lib/pwa-register.ts, index.html e auto-cura).',
    date: '2026-10-14',
    category: 'Fiscal & Faturamento',
  },
  {
    id: 'v0-0-188',
    version: 'v0.0.188',
    title: 'Correção de Emissão Fiscal (Focus NFe) e Eliminação Definitiva de Números Fantasma',
    conclusion:
      'Solução definitiva da inconsistência de emissão fiscal reportada na fatura REC-002: 1) Diagnóstico e eliminação da causa raiz: o endpoint de emissão /backend/v1/fiscal/emit continha lógica legada que, sob falha ou retorno não síncrono, gerava localmente um identificador simulado no formato NFE-XXXXXX (ex: NFE-944794) e marcava a fatura como "Emitida" sem a confirmação de aceite da Focus NFe; 2) Removida toda geração local de números: agora a chamada HTTP real à API da Focus NFe é rigorosamente obrigatória no ambiente configurado (Homologação ou Produção). Se a chamada falhar ou a Focus recusar (ex: erro de validação ou token), a fatura permanece em "Rascunho", nenhum número de provedor é gravado e o erro exato retornado pela Focus é apresentado em português ao usuário; 3) Migração 1741500024 aplicada: fatura REC-002 revertida de forma limpa para "Rascunho", limpando o número fantasma NFE-944794 e gravando justificativa auditável em historico_status, deixando-a pronta para reemissão real; 4) Endpoint DANFE aprimorado com orientações claras caso um identificador não seja encontrado no provedor; 5) Sincronização integral dos arquivos de versão do PWA mobile (version.json, sw.js, sw-0.0.188.js, pwa-register.ts e index.html com auto-cura).',
    date: '2026-10-14',
    category: 'Fiscal & Faturamento',
  },
  {
    id: 'v0-0-187',
    version: 'v0.0.187',
    title: 'Estabilização de Proxy DANFE e Sincronização de Cache PWA',
    conclusion:
      'Aprimoramento contínuo dos endpoints de visualização de DANFE e sincronização de Service Worker para PWA mobile.',
    date: '2026-10-14',
    category: 'Fiscal & Faturamento',
  },
  {
    id: 'v0-0-186',
    version: 'v0.0.186',
    title:
      'Correção do Botão DANFE da Nota Fiscal (Proxy Focus NFe com Fallback em Homologação/Produção)',
    conclusion:
      'Entrega oficial da v0.0.186 com correção definitiva do botão DANFE da nota fiscal: 1) O endpoint de proxy /backend/v1/fiscal/nfe/:ref/danfe agora baixa e serve o PDF da Focus NFe no ambiente configurado (atualmente homologação para validação segura pré-produção), com fallback de múltiplos endpoints e tratamento claro dos status da SEFAZ (autorizada, cancelada, processando ou rejeitada); 2) Exibição direta do PDF no navegador com headers inline e proteção contra bloqueios de pop-up ou links externos; 3) Suporte aprimorado para validação e conferência de notas em homologação antes da virada definitiva para produção; 4) Sincronização integral de todos os arquivos de versão do PWA mobile (version.json, sw.js, sw-0.0.186.js, pwa-register.ts e index.html com cache-busting e auto-cura).',
    date: '2026-10-14',
    category: 'Fiscal & Faturamento',
  },
  {
    id: 'v0-0-185',
    version: 'v0.0.185',
    title:
      'Diagnóstico e Esclarecimento de Notas Recebidas (DF-e) e Ambiente Focus NFe (Homologação vs Produção)',
    conclusion:
      'Solução dos dois sintomas fiscais reportados pelo usuário: 1) Diagnóstico comprovado via registros do banco de dados: a integração Focus NFe está ativa com token no ambiente de HOMOLOGAÇÃO (testes), sem token de Produção cadastrado. Por essa razão, a nota emitida para a FM Logistics (REC-002 / NFE-245840) foi gerada no ambiente de testes da Focus NFe e, consequentemente, não aparece no portal de PRODUÇÃO da Focus NFe (ambiente padrão do site web da Focus); 2) O botão "Buscar Novas Notas Agora" na tela de Notas Recebidas (/notas-recebidas) agora traz resposta clara e informativa em pt-BR, identificando exatamente o ambiente consultado (Homologação vs Produção), o CNPJ pesquisado e o motivo pelo qual nenhuma nota foi encontrada — com banner explicativo e atalho direto para Configurações > Fiscal; 3) Nas telas de Faturas (listagem e formulário), foram adicionadas badges e alertas visuais transparentes indicando se a emissão ocorreu em Homologação ou Produção, eliminando falsas expectativas e explicando com clareza como alternar para Produção ao inserir as credenciais fiscais definitivas; 4) Sincronização completa de PWA v0.0.185 em todo o ecossistema mobile.',
    date: '2026-10-14',
    category: 'Fiscal & Faturamento',
  },
  {
    id: 'v0-0-183',
    version: 'v0.0.183',
    title:
      'Automações de E-mail: Aviso de Vencimento de CNH, Alerta de Apólices da Frota e Envio de Propostas Comerciais',
    conclusion:
      'Entrega oficial da versão v0.0.183 com ativação de 3 automações transacionais de e-mail operando sobre o SMTP corporativo do Google Workspace já configurado e validado: 1) Alerta Diário e Mensal de Vencimento de CNH — verificação de habilitações vencidas ou com vencimento próximo (30 dias) de motoristas ativos, com disparo de alerta visual e e-mail formal contendo dados do colaborador e link direto para o módulo; 2) Alerta de Apólices de Seguro da Frota — monitoramento preventivo de seguros de veículos com envio de notificação por e-mail para a gestão e link para o painel da frota; 3) Envio Oficial de Propostas Comerciais por E-mail — diálogo integrado na listagem e edição de propostas (ProposalEmailDialog) e suporte no Assistente IA, com geração de PDF oficial em anexo/download, template HTML responsivo, link público seguro de aprovação online e registro auditável de histórico de envios com status e destinatários; 4) Migração 1741500021 aplicada e sincronização integral da versão 0.0.183 em todo o ecossistema PWA mobile e Service Worker.',
    date: '2026-10-14',
    category: 'E-mail & Automações',
  },
  {
    id: 'v0-0-181',
    version: 'v0.0.181',
    title:
      'Identificação Oficial do Encarregado LGPD (DPO) e Publicação da Política de Privacidade v1.1',
    conclusion:
      'Entrega oficial da v0.0.181 atualizando a identificação formal do Encarregado de Dados (DPO) nomeado da RD Engenharia e Segurança em todo o sistema: 1) Migração 1741500020_seed_privacy_policy_v1_1.js: publicação da Política de Privacidade v1.1 vigente com desativação graciosa da v1.0 e preservação integral do histórico de aceites anteriores dos colaboradores; 2) Nomeação formal do Encarregado Rogério Delfrate Estevão de Almeida e e-mail institucional oficial rogerio.delfrate@rd-engseg.com inseridos na cláusula 7 do termo, contato_dpo da collection privacy_policies, rodapé do canal público (/lgpd), cabeçalho da esteira de gestão (/lgpd-gestao) e card dedicado em Configurações > LGPD & Privacidade; 3) Reativação automática da exigência de novo consentimento formal (PrivacyAcceptanceModal) no próximo login de cada funcionário, conforme regras de compliance LGPD (Art. 8º e 41 da Lei 13.709/2018); 4) Sincronização completa de versão v0.0.181 em todo o ecossistema PWA, Service Worker, auto-cura e recomposição de cache.',
    date: '2026-10-12',
    category: 'LGPD & Governança',
  },
  {
    id: 'v0-0-180',
    version: 'v0.0.180',
    title:
      'PWA Resiliente a Caches Defasados: Detecção Dupla (version.json + index.html inline), Auto-Cura e Recomposição Oficial v0.0.180',
    conclusion:
      'Entrega oficial da v0.0.180: 1) Resolução definitiva da inconsistência de cache estático defasado no servidor de preview (--preview.goskip.app); 2) Mecanismo resiliente de verificação de atualização com fonte dupla de verdade: busca simultânea de /version.json com cache-busting e do /index.html inline (CURRENT_APP_VERSION via script/meta), prevalecendo sempre a versão mais recente via comparador semver estrito; 3) Se o version.json do servidor estiver com cache defasado mas o index.html (ou vice-versa) contiver versão mais recente, o app identifica a novidade e dispara a transição sem travar em versões antigas; 4) Auto-cura aprimorada com registration.update() forçado, ativação com SKIP_WAITING e reload controlado (protegido contra loops infinitos por sessionStorage e timestamps); 5) Banner discreto e elegante com botão "Atualizar Agora" quando nova versão é detectada, além de sincronização total no diálogo "Sobre o Sistema"; 6) Recomposição completa de todos os artefatos de build (sw.js, sw-0.0.180.js, version.json e index.html com ?v=0.0.180).',
    date: '2026-10-12',
    category: 'Infraestrutura & PWA',
  },
  {
    id: 'v0-0-179',
    version: 'v0.0.179',
    title: 'Consolidação de Governança LGPD e Gestão de Privacidade Corporativa',
    conclusion:
      'Refinamento e consolidação das diretrizes de privacidade e conformidade LGPD da RD Engenharia & Segurança: fluxo de aceite obrigatório com auditoria de data, IP e versão, canal público do titular e esteira operacional de solicitações.',
    date: '2026-10-12',
    category: 'LGPD & Governança',
  },
  {
    id: 'v0-0-178',
    version: 'v0.0.178',
    title:
      'Conformidade LGPD: Política de Privacidade Obrigatória, Canal do Titular e Gestão de Solicitações',
    conclusion:
      'Entrega oficial da v0.0.178 implementando conformidade com a LGPD (Lei nº 13.709/2018): 1) Coleções PocketBase privacy_policies, privacy_acceptances e lgpd_requests com seed da Política de Privacidade v1.0 vigente da RD Engenharia e Segurança; 2) Modal bloqueante obrigatório pós-login (PrivacyAcceptanceModal) impedindo acesso não autorizado e registrando consentimento auditável por usuário e versão; 3) Canal do Titular público em /lgpd e /canal-do-titular com protocolo gerado automaticamente e prazo legal de 15 dias (Art. 19 da LGPD), além de consulta de status; 4) Painel de Gestão LGPD (/lgpd-gestao) restrito a Administradores e Gestores para tramitação e resposta a solicitações; 5) Aba dedicada "LGPD & Privacidade" na tela de Configurações e link público no Login; 6) Posicionamento de "LGPD & Privacidade" no menu lateral respeitando a regra do usuário de manter "Sobre o Sistema" como último item fixo; 7) Sincronização completa de versão v0.0.178 em todo o ecossistema PWA e mobile.',
    date: '2026-10-12',
    category: 'LGPD & Governança',
  },
  {
    id: 'v0-0-176',
    version: 'v0.0.176',
    title: 'Configurações de E-mail: Integração SMTP Google Workspace e Envio Transacional',
    conclusion:
      'Entrega oficial da v0.0.176 com infraestrutura completa de envio de e-mails transacionais utilizando SMTP corporativo do Google Workspace (Gmail): 1) Aba "E-mail (SMTP)" na tela de Configurações restrita a Administradores e Gestores; 2) Painel intuitivo com instruções passo a passo para geração de Senha de App de 16 dígitos no Google e parâmetros de porta/TLS; 3) Teste de conexão e envio de e-mail de teste em tempo real com feedback instantâneo de sucesso ou diagnóstico de erro; 4) Integração com rotas do backend PocketBase (GET/POST /backend/v1/settings/smtp e /test) e suporte ao Assistente IA; 5) Sincronização completa de versão em todo o ecossistema PWA mobile.',
    date: '2026-10-12',
    category: 'Configurações & SMTP',
  },
  {
    id: 'v0-0-174',
    version: 'v0.0.174',
    title: 'Controle de Frota: Gestão de Seguro do Veículo e Alerta de Vencimento no Dashboard',
    conclusion:
      'Cadastro e edição de dados de seguro do veículo (seguradora, contato de sinistro, número da apólice e data de validade com date picker). Exibição completa das apólices e badges de status na listagem da frota. Alerta inteligente no Dashboard para apólices vencendo em até 30 dias e apólices vencidas, com contagem de dias e link de acesso rápido.',
    date: '2026-10-12',
    category: 'Frota & Dashboard',
  },
  {
    id: 'v0-0-171',
    version: 'v0.0.171',
    title:
      'Controle de Frota: Diagramas de Avarias Top-Down por Tipo de Veículo e Cadastro Detalhado (Sandero Hatch, Kangoo Mini Furgão, Vans, Pickups, Caminhões e Motos)',
    conclusion:
      'Entrega oficial da v0.0.171: 1) Campo "Tipo de Veículo" no cadastro da frota com os 11 tipos requisitados (Hatch, Sedan, SUV, Pickup Cabine Simples, Pickup Cabine Dupla, Furgão, Mini Furgão, Van, VUC, Caminhão, Moto); 2) Migração com inferência automática para os veículos existentes (Sandero classificado como Hatch e Kangoo como Mini Furgão); 3) Diagramas top-down SVG específicos e realistas desenhados sob medida para cada tipo: silhueta fiel de hatchback com capô e traseira reta curta (Sandero), mini furgão com baú integrado alto e portas traseiras verticais (Kangoo), pickups com caçamba aberta longa ou média, vans envidraçadas, caminhões e VUCs com cabine destacada e baú de carga, motos com guidão, tanque em gota e baú; 4) Detecção inteligente de zona adaptada por tipo (ex: caçamba em pickups, baú em caminhões/furgões, guidão/tanque em motos); 5) Interatividade preservada com pins numerados em coordenadas percentuais e suporte a múltiplos pontos; 6) Retrocompatibilidade com registros anteriores e renderização fiel na linha do tempo do veículo; 7) Sincronização completa de versão v0.0.171 em todo o ecossistema PWA mobile.',
    date: '2026-03-09',
    category: 'Controle de Frota & Mobile',
  },
  {
    id: 'v0-0-170',
    version: 'v0.0.170',
    title:
      'Controle de Frota: Classificação de Avarias com Diagrama Interativo do Veículo e Recomposição de Build v0.0.170',
    conclusion:
      'Entrega e recomposição oficial da v0.0.170: 1) Classificação da avaria em Interna ou Externa nas etapas de assumir veículo (Início de Trajeto) e conferência final (Fim de Trajeto); 2) Avaria EXTERNA: apresentação de diagrama SVG top-down exclusivo desenhado sob medida representando o veículo visto de cima (carroceria, vidros, capô, portas, teto, para-choques, caçamba/baú e rodas), totalmente interativo e mobile-first, permitindo ao técnico tocar/clicar em qualquer ponto da lataria ou vidros para apontar múltiplos locais de avarias com coordenadas percentuais (X/Y) e detecção automática da zona (ex: porta dianteira, capô, tampa traseira); 3) Descrição individual por ponto marcado com campo de texto e resumo estruturado, além de suporte a fotos ao vivo pela câmera e galeria; 4) Avaria INTERNA: abertura direta de campo descritivo sem diagrama para registro focado no interior do veículo; 5) Persistência retrocompatível no PocketBase (migração com campos tipo_avaria e avarias_pontos_json); 6) Linha do tempo e histórico exibindo o diagrama com pins numerados, selos visuais e relatos detalhados; 7) Sincronização rigorosa de versão v0.0.170 em todo o ecossistema PWA mobile.',
    date: '2026-03-09',
    category: 'Controle de Frota & Mobile',
  },
  {
    id: 'v0-0-169',
    version: 'v0.0.169',
    title:
      'Controle de Frota: Classificação de Avarias (Interna vs Externa) com Diagrama Interativo do Veículo Visto de Cima',
    conclusion:
      'Entrega oficial da v0.0.169: 1) Classificação da avaria em Interna ou Externa nas etapas de assumir veículo (Início de Trajeto) e conferência final (Fim de Trajeto); 2) Avaria EXTERNA: apresentação de diagrama SVG top-down exclusivo desenhado sob medida representando o veículo visto de cima (carroceria, vidros, capô, portas, teto, para-choques, caçamba/baú e rodas), totalmente interativo e mobile-first, permitindo ao técnico tocar/clicar em qualquer ponto da lataria ou vidros para apontar múltiplos locais de avarias com coordenadas percentuais (X/Y) e detecção automática da zona (ex: porta dianteira, capô, tampa traseira); 3) Descrição individual por ponto marcado com campo de texto e resumo estruturado, além de suporte a fotos ao vivo pela câmera e galeria; 4) Avaria INTERNA: abertura direta de campo descritivo sem diagrama para registro focado no interior do veículo; 5) Persistência retrocompatível no PocketBase (migração com campos tipo_avaria e avarias_pontos_json); 6) Linha do tempo e histórico exibindo o diagrama com pins numerados, selos visuais e relatos detalhados; 7) Sincronização rigorosa de versão v0.0.169 em todo o ecossistema PWA mobile.',
    date: '2026-03-09',
    category: 'Controle de Frota & Mobile',
  },
  {
    id: 'v0-0-168',
    version: 'v0.0.168',
    title:
      'Controle de Frota: Média km/l, Seleção de Endereços Cadastrados e Apropriação de Custo de Deslocamento em OSs',
    conclusion:
      'Incrementado o módulo de Controle de Frota (Diário de Bordo): cálculo e exibição automática da média de consumo km/l por veículo no painel de frota a partir do histórico de abastecimentos consecutivos; seleção inteligente de endereços cadastrados no registro de chegada (sede, clientes, obras, fornecedores e residências de colaboradores) com opção para digitação livre; indicação opcional de visita vinculada a Ordem de Serviço com busca rápida; apropriação e rateio automático do custo de deslocamento do segmento no projeto da respectiva OS ou como custo operacional da frota; exibição das informações declaradas e custos na linha do tempo.',
    date: '2026-03-09',
    category: 'Frota & Projetos',
  },
  {
    id: 'v0-0-167',
    version: 'v0.0.167',
    title: 'Sessão Ativa de Trajeto no Diário de Bordo da Frota e Liberação só no Fim',
    conclusion:
      'Entrega oficial da v0.0.167: 1) Sessão de trajeto ativa atrelada ao usuário logado: ao iniciar o trajeto indicando o veículo, km inicial e checagem de avarias, o veículo fica sob responsabilidade exclusiva daquele usuário até a finalização formal; 2) Sem re-pergunta nas etapas intermediárias: Registrar Chegada (km no destino), Abastecimento e Finalizar Trajeto utilizam automaticamente o veículo vinculado à sessão aberta sem exigir nova seleção; 3) Bloqueio e proteções de concorrência: alerta amigável se o usuário tentar iniciar outro trajeto enquanto já tem um aberto; outros usuários são informados com clareza quem está com o veículo e desde quando, impedindo início concorrente; 4) Card visual em destaque no Diário de Bordo informando veículo em uso, km de partida, km atual, horário de início e atalhos rápidos de chegada, abastecimento e finalização com liberação; 5) Sincronização rigorosa de versão v0.0.167 em todo o ecossistema PWA mobile.',
    date: '2026-03-09',
    category: 'Controle de Frota & Mobile',
  },
  {
    id: 'v0-0-165',
    version: 'v0.0.165',
    title: 'Cruzamento de Geolocalização no Diário de Bordo da Frota e Sincronização v0.0.165',
    conclusion:
      'Entrega oficial da v0.0.165: 1) Cruzamento de geolocalização no Diário de Bordo da Frota (VehicleUsageLogDialog e VehicleTimelineView) com detecção em tempo real e exibição do local conhecido mais próximo (sede da empresa, clientes, obras/unidades, fornecedores e residências de funcionários) num raio de 500m; 2) Registro gracioso sem bloqueio caso o dispositivo esteja sem sinal GPS ou permissão (flag sem_geolocalizacao preservada); 3) Correção definitiva dos erros de compilação e exportação de captureCurrentCoordinates/GeoLocationResult e imports de hooks React (useEffect); 4) Sincronização rigorosa da versão v0.0.165 em todos os pontos do PWA (package.json, index.html, public/version.json, public/sw.js, public/sw-0.0.165.js, pwa-register.ts e deliveryConclusions).',
    date: '2026-03-09',
    category: 'Controle de Frota & PWA',
  },
  {
    id: 'v0-0-163',
    version: 'v0.0.163',
    title:
      'Cruzamento do Ponto com Unidades de Clientes, Ocultação de Dropdown de Endereço Único na OS e Sincronização v0.0.163',
    conclusion:
      'Fechamento e consolidação oficial da feature de múltiplos endereços e unidades por cliente: 1) Cruzamento da apuração do ponto (espelho do gestor) com a collection client_addresses geocodificada — batidas em obras e filiais agora são reconhecidas dentro de 500 m exibindo claramente o nome do cliente e da unidade (ex.: "Cliente Acme — Obra Jd. Paulista • 120 m"), com ícone de localização e tooltip com endereço completo, reduzindo as batidas marcadas como "Local desconhecido"; 2) Dropdown "Unidade / Local de Execução da Atividade" na Ordem de Serviço condicionado a exibir apenas quando o cliente possui mais de 1 unidade (quando há apenas 1 endereço, o campo continua preenchido e gravado automaticamente com a sede principal, mas o bloco visual é ocultado de forma limpa); 3) Sincronização completa e consistente de versão para v0.0.163 em todo o ecossistema PWA e mobile (package.json, public/version.json, public/sw.js, public/sw-0.0.163.js, index.html com auto-cura e cache-busting, pwa-register.ts e histórico de versões).',
    date: '2026-03-09',
    category: 'Ponto & Ordens de Serviço',
  },
  {
    id: 'v0-0-162',
    version: 'v0.0.162',
    title:
      'Múltiplos Endereços e Obras por Cliente, Unidade de Execução na OS e Fatura com Endereço Principal',
    conclusion:
      'Implementação da funcionalidade de múltiplos endereços por cliente: 1) Collection client_addresses com geocodificação automática por CEP, endereço principal e unidades secundárias/obras vinculadas; 2) Formulário de clientes com switch para informar mais unidades; 3) Campo endereco_execucao na Ordem de Serviço com indicação da unidade de atendimento e documento timbrado exibindo o local exato da execução; 4) Faturas e propostas comerciais preservando rigorosamente o endereço fiscal principal.',
    date: '2026-03-09',
    category: 'Cadastros & Ordens de Serviço',
  },
  {
    id: 'v0-0-161',
    version: 'v0.0.161',
    title:
      'Correção de Sobreposição da Câmera ao Vivo no Abastecimento da Frota e Sincronização v0.0.161',
    conclusion:
      'Correção definitiva da abertura da câmera ao vivo no formulário de Abastecimento do Diário de Bordo da Frota: 1) O modal LiveCameraCaptureModal e SignatureCanvasModal agora são renderizados via createPortal no document.body com z-index z-[100] (9999), garantindo que a tela da câmera fique sempre sobreposta e em primeiro plano, à frente do diálogo de abastecimento no celular PWA; 2) A captura em tempo real e fallback nativo geram miniatura imediata no formulário de abastecimento com opção de visualizar e trocar ANTES de salvar; 3) Sincronização rigorosa da versão v0.0.161 em todos os pontos do ecossistema PWA mobile (package.json, public/version.json, public/sw.js, public/sw-0.0.161.js, index.html, pwa-register.ts e deliveryConclusions) com auto-cura e expurgo de caches legados.',
    date: '2026-03-09',
    category: 'Controle de Frota & PWA',
  },
  {
    id: 'v0-0-160',
    version: 'v0.0.160',
    title:
      'Recomposição do Preview e Sincronização Integral v0.0.160 (CEP Inteligente com Coordenadas)',
    conclusion:
      'Recomposição completa e forçada do build de preview com sincronização da versão v0.0.160 em todos os pontos do ecossistema: package.json, public/version.json, public/sw.js, public/sw-0.0.160.js, index.html com auto-recuperação de cache e pwa-register.ts. Garante a entrega do CEP inteligente integrado (com busca automática em BrasilAPI/ViaCEP e coordenadas geográficas via OpenStreetMap/Nominatim) para uso no celular (PWA) e expurgo automático de caches legados.',
    date: '2026-03-09',
    category: 'Infraestrutura & PWA',
  },
  {
    id: 'v0-0-158',
    version: 'v0.0.158',
    title: 'Busca Automática de Endereço por CEP e Geocodificação de Coordenadas em Todo o Sistema',
    conclusion:
      'Ativação consistente e centralizada da busca automática de endereço por CEP com obtenção simultânea de coordenadas geográficas (latitude/longitude) em todos os cadastros com endereço do sistema: 1) Criação do componente e utilitário reutilizável CepSmartInput e cepService integrado com BrasilAPI e fallback ViaCEP, seguido de geocodificação via OpenStreetMap/Nominatim; 2) Preenchimento de rua, bairro, cidade, UF, código IBGE e coordenadas sem sobrescrever dados preenchidos manualmente pelo usuário e com feedback de status visual em tempo real; 3) Aplicação em Clientes (CustomerForm), Fornecedores (SuppliersList), Residência de Funcionários (EmployeesModule) e Sede da Empresa (SettingsPage); 4) Conexão da busca por CNPJ de clientes com geocodificação automática das coordenadas; 5) Sincronização rigorosa da versão v0.0.158 em todos os pontos PWA e artefatos de cache.',
    date: '2026-03-09',
    category: 'Cadastros & Geolocalização',
  },
  {
    id: 'v0-0-156',
    version: 'v0.0.156',
    title:
      'Apuração do Ponto com Cruzamento de Geolocalização e Recomposição Oficial do Preview v0.0.156',
    conclusion:
      'Implementado o cruzamento automático entre as coordenadas de GPS registradas nas batidas de ponto e os endereços conhecidos do sistema (clientes, fornecedores, residências cadastradas de colaboradores e sede da empresa). Exibição em tempo real de chips discretos por marcação, identificação de batidas não reconhecidas e card de resumo quantitativo. Recomposição integral dos artefatos de produção em dist/ (version.json, sw.js, sw-0.0.156.js e index.html com ?v=0.0.156 e auto-recuperação de cache) para entrega definitiva da v0.0.156 no servidor de preview e celulares.',
    date: '2026-03-09',
    category: 'Recursos Humanos & PWA',
  },
  {
    id: 'v0-0-153',
    version: 'v0.0.153',
    title:
      'Controle de Frota Mobile: Diário de Bordo por Funcionário, Avarias com Fotos e Abastecimento com Recibo',
    conclusion:
      'Entrega oficial da versão v0.0.153 com o fluxo completo de Diário de Bordo e Controle de Uso da Frota RD para celular (PWA): 1) Migração PocketBase das coleções vehicle_usage_logs (trajetos, tipo de registro Início/Destino/Fim, km, destino, relato de avarias e fotos de avarias) e vehicle_refuelings (abastecimentos com km, combustível, valor, litros, posto e foto do recibo/cupom); 2) Fluxo mobile do condutor: botões de ação rápida para "Iniciar Trajeto" com km inicial e relato de avarias ao assumir o veículo; "Registrar Chegada/Destino" com atualização de km em paradas; "Finalizar Trajeto" com pergunta "Alguma nova avaria?" (se não, pede apenas km final; se sim, abre descrição e fotos com câmera ao vivo ou galeria); e "Abastecer" com km, litros, valor R$ e foto obrigatória do recibo; 3) Validações rigorosas de odômetro (km >= km anterior registrado do veículo) com mensagens claras de erro; 4) Linha do tempo cronológica com visualizador de imagens e permissões granulares de exclusão restritas à gestão.',
    date: '2026-10-23',
    category: 'Controle de Frota & Mobile',
  },
  {
    id: 'v0-0-151',
    version: 'v0.0.151',
    title:
      'Geração de Fatura pela OS, Galeria com até 5 Fotos, Permissões de Faturamento e Indicadores de Prazo no Dashboard',
    conclusion:
      'Entrega oficial da versão v0.0.151 com quatro melhorias essenciais da Ordem de Serviço e Gestão: 1) Faturamento na OS — Opção imediata de gerar fatura em status Rascunho vinculada à OS (link_os) ao concluir o atendimento ou a qualquer momento pela listagem de OSs concluídas, com numeração sequencial NFS, cópia de itens e registro auditável em histórico; 2) Galeria Fotográfica de até 5 fotos — Novo campo fotos_galeria_json com limite de 5 fotos com GPS, hora de captura, suporte a câmera traseira ao vivo e upload da galeria com exclusão individual, e exibição em grid responsivo de 2 colunas com break-inside-avoid no documento timbrado/PDF (com retrocompatibilidade total com OSs antigas); 3) Proteção de Permissões de Faturamento — Geração de fatura da OS restrita a Administradores, Gestores, Supervisores, Coordenadores ou usuários com permissão de inclusão no Financeiro (canGenerateInvoiceFromOS), ocultando os diálogos de faturamento do técnico operacional de campo; 4) Indicadores de SLA no Dashboard — Percentual de OSs concluídas no prazo vs com atraso com comparação de data real vs data prevista (e horário real vs previsto no mesmo dia) e barra de progresso visual.',
    date: '2026-10-23',
    category: 'Ordens de Serviço & Financeiro',
  },
  {
    id: 'v0-0-150',
    version: 'v0.0.150',
    title: 'Fidelidade do Horário de Término Real da OS na Listagem, Prévia e Impressão',
    conclusion:
      'Correção definitiva do apontamento de término da Ordem de Serviço pelo técnico: 1) Em ServiceOrdersList, o objeto da OS repassado para a prévia/impressão do documento inclui integralmente data_inicio_real, hora_inicio_real, data_fim_real, hora_fim_real, hora_inicio e hora_fim; 2) No ServiceOrderForm, eliminação do uso de toISOString (que após as 21h em fuso UTC-3 gravava o dia seguinte) e adoção de data local YYYY-MM-DD; 3) O modal de conclusão da OS e o bloco de execução respeitam estritamente a hora e data digitadas pelo técnico, nunca as sobrescrevendo com a hora do clique; 4) O documento oficial timbrado em ServiceOrderDocumentLayout prioriza hora_fim_real e hora_fim, e data_fim_real sobre data_conclusao sem distorções de timezone; 5) Sincronização rigorosa da versão v0.0.150 em todos os pontos do PWA e mobile.',
    date: '2026-10-23',
    category: 'Ordens de Serviço & PWA',
  },
  {
    id: 'v0-0-149',
    version: 'v0.0.149',
    title: 'Recomposição do Build e Sincronização Integral da Versão no Preview',
    conclusion:
      'Recomposição completa do build de produção e sincronização de todos os pontos de versão da aplicação (package.json, version.json, sw.js, sw-0.0.149.js, index.html, pwa-register e deliveryConclusions). Garante a entrega efetiva do bundle mais recente no servidor de preview (--preview.goskip.app) para acesso móvel via PWA com auto-recuperação de cache.',
    date: '2026-10-23',
    category: 'Infraestrutura & PWA',
  },
  {
    id: 'v0-0-148',
    version: 'v0.0.148',
    title: 'Upload de Arquivos na OS (Foto e Assinaturas) e Fim do Limite de 5000 Caracteres',
    conclusion:
      'Correção definitiva do erro "Erro ao salvar" com mensagens "assinatura_cliente / assinatura_tecnico / foto_url: Must be no more than 5000 character(s)" ao salvar ou concluir a Ordem de Serviço pelo celular. A foto com GPS (comprimida em JPEG a 1280px) e as assinaturas em canvas do técnico e cliente (convertidas em PNG) agora são enviadas como arquivos reais (File / FormData) para os novos campos da collection service_orders (foto_arquivo, assinatura_tecnico_arquivo e assinatura_cliente_arquivo). Os campos de texto legados não recebem mais base64. O layout de impressão do documento da OS e a prévia utilizam resolveServiceOrderFileUrl, mantendo compatibilidade total com ordens de serviço antigas e novas.',
    date: '2025-05-19',
    category: 'Ordens de Serviço & PWA',
  },
  {
    id: 'v0-0-147',
    version: 'v0.0.147',
    title: 'Conclusão de OS e Sanitização PocketBase',
    conclusion:
      'Correção definitiva do erro "Failed to create record" ao clicar em Concluir Atividade na OS. Sanitização de campos relacionais (null em vez de "" ou "none") e campos de data com UTC ("YYYY-MM-DD 00:00:00.000Z") em service_orders, project_cost_entries, invoices e RH. Desacoplamento da conclusão da OS: a atualização do status para Concluída ocorre primeiro, enquanto baixas de estoque e custos de mão de obra rodam em blocos try/catch informativos com idempotência, sem travar o encerramento da atividade.',
    date: '2025-05-18',
    category: 'Ordens de Serviço & PocketBase',
  },
  {
    id: 'v0-0-145',
    version: 'v0.0.145',
    date: '22/10/2026',
    title:
      'Fechamento Oficial v0.0.145: Evidências na Prévia/Impressão da OS e Horário de Término Real Editável',
    conclusion:
      'Fechamento e consolidação oficial da v0.0.145: 1) Resolução do Bug 1 — Fotos registradas em tempo real com GPS e assinaturas na tela (técnico e cliente/aceite) agora são repassadas fielmente do estado do formulário para o ServiceOrderPreviewDialog no ServiceOrderForm e contam com estilização de impressão robusta (@media print, inline printColorAdjust, breakInside avoid e max-h-[85px]) em ServiceOrderDocumentLayout; 2) Resolução do Bug 2 — Data e Horário de Término Real tornados editáveis e conferíveis diretamente pelo técnico tanto no bloco de execução quanto no diálogo de conclusão da atividade, garantindo a prevalência do horário indicado sobre o momento do fechamento modal (sem sobrescrever com new Date()); 3) Atualização do layout impresso da OS para priorizar data_fim_real e hora_fim_real gravados; 4) Sincronização rigorosa da versão v0.0.145 em package.json, public/sw.js, public/sw-0.0.145.js, index.html, public/version.json e src/lib/pwa-register.ts.',
    category: 'operacional',
  },
  {
    id: 'v0-0-144',
    version: 'v0.0.144',
    date: '22/10/2026',
    title:
      'Fechamento Oficial v0.0.144: Estabilização de Tipagem da OS, Assinatura em Tela, Câmera com GPS e Sincronização Total PWA Mobile',
    conclusion:
      'Fechamento e consolidação oficial da v0.0.144: 1) Estabilização de tipagem e compilação TypeScript em LiveCameraCaptureModal (unificação de interfaces, suporte a prop title e preview nativo/stream) e SignatureCanvasModal (suporte a initialSignerName, title e pointer events no celular); 2) Preservação integral dos recursos operacionais da OS (foto de campo via câmera ao vivo com GPS e fallback para galeria de fotos, assinatura em canvas com toque para técnico e cliente/recebedor, e remoção do campo de veículo da OS); 3) Sincronização completa de versão em todos os pontos do ecossistema PWA mobile (public/sw.js, public/sw-0.0.144.js, index.html com auto-cura e cache-busting, public/version.json e src/lib/pwa-register.ts); 4) Validação integral do pipeline QA com compilação e build limpos.',
    category: 'operacional',
  },
  {
    id: 'v0-0-140',
    version: 'v0.0.140',
    date: '22/10/2026',
    title:
      'Melhorias da Ordem de Serviço (OS): Foto ao Vivo com GPS, Assinaturas Digitais e Layout PDF — Entrega Oficial v0.0.140',
    conclusion:
      'Consolidação completa das melhorias operacionais da Ordem de Serviço: 1) Captura de foto ao vivo na OS com geolocalização por GPS via LiveCameraCaptureModal; 2) Assinatura digital em canvas tanto para o técnico responsável quanto para o cliente/recebedor via SignatureCanvasModal; 3) Documento e impressão PDF da OS timbrada sem observações gerais e com áreas de assinatura em branco para validação presencial; 4) Correção de imports de ícones e dependências de UI; 5) Sincronização rigorosa da versão v0.0.140 em todos os pontos do PWA, service worker, registro e auto-cura mobile.',
    category: 'operacional',
  },
  {
    id: 'v0-0-139',
    version: 'v0.0.139',
    date: '21/10/2026',
    title:
      'Técnico Contratado na OS, Preservação de Férias e Repropagação Cadastral — Entrega Oficial v0.0.139',
    conclusion:
      'Fechamento e estabilização integral do fluxo de técnicos contratados e esteira de férias: 1) Dropdown de Responsável/Técnico no ServiceOrderForm híbrido e inclusivo com usuários e employees cadastrados, selo "[Contratado / Empreitada]" e compatibilidade mesmo sem vínculo user_roles; 2) Detecção robusta do colaborador por user.id, employee.id ou e-mail, habilitando e obrigando o campo "Custo do Atendimento (R$)" com fetch sem cache (requestKey: null); 3) Apontamento de custo de mão de obra de OS concluída no Projeto/Obra com busca abrangente por user ou id do funcionário em projectCostService.ts; 4) Rotina de repropagação no cadastro de funcionários ao alternar regime (mudança para Contratado zera escala/regime livre, inativa histórico de férias sem deletar e congela banco de horas; mudança para CLT restaura escala 44h e reabilita férias); 5) Ocultação do botão Programar Férias para contratados e badge destacando histórico CLT preservado na aba de férias; 6) Sincronização estrita da versão v0.0.139 em todos os pontos do PWA.',
    category: 'rh',
  },
  {
    id: 'v0-0-138',
    version: 'v0.0.138',
    date: '21/10/2026',
    title:
      'Fechamento da Regra "Contratado (Empreitada / Terceirizado)" — Entrega Oficial v0.0.138',
    conclusion:
      'Fechamento e consolidação oficial da regra Contratado (Empreitada / Terceirizado): 1) Cadastro de funcionários com opção Contratado, regime livre forçado e selo "sem vínculo CLT"; 2) Ponto & Jornada com espelho sem previsão/extras/faltas e bloqueio de apuração de banco; 3) Férias com selo "Não aplicável a Contratado" e exclusão de alertas CLT; 4) Ordem de Serviço com campo obrigatório "Custo do Atendimento (R$)", persistido em custo_atendimento e apontado no Projeto/Obra como "Mão de Obra Terceirizada" sem duplicidade; 5) Correção de tipagem e import de EmployeeModel no ServiceOrderForm; 6) Sincronização integral de versão v0.0.138 em todos os pontos do PWA e mobile.',
    category: 'rh',
  },
  {
    id: 'v0-0-134',
    version: 'v0.0.134',
    date: '11/10/2026',
    title: 'Automações do Controle de Custos por Projeto & Obra — Entrega Oficial v0.0.134',
    conclusion:
      'Refinamento e automação integral do Controle de Custos por Projeto & Obra: 1) Geração automática de projetos ao aprovar Propostas (status "Aceita"), com vínculo, selo "Proposta", valor contratado e prazos previstos; 2) Cálculo de Custo Estimado detalhado: itens do orçamento de origem (custo unitário de referência / último preço pago) + equipe padrão (técnico R$ 4.000 + auxiliar R$ 2.200 = R$ 206,67/dia) multiplicado pelo prazo da proposta; 3) Apontamento automático e idempotente de custo real de mão de obra ao concluir Ordem de Serviço (OS) com datas reais (dias corridos × R$ 206,67); 4) Painel analítico aprimorado com cards detalhados de custo estimado (materiais + mão de obra prevista) e selo de origem; 5) Sincronização rigorosa do bundle v0.0.134 nos arquivos PWA e auto-cura no celular.',
    category: 'financeiro',
  },
  {
    id: 'v0-0-133',
    version: 'v0.0.133',
    date: '11/10/2026',
    title:
      'Controle de Custos por Projeto & Obra dentro do Módulo Financeiro — Entrega Oficial v0.0.133',
    conclusion:
      'Recomposição e publicação oficial do bundle v0.0.133 para o celular e PWA com o módulo completo "Controle de Custos por Projeto & Obra" dentro do Financeiro (/financeiro/projetos): 1) Cadastro de Projetos/Obras com escopo, cliente, status (planejamento, em andamento, concluído com atendimento em garantia ativo), prazos, orçamentos previstos (expectativa de custo) e receita/valor contratado com vínculos opcionais a propostas e ordens de serviço; 2) Apontamento de despesas por três vias: (a) Materiais de Notas Fiscais com alocação total ou PARCIAL de itens existentes, rastreabilidade de saldos e múltiplos projetos para o mesmo item sem baixa automática de estoque; (b) Mão de obra por horas ou diárias por colaborador (baseado no salário ou taxa manual); (c) Outros custos diretos livres (fretes, extras, locações, serviços terceiros); 3) Painel analítico da obra com comparação orçado vs apontado, consumo percentual, alerta visual de 80% e 100%, margem de lucro e detalhamento por categoria; 4) Integração com rotas do App.tsx, menu lateral e painel financeiro; 5) Migração PocketBase das coleções projects e project_cost_entries aplicada; 6) Sincronização rigorosa da versão v0.0.133 nos 6 pontos de build, sw-0.0.133.js e auto-cura no celular.',
    category: 'financeiro',
  },
  {
    id: 'v0-0-132',
    version: 'v0.0.132',
    title: 'Controle de Custos por Projeto & Obra (Pré-lançamento)',
    conclusion:
      'Implementação inicial da estrutura de banco e telas do submódulo de Controle de Custos por Projeto & Obra.',
    date: '2026-10-20',
    category: 'Financeiro & Obras',
  },
  {
    id: 'v0-0-131',
    version: 'v0.0.131',
    title:
      'Módulo Multas e Pontuação CNH dos Colaboradores (CTB e Frota) — Entrega Oficial v0.0.131',
    conclusion:
      'Publicação oficial da versão 0.0.131 com o módulo completo "Multas e Pontuação CNH" e sincronização total dos endpoints de PWA/Preview: 1) Lembrete mensal no dia 1º para conferência de pontuação no Detran (com cron Add job ativo e nota informativa sobre autenticação gov.br); 2) Extrato dinâmico de pontuação com janela móvel de 12 meses (Art. 261 do CTB) e tetos graduados (40, 30 e 20 pontos por gravíssimas); 3) Cadastro e gestão de autuações completas com vinculação a funcionários e veículos da frota; 4) Diálogo de Ciência do Colaborador com opção formal de indicação de condutor real ou termo de assunção de multa em dobro PJ (Art. 257 § 8º CTB - NIC) com desconto em folha; 5) Baixa de pagamento e quitação integrada ao Financeiro em Despesas (Categoria Transporte); e 6) Recomposição completa do bundle de produção com sw-0.0.131.js, version.json e auto-cura no celular.',
    date: '2026-10-19',
    category: 'Recursos Humanos & Frotas',
  },
  {
    id: 'v0-0-130',
    version: 'v0.0.130',
    title: 'Módulo Multas e Pontuação CNH dos Colaboradores (CTB e Frota)',
    conclusion:
      'Implantado o submódulo completo "Multas e Pontuação CNH" integrado à Gestão de Funcionários e Frotas: 1) Lembrete mensal no dia 1º para conferência de pontuação no Detran, com nota explicativa sobre autenticação gov.br e ausência de API pública; 2) Extrato de pontuação do condutor com janela móvel de 12 meses (Art. 261 do CTB), regras de limite por gravidade (40 pts sem gravíssima, 30 pts com 1 gravíssima e 20 pts com 2 ou mais), alerta visual a 70% e barra de progresso; 3) Cadastro e histórico completo de autuações (número do auto, veículo/placa, órgão DER/CET/PRF, código CTB, gravidade, prazos e anexo da notificação); 4) Diálogo de Ciência do Colaborador com escolha entre indicar condutor real ou assumir multa em dobro para veículos PJ (Art. 257 § 8º do CTB - NIC); 5) Baixa de pagamento com comprovante e integração opcional com Despesas do Módulo Financeiro; e 6) Correção rigorosa de React hooks (rules-of-hooks) e sincronização total da versão v0.0.130.',
    date: '2026-10-19',
    category: 'Recursos Humanos & Frotas',
  },
  {
    id: 'v0-0-128',
    version: 'v0.0.128',
    title: 'Publicação do Bundle v0.0.128 no Preview e PWA (Módulo DP/RH e Auto-cura de Versão)',
    conclusion:
      'Reconstrução completa do pacote de produção com sincronização estrita de versão v0.0.128 no version.json, sw.js, sw-0.0.128.js, index.html e Sobre o Sistema. Garante a entrega do módulo completo de Departamento Pessoal & RH (rota /dp-rh com DpRhPage, abas operacionais e estratégicas, catálogo de benefícios, CLT e contratos), correções do Assistente IA e ativação imediata no PWA mobile por meio da auto-cura remota de cache.',
    date: '2026-10-18',
    category: 'Infraestrutura & PWA',
  },
  {
    id: 'v0-0-127',
    version: 'v0.0.127',
    title: 'Fechamento Oficial da Entrega DP / RH — Rota Central /dp-rh e Build Sincronizado',
    conclusion:
      'Fechamento e estabilização completa do módulo Departamento Pessoal & RH: correção de import do cliente PocketBase no serviço de ações do assistente, alinhamento dos tipos de férias CLT (cálculo de limites e prazos), implementação da página central DpRhPage (com abas de DP Operacional e RH Estratégico, incluindo catálogo de benefícios do RH), registro da rota /dp-rh no App.tsx e sincronização de versão 0.0.127.',
    date: '2026-10-18',
    category: 'Departamento Pessoal & RH',
  },
  {
    id: 'v0-0-124',
    version: 'v0.0.124',
    title: 'Módulo DP / RH: Departamento Pessoal, Recursos Humanos e Área do Colaborador',
    conclusion:
      'Implantado o módulo completo "DP / RH" no sistema com navegação no menu lateral desktop e drawer mobile, preservando estritamente intacto o módulo Ponto & Jornada. A área DP reúne: 1) Controle de Jornada integrado (resumo e atalhos sem duplicação); 2) Controle de Documentos do colaborador com upload, tipos (RG, CPF, CNH, ASO, CTPS, etc.), datas de emissão/validade e alertas visuais de vencimento; 3) Cursos e Treinamentos com carga horária, data de conclusão e validade de certificados; 4) EPIs, Uniformes e Ferramentas com CA obrigatório, validade de reposição e registro de ciência de recebimento/desconto; 5) Controle de Benefícios por colaborador consumindo o catálogo do RH; 6) Contratos de Trabalho com reserva "Em definição"; 7) Atestados Médicos com upload de arquivo, dias de afastamento, CID e CRM; 8) Férias com programação CLT, períodos aquisitivo/concessivo, saldos e histórico; 9) Ciclo de Admissão e Demissão (data, motivo, tipos de rescisão); 10) Registro de Acidente de Trabalho / CAT (gravidade, afastamento, anexo da CAT e medidas preventivas); 11) Ficha Cadastral Completa com foto, documentos, contatos de emergência e DADOS SENSÍVEIS (bancários e documentos protegidos com a nova permissão granular "Gerenciar DP/RH" para Administrador/Gestor/DP). A área RH contempla: Perfis de Cargos e Faixas Salariais (CBO, requisitos e piso/teto), Banco de Talentos para futuras vagas (pronto para link com o site externo), Tabela Central de Benefícios e Avaliação de Desempenho com ciclos, critérios e notas. Para o funcionário comum, foi implementada a Visão do Colaborador em modo resumo com acesso ao próprio histórico de escala, atestados, férias, sanções disciplinares, EPIs e ferramentas entregues.',
    date: '2026-10-15',
    category: 'Departamento Pessoal & RH',
  },
  {
    id: 'v0-0-117',
    version: 'v0.0.117',
    title:
      'Módulo Ponto & Jornada (Portaria MTE 671/2021) com Selfie, GPS e Espelho com Assinatura',
    conclusion:
      'Implantado o módulo completo de Ponto & Jornada com total conformidade à Portaria MTE 671/2021 e otimizado para celulares (PWA). A tela de marcação pelo funcionário traz botões grandes para Entrada, Saída de Intervalo, Retorno e Saída Final (com sugestão inteligente do próximo registro), captura obrigatória de selfie via câmera frontal/traseira, registro de geolocalização por GPS e gravação de data/hora oficial do servidor com hash encadeado antifraude e log de auditoria. Respeitando a imutabilidade exigida pela norma trabalhista, marcações são invioláveis (sem edição direta ou exclusão), com correções efetuadas exclusivamente por ajustes com justificativa auditável e fluxo de aprovação por gestores. O painel do gestor inclui Espelho de Ponto com cálculo diário de horas normais, extras e faltas, sinalização de turnos incompletos, aprovação de solicitações de ajuste e geração do relatório mensal em PDF com layout timbrado RD e campo de assinatura/ciência do colaborador. Versão v0.0.117 sincronizada em todos os pontos do sistema.',
    date: '2026-10-11',
    category: 'RH & Ponto Eletrônico',
  },
  {
    id: 'v0-0-116',
    version: 'v0.0.116',
    title: 'Resolução Estrita de Catálogo, PDF Fidedigno e Envio WhatsApp no Assistente IA',
    conclusion:
      'Correção definitiva da geração de propostas via Assistente IA (como testado no Condomínio Brás F2). Os itens e serviços solicitados em linguagem natural agora são rigorosamente resolvidos contra o catálogo real da RD (com nomes oficiais completos e preços de tabela reais, eliminando fragmentações como "câm" ou "Font" e preços zerados). Cláusulas instrutivas como "com o motivo...", "com PDF" ou números de telefone foram expurgadas do escopo de itens para evitar fantasmas. Quantitativos foram normalizados (ex: DVR quantidade 1 e não 12V). Condições de pagamento informadas ("em duas vezes") agora são gravadas e impressas de forma legível ("Parcelas _____ - 2x"). O pedido de envio por WhatsApp foi integrado na ação com botão direto de compartilhamento, link público e prévia do PDF timbrado. Migrations do agente Skip Cloud com slug obrigatório foram aplicadas e versão v0.0.116 sincronizada.',
    date: '2026-10-10',
    category: 'IA & Automação ERP',
  },
  {
    id: 'v0-0-114',
    version: 'v0.0.114',
    title: 'Correção da Criação de Proposta no Assistente IA (Validade e Status de Produtos)',
    conclusion:
      'Solucionada a falha que impedia o Assistente IA de gerar propostas comerciais (como no comando "criar uma proposta para o cliente Condomínio Brás F2"). Em assistantActionsService.ts, corrigido o envio do campo "validade" nos registros de quotes e proposals, que recebia um número inteiro (15) em vez de data no formato ISO YYYY-MM-DD exigida pelo esquema do banco (DateField), o que causava erro HTTP 400. Corrigido o filtro de catálogo em products de "ativo = true" (campo inexistente) para "status = \'Ativo\'". Mensagens de erro no chat do assistente foram detalhadas com o retorno real da API para qualquer falha residual. A definição do agente erp-assistant foi reforçada via migration com os tipos estritos de dados e regras de gravação. Sincronização de versão v0.0.114 efetuada em todos os pontos do build e PWA.',
    date: '2026-10-10',
    category: 'IA & Automação ERP',
  },
  {
    id: 'v0-0-113',
    version: 'v0.0.113',
    title: 'Correção da Busca de Clientes no Assistente IA e Busca Tolerante',
    conclusion:
      'Correção da busca de clientes no Assistente IA — tolerância a acentos/maiúsculas, busca por palavras-chave, proibição de negar existência de cliente sem listar ativos, dicionário de campos e busca tolerante de itens do catálogo.',
    date: '2026-10-10',
    category: 'IA & Automação ERP',
  },
  {
    id: 'v0-0-112',
    version: 'v0.0.112',
    title: 'Assistente IA: Busca Tolerante de Clientes e Produtos e Dicionário de Campos',
    conclusion:
      'Corrigida a definição do agente nativo Skip Cloud ("erp-assistant") via migration com prompt estruturado e dicionário oficial de campos das coleções (customers: nome_razao, nome_fantasia, documento, cidade, status; products: codigo, nome, tipo, preco_venda; quotes, proposals, invoices, stock_locations, users: name). A busca de clientes agora opera de forma tolerante a maiúsculas/minúsculas, acentos e siglas, com instrução expressa no prompt para testar variações e listar clientes ativos antes de declarar inexistência. Na camada de aplicação (assistantActionsService.ts), a rotina de busca de clientes e itens do catálogo foi enriquecida com normalização Unicode NFD e fallback tolerante em memória. A busca pelo cliente "Condomínio Brás F2" (CONDOMINIO BRAS F2) foi validada com sucesso direto no banco. Versão 0.0.112 sincronizada em todos os arquivos de build e PWA.',
    date: '2026-10-09',
    category: 'IA & Automação ERP',
  },
  {
    id: 'v0-0-111',
    version: 'v0.0.111',
    title: 'Assistente IA: Remoção de Atalhos Fixos de Exemplo e Interface de Chat Limpa',
    conclusion:
      'Atendendo ao feedback do usuário, foram removidas todas as abas e atalhos rápidos fixos que continham o exemplo da entrega anterior (referências específicas a FM Logística, Área Mars, 16 câmeras, DVR, fontes e cabeamento). A tela do Assistente IA (src/pages/assistant/AssistantPage.tsx) foi completamente liberada como um chat limpo e dinâmico, permitindo a criação de propostas e comandos operacionais livres para qualquer cliente do cadastro com itens reais do catálogo. A definição do agente erp-assistant no backend foi atualizada com prompt e FAQs 100% genéricos, e a versão 0.0.111 foi sincronizada em todos os pontos do build e PWA.',
    date: '2025-05-25',
    category: 'IA & Automação ERP',
  },
  {
    id: 'v0-0-110',
    version: 'v0.0.110',
    title: 'Assistente de IA Nativo do Sistema (Skip Cloud Agent) e Ciclo Operacional Completo',
    conclusion:
      'Implantado o Assistente Inteligente de IA integrado nativamente ao Skip Cloud ($ai.agents.define com tier fast, tools nas coleções e memória própria com FAQ/regras de negócio do ERP). O assistente executa o ciclo operacional solicitado em linguagem natural: (1) criação de propostas com busca de clientes e itens do catálogo real, estruturação de ambientes, quantitativos e nascimento como Rascunho; (2) envio transacional por e-mail com o link público de aprovação interativa (/proposta/:token) e atualização de status; (3) avanço de status de propostas com respeito estrito à indicação de técnico responsável ao passar para "Em Andamento" (gerando Ordem de Serviço e Solicitação de Materiais sem pular conferências); e (4) emissão fiscal da NFS-e/NF-e via integração Focus NFe para a fatura gerada no aceite com auditoria e confirmação prévia com o usuário.',
    date: '2025-05-25',
    category: 'IA & Automação ERP',
  },
  {
    id: 'v0-0-108',
    version: 'v0.0.108',
    title: 'Reconstrução do Gerador de PDF da Proposta Comercial e Identidade Visual RD',
    conclusion:
      'Reconstrução completa do gerador de PDF oficial da proposta comercial (proposalPdfExport): eliminada a limitação de 14 itens e o corte de textos com paginação contínua em formato A4, permitindo qualquer quantidade de itens com cabeçalho de continuação nas páginas seguintes e fechamento consolidado na última página (totais, condições de pagamento, prazos de execução, link público de aprovação digital e assinaturas formais). Aplicada a identidade visual oficial da proposta pública com as cores corporativas (azul marinho #0f172a / #1e3a8a e friso âmbar/dourado #f59e0b). Cabeçalho com logo pequena no canto esquerdo e título "PROPOSTA COMERCIAL" em destaque; dados fiscais da empresa (razão social, CNPJ, endereço e CREA do responsável técnico) posicionados com rigor exclusivamente no rodapé de todas as páginas. Mantida a compatibilidade total de chamada com download direto e compartilhamento via WhatsApp.',
    date: '2025-05-24',
    category: 'Comercial & PDF',
  },
  {
    id: 'v0-0-107',
    version: 'v0.0.107',
    title: 'Ajuste de Status da Fatura Gerada no Aceite da Proposta',
    conclusion:
      'Ajustado o status inicial da fatura automática gerada a partir do aceite da proposta comercial no Financeiro para "Emitida", mantendo conformidade contábil e operacional com os títulos a receber.',
    date: '2025-05-24',
    category: 'Financeiro & Propostas',
  },
  {
    id: 'v0-0-105',
    version: 'v0.0.105',
    title: 'Envio de Proposta pelo WhatsApp e Aprovação Pública Sem Login',
    conclusion:
      'Disponibilizada a página pública de visualização e aprovação de propostas (/proposta/:token e /p/:token) fora da barreira de login, permitindo ao cliente visualizar a proposta comercial oficial no padrão RD Engenharia & Segurança e responder instantaneamente com os botões "Aceitar Proposta" ou "Recusar" (com justificativa). Ao aprovar, o aceite é registrado com data/hora e IP no backend e a fatura de entrada/sinal no Financeiro é gerada automaticamente. O diálogo de compartilhamento via WhatsApp gera o link direto formatado com mensagem personalizada. Corrigida a fábrica/importação de conexão PocketBase (pb) e garantida a auto-cura de versão para celulares e PWA.',
    date: '2025-05-24',
    category: 'Comercial & WhatsApp',
  },
  {
    id: 'v0-0-104',
    version: 'v0.0.104',
    title: 'Correção Definitiva do Link de DANFE e Endpoint Proxy Seguro',
    conclusion:
      'Solucionado o erro DNS_PROBE_FINISHED_NXDOMAIN que ocorria ao tentar abrir o DANFE da fatura REC-002 e demais faturas emitidas via Focus NFe. O domínio inexistente ("fiscal.focus_nfe.com.br") foi substituído em definitivo pelo endpoint de proxy seguro do backend (/backend/v1/fiscal/nfe/{numero}/danfe), que consulta a Focus NFe com as credenciais salvas em fiscal_settings e entrega o PDF diretamente (ou via link oficial autorizado), sem expor tokens na URL do usuário. As faturas existentes no banco foram migradas para o novo endpoint, os botões "Ver DANFE" e "Consultar Nota" nas telas de Faturas (InvoicesList e InvoiceForm) foram atualizados, e a compatibilidade do backend com o pool isolado de execução do PocketBase (Goja) foi restabelecida com deploy e testes 100% validados.',
    date: '2025-05-24',
    category: 'Fiscal & Financeiro',
  },
  {
    id: 'v0-0-102',
    version: 'v0.0.102',
    title: 'Consulta de Notas Emitidas na Focus/SEFAZ e Acesso Mobile a Notas Recebidas',
    conclusion:
      'Solucionados os dois problemas reportados na v0.0.101: 1) O acesso à tela "Notas Recebidas (DF-e)" foi fixado com destaque no menu lateral desktop e no drawer mobile (com fechamento automático ao tocar no celular) e mapeado com permissão direta para o módulo fiscal, além de atalho no topo do módulo Fiscal e botões em evidência ("Buscar Novas Notas Agora" e interruptores das 3 regras de automação). 2) Implementada a consulta completa de notas fiscais emitidas no Financeiro: ao emitir faturas via provedor (ex: Focus NFe contra a FM Logística), a nota vai para a Focus e SEFAZ; agora tanto na listagem de faturas quanto na edição/detalhes é exibido o número do provedor, o status fiscal, o botão "Ver DANFE / Abrir Nota Oficial" (com fallback automático se a URL estiver vazia em notas antigas) e o novo botão "Consultar Situação na Focus" conectado ao endpoint de backend (/backend/v1/fiscal/nfe/{numero}/consultar) com atualização imediata no ERP e no histórico da fatura.',
    date: '2025-05-24',
    category: 'Fiscal & Financeiro',
  },
  {
    id: 'v0-0-101',
    version: 'v0.0.101',
    title: 'Rastreamento de Notas Recebidas, Manifestação e Automações Fiscais',
    conclusion:
      'Entregue a nova tela "Notas Recebidas" no módulo fiscal, rastreando automaticamente todas as notas emitidas contra o CNPJ da empresa via Focus NFe e SEFAZ. O painel permite manifestação do destinatário manual (Ciência da Operação, Confirmação da Operação, Desconhecimento da Operação e Operação Não Realizada com justificativa), download do XML completo, filtros rápidos e auditoria completa. Foram adicionadas três regras de automação independentes com botão de ligar/desligar em Configurações fiscais: (1) manifestação automática com ciência imediata; (2) entrada financeira automática gerando contas a pagar quando todos os itens da nota já estiverem cadastrados no catálogo (caso contrário, a nota fica em "Aguardando conferência manual" para total segurança); e (3) entrada automática no Estoque Central para os itens catalogados, de forma independente da regra financeira. Também foi integrada a opção "Não movimentar estoque" no cadastro de produtos: itens marcados entram normalmente no financeiro, mas nunca alteram o saldo do estoque físico nas entradas automáticas.',
    date: '2025-05-24',
    category: 'Fiscal & Automações',
  },
  {
    id: 'v0-0-100',
    version: 'v0.0.100',
    title: 'Rastreamento de Notas Recebidas e Regras de Automação',
    conclusion:
      'Entregue o novo módulo de Notas Recebidas emitidas contra o CNPJ da empresa, integrado à Focus NFe e SEFAZ. O painel inclui três regras automáticas configuráveis: 1) Manifestação automática com Ciência da Operação imediata e download do XML completo; 2) Entrada financeira automática com geração de Contas a Pagar quando todos os itens já estiverem cadastrados no catálogo (se houver item novo, a nota aguarda conferência manual com segurança); 3) Entrada automática no Estoque Central, respeitando a memória "Não movimentar estoque" para itens que não afetam estoque físico. O fluxo de importação manual de XML em Notas de Compra continua 100% ativo como retaguarda.',
    date: '2025-05-24',
    category: 'Fiscal & Automações',
  },
  {
    id: 'v0-0-99',
    version: 'v0.0.99',
    title: 'Exclusão de Item do Estoque com Justificativa Obrigatória',
    conclusion:
      'Implementado o botão "Excluir Item do Estoque" com ícone de lixeira na listagem de estoque (visível para quem tem privilégio de movimentar estoque). Ao acionar, abre modal de confirmação exibindo código, nome, saldo atual e localização de zeramento, com campo de justificativa obrigatório. Ao confirmar, gera movimentação de saída compensatória do tipo "saida" e motivo "ajuste", zerando o saldo real imediatamente e mantendo o histórico de auditoria íntegro com usuário, data e justificativa.',
    date: '2025-05-23',
    category: 'Estoque & Auditoria',
  },
  {
    id: 'v0-0-98',
    version: 'v0.0.98',
    title: 'Expurgo de Movimentos Residuais de Itens Excluídos do Catálogo',
    conclusion:
      'Aplicada migration para expurgar movimentos residuais e registros órfãos de produtos excluídos do catálogo (PRO-0001 e PRO-0002), eliminando em definitivo falsos alertas de estoque abaixo do mínimo.',
    date: '2025-05-23',
    category: 'Estoque & Catálogo',
  },
  {
    id: 'v0-0-97',
    version: 'v0.0.97',
    title: 'Negação de Recebimento, Exclusão de Transferência Pendente e Crédito Automático',
    conclusion:
      'Adicionada a opção "Negar" na confirmação de entrega pelo técnico (por item ou para a entrega inteira, com motivo obrigatório e estorno contábil automático para a origem). Implementado botão "Excluir Transferência" para cancelamento seguro enquanto a entrega estiver pendente. Corrigido o crédito automático no estoque do técnico no momento da confirmação com suporte a transferências no banco de dados e remoção dos registros de transferências incorretas.',
    date: '2025-05-22',
    category: 'Estoque Multi-Localização',
  },
  {
    id: 'v0-0-96',
    version: 'v0.0.96',
    title: 'Gestão Manual de Localizações de Estoque (Veículos e Técnicos)',
    conclusion:
      'Removida a criação automática de estoques por técnico. Implementada gestão 100% manual com botão "Acrescentar Estoque", permitindo criar, editar, renomear e excluir localizações categorizadas como Veículo (equipamentos fixos no carro com placa/modelo), Técnico (materiais sob responsabilidade pessoal) ou Depósito. Adicionada proteção contábil com transferência assistida de movimentações para a Matriz Central antes de excluir.',
    date: '2025-05-21',
    category: 'Estoque Multi-Localização',
  },
  {
    id: 'v0-0-95',
    version: 'v0.0.95',
    title: 'Endpoint de Versão e Cura Automática de SW no Mobile',
    conclusion:
      'Implementado endpoint estático /version.json gerado no build com no-store, checagem silenciosa e cura automática no boot do app (desregistro de SW, deleção de caches e reload com proteção anti-loop) e integração na checagem do botão Recarregar/Atualizar.',
    date: '2025-05-20',
    category: 'Infraestrutura & PWA',
  },
  {
    id: 'v0-0-94',
    version: 'v0.0.94',
    title: 'Recarregamento Forçado e Atualização de Versão PWA no Mobile',
    conclusion:
      'Corrigido o mecanismo de recarregamento e checagem de versão no celular: desregistro forçado de service workers legados, purga assíncrona de cacheStorage com proteção contra travamento, remoção de guards de sessão e recarregamento via replace com parâmetro de quebra de cache HTTP.',
    date: '2025-05-20',
    category: 'Infraestrutura & PWA',
  },
  {
    id: 'v0-0-93',
    version: 'v0.0.93',
    title: 'Entregas a Técnicos, Termos de Recebimento e Estoque Multi-Localização',
    conclusion:
      'Criado o fluxo completo de entrega de materiais, ferramentas e uniformes aos técnicos com geração de Termo de Recebimento imprimível em formato formal com assinatura jurídica do responsável técnico, conferência item a item e baixa automática no estoque.',
    date: '2025-05-19',
    category: 'Estoque & Operações',
  },
  {
    id: 'v0-0-92',
    version: 'v0.0.92',
    title: 'Estoque Multi-Localização',
    conclusion:
      'Implementado o controle de Estoque Multi-Localização com Estoque Central e estoque móvel para cada carro de técnico. Todas as entradas ocorrem prioritariamente no Central; criada a permissão granular "Movimentar Estoque" para transferências manuais por gestores e supervisores; baixa de materiais pela OS deduz diretamente do carro do técnico com alerta de nível mínimo e fallback no Central caso não haja saldo. Propostas aceitas ao mudarem para "Em Andamento" geram automaticamente a OS de instalação com Solicitação de Materiais correspondente para abastecimento do técnico.',
    date: '2025-05-19',
    category: 'Estoque Multi-Localização',
  },
  {
    id: 'v0-0-91',
    version: 'v0.0.91',
    title: 'Estabilidade do player de voz',
    conclusion:
      'Eliminado o corte de áudio na leitura em voz alta. Substituído o keep-alive por vigia silencioso sem pausas forçadas, reduzido o tamanho dos trechos e adicionada autorrecuperação automática.',
    date: '2025-05-18',
    category: 'Áudio & Entregas',
  },
  {
    id: 'v0-0-90',
    version: 'v0.0.90',
    title: 'Áudio contínuo e chunking',
    conclusion:
      'Corrigido o corte da reprodução de áudio após 10 segundos: implementada divisão em trechos curtos com fila contínua e sinal de atividade regular para o navegador, permitindo ouvir o resumo completo sem interrupções.',
    date: '2025-05-18',
    category: 'Áudio & Entregas',
  },
  {
    id: 'v0-0-89',
    version: 'v0.0.89',
    title: 'Conclusões & Áudio',
    conclusion:
      'Criada a tela exclusiva de Conclusões & Áudio para ouvir os resumos finais de cada entrega em voz alta diretamente no aplicativo, com controles de velocidade, pausa e destaque visual.',
    date: '2025-05-18',
    category: 'Áudio & Entregas',
  },
  {
    id: 'v0-0-88',
    version: 'v0.0.88',
    title: 'Desmembramento',
    conclusion:
      'Corrigida a regra do desmembramento de itens: o valor total do pacote agora é dividido pela quantidade de peças. Conectores RJ45 e emendas gel foram reprecificados de R$ 46,70 e R$ 110,77 por peça para R$ 0,47 e R$ 1,11 por unidade.',
    date: '2025-05-18',
    category: 'NF-e & Estoque',
  },
  {
    id: 'v0-0-87',
    version: 'v0.0.87',
    title: 'Estoque real',
    conclusion:
      'O estoque agora contabiliza apenas itens que entraram de fato, via nota fiscal ou entrada manual. Nova coluna de quantidade real e botão para dar entrada manual no item.',
    date: '2025-05-17',
    category: 'Estoque',
  },
  {
    id: 'v0-0-86',
    version: 'v0.0.86',
    title: 'Notas de entrada',
    conclusion:
      'O vencimento apagado da NF-e 94551 foi restaurado, os itens faltantes no estoque foram reprocessados e criado o botão Revisar Vencimentos para corrigir parcelas de cada nota.',
    date: '2025-05-17',
    category: 'Financeiro & NF-e',
  },
  {
    id: 'v0-0-85',
    version: 'v0.0.85',
    title: 'XML',
    conclusion:
      'Ampliado o limite do XML de nota fiscal para 500 mil caracteres e corrigidos os erros de gravação: nota duplicada agora atualiza em vez de falhar, datas vazias não derrubam a gravação.',
    date: '2025-05-16',
    category: 'Importação XML',
  },
  {
    id: 'v0-0-82-81',
    version: 'v0.0.82/81',
    title: 'Vínculo de itens',
    conclusion:
      'O vínculo do item da nota com o catálogo foi reconstruído: agora basta clicar no produto na busca para vincular, sem fechar a janela.',
    date: '2025-05-15',
    category: 'Catálogo & NF-e',
  },
  {
    id: 'v0-0-80',
    version: 'v0.0.80',
    title: 'Atualizações',
    conclusion:
      'Corrigido o problema de o app não atualizar: o arquivo de atualização agora tem a versão no nome, e o app se autorrepara ao abrir.',
    date: '2025-05-14',
    category: 'PWA & Atualizações',
  },
  {
    id: 'v0-0-77',
    version: 'v0.0.77',
    title: 'Vínculo inteligente',
    conclusion:
      'Criados os botões Vincular ao Catálogo e Alterar Nome na entrada de notas, com aprendizado: a mesma nota do mesmo fornecedor se auto-vincula nas próximas vezes.',
    date: '2025-05-13',
    category: 'Automação Fiscal',
  },
  {
    id: 'v0-0-76',
    version: 'v0.0.76',
    title: 'Classificação fiscal',
    conclusion:
      'Criados os botões de exportar e importar a planilha de classificação fiscal dos serviços, aceitando planilhas ajustadas pelo usuário.',
    date: '2025-05-12',
    category: 'Fiscal',
  },
  {
    id: 'v0-0-75',
    version: 'v0.0.75',
    title: 'Focus NFe',
    conclusion:
      'Corrigido o teste de conexão com a Focus NFe. O provedor está conectado em homologação com o token validado.',
    date: '2025-05-11',
    category: 'Integrações',
  },
  {
    id: 'v0-0-74',
    version: 'v0.0.74',
    title: 'Formulário Focus',
    conclusion:
      'O cadastro da integração Focus NFe agora pede os tokens reais (homologação e produção) em vez de Client ID/Secret, e o teste de conexão valida o token de verdade.',
    date: '2025-05-10',
    category: 'Integrações',
  },
  {
    id: 'v0-0-73',
    version: 'v0.0.73',
    title: 'Código IBGE',
    conclusion:
      'A busca por CNPJ e por CEP agora preenche automaticamente o código do município (IBGE) no cadastro de clientes e fornecedores.',
    date: '2025-05-09',
    category: 'Cadastros',
  },
  {
    id: 'v0-0-72',
    version: 'v0.0.72',
    title: 'Busca CNPJ',
    conclusion:
      'A busca de clientes por CNPJ passou a funcionar: consulta pelo servidor com preenchimento automático de razão social, endereço e contatos.',
    date: '2025-05-08',
    category: 'Cadastros',
  },
  {
    id: 'v0-0-71',
    version: 'v0.0.71',
    title: 'Ordens de Serviço',
    conclusion:
      'As OS ganharam datas previstas, botões de início e fim com hora automática, pausa com motivo (incluindo atendimento emergencial e interrupção), relatório da atividade, itens com número de série e conclusão com ou sem pendências. Valores de materiais ficam ocultos para o técnico.',
    date: '2025-05-07',
    category: 'Ordens de Serviço',
  },
  {
    id: 'v0-0-70',
    version: 'v0.0.70',
    title: 'Cache',
    conclusion:
      'Resolvido o problema de o sistema não atualizar no navegador e no celular, e removida a exposição de senha na tela de login.',
    date: '2025-05-06',
    category: 'PWA & Segurança',
  },
  {
    id: 'v0-0-123',
    version: 'v0.0.123',
    title: 'Resolução Definitiva do Logotipo Cadastrado no Espelho MTE e Termo de Estoque',
    conclusion:
      'Solucionada a inconsistência que impedia o logotipo cadastrado da empresa de aparecer no Espelho de Ponto Eletrônico (Portaria MTE 671/2021) e no Termo de Recebimento de Estoque. Implementado o utilitário central de resolução de logotipo (src/lib/companyLogo.ts) com suporte a normalização de hashes do Vite gerados em builds anteriores, resolução de caminhos de assets locais, URLs absolutas e fallbacks inteligentes com onError. Aplicada migration para normalizar company_settings.logo_url e garantir alinhamento de singleton_key ("only"). Atualizados o espelho MTE, termo de recebimento de materiais, propostas públicas e o layout corporativo.',
    date: '2026-10-14',
    category: 'Recursos Humanos & Estoque',
  },
  {
    id: 'v0-0-122',
    version: 'v0.0.122',
    title: 'Logotipo da Empresa no Cabeçalho do Espelho MTE da Marcação de Ponto',
    conclusion:
      'Corrigida a exibição do logotipo da empresa no cabeçalho timbrado do Espelho de Ponto Eletrônico (Portaria MTE 671/2021) na visualização e impressão em PDF: uso de fallback para a marca oficial RD quando o cadastro da empresa não possui URL de logo ou estiver com espaços vazios, tratamento onError contra quebra ou desaparecimento silencioso da imagem, container de dimensões fixas com estilos print:block/print:border preservando estritamente a paginação A4 e crossOrigin para requisições seguras.',
    date: '2026-10-14',
    category: 'Recursos Humanos',
  },
  {
    id: 'v0-0-121',
    version: 'v0.0.121',
    title: 'Correção de Captura de Foto/Selfie do Ponto no Celular (PWA & Câmera Nativa)',
    conclusion:
      'Corrigida a abertura da câmera na marcação de ponto pelo celular (PWA): manutenção do elemento de vídeo montado no DOM para bind confiável do getUserMedia, constraints flexíveis de câmera frontal com fallback transparente para câmera nativa do aparelho via input capture="user", mensagens de permissão claras e orientações em português quando bloqueado no navegador, sem bloqueio da selfie obrigatória.',
    date: '2026-10-14',
    category: 'PWA & Recursos Humanos',
  },
  {
    id: 'v0-0-120',
    version: 'v0.0.120',
    title: 'Novos Presets de Escala: 12x36 Dia/Noite, 5x2 7h–17h, 4x3 12h e Livre Terceirizados',
    conclusion:
      'Presets de escala de trabalho para plantões 12x36 (07h às 19h e 19h às 07h) e 4x3 12h em ciclo alternado com data de referência editável, 5x2 44h compensada (7h–17h / 7h–16h) e regime Livre para prestadores terceirizados (sem horas esperadas e sem faltas). Cálculo automático de Adicional Noturno e hora noturna reduzida CLT (Art. 73) e apuração do banco de horas sem corte artificial de 2h/dia em plantões por acordo coletivo/individual.',
    date: '2026-10-14',
    category: 'Recursos Humanos',
  },
  {
    id: 'v0-0-119',
    version: 'v0.0.119',
    title: 'Escala Semanal de Trabalho por Funcionário (CLT 44h Compensada & MTE 671)',
    conclusion:
      'Configuração individual de escala semanal por colaborador: presets CLT com preenchimento em 1 clique (Seg a Qui 8h-18h + Sex 8h-17h 44h compensada, 44h uniforme, comercial e 40h), editor dos 7 dias com liga/desliga de folga e horários; motor de apuração calcula o espelho mensal exatamente com a jornada prevista de cada dia da semana (eliminando falsas faltas na sexta e extras indevidos seg-qui), marca folgas/DSR e credita batidas em dias de descanso integralmente no banco.',
    date: '2026-10-14',
    category: 'Recursos Humanos',
  },
  {
    id: 'v0-0-118',
    version: 'v0.0.118',
    title: 'Controle de Banco de Horas (CLT & Portaria MTE 671/2021)',
    conclusion:
      'Módulo de Banco de Horas integrado ao Ponto & Jornada: apuração automática de créditos (limite legal 2h extras/dia) e débitos, tolerância CLT (Art. 58 § 1º), prazos de acordo (tácito 1 mês, individual 6 meses, coletivo 12 meses), alertas de vencimento com marcação para quitação como HE, registro de folgas compensatórias pelo gestor, liquidação rescisória e extrato de banco no espelho de ponto impresso.',
    date: '2026-10-12',
    category: 'Recursos Humanos',
  },
  {
    id: 'v0-0-69',
    version: 'v0.0.69',
    title: 'Usuários',
    conclusion:
      'A lista de usuários voltou a aparecer em Configurações, com edição liberada e vínculo entre login e funcionário dos dois lados.',
    date: '2025-05-05',
    category: 'Segurança & Equipe',
  },
  {
    id: 'v0-0-67',
    version: 'v0.0.67',
    title: 'EPIs e Ferramentas',
    conclusion:
      'Criados os controles de EPIs (com CA e validade), ferramentas e uniformes nas fichas de funcionários, com alerta de reposição 30 dias antes do vencimento, atestados médicos, e acesso do funcionário somente ao próprio cadastro em modo leitura.',
    date: '2025-05-04',
    category: 'Recursos Humanos',
  },
]

export const LAST_DELIVERY_UPDATE = '27 de outubro de 2026'
export const CURRENT_BUILD_VERSION = 'v0.0.381'
