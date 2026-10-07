import { PDF_SERVICES } from './pdfServicesData'

// Reclassificação fiscal de serviços por PREFIXO (tolerando acentos e maiúsculas/minúsculas).
// GRUPO 1: instalacao, montagem, configuracao, conectorizacao, conexao, fixacao, fusao, reinstalacao, retrofit, organizacao
//   -> lc116: "14.06", item_lc116: "14.06", codigo_municipal: "07285", cnae: "43.21-5-00"
// GRUPO 2: manutencao, contrato de manutencao, conserto, reparo, desmontagem, diaria, reforma, remanejamento, remocao, substituicao, visita
//   -> lc116: "14.02", item_lc116: "14.02", codigo_municipal: "07498", cnae: "43.21-5-00"
// GRUPO 3: assessoria, projeto, consultoria, gestao
//   -> lc116: "07.03", item_lc116: "07.03", codigo_municipal: "01694", cnae: "71.12-0-00"
// GRUPO 4: monitoramento, gravacao, monit. (prefixo "monit")
//   -> lc116: "11.02", item_lc116: "11.02", codigo_municipal: "07870", cnae: "80.20-0-01"

export interface ServiceFiscalClassification {
  codigo_emissao: string // Código de emissão nacional / LC 116 (ex: "14.06")
  lc116: string // Subitem complementar LC 116 (ex: "14.06")
  codigo_municipal: string // Código municipal na prefeitura (ex: "07285")
  cnae: string
  rule: 1 | 2 | 3 | 4 | null
  matchedPrefix?: string
}

export function normalizeServicePrefix(text: string): string {
  return (text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

export const FISCAL_RULES = [
  // GRUPO 4: Monitoramento / gravação / monit. (mais específico, ex: "monit.")
  {
    group: 4 as const,
    prefixes: ['monitoramento', 'gravacao', 'monit'],
    data: {
      codigo_emissao: '11.02',
      lc116: '11.02',
      codigo_municipal: '07870',
      cnae: '80.20-0-01',
    },
  },
  // GRUPO 3: Assessoria, projeto, consultoria, gestão
  {
    group: 3 as const,
    prefixes: ['assessoria', 'projeto', 'consultoria', 'gestao'],
    data: {
      codigo_emissao: '07.03',
      lc116: '07.03',
      codigo_municipal: '01694',
      cnae: '71.12-0-00',
    },
  },
  // GRUPO 2: Manutenção, reparo, conserto, desmontagem, diária, visita, etc.
  // "contrato de manutencao" vem antes de "manutencao" por especificidade
  {
    group: 2 as const,
    prefixes: [
      'contrato de manutencao',
      'manutencao',
      'conserto',
      'reparo',
      'desmontagem',
      'diaria',
      'reforma',
      'remanejamento',
      'remocao',
      'substituicao',
      'visita',
    ],
    data: {
      codigo_emissao: '14.02',
      lc116: '14.02',
      codigo_municipal: '07498',
      cnae: '43.21-5-00',
    },
  },
  // GRUPO 1: Instalação, montagem, configuração, fixação, fusão, reinstalação, retrofit, organização
  {
    group: 1 as const,
    prefixes: [
      'reinstalacao',
      'instalacao',
      'montagem',
      'configuracao',
      'conectorizacao',
      'conexao',
      'fixacao',
      'fusao',
      'retrofit',
      'organizacao',
    ],
    data: {
      codigo_emissao: '14.06',
      lc116: '14.06',
      codigo_municipal: '07285',
      cnae: '43.21-5-00',
    },
  },
]

export function classifyFiscal(nome: string): ServiceFiscalClassification {
  const normalized = normalizeServicePrefix(nome)

  // Ordem de avaliação: Grupo 4 -> Grupo 3 -> Grupo 2 -> Grupo 1
  for (const r of FISCAL_RULES) {
    for (const prefix of r.prefixes) {
      if (normalized.startsWith(prefix)) {
        return {
          ...r.data,
          rule: r.group,
          matchedPrefix: prefix,
        }
      }
    }
  }

  // Sem correspondência: não altera códigos existentes
  return {
    codigo_emissao: '',
    lc116: '',
    codigo_municipal: '',
    cnae: '',
    rule: null,
  }
}

// Gera o array de dados para a migration PocketBase
export function generateMigrationData() {
  return PDF_SERVICES.map((item, idx) => {
    const fiscal = classifyFiscal(item.nome)
    const seq = String(idx + 9).padStart(4, '0') // inicia em SVC-0009
    return {
      codigo: `SVC-${seq}`,
      nome: item.nome,
      tipo: 'Serviço',
      preco_venda: item.preco,
      custo_unitario: 0,
      estoque_minimo: 0,
      status: 'Ativo',
      unidade_medida: 'SERVIÇO',
      cfop: '5.933',
      codigo_emissao: fiscal.codigo_emissao,
      lc116: fiscal.lc116,
      codigo_municipal: fiscal.codigo_municipal,
      cnae: fiscal.cnae,
      rule: fiscal.rule,
    }
  })
}
