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
