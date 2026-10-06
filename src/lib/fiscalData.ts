export interface NCMOption {
  code: string
  description: string
}

export interface CFOPOption {
  code: string
  description: string
  type: 'entrada' | 'saida'
}

export const COMMON_NCMS: NCMOption[] = [
  { code: '8525.89.13', description: 'Câmeras de televisão digitais para CFTV' },
  { code: '8525.80.19', description: 'Outras câmeras de televisão digitais' },
  { code: '8521.90.90', description: 'Gravadores e reprodutores de vídeo / DVR / NVR' },
  { code: '8504.40.10', description: 'Fontes de alimentação ininterrupta / Nobreaks' },
  { code: '8504.40.21', description: 'Fontes chaveadas estabilizadas 12V/24V' },
  { code: '8544.49.00', description: 'Cabos elétricos isolados para tensão <= 1000V' },
  {
    code: '8544.42.00',
    description: 'Cabos de dados de par trançado UTP Cat5e / Cat6 com conectores',
  },
  { code: '8536.90.90', description: 'Conectores BNC, RJ45, bornes e terminais elétricos' },
  { code: '7306.30.00', description: 'Tubos de ferro ou aço / Eletrodutos galvanizados' },
  { code: '8538.10.00', description: 'Quadros, painéis, caixas de passagem e distribuição' },
  { code: '8531.10.90', description: 'Aparelhos elétricos de alarme para proteção contra roubo' },
  { code: '8543.70.99', description: 'Controladores de acesso biométricos, RFID e faciais' },
  { code: '8301.40.00', description: 'Fechaduras elétricas, eletroímãs e fechos magnéticos' },
  { code: '8528.52.00', description: 'Monitores de vídeo para centrais de monitoramento' },
  { code: '8517.62.94', description: 'Switches de rede / roteadores / roteadores PoE' },
]

export interface LC116Option {
  code: string // Ex: "14.06" ou "07498"
  itemLc: string // Item oficial LC 116/2003 (ex: "14.06")
  codigoNacional?: string // Código de tributação nacional portal GOV
  description: string
  subitem?: string
}

// Lista oficial consolidada de serviços da LC 116/2003 e Portal GOV NFS-e
// com foco nas atividades de engenharia, instalações, CFTV, segurança eletrônica,
// manutenção, cabeamento e demais serviços prestados.
export const COMMON_LC116: LC116Option[] = [
  {
    code: '14.06',
    itemLc: '14.06',
    codigoNacional: '14.06.01',
    description: 'Instalação e montagem de aparelhos, máquinas e equipamentos em geral',
  },
  {
    code: '14.01',
    itemLc: '14.01',
    codigoNacional: '14.01.01',
    description:
      'Lubrificação, limpeza, lustração, revisão, carga e recarga, conserto, restauração, blindagem, manutenção e conservação de máquinas, veículos, aparelhos, equipamentos',
  },
  {
    code: '14.02',
    itemLc: '14.02',
    codigoNacional: '14.02.01',
    description: 'Assistência técnica (reparação e conserto em garantia ou avulsa)',
  },
  {
    code: '07.02',
    itemLc: '07.02',
    codigoNacional: '07.02.01',
    description:
      'Execução, por administração, empreitada ou subempreitada, de obras de construção civil, hidráulica ou elétrica e de outras obras semelhantes',
  },
  {
    code: '07.05',
    itemLc: '07.05',
    codigoNacional: '07.05.01',
    description:
      'Reparação, conservação e reforma de edifícios, estradas, pontes, portos e congêneres',
  },
  {
    code: '07.01',
    itemLc: '07.01',
    codigoNacional: '07.01.01',
    description:
      'Engenharia, agronomia, agrimensura, arquitetura, geologia, urbanismo, paisagismo e congêneres',
  },
  {
    code: '07.03',
    itemLc: '07.03',
    codigoNacional: '07.03.01',
    description:
      'Elaboração de planos diretores, estudos de viabilidade, estudos organizacionais e outros, relacionados com obras e serviços de engenharia',
  },
  {
    code: '11.02',
    itemLc: '11.02',
    codigoNacional: '11.02.01',
    description: 'Vigilância, segurança ou monitoramento de bens, pessoas e semoventes',
  },
  {
    code: '01.07',
    itemLc: '01.07',
    codigoNacional: '01.07.01',
    description:
      'Suporte técnico em informática, inclusive instalação, configuração e manutenção de programas de computação e bancos de dados',
  },
  {
    code: '01.08',
    itemLc: '01.08',
    codigoNacional: '01.08.01',
    description:
      'Planejamento, confecção, manutenção e atualização de páginas eletrônicas e redes telemáticas',
  },
  {
    code: '17.05',
    itemLc: '17.05',
    codigoNacional: '17.05.01',
    description:
      'Fornecimento de mão-de-obra, mesmo em caráter temporário, inclusive de empregados ou trabalhadores, avulsos ou temporários',
  },
  {
    code: '31.01',
    itemLc: '31.01',
    codigoNacional: '31.01.01',
    description:
      'Serviços técnicos em edificações, eletrônica, eletrotécnica, mecânica, telecomunicações e congêneres',
  },
]

export const COMMON_CFOPS: CFOPOption[] = [
  {
    code: '5.102',
    description: 'Venda de mercadoria adquirida de terceiros (Dentro do Estado)',
    type: 'saida',
  },
  {
    code: '5.405',
    description: 'Venda de mercadoria com substituição tributária (ICMS ST retido)',
    type: 'saida',
  },
  {
    code: '5.933',
    description: 'Prestação de serviço tributado pelo ISSQN (Municipal)',
    type: 'saida',
  },
  {
    code: '6.102',
    description: 'Venda de mercadoria adquirida de terceiros (Interestadual)',
    type: 'saida',
  },
  {
    code: '6.933',
    description: 'Prestação de serviço tributado pelo ISSQN (Interestadual)',
    type: 'saida',
  },
  { code: '1.102', description: 'Compra para comercialização (Dentro do Estado)', type: 'entrada' },
  { code: '2.102', description: 'Compra para comercialização (Interestadual)', type: 'entrada' },
  { code: '1.556', description: 'Compra de material para uso ou consumo', type: 'entrada' },
  { code: '1.403', description: 'Compra para comercialização com ST', type: 'entrada' },
  { code: '5.901', description: 'Remessa para industrialização por encomenda', type: 'saida' },
  {
    code: '5.949',
    description: 'Outra saída de mercadoria ou prestação de serviço não especificado',
    type: 'saida',
  },
]
