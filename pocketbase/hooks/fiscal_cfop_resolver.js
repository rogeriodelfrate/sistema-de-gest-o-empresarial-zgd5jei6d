// pocketbase/hooks/fiscal_cfop_resolver.js
// Helper centralizado e canônico para resolução e validação de CFOP conforme a operação fiscal
// Regras do Projeto:
// 1. Mesma UF do emitente (SP) -> CFOP 5xxx (ex.: 5102 para venda)
// 2. Outra UF com destinatário contribuinte de ICMS -> CFOP 6xxx (ex.: 6102 para venda)
// 3. Outra UF com destinatário não contribuinte / isento -> CFOP 6xxx (ex.: 6108 para venda a consumidor final com DIFAL)
// 4. Se o item tiver CFOP de outra natureza (ex.: 5949 outra saída, 5905 remessa, 5101 fabricação),
//    manter a terminação e derivar o dígito inicial da operação (5 -> 6 no interestadual, 6 -> 5 no interno).

function cleanDigitsCfop(val) {
  if (!val) return ''
  return String(val).replace(/\D/g, '')
}

/**
 * Resolve o CFOP de 4 dígitos estritamente compatível com a operação.
 * @param {object} params
 * @param {string|number} params.cfopBase CFOP original do produto ou item
 * @param {boolean} params.isInterestadual Se a UF do destinatário != UF do emitente
 * @param {string} params.tipoContribuinte 'contribuinte' | 'isento' | 'nao_contribuinte'
 * @returns {string} CFOP de 4 dígitos (ex.: "5102", "6102", "6108")
 */
function resolveCfopForOperation(params) {
  const isInter = Boolean(params.isInterestadual)
  const tipoContr = params.tipoContribuinte || 'nao_contribuinte'
  const rawClean = cleanDigitsCfop(params.cfopBase)

  // Variação padrão de venda de mercadoria adquirida de terceiros
  if (!rawClean || rawClean === '5102' || rawClean === '6102' || rawClean === '6108') {
    if (isInter) {
      return tipoContr === 'contribuinte' ? '6102' : '6108'
    } else {
      return '5102'
    }
  }

  // Se o item tem 4 dígitos específicos (ex: 5949, 5905, 5101, 5405)
  if (rawClean.length === 4) {
    const firstDigit = rawClean.charAt(0)
    const suffix = rawClean.substring(1)

    if (isInter) {
      if (firstDigit === '5') {
        // Mapear variações conhecidas de venda
        if (suffix === '101') {
          return tipoContr === 'contribuinte' ? '6101' : '6107'
        }
        if (suffix === '102') {
          return tipoContr === 'contribuinte' ? '6102' : '6108'
        }
        if (suffix === '405') {
          return tipoContr === 'contribuinte' ? '6404' : '6108'
        }
        // Demais casos (ex.: 5949 -> 6949, 5905 -> 6905)
        return '6' + suffix
      }
      if (firstDigit === '6') {
        if (rawClean === '6102' && tipoContr !== 'contribuinte') return '6108'
        if (rawClean === '6108' && tipoContr === 'contribuinte') return '6102'
        return rawClean
      }
      return tipoContr === 'contribuinte' ? '6102' : '6108'
    } else {
      // Operação Interna: primeiro dígito deve ser 5
      if (firstDigit === '6') {
        if (suffix === '108' || suffix === '102') return '5102'
        if (suffix === '107' || suffix === '101') return '5101'
        return '5' + suffix
      }
      if (firstDigit === '5') {
        return rawClean
      }
      return '5102'
    }
  }

  // Fallback seguro baseado na operação
  if (isInter) {
    return tipoContr === 'contribuinte' ? '6102' : '6108'
  }
  return '5102'
}

/**
 * Valida a consistência de um CFOP para a operação.
 * Retorna mensagem de erro se o CFOP for inválido ou incompatível, ou null se válido.
 */
function validateCfopForOperation(cfopResolved, isInterestadual) {
  const clean = cleanDigitsCfop(cfopResolved)
  if (!clean || clean.length !== 4) {
    return `CFOP inválido ("${cfopResolved}"). Deve conter 4 dígitos numéricos.`
  }
  if (isInterestadual && !clean.startsWith('6')) {
    return `Operação interestadual exige CFOP 6xxx (recebido: ${clean}).`
  }
  if (!isInterestadual && !clean.startsWith('5')) {
    return `Operação interna exige CFOP 5xxx (recebido: ${clean}).`
  }
  return null
}

globalThis.__resolveCfopForOperation = resolveCfopForOperation
globalThis.__validateCfopForOperation = validateCfopForOperation
