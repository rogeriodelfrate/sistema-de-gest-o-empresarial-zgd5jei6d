// src/lib/fiscalIssRetention.ts
/**
 * Módulo Canônico de Regras de Retenção de ISS (NFS-e Nacional / RD Gestão ERP)
 *
 * Base Legal:
 * - LC 116/2003, Art. 6º, §2º, II (com redação dada pela LC 157/2016):
 *   Subitens sujeitos a retenção obrigatória na fonte por tomador PESSOA JURÍDICA:
 *   3.05, 7.02, 7.04, 7.05, 7.09, 7.10, 7.12, 7.16, 7.17, 7.19, 11.02, 17.05 e 17.10.
 * - LC 123/2006, Art. 21, §4º (com redação dada pela LC 155/2016):
 *   Permite retenção de ISS para emitente ME/EPP do Simples Nacional nos casos do Art. 3º e 6º §2º II da LC 116.
 * - A retenção pelo tomador PJ exige a informação da ALÍQUOTA EFETIVA do Anexo III (baseada no RBT12).
 * - Tomador Pessoa Física NÃO retém pelo inciso II (apenas PJ).
 * - Serviços fora da lista (ex.: Software 1.05, Instalação 14.01) NUNCA sofrem retenção.
 * - Serviços com retenção e sem retenção NÃO podem sair na mesma nota (itens mistos proibidos).
 */

export const SUBITENS_LC116_RETENCAO_PJ = [
  '3.05',
  '7.02',
  '7.04',
  '7.05',
  '7.09',
  '7.10',
  '7.12',
  '7.16',
  '7.17',
  '7.19',
  '11.02',
  '17.05',
  '17.10',
] as const

/**
 * Normaliza código LC 116 para comparação (ex.: "11.02", "1102", "11.2" -> "11.02")
 */
export function normalizarCodigoLc116(codigo?: string | null): string {
  if (!codigo) return ''
  const limpo = String(codigo).trim()
  if (limpo.includes('.')) {
    const parts = limpo.split('.')
    const item = parts[0].padStart(2, '0')
    const sub = parts[1].padStart(2, '0')
    return `${Number(item)}.${sub}`
  }
  const digits = limpo.replace(/\D/g, '')
  if (digits.length >= 3) {
    const sub = digits.slice(-2)
    const item = digits.slice(0, -2)
    return `${Number(item)}.${sub}`
  }
  return limpo
}

/**
 * Verifica se um subitem LC 116 está na lista de retenção obrigatória por PJ
 */
export function isLc116SujeitoRetencaoPj(codigoLc116?: string | null): boolean {
  if (!codigoLc116) return false
  const norm = normalizarCodigoLc116(codigoLc116)
  const limpoDigits = String(codigoLc116).replace(/\D/g, '')

  return SUBITENS_LC116_RETENCAO_PJ.some((s) => {
    if (s === norm) return true
    const sDigits = s.replace(/\D/g, '')
    if (limpoDigits.length >= 3 && (limpoDigits === sDigits || limpoDigits.startsWith(sDigits))) {
      return true
    }
    return false
  })
}

/**
 * Verifica se o tomador/cliente é Pessoa Jurídica (CNPJ com 14 dígitos)
 */
export function isTomadorPessoaJuridica(cpfCnpj?: string | null): boolean {
  if (!cpfCnpj) return false
  const digits = String(cpfCnpj).replace(/\D/g, '')
  return digits.length === 14
}

export function extrairDocumentoCliente(cliente?: ClienteParaAnaliseRetencao | null): string {
  if (!cliente) return ''
  const anyCli = cliente as Record<string, unknown>
  return String(cliente.cpf_cnpj || anyCli.documento || anyCli.cnpj || anyCli.cpf || '').trim()
}

export interface ItemParaAnaliseRetencao {
  nome?: string
  lc116?: string | null
  tipo?: string | null
  tipo_item?: string | null
  is_servico?: boolean
  codigo_municipal?: string | null
}

export interface ClienteParaAnaliseRetencao {
  cpf_cnpj?: string | null
  nome_razao?: string | null
  regime_tributario_tomador?: string | null
  classificacao?: string | null
}

export interface ResultadoAnaliseRetencaoIss {
  deveReterIss: boolean
  tipoRetencao: 1 | 2 | 3 // 1: Não Retido, 2: Retido pelo Tomador, 3: Retido pelo Intermediário
  tipoRetencaoLabel: string
  isTomadorPj: boolean
  isOrgaoPublicoComRetencao: boolean
  isOrgaoPublicoSemRetencao: boolean
  motivo: string
  temItensRetencao: boolean
  temItensSemRetencao: boolean
  itensMistosConflitantes: boolean
  mensagemConflitoMisto?: string
  itensComRetencaoNomes: string[]
  itensSemRetencaoNomes: string[]
}

// Alias de tipo para retrocompatibilidade
export type AnaliseRetencaoIss = ResultadoAnaliseRetencaoIss

export interface FaixaSimplesAnexoIII {
  faixa: number
  limiteSuperior: number
  aliquotaNominal: number
  deducao: number
  percentualIss: number
}

export const TABELA_SIMPLES_ANEXO_III: FaixaSimplesAnexoIII[] = [
  {
    faixa: 1,
    limiteSuperior: 180000.0,
    aliquotaNominal: 0.06,
    deducao: 0.0,
    percentualIss: 33.5,
  },
  {
    faixa: 2,
    limiteSuperior: 360000.0,
    aliquotaNominal: 0.112,
    deducao: 9360.0,
    percentualIss: 32.0,
  },
  {
    faixa: 3,
    limiteSuperior: 720000.0,
    aliquotaNominal: 0.135,
    deducao: 17640.0,
    percentualIss: 32.5,
  },
  {
    faixa: 4,
    limiteSuperior: 1800000.0,
    aliquotaNominal: 0.16,
    deducao: 35640.0,
    percentualIss: 32.5,
  },
  {
    faixa: 5,
    limiteSuperior: 3600000.0,
    aliquotaNominal: 0.21,
    deducao: 125640.0,
    percentualIss: 33.5,
  },
  {
    faixa: 6,
    limiteSuperior: 4800000.0,
    aliquotaNominal: 0.33,
    deducao: 648000.0,
    percentualIss: 0.0,
  },
]

export interface ResultadoCalculoAliquotaSimples {
  rbt12: number
  faixa: number
  aliquotaNominal: number
  aliquotaEfetivaTotal: number
  aliquotaIss: number
}

/**
 * Calcula a alíquota efetiva do Anexo III do Simples Nacional e a alíquota de ISS resultante.
 * Se rbt12 não for informado, usa o piso da 1ª faixa (R$ 180.000 / 6% nominal / ~2.01% ISS -> 2% mínimo legal).
 */
export function calcularAliquotaEfetivaSimplesAnexoIII(
  rbt12: number = 0,
): ResultadoCalculoAliquotaSimples {
  let faixaEncontrada = TABELA_SIMPLES_ANEXO_III[0]
  for (let f = 0; f < TABELA_SIMPLES_ANEXO_III.length; f++) {
    if (rbt12 <= TABELA_SIMPLES_ANEXO_III[f].limiteSuperior) {
      faixaEncontrada = TABELA_SIMPLES_ANEXO_III[f]
      break
    }
  }
  if (rbt12 > TABELA_SIMPLES_ANEXO_III[TABELA_SIMPLES_ANEXO_III.length - 1].limiteSuperior) {
    faixaEncontrada = TABELA_SIMPLES_ANEXO_III[TABELA_SIMPLES_ANEXO_III.length - 1]
  }

  let aliquotaEfetivaTotal = faixaEncontrada.aliquotaNominal
  if (rbt12 > 180000.0 && faixaEncontrada.deducao > 0) {
    aliquotaEfetivaTotal =
      (rbt12 * faixaEncontrada.aliquotaNominal - faixaEncontrada.deducao) / rbt12
  }
  if (aliquotaEfetivaTotal < 0.06) {
    aliquotaEfetivaTotal = 0.06
  }

  let aliquotaIss = aliquotaEfetivaTotal * (faixaEncontrada.percentualIss / 100)
  if (aliquotaIss < 0.02) aliquotaIss = 0.02
  if (aliquotaIss > 0.05) aliquotaIss = 0.05

  const percentualTotalSimples = Number((aliquotaEfetivaTotal * 100).toFixed(2))
  const percentualIssFinal = Number((aliquotaIss * 100).toFixed(2))

  return {
    rbt12,
    faixa: faixaEncontrada.faixa,
    aliquotaNominal: faixaEncontrada.aliquotaNominal,
    aliquotaEfetivaTotal: percentualTotalSimples,
    aliquotaIss: percentualIssFinal,
  }
}

/**
 * Analisa os itens e o tomador para determinar automaticamente a retenção de ISS e validar guarda de itens mistos
 */
// Alias retrocompatíveis com todas as convenções de nomes do projeto
export const determinarRetencaoIssAutomatica = analisarRetencaoIss
export const calcularAliquotaSimplesAnexoIII = calcularAliquotaEfetivaSimplesAnexoIII

export function analisarRetencaoIss(
  itens: ItemParaAnaliseRetencao[],
  cliente?: ClienteParaAnaliseRetencao | null,
): ResultadoAnaliseRetencaoIss {
  const doc = extrairDocumentoCliente(cliente)
  const isPj = isTomadorPessoaJuridica(doc)

  const regimeTomador = (cliente?.regime_tributario_tomador || '').trim()
  const classif = (cliente?.classificacao || '').trim()

  const isOrgaoPublicoSemRetencao =
    regimeTomador === 'orgao_publico_sem_retencao' || classif === 'Órgão Público sem Retenção'
  const isOrgaoPublicoComRetencao =
    !isOrgaoPublicoSemRetencao && (regimeTomador === 'orgao_publico' || classif === 'Órgão Público')

  const itensComRetencaoNomes: string[] = []
  const itensSemRetencaoNomes: string[] = []

  for (const item of itens) {
    const nome = item.nome || 'Item de Serviço'
    const isServico =
      item.is_servico !== undefined
        ? item.is_servico
        : item.tipo === 'servico' ||
          item.tipo_item === 'servico' ||
          Boolean(item.lc116) ||
          Boolean(item.codigo_municipal)

    // Se for apenas material/produto, não entra na regra de ISS
    if (!isServico && item.tipo === 'produto') {
      continue
    }

    if (isLc116SujeitoRetencaoPj(item.lc116)) {
      itensComRetencaoNomes.push(`${nome} (LC ${item.lc116 || '11.02'})`)
    } else {
      itensSemRetencaoNomes.push(`${nome} (LC ${item.lc116 || '1.05/Geral'})`)
    }
  }

  const temItensRetencao = itensComRetencaoNomes.length > 0
  const temItensSemRetencao = itensSemRetencaoNomes.length > 0

  // Se há itens de serviço na lista:
  // Conflito misto só ocorre se o cliente é PJ (onde a retenção seria acionada para o grupo retido)
  // e temos serviços que obrigam retenção misturados com serviços que NÃO obrigam na mesma nota.
  const itensMistosConflitantes = isPj && temItensRetencao && temItensSemRetencao

  let mensagemConflitoMisto: string | undefined = undefined
  if (itensMistosConflitantes) {
    mensagemConflitoMisto =
      'Emissão mista bloqueada: o documento contém itens com retenção obrigatória de ISS ' +
      `[${itensComRetencaoNomes.join(', ')}] e itens sem retenção [${itensSemRetencaoNomes.join(', ')}]. ` +
      'Conforme as regras fiscais, serviços com retenção na fonte não podem ser faturados na mesma NFS-e de serviços sem retenção.'
  }

  let deveReterIss = false
  let tipoRetencao: 1 | 2 | 3 = 1
  let tipoRetencaoLabel = 'Não Retida'
  let motivo = 'ISS não retido. Tributação padrão no município do prestador via Simples Nacional.'

  if (isOrgaoPublicoComRetencao) {
    deveReterIss = true
    tipoRetencao = 2
    tipoRetencaoLabel = 'Retido pelo Tomador (Órgão Público)'
    motivo = 'Tomador é Órgão Público: retenção obrigatória de ISS na fonte.'
  } else if (isOrgaoPublicoSemRetencao) {
    deveReterIss = false
    tipoRetencao = 1
    tipoRetencaoLabel = 'Não Retida (Carta de Isenção)'
    motivo = 'Tomador enquadrado como Órgão Público sem Retenção (Simples Nacional - Anexo III).'
  } else if (isPj && temItensRetencao) {
    deveReterIss = true
    tipoRetencao = 2
    tipoRetencaoLabel = 'Retido pelo Tomador (PJ - LC 116 art. 6º §2º II)'
    motivo =
      'Serviço com retenção obrigatória (LC 116 art. 6º §2º II / monitoramento 11.02) ' +
      'prestado a Tomador Pessoa Jurídica. Retenção autorizada pela LC 123 art. 21 §4º à alíquota efetiva do Anexo III.'
  } else if (!isPj && temItensRetencao) {
    deveReterIss = false
    tipoRetencao = 1
    tipoRetencaoLabel = 'Não Retida (Tomador PF)'
    motivo =
      'Tomador é Pessoa Física: a retenção obrigatória do art. 6º §2º II da LC 116 aplica-se exclusivamente a tomadores pessoas jurídicas.'
  } else {
    deveReterIss = false
    tipoRetencao = 1
    tipoRetencaoLabel = 'Não Retida'
    motivo =
      'Serviço fora da lista de retenção obrigatória (ex.: software 1.05 / instalação 14.01). Não há retenção de ISS.'
  }

  return {
    deveReterIss,
    tipoRetencao,
    tipoRetencaoLabel,
    isTomadorPj: isPj,
    isOrgaoPublicoComRetencao,
    isOrgaoPublicoSemRetencao,
    motivo,
    temItensRetencao,
    temItensSemRetencao,
    itensMistosConflitantes,
    mensagemConflitoMisto,
    itensComRetencaoNomes,
    itensSemRetencaoNomes,
  }
}
