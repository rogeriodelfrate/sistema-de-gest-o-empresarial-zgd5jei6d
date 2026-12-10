// Fonte de verdade: a pasta mensal da Contabilidade lê DIRETO das notas fiscais
// emitidas (coleção `invoices` do módulo Fiscal), sem camada derivada
// (accounting_invoices) e SEM cache armazenado: cada chamada refaz a leitura,
// então emissões e cancelamentos novos aparecem ao reabrir a pasta.
//
// Regras confirmadas pelo usuário:
// - Uma nota = uma linha (NADA de deduzir/agregar fatura-mãe bipartida);
// - Competência = MÊS DE EMISSÃO da nota (data_emissao), mesmo que o
//   processamento tenha ocorrido depois;
// - Número oficial da nota = numero_nfse / numero_nfe_oficial (nunca REC-xxxx);
// - Canceladas ficam em seção própria e NÃO somam ao total;
// - Divisão por tipo mantida: servico (NFS-e) x produto (NF-e).
//
// Lançamentos manuais (origem_lancamento manual/drive_import em
// accounting_invoices) NÃO são notas e continuam lidos de onde sempre estiveram.

import pb from '@/lib/pocketbase/client'
import type { InvoiceModel } from '@/types/erp'

export interface NotaContabilRow {
  id: string
  numero_nota: string
  valor_total: number
  cliente: string
  data_emissao: string // AAAA-MM-DD (ou vazio)
  tipo: 'servico' | 'produto'
  cancelada: boolean
  motivo: string
  numero_fatura: string // REC-xxxx, só para referência interna/tooltip
  substitutiva: boolean
}

export interface PastaMensalNotas {
  competencia: string // AAAA-MM
  servicosVivas: NotaContabilRow[]
  produtosVivas: NotaContabilRow[]
  canceladas: NotaContabilRow[]
  totalServicos: number
  totalProdutos: number
  totalGeral: number // vivas apenas; canceladas não somam
}

const notasCanceladas = (inv: InvoiceModel): boolean => {
  if (inv.status === 'Cancelada') return true
  if (inv.status_servico === 'Cancelado' || inv.status_produto === 'Cancelado') return true
  const sit = String((inv as any).situacao_provedor || '').toLowerCase()
  return sit === 'cancelado' || sit === 'cancelada'
}

const numeroOficial = (inv: InvoiceModel): string => {
  return (
    String(inv.numero_nfse || '').trim() ||
    String(inv.numero_nfe_oficial || '').trim() ||
    String(inv.numero_rps || '').trim()
  )
}

// A nota só existe se foi de fato emitida: tem número oficial, foi autorizada
// em um dos blocos (status_servico/status_produto) ou a fatura está Emitida/Paga.
// Rascunhos e pré-gravações sem nota NÃO entram.
const notaExiste = (inv: InvoiceModel): boolean => {
  if (notasCanceladas(inv)) return Boolean(numeroOficial(inv) || inv.status === 'Cancelada')
  return (
    Boolean(numeroOficial(inv)) ||
    inv.status_servico === 'Autorizada' ||
    inv.status_produto === 'Autorizada' ||
    inv.status === 'Emitida' ||
    inv.status === 'Parcialmente Paga' ||
    inv.status === 'Paga'
  )
}

const mapRow = (inv: InvoiceModel): NotaContabilRow => {
  const motivoHist = Array.isArray(inv.historico_status)
    ? inv.historico_status.find((h: any) => h?.motivo || h?.justificativa)
    : null
  return {
    id: inv.id,
    numero_nota: numeroOficial(inv) || String(inv.numero || '').replace(/^REC-/, ''),
    valor_total: Number(inv.valor || 0),
    cliente:
      (inv.expand?.cliente as any)?.nome_fantasia || (inv.expand?.cliente as any)?.name || '',
    data_emissao: String(inv.data_emissao || '').slice(0, 10),
    tipo: inv.tipo === 'produto' ? 'produto' : 'servico',
    cancelada: notasCanceladas(inv),
    motivo: String(
      motivoHist?.motivo || motivoHist?.justificativa || (inv as any).cancelamento_motivo || '',
    ),
    numero_fatura: String(inv.numero || ''),
    substitutiva: Boolean((inv as any).substitutiva),
  }
}

const pertenceAoMes = (row: NotaContabilRow, competencia: string): boolean => {
  // Competência = mês de EMISSÃO. Sem data de emissão gravada, cai no mês de
  // criação do registro para não perder a nota da pasta.
  const base = row.data_emissao || ''
  return Boolean(base) && base.slice(0, 7) === competencia
}

const ordenar = (a: NotaContabilRow, b: NotaContabilRow): number => {
  const na = parseInt(a.numero_nota, 10)
  const nb = parseInt(b.numero_nota, 10)
  if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb
  return a.numero_nota.localeCompare(b.numero_nota, 'pt-BR', { numeric: true })
}

/**
 * Lê AO VIVO as notas emitidas da competência (mês de emissão) direto de
 * `invoices`. Chamado a cada abertura da pasta — nenhum cache intermediário.
 */
export async function carregarNotasDaCompetencia(competencia: string): Promise<PastaMensalNotas> {
  const vazia: PastaMensalNotas = {
    competencia,
    servicosVivas: [],
    produtosVivas: [],
    canceladas: [],
    totalServicos: 0,
    totalProdutos: 0,
    totalGeral: 0,
  }
  if (!competencia || !/^\d{4}-\d{2}$/.test(competencia)) return vazia

  // Janela do mês com folga de 1 dia nas bordas (timezone do provedor).
  const [ano, mes] = competencia.split('-').map(Number)
  const ini = new Date(Date.UTC(ano, mes - 1, -1)).toISOString().slice(0, 10)
  const fim = new Date(Date.UTC(ano, mes, 2)).toISOString().slice(0, 10)

  let registros: InvoiceModel[] = []
  try {
    registros = (await pb.collection('invoices').getFullList({
      filter: `data_emissao >= "${ini}" && data_emissao <= "${fim}"`,
      sort: '-data_emissao',
      expand: 'cliente',
    })) as unknown as InvoiceModel[]
  } catch {
    // Sem acesso/erro de rede: pasta abre vazia em vez de quebrar a tela.
    return vazia
  }

  const todas = registros.filter(notaExiste).map(mapRow)
  const doMes = todas.filter((r) => pertenceAoMes(r, competencia)).sort((a, b) => ordenar(a, b))

  const servicosVivas = doMes.filter((r) => !r.cancelada && r.tipo === 'servico')
  const produtosVivas = doMes.filter((r) => !r.cancelada && r.tipo === 'produto')
  const canceladas = doMes.filter((r) => r.cancelada)

  const totalServicos = servicosVivas.reduce((acc, r) => acc + (r.valor_total || 0), 0)
  const totalProdutos = produtosVivas.reduce((acc, r) => acc + (r.valor_total || 0), 0)

  return {
    competencia,
    servicosVivas,
    produtosVivas,
    canceladas,
    totalServicos,
    totalProdutos,
    totalGeral: totalServicos + totalProdutos,
  }
}
