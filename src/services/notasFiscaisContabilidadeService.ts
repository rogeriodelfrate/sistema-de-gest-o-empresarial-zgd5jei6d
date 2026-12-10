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
import type { InvoiceModel, StatusChangeLog } from '@/types/erp'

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

export interface NotasDoPeriodo {
  competenciaInicio: string // AAAA-MM
  competenciaFim: string // AAAA-MM
  /** Notas vivas (não canceladas) do intervalo, ordenadas pelo nº da nota */
  vivas: NotaContabilRow[]
  /** Notas canceladas do intervalo, ordenadas pelo nº da nota */
  canceladas: NotaContabilRow[]
}

// Cancelamento provado (v0.0.991): status = 'Cancelada' na fatura + motivo
// gravado em historico_status. Os blocos bipartidos (status_servico /
// status_produto = 'Cancelado') são o mesmo evento refletido por bloco.
// situacao_provedor NÃO existe em invoices (é campo de inbound_invoices) —
// nunca usado aqui como filtro (regra: campo suspeito esconde defeitos).
const notasCanceladas = (inv: InvoiceModel): boolean =>
  inv.status === 'Cancelada' ||
  inv.status_servico === 'Cancelado' ||
  inv.status_produto === 'Cancelado'

// Precedência do número OFICIAL da nota (nunca o nº da fatura REC):
// numero_nfse → numero_nfe_oficial → numero_provedor → 'S/N'.
const numeroOficial = (inv: InvoiceModel): string =>
  String(inv.numero_nfse || '').trim() ||
  String(inv.numero_nfe_oficial || '').trim() ||
  String(inv.numero_provedor || '').trim()

// A nota só existe se foi de fato emitida: tem número oficial, foi autorizada
// em um dos blocos (status_servico/status_produto) ou a fatura está
// Emitida/Paga. Rascunhos, pré-gravações (ex.: substitutiva pendente) e a
// fatura-MÃE bipartida (nota_divisao='mae', apenas agregadora da família — as
// NOTAS são as filhas) NÃO entram.
const notaExiste = (inv: InvoiceModel): boolean => {
  if ((inv.nota_divisao || '') === 'mae') return false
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

// Motivo do cancelamento: campo real do StatusChangeLog é `motivo`
// (o hook de cancelamento grava novo_status='Cancelada' + motivo lá).
const motivoCancelamento = (inv: InvoiceModel): string => {
  const hist = Array.isArray(inv.historico_status) ? inv.historico_status : []
  const doCancelamento = hist.filter((h: StatusChangeLog) =>
    (h?.novo_status || '').toLowerCase().startsWith('cancelad'),
  )
  const ultimo = doCancelamento[doCancelamento.length - 1]
  return String(ultimo?.motivo || '').trim()
}

const nomeCliente = (inv: InvoiceModel): string => {
  const c = inv.expand?.cliente as
    | { nome_razao_social?: string; nome_fantasia?: string; nome?: string }
    | undefined
  return c?.nome_razao_social || c?.nome_fantasia || c?.nome || inv.cliente || ''
}

const mapRow = (inv: InvoiceModel): NotaContabilRow => ({
  id: inv.id,
  numero_nota: numeroOficial(inv) || 'S/N',
  valor_total: Number(inv.valor || 0),
  cliente: nomeCliente(inv) || 'Cliente não identificado',
  data_emissao: String(inv.data_emissao || '').slice(0, 10),
  tipo: inv.tipo === 'produto' ? 'produto' : 'servico',
  cancelada: notasCanceladas(inv),
  motivo: motivoCancelamento(inv),
  numero_fatura: String(inv.numero || ''),
  substitutiva: Boolean(inv.substitutiva),
})

// Ordenação crescente pelo NÚMERO DA NOTA (001, 002, 010, 033...).
const ordenar = (a: NotaContabilRow, b: NotaContabilRow): number => {
  const na = parseInt(a.numero_nota, 10)
  const nb = parseInt(b.numero_nota, 10)
  if (Number.isFinite(na) && Number.isFinite(nb) && na !== nb) return na - nb
  return a.numero_nota.localeCompare(b.numero_nota, 'pt-BR', { numeric: true })
}

/**
 * Lê AO VIVO as notas emitidas da JANELA de competências (mês de emissão)
 * direto de `invoices`, numa única consulta — sem cache intermediário.
 * Chamado a cada abertura da página/modal, troca de período ou Atualizar.
 */
const carregarPorJanela = async (
  competenciaInicio: string,
  competenciaFim: string,
): Promise<NotaContabilRow[]> => {
  if (!competenciaInicio || !competenciaFim) return []
  if (!/^\d{4}-\d{2}$/.test(competenciaInicio) || !/^\d{4}-\d{2}$/.test(competenciaFim)) return []
  if (competenciaFim < competenciaInicio) return []

  const [anoStr, mesStr] = competenciaFim.split('-')
  const ultimoDia = new Date(parseInt(anoStr, 10), parseInt(mesStr, 10), 0).getDate()

  // Janela do mês de EMISSÃO (competência = emissão, decisão do usuário).
  const dataInicioIso = `${competenciaInicio}-01 00:00:00.000Z`
  const dataFimIso = `${competenciaFim}-${String(ultimoDia).padStart(2, '0')} 23:59:59.999Z`

  let registros: InvoiceModel[] = []
  try {
    // Sem filtro de status na query: canceladas também vêm, para a seção própria.
    // Rascunhos/pré-gravações e a fatura-mãe bipartida são cortados no notaExiste.
    registros = (await pb
      .collection('invoices')
      .getFullList({
        filter: `data_emissao >= "${dataInicioIso}" && data_emissao <= "${dataFimIso}"`,
        sort: '-data_emissao,-created',
        expand: 'cliente',
      })
      .catch(() => [])) as unknown as InvoiceModel[]
  } catch {
    // Sem acesso/erro de rede: janela volta vazia em vez de quebrar a tela.
    return []
  }

  return registros
    .filter(notaExiste)
    .map(mapRow)
    .filter((r) => {
      // Competência = mês de emissão (decisão do usuário), conferida na linha
      // mapeada — nunca por um campo suspeito da fatura.
      const mes = r.data_emissao.slice(0, 7)
      return Boolean(r.data_emissao) && mes >= competenciaInicio && mes <= competenciaFim
    })
    .sort(ordenar)
}

/**
 * Notas (vivas e canceladas) de um intervalo de competências AAAA-MM,
 * inclusive extremos. Fonte direta da página da pasta mensal.
 */
export async function carregarNotasDoPeriodo(
  competenciaInicio: string,
  competenciaFim: string,
): Promise<NotasDoPeriodo> {
  const doJanela = await carregarPorJanela(competenciaInicio, competenciaFim)
  return {
    competenciaInicio,
    competenciaFim,
    vivas: doJanela.filter((r) => !r.cancelada),
    canceladas: doJanela.filter((r) => r.cancelada),
  }
}

/**
 * Lê AO VIVO as notas emitidas da competência (mês de emissão) direto de
 * `invoices`. Chamado a cada abertura do modal — nenhum cache intermediário.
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

  const doMes = await carregarNotasDoPeriodo(competencia, competencia)

  const servicosVivas = doMes.vivas.filter((r) => r.tipo === 'servico')
  const produtosVivas = doMes.vivas.filter((r) => r.tipo === 'produto')
  const totalServicos = servicosVivas.reduce((acc, r) => acc + (r.valor_total || 0), 0)
  const totalProdutos = produtosVivas.reduce((acc, r) => acc + (r.valor_total || 0), 0)

  return {
    competencia,
    servicosVivas,
    produtosVivas,
    canceladas: doMes.canceladas,
    totalServicos,
    totalProdutos,
    totalGeral: totalServicos + totalProdutos,
  }
}
