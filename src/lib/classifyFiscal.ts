import { PDF_SERVICES } from './pdfServicesData'

// Reclassificação fiscal de serviços por PREFIXO (tolerando acentos e maiúsculas/minúsculas).
// GRUPO 1: instalacao, montagem, configuracao, conectorizacao, conexao, fixacao, fusao, reinstalacao, retrofit, organizacao
//   -> lc116: "14.06", item_lc116: "14.06", codigo_municipal: "07285", cnae: "43.21-5-00"
// GRUPO 2: manutencao, contrato de manutencao, conserto, reparo, desmontagem, diaria, reforma, remanejamento, remocao, substituicao, visita
//   -> lc116: "14.01", item_lc116: "14.01", codigo_municipal: "07498", cnae: "43.21-5-00"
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

export type TipoContribuinteIcms = 'contribuinte' | 'isento' | 'nao_contribuinte'
export type RegimeTributarioTomador =
  | 'empresa_lucro_real'
  | 'empresa_presumido'
  | 'simples'
  | 'orgao_publico'
  | 'orgao_publico_sem_retencao'
  | 'nao_aplicavel'

// LC 87/96 art. 7º §2º: alíquota interestadual de 7% quando o DESTINO for
// Norte, Nordeste, Centro-Oeste ou Espírito Santo (emitente SP / S/SE).
// Demais destinos interestaduais: 12%. Operação intra-SP: alíquota interna inalterada.
export const UFS_ALIQUOTA_INTERESTADUAL_7 = [
  'AC',
  'AL',
  'AP',
  'AM',
  'BA',
  'CE',
  'DF',
  'ES',
  'GO',
  'MA',
  'MT',
  'MS',
  'PA',
  'PB',
  'PE',
  'PI',
  'RN',
  'RO',
  'RR',
  'SE',
] as const

const SET_UF_ALIQUOTA_7: Record<string, true> = Object.fromEntries(
  UFS_ALIQUOTA_INTERESTADUAL_7.map((uf) => [uf, true as const]),
)

export interface FiscalOperationRulesInput {
  ufEmitente?: string
  ufDestinatario?: string
  tipoContribuinteIcms?: TipoContribuinteIcms | string
  regimeTributarioTomador?: RegimeTributarioTomador | string
  semIe?: boolean
  inscricaoEstadual?: string
  aliquotaInternaDestino?: number // Default: 18% para a maioria dos estados
}

export interface FiscalOperationRulesResult {
  isInterestadual: boolean
  tipoContribuinte: TipoContribuinteIcms
  regimeTomador: RegimeTributarioTomador
  // NF-e Materiais
  exigeDifal: boolean
  aliquotaIcmsInterestadual: number // ex: 12 (interestadual padrão SP->outros estados exceto sul/sudeste) ou 0
  cfopSugerido: string // ex: "5102" intraestadual, "6102" interestadual revenda, "6108" interestadual consumidor final não contribuinte
  indicadorIeDestinatario: 1 | 2 | 9 // 1: Contribuinte, 2: Isento, 9: Não Contribuinte
  mensagemFiscalNfe: string
  // NFS-e Serviços
  issRetido: boolean
  motivoRetencaoIss?: string
  mensagemFiscalNfse: string
}

export function determineFiscalOperationRules(
  input: FiscalOperationRulesInput,
): FiscalOperationRulesResult {
  const ufEmit = (input.ufEmitente || 'SP').trim().toUpperCase()
  const ufDest = (input.ufDestinatario || 'SP').trim().toUpperCase()
  const isInterestadual = ufEmit !== ufDest

  // Tipo de contribuinte com fallback para semIe e inscricaoEstadual
  let tipoContr: TipoContribuinteIcms = 'nao_contribuinte'
  if (
    input.tipoContribuinteIcms === 'contribuinte' ||
    input.tipoContribuinteIcms === 'isento' ||
    input.tipoContribuinteIcms === 'nao_contribuinte'
  ) {
    tipoContr = input.tipoContribuinteIcms as TipoContribuinteIcms
  } else if (input.semIe) {
    tipoContr = 'nao_contribuinte'
  } else if (input.inscricaoEstadual && input.inscricaoEstadual.trim().length > 0) {
    tipoContr = 'contribuinte'
  }

  // Regime tributário do tomador
  let regimeTomador: RegimeTributarioTomador = 'nao_aplicavel'
  if (
    input.regimeTributarioTomador === 'empresa_lucro_real' ||
    input.regimeTributarioTomador === 'empresa_presumido' ||
    input.regimeTributarioTomador === 'simples' ||
    input.regimeTributarioTomador === 'orgao_publico' ||
    input.regimeTributarioTomador === 'orgao_publico_sem_retencao' ||
    input.regimeTributarioTomador === 'nao_aplicavel'
  ) {
    regimeTomador = input.regimeTributarioTomador as RegimeTributarioTomador
  }

  // Indicador de IE na SEFAZ (indIEDest)
  // 1 = Contribuinte ICMS
  // 2 = Contribuinte isento de Inscrição no cadastro de Contribuintes
  // 9 = Não Contribuinte, que pode ou não possuir Inscrição Estadual no Cadastro de Contribuintes do ICMS
  let indicadorIeDestinatario: 1 | 2 | 9 = 9
  if (tipoContr === 'contribuinte') {
    indicadorIeDestinatario = 1
  } else if (tipoContr === 'isento') {
    indicadorIeDestinatario = 2
  } else {
    indicadorIeDestinatario = 9
  }

  // Regra DIFAL: interestadual + consumidor final não contribuinte (ou isento)
  // Alíquota interestadual saindo de SP (LC 87/96 art. 7º §2º): 7% para destinos
  // Norte/Nordeste/Centro-Oeste/ES; 12% para demais destinos interestaduais (Sul/Sudeste exceto ES).
  // Regra padrão solicitada: interestadual para contribuinte aplica ICMS interestadual (7% ou 12% conforme UF de destino)
  // sem DIFAL; não contribuinte para outra UF gera DIFAL (EC 87/2015).
  let exigeDifal = false
  let aliquotaIcmsInterestadual = 0
  let cfopSugerido = isInterestadual ? '6102' : '5102'
  let mensagemFiscalNfe = ''

  if (isInterestadual) {
    if (tipoContr === 'nao_contribuinte') {
      exigeDifal = true
      cfopSugerido = '6108' // Venda de mercadoria adquirida ou recebida de terceiros, destinada a não contribuinte
      mensagemFiscalNfe = `Operação interestadual (${ufEmit} -> ${ufDest}) para destinatário Não Contribuinte: incidência de DIFAL (partilha de ICMS consumidor final - EC 87/2015).`
    } else if (tipoContr === 'isento') {
      exigeDifal = true
      cfopSugerido = '6108'
      mensagemFiscalNfe = `Operação interestadual (${ufEmit} -> ${ufDest}) para destinatário Isento de ICMS: aplicação de regras de consumidor final com DIFAL.`
    } else {
      // Contribuinte do ICMS em outra UF
      exigeDifal = false
      aliquotaIcmsInterestadual = SET_UF_ALIQUOTA_7[ufDest] ? 7 : 12
      cfopSugerido = '6102' // Venda de mercadoria adquirida ou recebida de terceiros para contribuinte
      mensagemFiscalNfe = `Operação interestadual (${ufEmit} -> ${ufDest}) para Contribuinte do ICMS: alíquota interestadual ${aliquotaIcmsInterestadual}% (LC 87/96 art. 7º §2º — 7% N/NE/CO/ES, 12% demais) sem DIFAL consumidor final.`
    }
  } else {
    mensagemFiscalNfe = `Operação interna (${ufEmit}): CFOP 5102 / tributação estadual normal sem DIFAL.`
  }

  // Regra de ISS (NFS-e de Serviços): Órgão Público exige retenção na fonte do ISS.
  // Órgão Público sem Retenção tem comportamento idêntico ao privado: NENHUMA retenção automática.
  let issRetido = false
  let motivoRetencaoIss: string | undefined = undefined
  let mensagemFiscalNfse = 'Prestação de serviços tributada no município do prestador.'

  if (regimeTomador === 'orgao_publico') {
    issRetido = true
    motivoRetencaoIss =
      'Tomador é órgão da Administração Pública Direta ou Indireta: retenção de ISS e tributos federais obrigatória na fonte conforme legislação municipal e federal.'
    mensagemFiscalNfse =
      'Tomador Órgão Público: NFS-e com indicação de ISS Retido na fonte pelo tomador.'
  } else if (regimeTomador === 'orgao_publico_sem_retencao') {
    issRetido = false
    mensagemFiscalNfse =
      'Tomador Órgão Público sem Retenção: NFS-e sem retenção na fonte (gera Carta de Isenção automática).'
  }

  return {
    isInterestadual,
    tipoContribuinte: tipoContr,
    regimeTomador,
    exigeDifal,
    aliquotaIcmsInterestadual,
    cfopSugerido,
    indicadorIeDestinatario,
    mensagemFiscalNfe,
    issRetido,
    motivoRetencaoIss,
    mensagemFiscalNfse,
  }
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
      codigo_emissao: '14.01',
      lc116: '14.01',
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

/**
 * Resolve o CFOP de 4 dígitos para itens de materiais/produtos com base na operação fiscal.
 * Regras do projeto:
 * - Operação interna (mesma UF): 5xxx (ex: 5102 para venda)
 * - Operação interestadual para contribuinte ICMS: 6xxx (ex: 6102 para venda)
 * - Operação interestadual para não contribuinte / isento: 6xxx (ex: 6108 venda consumidor final com DIFAL)
 */
export function resolveItemCfopForOperation(params: {
  cfopBase?: string | number
  isInterestadual: boolean
  tipoContribuinte?: TipoContribuinteIcms | string
}): string {
  const isInter = Boolean(params.isInterestadual)
  const tipoContr = params.tipoContribuinte || 'nao_contribuinte'
  const rawClean = String(params.cfopBase || '').replace(/\D/g, '')

  if (!rawClean || rawClean === '5102' || rawClean === '6102' || rawClean === '6108') {
    if (isInter) {
      return tipoContr === 'contribuinte' ? '6102' : '6108'
    }
    return '5102'
  }

  if (rawClean.length === 4) {
    const firstDigit = rawClean.charAt(0)
    const suffix = rawClean.substring(1)

    if (isInter) {
      if (firstDigit === '5') {
        if (suffix === '101') return tipoContr === 'contribuinte' ? '6101' : '6107'
        if (suffix === '102') return tipoContr === 'contribuinte' ? '6102' : '6108'
        if (suffix === '405') return tipoContr === 'contribuinte' ? '6404' : '6108'
        return '6' + suffix
      }
      if (firstDigit === '6') {
        if (rawClean === '6102' && tipoContr !== 'contribuinte') return '6108'
        if (rawClean === '6108' && tipoContr === 'contribuinte') return '6102'
        return rawClean
      }
      return tipoContr === 'contribuinte' ? '6102' : '6108'
    } else {
      if (firstDigit === '6') {
        if (suffix === '108' || suffix === '102') return '5102'
        if (suffix === '107' || suffix === '101') return '5101'
        return '5' + suffix
      }
      return rawClean
    }
  }

  return isInter ? (tipoContr === 'contribuinte' ? '6102' : '6108') : '5102'
}

/**
 * Resolve o identificador de local de destino (idDest no XML da NF-e / local_destino na Focus NFe):
 * 1 = Operação interna (mesma UF)
 * 2 = Operação interestadual (UFs distintas)
 * 3 = Operação com exterior
 */
export function resolveLocalDestino(ufEmitente?: string, ufDestinatario?: string): 1 | 2 | 3 {
  const ufEmit = String(ufEmitente || 'SP')
    .trim()
    .substring(0, 2)
    .toUpperCase()
  const ufDest = String(ufDestinatario || '')
    .trim()
    .substring(0, 2)
    .toUpperCase()
  if (ufDest === 'EX') return 3
  if (!ufDest || ufDest === ufEmit) return 1
  return 2
}

/**
 * Valida a consistência entre o CFOP e o idDest (local_destino):
 * CFOP 6xxx exige idDest=2; CFOP 5xxx exige idDest=1; CFOP 7xxx exige idDest=3.
 */
export function validateCfopIdDestConsistency(
  cfop: string | number,
  localDestino: number,
): string | null {
  const clean = String(cfop || '').replace(/\D/g, '')
  const idDest = Number(localDestino) || 1
  if (!clean || clean.length !== 4) {
    return `CFOP inválido ("${cfop}"). Deve conter 4 dígitos numéricos.`
  }
  if (clean.startsWith('6') && idDest !== 2) {
    return `Inconsistência pré-emissão SEFAZ: CFOP interestadual (${clean}) exige idDest=2, mas foi informado idDest=${idDest}.`
  }
  if (clean.startsWith('5') && idDest !== 1) {
    return `Inconsistência pré-emissão SEFAZ: CFOP interno (${clean}) exige idDest=1, mas foi informado idDest=${idDest}.`
  }
  if (clean.startsWith('7') && idDest !== 3) {
    return `Inconsistência pré-emissão SEFAZ: CFOP de exterior (${clean}) exige idDest=3, mas foi informado idDest=${idDest}.`
  }
  return null
}

/**
 * REGRA PERMANENTE: Frete é SEMPRE campo dedicado da fatura e da NF-e (valor_frete),
 * NUNCA item com NCM/CFOP em orçamento, proposta ou fatura.
 *
 * Utiliza o MESMO critério da migração 1741500270 e dos hooks de emissão
 * (route_provider_emit.js / cron_invoices.js) para identificar itens de frete.
 */
export function isFreteItem(
  item:
    | {
        nome?: string
        nome_item?: string
        cfop?: string
        tipo_item?: string
        tipo?: string
      }
    | string,
): boolean {
  if (!item) return false
  if (typeof item === 'string') {
    const nome = item.toLowerCase().trim()
    return nome.includes('frete') || nome.includes('despacho')
  }
  const nome = String(item.nome || item.nome_item || '')
    .toLowerCase()
    .trim()
  const cfop = String(item.cfop || '').replace(/\D/g, '')

  return (
    cfop.startsWith('5353') ||
    cfop.startsWith('6353') ||
    nome.includes('frete') ||
    nome.includes('despacho')
  )
}

/**
 * Alias de isFreteItem para chamadas com nome ou item
 */
export const isItemFrete = isFreteItem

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
