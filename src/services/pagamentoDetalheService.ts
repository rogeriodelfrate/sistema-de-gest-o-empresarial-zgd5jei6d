/**
 * Detalhamento do pagamento na baixa de CONTAS A RECEBER (v0.0.981).
 *
 * Guarda a composição do recebimento (acréscimos, retenções, valor efetivo)
 * no PRÓPRIO registro da fatura — invoice.valor (documento fiscal) nunca é
 * alterado; a diferença vive no pagamento. A baixa sem detalhamento continua
 * gravando exatamente o payload de antes (regressão zero).
 *
 * Campos gravados (migração 1787100000019, prefixo pagamento_detalhe_*):
 *   pagamento_detalhe_json — composição completa (quem/quando/cada componente)
 *   pagamento_detalhe_por  — relation -> users (auditoria direta)
 *   pagamento_detalhe_em   — momento do registro
 *
 * Os campos voltam como parte do ÚNICO payload da baixa (sem segunda gravação
 * na fatura): o modal de baixa chama construirCamposDetalhe() e grava junto
 * com status/carteira/histórico que já existiam.
 *
 * Peça 2 (v0.0.982) — CONTAS A PAGAR: o mesmo padrão na coleção expenses
 * (migração 1787100000020, mesmos campos pagamento_detalhe_*). montarDetalhe/
 * construirCamposDetalhe são genéricos no valor (só leem .valor do registro);
 * motivoBaixaPagarComDetalhe monta o motivo com "efetivamente pago" sobre o
 * motivo que a baixa de despesa JÁ gravava antes. Zero em tudo = payload
 * idêntico ao de antes em ambos os fluxos.
 */
import type { ExpenseModel, InvoiceModel, PagamentoDetalhe } from '@/types/erp'

// Fonte única do tipo: @/types/erp. Reexportado aqui para que os consumidores
// do serviço (InvoicesList, ExpensesList, ServiceInvoicePayDialog) importem do
// serviço — sem duplicar definições.
export type { PagamentoDetalhe } from '@/types/erp'

export interface PagamentoDetalheInputs {
  multa: number
  jurosMora: number
  outrasTaxas: number
  retencaoImposto: number
  descontos: number
  observacoes: string
}

export const ZERO_INPUTS: PagamentoDetalheInputs = {
  multa: 0,
  jurosMora: 0,
  outrasTaxas: 0,
  retencaoImposto: 0,
  descontos: 0,
  observacoes: '',
}

/** Aceita vírgula decimal ("1.234,56" → 1234.56); negativo e NaN viram 0. */
export const parseValorDetalhe = (raw: string | number): number => {
  if (typeof raw === 'number') return raw > 0 ? raw : 0
  const limpo = String(raw || '')
    .trim()
    .replace(/\s/g, '')
    .replace(/\./g, '')
    .replace(',', '.')
  const n = Number(limpo)
  return !isNaN(n) && n > 0 ? n : 0
}

/** Soma calculada — NUNCA digitada: emissão + acréscimos − retenções. */
export const calcularValorEfetivo = (
  valorEmissao: number,
  inputs: PagamentoDetalheInputs,
): number => {
  const acresc = (inputs.multa || 0) + (inputs.jurosMora || 0) + (inputs.outrasTaxas || 0)
  const retenc = (inputs.retencaoImposto || 0) + (inputs.descontos || 0)
  return Math.round(((valorEmissao || 0) + acresc - retenc) * 100) / 100
}

/** Há algum componente preenchido? (zero em tudo = fluxo atual inalterado) */
export const temDetalhamento = (inputs: PagamentoDetalheInputs): boolean => {
  return (
    (inputs.multa || 0) > 0 ||
    (inputs.jurosMora || 0) > 0 ||
    (inputs.outrasTaxas || 0) > 0 ||
    (inputs.retencaoImposto || 0) > 0 ||
    (inputs.descontos || 0) > 0
  )
}

const fmtBRL = (v: number) => v.toFixed(2).replace('.', ',')

/**
 * Monta o objeto completo do detalhamento para gravar na fatura.
 * Validação na raiz: negativos recusados (throw); valor efetivo SEMPRE
 * recalculado aqui — nunca aceito digitado de fora.
 */
export const montarDetalhe = (
  invoice: Pick<InvoiceModel, 'valor'>,
  inputs: PagamentoDetalheInputs,
  usuario: { id?: string; nome?: string },
): PagamentoDetalhe => {
  const comps: Array<[string, number]> = [
    ['multa', inputs.multa],
    ['juros/mora', inputs.jurosMora],
    ['outras taxas', inputs.outrasTaxas],
    ['retenção de imposto', inputs.retencaoImposto],
    ['descontos', inputs.descontos],
  ]
  const negativos = comps.filter(([, v]) => Number(v) < 0)
  if (negativos.length > 0) {
    throw new Error(
      'Valores negativos não são permitidos no detalhamento do pagamento (' +
        negativos.map(([n]) => n).join(', ') +
        ').',
    )
  }
  const valorEmissao = Math.round((Number(invoice.valor) || 0) * 100) / 100
  return {
    versao: 1,
    registrado_em: new Date().toISOString(),
    registrado_por: usuario.id || '',
    registrado_por_nome: usuario.nome || '—',
    valor_emissao: valorEmissao,
    acrescimos: {
      multa: inputs.multa || 0,
      juros_mora: inputs.jurosMora || 0,
      outras_taxas: inputs.outrasTaxas || 0,
    },
    retencoes: {
      retencao_imposto: inputs.retencaoImposto || 0,
      descontos: inputs.descontos || 0,
    },
    valor_efetivo: calcularValorEfetivo(valorEmissao, inputs),
    observacoes: (inputs.observacoes || '').trim(),
  }
}

/**
 * Campos do detalhamento para entrar no payload ÚNICO da baixa (uma gravação
 * só na fatura, junto com status/carteira/histórico já existentes).
 */
export const construirCamposDetalhe = (detalhe: PagamentoDetalhe): Record<string, any> => ({
  pagamento_detalhe_json: detalhe,
  pagamento_detalhe_por: detalhe.registrado_por || undefined,
  pagamento_detalhe_em: new Date().toISOString().replace('T', ' ').slice(0, 19) + '.000Z',
})

/**
 * Motivo da entrada de histórico da baixa, agora com a composição do
 * recebimento quando houver acréscimos/retenções.
 */
export const motivoBaixaComDetalhe = (meioPagamento: string, detalhe: PagamentoDetalhe): string => {
  const base = `Baixa efetuada com vinculação de carteira. Meio: ${meioPagamento}`
  const diferenca = Math.round((detalhe.valor_efetivo - detalhe.valor_emissao) * 100) / 100
  if (diferenca === 0) {
    return `${base}. Valor efetivamente recebido: R$ ${fmtBRL(detalhe.valor_efetivo)}`
  }
  const partes: string[] = []
  const { multa, juros_mora, outras_taxas } = detalhe.acrescimos
  const { retencao_imposto, descontos } = detalhe.retencoes
  if (multa > 0) partes.push(`multa R$ ${fmtBRL(multa)}`)
  if (juros_mora > 0) partes.push(`juros/mora R$ ${fmtBRL(juros_mora)}`)
  if (outras_taxas > 0) partes.push(`outras taxas R$ ${fmtBRL(outras_taxas)}`)
  if (retencao_imposto > 0) partes.push(`retenção de imposto R$ ${fmtBRL(retencao_imposto)}`)
  if (descontos > 0) partes.push(`descontos R$ ${fmtBRL(descontos)}`)
  return (
    `${base}. Valor efetivamente recebido: R$ ${fmtBRL(detalhe.valor_efetivo)} ` +
    `(emissão R$ ${fmtBRL(detalhe.valor_emissao)}; ${partes.join('; ')})`
  )
}

/** Lê o detalhamento gravado numa fatura (JSON pode vir string/objeto/bytes). */
export const lerDetalhe = (invoice: InvoiceModel | null | undefined): PagamentoDetalhe | null => {
  if (!invoice) return null
  let json: any = (invoice as any).pagamento_detalhe_json
  if (!json) return null
  if (Array.isArray(json)) {
    // PocketBase/JSVM pode devolver o json como bytes de caracteres
    json = json.map((c: any) => String.fromCharCode(Number(c) || 0)).join('')
  }
  if (typeof json === 'string') {
    try {
      json = JSON.parse(json)
    } catch {
      return null
    }
  }
  if (!json || typeof json !== 'object') return null
  if (
    json.valor_efetivo === undefined &&
    json.acrescimos === undefined &&
    json.retencoes === undefined
  )
    return null
  return json as PagamentoDetalhe
}

/** Houve diferença entre o que foi recebido/pago e o valor da emissão? */
export const detalheTemDiferenca = (detalhe: PagamentoDetalhe): boolean => {
  const somaAcresc =
    (detalhe.acrescimos?.multa || 0) +
    (detalhe.acrescimos?.juros_mora || 0) +
    (detalhe.acrescimos?.outras_taxas || 0)
  const somaRetenc =
    (detalhe.retencoes?.retencao_imposto || 0) + (detalhe.retencoes?.descontos || 0)
  return Math.round((somaAcresc + somaRetenc) * 100) / 100 !== 0
}

// ---------------------------------------------------------------------------
// PEÇA 2 (v0.0.982) — CONTAS A PAGAR (coleção expenses: despesas e parcelas de
// notas de entrada). Mesmos campos pagamento_detalhe_* (migração
// 1787100000020), mesma regra: valor original da despesa NUNCA muda; a soma é
// sempre calculada; zero em tudo = payload idêntico ao de antes.
// ---------------------------------------------------------------------------

/**
 * Motivo da entrada de histórico da baixa de CONTAS A PAGAR, com a composição
 * do pagamento. Recebe o motivo que a baixa JÁ gravava antes ("Pagamento
 * efetuado com baixa em carteira") e acrescenta a composição — sem detalhe,
 * devolve o motivo original intocado (regressão zero).
 */
export const motivoBaixaPagarComDetalhe = (
  motivoOriginal: string,
  detalhe: PagamentoDetalhe,
): string => {
  const diferenca = Math.round((detalhe.valor_efetivo - detalhe.valor_emissao) * 100) / 100
  const partes: string[] = []
  const { multa, juros_mora, outras_taxas } = detalhe.acrescimos
  const { retencao_imposto, descontos } = detalhe.retencoes
  if (multa > 0) partes.push(`multa R$ ${fmtBRL(multa)}`)
  if (juros_mora > 0) partes.push(`juros/mora R$ ${fmtBRL(juros_mora)}`)
  if (outras_taxas > 0) partes.push(`outras taxas R$ ${fmtBRL(outras_taxas)}`)
  if (retencao_imposto > 0) partes.push(`retenção de imposto R$ ${fmtBRL(retencao_imposto)}`)
  if (descontos > 0) partes.push(`descontos R$ ${fmtBRL(descontos)}`)
  const cauda =
    diferenca === 0
      ? `Valor efetivamente pago: R$ ${fmtBRL(detalhe.valor_efetivo)}`
      : `Valor efetivamente pago: R$ ${fmtBRL(detalhe.valor_efetivo)} (emissão R$ ${fmtBRL(detalhe.valor_emissao)}; ${partes.join('; ')})`
  return motivoOriginal ? `${motivoOriginal}. ${cauda}` : cauda
}

/**
 * Lê o detalhamento gravado num lançamento de contas a pagar (expense) —
 * mesmo formato de invoice (JSON pode vir string/objeto/bytes).
 */
export const lerDetalheExpense = (
  expense: Pick<ExpenseModel, 'pagamento_detalhe_json'> | null | undefined,
): PagamentoDetalhe | null => {
  if (!expense) return null
  let json: any = (expense as any).pagamento_detalhe_json
  if (!json) return null
  if (Array.isArray(json)) {
    // PocketBase/JSVM pode devolver o json como bytes de caracteres
    json = json.map((c: any) => String.fromCharCode(Number(c) || 0)).join('')
  }
  if (typeof json === 'string') {
    try {
      json = JSON.parse(json)
    } catch {
      return null
    }
  }
  if (!json || typeof json !== 'object') return null
  if (
    json.valor_efetivo === undefined &&
    json.acrescimos === undefined &&
    json.retencoes === undefined
  )
    return null
  return json as PagamentoDetalhe
}
