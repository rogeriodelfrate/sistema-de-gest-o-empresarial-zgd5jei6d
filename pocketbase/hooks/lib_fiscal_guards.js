// pocketbase/hooks/lib_fiscal_guards.js
// Biblioteca canônica de guardas fiscais pré-transmissão NF-e / NFS-e
// Compartilhada em todos os endpoints de emissão fiscal.

function cleanDigitsGuard(val) {
  if (!val) return ''
  return String(val).replace(/\D/g, '').trim()
}

/**
 * Valida a coerência entre Inscrição Estadual e tipo de contribuinte ICMS do destinatário.
 *
 * Regras:
 * 1. Destinatário PJ com tipo_contribuinte_icms = "contribuinte":
 *    EXIGIR inscricao_estadual preenchida. Se vazia -> bloquear.
 * 2. Destinatário PJ com inscricao_estadual preenchida MAS tipo_contribuinte_icms = "nao_contribuinte" (ou sem_ie = true):
 *    BLOQUEAR com mensagem explicativa sobre divergência.
 * 3. Destinatário PJ com tipo_contribuinte_icms = "isento":
 *    IE pode ser omitida (isento é válido), não bloquear.
 * 4. Destinatário PF:
 *    Nunca exigir IE.
 */
function validarCoerenciaIeContribuinteDestinatario(cliente) {
  if (!cliente) {
    return { valido: true, inconsistencias: [] }
  }

  // Identificação PJ vs PF
  var tipoCliente = ''
  var docCliente = ''
  var nomeCliente = 'Destinatário'
  var tipoContribuinte = ''
  var rawIe = ''
  var semIe = false

  // Suporte a Record do PocketBase ou objeto JS simples
  if (typeof cliente.getString === 'function') {
    tipoCliente = (cliente.getString('tipo') || '').trim()
    docCliente = cleanDigitsGuard(cliente.getString('documento'))
    nomeCliente = (
      cliente.getString('nome_razao') ||
      cliente.getString('nome_fantasia') ||
      'Destinatário'
    ).trim()
    tipoContribuinte = (cliente.getString('tipo_contribuinte_icms') || '').trim().toLowerCase()
    rawIe = (cliente.getString('inscricao_estadual') || '').trim()
    semIe = typeof cliente.getBool === 'function' ? cliente.getBool('sem_ie') : false
  } else {
    tipoCliente = (cliente.tipo || '').trim()
    docCliente = cleanDigitsGuard(cliente.documento || cliente.cpf_cnpj)
    nomeCliente = (cliente.nome_razao || cliente.nome_fantasia || 'Destinatário').trim()
    tipoContribuinte = (cliente.tipo_contribuinte_icms || '').trim().toLowerCase()
    rawIe = (cliente.inscricao_estadual || '').trim()
    semIe = Boolean(cliente.sem_ie)
  }

  var isPF = tipoCliente === 'PF' || (docCliente.length > 0 && docCliente.length <= 11)
  if (isPF) {
    // 4. Destinatário PF: nunca exigir IE
    return { valido: true, inconsistencias: [] }
  }

  var cleanIe = cleanDigitsGuard(rawIe)

  // 1. Destinatário PJ com tipo_contribuinte_icms = "contribuinte": EXIGIR inscricao_estadual preenchida.
  if (tipoContribuinte === 'contribuinte' && !cleanIe) {
    var msg1 =
      'Guarda fiscal: cliente ' +
      nomeCliente +
      ' marcado como CONTRIBUINTE de ICMS sem Inscrição Estadual no cadastro. Corrija o cadastro em Clientes antes de emitir.'
    return {
      valido: false,
      codigo: 'IE_OBRIGATORIA_CONTRIBUINTE',
      erro: msg1,
      inconsistencias: [msg1],
    }
  }

  // 2. Destinatário PJ com inscricao_estadual preenchida MAS tipo_contribuinte_icms = "nao_contribuinte" (ou sem_ie = true)
  if (cleanIe && (tipoContribuinte === 'nao_contribuinte' || semIe)) {
    var ieFormatada = rawIe || cleanIe
    var msg2 =
      'Guarda fiscal: cliente ' +
      nomeCliente +
      ' possui IE ' +
      ieFormatada +
      ' no cadastro mas está classificado como NÃO CONTRIBUINTE. A nota sairia sem a IE e seria recusada. Corrija o tipo de contribuinte em Clientes (campo Contribuinte ICMS) ou remova a IE se realmente for não contribuinte.'
    return {
      valido: false,
      codigo: 'DIVERGENCIA_IE_NAO_CONTRIBUINTE',
      erro: msg2,
      inconsistencias: [msg2],
    }
  }

  // 3. Destinatário PJ com tipo_contribuinte_icms = "isento": IE pode ser omitida (isento é válido), não bloquear.
  return { valido: true, inconsistencias: [] }
}

var __libFiscalGuards = {
  cleanDigits: cleanDigitsGuard,
  validarCoerenciaIeContribuinteDestinatario: validarCoerenciaIeContribuinteDestinatario,
}

if (typeof globalThis !== 'undefined') {
  globalThis.__libFiscalGuards = __libFiscalGuards
}
module.exports = __libFiscalGuards
console.log('[LIB_CARREGADA] lib_fiscal_guards.js | via require')
