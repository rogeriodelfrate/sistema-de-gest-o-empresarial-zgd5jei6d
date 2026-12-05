import defaultPb from '@/lib/pocketbase/client'
import type { AccountingInvoiceModel } from '@/types/erp'
import type { ContabCsvLinha } from '@/services/contabCanceladasCsv'

/**
 * Serviço da seção "Notas canceladas" na Contabilidade (parte 2).
 *
 * O hook da parte 1 (lib_accounting_rule.js) MARCA o lançamento com
 * status_lancamento='cancelado' em vez de apagar — preservando número,
 * data, cliente, valor e motivo. Este serviço lê esses lançamentos e os
 * agrega por competência para a tela do mês escolhido.
 *
 * Regra permanente respeitada: NADA aqui altera o hook, a emissão fiscal
 * nem o filtro de canceladas — é só leitura + mapeamento para a tela/CSV.
 */
/**
 * Lançamentos que representam NOTA FISCAL de verdade (não fatura comercial).
 * Lançamentos automáticos usavam o número da fatura (REC-xxxx) como fallback
 * quando a nota saía sem numero_nfe_oficial/numero_rps — esses casos mostravam
 * "REC-xxx" na Contabilidade, misturando fatura com nota fiscal. A regra é:
 * origem manual é sempre nota (o usuário digita o número da nota);
 * origem sistema só quando o numero_nota NÃO é um número de fatura (REC-…).
 */
export const isLancamentoNotaFiscal = (l: {
  origem_lancamento?: string
  numero_nota?: string
}): boolean => {
  if ((l.origem_lancamento || 'manual') !== 'sistema') return true
  const numeroNota = (l.numero_nota || '').trim()
  return numeroNota === '' || !/^REC/i.test(numeroNota)
}

/**
 * Ordenação ÚNICA da Contabilidade por NÚMERO DA NOTA (pedido do usuário:
 * nada de mistura com DPS/outra chave). Comparação numérica natural —
 * "1085" vem depois de "999" — com fallback alfabético pt-BR para números
 * não puramente numéricos. Notas sem número vão por último.
 */
const extrairSequencia = (numero: string): number => {
  const match = (numero || '').trim().match(/(\d+)\s*$/)
  return match ? parseInt(match[1], 10) : NaN
}

type ComNumero = { numero_nota?: string; numero?: string }

export const compararPorNumeroNota = <T extends ComNumero>(a: T, b: T): number => {
  const numA = (a.numero_nota ?? a.numero ?? '').trim()
  const numB = (b.numero_nota ?? b.numero ?? '').trim()
  const na = extrairSequencia(numA)
  const nb = extrairSequencia(numB)
  const fa = Number.isFinite(na)
  const fb = Number.isFinite(nb)
  if (fa && fb && na !== nb) return nb - na // nº maior (mais recente) primeiro
  if (fa !== fb) return fa ? -1 : 1 // numeradas antes de "(sem número)"
  return numA.localeCompare(numB, 'pt-BR')
}

export const contabCanceladasService = {
  /**
   * Todos os lançamentos marcados como cancelados pelo hook, que representam
   * nota fiscal (lançamentos-sistema com numero_nota de fatura REC ficam fora).
   */
  async listCancelados(): Promise<AccountingInvoiceModel[]> {
    try {
      const records = await defaultPb.collection('accounting_invoices').getFullList({
        filter: `status_lancamento = 'cancelado'`,
        sort: '-data_emissao',
      })
      return (records as unknown as AccountingInvoiceModel[]).filter(isLancamentoNotaFiscal)
    } catch {
      return []
    }
  },

  /**
   * Cancelados de uma competência (YYYY-MM), enriquecidos com o motivo
   * gravado no hook (cancel_motivo) e a nota de origem (para "Ver nota").
   */
  async listCanceladosByCompetencia(
    competencia: string,
  ): Promise<Array<AccountingInvoiceModel & { motivo?: string }>> {
    const todos = await this.listCancelados()
    const doMes = todos.filter((l) => (l.competencia || '') === competencia)

    // Enriquecer com motivo do cancelamento
    return doMes.map((l) => {
      const motivo = (l as { cancel_motivo?: string }).cancel_motivo?.trim() || ''
      return { ...l, motivo }
    })
  },
}

/**
 * Linhas do CSV / seção do mês na Contabilidade:
 * - "Notas autorizadas": lançamentos ativos (status_lancamento != 'cancelado')
 *   que somam ao faturamento;
 * - "Notas canceladas": lançamentos marcados como cancelados — listados à
 *   parte, SEM somar.
 *
 * Campo "tipo": vem do lançamento (produto/servico). Fatura bipartida
 * (nota_divisao != 'unica') vira "Serviço + Produto" no CSV por extenso.
 *
 * AMBOS os blocos saem ordenados pelo NÚMERO DA NOTA (compararPorNumeroNota)
 * — a exportação .xlsx herda exatamente esta sequência.
 */
export const buildContabBlocos = (
  competencia: string,
  lancamentos: AccountingInvoiceModel[],
  cancelados: Array<AccountingInvoiceModel & { motivo?: string }>,
): ContabBlocos => {
  // Só notas fiscais: lançamentos-sistema com numero_nota de fatura (REC-xxxx)
  // são faturas comerciais, não notas — ficam fora do Excel também.
  const notas = lancamentos.filter(isLancamentoNotaFiscal)
  const doMes = notas.filter((l) => (l.competencia || '') === competencia)

  const autorizadas = doMes.filter(
    (l) => (l as { status_lancamento?: string }).status_lancamento !== 'cancelado',
  )

  const mapMotivo = new Map<string, string>()
  cancelados.forEach((c) => mapMotivo.set(c.id, c.motivo || ''))

  const linhasAutorizadas: ContabCsvLinha[] = autorizadas.map((l) => ({
    numero: l.numero_nota || '',
    data: l.data_emissao || '',
    cliente: l.cliente || '',
    tipo: l.tipo,
    bipartida: (l as { nota_divisao?: string }).nota_divisao
      ? (l as { nota_divisao?: string }).nota_divisao !== 'unica'
      : false,
    valor: l.valor_total || 0,
    situacao: 'Autorizada',
    motivo: '',
  }))

  const linhasCanceladas: ContabCsvLinha[] = cancelados.map((l) => ({
    numero: l.numero_nota || '',
    data: l.data_emissao || '',
    cliente: l.cliente || '',
    tipo: l.tipo,
    bipartida: (l as { nota_divisao?: string }).nota_divisao
      ? (l as { nota_divisao?: string }).nota_divisao !== 'unica'
      : false,
    valor: l.valor_total || 0,
    situacao: 'Cancelada',
    motivo: mapMotivo.get(l.id) || '',
  }))

  // Ordenação única por NÚMERO DA NOTA (nada de DPS/outra chave na sequência)
  linhasAutorizadas.sort(compararPorNumeroNota)
  linhasCanceladas.sort(compararPorNumeroNota)

  return { autorizadas: linhasAutorizadas, canceladas: linhasCanceladas }
}

export interface ContabBlocos {
  autorizadas: ContabCsvLinha[]
  canceladas: ContabCsvLinha[]
}

// Re-export para a tela usar o mesmo tipo do utilitário de CSV
export type { ContabCsvLinha } from '@/services/contabCanceladasCsv'
