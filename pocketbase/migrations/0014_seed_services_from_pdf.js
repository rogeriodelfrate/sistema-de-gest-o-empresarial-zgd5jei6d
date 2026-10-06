migrate(
  (app) => {
    const colProd = app.findCollectionByNameOrId('products')

    // Garantir que preco_venda não seja bloqueado por required
    const fPreco = colProd.fields.getByName('preco_venda')
    if (fPreco && fPreco.required) {
      fPreco.required = false
      app.save(colProd)
    }

    // Lista de serviços do PDF (16 páginas)
    const items = [
      // PÁGINA 1
      { n: 'Abertura de alçapão em teto de gesso', p: 25.0 },
      { n: 'Adequação de instalação elétrica de máquina', p: 800.0 },
      { n: 'Adequação interna de catraca', p: 900.0 },
      {
        n: 'Assessoria Técnica - Identificação do cenário / Levantamento da solução adequada / Indicação de opções viáveis',
        p: 120.0,
      },
      {
        n: 'Assessoria técnica de projetos - Análise e levantamento de dados, cargas e necessidades / Desenho técnico (Auto CAD) / Elaboração do projeto',
        p: 112.5,
      },
      { n: 'Atendimento remoto', p: 50.0 },
      { n: 'Cadastramento de Tag veicular', p: 3.15 },
      { n: 'Cadastramento de controle remoto', p: 1.6 },
      { n: 'Certificação de ponto de rede', p: 375.0 },
      { n: 'Comissionamento de sistemas', p: 2500.0 },
      { n: 'Conectorização de fibra ótica', p: 15.0 },
      { n: 'Conexão com sistema Smart Sampa / Mensalidade por câmera conectada', p: 135.0 },
      { n: 'Conexão descida com aterramento', p: 135.0 },
      { n: 'Configuração de Acesso Remoto', p: 225.0 },
      { n: 'Configuração de Assistente de Automação', p: 135.0 },
      { n: 'Configuração de Estação de Trabalho - software em computador existente', p: 225.0 },
      { n: 'Configuração de VLAN', p: 300.0 },
      { n: 'Configuração de ramal IP', p: 97.55 },
      { n: 'Configuração de ramal analógico', p: 67.52 },
      { n: 'Configuração do sistema', p: 550.0 },
      { n: 'Configuração sistema de iluminação', p: 380.0 },
      { n: 'Conserto leitor biométrico', p: 285.0 },
      { n: 'Conserto placa cancela', p: 69.32 },
      {
        n: 'Consultoria de Processos - Entendimento do cenário / Levantamento dos processos (se existentes) / Identificação de oportunidades de melhoria / Elaboração de plano de ação / Implementação das melhorias / Capacitação - Contratação de pessoal / Acompanhamento da operação',
        p: 121.0,
      },

      // PÁGINA 2
      {
        n: 'Consultoria de Projetos - Elaboração de laudo / Levantamento de necessidades / Elaboração de projeto / Elaboração de RFQ-RFP e Carta Convite / Pesquisa e análise de fornecedores / Acompanhamento das vistorias / Análise das propostas técnicas / Reunião de Kickoff / Acompanhamento da obra / Relatório de progresso / Aceite da obra',
        p: 225.0,
      },
      { n: 'Curso de instalação de alarme e CFTV', p: 4500.0 },
      { n: 'Desenhista Cadista', p: 45.5 },
      { n: 'Desinstalação', p: 300.0 },
      { n: 'Deslocamento e Estadia / Desmontagem da área', p: 1950.0 },
      { n: 'Desmontagem de catraca', p: 250.0 },
      { n: 'Desmontagem de placas solares', p: 85.0 },
      { n: 'Desmontagem de quadro elétrico', p: 250.0 },
      { n: 'Diária técnica (diurna)', p: 450.0 },
      { n: 'Diária técnica (noturna)', p: 585.0 },
      { n: 'Diária técnica noturna', p: 850.0 },
      { n: 'Elaboração de laudo técnico', p: 150.0 },
      { n: 'Elaboração de manual de operação', p: 450.0 },
      { n: 'Elaboração de projeto técnico', p: 120.0 },
      { n: 'Emissão de Laudo Técnico', p: 350.0 },
      { n: 'Equalização de som acima de 24 canais', p: 428.6 },
      { n: 'Equalização de som até 24 canais', p: 312.55 },
      { n: 'Escavação de Infraestrutura Subterrânea com vala até 500x500mm', p: 39.0 },
      { n: 'Execução de Solda Exotérmica', p: 980.35 },
      { n: 'Execução de serviços de intefonia', p: 685.0 },
      { n: 'Execução do serviço', p: 0.0 },
      { n: 'Extensão VGA', p: 38.0 },
      { n: 'Fixação de Poste acima de 4,00 até 7,00m', p: 257.2 },
      { n: 'Fixação de Poste até 4,00m', p: 120.0 },
      { n: 'Fixação de Poste de Concreto ou Metálico, acima de 7,00m', p: 525.0 },
      { n: 'Fixação de dispositivo de alarme endereçável', p: 55.0 },
      { n: 'Fixação de haste de aterramento', p: 45.0 },
      { n: 'Fixação de suporte até 1,50m', p: 45.0 },
      { n: 'Fornecimento de link de internet', p: 200.0 },
      { n: 'Frete', p: 750.0 },
      { n: 'Fusão de fibra ótica', p: 275.0 },
      { n: 'Gestão de Departamento', p: 112.5 },

      // PÁGINA 3
      {
        n: 'Gestão de obra - Entendimento de escopo e prazo / Pesquisa de fornecedores / Reunião de kickoff / Acompanhamento dos trabalhos / Controle de materiais / Controle de qualidade dos serviços / Relatório de progresso / Validação e entrega da obra',
        p: 150.0,
      },
      { n: 'Gravação remota de imagens (uma câmera FULL HD x 1 dia) - mensal', p: 24.9 },
      { n: 'Gravação remota de imagens (uma câmera FULL HD x 15 dias) - mensal', p: 84.9 },
      { n: 'Gravação remota de imagens (uma câmera FULL HD x 30 dias) - mensal', p: 139.9 },
      { n: 'Gravação remota de imagens (uma câmera FULL HD x 7 dias) - mensal', p: 54.9 },
      { n: 'Gravação remota de imagens (uma câmera HD x 1 dia) - mensal', p: 19.9 },
      { n: 'Gravação remota de imagens (uma câmera HD x 15 dias) - mensal', p: 54.9 },
      { n: 'Gravação remota de imagens (uma câmera HD x 30 dias) - mensal', p: 84.9 },
      { n: 'Gravação remota de imagens (uma câmera HD x 7 dias) - mensal', p: 39.9 },
      { n: 'Hora Técnica', p: 105.0 },
      { n: 'Implantação sistema de gestão', p: 550.0 },
      { n: 'Inserção/Edição de Cadastros dos Sistema', p: 45.0 },
      { n: 'Instalação Central Incêndio', p: 1200.0 },
      { n: 'Instalação Elétrica', p: 2500.0 },
      { n: 'Instalação Poste de Monitoramento', p: 1200.0 },
      { n: 'Instalação Switch 48 portas', p: 325.0 },
      { n: 'Instalação Vídeo Wall (m²)', p: 2300.0 },
      { n: 'Instalação controlador de carga', p: 80.0 },
      { n: 'Instalação de Access Point', p: 120.0 },
      { n: 'Instalação de Acionador Manual de Incêndio', p: 120.0 },
      { n: 'Instalação de Alarme de Porta Aberta', p: 230.0 },
      { n: 'Instalação de Automatizador de Porta Social', p: 1200.0 },
      { n: 'Instalação de Botoeira de Acesso', p: 120.0 },
      { n: 'Instalação de Central de PABX IP', p: 525.0 },
      { n: 'Instalação de Central de Pabx/Interfonia (acima de 600 ramais)', p: 1800.0 },
      { n: 'Instalação de Central de Pabx/Interfonia (até 48 ramais)', p: 350.0 },
      { n: 'Instalação de Central de Pabx/Interfonia (de 257 a 400 ramais)', p: 880.0 },
      { n: 'Instalação de Central de Pabx/Interfonia (de 401 a 600 ramais)', p: 1200.0 },
      { n: 'Instalação de Central de Pabx/Interfonia (de 49 a 96 ramais)', p: 450.0 },
      { n: 'Instalação de Central de Pabx/Interfonia (de 96 a 256 ramais)', p: 650.0 },
      { n: 'Instalação de Chuveiro Comum', p: 45.0 },
      { n: 'Instalação de Chuveiro Especial', p: 135.0 },
      {
        n: 'Instalação de Computador - configuração do sistema operacional e software client',
        p: 375.0,
      },

      // PÁGINA 4
      { n: 'Instalação de Console de Microfone', p: 350.0 },
      { n: 'Instalação de Câmera Analógica/HD', p: 225.0 },
      { n: 'Instalação de DVR / acima de 16 canais', p: 382.8 },
      { n: 'Instalação de DVR / até 16 canais', p: 325.0 },
      { n: 'Instalação de Dispositivo Configurável', p: 90.0 },
      { n: 'Instalação de Dispositivo de Travamento', p: 180.0 },
      { n: 'Instalação de Dispositivo não Configurável', p: 60.0 },
      { n: 'Instalação de Equalizador', p: 323.3 },
      { n: 'Instalação de Estação de Carga para Veículo Elétrico até 10kW', p: 3500.0 },
      { n: 'Instalação de Home Theater 5 vias', p: 800.0 },
      { n: 'Instalação de Home Theater 7 vias', p: 950.0 },
      { n: 'Instalação de Interfone Analógico', p: 120.0 },
      { n: 'Instalação de Interfone IP', p: 180.0 },
      { n: 'Instalação de Luminária / Holofote', p: 75.05 },
      { n: 'Instalação de Monitor', p: 120.0 },
      { n: 'Instalação de Motor Social', p: 850.0 },
      { n: 'Instalação de NVR 32 canais', p: 480.0 },
      { n: 'Instalação de Nobreak', p: 250.0 },
      { n: 'Instalação de Nobreak de 10,1 kVA até 20kVA', p: 350.0 },
      { n: 'Instalação de Nobreak de 20,1 kVA até 50kVA', p: 1200.0 },
      { n: 'Instalação de Nobreak de 3,1 kVA até 5kVA', p: 85.0 },
      { n: 'Instalação de Nobreak de 5,1 kVA até 10kVA', p: 150.0 },
      { n: 'Instalação de PABX até 16 ramais', p: 325.0 },
      { n: 'Instalação de PABX de 16 a 48 ramais', p: 375.8 },
      { n: 'Instalação de Ponto de Ramal/Rede', p: 90.0 },
      { n: 'Instalação de Poste de Vigilância', p: 1250.0 },
      { n: 'Instalação de Power Balun', p: 80.0 },
      { n: 'Instalação de Relógio de Ponto', p: 480.0 },
      { n: 'Instalação de Sinaleiro Puxe-Empurre', p: 90.0 },
      { n: 'Instalação de Sistema de CFTV 4 cam / mensalidade', p: 525.0 },
      { n: 'Instalação de Speed Dome', p: 600.0 },
      { n: 'Instalação de String Box', p: 120.0 },
      { n: 'Instalação de Tela', p: 150.0 },
      { n: 'Instalação de Urna Coletora', p: 250.0 },
      { n: 'Instalação de amplificador de áudio', p: 105.0 },

      // PÁGINA 5
      { n: 'Instalação de antena digital', p: 265.0 },
      { n: 'Instalação de antena para tag veicular', p: 420.0 },
      { n: 'Instalação de arandela de som', p: 42.2 },
      { n: 'Instalação de auto falante', p: 60.0 },
      { n: 'Instalação de banco de bateria até 10 Baterias', p: 450.0 },
      { n: 'Instalação de banco de bateria de 11 até 20 Baterias', p: 850.0 },
      { n: 'Instalação de banco de bateria de 21 até 40 Baterias', p: 1350.0 },
      { n: 'Instalação de caixa Acústica em parede', p: 185.0 },
      { n: 'Instalação de caixa de som / corneta', p: 380.0 },
      { n: 'Instalação de cancela', p: 450.0 },
      { n: 'Instalação de catraca balcão', p: 680.0 },
      { n: 'Instalação de central de laço Indutivo', p: 550.0 },
      { n: 'Instalação de catraca pedestal', p: 450.0 },
      { n: 'Instalação de cerca elétrica 4 fios', p: 10.8 },
      { n: 'Instalação de cerca elétrica 6 fios', p: 11.76 },
      { n: 'Instalação de cerca elétrica 8 fios', p: 13.44 },
      { n: 'Instalação de comando de bomba', p: 380.0 },
      { n: 'Instalação de comando elétrico', p: 850.0 },
      { n: 'Instalação de contator', p: 75.48 },
      { n: 'Instalação de controlador de acesso', p: 180.0 },
      { n: 'Instalação de conversor de fibra ótica', p: 85.0 },
      { n: 'Instalação de câmera em elevador', p: 350.0 },
      { n: 'Instalação de câmera IP', p: 295.0 },
      { n: 'Instalação de câmera para Leitura de Placas (LPR)', p: 550.0 },
      { n: 'Instalação de câmera wi-fi', p: 120.0 },
      { n: 'Instalação de dispositivo de acesso', p: 185.0 },
      {
        n: 'Instalação de dispositivo de alarme com fio: Sensor IVP; Sensor Magnético; Botão de Pânico; Botoeira; Sirene; Sensor Quebra de Vidro, Sensor de Fumaça/Termovelocimétrico; Acionador; Receptor (sem PGM e Zonas)',
        p: 67.5,
      },
      { n: 'Instalação de dispositivo de alarme endereçável', p: 105.0 },
      {
        n: 'Instalação de dispositivo de alarme sem fio: Sensor IVP; Sensor Magnético; Botão de Pânico; Botoeira; Sensor Quebra de Vidro, Sensor de Fumaça/Termovelocimétrico; Transmissor Universal',
        p: 45.0,
      },
      { n: 'Instalação de dispositivo de controle (automação)', p: 150.0 },
      { n: 'Instalação de dispositivo de pcaptação de áudio', p: 160.0 },
      { n: 'Instalação de economizador de energia', p: 250.0 },
      { n: 'Instalação de eletroímã', p: 180.0 },

      // PÁGINA 6
      { n: 'Instalação de extensão para interfone', p: 55.0 },
      { n: 'Instalação de fechadura Digital de embutir', p: 180.0 },
      { n: 'Instalação de fechadura digital sobrepor', p: 135.0 },
      { n: 'Instalação de fita led', p: 15.0 },
      { n: 'Instalação de fonte auxiliar', p: 120.0 },
      { n: 'Instalação de gerador solar acima de 50kW', p: 850.0 },
      { n: 'Instalação de gerador solar até 10kW', p: 350.0 },
      { n: 'Instalação de gerador solar de 10kW a 50 kW', p: 450.0 },
      { n: 'Instalação de interfone coletivo (acima de 16 ramais)', p: 408.57 },
      { n: 'Instalação de interne coletivo (até 8 ramais)', p: 225.0 },
      { n: 'Instalação de internfone coletivo (acima de 8 ramais, até 16)', p: 480.0 },
      { n: 'Instalação de inversor acima de 75 kW', p: 3700.0 },
      { n: 'Instalação de inversor até 5 kW', p: 850.0 },
      { n: 'Instalação de inversor de 50kW a 75 kW', p: 2000.0 },
      { n: 'Instalação de inversor de 5kW a 10kW', p: 1000.0 },
      { n: 'Instalação de kit solar', p: 1200.0 },
      { n: 'Instalação de leitor / proximidade, senha, biometria (Porta Com)', p: 150.0 },
      { n: 'Instalação de leitor / proximidade, senha, biometria (Rede ou Stand Alone)', p: 270.0 },
      { n: 'Instalação de luminária de emergência', p: 12.0 },
      { n: 'Instalação de luminária embutida em gesso quadrada acima 40x40', p: 180.0 },
      { n: 'Instalação de luminária embutida em gesso quadrada até 40x40', p: 120.0 },
      { n: 'Instalação de luminária embutida em gesso/alvenaria (com recorte pronto)', p: 60.0 },
      { n: 'Instalação de luminária/arandela sobreposta', p: 45.0 },
      { n: 'Instalação de medidor de energia', p: 480.0 },
      { n: 'Instalação de mesa Controladora para câmeras móveis', p: 550.0 },
      { n: 'Instalação de mesa de som acima de 24 canais', p: 300.0 },
      { n: 'Instalação de mesa de som até 16 canais', p: 135.2 },
      { n: 'Instalação de mesa de som de 16 a 24 canais', p: 225.0 },
      { n: 'Instalação de microinversor solar', p: 300.0 },
      { n: 'Instalação de monitor para vídeo porteiro IP', p: 150.0 },
      { n: 'Instalação de motor basculante', p: 550.0 },
      { n: 'Instalação de motor deslizante', p: 480.0 },
      { n: 'Instalação de módulo IoT', p: 195.0 },
      { n: 'Instalação de módulo de automação de iluminação 1 canal', p: 120.0 },
      { n: 'Instalação de módulo de automação de iluminação 4 canal', p: 212.84 },

      // PÁGINA 7
      { n: 'Instalação de módulo de controle de Automação', p: 250.0 },
      { n: 'Instalação de módulo de controle e gestão de portaria', p: 375.0 },
      { n: 'Instalação de módulo gerenciador de acesso', p: 480.0 },
      { n: 'Instalação de módulos de alarme', p: 135.2 },
      { n: 'Instalação de painel de alarme (nível 1)', p: 375.0 },
      { n: 'Instalação de painel de alarme (nível 2)', p: 530.0 },
      { n: 'Instalação de painel de alarme (nível 3)', p: 645.0 },
      { n: 'Instalação de painel de interface I/O (Automação)', p: 450.0 },
      { n: 'Instalação de perfil embutido em gesso', p: 40.0 },
      { n: 'Instalação de placa de ramais', p: 180.0 },
      { n: 'Instalação de projetor', p: 280.0 },
      { n: 'Instalação de protetor de surto', p: 35.0 },
      { n: 'Instalação de relé de cena', p: 67.6 },
      { n: 'Instalação de relé de falta de fase', p: 105.0 },
      { n: 'Instalação de roteador', p: 180.2 },
      { n: 'Instalação de sensor IVA', p: 180.0 },
      { n: 'Instalação de sensor antiesmagamento', p: 135.0 },
      { n: 'Instalação de sensor de iluminação', p: 35.0 },
      {
        n: 'Instalação de servidor - configuração de sistema de acesso / ativação de licenças / criação de usuários, grupos e regras',
        p: 1200.0,
      },
      { n: 'Instalação de sinaleiro tipo semáforo', p: 150.0 },
      { n: 'Instalação de sinalizador / balizador em mastro', p: 80.0 },
      { n: 'Instalação de sistema de som', p: 2334.28 },
      { n: 'Instalação de switch 24 portas', p: 258.0 },
      { n: 'Instalação de switch até 16 portas', p: 75.0 },
      { n: 'Instalação de switch gerenciável', p: 225.0 },
      { n: 'Instalação de torniquete', p: 1850.0 },
      { n: 'Instalação de totem de atendimento', p: 1500.0 },
      { n: 'Instalação de transformador de 21 a 80 kVA', p: 500.0 },
      { n: 'Instalação de transformador de 81 a 200 kVA', p: 800.0 },
      { n: 'Instalação de transformador de até 20 kVA', p: 350.0 },
      { n: 'Instalação de trilho sobreposto', p: 25.0 },
      { n: 'Instalação de um sistema de sonorização.', p: 2680.0 },
      { n: 'Instalação de ventilador de parede/teto', p: 80.0 },
      { n: 'Instalação de ventilador industrial', p: 125.0 },

      // PÁGINA 8
      { n: 'Instalação de video porteiro IP', p: 350.0 },
      { n: 'Instalação de vídeo porteiro IP', p: 375.2 },
      { n: 'Instalação de vídeo porteiro analógico', p: 270.0 },
      { n: 'Instalação kit alarme', p: 780.0 },
      { n: 'Instalação kit facial', p: 1300.0 },
      { n: 'Instalação leitor facial', p: 350.0 },
      { n: 'Instalação módulo ATA', p: 170.0 },
      { n: 'Instalação sistema de interfonia', p: 1900.3 },
      { n: 'Integração com alarme de incêndio', p: 850.0 },
      { n: 'Lançamento de cabo aéreo', p: 4.5 },
      { n: 'Lançamento de cabo em duto existente', p: 2.95 },
      { n: 'Lançamento de cabo em elevador (acima de 20 andares)', p: 450.0 },
      { n: 'Lançamento de cabo em elevador (de 11 a 25 andares)', p: 250.0 },
      { n: 'Lançamento de cabo em poço de elevador (até 10 andares)', p: 200.0 },
      { n: 'Lançamento de circuito de antena (do ponto ao divisor)', p: 120.0 },
      { n: 'Lançamento de circuito de iluminação paralelo', p: 95.0 },
      { n: 'Lançamento de circuito de iluminação simples', p: 80.0 },
      { n: 'Lançamento de circuito elétrico até 10mm (do ponto ao quadro)', p: 150.0 },
      { n: 'Lançamento de circuito elétrico de 120mm até 300mm (do ponto ao quadro)', p: 200.0 },
      { n: 'Lançamento de circuito elétrico de 25mm até 95mm (do ponto ao quadro)', p: 130.0 },
      { n: 'Lançamento de ponto de rede (do ponto ao Rack)', p: 80.0 },
      { n: 'Lançamento de ramal de interfonia (do ponto ao DG)', p: 80.0 },
      { n: 'Lançamento de ramal de telefonia (do ponto ao DG)', p: 80.0 },
      { n: 'Licença Hikcentral Base 16 portas', p: 7302.0 },
      { n: 'Licença Hikcentral Pprtas P-ACS 1 Door', p: 410.0 },
      { n: 'Limpeza e organização da sala', p: 400.0 },
      { n: 'Licença de Acesso - Alto Fluxo', p: 1570.0 },
      { n: 'Locação de motor deslizante para portão. / 36 meses', p: 110.0 },
      { n: 'Locação de máquinas e equipamentos', p: 6500.0 },
      { n: 'Locação de plataforma elevatória', p: 135.0 },
      { n: 'Locação do bastão', p: 266.0 },
      { n: 'Locação dos ibuttons', p: 210.0 },
      { n: 'Manutenção Preventiva Cancela', p: 55.0 },
      { n: 'Manutenção Preventiva Catraca / Torniquete', p: 55.0 },

      // PÁGINA 9
      { n: 'Manutenção Preventiva Central Interfone/PABX', p: 85.0 },
      { n: 'Manutenção Preventiva Central de Alarme', p: 65.0 },
      { n: 'Manutenção Preventiva Central de Choque', p: 48.0 },
      {
        n: 'Manutenção Preventiva Dispositivo de Travamento (eletroímã, fechadura, solenóide, fecho, trava)',
        p: 7.5,
      },
      {
        n: 'Manutenção Preventiva Dispositivos CFTV (câmera, nobreak, mesa controladora, conversores)',
        p: 9.5,
      },
      {
        n: 'Manutenção Preventiva Dispositivos Especiais (máquina de neblina, sirene de alto impacto, barreira sonora)',
        p: 48.0,
      },
      {
        n: 'Manutenção Preventiva Dispositivos de Alarme (sensores, teclado, sirenes, botões, sinalizadores)',
        p: 8.5,
      },
      {
        n: 'Manutenção Preventiva Dispositivos de Acesso (leitores, teclados, controladores, gerenciadores)',
        p: 10.5,
      },
      { n: 'Manutenção Preventiva Servidor / Estação de Trabalho (Acesso/CFTV)', p: 90.0 },
      { n: 'Manutenção Preventiva Speed Dome', p: 65.0 },
      { n: 'Manutenção Preventiva e Corretiva', p: 1560.0 },
      { n: 'Manutenção preventiva Interfone (Pontos de Aparelhos)', p: 3.5 },
      { n: 'Manutenção preventiva portão', p: 180.0 },
      { n: 'Materiais diversos', p: 350.0 },
      { n: 'Mensalidade de chip GPRS', p: 35.0 },
      { n: 'Monit. Acesso via App', p: 8.5 },
      { n: 'Monit. Controle de Expediente', p: 15.0 },
      { n: 'Monit. Pronta Resposta', p: 60.0 },
      { n: 'Monit. Ronda Virtual', p: 350.0 },
      { n: 'Monitoramento de Imagens por disparo', p: 50.0 },
      { n: 'Monitoramento por contato telefônico', p: 130.0 },
      { n: 'Monitoramento via GPRS', p: 35.0 },
      { n: 'Montagem De Infraestrutura 1" PVC (material e serviço)', p: 30.0 },
      { n: 'Montagem De Infraestrutura 2" Galvanizada Eletrolítica (material e serviço)', p: 85.0 },
      { n: 'Montagem De Infraestrutura 2" Galvanizada a Fogo (material e serviço)', p: 115.0 },
      {
        n: 'Montagem De Infraestrutura 3/4" Galvanizada Eletrolítica (material e serviço)',
        p: 42.0,
      },
      { n: 'Montagem De Infraestrutura 3/4" PVC (material e serviço)', p: 28.0 },
      { n: 'Montagem de DG acima de 200 pontos', p: 650.0 },
      { n: 'Montagem de DG até 50 pontos', p: 155.0 },
      { n: 'Montagem de DG de 101 a 200 pontos', p: 450.0 },
      { n: 'Montagem de DG de 52 a 100 pontos', p: 300.0 },
      {
        n: 'Montagem de Estrutura Metálica para painel solar 4 paineis (alvenaria à parte)',
        p: 250.0,
      },

      // PÁGINA 10
      { n: 'Montagem de Estrutura metálica para Eletroposto (18 placas)', p: 650.0 },
      { n: 'Montagem de Infraestrutura Subterrânea com vala até 1000x500mm', p: 47.0 },
      { n: 'Montagem de Intertravamento 2 portas', p: 180.0 },
      { n: 'Montagem de Intertravamento 4 portas', p: 250.0 },
      { n: 'Montagem de Mini Distribuição', p: 150.0 },
      { n: 'Montagem de Mola Aérea', p: 150.0 },
      { n: 'Montagem de Perfilado 38x38 (material + serviço)', p: 150.0 },
      { n: 'Montagem de Persiana Motorizada', p: 150.0 },
      { n: 'Montagem de Quadro Elétrico (acima de 40 circuitos)', p: 647.85 },
      { n: 'Montagem de Quadro Elétrico (de 21 até 40 circuitos)', p: 482.58 },
      { n: 'Montagem de Quadro Elétrico (até 20 circuitos)', p: 304.25 },
      { n: 'Montagem de Quadro Elétrico acima de 150 kVA', p: 850.0 },
      { n: 'Montagem de Quadro Elétrico até 24 kVA', p: 300.0 },
      { n: 'Montagem de Quadro Elétrico de 25 até 75 kVA', p: 480.0 },
      { n: 'Montagem de Quadro Elétrico de 76 até 150 kVA', p: 650.0 },
      { n: 'Montagem de Quadro de Comando', p: 480.0 },
      { n: 'Montagem de Quadro de Comando (até 60x80)', p: 225.0 },
      { n: 'Montagem de Quadro de Comutação Automática', p: 450.0 },
      { n: 'Montagem de Sala de Segurança', p: 1250.0 },
      { n: 'Montagem de acionamento bimanual', p: 1200.0 },
      { n: 'Montagem de alçapão em teto de gesso', p: 95.0 },
      { n: 'Montagem de andaime até 5m', p: 250.0 },
      { n: 'Montagem de andaime de 5 a 10m', p: 450.0 },
      { n: 'Montagem de banco de bateria (5kW)', p: 250.0 },
      { n: 'Montagem de caixa de Equpipotencialização', p: 350.0 },
      { n: 'Montagem de canaleta (acima de 32mm)', p: 6.75 },
      { n: 'Montagem de canaleta (até 32mm)', p: 4.5 },
      { n: 'Montagem de carregador de ônibus elétrico', p: 850.0 },
      { n: 'Montagem de cofre coletor', p: 850.0 },
      { n: 'Montagem de estrutura para eletrovaga', p: 650.0 },
      { n: 'Montagem de fechadura Eletrônica de Embutir', p: 480.0 },
      { n: 'Montagem de fechadura eletromecânica', p: 280.0 },
      { n: 'Montagem de fita de alumínio para pára raios', p: 9.5 },
      { n: 'Montagem de guarda corpo', p: 350.0 },
      { n: 'Montagem de infraestrutura', p: 2100.0 },

      // PÁGINA 11
      { n: 'Montagem de infraestrutura eletrocalha até 100mm', p: 27.0 },
      { n: 'Montagem de infraestrutura em eletrocalha 300x50 (material + serviço)', p: 550.0 },
      { n: 'Montagem de infraestrutura perfilado', p: 39.8 },
      {
        n: 'Montagem de infraestrutura tubular 1" galvanizada eletrolítica (material e serviço)',
        p: 47.0,
      },
      {
        n: 'Montagem de infraestrutura tubular 4" Galnanizado eletrolítico (serviço + material)',
        p: 256.0,
      },
      { n: 'Montagem de infraestrutura tubular acima de 2"', p: 22.5 },
      { n: 'Montagem de infraestrutura tubular até 2"', p: 15.0 },
      { n: 'Montagem de laço Indutivo (5m)', p: 850.0 },
      { n: 'Montagem de mastro de pára raios até 3m', p: 250.0 },
      {
        n: 'Montagem de painel em madeira pra fixação dos controladores e temporizadores de cada sala',
        p: 950.0,
      },
      { n: 'Montagem de painel solar em poste', p: 250.0 },
      { n: 'Montagem de painel solar em telhado', p: 200.0 },
      { n: 'Montagem de painel solar no chão', p: 90.0 },
      { n: 'Montagem de patch panel acima de 24 portas', p: 175.08 },
      { n: 'Montagem de patch panel até 24 portas', p: 105.28 },
      { n: 'Montagem de poste metálico', p: 350.0 },
      { n: 'Montagem de quadro de automação', p: 850.0 },
      { n: 'Montagem de quadro de transferência automática', p: 650.0 },
      { n: 'Montagem de rack em poste', p: 150.0 },
      { n: 'Montagem de suporte', p: 1450.0 },
      { n: 'Montagem de suporte metálico 1,50m', p: 0.0 },
      { n: 'Montagem de suporte tubular 2" x 1,50m', p: 142.69 },
      { n: 'Montagem de terminal aéreo em malha de captação', p: 6.5 },
      { n: 'Montagem de tomada (elétrica, rede, telefonia)', p: 9.75 },
      { n: 'Montagem de tomada de antena', p: 9.75 },
      { n: 'Montagem kit chave de bloqueio', p: 650.0 },
      { n: 'Montagem móvel em madeira para acomodação dos equipamentos na quarita', p: 850.0 },
      { n: 'Montagem rack parede', p: 180.2 },
      { n: 'Montagem rack piso acima de 32U', p: 585.0 },
      { n: 'Montagem rack piso até 32U', p: 257.0 },
      { n: 'Montagem sinalizador para pára raios', p: 125.0 },
      { n: 'Montagem terminal aéreo com solda', p: 285.0 },
      { n: 'Montagem terminal aéreo sem solda', p: 150.0 },
      { n: 'Montagem urna coletora', p: 480.0 },

      // PÁGINA 12
      { n: 'Operação de plataforma elevatória', p: 250.0 },
      { n: 'Organização de cabos em rack', p: 180.0 },
      { n: 'Organização de cabos no painel', p: 120.0 },
      { n: 'Organização de quadro elétrico até 10 circuitos', p: 350.0 },
      { n: 'Projeto de aumento de carga', p: 1500.0 },
      { n: 'Projeto e Homologação de Micro Geração Fotovoltaica de 50kWp a 75kWp', p: 3000.0 },
      { n: 'Projeto e Homologação de Micro Geração Fotovoltaica até 5kWp', p: 950.0 },
      { n: 'Projeto e Homologação de Micro Geração Fotovoltaica de 10kWp a 50 kWp', p: 2100.0 },
      { n: 'Projeto e Homologação de Micro Geração Fotovoltaica de 5 a 10kWp', p: 1750.0 },
      { n: 'Projeto e Homologação de Mini Geração Fotovoltaica de 100 kVA até 300kVA', p: 5500.0 },
      { n: 'Projeto e Homologação de Mini Geração Fotovoltaica de 76kVA a 100 kVA', p: 3600.0 },
      { n: 'Provisão de Férias', p: 0.0 },
      { n: 'Provisão de encargos', p: 0.0 },
      { n: 'Recolhimento de ART', p: 110.0 },
      { n: 'Recomposição de piso cerâmico', p: 20.0 },
      { n: 'Recomposição de piso concreto', p: 17.5 },
      { n: 'Reembolso de valores', p: 0.0 },
      {
        n: 'Reforma de quadro elétrico - Troca de componentes internos, conectorização e organização dos cabos',
        p: 550.0,
      },
      { n: 'Reinstalação do sistema', p: 1200.0 },
      { n: 'Remanejamento de DVR', p: 175.0 },
      { n: 'Remanejamento de Totem', p: 850.0 },
      { n: 'Remoção de equipamentos instalados', p: 35.0 },
      { n: 'Remoção de infraestrutura', p: 10.0 },
      { n: 'Reparo placa de controle', p: 132.5 },
      { n: 'Reparo placa do portão', p: 250.0 },
      { n: 'Retrifit de rede', p: 1100.0 },
      { n: 'Revisão do sistema', p: 850.0 },
      { n: 'Revisão gravador até 16 ch', p: 201.6 },
      { n: 'Salário do funcionário', p: 3600.0 },
      { n: 'Serviço de Instalação', p: 0.0 },
      { n: 'Serviço de Manutenção Preventiva', p: 0.0 },
      { n: 'Serviço de análise e projetos elétricos e civis', p: 172234.92 },
      { n: 'Serviços de serralheria', p: 950.0 },

      // PÁGINA 13
      {
        n: 'Serviços especializados, objetivando o fornecimento e instalação de equipamentos eletroeletrônicos constituídos de câmeras de vídeo e dispositivos associados para monitoração em tempo real nas rodovias',
        p: 350140.0,
      },
      { n: 'Sistema de gestão para condomínios', p: 250.0 },
      { n: 'Software Condfy', p: 311.4 },
      { n: 'Substituição de câmera existente', p: 75.0 },
      { n: 'Substituição de dispositivo de alarme existente', p: 37.5 },
      { n: 'Substituição de gravador de vídeo', p: 350.0 },
      { n: 'Suporte Online', p: 1412.0 },
      { n: 'Taxa de Deslocamento', p: 42.25 },
      { n: 'Teste de carga/estado de bateria', p: 170.0 },
      { n: 'Treinamento do sistema', p: 250.0 },
      { n: 'Troca de motor de portão Basculante', p: 350.0 },
      { n: 'Troca do padrão de entrada da concessionária até 10kVA', p: 2600.0 },
      { n: 'Troca do padrão de entrada da concessionária de 10 kVA até 30 kVA', p: 3800.0 },
      { n: 'Troca do padrão de entrada da concessionária de 30 kVA até 75 kVA', p: 6500.0 },
      { n: 'Técnico residente', p: 0.0 },
      { n: 'Técnico residente em informática', p: 5913.6 },
      { n: 'Vale Transporte', p: 850.0 },
      {
        n: 'Vedação de placa solar com fita emborrachada / Fixação de perfil de borracha entre os módulos',
        p: 40.0,
      },
      { n: 'Visita Técnica', p: 280.0 },
    ]

    // Função de classificação fiscal estrita:
    function getFiscal(nome) {
      const lower = nome.toLowerCase()
      // Normalização simples sem depender de métodos externos
      const norm = lower
        .replace(/[áàâãä]/g, 'a')
        .replace(/[éèêë]/g, 'e')
        .replace(/[íìîï]/g, 'i')
        .replace(/[óòôõö]/g, 'o')
        .replace(/[úùûü]/g, 'u')
        .replace(/[ç]/g, 'c')

      // Regra 1: "Instalação" ou "Montagem"
      if (norm.indexOf('instalacao') !== -1 || norm.indexOf('montagem') !== -1) {
        return { codigo: '07498', lc116: '14.06', cnae: '43.21-5-00' }
      }

      // Regra 2: "Reparo", "Conserto", "Retrofit" / "Retrifit", "Reforma", "Revisão"
      if (
        norm.indexOf('reparo') !== -1 ||
        norm.indexOf('conserto') !== -1 ||
        norm.indexOf('retrofit') !== -1 ||
        norm.indexOf('retrifit') !== -1 ||
        norm.indexOf('reforma') !== -1 ||
        norm.indexOf('revisao') !== -1
      ) {
        return { codigo: '07285', lc116: '14.06', cnae: '43.21-5-00' }
      }

      // Regra 3: Demais
      return { codigo: '', lc116: '', cnae: '' }
    }

    let createdCount = 0
    let startIdx = 9

    for (let i = 0; i < items.length; i++) {
      const item = items[i]
      const fiscal = getFiscal(item.n)

      // Gerar código único e legível SVC-0009 ... SVC-0210
      let codeStr = 'SVC-' + ('0000' + (startIdx + i)).slice(-4)

      // Verificar se já existe um serviço com esse código
      try {
        app.findFirstRecordByData('products', 'codigo', codeStr)
        // Se já existe, pula
        continue
      } catch (_) {}

      const record = new Record(colProd)
      record.set('codigo', codeStr)
      record.set('nome', item.n)
      record.set('tipo', 'Serviço')
      record.set('preco_venda', item.p != null ? item.p : 0)
      record.set('custo_unitario', 0)
      record.set('estoque_minimo', 0)
      record.set('status', 'Ativo')
      record.set('unidade_medida', 'SERVIÇO')
      record.set('cfop', '5.933')
      record.set('codigo_emissao', fiscal.codigo)
      record.set('lc116', fiscal.lc116)
      record.set('cnae', fiscal.cnae)
      record.set('aliquota_icms', 0)
      record.set('aliquota_ipi', 0)

      app.save(record)
      createdCount++
    }

    console.log('Total de serviços criados via migration 0014: ' + createdCount)
  },
  (app) => {
    // Reverter serviços inseridos pela migration (SVC-0009 em diante)
    const records = app.findRecordsByFilter(
      'products',
      "tipo = 'Serviço' && codigo ~ 'SVC-'",
      'created',
      1000,
      0,
    )
    for (let i = 0; i < records.length; i++) {
      const rec = records[i]
      const cod = rec.getString('codigo')
      if (cod !== 'SVC-0006' && cod !== 'SVC-0007' && cod !== 'SVC-0008') {
        try {
          app.delete(rec)
        } catch (_) {}
      }
    }
  },
)
