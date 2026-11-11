// src/lib/fiscalGuards.ts
// Biblioteca estrutural de guardas fiscais pré-transmissão NF-e / NFS-e
// Previne recusas SEFAZ e desperdício de tentativas no provedor fiscal Focus NFe.

export interface ClienteFiscalContext {
  id?: string
  nome_razao?: string
  nome_fantasia?: string
  tipo?: 'PJ' | 'PF' | string
  documento?: string
  cpf_cnpj?: string
  tipo_contribuinte_icms?: 'contribuinte' | 'nao_contribuinte' | 'isento' | string
  inscricao_estadual?: string
  sem_ie?: boolean
}

export interface ResultadoGuardaFiscal {
  valido: boolean
  erro?: string
  inconsistencias: string[]
  codigo?: string
}

export function cleanIeDigits(val?: string | null): string {
  if (!val) return ''
  return String(val).replace(/\D/g, '').trim()
}

/**
 * Guarda estrutural de coerência entre Inscrição Estadual e tipo de contribuinte ICMS do destinatário.
 * Regras SEFAZ / Focus NFe para emissão de NF-e (Materiais / Produtos):
 * 1. Destinatário PJ com tipo_contribuinte_icms = "contribuinte": EXIGIR inscricao_estadual preenchida.
 * 2. Destinatário PJ com inscricao_estadual preenchida MAS tipo_contribuinte_icms = "nao_contribuinte" (ou sem_ie = true):
 *    BLOQUEAR, pois a nota sairia sem a IE e seria rejeitada pela SEFAZ.
 * 3. Destinatário PJ com tipo_contribuinte_icms = "isento": IE pode ser omitida (isento é válido), não bloquear.
 * 4. Destinatário PF: nunca exigir IE.
 */
export function validarCoerenciaIeContribuinteDestinatario(
  cliente?: ClienteFiscalContext | null,
): ResultadoGuardaFiscal {
  if (!cliente) {
    return { valido: true, inconsistencias: [] }
  }

  // Identificação PJ vs PF
  const docLimpo = (cliente.documento || cliente.cpf_cnpj || '').replace(/\D/g, '')
  const isPF = cliente.tipo === 'PF' || (docLimpo.length > 0 && docLimpo.length <= 11)
  if (isPF) {
    // Destinatário PF: nunca exigir IE
    return { valido: true, inconsistencias: [] }
  }

  const nomeExibicao = (cliente.nome_razao || cliente.nome_fantasia || 'Destinatário').trim()
  const rawIe = (cliente.inscricao_estadual || '').trim()
  const cleanIe = cleanIeDigits(rawIe)
  const semIe = Boolean(cliente.sem_ie)
  const tipoContribuinte = (cliente.tipo_contribuinte_icms || '').trim().toLowerCase()

  // 1. Destinatário PJ com tipo_contribuinte_icms = "contribuinte": EXIGIR inscricao_estadual preenchida.
  if (tipoContribuinte === 'contribuinte' && !cleanIe) {
    const msg = `Guarda fiscal: cliente ${nomeExibicao} marcado como CONTRIBUINTE de ICMS sem Inscrição Estadual no cadastro. Corrija o cadastro em Clientes antes de emitir.`
    return {
      valido: false,
      codigo: 'IE_OBRIGATORIA_CONTRIBUINTE',
      erro: msg,
      inconsistencias: [msg],
    }
  }

  // 2. Destinatário PJ com inscricao_estadual preenchida MAS tipo_contribuinte_icms = "nao_contribuinte" (ou sem_ie = true)
  if (cleanIe && (tipoContribuinte === 'nao_contribuinte' || semIe)) {
    const ieFormatada = rawIe || cleanIe
    const msg = `Guarda fiscal: cliente ${nomeExibicao} possui IE ${ieFormatada} no cadastro mas está classificado como NÃO CONTRIBUINTE. A nota sairia sem a IE e seria recusada. Corrija o tipo de contribuinte em Clientes (campo Contribuinte ICMS) ou remova a IE se realmente for não contribuinte.`
    return {
      valido: false,
      codigo: 'DIVERGENCIA_IE_NAO_CONTRIBUINTE',
      erro: msg,
      inconsistencias: [msg],
    }
  }

  // 3. Destinatário PJ com tipo_contribuinte_icms = "isento": IE pode ser omitida, válido.
  return { valido: true, inconsistencias: [] }
}

export interface TotTribNfseNacionalContext {
  isSimplesNacional: boolean
  percentualTotalTributosSimplesNacional?: number | null
  indicadorTotalTributacao?: number | null
}

/**
 * Guarda E0712 NFS-e Nacional:
 * Para emitente ME/EPP optante pelo Simples Nacional, o grupo totTrib leva
 * pTotTribSN (percentual_total_tributos_simples_nacional) e NUNCA indTotTrib (indicador_total_tributacao).
 */
export function validarTotTribSimplesNfseNacional(
  ctx: TotTribNfseNacionalContext,
): ResultadoGuardaFiscal {
  const inconsistencias: string[] = []

  if (ctx.isSimplesNacional) {
    if (
      ctx.percentualTotalTributosSimplesNacional === undefined ||
      ctx.percentualTotalTributosSimplesNacional === null ||
      isNaN(Number(ctx.percentualTotalTributosSimplesNacional)) ||
      Number(ctx.percentualTotalTributosSimplesNacional) <= 0
    ) {
      inconsistencias.push(
        'percentual_total_tributos_simples_nacional (pTotTribSN) ausente ou inválido',
      )
    }
    if (ctx.indicadorTotalTributacao !== undefined && ctx.indicadorTotalTributacao !== null) {
      inconsistencias.push(
        'indicador_total_tributacao (indTotTrib) não pode ser informado para ME/EPP (regra E0712)',
      )
    }
  }

  return {
    valido: inconsistencias.length === 0,
    erro: inconsistencias.length > 0 ? inconsistencias[0] : undefined,
    inconsistencias,
    codigo: inconsistencias.length > 0 ? 'E0712_TOTTRIB_INVALIDO' : undefined,
  }
}
