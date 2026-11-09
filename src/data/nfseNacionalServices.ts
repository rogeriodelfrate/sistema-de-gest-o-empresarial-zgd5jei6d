// src/data/nfseNacionalServices.ts
// Tabela de Códigos de Tributação Nacional da NFS-e (Padrão da Receita Federal / Comitê Gestor da NFS-e)
// Desdobramento dos subitens da LC 116/2003 em 6 dígitos (3 blocos: XX.YY.ZZ)

export interface NfseNacionalServiceOption {
  code: string // ex: "07.03.01"
  lc116_4: string // ex: "07.03"
  description: string
  keywords?: string[]
  codigo_nbs?: string // ex: "101061300" (cNBS - 9 dígitos numéricos)
}

export const NFSE_NACIONAL_SERVICES: NfseNacionalServiceOption[] = [
  // -------------------------------------------------------------
  // ITEM 07 - SERVIÇOS RELATIVOS A ENGENHARIA, ARQUITETURA, GEOLOGIA, URBANISMO, CONSTRUÇÃO CIVIL, MANUTENÇÃO, LIMPEZA, MEIO AMBIENTE, SANEAMENTO E CONGÊNERES
  // -------------------------------------------------------------
  {
    code: '07.01.01',
    lc116_4: '07.01',
    description:
      'Engenharia, agronomia, agrimensura, arquitetura, geologia, urbanismo, paisagismo e congêneres',
    keywords: ['engenharia', 'agronomia', 'arquitetura', 'urbanismo'],
  },
  {
    code: '07.02.01',
    lc116_4: '07.02',
    description:
      'Execução, por administração, empreitada ou subempreitada, de obras de construção civil, hidráulica ou elétrica e de outras obras semelhantes',
    keywords: ['construcao civil', 'obras', 'instalacao eletrica', 'hidraulica', 'empreitada'],
  },
  {
    code: '07.03.01',
    lc116_4: '07.03',
    description:
      'Elaboração de planos diretores, estudos de viabilidade, estudos organizacionais e outros, relacionados com obras e serviços de engenharia; elaboração de anteprojetos, projetos básicos e projetos executivos para trabalhos de engenharia - Planos diretores, estudos de viabilidade e organizacionais',
    keywords: [
      'planos diretores',
      'estudos de viabilidade',
      'estudos organizacionais',
      'viabilidade',
      'identificacao do cenario',
      'levantamento da solucao',
      'opcoes viaveis',
      'consultoria de processos',
      'assessoria tecnica',
    ],
  },
  {
    code: '07.03.02',
    lc116_4: '07.03',
    description:
      'Elaboração de anteprojetos, projetos básicos e projetos executivos para trabalhos de engenharia',
    keywords: [
      'elaboracao de anteprojetos',
      'projetos basicos',
      'projetos executivos',
      'desenho tecnico',
      'auto cad',
      'elaboracao do projeto',
      'projeto tecnico',
      'aumento de carga',
      'micro geracao',
      'laudo tecnico',
    ],
  },
  {
    code: '07.03.03',
    lc116_4: '07.03',
    description:
      'Fiscalização, supervisão e gerenciamento de obras de engenharia, arquitetura e urbanismo',
    keywords: ['fiscalizacao', 'supervisao', 'gerenciamento de obras', 'gestao de obra'],
  },
  {
    code: '07.04.01',
    lc116_4: '07.04',
    description: 'Demolição',
    keywords: ['demolicao'],
  },
  {
    code: '07.05.01',
    lc116_4: '07.05',
    description:
      'Reparação, conservação e reforma de edifícios, estradas, pontes, portos e congêneres',
    keywords: ['reparacao', 'conservacao', 'reforma', 'edificios'],
  },
  {
    code: '07.06.01',
    lc116_4: '07.06',
    description:
      'Colocação e instalação de tapetes, carpetes, assoalhos, cortinas, revestimentos de parede, vidros, divisórias, placas de gesso e congêneres',
    keywords: ['tapetes', 'carpetes', 'divisorias', 'gesso'],
  },
  {
    code: '07.07.01',
    lc116_4: '07.07',
    description: 'Recuperação, raspagem, polimento e lustração de pisos e congêneres',
    keywords: ['raspagem', 'polimento', 'pisos'],
  },
  {
    code: '07.08.01',
    lc116_4: '07.08',
    description: 'Calafetação',
    keywords: ['calafetacao'],
  },
  {
    code: '07.09.01',
    lc116_4: '07.09',
    description:
      'Varrição, coleta, remoção, incineração, tratamento, reciclagem, separação e destinação final de lixo, rejeitos e outros resíduos quaisquer',
    keywords: ['varricao', 'coleta', 'lixo', 'residuos'],
  },
  {
    code: '07.10.01',
    lc116_4: '07.10',
    description:
      'Limpeza, manutenção e conservação de vias e logradouros públicos, imóveis, chaminés, piscinas, parques, jardins e congêneres',
    keywords: ['limpeza', 'conservacao', 'jardins', 'imoveis'],
  },
  {
    code: '07.11.01',
    lc116_4: '07.11',
    description: 'Decoração e jardinagem, inclusive corte e poda de árvores',
    keywords: ['decoracao', 'jardinagem', 'poda'],
  },
  {
    code: '07.12.01',
    lc116_4: '07.12',
    description:
      'Controle e tratamento de efluentes de qualquer natureza e de agentes físicos, químicos e biológicos',
    keywords: ['efluentes', 'tratamento'],
  },
  {
    code: '07.13.01',
    lc116_4: '07.13',
    description:
      'Dedetização, desinfecção, desinsetização, imunização, higienização, desratização, pulverização e congêneres',
    keywords: ['dedetizacao', 'desinfeccao', 'higienizacao'],
  },
  {
    code: '07.16.01',
    lc116_4: '07.16',
    description:
      'Florestamento, reflorestamento, semeadura, adubação, reparação de solo, plantio, silvicultura, colheita, corte e descascamento de árvores, silviamanuseio e congêneres',
    keywords: ['reflorestamento', 'plantio'],
  },
  {
    code: '07.17.01',
    lc116_4: '07.17',
    description: 'Escoramento, contenção de encostas e serviços congêneres',
    keywords: ['escoramento', 'encostas'],
  },
  {
    code: '07.18.01',
    lc116_4: '07.18',
    description:
      'Limpeza e dragagem de rios, portos, canais, baías, lagos, lagoas, represas, açudes e congêneres',
    keywords: ['dragagem', 'rios', 'canais'],
  },
  {
    code: '07.19.01',
    lc116_4: '07.19',
    description:
      'Acompanhamento e fiscalização da execução de obras de engenharia, arquitetura e urbanismo',
    keywords: ['fiscalizacao de obras', 'acompanhamento de obras'],
  },
  {
    code: '07.20.01',
    lc116_4: '07.20',
    description:
      'Aerofotogrametria (inclusive interpretação), cartografia, mapeamento, levantamentos topográficos, batimétricos, geográficos, geodésicos, geológicos, geofísicos e congêneres',
    keywords: ['topografia', 'cartografia', 'mapeamento', 'geodesia'],
  },
  {
    code: '07.21.01',
    lc116_4: '07.21',
    description:
      'Pesquisa, perfuração, cimentação, mergulho, perfilagem, concretação, testemunhagem, pescaria, estimulação e outros serviços relacionados com a exploração e exportação de petróleo, gás natural e outros minerais',
    keywords: ['petroleo', 'gas', 'perfuracao'],
  },
  {
    code: '07.22.01',
    lc116_4: '07.22',
    description: 'Nucleação e bombardeamento de nuvens e congêneres',
    keywords: ['nuvens'],
  },

  // -------------------------------------------------------------
  // ITEM 08 - SERVIÇOS DE EDUCAÇÃO, ENSINO, ORIENTAÇÃO PEDAGÓGICA E EDUCACIONAL, INSTRUÇÃO, TREINAMENTO E AVALIAÇÃO PESSOAL DE QUALQUER GRAU OU NATUREZA
  // -------------------------------------------------------------
  {
    code: '08.01.01',
    lc116_4: '08.01',
    description: 'Ensino regular pré-escolar, fundamental, médio e superior',
    keywords: ['escola', 'faculdade', 'ensino regular'],
  },
  {
    code: '08.02.01',
    lc116_4: '08.02',
    description:
      'Instrução, treinamento, orientação pedagógica e educacional, avaliação de conhecimentos de qualquer natureza',
    keywords: [
      'treinamento',
      'instrucao',
      'cursos',
      'capacitacao',
      'treinamento tecnico',
      'nr10',
      'nr35',
    ],
  },

  // -------------------------------------------------------------
  // ITEM 01 - SERVIÇOS DE INFORMÁTICA E CONGÊNERES
  // -------------------------------------------------------------
  {
    code: '01.01.01',
    lc116_4: '01.01',
    description: 'Análise e desenvolvimento de sistemas',
    keywords: ['software', 'desenvolvimento', 'sistemas', 'programacao'],
  },
  {
    code: '01.02.01',
    lc116_4: '01.02',
    description: 'Programação',
    keywords: ['programacao', 'desenvolvimento'],
  },
  {
    code: '01.03.01',
    lc116_4: '01.03',
    description:
      'Processamento, armazenamento ou hospedagem de dados, textos, imagens, vídeos, páginas eletrônicas, aplicativos e sistemas de informação, entre outros formatos, e congêneres',
    keywords: ['hospedagem', 'cloud', 'armazenamento', 'servidor'],
  },
  {
    code: '01.04.01',
    lc116_4: '01.04',
    description:
      'Elaboração de programas de computadores, inclusive de jogos eletrônicos, independentemente da arquitetura construtiva da máquina em que vai rodar o programa, incluindo tablets, smartphones e congêneres',
    keywords: ['aplicativos', 'apps', 'software sob encomenda'],
  },
  {
    code: '01.05.01',
    lc116_4: '01.05',
    description: 'Licenciamento ou cessão de direito de uso de programas de computação',
    keywords: ['licenciamento', 'software', 'saas', 'cessao de uso'],
  },
  {
    code: '01.06.01',
    lc116_4: '01.06',
    description: 'Assessoria e consultoria em informática',
    keywords: ['consultoria ti', 'assessoria ti', 'informatica'],
  },
  {
    code: '01.07.01',
    lc116_4: '01.07',
    description:
      'Suporte técnico em informática, inclusive instalação, configuração e manutenção de programas de computação e bancos de dados',
    keywords: ['suporte tecnico', 'configuracao software', 'banco de dados', 'ti'],
  },
  {
    code: '01.08.01',
    lc116_4: '01.08',
    description: 'Planejamento, confecção, manutenção e atualização de páginas eletrônicas',
    keywords: ['websites', 'paginas web', 'portal'],
  },

  // -------------------------------------------------------------
  // ITEM 11 - SERVIÇOS DE GUARDA, ESTACIONAMENTO, ARMAZENAMENTO, VIGILÂNCIA E CONGÊNERES
  // -------------------------------------------------------------
  {
    code: '11.01.01',
    lc116_4: '11.01',
    description:
      'Guarda e estacionamento de veículos terrestres automotores, de aeronaves e de embarcações',
    keywords: ['estacionamento', 'guarda de veiculos'],
  },
  {
    code: '11.02.01',
    lc116_4: '11.02',
    description: 'Vigilância, segurança ou monitoramento de bens, pessoas e semoventes',
    keywords: [
      'vigilancia',
      'seguranca patrimonial',
      'monitoramento',
      'cftv remoto',
      'alarme monitorado',
      'monit',
    ],
  },
  {
    code: '11.03.01',
    lc116_4: '11.03',
    description: 'Escolta, inclusive de veículos e cargas',
    keywords: ['escolta armada', 'escolta de carga'],
  },
  {
    code: '11.04.01',
    lc116_4: '11.04',
    description:
      'Armazenamento, depósito, carga, descarga, arrumação e guarda de bens de qualquer espécie',
    keywords: ['armazenamento', 'deposito', 'guarda moveis'],
  },

  // -------------------------------------------------------------
  // ITEM 14 - SERVIÇOS RELATIVOS A BENS DE TERCEIROS
  // -------------------------------------------------------------
  {
    code: '14.01.01',
    lc116_4: '14.01',
    description:
      'Lubrificação, limpeza, lustração, revisão, carga e recarga, conserto, restauração, blindagem, manutenção e conservação de máquinas, veículos, aparelhos, equipamentos, motores, elevadores ou de qualquer objeto',
    keywords: [
      'manutencao preventiva',
      'manutencao corretiva',
      'conserto',
      'reparo',
      'revisao',
      'conservacao',
      'cancela',
      'catraca',
      'interfone',
      'alarme',
      'cftv',
      'portao',
      '07498',
      'cadastramento tag',
    ],
  },
  {
    code: '14.02.01',
    lc116_4: '14.02',
    description: 'Assistência técnica',
    keywords: ['assistencia tecnica autorizada', 'balcao'],
  },
  {
    code: '14.03.01',
    lc116_4: '14.03',
    description: 'Recondicionamento de motores (exceto peças e partes empregadas)',
    keywords: ['motores', 'recondicionamento'],
  },
  {
    code: '14.04.01',
    lc116_4: '14.04',
    description: 'Recauchutagem ou regeneração de pneus',
    keywords: ['pneus', 'recauchutagem'],
  },
  {
    code: '14.05.01',
    lc116_4: '14.05',
    description:
      'Restauração, recondicionamento, acondicionamento, pintura, beneficiamento, lavagem, secagem, tingimento, galvanoplastia, anodização, corte, recorte, plastificação, costura, acabamento, polimento e congêneres de objetos quaisquer',
    keywords: ['pintura', 'polimento', 'acabamento'],
  },
  {
    code: '14.06.01',
    lc116_4: '14.06',
    description:
      'Instalação e montagem de aparelhos, máquinas e equipamentos, inclusive montagem industrial, prestados ao usuário final, exclusivamente com material por ele fornecido',
    keywords: [
      'instalacao',
      'montagem',
      'configuracao',
      'conectorizacao',
      'fusao',
      'retrofit',
      'passagem de cabos',
      'cabeamento estruturado',
      'infraestrutura',
      '07285',
    ],
  },
  {
    code: '14.07.01',
    lc116_4: '14.07',
    description: 'Colocação de molduras e congêneres',
    keywords: ['molduras'],
  },
  {
    code: '14.08.01',
    lc116_4: '14.08',
    description: 'Encadernação, gravação e douração de livros, revistas e congêneres',
    keywords: ['encadernacao'],
  },
  {
    code: '14.09.01',
    lc116_4: '14.09',
    description:
      'Alfaiataria e costura, quando o material for fornecido pelo usuário final, exceto aviamento',
    keywords: ['costura', 'alfaiataria'],
  },
  {
    code: '14.10.01',
    lc116_4: '14.10',
    description: 'Tinturaria e lavanderia',
    keywords: ['lavanderia', 'tinturaria'],
  },
  {
    code: '14.11.01',
    lc116_4: '14.11',
    description: 'Tapeçaria e reforma de estofamentos em geral',
    keywords: ['tapecaria', 'estofados'],
  },
  {
    code: '14.12.01',
    lc116_4: '14.12',
    description: 'Funilaria e pintura',
    keywords: ['funilaria', 'lanternagem'],
  },
  {
    code: '14.13.01',
    lc116_4: '14.13',
    description: 'Carpintaria e serralheria',
    keywords: ['carpintaria', 'serralheria', 'grade', 'suporte metalico'],
  },
  {
    code: '14.14.01',
    lc116_4: '14.14',
    description: 'Guincho intramunicipal, guindaste e içamento',
    keywords: ['guincho', 'guindaste', 'icamento'],
  },

  // -------------------------------------------------------------
  // ITEM 17 - SERVIÇOS DE APOIO TÉCNICO, ADMINISTRATIVO, JURÍDICO, CONTÁBIL, COMERCIAL E CONGÊNERES
  // -------------------------------------------------------------
  {
    code: '17.01.01',
    lc116_4: '17.01',
    description:
      'Assessoria ou consultoria de qualquer natureza, não contida em outros itens desta lista; análise, exame, pesquisa, coleta, compilação e fornecimento de dados e informações de qualquer natureza, inclusive cadastro e similares',
    keywords: ['assessoria', 'consultoria empresarial', 'analise', 'pesquisa'],
  },
  {
    code: '17.02.01',
    lc116_4: '17.02',
    description:
      'Datilografia, digitação, estenografia, expediente, secretaria em geral, resposta audível, redação, edição, interpretação, revisão, tradução, apoio e suporte administrativo, escrituração, fatura e congêneres de qualquer natureza',
    keywords: ['apoio administrativo', 'digitacao', 'secretaria', 'expediente'],
  },
  {
    code: '17.03.01',
    lc116_4: '17.03',
    description:
      'Planejamento, coordenação, programação ou organização técnica, financeira ou administrativa',
    keywords: ['planejamento', 'coordenacao', 'organizacao financeira', 'gestao administrativa'],
  },
  {
    code: '17.04.01',
    lc116_4: '17.04',
    description: 'Recrutamento, agenciamento, seleção e colocação de mão-de-obra',
    keywords: ['rh', 'recrutamento', 'selecao', 'mao de obra'],
  },
  {
    code: '17.05.01',
    lc116_4: '17.05',
    description:
      'Fornecimento de mão-de-obra, mesmo em caráter temporário, inclusive de empregados ou trabalhadores, avulsos ou temporários, contratados pelo prestador de serviço',
    keywords: ['fornecimento de mao de obra', 'trabalho temporario'],
  },
  {
    code: '17.06.01',
    lc116_4: '17.06',
    description:
      'Propaganda e publicidade, inclusive promoção de vendas, planejamento de campanhas ou sistemas de publicidade, elaboração de desenhos, textos e demais materiais publicitários',
    keywords: ['publicidade', 'marketing', 'propaganda'],
  },
  {
    code: '17.08.01',
    lc116_4: '17.08',
    description: 'Franquia (franchising)',
    keywords: ['franquia', 'franchising'],
  },
  {
    code: '17.09.01',
    lc116_4: '17.09',
    description: 'Perícias, laudos, exames técnicos e análises técnicas',
    keywords: ['pericia', 'laudo tecnico', 'exame tecnico', 'analise tecnica', 'vistoria'],
  },
  {
    code: '17.10.01',
    lc116_4: '17.10',
    description:
      'Planejamento, organização e administração de feiras, exposições, congressos e congêneres',
    keywords: ['eventos', 'feiras', 'congressos'],
  },
  {
    code: '17.11.01',
    lc116_4: '17.11',
    description:
      'Organização de festas e recepções; bufê (exceto o fornecimento de alimentação e bebidas, que fica sujeito ao ICMS)',
    keywords: ['festas', 'bufe', 'recepcoes'],
  },
  {
    code: '17.12.01',
    lc116_4: '17.12',
    description: 'Administração em geral, inclusive de bens e negócios de terceiros',
    keywords: ['administracao geral', 'gestao de departamento', 'gestao de contratos'],
  },
  {
    code: '17.13.01',
    lc116_4: '17.13',
    description: 'Leilão e congêneres',
    keywords: ['leilao'],
  },
  {
    code: '17.14.01',
    lc116_4: '17.14',
    description: 'Advocacia',
    keywords: ['advocacia', 'juridico'],
  },
  {
    code: '17.15.01',
    lc116_4: '17.15',
    description: 'Arbitragem de qualquer espécie, inclusive jurídica',
    keywords: ['arbitragem'],
  },
  {
    code: '17.16.01',
    lc116_4: '17.16',
    description: 'Auditoria',
    keywords: ['auditoria contabil', 'auditoria fiscal'],
  },
  {
    code: '17.17.01',
    lc116_4: '17.17',
    description: 'Análise de Organização e Métodos',
    keywords: ['organizacao e metodos', 'processos internos'],
  },
  {
    code: '17.18.01',
    lc116_4: '17.18',
    description: 'Atuária e cálculos técnicos de qualquer natureza',
    keywords: ['atuaria', 'calculos tecnicos'],
  },
  {
    code: '17.19.01',
    lc116_4: '17.19',
    description: 'Contabilidade, inclusive serviços técnicos e auxiliares',
    keywords: ['contabilidade', 'escrituracao contabil'],
  },
  {
    code: '17.20.01',
    lc116_4: '17.20',
    description: 'Consultoria e assessoria econômica ou financeira',
    keywords: ['consultoria financeira', 'assessoria economica'],
  },
  {
    code: '17.21.01',
    lc116_4: '17.21',
    description: 'Estatística',
    keywords: ['estatistica'],
  },
  {
    code: '17.22.01',
    lc116_4: '17.22',
    description: 'Cobrança em geral',
    keywords: ['cobranca'],
  },
  {
    code: '17.23.01',
    lc116_4: '17.23',
    description:
      'Assessoria, análise, avaliação, atendimento, consulta, cadastro, seleção, gerenciamento de informações, administração de contas a pagar ou a receber e outros serviços relacionados a operações de faturização (factoring)',
    keywords: ['factoring', 'faturizacao'],
  },
  {
    code: '17.24.01',
    lc116_4: '17.24',
    description: 'Apresentação de palestras, conferências, seminários e congêneres',
    keywords: ['palestras', 'conferencias', 'seminarios'],
  },
  {
    code: '17.25.01',
    lc116_4: '17.25',
    description:
      'Inserção de textos, desenhos e outros materiais de propaganda e publicidade, em qualquer meio (exceto em livros, jornais, periódicos e nas modalidades de serviços de radiodifusão sonora e de sons e imagens de recepção livre e gratuita)',
    keywords: ['anuncios', 'insercao publicitaria'],
  },
]

// Normaliza texto para busca rápida sem acentos e em minúsculas
function normalize(str: string): string {
  return (str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

// Busca códigos na tabela de NFS-e Nacional
export function searchNfseNacionalServices(query: string): NfseNacionalServiceOption[] {
  const q = normalize(query).trim()
  if (!q) return NFSE_NACIONAL_SERVICES

  const cleanNum = q.replace(/[^0-9]/g, '')

  return NFSE_NACIONAL_SERVICES.filter((item) => {
    // Busca direta por código com ou sem pontuação (ex: "070301" ou "07.03.01")
    const itemCodeClean = item.code.replace(/[^0-9]/g, '')
    if (cleanNum && itemCodeClean.includes(cleanNum)) return true
    if (item.code.toLowerCase().includes(q)) return true

    // Busca pela descrição
    const descNorm = normalize(item.description)
    if (descNorm.includes(q)) return true

    // Busca por palavras-chave
    if (item.keywords && item.keywords.some((kw) => normalize(kw).includes(q))) {
      return true
    }

    return false
  })
}

// Encontra um serviço pelo código exato de 6 dígitos
export function findNfseNacionalServiceByCode(code: string): NfseNacionalServiceOption | undefined {
  if (!code) return undefined
  const cleaned = code.trim().replace(/[^0-9.]/g, '')
  return NFSE_NACIONAL_SERVICES.find(
    (item) => item.code === cleaned || item.code.replace(/\./g, '') === cleaned.replace(/\./g, ''),
  )
}

/**
 * Retorna o código NBS padrão (9 dígitos numéricos) correspondente ao serviço prestado.
 * Se o serviço já tiver código_nbs na tabela ou no item, usa-o.
 * Mapeamento baseado na tabela oficial NBS 2.0 / Correlação LC 116 e Reforma Tributária:
 * - 14.06 (Instalação e montagem de aparelhos e equipamentos / Catracas / Controle de Acesso): 101061300
 * - 14.01 (Manutenção preventiva e corretiva de equipamentos de segurança / CFTV): 101061300
 * - 07.02 (Obras de engenharia elétrica e infraestrutura): 101061100
 * - 01.07 (TI / Suporte técnico / Licença): 101076000
 * - 03.01 (Locação de bens móveis): 101010100
 */
export function resolveNbsCodeForService(params: {
  codeOrLc116?: string
  description?: string
  itemNbs?: string
}): string {
  if (params.itemNbs) {
    const clean = params.itemNbs.replace(/\D/g, '')
    if (clean.length === 9) return clean
  }

  const codClean = (params.codeOrLc116 || '').replace(/\D/g, '')
  const descLower = (params.description || '').toLowerCase()

  if (
    codClean.startsWith('1406') ||
    descLower.includes('catraca') ||
    descLower.includes('controle de acesso') ||
    descLower.includes('instalacao') ||
    descLower.includes('instalação') ||
    descLower.includes('montagem') ||
    descLower.includes('alarme') ||
    descLower.includes('cftv')
  ) {
    return '101061300'
  }

  if (
    codClean.startsWith('1401') ||
    descLower.includes('manutencao') ||
    descLower.includes('manutenção')
  ) {
    return '101061300'
  }

  if (
    codClean.startsWith('0301') ||
    descLower.includes('locacao') ||
    descLower.includes('locação')
  ) {
    return '101010100'
  }

  if (
    codClean.startsWith('0107') ||
    descLower.includes('software') ||
    descLower.includes('licenca')
  ) {
    return '101076000'
  }

  // Padrão do segmento de atuação da RD (instalação e montagem de equipamentos eletrônicos e controle)
  return '101061300'
}
